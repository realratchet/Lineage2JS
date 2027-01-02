import { Matrix4, Object3D, Vector3 } from "three";
import { COMPONENT_EVENT_NOT_HANDLED, ComponentEventResult_T, ObjectComponent, type IObject } from "../../game/components";
import SoundComponent, { ANIMATION_NOTIFY_EVENT } from "../../audio/components/sound-component";
import Rotator, { getPawnRotation } from "../../utils/rotator";
import type ActorMeshComponent from "../../rendering/components/actor-mesh-component";
import SkillVisualEffect, { type SkillCast_T } from "@chronicle/assets/unreal/skills/skill-visual-effect";
import { getSkillHitTimeOffset, getSkillPreviewListTarget } from "@chronicle/assets/unreal/skills/skill-visual-definition";
import { getMoverImpactEffects, SHOT_ATTACK_EFFECT } from "@l2js/engine/skills/attack-impact-effects";
import SkillEffectHost from "@chronicle/objects/components/skill-effect-host";
import NProjectileComponent, { type ProjectileActor_T } from "@chronicle/physics/components/projectile-component";
import getSkillAnimation from "@chronicle/skills/skill-animation";
import type BaseActor from "../../base-actor";
import type MovableObject from "../movable-object";
import type RenderManager from "../../rendering/render-manager";
import type AnimationComponent from "./animation-component";
import type PawnEquipmentComponent from "./pawn-equipment-component";
import type { ScriptComponent } from "../../game/script-component";
import type { IAnimationNotifyDecodeInfo } from "@l2js/engine/contracts/anim-notify";
import { RideType_T, WeaponType, type NpcSkillAttack_T, type NpcSkillEffectPhase_T } from "@l2js/engine/contracts/pawn";
import type { DecodeLibrary, Vector3Arr } from "@l2js/engine";
import { getRotationQuaternionElements } from "@l2js/engine/utils/rotator";
import { EPhysics_T } from "@l2js/engine/contracts/actor";
import { minChronicle } from "../../chronicle-range";

const ATTACK_RANGE_PADDING = 20;
const SWING_TWEEN_TIME = 0.1;
const SWING_RATE_SCALE = 1.1;
const slowCasters = [12211, 12372, 12375]; // SetMagicInfo 0x104cb4f1..0x104cb507
const MAX_WAIST_PITCH = 5000; // WaistRotation 0x105dc960
const arrCastAnimationFields = ["CastShortAnimName", "CastMidAnimName", "CastLongAnimName", "CastEndAnimName", "MagicShotAnimName"] as const; // MagicCancel 0x104e5abf..0x104e5baf
const SHOT_ATTACK_FRAME = 0.816514; // ShotAttackProcess 0x105f5e66, without a frame or a notify
const SHOT_ATTACK_YAW_TOLERANCE = 0.01;
const arrPhysicalAnimations = ["atk01", "atk02", "atk03"];
const tmpNpcPosition = new Vector3();
const tmpTargetPosition = new Vector3();
const tmpEffectPosition = new Vector3();
const tmpAttackDirection = new Vector3();
const tmpArrowWorld = new Matrix4();
const tmpArrowRelative = new Matrix4();
const tmpArrowRotation = new Rotator();
const cacheTargetLocations = new WeakMap<AttackTarget_T, { time: number, location: Vector3 }>();

export type PawnAttack_T = {
    label: string;
    animation: string;
    rate: number;
    skill: NpcSkillAttack_T | null;
    bowLibrary?: DecodeLibrary;
};

export type PawnAttackSelection_T = number | "random";

export type AttackTarget_T = BaseActor | MovableObject;

export type NAttackActionParam_T = {
    targetObjectId: number;
    actionTarget: AttackTarget_T;
    damage: number;
    isMiss: boolean;
    isCritical: boolean;
    isShieldDefense: boolean;
    isSpirit: boolean;
    soulshotGrade: number;
};

function getSharedTargetLocation(target: AttackTarget_T, currentTime: number, out: Vector3): Vector3 {
    let entry = cacheTargetLocations.get(target);

    if (!entry) cacheTargetLocations.set(target, entry = { time: NaN, location: new Vector3() });
    if (entry.time !== currentTime) {
        target.getEffectTargetLocation(entry.location);
        entry.time = currentTime;
    }

    return out.copy(entry.location);
}

export class PawnAttackComponent extends ObjectComponent<BaseActor> {
    public readonly componentName = "pawnAttack";
    protected readonly renderManager: RenderManager;
    protected readonly attacks: PawnAttack_T[] = [];
    protected readonly swings: PawnAttack_T[] = [];
    protected readonly attackEffects: Object3D[] = [];
    protected readonly skillEffects: SkillVisualEffect;
    protected readonly transientSkillEffects: SkillVisualEffect;
    protected readonly transientEffects: Object3D[] = [];
    protected target: AttackTarget_T = null;
    protected requestedTarget: AttackTarget_T = null;
    protected nextAttack: PawnAttack_T = null;
    protected locList: readonly Vector3Arr[] = [];
    protected readonly associatedActors: AttackTarget_T[] = [];
    protected requestedAssociatedActors: readonly AttackTarget_T[] = null;
    protected targetExcepted = false;
    protected selection: PawnAttackSelection_T = "random";
    protected currentAttack: PawnAttack_T = null;
    protected attackStartedAt = 0;
    protected shotTriggered = false;
    protected lastShotName: string = null;
    protected maxAtkShotNum = 0;
    protected attackParams: readonly NAttackActionParam_T[] = [];
    protected stageShot = 0;
    protected stagePreShot = 0;
    protected pendingPreShot = false;
    protected pendingShot: "shot" | "finalShot" = null;
    protected readonly skillAnimations: string[] = [];
    protected readonly skillAnimationTimes: number[] = [];
    protected skillAnimationIndex = -1;
    protected flexibleAnimationIndex = -1;
    protected skillAnimationRate = 1;
    protected skillTweenTime = 0;
    protected skillShotTime = 0;
    protected isActive = false;
    protected isServerAction = false;
    protected serverHitTime = 0;
    protected lastTime = 0;
    protected isShotAttack = false;
    protected bowLibrary: DecodeLibrary = null;
    protected get isBowAttack(): boolean { return !this.isShotAttack && !!this.currentAttack?.bowLibrary; }
    protected readonly actionEndCallbacks: (() => void)[] = [];
    protected bowProjectile: ProjectileActor_T = null;
    protected bowPreShotFrame = 0;
    protected bowShotFrame = 0;
    protected waistPitch = 0;
    protected waistAngle = 0;
    protected normalRotationRate: Vector3Arr = null;

    public constructor(renderManager: RenderManager, protected readonly animationNames: readonly string[], skills: readonly NpcSkillAttack_T[], library: DecodeLibrary = null) {
        super();

        this.renderManager = renderManager;
        this.setBowLibrary(library);
        this.skillEffects = new SkillVisualEffect(new SkillEffectHost(renderManager, (effect, owner) => this.addAttackEffect(effect as any, owner as any), effect => {
            renderManager.removeTransientEffect(effect as any);
            const index = this.attackEffects.indexOf(effect as any);

            if (index >= 0) this.attackEffects.splice(index, 1);
        }));
        this.transientSkillEffects = new SkillVisualEffect(new SkillEffectHost(renderManager, (effect, owner) => {
            for (let i = this.transientEffects.length - 1; i >= 0; i--)
                if (!this.transientEffects[i].parent) this.transientEffects.splice(i, 1);
            this.transientEffects.push(effect as any);
            renderManager.addTransientEffect(effect as any, owner as any, undefined, true);
        }, effect => renderManager.removeTransientEffect(effect as any)));

        for (const skill of skills) {
            if (skill.passive) continue;
            if (!skill.animation || skill.animation.toLowerCase() === "none") continue;

            this.addSkill(skill);
        }
    }

