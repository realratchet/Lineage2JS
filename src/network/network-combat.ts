import type NetworkManager from "./network-manager";
import type AnimationComponent from "../objects/components/animation-component";
import type LitSkinnedMesh from "../objects/lit-skinned-mesh";
import { LoopOnce, Vector3 } from "three";
import BaseActor from "../base-actor";
import { RACE_WINNER_EFFECT } from "@chronicle/assets/asset-manager";
import PawnAttackComponent, { type NAttackActionParam_T } from "@chronicle/objects/components/pawn-attack-component";
import PawnEquipmentComponent from "@chronicle/objects/components/pawn-equipment-component";
import * as GamePackets from "@chronicle/network/game-packets";
import PawnFishingComponent, { FishingType_T } from "../objects/components/pawn-fishing-component";
import PawnCubicComponent from "@chronicle/objects/components/pawn-cubic-component";
import PawnAbnormalComponent from "@chronicle/objects/components/pawn-abnormal-component";
import PawnAppendixComponent, { APPENDIX_TEAM_RED, APPENDIX_TEAM_BLUE } from "@chronicle/objects/components/pawn-appendix-component";
import { PStopType_T, type NpcLifecycleComponent } from "../objects/components/npc-lifecycle-component";
import PacketReader from "@chronicle/network/packet-reader";
import NPawnLightComponent from "@chronicle/rendering/components/pawn-light-component";
import type { NetSkill_T, NetObject_T } from "./network-actors";
import type { Vector3Arr } from "@l2js/engine";
import type { TargetStatus_T } from "../nwindow/nc-target-status-wnd";
import SystemMessage_T from "../nwindow/system-message";
import { ActionType_T } from "@chronicle/network/command-parser";
import { getProperty, type ScriptHost_T } from "../ue-script/vm";
import { maxChronicle, minChronicle } from "../chronicle-range";

const CUBIC_SKILLS = new Set([4049, 4050, 4051, 4052, 4053, 4054, 4055, 4164, 4165, 4166]);
const FERRY_SOUNDS = new Set(["itemsound.ship_arrival_departure", "itemsound.ship_5min", "itemsound.ship_1min"]);
const FISHING = 1312, PUMPING = 1313, REELING = 1314;
const FISHING_REQUEST_TIMEOUT = 5000;
const FISHING_REFUSALS = new Set([SystemMessage_T.FishingPoleNotEquipped, SystemMessage_T.BaitOnHookBeforeFishing, SystemMessage_T.CannotFishUnderWater, SystemMessage_T.CannotFishOnBoat, SystemMessage_T.CannotFishHere, SystemMessage_T.CannotFishWhileUsingRecipeBook]);

const ACTION_STOP_STATES = GamePackets.AbnormalEffect_T.ABNORMAL_EFFECT_STUN | GamePackets.AbnormalEffect_T.ABNORMAL_EFFECT_SLEEP | GamePackets.AbnormalEffect_T.ABNORMAL_EFFECT_HOLD_1 | GamePackets.AbnormalEffect_T.ABNORMAL_EFFECT_HOLD_2; // FNAbnormalStat::Init calls NActionStop for these

const tmpEarthquakePosition = new Vector3();
const tmpSpoilLightPosition = new Vector3();
const tmpSoundPosition = new Vector3();

const tmpEarthquakeRotationAmplitude = new Vector3(0, 0.1, 0);
const tmpEarthquakeRotationVelocity = new Vector3(0, 100, 0);
const tmpEarthquakePositionAmplitude = new Vector3();

type IncomingAttack_T = { objectId: number, targetIds: number[], time: number };
type ServitorAttackRequest_T = { owner: symbol, action: ActionType_T, targetId: number, previousId: number, servitorId: number, timeout: number, selected: boolean };
type TargetRestore_T = { targetId: number, previousId: number, expires: number };

type FishingRequest_T = { owner: symbol, cancel: boolean, timeout: number, expired: boolean, ambiguous: boolean };

export type SocialEffect_T = { path: string, skillId: number };

export class NetworkCombat {
    protected readonly incomingAttacks = new Map<number, IncomingAttack_T>();
    protected servitorAttackRequest: ServitorAttackRequest_T = null;
    protected targetRestore: TargetRestore_T = null;
    protected servitorRequestTime = -Infinity;
    protected servitorTarget = { objectId: 0, targetId: 0, time: 0 };
    protected fishingRequest: FishingRequest_T = null;
    protected fishingOwner: symbol = null;

    public constructor(protected readonly network: NetworkManager) {}

    public useSkill(id: number, ctrl: boolean = false, shift: boolean = false) {
        const skill = this.network.items.skills.get(id);

        if (this.network.actors.inWorld && skill) this.requestManualSkill(id, ctrl, shift);
    }

    public requestManualSkill(id: number, ctrl: boolean, shift: boolean) {
        this.cancelPluginServitorSelection(true);
        this.network.plugins.onManualSkill(id);
        if (id === FISHING) {
            this.clearFishingRequest();
            this.fishingOwner = null;
            if (!this.network.actors.objects.get(this.network.getUserId())?.fishing) this.holdFishingRequest(false);
        }
        this.network.session.game.requestMagicSkillUse(id, ctrl, shift);
    }

    public onAttack(packet: PacketReader) {
        const attacker = this.network.actors.objects.get(packet.d());
        const hits = [this.readAttackHit(packet)];
        const position = this.network.movement.readLocation(packet);
        const count = packet.h();

        if (count > packet.getRemaining() / 9) throw new Error(`Invalid attack hit count '${count}'.`);

        for (let i = 0; i < count; i++) hits.push(this.readAttackHit(packet));

        if (attacker) {
            this.onPawnActionTarget(attacker.objectId, hits[0].targetObjectId);
            this.recordIncomingAttack(attacker, hits.map(hit => hit.targetObjectId));
        }
        if (hits.some(hit => hit.targetObjectId === this.network.actors.userId)) this.network.plugins.publishEvent("playerAttacked");
        if (!attacker || attacker.isDead || hits[0].targetObjectId === attacker.objectId) return;

        attacker.destination = null;
        attacker.pendingFly = null;
        attacker.pendingVehicleMove = null;
        if (attacker.actor) this.network.movement.stopActor(attacker.actor, position);
        this.stopSkill(attacker.objectId);

        if (!attacker.actor || !hits[0].actionTarget) {
            attacker.pendingAttack = this.network.actors.hasServerObject(hits[0].targetObjectId) ? { hits, position: { x: position.x, y: position.y, z: position.z } } : null; // no swing at an unknown target, C4 0x10474664
            return;
        }

        this.startServerAttack(attacker, hits, position);
    }

    public onActionFailed() {
        this.network.plugins.onActionFailed();
        const object = this.network.actors.objects.get(this.network.actors.userId);

        if (!object) return;

        object.pendingAttack = null;
        object.pendingSkill = null;
        object.pendingTransientSkills.length = 0;
    }

    public onAttackRejected(packet: PacketReader) {
        if (packet.getRemaining()) throw new Error("Invalid attack rejection payload.");

        const object = this.network.actors.objects.get(this.network.actors.userId);

        if (object) object.pendingAttack = null;
    }

