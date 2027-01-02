import { NativeFunctionIndex_T } from "../ue-script/native-function-index";
import { RigidBodyDesc } from "@dimforge/rapier3d";
import { BufferGeometry, Float32BufferAttribute, Object3D, Quaternion, Vector3 } from "three";
import type BaseActor from "../base-actor";
import type { ScriptComponent } from "../game/script-component";
import CollidingMesh, { type CollidingMeshProps_T } from "./colliding-mesh";
import type LitActorMesh from "./lit-actor";
import type StaticMeshLod from "./static-mesh-lod";
import type { L2Environment } from "../rendering/l2-env";
import type { AudioManager } from "../audio/audio-manager";
import { getRotatorQuaternionElements } from "@l2js/engine/utils/rotator";
import { EPhysics_T } from "@l2js/engine/contracts/actor";
import type { ScriptNativeCall_T, ScriptValue_T } from "../ue-script/vm";
import { pointPrimitive } from "../physics/collision-primitive";
import { ColliderComponent, MoverComponent } from "../physics/components/physics-component";
import { prepareTriangleIndex } from "../physics/triangle-index";
import type { SectorObject } from "./zone-object";
import type { IMoverDecodeInfo } from "@l2js/engine/contracts/mesh";
import type { Vector3Arr } from "@l2js/engine";

const frozenUpdateMatrixWorld = function () { };
const tmpOldPosition = new Vector3();
const tmpOldQuaternion = new Quaternion();
const tmpProposedPosition = new Vector3();
const tmpProposedQuaternion = new Quaternion();
const tmpOldInverseQuaternion = new Quaternion();
const tmpActorLocalPosition = new Vector3();
const tmpActorTargetPosition = new Vector3();
const tmpEncroachMovement = new Vector3();
const tmpEncroachBack = new Vector3();
const tmpExtent = new Vector3();
const tmpRotation = [0, 0, 0];
const tmpPreviousRotation = [0, 0, 0];
const tmpStartPosition = new Vector3();
const tmpSoundPosition = new Vector3();
const tmpQuaternionElements: [number, number, number, number] = [0, 0, 0, 1];

export type MoverMesh_T = Pick<CollidingMeshProps_T, "geometry" | "materials" | "colliderIndices" | "staticMeshCollision" | "collisionIndex"> & { lighting: LitActorMesh | null; lod?: StaticMeshLod };

const emptyMoverMesh: MoverMesh_T = {
    geometry: new BufferGeometry().setAttribute("position", new Float32BufferAttribute([], 3)),
    materials: [],
    colliderIndices: null,
    lighting: null
};

export class MovableObject extends CollidingMesh {
    public readonly isMovableObject: boolean = true;
    public damageGrade: number;
    public readonly hitActorNormal: Vector3;

    protected readonly mover: IMoverDecodeInfo;
    protected baseMesh: MoverMesh_T;
    protected damageMesh: MoverMesh_T;
    protected arrMeshGrade: (MoverMesh_T | true | null)[] = [];

    public constructor(props: CollidingMeshProps_T & { mover: IMoverDecodeInfo }) {
        super(props);

        this.mover = props.mover;
        this.damageGrade = props.mover.damageGrade;
        this.hitActorNormal = new Vector3().fromArray(props.mover.hitActorNormal);

        this.addComponent(new MoverComponent());
    }

    public makeCollider(indices: Uint32Array, vertices: Float32Array) {
        super.makeCollider(indices, vertices);
        this.rigidbodyDesc = RigidBodyDesc.kinematicPositionBased();
    }

    public callUnrealNative(call: ScriptNativeCall_T): ScriptValue_T {
        if (call.context !== this) return super.callUnrealNative(call);

        switch (call.index) {
            case NativeFunctionIndex_T.SetPhysics:
                if (call.args[0] !== EPhysics_T.PHYS_MovingBrush) throw new Error(`Mover physics '${call.args[0]}' is not implemented.`);
                this.setUnrealScriptProperty("Physics", call.args[0]);
                return undefined;
            case NativeFunctionIndex_T.Move: {
                const delta = call.args[0] as number[];

                this.unfreezeMover();
                this.position.x += delta[0];
                this.position.y += delta[1];
                this.position.z += delta[2];
                this.syncCollisionTransform();
                this.freezeMover();
                return true;
            }
            case NativeFunctionIndex_T.SetRotation: {
                const rotation = call.args[0] as number[];

                this.unfreezeMover();
                this.setRotation(rotation);
                this.syncCollisionTransform();
                this.freezeMover();
                return true;
            }
        }

        return super.callUnrealNative(call);
    }