    public onAttach(): void {
        const parent = this.getParent();
        const weapon = parent.scriptClassId ? parent.getUnrealScriptProperty("CurWeaponType") as number : 0;

        this.swings.length = 0;

        for (const physical of arrPhysicalAnimations) {
            if ((this.bowLibrary || weapon === WeaponType.WT_BOW || weapon === WeaponType.WT_THROW) && physical !== "atk01") continue;
            const name = physical[0].toUpperCase() + physical.slice(1);
            const selected = parent.scriptClassId ? (parent.getUnrealScriptProperty(`${name}AnimName`) as string[])[weapon] : physical;
            const animation = this.animationNames.find(name => name.toLowerCase() === selected.toLowerCase());
            const rate = parent.scriptClassId ? (parent.getUnrealScriptProperty(`${name}AnimRate`) as number[])[weapon] : 1;

            this.swings.push(animation ? { label: `Physical: ${animation}`, animation, rate: rate === 0 ? 1 : rate, skill: null, bowLibrary: this.bowLibrary } : null); // APawn::GetAtk01AnimRate 0x60cdb0.
        }

        this.attacks.unshift(...this.swings.filter(swing => swing));
    }

    protected setBowLibrary(library: DecodeLibrary): void {
        // NPC equipment replacement reassigns the asset tables on the pawn's library.
        this.bowLibrary = library?.npcBow ? Object.assign(Object.create(Object.getPrototypeOf(library)), library) : null;
    }

    public setWeapon(library: DecodeLibrary): void {
        for (let i = this.attacks.length - 1; i >= 0; i--)
            if (!this.attacks[i].skill) this.attacks.splice(i, 1);

        this.setBowLibrary(library);
        this.onAttach();

        if (!this.bowLibrary) return;

        const animation = this.swings[0]?.animation;
        if (this.nextAttack && !this.nextAttack.skill && !this.nextAttack.bowLibrary && this.nextAttack.animation === animation)
            this.nextAttack = this.swings[0];

        if (this.isPhysicalAttacking() && !this.isShotAttack && !this.isBowAttack && this.currentAttack.animation === animation) { // the bow finished loading during its first shot
            this.currentAttack = this.swings[0];
            this.initBowAttack();
        }
    }

    public runAfterAction(callback: () => void): void { // UGameEngine::OnEquipItem C4 0x104756d0 queues a ChangeItemAction while NPrimeActionID is set
        if (this.hasAction() && this.selection !== "random") this.actionEndCallbacks.push(callback);
        else callback();
    }

    protected runActionEndCallbacks(): void { // APawn::NActionStop C4 0x105f6740 runs callbacks before OnAttack 0x104745c0 reads the weapon.
        for (const callback of this.actionEndCallbacks.splice(0)) callback();
    }

    public isAttacking(): boolean { return this.currentAttack !== null; }
    public hasAction(): boolean { return this.isActive || this.currentAttack !== null; }
    public isPhysicalAttacking(): boolean { return this.currentAttack !== null && !this.currentAttack.skill; }
    public getActionTarget(): AttackTarget_T { return this.target; }

    public addSkill(skill: NpcSkillAttack_T): number {
        const animation = skill.animation || null;

        const attack = { label: `Skill ${skill.id}: ${skill.name}`, animation, rate: 1, skill };
        const index = this.attacks.findIndex(entry => entry.skill?.id === skill.id && entry.skill.level === skill.level && entry.animation === animation);

        if (index < 0) return this.attacks.push(attack) - 1;
        this.attacks[index] = attack;
        return index;
    }

    public onDetach(): void {
        const parent = this.getParent();

        this.detachSkillVisuals();
        for (const [visual, effects] of [[this.transientSkillEffects, this.transientEffects], [this.skillEffects, this.attackEffects]] as const) {
            if (this.renderManager.isRetainingSkillVisual(visual)) continue;
            for (const effect of effects)
                if (effect.parent && (!(effect as any).scriptOwner || (effect as any).scriptOwner === parent)) this.renderManager.removeTransientEffect(effect);
            effects.length = 0;
            visual.clear();
        }
        this.bowProjectile = null;
        this.target = null;
        this.requestedTarget = null;
        this.nextAttack = null;
        this.locList = [];
        this.associatedActors.length = 0;
        this.requestedAssociatedActors = null;
        this.targetExcepted = false;
        this.currentAttack = null;
        this.attackParams = [];
        this.shotTriggered = false;
        this.lastShotName = null;
        this.stageShot = 0;
        this.stagePreShot = 0;
        this.pendingPreShot = false;
        this.pendingShot = null;
        this.isActive = false;
        this.runActionEndCallbacks();
    }

    public detachSkillVisuals(): void {
        const caster = this.getParent();

        if (this.bowProjectile?.parent) this.renderManager.removeTransientEffect(this.bowProjectile);
        this.bowProjectile = null;

        for (const [visual, effects] of [[this.skillEffects, this.attackEffects], [this.transientSkillEffects, this.transientEffects]] as const) {
            if (this.renderManager.isRetainingSkillVisual(visual)) continue;
            visual.detachCaster(caster);
            if (!visual.hasActiveEffects() && !effects.some(effect => (effect as Object3D & IObject).findComponent("nProjectile"))) continue;

            this.renderManager.retainSkillVisual(visual, effects, caster);
            for (const effect of effects)
                if ((visual.ownsProjectile(effect as any) || (effect as Object3D & IObject).findComponent("nProjectile")) && (effect as any).scriptOwner === caster) caster.loseScriptChild(effect);
        }
    }

    public onEvent(type: string, data: unknown): ComponentEventResult_T<void> {
        if (type !== ANIMATION_NOTIFY_EVENT) return COMPONENT_EVENT_NOT_HANDLED;

        const notify = data as IAnimationNotifyDecodeInfo;

        if (!this.currentAttack || this.currentAttack.skill?.castStyle === 0 || notify.object?.type !== "native") return COMPONENT_EVENT_NOT_HANDLED;
        if (!this.currentAttack.skill && (this.isBowAttack || this.isShotAttack)) return COMPONENT_EVENT_NOT_HANDLED;

        const name = notify.object.className.toLowerCase();

        // Engine.dll AnimNotify_AttackPreShot 0x94c8d5..0x94c8e8: active skill action only.
        if (name === "animnotify_attackpreshot") {
            if (this.currentAttack.skill) this.pendingPreShot = true;
            return;
        }
        if (name !== "animnotify_attackshot") return COMPONENT_EVENT_NOT_HANDLED;

        if (!this.currentAttack.skill) {
            this.triggerAttackShot();
            return;
        }

        // Engine.dll AnimNotify_AttackShot::Notify 0x94c34d / 0x94c368.
        const finalShot = notify.object.objectName === this.lastShotName;

        if (finalShot || this.currentAttack.skill.isMultiShot) this.pendingShot = finalShot ? "finalShot" : "shot";
    }