    public onSkillRemainSec(packet: PacketReader) {
        const casterId = packet.d(), targetId = packet.d(), id = packet.d(), level = packet.d();

        packet.d();
        packet.d();
        const remaining = packet.d();

        if (packet.getRemaining()) throw new Error("Invalid SkillRemainSec payload.");

        const caster = this.network.actors.objects.get(casterId), targetObjectId = this.network.actors.objects.has(targetId) ? targetId : casterId;

        if (!caster || !caster.actor || caster.isDead || !this.network.actors.objects.get(targetObjectId)?.actor) return;

        const controller = caster.actor.getUnrealScriptProperty("Controller") as ScriptHost_T;
        if (controller && getProperty(controller, "bDead")) return;

        caster.actor.stopMoving();
        caster.pendingAttack = null;
        this.stopSkill(casterId);
        if (!this.network.ui.getStrings().skillRecords[`${id}:${level}`]) return;
        if (controller) this.stopRemainingSkillMove(caster.actor);
        this.startServerSkill(caster, targetObjectId, id, level, remaining, null, false, this.network.getParent().getCurrentTime()); // SetMagicInfo 0x79b469..0x79b47b stores remainSec, discards its fourth argument.
    }

    @minChronicle("C3")
    protected stopRemainingSkillMove(actor: BaseActor): void { actor.stopMove(); }

    protected readAttackHit(packet: PacketReader): NAttackActionParam_T {
        const targetObjectId = packet.d(), target = this.network.actors.getActionTarget(targetObjectId);
        const damage = packet.d(), flags = packet.c();

        return { targetObjectId, actionTarget: target, damage, isMiss: !!(flags & GamePackets.AttackFlags_T.MISS), isCritical: !!(flags & GamePackets.AttackFlags_T.CRITICAL), isShieldDefense: !!(flags & GamePackets.AttackFlags_T.SHIELD), isSpirit: !!(flags & GamePackets.AttackFlags_T.SOULSHOT), soulshotGrade: flags & GamePackets.AttackFlags_T.GRADE };
    }

    public startServerAttack(attacker: NetObject_T, hits: readonly NAttackActionParam_T[], position: GamePackets.Location_T) {
        if (!attacker.actor || !hits[0].actionTarget || attacker.actor === hits[0].actionTarget || attacker.isDead) return;

        attacker.pendingAttack = null;
        this.network.movement.adjustPawnLocation(attacker, position);
        attacker.destination = null;
        attacker.pendingFly = null;
        attacker.pendingVehicleMove = null;
        attacker.isInCombat = true; // OnAttack 0x10474664
        this.setIdleAnimation(attacker, false);
        attacker.actor.getComponent<PawnAttackComponent>("pawnAttack").attackFromServer(hits);
        if (!attacker.isDead)
            for (const hit of hits) {
                const defender = this.network.actors.objects.get(hit.targetObjectId);

                if (defender && defender.actor && defender.actor !== attacker.actor) this.notifyOlympiadAttack(attacker, defender, hit);
            }
    }

    public flushPendingAttacks(targetObjectId?: number) {
        for (const attacker of this.network.actors.objects.values()) {
            const pending = attacker.pendingAttack;

            if (!pending || targetObjectId !== undefined && !pending.hits.some(hit => hit.targetObjectId === targetObjectId)) continue;

            const hits = pending.hits.map(hit => {
                return { ...hit, actionTarget: this.network.actors.getActionTarget(hit.targetObjectId) };
            });

            if (!hits[0].actionTarget) continue;
            this.startServerAttack(attacker, hits, pending.position);
        }
    }

    protected readSkillEffects(packet: PacketReader): Required<Pick<NetSkill_T, "effectIds" | "locList">> { // C4 0x10417901..0x104179f2
        const effectIds = Array.from({ length: packet.h() }, () => packet.h());
        const locationCount = packet.getRemaining() ? packet.h() : 0; // Some servers end landed blows after the effect IDs

        return { effectIds, locList: Array.from({ length: locationCount }, (): Vector3Arr => [packet.d(), packet.d(), packet.d()]) };
    }

    public onMagicSkillUse(packet: PacketReader) {
        const receivedTime = this.network.getParent().getCurrentTime();
        const caster = this.network.actors.objects.get(packet.d());
        const targetObjectId = packet.d(), target = this.network.actors.objects.get(targetObjectId), targetActor = this.network.actors.getActionTarget(targetObjectId);
        const id = packet.d(), level = packet.d(), hitTime = Math.max(0, packet.d());

        const reuseDelay = packet.d();
        const position = this.network.movement.readLocation(packet);
        const { effectIds, locList } = this.readSkillEffects(packet);

        if (caster && caster.isDead) return;
        if (caster && this.isHostileSkill(caster, id, level)) this.recordIncomingAttack(caster, [targetObjectId]);

        if (caster && caster.objectId === this.network.actors.userId) {
            const duration = Math.trunc(reuseDelay / 1000);
            this.network.ui.setSkillCoolTime(id, duration, duration); // OnReceiveMagicSkillUse 0x7505a2 / 0x750690.
            this.network.plugins.onSkillReuse(id, reuseDelay);
            if (id !== FISHING) this.network.plugins.onSkillConfirmed(id);
        }

        if (!caster) return;

        const strings = this.network.ui.getStrings(), key = `${id}:${level}`;

        if (caster.kind !== "npc" && !strings.skillRecords[key]) return; // OnReceiveMagicSkillUse C4 0x1048065a

        const isTransient = CUBIC_SKILLS.has(id) || strings.skillCastStyles[key] === 0;

        if (!isTransient) {
            caster.pendingAttack = null;
            caster.destination = null;
            caster.pendingFly = null;
            caster.pendingVehicleMove = null;
            if (caster.actor) this.network.movement.stopActor(caster.actor, position);
        }

        if (caster.actor === this.network.getParent().getComponent("render").player && !caster.isDead && targetActor && strings.skillInfos[key])
            this.network.macroExecutor.notifySkill(id, hitTime);

        if (!caster.actor || !target && !targetActor) {
            if (!isTransient) this.stopSkill(caster.objectId);
            const pending = { targetObjectId, id, level, hitTime: hitTime / 1000, receivedTime, position: { x: position.x, y: position.y, z: position.z }, isTransient, associatedObjectIds: [] as number[], locList, effectIds };

            if (isTransient) caster.pendingTransientSkills.push(pending);
            else caster.pendingSkill = pending;
            return;
        }

        this.startServerSkill(caster, targetObjectId, id, level, hitTime / 1000, position, isTransient, receivedTime, [], locList, effectIds);
    }

    public startServerSkill(caster: NetObject_T, targetObjectId: number, id: number, level: number, hitTime: number, position: GamePackets.Location_T, isTransient: boolean, receivedTime: number, associatedObjectIds: readonly number[] = [], locList: readonly Vector3Arr[] = [], effectIds: readonly number[] = []) {
        if (caster.isDead) return;

        const skill: NetSkill_T = { id, level, hitTime, receivedTime, associatedActors: [], associatedObjectIds: [...associatedObjectIds], locList, effectIds }; // OnReceiveMagicSkillUse 0x7507f7..0x750831.

        for (const objectId of skill.associatedObjectIds) {
            const actor = this.network.actors.getActionTarget(objectId);

            if (actor) skill.associatedActors.push(actor);
        }

        if (position) this.network.movement.adjustPawnLocation(caster, position);

        if (!isTransient) {
            caster.destination = null;
            caster.pendingFly = null;
            caster.pendingVehicleMove = null;
            this.network.getParent().getComponent("asset").stopPawnSkill(caster.actor);
            caster.skill = skill;
            caster.pendingSkill = null;
        }

        void this.castSkill(caster, targetObjectId, skill, isTransient);
    }

