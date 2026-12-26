import { Matrix4, Object3D, Vector3 } from "three";
import { COMPONENT_EVENT_NOT_HANDLED, ComponentEventResult_T, ObjectComponent, type IObject } from "../../game/components";
import SoundComponent, { ANIMATION_NOTIFY_EVENT } from "../../audio/components/sound-component";
import Rotator, { getPawnRotation } from "../../utils/rotator";
import type ActorMeshComponent from "../../rendering/components/actor-mesh-component";
import SkillVisualEffect, { type SkillCast_T } from "@l2js/engine/skills/skill-visual-effect";
import { getSkillHitTimeOffset, getSkillPreviewListTarget } from "@l2js/engine/skills/skill-visual-definition";
import SkillEffectHost from "./skill-effect-host";
import NProjectileComponent, { type ProjectileActor_T } from "../../physics/components/projectile-component";
import getSkillAnimation from "../../skills/skill-animation";
import type BaseActor from "../../base-actor";
import type MovableObject from "../movable-object";
import type RenderManager from "../../rendering/render-manager";
import type AnimationComponent from "./animation-component";
import type { ScriptComponent } from "../../game/script-component";
import type { IAnimationNotifyDecodeInfo } from "@l2js/engine/contracts/anim-notify";
import type { NpcSkillAttack_T, NpcSkillEffectPhase_T } from "@l2js/engine/contracts/pawn";
import type { DecodeLibrary, Vector3Arr } from "@l2js/engine";

const ATTACK_RANGE_PADDING = 20;
const MAX_WAIST_PITCH = 5000; // WaistRotation 0x105dc960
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

