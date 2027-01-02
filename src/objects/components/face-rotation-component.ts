import { Matrix4, Quaternion, Vector3, type Mesh } from "three";
import { ObjectComponent } from "../../game/components";
import { getPawnRotation } from "../../utils/rotator";
import type BaseActor from "../../base-actor";
import type RenderManager from "../../rendering/render-manager";
import type PawnMovementComponent from "@chronicle/physics/components/pawn-movement-component";
import type LitSkinnedMesh from "../lit-skinned-mesh";
import type LocalSpaceSkeleton from "../local-space-skeleton";
import type AnimationComponent from "./animation-component";
import type { PawnAttackComponent } from "./pawn-attack-component";
import type { Vector3Arr } from "@l2js/engine";

type EyePose_T = { time: number, meshes: readonly Mesh[], position: Vector3 };

const FACE_ROTATION_SPEED = 65536; // APawn::FaceRotation C4 0x105de030
const MAX_FACE_DISTANCE = 2048;
const tmpDirection = new Vector3();
const tmpActorLocation = new Vector3();
const tmpTargetLocation = new Vector3();
const tmpRootMatrix = new Matrix4();
const tmpRootAxis = new Vector3();
const tmpEyeMatrix = new Matrix4();
const tmpRotation = new Quaternion();
const cacheEyePoses = new WeakMap<BaseActor, EyePose_T>();

function normalizeAngle(angle: number): number { return ((angle + 0x7fff) & 0xffff) - 0x7fff; }
function getAngle(y: number, x: number): number { return Math.trunc(Math.atan2(y, x) * 0x8000 / Math.PI); }

function turnTo(from: number, to: number, step: number): number {
    const delta = to - from;

    return Math.abs(delta) > step ? Math.trunc(from + Math.sign(delta) * step) : to;
}

function clampAround(angle: number, center: number, min: number, max: number): number {
    const delta = normalizeAngle(angle - center);

    return center + Math.max(min, Math.min(max, delta));
}

function getPawnLocation(actor: BaseActor, position: Vector3): Vector3 {
    actor.getWorldPosition(position);
    const movement = actor.findComponent<PawnMovementComponent>("pawnMovement");

    if (movement) position.z += movement.getCollisionHeight();
    return position;
}

function getEyePosition(actor: BaseActor, currentTime: number, location: Vector3): Vector3 {
    const meshes = actor.findComponent<AnimationComponent>("animation")?.getMeshes();

    if (!meshes?.length) return location;
    let pose = cacheEyePoses.get(actor);

    if (!pose) cacheEyePoses.set(actor, pose = { time: NaN, meshes: null, position: new Vector3() });
    if (pose.time === currentTime && pose.meshes === meshes) return pose.position;

    pose.time = currentTime;
    pose.meshes = meshes;
    for (const mesh of meshes as readonly LitSkinnedMesh[]) {
        const skeleton = mesh.skeleton;

        if (!skeleton || (mesh as any).isBoneAttachment || (mesh as any).sharesSkeleton) continue;

        const index = skeleton.matchRefBone("e_bone");

        if (index >= 0) return pose.position.setFromMatrixPosition(skeleton.getBoneWorldMatrix(index, tmpEyeMatrix));
    }

    return pose.position.copy(location);
}

export class FaceRotationComponent extends ObjectComponent<BaseActor> {
    public readonly componentName = "faceRotation";
    public readonly updateOrder = 1;
    protected readonly renderManager: RenderManager;
    protected classId: string = null;
    protected headBone: string = null;
    protected isFaceRotation = false;
    protected meshes: readonly Mesh[] = null;
    protected readonly arrSkeletons: LocalSpaceSkeleton[] = [];
    protected isTurned = false;
    protected yaw = 0;
    protected pitch = 0;

    public constructor(renderManager: RenderManager) {
        super();

        this.renderManager = renderManager;
    }