    protected async castSkill(caster: NetObject_T, targetObjectId: number, cast: NetSkill_T, isTransient: boolean) {
        const actor = caster.actor, target = this.network.actors.objects.get(targetObjectId), targetActor = this.network.actors.getActionTarget(targetObjectId);

        const asset = this.network.getParent().getComponent("asset");
        const skill = asset.getPawnSkillRecord(actor, cast.id, cast.level);
        const attack = actor.getComponent<PawnAttackComponent>("pawnAttack");
        const visual = skill.visual, request = asset.getPawnSkillRequest(actor);

        skill.effectIds = cast.effectIds;
        if (!targetActor) skill.visual = null;

        if (!isTransient && caster.skill !== cast || caster.isRemoved || target?.isRemoved) return;

        attack.castFromServer(targetActor, skill, cast.hitTime, cast.associatedActors, cast.associatedActors.length > 0, (this.network.getParent().getCurrentTime() - cast.receivedTime) / 1000, cast.locList);
        if (isTransient && visual?.transientRejected) this.stopSkill(caster.objectId);
        if (target) this.notifyOlympiadSkill(caster.objectId, targetObjectId, cast.id); // at the packet, C4 0x10480948

        if (!skill.visual) {
            const [loaded, loadedTarget] = await Promise.all([visual ? { ...skill, visual } : asset.loadPawnSkill(actor, cast.id, cast.level, isTransient), targetActor || target?.actorReady]);

            if (!loaded || !loadedTarget || this.network.actors.getActionTarget(targetObjectId) !== loadedTarget ||
                !isTransient && (caster.skill !== cast || request !== asset.getPawnSkillRequest(actor)) ||
                caster.isRemoved ||
                target?.isRemoved ||
                caster.actor !== actor ||
                !attack.isAttached())
                return;

            if (isTransient && loaded.visual.transientRejected && request === asset.getPawnSkillRequest(actor)) this.stopSkill(caster.objectId);

            Object.assign(skill, { visual: loaded.visual, flyingTime: loaded.flyingTime, sounds: loaded.sounds, assets: loaded.assets });
            attack.setSkillTargets(cast.id, cast.associatedActors, loadedTarget);
            attack.attachSkillVisual(skill, loadedTarget, cast.hitTime, cast.associatedActors, (this.network.getParent().getCurrentTime() - cast.receivedTime) / 1000, cast.locList);
        }
    }

    @minChronicle("C4")
    protected notifyOlympiadSkill(casterId: number, targetId: number, skillId: number): void { this.network.ui.notifyOlympiadSkill(casterId, skillId, targetId); }

    @minChronicle("C4")
    protected notifyOlympiadAttack(attacker: NetObject_T, defender: NetObject_T, hit: NAttackActionParam_T): void { this.network.ui.notifyOlympiadAttack(attacker.objectId, defender.objectId, attacker.name, hit.isMiss, hit.isCritical, hit.isShieldDefense); }

    public onMagicSkillLaunched(packet: PacketReader) {
        const caster = this.network.actors.objects.get(packet.d());
        const skillId = packet.d(), level = packet.d();

        const count = packet.d(), objectIds: number[] = [];

        if (count < 0 || count > packet.getRemaining() / 4) throw new Error(`Invalid skill target count '${count}'.`);

        for (let i = 0; i < count; i++) objectIds.push(packet.d());

        if (!caster) return;
        if (objectIds.length && this.isHostileSkill(caster, skillId, level)) this.recordIncomingAttack(caster, objectIds);

        if (caster.pendingSkill && caster.pendingSkill.id === skillId && caster.pendingSkill.level === level) caster.pendingSkill.associatedObjectIds.push(...objectIds);
        for (let i = caster.pendingTransientSkills.length - 1; i >= 0; i--) {
            const pending = caster.pendingTransientSkills[i];

            if (pending.id !== skillId || pending.level !== level) continue;
            pending.associatedObjectIds.push(...objectIds);
            break;
        }
        if (!caster.skill || caster.skill.id !== skillId) return;

        caster.skill.associatedObjectIds.push(...objectIds);
        if (caster.actor) this.applySkillTargets(caster);
    }

    public flushPendingSkills(targetObjectId?: number) {
        for (const caster of this.network.actors.objects.values()) {
            if (!caster.actor) continue;

            const pending = caster.pendingSkill;

            if (pending && (targetObjectId === undefined || pending.targetObjectId === targetObjectId)) {
                const target = this.network.actors.objects.get(pending.targetObjectId);

                if (target || this.network.actors.getActionTarget(pending.targetObjectId)) {
                    caster.pendingSkill = null;
                    this.startServerSkill(caster, pending.targetObjectId, pending.id, pending.level, pending.hitTime, pending.position, pending.isTransient, pending.receivedTime, pending.associatedObjectIds, pending.locList, pending.effectIds);
                }
            }

            for (let i = 0; i < caster.pendingTransientSkills.length;) {
                const pending = caster.pendingTransientSkills[i], target = this.network.actors.objects.get(pending.targetObjectId);

                if (!target && !this.network.actors.getActionTarget(pending.targetObjectId) || targetObjectId !== undefined && pending.targetObjectId !== targetObjectId) { i++; continue; }

                caster.pendingTransientSkills.splice(i, 1);
                this.startServerSkill(caster, pending.targetObjectId, pending.id, pending.level, pending.hitTime, pending.position, true, pending.receivedTime, pending.associatedObjectIds, pending.locList, pending.effectIds);
            }
        }
    }

    public flushSkillTargets(objectId?: number) {
        for (const caster of this.network.actors.objects.values()) {
            const skill = caster.skill;

            if (!skill || objectId !== undefined && !skill.associatedObjectIds.includes(objectId) || !caster.actor) continue;

            this.applySkillTargets(caster);
        }
    }

    protected applySkillTargets(caster: NetObject_T) {
        const skill = caster.skill;

        skill.associatedActors.length = 0;
        for (const targetId of skill.associatedObjectIds) {
            const target = this.network.actors.getActionTarget(targetId);

            if (target) skill.associatedActors.push(target);
        }
        caster.actor.getComponent<PawnAttackComponent>("pawnAttack").setSkillTargets(skill.id, skill.associatedActors);
        this.network.getParent().getComponent("render").setRetainedSkillTargets(caster.actor, skill.id, skill.associatedActors);
    }

    public stopSkill(objectId: number) {
        const object = this.network.actors.objects.get(objectId);

        if (!object) return;

        object.skill = null;
        object.pendingSkill = null;
        if (object.actor) this.network.getParent().getComponent("asset").stopPawnSkill(object.actor);
        if (objectId === this.network.actors.userId) this.network.ui.setupGauge(GamePackets.GaugeColor_T.BLUE, 0, 0); // MagicCancel 0x7b5e6d..0x7b5e7d.
    }

