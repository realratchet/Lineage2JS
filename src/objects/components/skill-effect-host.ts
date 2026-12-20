import { Matrix4, Object3D, Quaternion, Vector3 } from "three";
import type { SkillActor_T, SkillCoords_T, SkillEffectHost_T, SkillProjectile_T, SkillScriptHost_T } from "@l2js/engine/skills/skill-effect-host";
import type { QuaternionArr, Vector3Arr, DecodeLibrary } from "@l2js/engine";
import type { IScriptFunctionDecodeInfo } from "@l2js/engine/contracts/script";
import { ScriptComponent } from "../../game/script-component";
import type { GameObject, IObject } from "../../game/components";
import type PawnCubicComponent from "@chronicle/objects/components/pawn-cubic-component";
import type BaseActor from "../../base-actor";
import type { AttackTarget_T } from "./pawn-attack-component";
import type RenderManager from "../../rendering/render-manager";
import type AnimationComponent from "./animation-component";
import type LitSkinnedMesh from "../lit-skinned-mesh";
import type PawnMovementComponent from "../../physics/components/pawn-movement-component";
import type SoundComponent from "../../audio/components/sound-component";
import type EffectsComponent from "../../rendering/components/effects-component";
import { NPawnLightComponent, type PawnLight_T } from "@chronicle/rendering/components/pawn-light-component";
import type { NpcSkillSound_T, IPawnEquipmentDecodeInfo } from "@l2js/engine/contracts/pawn";
import NProjectileComponent, { type ProjectileActor_T } from "@chronicle/physics/components/projectile-component";
import NMover from "../../physics/mover";
import type { UnScriptVM, ScriptHost_T } from "../../ue-script/vm";
import type RibbonEmitter from "../emitters/ribbon-emitter";
import { EPhysics_T } from "@l2js/engine/contracts/actor";

const tmpPosition = new Vector3();
const tmpDirection = new Vector3();
const tmpAmplitude = new Vector3();
const tmpVelocity = new Vector3();
const tmpShakePosition = new Vector3();
const tmpShakeOrigin = new Vector3();
const tmpLightPosition = new Vector3();
const tmpLightDirection = new Vector3();
const tmpLightTarget = new Vector3();
const tmpLightOffset = new Vector3();
const tmpQuaternion = new Quaternion();
const tmpMatrix = new Matrix4();

type RuntimeActor_T = Object3D & IObject & ScriptHost_T & { scriptProperties: Map<string, any>, scriptClassId: string };

export class SkillEffectHost implements SkillEffectHost_T {
    protected readonly scriptVM: UnScriptVM;
    protected readonly renderManager: RenderManager;
    protected readonly addEffectCallback: (effect: Object3D, owner: SkillActor_T | null) => void;
    protected readonly removeEffectCallback: (effect: Object3D) => void;

    public constructor(renderManager: RenderManager, addEffect: (effect: Object3D, owner: SkillActor_T | null) => void, removeEffect: (effect: Object3D) => void) {
        this.renderManager = renderManager;
        this.scriptVM = renderManager.getParent().getComponent("script");
        this.addEffectCallback = addEffect;
        this.removeEffectCallback = removeEffect;
    }

    public createEffect(caster: SkillActor_T, classId: string, assets: DecodeLibrary = null): SkillActor_T {
        const effect = assets ? this.renderManager.getParent().getComponent("asset").createScriptObject(this.renderManager, assets, classId) : this.actor(caster).getComponent<ScriptComponent>("script").createObject(classId) as any;

        if (!effect.isObject3D) throw new Error(`Skill effect '${classId}' is not an actor.`);
        return effect;
    }

