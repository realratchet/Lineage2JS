import { Matrix4, Vector3 } from "three";
import { GameObject, ObjectComponent } from "../../game/components";
import type BaseActor from "../../base-actor";
import type RenderManager from "../../rendering/render-manager";
import type AnimationComponent from "./animation-component";
import type PawnMovementComponent from "../../physics/components/pawn-movement-component";
import type LitSkinnedMesh from "../lit-skinned-mesh";
import type BaseEmitter from "../emitters/base-emitter";

type Cubic_T = { id: number, effect: GameObject, destination: Vector3, skillPosition: Vector3, skillTime: number };

const cubicEffects = ["a", "d", "c", "e", "b", "e", "b", "d"].map(name => `LineageEffect.s_u013_${name}`); // AddNCubic 0x789edd..0x789f51
export const CUBIC_EFFECTS = Array.from(new Set(cubicEffects)).sort();

const tmpCoords = new Matrix4();
const tmpOrigin = new Vector3();
const tmpAxis = new Vector3();
const tmpDirection = new Vector3();
const tmpSlot = new Vector3();
const tmpDelta = new Vector3();
const tmpDestination = new Vector3();
const tmpPlayerCenter = new Vector3();

export class PawnCubicComponent extends ObjectComponent<BaseActor> {
    public readonly componentName = "pawnCubic";
    protected readonly renderManager: RenderManager;
    protected readonly cubics: Cubic_T[] = [];
    protected ids: number[] = [];
    protected isSitting = false;
    protected isFakeDeath = false;

    public constructor(renderManager: RenderManager) {
        super();

        this.renderManager = renderManager;
    }

    public setPosture(isSitting: boolean, isFakeDeath: boolean): void {
        this.isSitting = isSitting;
        this.isFakeDeath = isFakeDeath;
    }

    public async setCubics(ids: number[]): Promise<void> {
        // APawn::CheckCubicStatus 0x78c560 / AddNCubic 0x789e50 insert new cubics at the front.
        for (const id of ids)
            if (id >= 1 && id <= cubicEffects.length && this.ids.length <= 3 && !this.ids.includes(id)) this.ids.unshift(id);
        this.ids = this.ids.filter(id => ids.includes(id));

        for (let i = this.cubics.length - 1; i >= 0; i--) {
            const cubic = this.cubics[i];

            if (this.ids.includes(cubic.id)) continue;
            this.renderManager.removeTransientEffect(cubic.effect);
            this.cubics.splice(i, 1);
        }

        if (this.ids.every(id => this.cubics.some(cubic => cubic.id === id))) return;

        const asset = this.renderManager.getParent().getComponent("asset");
        const library = await asset.loadCubicEffects();

        if (!this.isAttached()) return;

        for (const id of this.ids) {
            if (this.cubics.some(cubic => cubic.id === id)) continue;

            const effect = asset.createScriptObject(this.renderManager, library, cubicEffects[id - 1]) as GameObject;

            effect.position.copy(this.getParent().position);
            effect.position.z += 100;
            this.renderManager.addTransientEffect(effect, this.getParent());
            this.cubics.push({ id, effect, destination: new Vector3(), skillPosition: new Vector3(), skillTime: NaN });
        }

        this.cubics.sort((a, b) => this.ids.indexOf(a.id) - this.ids.indexOf(b.id));
    }

    protected getOwnerDirection(target: Vector3): Vector3 {
        const yaw = this.getParent().getRotationYaw() * Math.PI / 32768;

        return target.set(Math.cos(yaw), Math.sin(yaw), 0);
    }

    public getCubics(id: number): GameObject[] { return this.cubics.filter(cubic => cubic.id === id).map(cubic => cubic.effect); }

    protected updateEmitterDistance(effect: GameObject): void {
        // ANCubics::Tick C4 0x104bc90b
        const player = this.renderManager.player;
        player.getWorldPosition(tmpPlayerCenter).z += player.getCollisionHeight();
        const distance = effect.position.distanceTo(tmpPlayerCenter);
        const emitters = (effect as any).scriptProperties.get("Emitters") as BaseEmitter[];

        for (let i = 0; i < emitters.length; i++)
            if (emitters[i]) emitters[i].setDisabled(distance > 1024 || distance > 512 && distance < 1024 && i === 1);
    }

    public moveSkill(effect: GameObject, target: BaseActor, currentTime: number, deltaTime: number): void {
        const cubic = this.cubics.find(cubic => cubic.effect === effect);
        if (!cubic) throw new Error(`Unknown cubic '${effect.name}' for Pawn '${this.getParent().name}'.`);

        this.moveToSkillTarget(cubic.id, effect, target, deltaTime);
        cubic.skillTime = currentTime;
        cubic.skillPosition.copy(effect.position);
    }