    public onDie(packet: PacketReader) {
        const objectId = packet.d();
        const options = [packet.d() !== 0, packet.d() !== 0, packet.d() !== 0, packet.d() !== 0];

        const isSweepable = packet.d() !== 0;
        options.push(packet.d() !== 0);

        const object = this.network.actors.objects.get(objectId);

        if (!object) return;

        object.isDead = true;
        this.incomingAttacks.delete(objectId);
        if (objectId === this.network.actors.userId) {
            this.cancelPluginServitorSelection(false);
            this.network.plugins.stop(false);
        }
        object.pendingRotation = null;
        object.pendingAttack = null;
        object.pendingTransientSkills.length = 0;
        object.isInCombat = false;
        object.selectedId = 0; // OnDie 0x744e51 / 0x744e95 clears bAutoAttacking and SelectedActor.
        object.destination = null;
        object.pendingFly = null;
        object.pendingVehicleMove = null;
        this.stopSkill(objectId);
        object.pendingTeam = null;
        this.updateAppendixState(object, 0);
        this.updateAbnormalState(object, 0); // OnDie calls APawn::DeleteAllAbnormalState, C4 0x104929d0

        if (object.actor) {
            object.actor.playDeathAnimation(() => { });
            if (isSweepable) this.showSweepEffect(object.actor);
        }
        if (object.kind !== "user") return;

        this.updateTarget();
        this.cancelDeadTarget();
        this.network.ui.showDeath(options);
    }

    @maxChronicle("C5")
    protected cancelDeadTarget() { this.network.cancelTarget(); } // C4 0x1006fe67

    protected showSweepEffect(actor: BaseActor) {
        const lights = actor.findComponent<NPawnLightComponent>("nPawnLight") || actor.addComponent(new NPawnLightComponent());

        // UGameEngine::OnDie 0x744fd6..0x7450be: world-space blue pulse, period 25, phase 192.
        tmpSpoilLightPosition.fromArray(actor.getUnrealScriptProperty("Location") as number[]);
        tmpSpoilLightPosition.z += 2 * actor.getCollisionHeight();
        lights.setPulse(lights.add(null, [0, 0, 1], 30, 10, tmpSpoilLightPosition), 25, 192);
    }

    public onRevive(objectId: number) {
        const object = this.network.actors.objects.get(objectId);

        if (!object) return;

        object.isDead = false;
        this.setIdleAnimation(object, false);

        if (object.actor) object.actor.revive();
        if (object.kind === "user") this.network.ui.hideDeath();
    }

    public updateCubics(object: NetObject_T) {
        const actor = object.actor;

        if (!actor) return;

        let component = actor.findComponent<PawnCubicComponent>("pawnCubic");

        if (!object.cubics.length) {
            if (component) actor.removeComponent(component);
            return;
        }

        if (!component) component = actor.addComponent(new PawnCubicComponent(this.network.getParent().getComponent("render")));
        component.setPosture(object.waitType === GamePackets.WaitType_T.WT_SITTING, object.waitType === GamePackets.WaitType_T.WT_START_FAKEDEATH);
        void component.setCubics(object.cubics);
    }

    public updateAbnormalState(object: NetObject_T, abnormalState: number = object.abnormalState) {
        const stopsAction = abnormalState & ~object.abnormalState & ACTION_STOP_STATES;
        const actor = object.actor;

        object.abnormalState = abnormalState;
        if (actor) {
            if (actor.ridePawn) this.setActorAbnormalState(actor.ridePawn, object.abnormalState & GamePackets.AbnormalEffect_T.ABNORMAL_EFFECT_BIG_HEAD); // FNAbnormalStat Init/Update/destructor select the flagged rider at APawn+660.
            this.setActorAbnormalState(actor, actor.ridePawn ? object.abnormalState & ~GamePackets.AbnormalEffect_T.ABNORMAL_EFFECT_BIG_HEAD : object.abnormalState);
        }
        if (!stopsAction) return;

        object.pendingAttack = null;
        this.stopSkill(object.objectId); // after the actor is frozen, the stop replays the idle animation
    }

    protected setActorAbnormalState(actor: BaseActor, abnormalState: number): void {
        let component = actor.findComponent<PawnAbnormalComponent>("pawnAbnormal");

        if (!abnormalState) {
            if (component) {
                if (component.hasPendingSizeChange()) void component.setAbnormalState(0);
                else actor.removeComponent(component);
            }
            return;
        }

        if (!component) component = actor.addComponent(new PawnAbnormalComponent(this.network.getParent().getComponent("render")));
        void component.setAbnormalState(abnormalState);
    }

    public updateTeam(object: NetObject_T, team: number): void {
        const state = this.getTeamAppendixState(object, team);

        if (state === null) return;
        if (this.network.movement.mounts.has(object.objectId) && !this.network.movement.riders.has(object.objectId)) {
            object.pendingTeam = team;
            return;
        }
        object.pendingTeam = null;
        this.updateAppendixState(object, state);
        this.network.eventMatch.markFighter(object);
    }

    protected getTeamAppendixState(object: NetObject_T, team: number): number {
        return team < 0 || team > 2 ? null : (object.appendixState & ~(APPENDIX_TEAM_RED | APPENDIX_TEAM_BLUE)) | (team === 1 ? APPENDIX_TEAM_BLUE : team === 2 ? APPENDIX_TEAM_RED : 0);
    }

    public updateAppendixState(object: NetObject_T, state: number = object.appendixState): void {
        object.appendixState = state;
        const actor = object.actor;

        if (!actor) return;
        let component = actor.findComponent<PawnAppendixComponent>("pawnAppendix");

        if (!state) {
            if (component) actor.removeComponent(component);
            return;
        }
        if (!component) component = actor.addComponent(new PawnAppendixComponent(this.network.getParent().getComponent("render")));
        void component.setAppendixState(state);
    }

    public setIdleAnimation(object: NetObject_T, updatePose: boolean = true) {
        const actor = object.actor;

        if (!actor) return;

        actor.getComponent<NpcLifecycleComponent>("npcLifecycle").setControllerState(object.chairStaticObjectId ? PStopType_T.STP_CHAIR_SIT : object.waitType, object.isInCombat);
        if (object.isDead) return;

        actor.findComponent<PawnCubicComponent>("pawnCubic")?.setPosture(object.waitType === GamePackets.WaitType_T.WT_SITTING, object.waitType === GamePackets.WaitType_T.WT_START_FAKEDEATH);
        const field = object.waitType === GamePackets.WaitType_T.WT_SITTING ? object.chairStaticObjectId ? "ChairWaitAnimName" : "SitWaitAnimName" : object.waitType === GamePackets.WaitType_T.WT_START_FAKEDEATH ? "DeathWaitAnimName" : object.isInCombat ? "AtkWaitAnimName" : "WaitAnimName";
        const animation = (actor.getUnrealScriptProperty(field) as string[])[actor.getUnrealScriptProperty("CurWeaponType") as number];

        if (!actor.getComponent<AnimationComponent>("animation").getAnimationClip(animation)) return; // PlayAnim 0x10673a68 leaves the pose alone, e.g. NPC 7107 names wait_hand without having it

        actor.setIdleAnimation(animation);
        if (updatePose && !actor.isLocomoting() && !actor.getComponent<PawnAttackComponent>("pawnAttack").isAttacking() && actor.getAnimationAction()?.loop !== LoopOnce) actor.playMovementAnimation("idle");
    }