    public addEffect(effect: SkillActor_T, owner: SkillActor_T | null): void {
        this.addEffectCallback(this.object(effect), owner);
        this.renderManager.skillLightProbe.add(this.object(effect));
    }
    public removeEffect(effect: SkillActor_T, fadeOut: number = 0): void {
        const object = this.object(effect);

        if (fadeOut > 0 && (object as any).isEmitterActor) {
            (object as any).kill();
            object.traverse((child: any) => {
                if (child.particlePool) child.fadeOut(fadeOut);
            });
            const lifeSpan = effect.scriptProperties.get("LifeSpan") as number;

            effect.scriptProperties.set("LifeSpan", lifeSpan > 0 ? Math.min(lifeSpan, fadeOut) : fadeOut);
            return;
        }

        this.removeEffectCallback(object);
    }
    public isAlive(actor: SkillActor_T): boolean { return !!this.object(actor).parent; }

    public isA(actor: SkillActor_T, classId: string): boolean {
        const classes = this.scriptVM.getLibrary().scriptClasses;

        for (let cls = classes[actor.scriptClassId]; cls; cls = classes[cls.superClassId])
            if (cls.id.toLowerCase() === classId.toLowerCase()) return true;

        return false;
    }

    public call(actor: SkillActor_T, name: string): void { this.script(actor).call(name); }

    public getPosition(actor: SkillActor_T, out: Vector3Arr, world: boolean = false): Vector3Arr {
        const object = this.object(actor);

        if (world) object.getWorldPosition(tmpPosition);
        else tmpPosition.copy(object.position);

        tmpPosition.toArray(out);
        return out;
    }

    public setPosition(actor: SkillActor_T, value: Vector3Arr): void { this.object(actor).position.fromArray(value); }

    public getRotation(actor: SkillActor_T, out: QuaternionArr, world: boolean = false): QuaternionArr {
        const object = this.object(actor);

        if (world) object.getWorldQuaternion(tmpQuaternion);
        else tmpQuaternion.copy(object.quaternion);

        tmpQuaternion.toArray(out);
        return out;
    }

    public setRotation(actor: SkillActor_T, value: QuaternionArr): void { this.object(actor).quaternion.fromArray(value); }
    public getCollisionRadius(actor: SkillActor_T): number { return actor.isActor ? this.actor(actor).getCollisionRadius() : Number(actor.scriptProperties.get("CollisionRadius")); }
    public getCollisionHeight(actor: SkillActor_T): number { return actor.isActor ? this.actor(actor).getCollisionHeight() : Number(actor.scriptProperties.get("CollisionHeight")); }

    public getEffectTargetLocation(actor: SkillActor_T, out: Vector3Arr): Vector3Arr {
        if (!actor.isActor) tmpPosition.set(0, 0, 0);
        (actor as unknown as AttackTarget_T).getEffectTargetLocation(tmpPosition);
        tmpPosition.toArray(out);
        return out;
    }

    public getMeshOrigin(actor: SkillActor_T, out: Vector3Arr): boolean {
        const mesh = this.mesh(actor);

        if (!mesh) return false;
        mesh.meshOrigin.toArray(out);
        return true;
    }

    public matchBone(actor: SkillActor_T, bone: string): number {
        const mesh = this.mesh(actor);

        return mesh ? (mesh as any).skeleton.matchRefBone(bone) : -1;
    }

    public getBoneCoords(actor: SkillActor_T, bone: string, out: SkillCoords_T, fallback?: number): void {
        this.animation(actor).getBoneWorldMatrix(bone, tmpMatrix, fallback);
        const elements = tmpMatrix.elements;

        tmpPosition.set(elements[12], elements[13], elements[14]).toArray(out.origin);
        tmpDirection.set(elements[0], elements[1], elements[2]).toArray(out.xAxis);
        tmpAmplitude.set(elements[4], elements[5], elements[6]).toArray(out.yAxis);
        tmpVelocity.set(elements[8], elements[9], elements[10]).toArray(out.zAxis);
    }

    public getBonePosition(actor: SkillActor_T, bone: string, out: Vector3Arr, offset?: Vector3Arr): Vector3Arr {
        const boneOffset = offset ? tmpDirection.fromArray(offset) : undefined;

        this.animation(actor).getBoneWorldPosition(bone, tmpPosition, boneOffset);
        tmpPosition.toArray(out);
        return out;
    }