    protected setRotation(rotation: number[]): void {
        const value = this.getUnrealScriptProperty("Rotation") as number[];

        for (let i = 0; i < 3; i++) value[i] = rotation[i];
        this.setUnrealScriptProperty("Rotation", value);
        this.quaternion.fromArray(getRotatorQuaternionElements(rotation[0], rotation[1], rotation[2], tmpQuaternionElements));
    }

    protected checkEncroachment(actors: BaseActor[], oldPosition: Vector3, oldQuaternion: Quaternion): boolean {
        const primitive = this.getCollisionPrimitive();

        if (!primitive) return false;

        tmpProposedPosition.copy(this.position);
        tmpProposedQuaternion.copy(this.quaternion);
        tmpOldInverseQuaternion.copy(oldQuaternion).invert();

        for (const actor of actors) {
            if (this.basedActors.has(actor)) continue;

            const actorPrimitive = actor.getCollisionPrimitive();

            if (actorPrimitive.kind !== "cylinder") continue;

            tmpExtent.set(actorPrimitive.radius, actorPrimitive.radius, actorPrimitive.halfHeight);
            if (!pointPrimitive(primitive, actorPrimitive.center, tmpExtent)) continue;

            tmpEncroachMovement.copy(this.position).sub(oldPosition);
            // ULevel::CheckEncroachment 0x1058ce64..0x1058d076 applies the extra displacement only for rotation.
            if (!this.quaternion.equals(oldQuaternion)) {
                tmpActorLocalPosition.copy(actorPrimitive.center).sub(oldPosition).applyQuaternion(tmpOldInverseQuaternion);
                tmpActorTargetPosition.copy(tmpActorLocalPosition).applyQuaternion(this.quaternion).add(this.position);
                tmpEncroachMovement.addScaledVector(tmpActorTargetPosition.sub(actorPrimitive.center), 1.5);
            }

            // ULevel::CheckEncroachment 0x1058d076..0x1058d2df uses different source poses for the two moves.
            this.position.copy(oldPosition);
            this.quaternion.copy(oldQuaternion);
            this.syncCollisionTransform();
            try {
                actor.moveSmooth(tmpEncroachMovement);
            } finally {
                this.position.copy(tmpProposedPosition);
                this.quaternion.copy(tmpProposedQuaternion);
                this.syncCollisionTransform();
            }

            const movedPrimitive = actor.getCollisionPrimitive();
            const stillEncroaching = pointPrimitive(primitive, movedPrimitive.center, tmpExtent);

            if (stillEncroaching) {
                if (this.scriptComponent.call("EncroachingOn", [actor])) return true;
                continue;
            }

            this.quaternion.copy(oldQuaternion);
            this.syncCollisionTransform();
            try {
                actor.moveActor(actor.position, tmpEncroachBack.copy(tmpEncroachMovement).negate());
            } finally {
                this.quaternion.copy(tmpProposedQuaternion);
                this.syncCollisionTransform();
            }
        }

        return false;
    }

    public freezeMover(): void {
        this.updateMatrix();
        Object3D.prototype.updateMatrixWorld.call(this, true);
        this.matrixAutoUpdate = false;
        this.updateMatrixWorld = frozenUpdateMatrixWorld;

        this.invalidateDoorPortals();
    }

    protected getSector(): SectorObject | null {
        let parent = this.parent;

        while (parent && !(parent as SectorObject).isSectorObject) parent = parent.parent;
        return parent as SectorObject | null;
    }

    protected invalidateDoorPortals(): void {
        this.getSector()?.invalidateDoorPortals();
    }

    public unfreezeMover(): void {
        if (!this.matrixAutoUpdate) this.invalidateDoorPortals();
        this.matrixAutoUpdate = true;
        this.updateMatrixWorld = Object3D.prototype.updateMatrixWorld;
    }

    public getEffectTargetLocation(target: Vector3): Vector3 {
        this.getComponent<ScriptComponent>("script").call("GetEffTargetLocation", [{ get: () => target.toArray(), set: (value: ScriptValue_T) => target.fromArray(value as Vector3Arr) } as any]);
        return target;
    }