    public onCombatState(objectId: number, isInCombat: boolean) {
        const object = this.network.actors.objects.get(objectId);

        if (!object) return;

        object.isInCombat = isInCombat;
        this.setIdleAnimation(object);
    }

    public onChangeWaitType(packet: PacketReader) {
        const object = this.network.actors.objects.get(packet.d());
        const waitType = packet.d() as GamePackets.WaitType_T;
        const position = this.network.movement.readLocation(packet);

        if (!object) return;

        this.network.movement.adjustPawnLocation(object, position);
        object.destination = null;
        object.pendingFly = null;
        object.pendingVehicleMove = null;

        if (object.waitType === waitType) return;

        if (waitType === GamePackets.WaitType_T.WT_SITTING && object.kind === "user") object.pendingRotation = null;
        object.pendingAttack = null;
        this.stopSkill(object.objectId);

        const actor = object.actor;

        if (actor) {
            this.network.movement.stopActor(actor);
            if (waitType === GamePackets.WaitType_T.WT_SITTING && object.kind === "user") actor.stopRotating();
        }

        if (object.waitType === GamePackets.WaitType_T.WT_START_FAKEDEATH && waitType === GamePackets.WaitType_T.WT_STANDING) return; // C4 0x1047fcbb, only a sitting pawn stands up

        const deathAnimation = actor && waitType === GamePackets.WaitType_T.WT_START_FAKEDEATH ? actor.getComponent<NpcLifecycleComponent>("npcLifecycle").getStateDeathAnimation() : undefined; // 0x1047fdc9
        let field: string, rateField = "NonAttackSpeedRate";

        switch (waitType) {
            case GamePackets.WaitType_T.WT_SITTING: field = object.chairStaticObjectId ? "ChairSitAnimName" : "SitAnimName"; rateField = "SitAnimRate"; break;
            case GamePackets.WaitType_T.WT_STANDING:
                field = object.chairStaticObjectId ? "ChairStandAnimName" : "StandAnimName";
                rateField = object.chairStaticObjectId ? "NonAttackSpeedRate" : "StandAnimRate";
                object.chairStaticObjectId = 0;
                break;
            case GamePackets.WaitType_T.WT_START_FAKEDEATH: field = "DeathAnimName"; break;
            case GamePackets.WaitType_T.WT_STOP_FAKEDEATH: field = "DeathStandAnimName"; object.chairStaticObjectId = 0; break;
            default: throw new Error(`Unknown wait type '${waitType}'.`);
        }

        object.waitType = waitType === GamePackets.WaitType_T.WT_STOP_FAKEDEATH ? GamePackets.WaitType_T.WT_STANDING : waitType;
        const isReplaySnapshot = this.network.session.replayLoading && waitType === GamePackets.WaitType_T.WT_SITTING;

        this.setIdleAnimation(object, isReplaySnapshot);

        if (!actor || isReplaySnapshot) return;

        const animation = deathAnimation || (actor.getUnrealScriptProperty(field) as string[])[actor.getUnrealScriptProperty("CurWeaponType") as number];
        const rate = actor.getUnrealScriptProperty(rateField) as number;

        if (animation.toLowerCase() !== "none") actor.playAnimation(animation, 0.1, rate || 1, false, true); // OnChangeWaitType 0x74fb96..0x74fe58.
    }

    public onSocialAction(objectId: number, actionId: number) {
        const object = this.network.actors.objects.get(objectId);

        if (!object || !object.actor || actionId < 1) return;
        if (actionId === 15 && objectId === this.network.actors.userId) this.network.session.game.requestSkillList();

        this.playSocialAction(object.actor, actionId, object.kind === "npc");
    }

    protected getSocialEffect(actionId: number, isNpc: boolean): SocialEffect_T { // OnSocialAction 0x1046db47 -> SpawnNTransientEffect 0x4E22 / 0x4E24
        if (actionId === 15) return { path: "LineageEffect.e_u004_a", skillId: 20002 };
        return actionId === 16 && !isNpc ? { path: "LineageEffect.e_u091_a", skillId: 20004 } : null;
    }

    public playSocialAction(actor: BaseActor, actionId: number, isNpc = false) {
        const effect = this.getSocialEffect(actionId, isNpc);

        if (effect) {
            void this.spawnSocialEffect(actor, effect.path, effect.skillId);
            return;
        }
        const prefix = isNpc ? "NpcSocial" : "PcSocial";
        const index = isNpc ? actionId - 1 : actionId;
        const names = actor.getUnrealScriptProperty(`${prefix}AnimName`) as string[];

        if (index >= names.length || names[index].toLowerCase() === "none") return;

        const animation = names[index];

        actor.playAnimation(animation, isNpc ? 0.1 : 0.3, actor.getUnrealScriptProperty("NonAttackSpeedRate") as number, false, true); // OnSocialAction 0x73dbbc / 0x73dc4a.
        this.hideSocialWeapons(actor, animation, prefix, index);
    }

    protected hideSocialWeapons(actor: BaseActor, animation: string, prefix: "NpcSocial" | "PcSocial", index: number) {
        const equipment = actor.findComponent<PawnEquipmentComponent>("pawnEquipment");

        if (equipment)
            equipment.hideForAnimation(animation, !!(actor.getUnrealScriptProperty(`${prefix}HideRightWeapon`) as number[])[index], !!(actor.getUnrealScriptProperty(`${prefix}HideLeftWeapon`) as number[])[index]);
    }

    protected async spawnSocialEffect(actor: BaseActor, path: string, skillId: number) {
        const asset = this.network.getParent().getComponent("asset"), render = this.network.getParent().getComponent("render");
        const library = await asset.loadSocialEffects();

        if (!actor.parent) return;

        const effect = asset.createScriptObject(render, library, path);

        effect.position.copy(actor.position);
        render.addTransientEffect(effect, actor);

        const mesh = actor.getComponent<AnimationComponent>("animation").getMeshes()[0];

        if (mesh) effect.scriptProperties.get("TrailerPrePivot")[2] = -(mesh as LitSkinnedMesh).meshOrigin.z;

        // Engine.dll SpawnNTransientEffect 0x79a7e1..0x79a8ee: level1 spell sounds at Pawn.Location.
        for (const sound of this.network.ui.getStrings().socialSounds[skillId] || []) {
            const uri = await asset.loadSound(sound.sound);

            void this.network.getParent().getComponent("audio").playOneShotSound(uri, actor.getWorldPosition(tmpSoundPosition).setZ(tmpSoundPosition.z + actor.getCollisionHeight()), sound.volume / 255, 1, sound.radius, sound.radius * 100, true, undefined, false, actor, sound.sound);
        }
    }