    public getBoneAlias(actor: SkillActor_T, alias: string, origin: Vector3Arr): string {
        const mesh = this.mesh(actor);
        const index = mesh ? mesh.tagAliases.findIndex(name => name.toLowerCase() === alias.toLowerCase()) : -1;

        if (index < 0) {
            origin[0] = origin[1] = origin[2] = 0;
            return "None";
        }

        const tagOrigin = mesh.tagOrigins[index];
        origin[0] = tagOrigin[0];
        origin[1] = tagOrigin[1];
        origin[2] = tagOrigin[2];
        return mesh.tagNames[index];
    }

    public attachToBone(actor: SkillActor_T, effect: SkillActor_T, bone: string | number, absolute: boolean = false): boolean {
        return actor.isActor && this.actor(actor).attachObjectToBone(this.object(effect), bone, absolute);
    }

    public getDesiredRotationYaw(actor: SkillActor_T): number { return this.actor(actor).getComponent<PawnMovementComponent>("pawnMovement").getDesiredRotationYaw(); }

    public getHitNormal(actor: SkillActor_T, out: Vector3Arr): Vector3Arr {
        const normal = (this.object(actor) as any).hitActorNormal as Vector3;

        if (!normal) throw new Error(`Actor '${actor.name}' has no hit normal.`);
        normal.toArray(out);
        return out;
    }

    public adjustParticleLife(actor: SkillActor_T, time: number): void { (this.object(actor) as any).adjustParticleLife(time); }

    public setParticleScale(actor: SkillActor_T, scale: number, all: boolean = false): void {
        const object = this.object(actor);
        const apply = (child: Object3D) => {
            const emitter = child as any;

            if (all ? typeof emitter.setSizeScale === "function" : emitter.particlePool) emitter.setSizeScale(scale);
        };

        object.traverse(apply);
    }

    public setParticleDelay(actor: SkillActor_T, time: number): void {
        this.object(actor).traverse((child: any) => {
            if (child.particlePool) child.setDelayed(time);
        });
    }

    protected getWeaponMesh(actor: SkillActor_T, left: boolean) {
        const library = this.scriptVM.getHostLibrary(this.object(actor));
        const equipment = library.pawnEquipment as IPawnEquipmentDecodeInfo;
        const hand = left ? "Left" : "Right";
        const item = equipment && (equipment.items.find(item => item.bone === `${hand}HandBone`) || equipment.items.find(item => item.bone === `${hand}ArmBone`));
        const path = item ? item.mesh : left && library.npcBow ? library.npcBow.weaponMesh : null;

        if (!path) return null;
        const mesh = library.scriptMeshes[path.toLowerCase()];

        if (!mesh) throw new Error(`Pawn '${actor.name}' has no decoded weapon mesh '${path}'.`);
        return mesh;
    }

    public getWeaponLength(actor: SkillActor_T, left: boolean, scale: number = 1): number | null {
        const mesh = this.getWeaponMesh(actor, left);

        if (!mesh) return null;

        return mesh.sk_unkArr11.length ? Math.fround(mesh.weaponLength * scale) : mesh.weaponLength;
    }

    public attachTrailer(actor: SkillActor_T, assets: DecodeLibrary, shotTime: number, numPoints: number, lifeSpanOffset: number, rightHand: boolean): void {
        const mesh = this.getWeaponMesh(actor, !rightHand);

        if (!mesh || !mesh.sk_unkArr11.length || mesh.sk_unkArr11[0] <= 0) return;
        const length = mesh.sk_unkArr11[0] * mesh.meshScale[0];
        const effect = this.createEffect(actor, "LineageEffect.RibbonSet", assets);
        const emitter = this.object(effect).children[0] as RibbonEmitter;
        const bone = actor.getUnrealScriptProperty(rightHand ? "RightHandBone" : "LeftHandBone") as string;

        effect.scriptProperties.set("Physics", EPhysics_T.PHYS_None);
        effect.scriptProperties.set("LifeSpan", Math.fround(shotTime + Math.fround(lifeSpanOffset)));
        emitter.attachTrailer(bone, length, shotTime, numPoints);
        this.addEffect(effect, actor);
        this.attachToBone(actor, effect, bone);
    }