    protected moveToSkillTarget(id: number, effect: GameObject, target: BaseActor, deltaTime: number): void {
        this.updateEmitterDistance(effect);

        const owner = this.getParent(), ownerPosition = owner.position;
        if (effect.position.distanceTo(ownerPosition) > 512) {
            effect.position.copy(ownerPosition);
            effect.position.z += 100;
        }

        // ANCubics::GetVelocity C4 0x104ba270
        const animation = target.findComponent<AnimationComponent>("animation");
        const mesh = animation?.getMeshes().find(mesh => (mesh as any).isLitSkinnedMesh) as LitSkinnedMesh;
        if (!mesh) return;
        if (id === 1 || id === 3 || id === 8) {
            const ownerAnimation = this.getComponent<AnimationComponent>("animation");
            const ownerMesh = ownerAnimation.getMeshes().find(mesh => (mesh as any).isLitSkinnedMesh) as LitSkinnedMesh;
            const isLying = this.getComponent<PawnMovementComponent>("pawnMovement").isDying() || this.isFakeDeath;
            const height = owner.getCollisionHeight();
            if (isLying || this.isSitting) tmpDestination.copy(ownerPosition).z += isLying ? -height * 0.5 : height;
            else {
                const index = ownerMesh.tagAliases.findIndex(name => name.toLowerCase() === "e_bone");
                ownerAnimation.getBoneWorldMatrix(index >= 0 ? ownerMesh.tagNames[index] : "None", tmpCoords, 0);
                tmpDestination.setFromMatrixPosition(tmpCoords).z += height / 3;
            }
        } else {
            const index = mesh.tagAliases.findIndex(name => name.toLowerCase() === "e_bone");
            animation.getBoneWorldMatrix(index >= 0 ? mesh.tagNames[index] : "None", tmpCoords, 0);
            tmpDestination.setFromMatrixPosition(tmpCoords);
            if (index >= 0) tmpDestination.add(tmpSlot.fromArray(mesh.tagOrigins[index]));
        }

        const speed = target.getComponent<PawnMovementComponent>("pawnMovement").getGroundSpeed() / 22;
        effect.position.addScaledVector(tmpDelta.subVectors(tmpDestination, effect.position), speed * deltaTime);
    }

    public onUpdate(currentTime: number, deltaTime: number): void {
        for (const cubic of this.cubics)
            if (cubic.skillTime !== currentTime) this.updateEmitterDistance(cubic.effect);

        this.updateFollow(deltaTime);

        for (const cubic of this.cubics)
            if (cubic.skillTime === currentTime) cubic.effect.position.copy(cubic.skillPosition);
    }

    protected updateFollow(deltaTime: number): void {
        if (!this.cubics.length) return;

        const owner = this.getParent(), ownerPosition = owner.position;
        const movement = this.getComponent<PawnMovementComponent>("pawnMovement");
        const animation = this.getComponent<AnimationComponent>("animation");
        const mesh = animation.getMeshes().find(mesh => (mesh as any).isLitSkinnedMesh) as LitSkinnedMesh;
        const isLying = movement.isDying() || this.isFakeDeath;
        const isFollowing = movement.getAcceleration().lengthSq() !== 0;
        const height = owner.getCollisionHeight();

        // ANCubics::GetVelocity 0x78a270 uses e_bone.XAxis, root.ZAxis when sitting, root.YAxis when dead.
        if (isLying || this.isSitting) {
            animation.getBoneWorldMatrix(0, tmpCoords);
            tmpOrigin.copy(ownerPosition);
            tmpOrigin.z += isLying ? -height * 0.5 : height;
            tmpAxis.setFromMatrixColumn(tmpCoords, isLying ? 1 : 2);
        } else {
            const index = mesh.tagAliases.findIndex(name => name.toLowerCase() === "e_bone");

            animation.getBoneWorldMatrix(index >= 0 ? mesh.tagNames[index] : "None", tmpCoords, 0);
            tmpOrigin.setFromMatrixPosition(tmpCoords);
            tmpOrigin.z += height / 3;
            tmpAxis.setFromMatrixColumn(tmpCoords, 0);
        }

        tmpAxis.normalize();

        for (let i = 0; i < this.cubics.length; i++) {
            const cubic = this.cubics[i];
            const effect = cubic.effect;
            const destination = cubic.destination;
            let angle = this.cubics.length === 3 ? 3 * 8192 + i * 8192 : this.cubics.length === 2 ? 3 * 8192 + i * 16384 : 3 * 8192;

            if (!isFollowing && isLying) angle += 32768;
            this.getOwnerDirection(tmpDirection).applyAxisAngle(tmpAxis, angle * Math.PI / 32768);
            tmpSlot.copy(tmpOrigin).addScaledVector(tmpDirection, owner.getCollisionRadius() * 1.5);

            if (effect.position.distanceTo(ownerPosition) > 512) {
                effect.position.copy(ownerPosition);
                effect.position.z += 100;
                destination.copy(tmpOrigin);
            }
            if (destination.lengthSq() === 0) destination.copy(tmpOrigin);

            if (owner.getUnrealScriptProperty("bGetOnVehicle")) { // GetMovementState 5, C4 0x104b9a94
                effect.position.copy(destination.copy(tmpSlot));
                continue;
            }
            if (isFollowing) {
                destination.copy(tmpSlot);
                tmpDelta.subVectors(destination, effect.position);
                tmpDelta.setLength(Math.min(tmpDelta.length(), movement.getVelocity().length() * deltaTime));
            } else {
                let speed = 1.8;

                if (effect.position.distanceTo(tmpSlot) > height * 0.2) destination.copy(tmpSlot);
                tmpDelta.subVectors(destination, effect.position);

                if (Math.abs(tmpDelta.x) < 1 && Math.abs(tmpDelta.y) < 1 && Math.abs(tmpDelta.z) < 1) {
                    const sign = destination.z >= tmpSlot.z + 2 ? -1 : 1;
                    const z = Math.random() * height * 0.25;
                    const y = Math.random() * 2 - 1;
                    const x = Math.random() * 2 - 1;

                    destination.copy(tmpSlot).add(tmpDelta.set(x, y, z).multiplyScalar(sign));
                    speed = Math.random() * movement.getGroundSpeed() * 0.0125 / 3;
                }

                tmpDelta.subVectors(destination, effect.position).multiplyScalar(speed * deltaTime);
            }

            effect.position.add(tmpDelta);
        }
    }

    public onDetach(): void {
        for (const cubic of this.cubics)
            if (cubic.effect.parent) this.renderManager.removeTransientEffect(cubic.effect);
        this.cubics.length = 0;
        this.ids.length = 0;
    }
}

export default PawnCubicComponent;