    public async spawnRaceWinnerEffect(actor: BaseActor) { // monster race finish 0x104997e0: effect owned by the pawn, ItemSound2.race_end at Location, volume 1, radius 300
        const asset = this.network.getParent().getComponent("asset"), render = this.network.getParent().getComponent("render");
        const [library, uri] = await Promise.all([asset.loadRaceEffects(), asset.loadSound("ItemSound2.race_end")]);

        if (!actor.parent) return;

        const effect = asset.createScriptObject(render, library, RACE_WINNER_EFFECT);

        effect.position.copy(actor.position);
        render.addTransientEffect(effect, actor);
        void this.network.getParent().getComponent("audio").playOneShotSound(uri, actor.getWorldPosition(tmpSoundPosition).setZ(tmpSoundPosition.z + actor.getCollisionHeight()), 1, 1, 300, 300 * 100, true, undefined, false, actor, "ItemSound2.race_end");
    }

    public async onPlaySound(packet: PacketReader) {
        const type = packet.d() as GamePackets.PlaySoundType_T;
        const name = packet.S();

        packet.skip(20); // OnPlaySound 0x751275..0x7512ac ignores the five positional fields.

        const delay = packet.getRemaining() >= 4 ? Math.trunc(packet.d() / 1000) : 0; // OnPlaySound C4 0x10481240 passes whole seconds to the player controller.

        const audio = this.network.getParent().getComponent("audio");

        if (type === GamePackets.PlaySoundType_T.SOUND) {
            const player = this.network.getParent().getComponent("render").player;
            const uri = await this.network.getParent().getComponent("asset").loadSound(name, false);

            if (uri === null) return; // 0x10481240 returns when the sound does not load

            await audio.playOneShotSound(uri, player.getWorldPosition(tmpSoundPosition).setZ(tmpSoundPosition.z + player.getCollisionHeight()), 1, 1, 80, 8000, true, undefined, FERRY_SOUNDS.has(name.toLowerCase()), player, name); // OnPlaySound C4 0x10481240 uses the pawn as the sound's actor, Core.dll GAudioDefaultRadius 0x101cdf84 = 80.
            return;
        }

        if (!/^[\w -]+$/.test(name)) throw new Error(`Invalid audio stream name '${name}'.`);

        switch (type) {
            case GamePackets.PlaySoundType_T.MUSIC: await audio.playServerMusic(`assets/music/${name.toLowerCase()}.ogg`, delay); break;
            case GamePackets.PlaySoundType_T.VOICE: await audio.playVoice(`assets/voice/${name.toLowerCase()}-e.ogg`, delay); break;
            default: throw new Error(`Unknown sound type '${type}'.`);
        }
    }

    public async onEarthquake(packet: PacketReader) {
        if (packet.getRemaining() < 24) throw new Error("Invalid Earthquake packet.");

        tmpEarthquakePosition.set(packet.d(), packet.d(), packet.d());
        const intensity = packet.d();
        const duration = packet.d();
        packet.d();

        const render = this.network.getParent().getComponent("render");
        const positionFrequency = 30 * duration;

        tmpEarthquakePositionAmplitude.set(positionFrequency, positionFrequency, 0);
        render.addViewShakeState(duration + 2, 1, intensity * 60, positionFrequency, tmpEarthquakeRotationAmplitude, tmpEarthquakeRotationVelocity, tmpEarthquakePositionAmplitude, tmpEarthquakePosition, intensity, 0, "upDown"); // OnEarthQuake C4 0x10478e3f

        const name = duration <= 7 ? "MonSound3.antaras_earthquake" : "MonSound3.antaras_earthquake_2";
        const uri = await this.network.getParent().getComponent("asset").loadSound(name);

        await this.network.getParent().getComponent("audio").playOneShotSound(uri, render.player.position, 1, 1, 500, 50000, true, undefined, true, render.player, name); // OnEarthQuake C4 0x10478ed9
    }

    public setTarget(objectId: number, levelDifference: number = 0) {
        const user = this.network.actors.objects.get(this.network.actors.userId);

        if (!user) return false;
        if (this.confirmPluginServitorSelection(objectId)) return false;

        const restore = this.getTargetRestore();
        if (restore && objectId === restore.targetId) return false;
        if (restore && objectId === restore.previousId) {
            this.targetRestore = null;
            return false;
        }

        this.setSelectedActor(user, objectId);

        const object = this.network.actors.objects.get(objectId);

        if (object) object.levelDifference = levelDifference;

        this.updateTarget();
        if (object && (object.kind === "user" || object.kind === "player")) this.network.ui.onPlayerSelected(object.name);
        return true;
    }

    protected setSelectedActor(object: NetObject_T, objectId: number) {
        if (this.network.actors.hasServerObject(objectId)) object.selectedId = objectId;
    }

    public onTargetSelected(packet: PacketReader, isSelected: boolean) {
        const objectId = packet.d(), selectedId = isSelected ? packet.d() : 0;
        const position = this.network.movement.readLocation(packet);
        const object = this.network.actors.objects.get(objectId);

        if (!object) return;

        this.network.movement.adjustPawnLocation(object, position);
        if (objectId === this.network.actors.userId) {
            const request = this.servitorAttackRequest, restore = this.getTargetRestore();
            if (isSelected && request?.targetId === selectedId) {
                request.selected = true;
                return;
            }
            if (restore && isSelected && restore.targetId === selectedId) return;
            if (restore && !isSelected && !restore.previousId) this.targetRestore = null;
        }
        // OnTargetSelected 0x745910 / OnTargetUnselected 0x745b10: SelectedActor, independent of the current action.
        if (isSelected) this.setSelectedActor(object, selectedId);
        else object.selectedId = 0;
        if (objectId === this.network.actors.userId) this.updateTarget();
    }

    public updateTarget() {
        const objectId = this.network.getTargetId(), object = this.network.actors.objects.get(objectId);

        if (!object) {
            const name = this.network.actors.getStaticObjectName(objectId), status = this.network.actors.doorStatuses.get(objectId);

            this.network.ui.setTarget(name === null ? null : { npcId: 0, name, curHp: status ? status.curHp : 0, maxHp: status ? status.maxHp : 0, curMp: 0, maxMp: 0, showHp: status ? status.showHp : false, showMp: false, levelDifference: 0 });
            return;
        }

        this.network.ui.setTarget(this.getTargetStatus(object));
    }

    protected getTargetStatus(object: NetObject_T): TargetStatus_T {
        const isNpc = object.kind === "npc";
        const showHp = isNpc && !object.isSummon && object.isAttackable || object.kind === "user" || object.isSummon && object.objectId === this.network.actors.petInfo.objectId || isNpc && this.network.ui.getStrings().npcHpShowable[object.npcId]; // NCTargetStatusWnd paint 0x10113600, npcgrp hpshowable 0x1009d850

        const status: TargetStatus_T = { npcId: object.npcId, name: object.name, curHp: object.curHp, maxHp: object.maxHp, curMp: object.curMp, maxMp: object.maxMp, showHp, showMp: !isNpc || object.isSummon || !object.isAttackable, levelDifference: object.levelDifference }; // 0x101137a3

        if (!isNpc) this.setPlayerTargetStatus(object, status);
        return status;
    }