    public onUpdate(currentTime: number, deltaTime: number): void {
        this.lastTime = currentTime;
        this.skillEffects.update(currentTime);
        this.transientSkillEffects.update(currentTime);
        this.updateWaistRotation(deltaTime);

        if (!this.isActive) return;

        // Engine.dll MagicProcess 0x7b5051..0x7b508d: consume PreShot before Shot.
        if (this.pendingPreShot) {
            this.stagePreShot++;
            this.triggerPhase("preshot", currentTime);
            this.pendingPreShot = false;
        }
        if (this.pendingShot) {
            this.triggerShot(currentTime, this.pendingShot === "finalShot");
            this.pendingShot = null;
        }

        const parent = this.getParent();

        if (this.currentAttack) {
            if (this.currentAttack.skill) {
                if (this.currentAttack.skill.castStyle !== 0 && this.updateSkillAnimation(currentTime)) return;
            } else if (parent.isPlayingOneShotAnimation(this.currentAttack.animation)) {
                this.updateShot(parent, currentTime);
                return;
            }

            this.updateShot(parent, currentTime, true);

            if (this.skillEffects.hasPending()) return;

            this.currentAttack = null;

            if (this.selection !== "random") {
                this.finish();
                return;
            }
        }

        if (!this.currentAttack && this.selection === "random" && !this.nextAttack)
            this.nextAttack = this.attacks[Math.floor(Math.random() * this.attacks.length)];

        const target = this.requestedTarget;
        let attack = this.nextAttack;

        if (!attack) throw new Error(`NPC attack '${this.selection}' does not exist.`);
        // Engine.dll SetMagicInfo 0x79b469/0x79b47b stores full packet time; InitSkillProcess 0x798aff reads it.
        if (this.isServerAction && attack.skill) attack = { ...attack, skill: { ...attack.skill, hitTime: this.serverHitTime, previewTarget: undefined } };

        const rangeTarget = attack.skill?.previewTarget === "self" ? parent : target;

        if (!this.isServerAction) {
            parent.getWorldPosition(tmpNpcPosition);
            rangeTarget.getWorldPosition(tmpTargetPosition);

            const range = attack.skill ? attack.skill.castRange : attack.bowLibrary?.npcBow.attackRange;
            const attackRange = parent.getCollisionRadius() + target.getCollisionRadius() + (range === undefined ? ATTACK_RANGE_PADDING : Math.max(0, range));
            const dx = tmpTargetPosition.x - tmpNpcPosition.x;
            const dy = tmpTargetPosition.y - tmpNpcPosition.y;

            if (dx * dx + dy * dy - attackRange * attackRange > 1e-5) {
                if (!parent.isLocomoting()) parent.goToActor(rangeTarget, attackRange);
                return;
            }
        }

        if (this.isSkillBlocked(attack.skill)) {
            this.finish();
            return;
        }

        this.isShotAttack = !attack.skill && this.isWyvernRide();
        parent.stopMoving();
        parent.faceActor(rangeTarget === parent ? null : target); // SwordAttackProcess C4 0x105f754b sets DesiredRotation on every tick.
        if (this.isShotAttack && !this.isFacing(target)) return; // ShotAttackProcess 0x105f5d79

        this.target = attack.skill?.previewTarget === "self" ? parent : this.requestedTarget;
        this.associatedActors.length = 0;
        if (this.requestedAssociatedActors) this.associatedActors.push(...this.requestedAssociatedActors);
        // The preview has no server to supply AssociatedActor.
        else if (attack.skill) {
            const listTarget = getSkillPreviewListTarget(attack.skill);

            if (listTarget) this.associatedActors.push(listTarget === "selected" ? this.requestedTarget : this.target);
        }
        this.nextAttack = null;
        this.currentAttack = attack;
        this.attackStartedAt = currentTime;
        this.shotTriggered = false;
        this.stageShot = 0;
        this.stagePreShot = 0;
        this.pendingPreShot = false;
        this.pendingShot = null;
        if (attack.skill) {
            if (attack.skill.castStyle === 0) {
                // Engine.dll OnReceiveMagicSkillUse 0x7506b5..0x75075a: transient effects bypass MagicProcess.
                this.skillShotTime = 0;
                this.lastShotName = null;
                this.shotTriggered = this.skillEffects.start(this.getSkillCast(), currentTime);
            } else {
                this.initSkillAnimation(attack);
                this.setSkillRotationRate();
                this.skillEffects.start(this.getSkillCast(), currentTime);
                this.updateSkillAnimation(currentTime);
            }
        } else {
            const rate = attack.rate * (parent.scriptClassId ? parent.getUnrealScriptProperty("AttackSpeedRate") as number : 1);

            if (!Number.isFinite(rate) || rate <= 0) throw new Error(`Pawn '${parent.name}' has invalid attack rate '${rate}'.`);

            if (this.isBowAttack || this.isShotAttack) parent.playAnimation(attack.animation, 0.2 / rate, rate, false, true); // BowAttackProcess 0x8c6b9f..0x8c6bcd, ShotAttackProcess 0x105f5dda.
            else parent.playAnimation(attack.animation, SWING_TWEEN_TIME / rate, rate * SWING_RATE_SCALE, false, true); // SwordAttackProcess 0x8c75f6..0x8c762b.

            if (!this.isBowAttack && !this.isShotAttack && parent.ridePawn) {
                const rider = parent.ridePawn;
                const animation = (rider.getUnrealScriptProperty("RiderAtkAnimName") as string[])[rider.getUnrealScriptProperty("CurRideType") as number];

                if (animation.toLowerCase() !== "none") rider.playAnimation(animation, SWING_TWEEN_TIME / rate, rate * SWING_RATE_SCALE, false, true);
            }

            this.initAttackShots(parent);
            if (this.isShotAttack) this.initShotAttack();
            else if (this.isBowAttack) this.initBowAttack();
        }
    }

    protected isWyvernRide(): boolean { // OnAttack 0x104746d3
        const parent = this.getParent(), rider = parent.ridePawn;

        return !!rider && parent.rideType === RideType_T.RD_WYVERN && !!rider.getUnrealScriptProperty("bRide");
    }

    protected isFacing(target: Object3D): boolean {
        const parent = this.getParent();

        parent.getWorldPosition(tmpNpcPosition);
        target.getWorldPosition(tmpTargetPosition);
        const difference = Math.atan2(tmpTargetPosition.y - tmpNpcPosition.y, tmpTargetPosition.x - tmpNpcPosition.x) - parent.rotation.z - Math.PI / 2;

        return target === parent || Math.abs(Math.atan2(Math.sin(difference), Math.cos(difference))) < SHOT_ATTACK_YAW_TOLERANCE;
    }

    protected setSkillRotationRate(): void { // MagicProcess 0x104e4f7d
        const parent = this.getParent();

        if (!parent.scriptClassId) return;

        this.normalRotationRate = [...parent.getUnrealScriptProperty("RotationRate") as Vector3Arr];
        parent.setUnrealScriptProperty("RotationRate", [0, parent.getUnrealScriptProperty("bNpc") && slowCasters.includes(parent.getUnrealScriptProperty("NpcClassID") as number) ? 0x3a2e : 0x50000, 0]);
    }

