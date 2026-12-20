import { NativeFunctionIndex_T } from "../ue-script/native-function-index";
import { Box3, Matrix4, Object3D, Quaternion, Raycaster, Vector3 } from "three";
import { decodeSkinnedMesh } from "../assets/decoders/object3d-decoder";
import type { DecodeLibrary } from "@l2js/engine";
import type LitSkinnedMesh from "./lit-skinned-mesh";
import type RenderManager from "../rendering/render-manager";
import L2NMover from "../physics/l2-nmover";
import Rotator from "../utils/rotator";
import type { ActorCollisionProfile_T, ICollidable } from "./objects";
import { minChronicle } from "../chronicle-range";

const revealDelay = Math.fround(0.85) * 1000;

const minFloorDistance = Math.fround(1.9);
const floorDistance = (Math.fround(2.4) + minFloorDistance) * 0.5;

const tmpIdentity = new Matrix4();
const tmpStart = new Vector3();
const tmpDelta = new Vector3();
const tmpExtent = new Vector3();
const tmpHit = new Vector3();
const tmpBounds = new Box3();
const arrAxes = ["pitch", "yaw", "roll"] as const;
const arrLevelInfoClass = ["LevelInfo"];
const vectorRotationScale = 10430.219195527361; // Core FVector::Rotation 0x1014f310, double 0x10195440.
type PickupRotation_T = { current: Rotator, target: Rotator, rate: Rotator, base: Quaternion };

const pickupProfile: ActorCollisionProfile_T = { collideActors: true, collideWorld: true, blockActors: true, blockPlayers: false, blockZeroExtent: true, blockNonZeroExtent: true, worldGeometry: false, useCylinderCollision: false, collisionRadius: 0, collisionHeight: 0 };

export class GroundPickup extends Object3D {
    public readonly objectId: number;
    public readonly itemId: number;
    public readonly count: number;
    public readonly stackable: boolean;
    protected readonly renderManager: RenderManager;
    protected readonly meshes: LitSkinnedMesh[] = [];
    protected readonly bounds = new Box3();
    protected nameHeight = 0;
    protected readonly dropped: boolean;
    protected dropEffect: Object3D = null;
    protected dropEffectName: string;
    protected revealTime = 0;
    protected grounded = false;
    protected readonly origin: Vector3;
    protected readonly arrRotations: PickupRotation_T[] = [];
    protected readonly landingPosition = new Vector3();
    protected readonly landingNormal = new Vector3();
    protected readonly tracePosition = new Vector3();
    protected readonly traceNormal = new Vector3();
    protected readonly effectPosition = new Vector3();
    protected mover: L2NMover = null;
    protected nextPickup: GroundPickup = null;
    protected previousPickup: GroundPickup = null;
    protected dropAnimType: number;
    protected dropType: number;
    protected collisionRadius: number;
    protected collisionHeight: number;
    protected lastUpdateTime = 0;
    protected dropSound: string = null;
    protected throwSound: string = null;

    public constructor(renderManager: RenderManager, objectId: number, itemId: number, count: number, stackable: boolean, dropped = false, origin: Vector3 = null) {
        super();

        this.renderManager = renderManager;
        this.objectId = objectId;
        this.itemId = itemId;
        this.count = count;
        this.stackable = stackable;
        this.dropped = dropped;
        this.origin = origin ? origin.clone() : null;
        this.visible = false;
    }

    public getNextPickup(): GroundPickup { return this.nextPickup; }