    public setSoulShotVelocity(actor: SkillActor_T, velocity: number): void {
        let index = 0;

        // SpawnNTransientEffect 0x79955f: first two emitters' StartVelocityRange.X (+0x380/+0x384).
        this.object(actor).traverse((child: any) => {
            if (child.particlePool && index++ < 2) child.setStartVelocityRangeX(velocity);
        });
        if (index < 2) throw new Error(`Soulshot '${actor.name}' has fewer than two emitters.`);
    }

    public setOpacity(actor: SkillActor_T, opacity: number): void { // AEmitter::SetOpacity 0x105d38f0
        this.object(actor).traverse((child: any) => {
            if (child.particlePool) child.multiplyOpacity(opacity);
        });
    }

    public getPartyMemberCount(): number { return this.renderManager.getParent().getComponent("network").community.partyMembers.size; }

    public createDamageEffect(actor: SkillActor_T): SkillActor_T | null {
        const effect = this.actor(actor).getComponent<EffectsComponent>("effects").createDamageEffect();

        return effect as unknown as SkillActor_T;
    }

    public isRendered(actor: SkillActor_T): boolean { return this.actor(actor).getComponent<any>("pawnRenderable").isRendered; }
    public isLowDetail(): boolean { return this.renderManager.keepMinFrameRate; }
    public playAttackSounds(actor: SkillActor_T, critical: boolean = false): void { this.actor(actor).getComponent<SoundComponent>("sound").playAttackSounds(critical); }

    public playSkillSound(actor: SkillActor_T, sound: NpcSkillSound_T, target?: SkillActor_T, assets: DecodeLibrary = null, onStarted?: (duration: number) => void): void {
        this.actor(actor).getComponent<SoundComponent>("sound").playSkillSound(sound, target ? this.actor(target) : undefined, assets, onStarted);
    }

    public addViewShakeState(duration: number, rotationScale: number, rotationFrequency: number, positionFrequency: number, amplitude: Vector3Arr, velocity: Vector3Arr, position: Vector3Arr, origin: Vector3Arr, strength: number, range: number, type?: "damage" | "upDown"): void {
        this.renderManager.addViewShakeState(
            duration,
            rotationScale,
            rotationFrequency,
            positionFrequency,
            this.vector(amplitude, tmpAmplitude),
            this.vector(velocity, tmpVelocity),
            this.vector(position, tmpShakePosition),
            this.vector(origin, tmpShakeOrigin),
            strength,
            range,
            type
        );
    }

    public triggerL2Event(name: string, position: Vector3Arr, radius: number): void { this.renderManager.triggerL2Event(name, this.vector(position), radius); }

    public addPawnLight(actor: SkillActor_T, owner: SkillActor_T | null, color: readonly number[], radius: number, lifeTime: number, position: Vector3Arr, direction: Vector3Arr, target: Vector3Arr, offset?: Vector3Arr, blink?: { period: number, phase: number }): unknown {
        const object = this.actor(actor);
        const component = object.findComponent<NPawnLightComponent>("nPawnLight") || object.addComponent(new NPawnLightComponent());
        const light = component.add(
            owner ? this.object(owner) : null,
            color,
            radius,
            lifeTime,
            position ? this.vector(position, tmpLightPosition) : null,
            direction ? this.vector(direction, tmpLightDirection) : null,
            target ? this.vector(target, tmpLightTarget) : null,
            offset ? this.vector(offset, tmpLightOffset) : null
        );

        if (blink) component.setBlink(light, blink.period, blink.phase);
        return light;
    }