    public isServerControlled(): boolean { return (this.getUnrealScriptProperty("L2ServerObjectRealID") as number) > 0; }

    public setMeshGrades(meshes: (MoverMesh_T | true | null)[]): void {
        this.arrMeshGrade = meshes;
        this.damageMesh = this.baseMesh = { geometry: this.geometry, materials: this.material, colliderIndices: this.colliderIndices, staticMeshCollision: this.staticMeshCollision, collisionIndex: this.collisionIndex, lod: this.lod, lighting: null };
    }

    public *getDamageMeshes(): Generator<MoverMesh_T> {
        yield emptyMoverMesh;
        for (const mesh of this.arrMeshGrade) if (mesh && mesh !== true) yield mesh;
        if (this.baseMesh) yield this.baseMesh;
    }

    public setDamageGrade(grade: number, meshGrades: readonly number[] = [grade]): boolean {
        if (grade < 0 || grade > 6) return false;
        if (!this.baseMesh) this.setMeshGrades([]);

        if (this.damageGrade !== grade) {
            this.damageGrade = grade;
            this.setUnrealScriptProperty("DamageGrade", grade);
        }

        // UGameEngine::OnDoorStatusUpdate C4 0x10480100
        for (const index of meshGrades) {
            const mesh = this.arrMeshGrade[index];
            if (!mesh && index !== 6) continue;

            const next = mesh === true ? this.baseMesh : mesh || emptyMoverMesh;
            if (next === this.damageMesh) return false;

            const highlighted = !!this.highlightMesh;

            this.damageMesh = next;
            this.getComponent<ColliderComponent>("collider").refresh(this);
            this.geometry = next.geometry;
            this.material = next.materials;
            this.lod = next.lod;
            if (highlighted && next !== emptyMoverMesh) this.setHighlight(this, true);
            this.invalidateDoorPortals();
            return index === grade;
        }

        return false;
    }

    public playBrokenSound(audio: AudioManager): void {
        const sounds = this.mover.brokenSounds, sector = this.getSector();
        if (!sounds?.length || !sector) return;

        // AMover::GetBrokenSound C4 0x105c2010
        const sound = sounds[Math.floor(Math.random() * sounds.length)];
        if (!sound) return;

        const radius = 500, pitch = (this.getUnrealScriptProperty("SoundPitch") as number) / 64;

        void audio.playOneShotSound(sector.getSoundData(sound), this.getWorldPosition(tmpSoundPosition), 1, pitch, radius, radius * 50, true, undefined, false, this, sound);
    }

    public playDamageSound(audio: AudioManager): void { // AMover::GetDamageSound 0x105c1fa0
        const sounds = this.mover.damageSounds, sector = this.getSector();
        if (!sounds?.length || !sector) return;

        const sound = sounds[Math.floor(Math.random() * sounds.length)];

        if (sound) void audio.playOneShotSound(sector.getSoundData(sound), this.getWorldPosition(tmpSoundPosition), 1, 1, 200, 20000, true, undefined, true, this, sound);
    }

    public refreshCollisionGeometry(): void {
        const { colliderIndices, geometry, staticMeshCollision, collisionIndex } = this.damageMesh;

        this.staticMeshCollision = staticMeshCollision;
        this.collisionIndex = prepareTriangleIndex(collisionIndex);
        this.isCollidable = !!colliderIndices?.length;
        if (this.isCollidable) this.makeCollider(colliderIndices, geometry.getAttribute("position").array as Float32Array);
        else this.analyticalPrimitive = null;
    }

    public needsInitialLighting(): boolean {
        if (this.damageMesh === emptyMoverMesh) return false;
        return this.damageMesh?.lighting ? this.damageMesh.lighting.needsInitialLighting() : super.needsInitialLighting();
    }

    public cancelPendingLighting(): void {
        super.cancelPendingLighting();
        for (const mesh of this.arrMeshGrade) if (mesh && mesh !== true) mesh.lighting.cancelPendingLighting();
    }

    public update(sector: SectorObject, env: L2Environment, renderer?: THREE.WebGLRenderer): void {
        if (this.damageMesh === emptyMoverMesh) return;

        const lighting = this.damageMesh?.lighting;
        if (!lighting) return super.update(sector, env, renderer);

        lighting.matrixWorld.copy(this.matrixWorld);
        lighting.lightingGate = this.lightingGate;
        lighting.update(sector, env, renderer);
    }