    protected initSkillAnimation(attack: PawnAttack_T): void {
        const parent = this.getParent();
        const animation = this.getComponent<AnimationComponent>("animation");
        const skill = attack.skill;
        const speed = parent.getUnrealScriptProperty("SkillSpeedRate") as number;
        const names = this.skillAnimations;
        const times = this.skillAnimationTimes;

        if (!Number.isFinite(speed) || speed <= 0) throw new Error(`${parent.name} has invalid SkillSpeedRate '${speed}'.`);

        names.length = 0;
        times.length = 0;
        this.skillAnimationIndex = -1;
        this.flexibleAnimationIndex = -1;
        this.skillShotTime = 0;
        this.lastShotName = null;

        this.selectSkillAnimations(attack);
        if (names.length === 0) return;
        if (this.isServerAction && this.serverHitTime <= 0.5) {
            const name = names.slice().reverse().find(name => animation.getAnimationClip(name));

            names.length = 0;
            if (!name) return;

            names.push(name);
            times.push(animation.getAnimationClip(name).duration);
            this.skillAnimationRate = 1;
            this.skillTweenTime = 0;
            this.skillShotTime = 0;
            return;
        }

        this.initSkillTimes(skill, speed);
    }

    protected selectSkillAnimations(attack: PawnAttack_T): void {
        const parent = this.getParent();
        const animation = this.getComponent<AnimationComponent>("animation");
        const names = this.skillAnimations;
        const selected = getSkillAnimation(parent, attack.skill.animationCategory);

        names.push(...selected.names);
        this.flexibleAnimationIndex = selected.flexibleIndex;
        // Engine.dll SetSkillAnim 0x7977ca..0x797825: mobskillanimgrp replaces only the NPC's final slot.
        if (attack.animation && (parent.getUnrealScriptProperty("bNpc") || animation.getAnimationClip(attack.animation))) names[Math.max(0, names.length - 1)] = attack.animation;
        if (!parent.getUnrealScriptProperty("bNpc") && attack.animation && !names.some(name => animation.getAnimationClip(name))) {
            const fallback = getSkillAnimation(parent, "C");

            names.length = 0;
            names.push(...fallback.names);
            this.flexibleAnimationIndex = fallback.flexibleIndex;
        }
    }

    protected initSkillTimes(skill: NpcSkillAttack_T, speed: number): void {
        const animation = this.getComponent<AnimationComponent>("animation");
        const names = this.skillAnimations;
        const times = this.skillAnimationTimes;
        let totalTime = 0;
        let notifyTime = 0;
        let shotIndex = -1;

        // Engine.dll InitSkillProcess 0x798998..0x798a94.
        for (let i = names.length - 1; i >= 0; i--) {
            const clip = animation.getAnimationClip(names[i]);

            times[i] = clip && i !== this.flexibleAnimationIndex ? clip.duration : 0;
            if (!times[i]) continue;

            if (notifyTime !== 0) totalTime += times[i];
            else {
                const notifications = (clip as any).animationNotifies as IAnimationNotifyDecodeInfo[];
                let frame = 0;

                for (let j = (notifications?.length || 0) - 1; j >= 0; j--) {
                    const object = notifications[j].object;

                    if (object?.type !== "native" || object.className.toLowerCase() !== "animnotify_attackshot") continue;
                    this.lastShotName = object.objectName;
                    frame = notifications[j].time;
                    break;
                }

                shotIndex = i;
                totalTime = notifyTime = frame * times[i];
            }
        }

        if (totalTime === 0) {
            shotIndex = times.length - 1;
            notifyTime = times[shotIndex];
            for (const time of times) totalTime += time;
        }

        const epsilon = getSkillHitTimeOffset(skill);
        const hitTime = skill.hitTime - epsilon;
        const flexible = this.flexibleAnimationIndex;

        // Engine.dll InitSkillProcess 0x798af9..0x798bb2.
        this.skillTweenTime = flexible < 0 ? 0.2 : 0.2 / speed;
        this.skillAnimationRate = flexible < 0 ? totalTime / (hitTime - 0.2) : speed;
        if (flexible >= 0) {
            times[flexible] = hitTime - (totalTime + 0.2) / speed;
            if (times[flexible] < 0 && hitTime - this.skillTweenTime > 0.0001) {
                this.skillAnimationRate = totalTime / (hitTime - this.skillTweenTime);
                times[flexible] = 0;
            }
        }

        let elapsed = this.skillTweenTime;
        for (let i = 0; i < times.length; i++) {
            if (i === shotIndex) this.skillShotTime = elapsed + (this.skillAnimationRate > 0 ? notifyTime / this.skillAnimationRate : 0);
            times[i] = elapsed + (i === flexible || this.skillAnimationRate <= 0 ? times[i] : times[i] / this.skillAnimationRate);
            if (i === 0 && i !== flexible && this.skillAnimationRate > 0 && epsilon >= 0.15) times[i] -= times[i] / hitTime * 0.15;
            elapsed = times[i];
        }
    }

    protected updateSkillAnimation(currentTime: number): boolean {
        const elapsed = (currentTime - this.attackStartedAt) / 1000;

        // Engine.dll MagicProcess 0x7b5110..0x7b5298: skip zero-length slots and advance by stage time.
        while (this.skillAnimationIndex < 0 || elapsed > this.skillAnimationTimes[this.skillAnimationIndex]) {
            const index = ++this.skillAnimationIndex;

            if (index >= this.skillAnimations.length) return false;
            if (this.skillAnimationTimes[index] <= 0) continue;

            const name = this.skillAnimations[index];
            const isNone = name.toLowerCase() === "none";
            if (!isNone && !this.getComponent<AnimationComponent>("animation").getAnimationClip(name)) continue;
            // Engine.dll USkeletalMeshInstance::PlayAnim 0x94406b: negative rates are rejected.
            if (!isNone && this.skillAnimationRate >= 0)
                this.getParent().playAnimation(name, elapsed === 0 ? this.skillTweenTime : 0, this.skillAnimationRate, index === this.flexibleAnimationIndex, true);
            break;
        }

        return this.skillAnimationIndex < this.skillAnimations.length;
    }

    public getAttacks(): readonly PawnAttack_T[] { return this.attacks; }

    public replaceTarget(actor: BaseActor, replacement: BaseActor): void {
        if (this.target === actor) this.target = replacement;
        if (this.requestedTarget === actor) this.requestedTarget = replacement;
        for (let i = 0; i < this.associatedActors.length; i++)
            if (this.associatedActors[i] === actor) this.associatedActors[i] = replacement;
        if (this.requestedAssociatedActors) this.requestedAssociatedActors = this.requestedAssociatedActors.map(target => target === actor ? replacement : target);
        this.attackParams = this.attackParams.map(hit => hit.actionTarget === actor ? { ...hit, actionTarget: replacement } : hit);
        this.skillEffects.replaceTarget(actor, replacement);
        this.transientSkillEffects.replaceTarget(actor, replacement);
    }

    public releaseTarget(actor: BaseActor): void { // APawn::SpelledTargetDestroyNotify C4 0x104e6060
        if (this.target === actor && this.currentAttack?.skill) this.stop();
        for (let i = this.associatedActors.length - 1; i >= 0; i--)
            if (this.associatedActors[i] === actor) this.associatedActors.splice(i, 1);
    }