    @minChronicle("C1")
    protected setPlayerTargetStatus(object: NetObject_T, status: TargetStatus_T) {
        const pledge = this.network.community.pledgeInfos.get(object.clanId);

        status.isPlayer = true;
        status.clanId = object.clanId;
        status.clanName = pledge?.name;
        status.allyName = pledge?.allyName;
        status.clanCrest = pledge?.crest;
        status.allyCrest = pledge?.allyCrest;
    }

    public onPawnActionTarget(objectId: number, targetId: number) {
        if (objectId === this.network.actors.petInfo.objectId)
            this.servitorTarget = { objectId, targetId, time: performance.now() };
    }

    protected isHostileSkill(caster: NetObject_T, id: number, level: number) {
        return caster.kind === "npc" && caster.isAttackable || !!this.network.ui.getStrings().skillInfos[`${id}:${level}`]?.isDebuff;
    }

    protected recordIncomingAttack(attacker: NetObject_T, targetIds: number[]) {
        const { userId, petInfo } = this.network.actors;

        if (attacker.isDead || attacker.objectId === userId || attacker.objectId === petInfo.objectId) return;

        const targets = targetIds.filter(id => id === userId || id === petInfo.objectId);

        if (!targets.length) {
            this.incomingAttacks.delete(attacker.objectId);
            return;
        }

        this.incomingAttacks.set(attacker.objectId, { objectId: attacker.objectId, targetIds: targets, time: performance.now() });
        this.pruneIncomingAttacks();
    }

    protected pruneIncomingAttacks() {
        const now = performance.now();
        for (const [id, attack] of this.incomingAttacks) {
            const object = this.network.actors.objects.get(id);
            if (!object || object.isDead || object.isRemoved || now - attack.time > 15000) this.incomingAttacks.delete(id);
        }
    }

    public getServitorCombatState() {
        const { petInfo, userId, objects } = this.network.actors;
        const pet = objects.get(petInfo.objectId);
        this.pruneIncomingAttacks();
        const pursuit = this.servitorTarget;

        return {
            masterId: userId,
            objectId: petInfo.objectId,
            statusType: petInfo.statusType,
            alive: !!pet && !pet.isDead && !pet.isRemoved && petInfo.curHp > 0,
            targetId: pursuit.objectId === petInfo.objectId && performance.now() - pursuit.time < 10000 ? pursuit.targetId : 0,
            attackers: [...this.incomingAttacks.values()].filter(attack => attack.targetIds.includes(userId) || attack.targetIds.includes(petInfo.objectId))
        };
    }

    public requestPluginServitorAttack(action: number, targetId: number, owner: symbol) {
        const { petInfo, objects } = this.network.actors;
        const pet = objects.get(petInfo.objectId), target = objects.get(targetId);
        const attackAction = petInfo.statusType === GamePackets.PetStatusType_T.Summon ? ActionType_T.summonattack : ActionType_T.petattack;
        const game = this.network.session.game;
        this.pruneIncomingAttacks();
        const attack = this.incomingAttacks.get(targetId);

        if (action !== ActionType_T.summonattack && action !== ActionType_T.petattack || action !== attackAction) return;
        if (!game?.isConnected() || !pet || pet.isDead || petInfo.curHp <= 0 || !target || target.isDead) return;
        if (!attack?.targetIds.some(id => id === this.network.actors.userId || id === petInfo.objectId)) return;
        if (this.servitorAttackRequest || this.getTargetRestore() || performance.now() - this.servitorRequestTime < 500) return;

        const previousId = this.network.getTargetId();
        this.servitorRequestTime = performance.now();
        if (previousId === targetId) {
            game.requestActionUse(action, false, false);
            return;
        }

        const request: ServitorAttackRequest_T = { owner, action, targetId, previousId, servitorId: petInfo.objectId, timeout: 0, selected: false };
        this.servitorAttackRequest = request;
        request.timeout = window.setTimeout(() => this.cancelPluginServitorSelection(request.selected), 1000);
        game.action(targetId, this.network.getPlayerLocation(), false, false);
    }

    protected confirmPluginServitorSelection(targetId: number) {
        const request = this.servitorAttackRequest;

        if (!request || targetId !== request.targetId) return false;

        const target = this.network.actors.objects.get(targetId), petInfo = this.network.actors.petInfo;
        const pet = this.network.actors.objects.get(petInfo.objectId);
        if (target && !target.isDead && !target.isRemoved && this.incomingAttacks.has(targetId) && petInfo.objectId === request.servitorId && pet && !pet.isDead && petInfo.curHp > 0)
            this.network.session.game.requestActionUse(request.action, false, false);

        this.cancelPluginServitorSelection(true);
        return true;
    }

    protected getTargetRestore() {
        if (this.targetRestore && this.targetRestore.expires <= performance.now()) this.targetRestore = null;
        return this.targetRestore;
    }

    public onManualTargetRequest() {
        this.servitorRequestTime = performance.now();
        this.targetRestore = null;
        this.cancelPluginServitorSelection(false);
    }

    public cancelPluginServitorSelection(restore: boolean) {
        const request = this.servitorAttackRequest;
        if (!request) return;

        this.servitorAttackRequest = null;
        window.clearTimeout(request.timeout);
        if (!restore || !this.network.isInWorld() || !this.network.session.game?.isConnected()) return;

        const game = this.network.session.game;
        const previousId = this.network.actors.hasServerObject(request.previousId) ? request.previousId : 0;
        this.targetRestore = { targetId: request.targetId, previousId, expires: performance.now() + 2000 };
        if (previousId) game.action(previousId, this.network.getPlayerLocation(), false, false);
        else game.requestTargetCanceld(false);
    }

    public releasePluginServitorAttack(owner: symbol) {
        if (this.servitorAttackRequest?.owner === owner) this.cancelPluginServitorSelection(true);
    }

    public canUsePluginSkill(id: number) {
        const fishing = this.network.actors.objects.get(this.network.getUserId())?.fishing;

        if (id === FISHING) return !fishing && (!this.fishingRequest || this.fishingRequest.expired);
        if (id === PUMPING || id === REELING) return !!fishing?.isFighting;
        return true;
    }

    public requestPluginSkill(id: number, owner: symbol) {
        if (id === FISHING) this.fishingRequest = { owner, cancel: false, timeout: 0, expired: false, ambiguous: !!this.fishingRequest };
        this.network.session.game.requestMagicSkillUse(id, false, false);
    }

    public onSystemMessage(id: number) {
        if (!FISHING_REFUSALS.has(id) || !this.fishingRequest) return;

        this.clearFishingRequest();
        this.network.plugins.onSkillRefused(FISHING);
    }

    public failPluginSkill(owner: symbol) {
        if (this.fishingRequest?.owner === owner) this.holdFishingRequest(false);
    }

    public releasePluginSkills(owner: symbol, cancel: boolean) {
        if (this.fishingRequest?.owner === owner) this.holdFishingRequest(cancel);
        if (this.fishingOwner === owner) {
            this.fishingOwner = null;
            if (cancel) this.network.session.game.requestMagicSkillUse(FISHING, false, false);
        }
    }