    public onUpdate(currentTime: number, deltaTime: number): void {
        const parent = this.getParent(), network = this.renderManager.getParent().getComponent("network");

        if (!parent.scriptClassId || !parent.visible || !network?.isInWorld()) {
            this.clearFaceRotation();
            return;
        }

        if (this.classId !== parent.scriptClassId) {
            this.clearFaceRotation();
            this.meshes = null;
            this.classId = parent.scriptClassId;
            this.isFaceRotation = parent.getUnrealScriptProperty("bFaceRotation") as boolean;
            this.headBone = parent.getUnrealScriptProperty("HeadBone") as string;
        }

        const animation = this.findComponent<AnimationComponent>("animation");
        const movement = this.findComponent<PawnMovementComponent>("pawnMovement");

        if (!this.isFaceRotation || !this.headBone || this.headBone.toLowerCase() === "none" || !animation || !(animation.getAction()?.getClip() as any)?.isFaceRotation || movement?.isDying()) {
            this.clearFaceRotation();
            return;
        }

        const meshes = animation.getMeshes();

        if (meshes !== this.meshes) {
            this.clearFaceRotation();
            this.meshes = meshes;
            this.arrSkeletons.length = 0;
            for (const mesh of meshes as readonly LitSkinnedMesh[]) {
                const skeleton = mesh.skeleton;

                if (!skeleton || (mesh as any).isBoneAttachment || (mesh as any).sharesSkeleton) continue;
                if (skeleton.matchRefBone(this.headBone) < 1) continue;
                this.arrSkeletons.push(skeleton);
            }
        }

        if (!this.arrSkeletons.length) return;

        const selected = network.getSelectedActorOf(parent) as BaseActor;
        let target = selected?.isActor && selected !== parent ? selected : null;

        if (target) {
            getPawnLocation(parent, tmpActorLocation);
            getPawnLocation(target, tmpTargetLocation);
            if (tmpActorLocation.distanceToSquared(tmpTargetLocation) >= MAX_FACE_DISTANCE * MAX_FACE_DISTANCE) target = null;
        }

        if (!target && !this.isTurned) return;

        let ownPitch: number, ownYaw: number;
        if (movement) [ownPitch, ownYaw] = parent.getUnrealScriptProperty("Rotation") as Vector3Arr;
        else {
            getPawnRotation(parent, tmpRotation);
            tmpDirection.set(1, 0, 0).applyQuaternion(tmpRotation);
            ownPitch = getAngle(tmpDirection.z, Math.hypot(tmpDirection.x, tmpDirection.y));
            ownYaw = getAngle(tmpDirection.y, tmpDirection.x);
        }

        let pitch = ownPitch, yaw = ownYaw;

        if (target) {
            tmpDirection.copy(getEyePosition(target, currentTime, tmpTargetLocation)).sub(getEyePosition(parent, currentTime, tmpActorLocation));
            const delta = normalizeAngle(getAngle(tmpDirection.y, tmpDirection.x) - ownYaw);

            if (delta >= -0x3ffe && delta <= 0x3fff) { // APawn::TickSpecial C4 0x105952a0
                const waistPitch = this.findComponent<PawnAttackComponent>("pawnAttack")?.getWaistPitch() || 0;

                yaw = ownYaw + delta;
                const targetPitch = getAngle(tmpDirection.z, Math.hypot(tmpDirection.x, tmpDirection.y)) - waistPitch;

                pitch = Math.max(-5000, Math.min(5000, targetPitch));
            }
        }

        const root = tmpRootAxis.setFromMatrixColumn(this.arrSkeletons[0].getBoneWorldMatrix(0, tmpRootMatrix), 0);
        const step = FACE_ROTATION_SPEED * deltaTime, rootYaw = getAngle(root.y, root.x), rootPitch = getAngle(root.z, Math.hypot(root.x, root.y));

        if (!this.isTurned) {
            this.isTurned = true;
            this.yaw = ownYaw;
            this.pitch = ownPitch;
        }

        this.yaw = clampAround(turnTo(this.yaw, this.yaw + normalizeAngle(yaw - this.yaw), step), rootYaw, -10000, 7000);
        this.pitch = clampAround(turnTo(this.pitch, Math.max(-10000, Math.min(14000, this.pitch + normalizeAngle(pitch - this.pitch))), step), rootPitch, -3000, 7000);
        const headPitch = normalizeAngle(this.pitch - ownPitch), headYaw = normalizeAngle(this.yaw - ownYaw);

        animation.setBoneDirection(this.headBone, headPitch * Math.PI / 0x8000, headYaw * Math.PI / 0x8000);
        if (!target && !headPitch && !headYaw) this.isTurned = false;
    }

    protected clearFaceRotation(): void {
        if (!this.isTurned) return;

        this.isTurned = false;
        for (const skeleton of this.arrSkeletons) skeleton.setBoneDirection(this.headBone, 0, 0);
    }

    public onDetach(): void { this.clearFaceRotation(); }
}

export default FaceRotationComponent;