    public attackFromServer(hits: readonly NAttackActionParam_T[]): void {
        const parent = this.getParent(), target = hits[0].actionTarget;

        this.stop();
        const swing = this.swings[this.isWyvernRide() ? 0 : Math.floor(Math.random() * this.swings.length)];

        if (!swing) { // SwordAttackProcess C4 0x105f7686: an absent clip ends the action after the first turn
            parent.stopMoving();
            parent.turnToActor(target);
            parent.playMovementAnimation("idle");
            return;
        }

        this.attack(target, this.attacks.indexOf(swing));
        this.attackParams = hits;
        this.isServerAction = true;
    }

    protected isSkillBlocked(skill: NpcSkillAttack_T): boolean { return !!skill && skill.castStyle !== 0 && this.getParent().getUnrealScriptProperty("SkillSpeedRate") === 0; } // InitSkillProcess 0x104c88e4: speed 0 starts no action.

    public castFromServer(target: AttackTarget_T, skill: NpcSkillAttack_T, hitTime: number, associatedActors: readonly AttackTarget_T[], targetExcepted: boolean, elapsed: number = 0, locList: readonly Vector3Arr[] = []): void {
        if (!Number.isFinite(hitTime)) throw new Error(`Invalid server cast time '${hitTime}'.`);

        if (this.isSkillBlocked(skill)) return;

        skill = { ...skill, previewTarget: undefined };
        this.attack(target, this.addSkill(skill), locList, associatedActors, targetExcepted, true);
        if (skill.castStyle === 0) return;
        this.serverHitTime = Math.max(0, hitTime - elapsed);
        this.isServerAction = true;
    }

    public attachSkillVisual(skill: NpcSkillAttack_T, target: AttackTarget_T, hitTime: number, associatedActors: readonly AttackTarget_T[], elapsed: number, locList: readonly Vector3Arr[] = []): void {
        if (this.isSkillBlocked(skill)) return;

        skill = { ...skill, previewTarget: undefined };
        const remaining = Math.max(0, hitTime - elapsed);
        const cast: SkillCast_T = { skill, caster: this.getParent(), target, associatedActors, locList, targetExcepted: associatedActors.length > 0, stageShot: 1, stagePreShot: 0, finalShot: true, shotTime: remaining, firstShotTime: remaining };

        if (skill.castStyle === 0) {
            this.transientSkillEffects.start(cast, this.lastTime);
            return;
        }
        const current = this.currentAttack?.skill;
        const pending = this.selection !== "random" ? this.nextAttack?.skill : null;

        if (this.isActive && !current && pending && pending.id === skill.id && pending.level === skill.level) {
            Object.assign(pending, { visual: skill.visual, flyingTime: skill.flyingTime, sounds: skill.sounds, assets: skill.assets });
            return;
        }

        if (current && current.id === skill.id && current.level === skill.level) Object.assign(current, { visual: skill.visual, flyingTime: skill.flyingTime, sounds: skill.sounds, assets: skill.assets, visualTimeScale: hitTime > 0 ? remaining / hitTime : 0 });
        skill.visualTimeScale = hitTime > 0 ? remaining / hitTime : 0;

        if (remaining > 0 && this.isActive && current && current.id === skill.id && current.level === skill.level && !this.shotTriggered) {
            this.skillEffects.start({ ...cast, stageShot: 0, finalShot: false }, this.lastTime);
            return;
        }

        if (current && current.id === skill.id && current.level === skill.level) this.shotTriggered = true;

        if (skill.visual.effects.some(effect => effect.phase === "preshot")) {
            this.transientSkillEffects.notify("preshot", this.lastTime, { ...cast, stagePreShot: 1 });
            this.transientSkillEffects.notify("preshot", this.lastTime, { ...cast, stagePreShot: 2 });
        }

        const projectile = this.transientSkillEffects.notify("shot", this.lastTime, cast);

        if (!projectile) this.transientSkillEffects.notify("explosion", this.lastTime, cast);
    }

    public setSkillTargets(skillId: number, actors: readonly AttackTarget_T[], target: AttackTarget_T = undefined): void {
        this.skillEffects.setSkillTargets(skillId, actors);
        this.transientSkillEffects.setSkillTargets(skillId, actors);
        const attack = this.currentAttack || (this.selection !== "random" ? this.nextAttack : null);

        if (!this.isActive || !attack || !attack.skill || attack.skill.id !== skillId) return;

        if (target !== undefined) {
            this.requestedTarget = this.target = target;
            const parent = this.getParent();
            parent.faceActor(target === parent ? null : target);
        }
        this.requestedAssociatedActors = actors;
        this.associatedActors.length = 0;
        this.associatedActors.push(...actors);
        this.targetExcepted = actors.length > 0; // AddAssociatedActorNotify 0x79821a..0x798239.
    }

    public attack(target: AttackTarget_T, selection: PawnAttackSelection_T, locList: readonly Vector3Arr[] = [], associatedActors: readonly AttackTarget_T[] = null, targetExcepted: boolean = false, isServerAction: boolean = false): void {
        if (!target && (!isServerAction || selection === "random" || !this.attacks[selection]?.skill)) throw new Error("NPC attack has no target.");
        if (this.attacks.length === 0) throw new Error(`${this.getParent().name || "NPC"} has no attacks.`);
        if (selection !== "random" && !this.attacks[selection]) throw new Error(`NPC attack '${selection}' does not exist.`);
        if (!Array.isArray(locList) || locList.some(location => !Array.isArray(location) || location.length !== 3 || !location.every(Number.isFinite))) throw new Error(`NPC skill locations must be XYZ triples of finite numbers.`);
        if (associatedActors !== null && (!Array.isArray(associatedActors) || associatedActors.some(actor => actor !== null && !(actor as BaseActor)?.isActor && !(actor as MovableObject)?.isMovableObject))) throw new Error(`NPC skill associated actors must be pawns, movers or null.`);
        if (typeof targetExcepted !== "boolean") throw new Error(`NPC skill targetExcepted must be a boolean.`);

        const parent = this.getParent();

        const attack = selection === "random" ? null : this.attacks[selection], skill = attack?.skill;

        if (skill && skill.castStyle !== 0 && !parent.getUnrealScriptProperty("bNpc") && !skill.animation && !skill.animationCategory) return;

        if (skill && skill.castStyle === 0) {
            if (!skill.visual) return;
            const cast: SkillCast_T = { skill, caster: parent, target, associatedActors: associatedActors || [], locList, targetExcepted, stageShot: 0, stagePreShot: 0, finalShot: false, shotTime: 0, firstShotTime: 0 };

            if (!this.transientSkillEffects.start(cast, this.lastTime)) this.finish();
            return;
        }

        this.stop();
        this.isServerAction = isServerAction;
        this.requestedTarget = target;
        this.requestedAssociatedActors = associatedActors && associatedActors.slice();
        // Server supplies bTargetExcepted; Engine.dll AddAssociatedActorNotify 0x798239 sets Pawn+0x500.
        this.targetExcepted = targetExcepted;
        this.target = skill?.previewTarget === "self" ? parent : target;
        this.locList = locList.map(location => location.slice() as Vector3Arr);
        this.selection = selection;
        this.nextAttack = attack;
        this.currentAttack = null;
        this.shotTriggered = false;
        this.lastShotName = null;
        this.stageShot = 0;
        this.stagePreShot = 0;
        this.pendingPreShot = false;
        this.pendingShot = null;
        this.isActive = true;
        parent.stopMoving();
        parent.faceActor(null);
        parent.playMovementAnimation("idle");
    }