    public leaveWorld() {
        this.cancelPluginServitorSelection(false);
        this.incomingAttacks.clear();
        this.targetRestore = null;
        this.servitorRequestTime = -Infinity;
        this.servitorTarget = { objectId: 0, targetId: 0, time: 0 };
        this.clearFishingRequest();
        this.fishingOwner = null;
    }

    protected holdFishingRequest(cancel: boolean) {
        const request: FishingRequest_T = { owner: null, cancel, timeout: 0, expired: false, ambiguous: this.fishingRequest?.ambiguous ?? false };

        request.timeout = window.setTimeout(() => {
            request.expired = true;
            this.network.plugins.publishEvent("fishing");
        }, FISHING_REQUEST_TIMEOUT);

        this.fishingRequest = request;
    }

    protected clearFishingRequest() {
        if (this.fishingRequest) window.clearTimeout(this.fishingRequest.timeout);
        this.fishingRequest = null;
    }

    protected publishFishing(fishing: NetObject_T["fishing"]) {
        const animation = fishing?.animation === GamePackets.FishingAnimation_T.Pumping ? "pumping" : fishing?.animation === GamePackets.FishingAnimation_T.Reeling ? "reeling" : null;

        this.network.plugins.setState("fishing", fishing ? { fighting: fishing.isFighting, time: fishing.time, hp: fishing.fishHp, mode: fishing.mode === GamePackets.FishingMode_T.Resisting ? "resisting" : "exhausted", animation } : null);
        this.network.plugins.publishEvent("fishing");
    }

    public onFishingStart(packet: PacketReader) {
        const object = this.network.actors.objects.get(packet.d());
        const fishType = packet.d(), x = packet.d(), y = packet.d(), z = packet.d();

        if (packet.getRemaining()) throw new Error("Invalid ExFishingStart payload.");

        if (!object || object.fishing || object.actor && object.actor.getUnrealScriptProperty("bFish")) return;

        object.fishing = { fishType, x, y, z, isFighting: false, time: 0, maxTime: 0, fishHp: 0, maxFishHp: 0, mode: GamePackets.FishingMode_T.Exhausted, lureType: GamePackets.FishingLureType_T.Beginner, isGoodUse: false, animation: GamePackets.FishingAnimation_T.None, penalty: 0 };
        this.startFishing(object);
        if (object.objectId !== this.network.actors.userId) return;

        const request = this.fishingRequest;

        this.clearFishingRequest();
        this.fishingOwner = request?.ambiguous ? null : request?.owner ?? null;
        if (request?.cancel && !request.ambiguous) this.network.session.game.requestMagicSkillUse(FISHING, false, false);
        if (request?.owner) this.network.plugins.onSkillConfirmed(FISHING);
        this.publishFishing(object.fishing);
    }

    public startFishing(object: NetObject_T) {
        const state = object.fishing;
        if (!state || !object.actor) return;

        const render = this.network.getParent().getComponent("render");
        let component = object.actor.findComponent<PawnFishingComponent>("pawnFishing");

        if (!component) component = object.actor.addComponent(new PawnFishingComponent(render, () => this.startFishingCombat(object)));
        void component.start(new Vector3(state.x, state.y, state.z), state.fishType, object.actor === render.player, this.network.ui.getScreenCanvas().width);
        if (object.actor === render.player) this.network.ui.startFishing();
    }

    public onFishingEnd(packet: PacketReader) {
        const object = this.network.actors.objects.get(packet.d()), isWin = packet.c();

        if (isWin > 1 || packet.getRemaining()) throw new Error("Invalid ExFishingEnd payload.");
        if (!object) return;

        object.fishing = null;
        if (object.objectId === this.network.actors.userId) {
            if (this.fishingRequest?.owner) this.network.plugins.onSkillConfirmed(FISHING);
            this.clearFishingRequest();
            this.fishingOwner = null;
            this.network.plugins.onSkillConfirmed(PUMPING);
            this.network.plugins.onSkillConfirmed(REELING);
            this.network.plugins.setState("fishing", null);
            this.network.plugins.publishEvent("fishingEnd", { won: isWin !== 0 });
        }
        if (!object.actor || !object.actor.getUnrealScriptProperty("bFish")) return;

        const component = object.actor.findComponent<PawnFishingComponent>("pawnFishing");

        if (component) component.end(isWin !== 0);
        if (object.actor === this.network.getParent().getComponent("render").player) this.network.ui.endFishing(isWin !== 0);
    }

    public onFishingStartCombat(packet: PacketReader) {
        const object = this.network.actors.objects.get(packet.d());
        const time = packet.d(), maxFishHp = packet.d(), mode = packet.c() as GamePackets.FishingMode_T, lureType = packet.c() as GamePackets.FishingLureType_T;

        if (packet.getRemaining()) throw new Error("Invalid ExFishingStartCombat payload.");
        if (!object || !object.fishing) return;

        Object.assign(object.fishing, { isFighting: true, time, maxTime: time, fishHp: maxFishHp, maxFishHp, mode, lureType });
        this.startFishingCombat(object);
        if (object.objectId === this.network.actors.userId) this.publishFishing(object.fishing);
    }

    protected startFishingCombat(object: NetObject_T) {
        const state = object.fishing;
        if (!state || !state.isFighting || !object.actor || !object.actor.getUnrealScriptProperty("bFish")) return;

        const component = object.actor.findComponent<PawnFishingComponent>("pawnFishing");
        if (!component || !component.getFloat() || object.actor.getUnrealScriptProperty("CurFishingType") === FishingType_T.FST_BATTLE) return;

        component.startCombat(state.mode);
        component.updateCombat(state.mode, state.animation);
        if (object.actor === this.network.getParent().getComponent("render").player) {
            this.network.ui.startFishingCombat(state.maxFishHp, state.maxTime, state.mode, state.lureType);
            this.showFishing(state);
        }
    }

    protected showFishing(state: GamePackets.FishingState_T): void { this.network.ui.updateFishing(state.fishHp, state.time, state.isGoodUse, state.mode, state.animation, state.penalty); }

    public onFishingHpRegen(packet: PacketReader) {
        const object = this.network.actors.objects.get(packet.d());
        const time = packet.d(), fishHp = packet.d(), mode = packet.c() as GamePackets.FishingMode_T, isGoodUse = packet.c() !== 0, animation = packet.c() as GamePackets.FishingAnimation_T, penalty = packet.d();

        if (packet.getRemaining()) throw new Error("Invalid ExFishingHpRegen payload.");
        if (!object || !object.fishing) return; // Broadcast: a fisher seen mid-fight never sent us ExFishingStart.

        Object.assign(object.fishing, { isFighting: true, time, fishHp, mode, isGoodUse, animation, penalty });
        if (object.objectId === this.network.actors.userId) this.publishFishing(object.fishing);
        if (!object.actor || !object.actor.getUnrealScriptProperty("bFish") || object.actor.getUnrealScriptProperty("CurFishingType") !== FishingType_T.FST_BATTLE) return;
        const component = object.actor.findComponent<PawnFishingComponent>("pawnFishing");

        if (component) component.updateCombat(mode, animation);
        if (component && component.getFloat() && object.actor === this.network.getParent().getComponent("render").player) this.showFishing(object.fishing);
    }
}

export default NetworkCombat;