function getSharedTargetLocation(target: AttackTarget_T, currentTime: number, out: Vector3): Vector3 { // One script call per target and frame.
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
    protected bowProjectile: ProjectileActor_T = null;
    protected bowPreShotFrame = 0;
    protected bowShotFrame = 0;
    protected waistPitch = 0;
    protected waistAngle = 0;
    protected bowLibrary: DecodeLibrary = null;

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
        const attacks: PawnAttack_T[] = [];

        for (const physical of arrPhysicalAnimations) {
            if (this.bowLibrary && physical !== "atk01") continue;
            const name = physical[0].toUpperCase() + physical.slice(1);
            const selected = parent.scriptClassId ? (parent.getUnrealScriptProperty(`${name}AnimName`) as string[])[weapon] : physical;
            const animation = this.animationNames.find(name => name.toLowerCase() === selected.toLowerCase());
            const rate = parent.scriptClassId ? (parent.getUnrealScriptProperty(`${name}AnimRate`) as number[])[weapon] : 1;

            if (animation) attacks.push({ label: `Physical: ${animation}`, animation, rate: rate === 0 ? 1 : rate, skill: null, bowLibrary: this.bowLibrary }); // APawn::GetAtk01AnimRate 0x60cdb0.
        }

        this.attacks.unshift(...attacks);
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
        if (this.currentAttack.bowLibrary) return COMPONENT_EVENT_NOT_HANDLED;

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

        parent.stopMoving();
        parent.faceActor(rangeTarget === parent ? null : target);

        this.target = attack.skill?.previewTarget === "self" ? parent : this.requestedTarget;
        this.associatedActors.length = 0;
        if (this.requestedAssociatedActors) this.associatedActors.push(...this.requestedAssociatedActors);
        // Server supplies AssociatedActor; the preview selects the engine-defined default list.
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
                this.skillEffects.start(this.getSkillCast(), currentTime);
                this.updateSkillAnimation(currentTime);
            }
        } else {
            const rate = attack.rate * (parent.scriptClassId ? parent.getUnrealScriptProperty("AttackSpeedRate") as number : 1);

            if (!Number.isFinite(rate) || rate <= 0) throw new Error(`Pawn '${parent.name}' has invalid attack rate '${rate}'.`);

            if (attack.bowLibrary) parent.playAnimation(attack.animation, 0.2 / rate, rate, false, true); // BowAttackProcess 0x8c6b9f..0x8c6bcd.
            else parent.playAnimation(attack.animation, 0.1 / rate, rate * 1.1, false, true); // SwordAttackProcess 0x8c75f6..0x8c762b.

            if (!attack.bowLibrary && parent.ridePawn) {
                const rider = parent.ridePawn;
                const animation = (rider.getUnrealScriptProperty("RiderAtkAnimName") as string[])[parent.rideType];

                if (animation.toLowerCase() !== "none") rider.playAnimation(animation, 0.1 / rate, rate * 1.1, false, true);
            }

            this.initAttackShots(parent);
            if (attack.bowLibrary) this.initBowAttack();
        }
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

        const selected = getSkillAnimation(parent, skill.animationCategory);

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

    public attackFromServer(hits: readonly NAttackActionParam_T[]): void {
        const attacks = this.attacks.filter(attack => !attack.skill);

        if (attacks.length === 0) throw new Error(`Pawn '${this.getParent().name}' has no physical attack animations.`);

        this.attack(hits[0].actionTarget, this.attacks.indexOf(attacks[Math.floor(Math.random() * attacks.length)]));
        this.attackParams = hits;
        this.isServerAction = true;
    }

    protected isSkillBlocked(skill: NpcSkillAttack_T): boolean { return !!skill && skill.castStyle !== 0 && this.getParent().getUnrealScriptProperty("SkillSpeedRate") === 0; } // InitSkillProcess 0x104c88e4: speed 0 starts no action.

    public castFromServer(target: AttackTarget_T, skill: NpcSkillAttack_T, hitTime: number, associatedActors: readonly AttackTarget_T[], targetExcepted: boolean, elapsed: number = 0): void {
        if (!Number.isFinite(hitTime)) throw new Error(`Invalid server cast time '${hitTime}'.`);

        if (this.isSkillBlocked(skill)) return;

        skill = { ...skill, previewTarget: undefined };
        this.attack(target, this.addSkill(skill), [], associatedActors, targetExcepted, true);
        if (skill.castStyle === 0) return;
        this.serverHitTime = Math.max(0, hitTime - elapsed);
        this.isServerAction = true;
    }

    public attachSkillVisual(skill: NpcSkillAttack_T, target: AttackTarget_T, hitTime: number, associatedActors: readonly AttackTarget_T[], elapsed: number): void {
        if (this.isSkillBlocked(skill)) return;

        skill = { ...skill, previewTarget: undefined };
        const remaining = Math.max(0, hitTime - elapsed);
        const cast: SkillCast_T = { skill, caster: this.getParent(), target, associatedActors, locList: [], targetExcepted: associatedActors.length > 0, stageShot: 1, stagePreShot: 0, finalShot: true, shotTime: remaining, firstShotTime: remaining };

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
            this.getParent().faceActor(target === this.getParent() ? null : target);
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

        this.finish();
    }

    public clear(): void {
        this.stop();
        this.skillEffects.clear();
        for (const effect of this.attackEffects)
            if (effect.parent) this.renderManager.removeTransientEffect(effect);

        this.attackEffects.length = 0;
    }

    protected finish(): void {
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
        if (!this.isServerAction) parent.stopMoving();
        parent.faceActor(null);
        parent.playMovementAnimation("idle");
    }

    protected updateShot(parent: BaseActor, currentTime: number, force: boolean = false): void {
        if (this.shotTriggered || this.currentAttack.skill?.castStyle === 0) return;
        if (this.currentAttack.bowLibrary) {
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

    protected hasWaistRotation(): boolean { // CheckWaistRotation: attack, bow attack, or a skill of these styles on another actor.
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
            if (this.bowProjectile && this.waistAngle > 0) tmpTargetPosition.z += tmpTargetPosition.length() * Math.tan(this.waistAngle);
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
        const parent = this.getParent();
        const action = parent.getAnimationAction();
        const frame = action ? action.time / action.getClip().duration : 1;
        const bow = library.npcBow;

        if (!this.bowProjectile && (force || frame >= this.bowPreShotFrame)) {
            const target = this.target;

            if (!target || !target.parent) return;

            const param = this.attackParams[0];
            const asset = this.renderManager.getParent().getComponent("asset");
            const arrow = parent.getComponent<ScriptComponent>("script").createObject("LineageEffect.NArrow", classId => asset.createScriptObject(this.renderManager, library, classId)) as unknown as ProjectileActor_T;
            const properties = arrow.scriptProperties;

            parent.getWorldPosition(arrow.position);
            getPawnRotation(parent, arrow.quaternion);
            // Engine.dll SetAtkArrow 0x8c04ae..0x8c0515 scales only DrawScale3D.X by sqrt(radius*height)/sqrt(207).
            const scale = Math.sqrt(parent.getCollisionRadius() * parent.getCollisionHeight() / 207);

            properties.get("DrawScale3D")[0] *= scale;
            arrow.scale.x *= scale;
            const projectile = arrow.addComponent(new NProjectileComponent(this.renderManager, parent, target, (_arrow, hitActor, impactActor) => {
                const target = properties.get("TargetActor") as BaseActor;

                // Engine.dll ANProjectile::processHitWall 0x78d5b0: physical impact sounds/light are deferred until arrival.
                if (!properties.get("Owner") || !hitActor || impactActor !== target || param?.isMiss) return false;

                this.actionAttack(target, param);
                // APawn::AttackedNotify 0x105ee8c5..0x105eeed1; physical BowAttackProcess uses ActionID 2.
                properties.set("LifeSpan", !param?.isSpirit && param?.isShieldDefense ? 0.1 : 16);
                const mesh = arrow.getComponent<ActorMeshComponent>("actorMesh").getMesh();

                tmpAttackDirection.set(1, 0, 0).applyQuaternion(arrow.quaternion);
                // APawn::AttackedNotify 0x105ee9d3 uses ULodMesh.Scale (+0x84), not Origin (+0x90).
                tmpEffectPosition.copy(mesh.meshScale).multiplyScalar(properties.get("CollisionHeight") * properties.get("DrawScale") * properties.get("DrawScale3D")[0] * 1.3).multiply(tmpAttackDirection);
                arrow.position.sub(tmpEffectPosition);
                arrow.updateWorldMatrix(true, false);
                tmpArrowWorld.copy(arrow.matrixWorld);

                if (target.isActor && (param?.isSpirit || !param?.isShieldDefense)) {
                    if (!target.attachObjectToBone(arrow, target.getUnrealScriptProperty("EffectSpawnBoneIdx") as number)) throw new Error(`Pawn '${target.name}' cannot attach its hit arrow.`);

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
            if (!parent.attachObjectToBone(arrow, parent.getUnrealScriptProperty("RightHandBone") as string)) throw new Error(`Pawn '${parent.name}' cannot attach its arrow to RightHandBone.`);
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
        this.bowProjectile = null;
        this.waistAngle = 0;
        this.shotTriggered = true;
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
        if (!target || !target.parent || param?.isMiss || !(target as BaseActor).isActor) return;

        // Engine.dll Action_Attack 0x8bda4e / 0x8bdb40 / 0x8bde50.
        target.getComponent<SoundComponent>("sound").playAttackSounds(param?.isCritical, param?.isShieldDefense, param?.isSpirit);
        this.skillEffects.addAttackImpact(this.getParent(), target, param?.isCritical, param?.isShieldDefense, param?.isSpirit, param?.soulshotGrade || 0);
        if (!param?.isShieldDefense) this.skillEffects.addAttackLight(this.getParent(), target);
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