    public initializeMover(): void {
        this.scriptComponent.beginPlay();
        this.freezeMover();
    }

    public setOpen(isOpen: boolean): void {
        if (!!this.getUnrealScriptProperty("bOpen") === isOpen) return;

        this.scriptComponent.call(isOpen ? "Trigger" : "UnTrigger", [null, null]);
        this.setUnrealScriptProperty("bOpen", isOpen);
    }

    public updateMover(deltaTime: number, actors: BaseActor[]): boolean {
        const seconds = Math.fround(deltaTime * 0.001);

        this.scriptComponent.tick(seconds);
        const velocity = this.getUnrealScriptProperty("Velocity") as number[];

        if (!this.getUnrealScriptProperty("bInterpolating") || seconds <= 0) {
            velocity[0] = velocity[1] = velocity[2] = 0;
            return false;
        }

        let remaining = seconds, steps = 0;
        tmpStartPosition.copy(this.position);

        while (this.getUnrealScriptProperty("bInterpolating") && remaining > 0) {
            if (++steps > 64) throw new Error(`Mover '${this.name}' exceeded its interpolation limit.`);
            const alpha = this.getUnrealScriptProperty("PhysAlpha") as number, rate = this.getUnrealScriptProperty("PhysRate") as number;
            let nextAlpha = Math.fround(alpha + remaining * rate);

            if (nextAlpha > 1) {
                remaining *= (nextAlpha - 1) / (nextAlpha - alpha);
                nextAlpha = 1;
            } else remaining = 0;

            const blend = this.mover.isGliding ? Math.fround(3 * nextAlpha * nextAlpha - 2 * nextAlpha * nextAlpha * nextAlpha) : nextAlpha;
            const key = this.getUnrealScriptProperty("KeyNum") as number;
            const oldPos = this.getUnrealScriptProperty("OldPos") as number[];
            const oldRot = this.getUnrealScriptProperty("OldRot") as number[];
            const baseRot = this.getUnrealScriptProperty("BaseRot") as number[], keyRot = (this.getUnrealScriptProperty("KeyRot") as number[][])[key];
            const basePos = this.getUnrealScriptProperty("BasePos") as number[], target = (this.getUnrealScriptProperty("KeyPos") as number[][])[key];

            if (!target || !keyRot) throw new Error(`Mover '${this.name}' has no key '${key}'.`);
            tmpOldPosition.copy(this.position);
            tmpOldQuaternion.copy(this.quaternion);
            const rotation = this.getUnrealScriptProperty("Rotation") as number[];

            for (let i = 0; i < 3; i++) tmpPreviousRotation[i] = rotation[i];
            this.unfreezeMover();
            this.position.set(
                Math.fround(oldPos[0] + Math.fround((Math.fround(basePos[0] + target[0]) - oldPos[0]) * blend)),
                Math.fround(oldPos[1] + Math.fround((Math.fround(basePos[1] + target[1]) - oldPos[1]) * blend)),
                Math.fround(oldPos[2] + Math.fround((Math.fround(basePos[2] + target[2]) - oldPos[2]) * blend))
            );
            for (let i = 0; i < 3; i++) tmpRotation[i] = oldRot[i] + (Math.fround(((baseRot[i] + keyRot[i] - oldRot[i]) | 0) * blend) | 0) | 0;
            this.setRotation(tmpRotation);
            this.syncCollisionTransform();

            if (this.checkEncroachment(actors, tmpOldPosition, tmpOldQuaternion)) {
                this.position.copy(tmpOldPosition);
                this.setRotation(tmpPreviousRotation);
                this.quaternion.copy(tmpOldQuaternion);
                this.syncCollisionTransform();
                this.freezeMover();
                velocity[0] = velocity[1] = velocity[2] = 0;
                return true;
            }

            this.setUnrealScriptProperty("PhysAlpha", nextAlpha);
            if (nextAlpha === 1) {
                this.setUnrealScriptProperty("bInterpolating", false);
                this.scriptComponent.call("KeyFrameReached");
            }
        }

        velocity[0] = Math.fround((this.position.x - tmpStartPosition.x) / seconds);
        velocity[1] = Math.fround((this.position.y - tmpStartPosition.y) / seconds);
        velocity[2] = Math.fround((this.position.z - tmpStartPosition.z) / seconds);
        if (!this.getUnrealScriptProperty("bInterpolating")) this.freezeMover();
        return true;
    }

}

export default MovableObject;