    public setMeshes(library: DecodeLibrary, itemIndex = 0): void {
        const item = library.pickup.items[itemIndex];
        // UGameEngine::OnDropItem 0x74d031..0x74d112 selects e_u056_a for drop animation 5.
        this.dropEffectName = library.pickup.dropAnimType === 5 ? "LineageEffect.e_u056_a" : "LineageEffect.e_u056_b";

        this.dropAnimType = library.pickup.dropAnimType;
        this.dropType = library.pickup.dropType;
        // OnDropItem 0x74d097..0x74d0f8 omits incoming rotation for animation 5.
        if (this.dropped && this.dropAnimType === 5) this.quaternion.identity();
        this.collisionRadius = item.collisionRadius;
        this.collisionHeight = item.collisionHeight;
        const info = library.scriptMeshes[item.mesh.toLowerCase()], mesh = decodeSkinnedMesh(library, info, item.skins);

        for (const inverse of mesh.skeleton.boneInverses) inverse.multiply(mesh.bindMatrix);
        mesh.bind(mesh.skeleton, tmpIdentity);
        // Reference-pose bounds stay local; SkinnedMesh.computeBoundingSphere uses world-space bone matrices.
        mesh.geometry.computeBoundingSphere();
        mesh.boundingSphere = mesh.geometry.boundingSphere.clone();
        (mesh as any).hasStartedAnimation = true;
        this.renderManager.retainGeometry(mesh.geometry);
        this.meshes.push(mesh);
        this.add(mesh);

        const type = library.pickup.dropType, index = item.meshIndex;
        const pitch = type === 1 ? -19114 : type === 2 ? -32768 : type === 3 ? 13653 : 0; // C4 OnDropItem 0x1047ce19, 0x1047ce76.
        const yaw = this.origin && this.dropAnimType >= 1 && this.dropAnimType <= 3 ? Math.trunc(Math.atan2(this.position.y - this.origin.y, this.position.x - this.origin.x) * vectorRotationScale) + (type === 2 ? 16384 : 32768) : 0;
        const target = new Rotator(type ? pitch - Math.trunc((20 * 65536) * index / 360) : 0, yaw, type ? 16384 : 0);
        const current = new Rotator(target.pitch, target.yaw, target.roll), rate = new Rotator(), base = mesh.quaternion.clone();

        // UGameEngine::OnDropItem 0x74d96e..0x74da30.
        if (this.dropped && (this.dropAnimType === 1 || this.dropAnimType === 2)) {
            if (type === 2) rate.roll = index % 2 ? 540016 : -540016;
            else rate.pitch = index % 2 ? 540016 : -540016;
        }
        setMeshRotation(mesh, target, base);
        this.arrRotations.push({ current, target, rate, base });

        this.nameHeight = library.geometries[info.geometry].bounds.box.max[2] * 0.5; // NWindow C4 0x1007da98, the package's own box
        this.updateBounds();

        if (itemIndex === 0) {
            let previous: GroundPickup = this;

            for (let i = 1; i < library.pickup.items.length; i++) {
                const pickup = new GroundPickup(this.renderManager, this.objectId, this.itemId, this.count, this.stackable, this.dropped, this.origin);

                pickup.position.copy(this.position);
                pickup.quaternion.copy(this.quaternion);
                pickup.setMeshes(library, i);
                pickup.previousPickup = previous;
                previous.nextPickup = pickup;
                previous = pickup;
            }
        }
    }