    public stop(): void {
        this.skillEffects.clearSkillTargets();
        this.transientSkillEffects.clearSkillTargets();
        if (!this.isActive && !this.currentAttack) return;

        this.skillEffects.cancel();
        if (this.bowProjectile?.parent) this.renderManager.removeTransientEffect(this.bowProjectile);

        const tweenTime = this.getStopTweenTime();

        this.finish(false);
        if (tweenTime !== null) this.getParent().playMovementAnimation("idle", tweenTime);
    }

    protected getStopTweenTime(): number | null { // AttackStop 0x105f63f1..0x105f6433 and MagicCancel 0x104e5abf..0x104e5bcf leave every other animation running.
        const parent = this.getParent(), clip = parent.getAnimationAction()?.getClip().name.toLowerCase();

        if (!this.currentAttack || !clip) return null;
        if (!this.currentAttack.skill) return clip === this.currentAttack.animation.toLowerCase() ? 0.1 : null;

        const weapon = parent.getUnrealScriptProperty("CurWeaponType") as number;

        return arrCastAnimationFields.some(field => (parent.getUnrealScriptProperty(field) as string[])[weapon].toLowerCase() === clip) ? 0 : null;
    }

    public clear(): void {
        this.stop();
        this.skillEffects.clear();
        for (const effect of this.attackEffects)
            if (effect.parent) this.renderManager.removeTransientEffect(effect);

        this.attackEffects.length = 0;
    }

    protected finish(playsIdle: boolean = true): void {
        const parent = this.getParent();

        this.associatedActors.length = 0;
        this.requestedAssociatedActors = null;
        this.targetExcepted = false;
        this.target = null;
        this.requestedTarget = null;
        this.nextAttack = null;
        this.currentAttack = null;
        this.bowProjectile = null;
        this.attackParams = [];
        this.shotTriggered = false;
        this.lastShotName = null;
        this.stageShot = 0;
        this.stagePreShot = 0;
        this.pendingPreShot = false;
        this.pendingShot = null;
        this.isActive = false;
        if (this.normalRotationRate) parent.setUnrealScriptProperty("RotationRate", this.normalRotationRate);
        this.normalRotationRate = null;
        if (!this.isServerAction) parent.stopMoving();
        parent.faceActor(null);
        if (playsIdle) parent.playMovementAnimation("idle");
        this.runActionEndCallbacks();
    }

    protected updateShot(parent: BaseActor, currentTime: number, force: boolean = false): void {
        if (this.shotTriggered || this.currentAttack.skill?.castStyle === 0) return;
        if (this.isShotAttack && !this.currentAttack.skill) {
            this.updateShotAttack(force);
            return;
        }
        if (!this.currentAttack.skill && this.isBowAttack) {
            this.updateBowAttack(this.currentAttack.bowLibrary, force);
            return;
        }
        // Engine.dll MagicProcess 0x7b516a: synthesize FinalShot only without LastShotName.
        if (this.currentAttack.skill) {
            if (!force || this.lastShotName) return;
        } else if (this.lastShotName && !force) return;

        const action = parent.getAnimationAction();
        const clip = action ? action.getClip() : null;
        const frame = action && clip.duration > 0 ? action.time / clip.duration : 1;
        const attackEffectFrame = clip ? Number((clip as any).attackEffectFrame) || 0 : 0;

        if (!force && frame < attackEffectFrame) return;

        this.triggerShot(currentTime);
    }

    public getWaistPitch(): number { return this.waistPitch; }

    protected hasWaistRotation(): boolean { // APawn::CheckWaistRotation
        if (!this.currentAttack) return false;

        const skill = this.currentAttack.skill;

        return !skill || this.target !== this.getParent() && [3, 5, 8].includes(skill.castStyle);
    }

    protected updateWaistRotation(deltaTime: number): void { // UpdateWaistRotation 0x105de960
        if (!this.currentAttack && this.waistPitch === 0) return;

        const parent = this.getParent();

        if (!parent.scriptClassId || !parent.getUnrealScriptProperty("bSpineRotation")) return;

        const network = this.renderManager.getParent().getComponent("network");
        const target = this.hasWaistRotation() && network?.isInWorld() ? network.getSelectedActorOf(parent) : null;
        let pitch = 0;

        if (target) {
            getSharedTargetLocation(target, this.lastTime, tmpTargetPosition).sub(tmpEffectPosition.fromArray(parent.getUnrealScriptProperty("Location") as Vector3Arr));
            if (this.waistAngle > 0) tmpTargetPosition.z += tmpTargetPosition.length() * Math.tan(this.waistAngle);
            pitch = Math.trunc(Math.atan2(tmpTargetPosition.z, Math.hypot(tmpTargetPosition.x, tmpTargetPosition.y)) * 32768 / Math.PI);
        }

        if (pitch === this.waistPitch && pitch === 0) return;

        const step = Math.trunc((parent.getUnrealScriptProperty("AttackSpeedRate") as number) * 32768) * deltaTime, delta = pitch - this.waistPitch;

        if (Math.abs(delta) > step) pitch = Math.trunc(this.waistPitch + Math.sign(delta) * step);
        this.waistPitch = Math.max(-MAX_WAIST_PITCH, Math.min(MAX_WAIST_PITCH, pitch));
        parent.getComponent<AnimationComponent>("animation").setBoneDirection(parent.getUnrealScriptProperty("SpineBone") as string, this.waistPitch * Math.PI / 32768);
    }

    protected initBowAttack(): void {
        const clip = this.getParent().getAnimationAction().getClip() as any;

        this.bowProjectile = null;
        this.waistAngle = 0;
        this.bowPreShotFrame = clip.attackEffectFrame;
        this.bowShotFrame = clip.attackEndEffectFrame;
        // Engine.dll BowAttackProcess 0x8c6c29 / 0x8c6e8c; AnimGetAttackShotNotifyTime 0x949c0d..0x949c5f keeps the last matching notify.
        for (const notify of clip.animationNotifies as IAnimationNotifyDecodeInfo[]) {
            if (notify.object?.type !== "native") continue;
            const name = notify.object.className.toLowerCase();

            if (clip.attackEffectFrame === 0 && name === "animnotify_attackpreshot") this.bowPreShotFrame = notify.time; // 0x8c6c34 compares with 0.0
            if (clip.attackEndEffectFrame === 0 && name === "animnotify_attackshot") this.bowShotFrame = notify.time;
        }
    }