    public hasPawnLight(actor: SkillActor_T, light: unknown): boolean { return !!this.actor(actor).findComponent<NPawnLightComponent>("nPawnLight")?.getLights().includes(light as PawnLight_T); }
    public removePawnLight(actor: SkillActor_T, light: unknown): void { this.actor(actor).findComponent<NPawnLightComponent>("nPawnLight")?.remove(light as PawnLight_T); }

    public getProjectile(actor: SkillActor_T): SkillProjectile_T | null {
        const projectile = this.object(actor).findComponent<NProjectileComponent>("nProjectile");

        return projectile ? this.projectile(projectile) : null;
    }

    public initProjectile(actor: SkillActor_T, caster: SkillActor_T, target: SkillActor_T, onHit: (actor: SkillActor_T, hit: boolean, impact: SkillActor_T) => void, path?: Vector3Arr[], speed: number = 0, acceleration: number = 0): SkillProjectile_T {
        const object = this.object(actor) as ProjectileActor_T;
        const source = this.actor(caster);
        const destination = target as unknown as AttackTarget_T;
        destination.getWorldPosition(tmpPosition);
        tmpPosition.z += destination.getCollisionHeight();
        const mover = path ? new NMover(object.position, tmpPosition, path as [number, number, number][], speed, acceleration) : null;
        const projectile = object.addComponent(new NProjectileComponent(this.renderManager, source, destination, (effect, hit, impact) => onHit(effect as unknown as SkillActor_T, hit, impact as unknown as SkillActor_T), mover));

        return this.projectile(projectile);
    }

    public getCubics(caster: SkillActor_T, id: number): readonly SkillActor_T[] {
        const component = this.actor(caster).findComponent<PawnCubicComponent>("pawnCubic");

        return component ? component.getCubics(id) as unknown as SkillActor_T[] : [];
    }

    public moveCubicSkill(cubic: SkillActor_T, target: SkillActor_T, currentTime: number, deltaTime: number): void {
        this.actor(cubic.scriptOwner).getComponent<PawnCubicComponent>("pawnCubic").moveSkill(this.object(cubic) as unknown as GameObject, this.actor(target), currentTime, deltaTime);
    }

    public executeProgram(caster: SkillActor_T, context: SkillScriptHost_T, program: IScriptFunctionDecodeInfo): boolean {
        this.scriptVM.setHostLibrary(context, this.scriptVM.getHostLibrary(this.object(caster)));
        return !!this.scriptVM.invoke(context, program);
    }

    protected projectile(component: NProjectileComponent): SkillProjectile_T {
        return {
            detachFromBase: () => component.detachFromBase(),
            prepareInterpolation: (factor, displacement) => component.prepareInterpolation(factor, this.vector(displacement)),
            prepareHermiteInterpolation: (displacement, rotation, duration, tangentScale, finalDirectionZ) => {
                tmpQuaternion.fromArray(rotation);
                component.prepareHermiteInterpolation(this.vector(displacement), tmpQuaternion, duration, tangentScale, finalDirectionZ);
            }
        };
    }

    protected script(actor: SkillActor_T): ScriptComponent { return this.object(actor).getComponent<ScriptComponent>("script"); }
    protected object(actor: SkillActor_T): RuntimeActor_T { return actor as unknown as RuntimeActor_T; }
    protected actor(actor: SkillActor_T): BaseActor { return actor as unknown as BaseActor; }
    protected vector(value: Vector3Arr, out: Vector3 = tmpPosition): Vector3 { return out.fromArray(value); }
    protected animation(actor: SkillActor_T): AnimationComponent { return this.actor(actor).getComponent<AnimationComponent>("animation"); }
    protected mesh(actor: SkillActor_T): LitSkinnedMesh | null { return actor.isActor ? this.actor(actor).getComponent<AnimationComponent>("animation").getMeshes().find(mesh => (mesh as any).isLitSkinnedMesh) as LitSkinnedMesh || null : null; }
}

export default SkillEffectHost;