    protected updateBounds(): void {
        this.updateMatrixWorld(true);
        this.bounds.makeEmpty();

        for (const mesh of this.meshes) {
            mesh.skeleton.update();
            mesh.geometry.computeBoundingBox();
            this.bounds.union(tmpBounds.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrix));
        }
    }

    public setDropSounds(dropSound: string, throwSound: string): void {
        for (let pickup: GroundPickup = this; pickup; pickup = pickup.nextPickup) {
            pickup.dropSound = pickup.nextPickup ? null : dropSound;
            pickup.throwSound = throwSound;
        }
    }

    protected playDropSound(): void {
        if (!this.dropSound) return;

        void this.renderManager.getParent().getComponent("audio").playOneShotSound(this.dropSound, this.position, 1, 1, 50, 5000, true, undefined, false, this, "dropSound");
        this.dropSound = null;
    }

    public placeOnGround(currentTime = this.renderManager.getParent().getCurrentTime()): void {
        if (this.grounded || this.mover || !this.meshes.length) return;

        const previous = this.previousPickup;

        if (previous) {
            if (!previous.grounded && !previous.mover) return;

            this.position.x = previous.tracePosition.x;
        }
        if (!this.renderManager.isSectorCollisionReady(this.position)) return;

        const physics = this.renderManager.getParent().getComponent("physics");

        tmpExtent.set(this.collisionRadius, this.collisionRadius, this.collisionHeight);
        let hit = previous && { location: previous.tracePosition, normal: previous.traceNormal, time: 1, actor: null as ICollidable };

        // OnSpawnItem 0x74c5e0..0x74c7dc, OnDropItem 0x74ceb0..0x74d9e8.
        for (let i = 0; i < 500; i++) {
            const step = i % 5;
            tmpStart.copy(this.position);
            tmpStart.x += Math.floor(i / 5) * 10;
            tmpStart.z += this.collisionHeight + 40 + step * 20;
            tmpDelta.set(0, 0, -this.collisionHeight - 90 - step * 70);

            // SingleLineCheck 0x85dc31..0x85dc42 leaves Location/Normal unchanged on a miss.
            const result = physics.singleLineCheck({ location: tmpStart, delta: tmpDelta, extent: tmpExtent, sourceIsPlayer: false, sourceProfile: pickupProfile, traceWorld: true });
            hit = result || hit && { location: hit.location, normal: hit.normal, time: 1, actor: null };

            if (!hit || hit.location.z === 0) {
                // OnDropItem 0x74cf7f -> 0x74d933 -> 0x74d9cd reuses ESI after a zero-Z result.
                if (hit && previous && this.dropped) {
                    this.reusePreviousPickup(hit.location, hit.normal);
                    return;
                }
                continue;
            }

            const actor = hit.actor as any;
            const script = actor && actor.findComponent("script");
            const isLevel = actor && (!actor.scriptClassId && actor.getCollisionPrimitive().kind === "bsp" || script && script.getVM().invokeNative(actor, actor, NativeFunctionIndex_T.IsA, "IsA", arrLevelInfoClass));
            const height = hit.location.z + (actor && !isLevel ? 2 : 0);
            const time = hit.time * 12;
            const offset = time < minFloorDistance ? floorDistance - time : 0;
            const ownerYaw = this.origin && this.dropAnimType >= 1 && this.dropAnimType <= 3 ? Math.trunc(Math.atan2(hit.location.y - this.origin.y, hit.location.x - this.origin.x) * vectorRotationScale) + (this.dropType === 2 ? 16384 : 32768) : 0;

            // UGameEngine::OnDropItem 0x74d462..0x74d49d aligns with FVector(Normal.Z, Normal.Y, -Normal.X).
            const pitch = Math.trunc(Math.atan2(-hit.normal.x, Math.hypot(hit.normal.z, hit.normal.y)) * vectorRotationScale);
            const yaw = Math.trunc(Math.atan2(hit.normal.y, hit.normal.z) * vectorRotationScale);
            for (let j = 0; j < this.arrRotations.length; j++) {
                const { current, target, base } = this.arrRotations[j];
                current.pitch = target.pitch += pitch;
                current.yaw = target.yaw = (this.origin ? ownerYaw : target.yaw) + yaw;
                setMeshRotation(this.meshes[j], current, base);
            }
            this.updateBounds();
            this.position.copy(hit.location);
            this.position.z = height - (this.dropType === 3 || this.dropType === 4 ? this.collisionHeight : 0) + offset;
            this.landingPosition.copy(this.position);
            this.landingNormal.copy(hit.normal);
            this.tracePosition.copy(this.position);
            this.traceNormal.copy(hit.normal);
            this.previousPickup = null;
            this.effectPosition.copy(this.dropAnimType === 5 ? this.position : hit.location);
            if (this.dropAnimType !== 5) this.effectPosition.z = height - this.collisionHeight * (this.dropType === 1 || this.dropType === 2 ? 1.5 : 1);
            this.lastUpdateTime = currentTime;
            if (this.dropped && this.dropAnimType >= 1 && this.dropAnimType <= 3) {
                // UGameEngine::OnDropItem 0x74d354..0x74d84a: chase a descending target, or fall 30 units without an owner.
                tmpStart.copy(this.landingPosition);
                tmpStart.z += this.origin ? this.origin.distanceTo(this.landingPosition) : 30;
                const target = this.origin ? new L2NMover(tmpStart, this.landingPosition, 300, 100) : null;
                this.mover = new L2NMover(this.origin || tmpStart, target ? target.position : this.landingPosition, this.origin ? 300 : 100, this.origin ? 100 : 0, target);
                this.position.copy(this.mover.position);
                this.visible = true;
                if (this.throwSound) void this.renderManager.getParent().getComponent("audio").playOneShotSound(this.throwSound, this.position, 0.5, 1, 50, 5000, true, undefined, false, this, "throwSound"); // OnDropItem C4 0x1047d8d3 passes the pickup, the sound flies with it
                return;
            }
            this.updateMatrixWorld(true);
            this.grounded = this.visible = true;
            if (this.dropped && this.dropEffectName === "LineageEffect.e_u056_a") {
                // UGameEngine::OnDropItem 0x74d18b..0x74d1b2, Engine.L2Pickup.Timer.
                this.revealTime = currentTime + revealDelay;
                this.visible = false;
            }
            if (this.dropped) this.addDropEffect();
            this.playDropSound();
            return;
        }

        if (previous) previous.nextPickup = null;
        this.renderManager.removePickup(this);
    }

    protected reusePreviousPickup(location: Vector3, normal: Vector3): void {
        const previous = this.previousPickup, mesh = this.meshes[0], oldMesh = previous.meshes[0], rotation = previous.arrRotations[0];

        previous.remove(oldMesh);
        previous.meshes[0] = mesh;
        this.meshes[0] = oldMesh;
        previous.add(mesh);
        rotation.base.copy(this.arrRotations[0].base);
        if (this.dropAnimType === 1 || this.dropAnimType === 2) {
            rotation.target.set(rotation.current.pitch, rotation.current.yaw, rotation.current.roll);
            rotation.rate.set(this.arrRotations[0].rate.pitch, this.arrRotations[0].rate.yaw, this.arrRotations[0].rate.roll);
        }
        setMeshRotation(mesh, rotation.current, rotation.base);
        previous.collisionRadius = this.collisionRadius;
        previous.collisionHeight = this.collisionHeight;
        previous.tracePosition.copy(location);
        previous.traceNormal.copy(normal);
        previous.dropSound = this.dropSound;
        previous.nextPickup = this.nextPickup;
        if (this.nextPickup) this.nextPickup.previousPickup = previous;
        this.nextPickup = null;
        previous.updateBounds();
        this.renderManager.removePickup(this);
        if (previous.grounded) previous.playDropSound();
    }

    @minChronicle("C2")
    protected addDropEffect(): void {
        // AL2Pickup::Tick 0x8665d4..0x86666c, PostScriptDestroyed 0x7cdf7b..0x7cdf9d.
        this.dropEffect = this.renderManager.getParent().getComponent("asset").createEffect(this.dropEffectName);
        this.dropEffect.position.copy(this.effectPosition);
        this.renderManager.addTransientEffect(this.dropEffect);
    }

    public update(currentTime: number): void {
        this.placeOnGround(currentTime);
        if (this.mover) {
            const deltaTime = (currentTime - this.lastUpdateTime) / 1000;
            this.mover.tick(deltaTime);
            this.position.copy(this.mover.position);
            let settled = this.mover.isEnded();

            for (let i = 0; i < this.arrRotations.length; i++) {
                const { current, target, rate, base } = this.arrRotations[i];
                for (const axis of arrAxes) {
                    const amount = Math.trunc(rate[axis] * deltaTime);
                    const remaining = rate[axis] < 0 ? ((target[axis] - current[axis]) & 65535) - 65536 : (target[axis] - current[axis]) & 65535;
                    if (this.mover.isEnded() && (rate[axis] === 0 || Math.abs(amount) >= Math.abs(remaining) || (current[axis] & 65535) === (target[axis] & 65535))) current[axis] = target[axis];
                    else { current[axis] += amount; settled = false; }
                }
                setMeshRotation(this.meshes[i], current, base);
            }

            if (settled) {
                this.mover = null;
                this.grounded = true;
                this.addDropEffect();
                this.playDropSound();
            }
            this.lastUpdateTime = currentTime;
            this.updateMatrixWorld(true);
        }
        if (this.revealTime > 0 && currentTime >= this.revealTime) {
            this.revealTime = 0;
            this.visible = true;
        }
    }

    public getNamePosition(target: Vector3): Vector3 {
        this.getWorldPosition(target);
        target.z += this.nameHeight;
        return target;
    }

    public getPickDistance(raycaster: Raycaster): number {
        if (!this.visible) return Infinity;

        let distance = Infinity;
        for (const mesh of this.meshes) {
            mesh.updateWorldMatrix(true, false);
            tmpBounds.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
            if (raycaster.ray.intersectBox(tmpBounds, tmpHit)) distance = Math.min(distance, raycaster.ray.origin.distanceTo(tmpHit));
        }
        return distance;
    }

    public release(): void {
        if (this.nextPickup) this.renderManager.removePickup(this.nextPickup);
        this.nextPickup = this.previousPickup = null;

        if (this.dropEffect && this.dropEffect.parent) this.renderManager.removeTransientEffect(this.dropEffect);
        this.dropEffect = null;

        for (const mesh of this.meshes) {
            mesh.skeleton.dispose();
            this.renderManager.releaseGeometry(mesh.geometry);

            for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
        }

        this.meshes.length = 0;
        this.removeFromParent();
    }
}

export default GroundPickup;

function setMeshRotation(mesh: LitSkinnedMesh, rotation: Rotator, base: Quaternion): void {
    rotation.toQuaternion(mesh.quaternion).multiply(base);
    // USubSkeletalMeshInstance::MeshToWorld 0x946bf5..0x946c9b subtracts the transformed mesh origin.
    mesh.position.copy(mesh.meshOrigin).multiply(mesh.scale).negate().applyQuaternion(mesh.quaternion);
}