    protected updateBowAttack(library: DecodeLibrary, force: boolean): void {
        const bow = library.npcBow;
        const parent = this.getParent();
        const action = parent.getAnimationAction();
        const frame = action ? action.time / action.getClip().duration : 1;

        if (!this.bowProjectile && (force || frame >= this.bowPreShotFrame)) {
            const target = this.target;

            if (!target || !target.parent) return;

            const param = this.attackParams[0];
            const asset = this.renderManager.getParent().getComponent("asset");
            const arrow = parent.getComponent<ScriptComponent>("script").createObject(bow.projectile || "LineageEffect.NArrow", classId => asset.createScriptObject(this.renderManager, library, classId)) as unknown as ProjectileActor_T;
            const properties = arrow.scriptProperties;

            parent.getWorldPosition(arrow.position);
            getPawnRotation(parent, arrow.quaternion);
            if (!bow.projectile) {
                // Engine.dll SetAtkArrow 0x8c04ae..0x8c0515 scales only DrawScale3D.X by sqrt(radius*height)/sqrt(207).
                const scale = Math.sqrt(parent.getCollisionRadius() * parent.getCollisionHeight() / 207);

                properties.get("DrawScale3D")[0] *= scale;
                arrow.scale.x *= scale;
            }
            const projectile = arrow.addComponent(new NProjectileComponent(this.renderManager, parent, target, (_arrow, hitActor, impactActor) => {
                const target = properties.get("TargetActor") as BaseActor;

                // Engine.dll ANProjectile::processHitWall 0x78d5b0: physical impact sounds/light are deferred until arrival.
                if (!properties.get("Owner") || !hitActor || impactActor !== target || param?.isMiss) return false;

                this.actionAttack(target, param);
                // APawn::AttackedNotify 0x105ee8c5..0x105eeed1; physical BowAttackProcess uses ActionID 2.
                properties.set("LifeSpan", !param?.isSpirit && param?.isShieldDefense ? 0.1 : this.isPhysicalAttacking() && this.currentAttack.bowLibrary?.npcBow.projectile ? 2 : 16); // 2 s while the thrower is still in ActionID 6, C4 0x105ee8d8
                const mesh = arrow.findComponent<ActorMeshComponent>("actorMesh")?.getMesh();

                if (!mesh) return false;

                tmpAttackDirection.set(1, 0, 0).applyQuaternion(arrow.quaternion);
                // APawn::AttackedNotify 0x105ee9d3 uses ULodMesh.Scale (+0x84), not Origin (+0x90).
                tmpEffectPosition.copy(mesh.meshScale).multiplyScalar(properties.get("CollisionHeight") * properties.get("DrawScale") * properties.get("DrawScale3D")[0] * 1.3).multiply(tmpAttackDirection);
                arrow.position.sub(tmpEffectPosition);
                arrow.updateWorldMatrix(true, false);
                tmpArrowWorld.copy(arrow.matrixWorld);

                if (target.isActor && (param?.isSpirit || !param?.isShieldDefense)) {
                    target.attachObjectToBone(arrow, target.getUnrealScriptProperty("EffectSpawnBoneIdx") as number); // APawn::AttackedNotify C4 0x105eeb38 ignores the result.

                    arrow.parent.updateWorldMatrix(true, false);
                    tmpArrowRelative.copy(arrow.parent.matrixWorld).invert().multiply(tmpArrowWorld);
                    tmpArrowRelative.decompose(arrow.position, arrow.quaternion, arrow.scale);
                    arrow.position.toArray(properties.get("RelativeLocation"));
                    tmpArrowRotation.setFromRotationMatrix(tmpArrowRelative);
                    properties.set("RelativeRotation", [tmpArrowRotation.pitch, tmpArrowRotation.yaw, tmpArrowRotation.roll]);
                    target.gainScriptChild(arrow);
                }

                const index = this.attackEffects.indexOf(arrow);

                if (index >= 0) this.attackEffects.splice(index, 1);
                return true;
            }));

            this.addAttackEffect(arrow);
            // Engine.dll BowAttackProcess 0x8c6cde..0x8c6d22.
            if (bow.projectile) this.holdThrownWeapon(arrow);
            else if (!parent.attachObjectToBone(arrow, parent.getUnrealScriptProperty("RightHandBone") as string)) throw new Error(`Pawn '${parent.name}' cannot attach its arrow to RightHandBone.`);
            target.getEffectTargetLocation(tmpTargetPosition);
            tmpTargetPosition.toArray(properties.get("LastTargetLocation"));
            if (bow.curvature > 0) {
                arrow.getWorldPosition(tmpEffectPosition);
                this.waistAngle = projectile.prepareInterpolation(bow.curvature, tmpTargetPosition.sub(tmpEffectPosition));
            }
            this.bowProjectile = arrow;
        }

        if (!this.bowProjectile || !force && frame < this.bowShotFrame) return;

        const arrow = this.bowProjectile;

        // Engine.dll BowAttackProcess 0x8c6efb..0x8c6f57: detach, capture LocInitial for Hermite, then ShotNotify.
        arrow.getComponent<NProjectileComponent>("nProjectile").detachFromBase();
        if (arrow.scriptProperties.get("bHermiteInterpolation")) arrow.position.toArray(arrow.scriptProperties.get("LocInitial"));
        arrow.getComponent<ScriptComponent>("script").call("ShotNotify");
        arrow.visible = !arrow.scriptProperties.get("bHidden");
        this.bowProjectile = null;
        this.waistAngle = 0;
        this.shotTriggered = true;
        parent.faceActor(null); // BowAttackProcess turns only until the release
    }

    protected holdThrownWeapon(projectile: ProjectileActor_T): void { // ThrowAttackProcess C4 0x105f54e8..0x105f561d
        const parent = this.getParent();

        this.scaleThrownWeapon(projectile);
        projectile.getComponent<ScriptComponent>("script").call("PreshotNotify", [parent]);
        projectile.visible = !projectile.scriptProperties.get("bHidden");
        parent.getComponent<PawnEquipmentComponent>("pawnEquipment").hideForAnimation(this.currentAttack.animation, true, false);
    }

    @minChronicle("C2")
    protected scaleThrownWeapon(projectile: ProjectileActor_T): void { // C4 0x105f54e8
        const scale = this.getParent().getUnrealScriptProperty("WeaponScale") as number;

        if (scale > 0) {
            projectile.scriptProperties.set("DrawScale", scale);
            projectile.scale.setScalar(scale);
        }
    }

    protected initShotAttack(): void {
        const clip = this.getParent().getAnimationAction().getClip() as any;

        this.bowShotFrame = clip.attackEffectFrame;
        if (this.bowShotFrame !== 0) return;
        for (const notify of clip.animationNotifies as IAnimationNotifyDecodeInfo[])
            if (notify.object?.type === "native" && notify.object.className.toLowerCase() === "animnotify_attackshot") this.bowShotFrame = notify.time;
        this.bowShotFrame ||= SHOT_ATTACK_FRAME;
    }

    protected updateShotAttack(force: boolean): void {
        const parent = this.getParent(), target = this.target, action = parent.getAnimationAction();

        if (!target?.parent || !force && action && action.time / action.getClip().duration <= this.bowShotFrame) return;

        const effect = this.renderManager.getParent().getComponent("asset").createEffect(SHOT_ATTACK_EFFECT) as ProjectileActor_T, param = this.attackParams[0];

        parent.getBoneWorldPosition("bip01 headNub", effect.position);
        getPawnRotation(parent, effect.quaternion);
        effect.scriptProperties.set("Physics", EPhysics_T.PHYS_NProjectile); // 0x105f5fd3
        effect.addComponent(new NProjectileComponent(this.renderManager, parent, target, () => {
            const target = effect.scriptProperties.get("TargetActor") as BaseActor;

            if (target && !param?.isMiss && this.isWyvernRide()) this.skillEffects.addAttackLight(parent, target); // ANSkillProjectile::processHitWall 0x104c31b3 plays no hit sound or impact.
        }));
        this.addAttackEffect(effect);
        this.shotTriggered = true;
        parent.faceActor(null);
    }

    protected triggerShot(currentTime: number, finalShot: boolean = true): void {
        if (this.shotTriggered) return;

        this.shotTriggered = finalShot;
        this.stageShot++;
        const projectileExplosion = this.triggerPhase("shot", currentTime);
        if (finalShot && !projectileExplosion) this.triggerPhase("explosion", currentTime + (this.currentAttack.skill?.flyingTime || 0) * 1000);
    }

    protected initAttackShots(parent: BaseActor): void {
        const action = parent.getAnimationAction();
        const notifications = action ? (action.getClip() as any).animationNotifies as IAnimationNotifyDecodeInfo[] : null;

        this.lastShotName = null;
        this.maxAtkShotNum = 0;

        if (!notifications) return;

        // Engine.dll GetAtkShotNum 0x8c0a70; SwordAttackProcess 0x8c7611.
        for (const notify of notifications) {
            const object = notify.object;

            if (object?.type !== "native" || object.className.toLowerCase() !== "animnotify_attackshot") continue;
            this.lastShotName = object.objectName;
            this.maxAtkShotNum++;
        }
    }

    protected triggerAttackShot(): void {
        if (this.shotTriggered || !this.target || !this.target.parent) return;

        const params = this.attackParams;

        // Engine.dll AnimNotify_AttackShot 0x94c414..0x94c589.
        if (this.stageShot === 0) {
            this.actionAttack(this.target, params[0]);
            this.stageShot++;
            if (this.stageShot === this.maxAtkShotNum)
                for (let i = 1; i < params.length; i++) this.actionAttack(params[i].actionTarget, params[i]);
        } else if (this.stageShot < this.maxAtkShotNum) {
            const param = params.length > 1 ? params[this.stageShot] : params[0];
            const target = params.length > 1 ? param && param.actionTarget : this.target;

            if (target) {
                this.actionAttack(target, param);
                this.stageShot++;
            }
        }

        this.shotTriggered = this.stageShot === this.maxAtkShotNum;
    }

    protected actionAttack(target: AttackTarget_T, param: NAttackActionParam_T = null): void {
        if (!target || !target.parent || param?.isMiss) return;

        if ((target as MovableObject).isMovableObject) {
            this.getComponent<SoundComponent>("sound").playMoverAttackSounds(target as MovableObject, param?.isCritical, param?.isShieldDefense, param?.isSpirit);
            void this.addMoverImpact(target as MovableObject, param?.isCritical && !param.isShieldDefense, param?.isSpirit);
            return;
        }
        if (!(target as BaseActor).isActor) return;

        // Engine.dll Action_Attack 0x8bda4e / 0x8bdb40 / 0x8bde50.
        target.getComponent<SoundComponent>("sound").playAttackSounds(param?.isCritical, param?.isShieldDefense, param?.isSpirit);
        this.skillEffects.addAttackImpact(this.getParent(), target, param?.isCritical, param?.isShieldDefense, param?.isSpirit, param?.soulshotGrade || 0);
        if (!param?.isShieldDefense) this.skillEffects.addAttackLight(this.getParent(), target);
    }

    protected async addMoverImpact(target: MovableObject, isCritical: boolean, isSoulshot: boolean): Promise<void> { // AMover::AssociateAttackedNotify 0x105c2d30
        const asset = this.renderManager.getParent().getComponent("asset"), library = await asset.loadMoverImpactEffects();

        if (!this.isAttached() || !target.parent) return;

        const parent = this.getParent(), radius = target.getUnrealScriptProperty("CollisionRadius") as number;

        target.getWorldPosition(tmpTargetPosition);
        parent.getWorldPosition(tmpEffectPosition);
        tmpEffectPosition.z += parent.getCollisionHeight();
        tmpAttackDirection.subVectors(tmpTargetPosition, tmpEffectPosition);

        const distance = tmpAttackDirection.length(), rotation = getRotationQuaternionElements(tmpAttackDirection.toArray(), [0, 0, 0, 1]);
        const offset = !this.renderManager.keepMinFrameRate && distance > 100 ? Math.max(0, Math.min(distance * 0.9, distance - parent.getCollisionRadius())) : radius / 2;

        tmpTargetPosition.addScaledVector(tmpAttackDirection.normalize(), -offset);
        for (const path of getMoverImpactEffects(this.renderManager.keepMinFrameRate, isCritical, isSoulshot)) {
            if (!path) continue;

            const effect = asset.createScriptObject(this.renderManager, library, path) as Object3D;

            effect.position.copy(tmpTargetPosition);
            effect.quaternion.fromArray(rotation);
            this.renderManager.addTransientEffect(effect, null, undefined, true);
        }
    }

    protected getFirstShotTime(): number {
        if (this.skillAnimations.length === 0) return this.skillShotTime;

        const clip = this.getComponent<AnimationComponent>("animation").getAnimationClip(this.skillAnimations[0]);
        const notifications = clip ? (clip as any).animationNotifies as IAnimationNotifyDecodeInfo[] : [];

        // Engine.dll 0x7a00ec..0x7a0139: first AttackShot fraction * first SkillAnimTime (+0x55c).
        for (const notify of notifications) {
            if (notify.object?.type !== "native" || notify.object.className.toLowerCase() !== "animnotify_attackshot") continue;

            const time = notify.time * this.skillAnimationTimes[0];

            return time > 0 ? time : this.skillShotTime;
        }

        return this.skillShotTime;
    }

    protected getSkillCast(skill: NpcSkillAttack_T = this.currentAttack.skill): SkillCast_T {
        return { skill, caster: this.getParent(), target: this.target, associatedActors: this.associatedActors, locList: this.locList, targetExcepted: this.targetExcepted, stageShot: this.stageShot, stagePreShot: this.stagePreShot, finalShot: this.shotTriggered, shotTime: this.skillShotTime, firstShotTime: skill.castStyle === 0 ? 0 : this.getFirstShotTime() };
    }

    protected triggerPhase(phase: NpcSkillEffectPhase_T, phaseTime: number, skill: NpcSkillAttack_T = this.currentAttack?.skill, source: Object3D = this.getParent(), target: AttackTarget_T = this.target, hitActor: boolean = !!target, associatedActors: readonly AttackTarget_T[] = this.associatedActors, impactActor: Object3D = hitActor ? target : null): boolean {
        if (!skill) return false;

        return this.skillEffects.notify(phase, phaseTime, this.getSkillCast(skill), source as any, target, hitActor, associatedActors, impactActor as any);
    }

    protected getAttackDirection(out: Vector3): Vector3 {
        const parent = this.getParent();

        if (this.target) {
            parent.getWorldPosition(tmpNpcPosition);
            this.target.getWorldPosition(tmpTargetPosition);
            out.set(tmpTargetPosition.x - tmpNpcPosition.x, tmpTargetPosition.y - tmpNpcPosition.y, 0);

            if (out.lengthSq() > 0) return out.normalize();
        }

        return out.set(Math.cos(parent.rotation.z + Math.PI / 2), Math.sin(parent.rotation.z + Math.PI / 2), 0);
    }

    protected addAttackEffect(effect: Object3D, owner: Object3D & IObject = this.getParent()): void {
        for (let i = this.attackEffects.length - 1; i >= 0; i--)
            if (!this.attackEffects[i].parent) this.attackEffects.splice(i, 1);

        this.attackEffects.push(effect);
        this.renderManager.addTransientEffect(effect, owner, undefined, true);
    }
}

export default PawnAttackComponent;
