import waitForAreaLoad from "./world-loading";
import PawnHeroComponent from "../objects/components/pawn-hero-component";
import { setLoadingProgress, loadingTexts } from "../loading-progress";
import type NetworkManager from "./network-manager";
import type { Vector3Arr } from "@l2js/engine";
import { Vector3, type Object3D } from "three";
import BaseActor from "@chronicle/base-actor";
import type PawnAttackComponent from "../objects/components/pawn-attack-component";
import type { NAttackActionParam_T, AttackTarget_T } from "../objects/components/pawn-attack-component";
import type { Nameplate_T } from "../nwindow/nconsole-wnd";
import { CommandType_T } from "@chronicle/network/command-parser";
import GroundPickup from "@chronicle/objects/ground-pickup";
import L2Dice from "../objects/l2-dice";
import type { SectorObject } from "../objects/zone-object";
import { getRotatorQuaternionElements } from "@l2js/engine/utils/rotator";
import * as GamePackets from "@chronicle/network/game-packets";
import PacketReader from "@chronicle/network/packet-reader";
import type MovableObject from "../objects/movable-object";
import { setVector } from "./network-location";
import { EActorViewType_T, EL2GameAction_T } from "@l2js/engine/contracts/actor";
import type { ScriptComponent } from "../game/script-component";
import { type ICharacterArmorSelection, type ICharacterEquipment, type INpcDefinition, type INpcEquipment, PawnMeshType_T, WeaponType } from "@l2js/engine/contracts/pawn";
import type PawnRenderableComponent from "../rendering/components/pawn-renderable-component";
import type { CollisionQuery_T } from "../physics/collision-world";
import type PawnMovementComponent from "../physics/components/pawn-movement-component";
import { enableCloaks } from "../build-settings";

const MIN_ACTOR_DELTA = Math.fround(0.0005);
const MAX_ACTOR_DELTA = Math.fround(0.4);
const arrGameActions = [EL2GameAction_T.LGA_SaintConsensusClosed, EL2GameAction_T.LGA_SaintConsensusOpened, EL2GameAction_T.LGA_SaintConsensusClosing, EL2GameAction_T.LGA_SaintConsensusOpening];

type NetObjectKind_T = "user" | "player" | "npc";
type NpcResourceMode_T = "none" | "equipment" | "template";
type DoorState_T = { objectId: number, canBeAttacked: boolean, damageGrades: number[] };

export type NetSkill_T = { locList?: readonly Vector3Arr[], effectIds?: readonly number[], id: number, level: number, hitTime: number, receivedTime: number, associatedActors: AttackTarget_T[], associatedObjectIds: number[] };

type PendingAttack_T = { hits: readonly NAttackActionParam_T[], position: GamePackets.Location_T };

type PendingSkill_T = { locList?: readonly Vector3Arr[], effectIds?: readonly number[], targetObjectId: number, id: number, level: number, hitTime: number, receivedTime: number, position: GamePackets.Location_T, isTransient: boolean, associatedObjectIds: number[] };

export type NetObject_T = {
    objectId: number;
    npcId: number;
    selectedId: number;
    clanId: number;
    clanCrestId: number;
    allyId: number;
    allyCrestId: number;
    kind: NetObjectKind_T;
    actor: BaseActor;
    actorReady: Promise<BaseActor>;
    resolveActor: (actor: BaseActor) => void;
    isRemoved: boolean;
    position: Vector3;
    destination: Vector3;
    moveTime: number;
    moveOffset: number;
    heading: number;
    name: string;
    title: string;
    curHp: number;
    maxHp: number;
    curMp: number;
    maxMp: number;
    levelDifference: number;
    karma: number;
    pvpFlag: GamePackets.PvpFlag_T;
    recommendations: number;
    nameColor: number;
    titleColor: number;
    isLookingForParty: boolean;
    isSummon: boolean;
    questMarkType: number;
    isAttackable: boolean;
    relation: number;
    isDead: boolean;
    appearanceKey: string;
    speeds: GamePackets.Speeds_T & { hasFallbackCollision?: boolean };
    isRunning: boolean;
    environment: number;
    isInCombat: boolean;
    waitType: GamePackets.WaitType_T;
    privateStoreType: GamePackets.PrivateStoreType_T;
    matchedStoreType: GamePackets.PrivateStoreType_T;
    chatMessage: string;
    chatTime: number;
    chairStaticObjectId: number;
    cubics: number[];
    abnormalState: number;
    appendixState: number;
    isHero: boolean;
    pendingTeam: number;
    fishing: GamePackets.FishingState_T;
    skill?: NetSkill_T;
    pendingFly: { origin: Vector3, destination: Vector3 };
    pendingVehicleMove: { vehicleId: number, position: Vector3 };
    pendingRotation: { direction: number, speed: number };
    pendingAttack: PendingAttack_T;
    pendingSkill: PendingSkill_T;
    pendingTransientSkills: PendingSkill_T[];
};

type PetRemainTime_T = { maxTime: number, remainingTime: number };

const CHAT_BALLOON_TIME = 6000; // NCConsole 0x1005f070: 1 s timer, the balloon is cleared on the sixth tick.

const NETWORK_BOW_RANGE = 2000;

const NPC_SPAWN_CONCURRENCY = 8;

const tmpNpcSpawnPosition = new Vector3();
const tmpNpcSpawnQuery: CollisionQuery_T = { location: new Vector3(), delta: new Vector3(), extent: new Vector3(), sourceIsPlayer: false, traceWorld: true, ignorePawns: true };

export class NetworkActors {
    public readonly objects = new Map<number, NetObject_T>();
    protected readonly cacheActorObjects = new WeakMap<Object3D, NetObject_T>();
    public readonly doors = new Map<number, number>();
    public readonly doorPositions = new Map<number, number>();
    public readonly doorStatuses = new Map<number, { curHp: number, maxHp: number, showHp: boolean }>();
    protected readonly doorStates = new Map<number, DoorState_T>();
    public readonly staticObjects = new Map<number, number>();
    public readonly appearances = new Map<number, GamePackets.Appearance_T>();
    public readonly pickups = new Map<number, GroundPickup>();
    public readonly npcNames = new Map<number, string>();
    public readonly appearanceLoads = new WeakMap<BaseActor, Promise<void>>();
    protected readonly bodyKeys = new WeakMap<BaseActor, string>();
    protected readonly appearanceRequests = new WeakMap<BaseActor, number>();
    protected readonly disappearNpcActions = new Map<BaseActor, number>();
    protected readonly risingNpcs = new Set<BaseActor>();
    protected readonly arrDetachedPawns: BaseActor[] = [];
    public petStatusType = GamePackets.PetStatusType_T.Unset;
    public deletedPetId = 0;
    public petInfo: GamePackets.PetStatus_T = { objectId: -1, npcId: -GamePackets.NPC_ID_OFFSET, name: "", x: 0, y: 0, z: 0, statusType: GamePackets.PetStatusType_T.None, curFood: 0, maxFood: 0, curHp: 0, maxHp: 0, curMp: 0, maxMp: 0, field42: 0, level: 0, exp: 0, minExp: 0, nextExp: 0, weight: 0, maxWeight: 0, pAtk: 0, pDef: 0, mAtk: 0, mDef: 0, accuracy: 0, evasion: 0, critical: 0, speed: 0, attackSpeed: 0, castSpeed: 0, field60: 0, isMountable: false, soulshotsUsed: 0, spiritshotsUsed: 0 };
    public npcSpawnCount = 0;
    public readonly npcSpawnWaiters: (() => void)[] = [];
    protected readonly pendingNpcSpawns = new WeakMap<NetObject_T, GamePackets.NpcInfo_T>();
    protected readonly pendingNpcResources = new WeakMap<NetObject_T, GamePackets.NpcInfo_T>();
    public petRemainTime: PetRemainTime_T = null;
    public userId = 0;
    public userInfo: GamePackets.UserInfo_T = null;
    public inWorld = false;
    public enterWorldRequested = false;
    public worldLevel: SectorObject = null;
    public missingSector: string = null;
    public teleportGeneration = 0;
    public teleportInfoPending = false;
    public userAppearanceLoad: Promise<void> = null;
    public worldLoad: Promise<void> = null;
    public dice: GamePackets.Dice_T = null;

    public constructor(protected readonly network: NetworkManager) {}

    public hasServerObject(objectId: number): boolean { return this.objects.has(objectId) || this.pickups.has(objectId) || this.hasStaticObject(objectId); }

    public hasStaticObject(objectId: number): boolean {
        if (this.doors.has(objectId)) return true;
        for (const id of this.staticObjects.values()) if (id === objectId) return true;

        return false;
    }

    public getStaticObjectName(objectId: number): string | null {
        let realId = this.doors.get(objectId);

        if (!realId)
            for (const [id, serverId] of this.staticObjects) if (serverId === objectId) {
                realId = id;
                break;
            }

        if (!realId) return null;

        return this.network.ui.getStrings().staticObjectNames[realId] ?? "";
    }

    public async loadNpcNames() {
        for (const npc of await this.network.getParent().getComponent("render").listNpcs()) this.npcNames.set(npc.id, npc.name);
    }

    public getActionTarget(objectId: number): AttackTarget_T {
        const object = this.objects.get(objectId);

        if (object) return object.actor;

        return this.findDoor(objectId);
    }

    protected findDoor(objectId: number): MovableObject | null {
        const doorId = this.doors.get(objectId);

        return doorId ? this.network.getParent().getComponent("render").findMovableByRealId(doorId) : null;
    }

    public findObjectByActor(actor: Object3D): NetObject_T {
        const cached = this.cacheActorObjects.get(actor);

        if (cached && cached.actor === actor && this.objects.get(cached.objectId) === cached) return cached;

        for (const object of this.objects.values()) {
            if (object.actor !== actor) continue;

            this.cacheActorObjects.set(actor, object);
            return object;
        }

        return null;
    }

    protected getMeshType(appearance: GamePackets.Appearance_T): PawnMeshType_T { // User::GetMeshType 0x736020, stored as Pawn.CharClassID.
        const race = appearance.race, classId = appearance.baseClassId ?? appearance.classId, sex = appearance.sex !== 0 ? 1 : 0;

        switch (race) {
            case GamePackets.Race_T.HUMAN:
                if (classId <= 9 || classId >= 88 && classId <= 93) return sex ? PawnMeshType_T.FFighter : PawnMeshType_T.MFighter;
                if (classId <= 17 || classId >= 94 && classId <= 98) return sex ? PawnMeshType_T.FMagic : PawnMeshType_T.MMagic;
                return PawnMeshType_T.FDwarf;
            case GamePackets.Race_T.ELF: return sex ? PawnMeshType_T.FElf : PawnMeshType_T.MElf;
            case GamePackets.Race_T.DARK_ELF: return sex ? PawnMeshType_T.FDarkElf : PawnMeshType_T.MDarkElf;
            case GamePackets.Race_T.ORC:
                if (classId >= 44 && classId <= 48 || classId >= 113 && classId <= 114) return sex ? PawnMeshType_T.FOrc : PawnMeshType_T.MOrc;
                if (classId >= 49 && classId <= 52 || classId >= 115 && classId <= 116) return sex ? PawnMeshType_T.FShaman : PawnMeshType_T.MShaman;
                return PawnMeshType_T.FDwarf;
            case GamePackets.Race_T.DWARF: return sex ? PawnMeshType_T.FDwarf : PawnMeshType_T.MDwarf;
            default: return PawnMeshType_T.FDwarf;
        }
    }

    protected getArmor(paperdoll: number[]): ICharacterArmorSelection {
        return { underwear: paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_UNDER], chest: paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_CHEST], legs: paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_LEGS], gloves: paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_GLOVES], boots: paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_FEET] };
    }

    public getAppearanceKey(appearance: GamePackets.Appearance_T) {
        const paperdoll = appearance.paperdoll;

        return [appearance.race, appearance.sex, appearance.baseClassId ?? appearance.classId, appearance.face, appearance.hairStyle, appearance.hairColor, appearance.enchantLevel, paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_UNDER], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_CHEST], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_LEGS], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_GLOVES], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_FEET], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_RHAND], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_LHAND], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_LRHAND], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_HEAD], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_HAIR], enableCloaks ? paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_BACK] : 0].join(":");
    }

    public loadAppearance(appearance: GamePackets.Appearance_T, actor: BaseActor, deferSoundsAndEffects = false): Promise<void> {
        const load = this.applyAppearance(appearance, actor, deferSoundsAndEffects);

        this.appearanceLoads.set(actor, load);

        return load;
    }

    public async loadUserAppearance(appearance: GamePackets.Appearance_T, actor: BaseActor): Promise<void> {
        const load = this.loadAppearance(appearance, actor);

        this.userAppearanceLoad = load;
        try { await load; }
        finally {
            if (this.userAppearanceLoad === load) this.userAppearanceLoad = null;
        }
    }

    protected getBodyKey(appearance: GamePackets.Appearance_T): string {
        const paperdoll = appearance.paperdoll;

        return [appearance.race, appearance.sex, appearance.baseClassId ?? appearance.classId, appearance.face, appearance.hairStyle, appearance.hairColor, paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_UNDER], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_CHEST], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_LEGS], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_GLOVES], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_FEET], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_HEAD], paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_HAIR]].join(":");
    }

    protected getEquipment(appearance: GamePackets.Appearance_T): ICharacterEquipment {
        const paperdoll = appearance.paperdoll;

        return { enchantLevel: appearance.enchantLevel, rightHand: paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_RHAND] || paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_LRHAND], leftHand: paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_LHAND], head: paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_HEAD], hair: paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_HAIR], back: enableCloaks ? paperdoll[GamePackets.Paperdoll_T.PAPERDOLL_BACK] : 0 };
    }

    protected getWeaponType(equipment: ICharacterEquipment): WeaponType { // User::GetAnimType
        const { itemInfos } = this.network.ui.getStrings(), right = itemInfos[equipment.rightHand], left = itemInfos[equipment.leftHand];

        if (right) return right.handness === WeaponType.WT_HAND ? WeaponType.WT_1HS : right.handness;

        return left?.templateClass === "weapon" ? WeaponType.WT_1HS : WeaponType.WT_HAND;
    }

    protected async applyAppearance(appearance: GamePackets.Appearance_T, actor: BaseActor, deferSoundsAndEffects: boolean) {
        const asset = this.network.getParent().getComponent("asset");
        const bodyKey = this.getBodyKey(appearance);
        const isEquipmentOnly = this.bodyKeys.get(actor) === bodyKey;
        const request = (this.appearanceRequests.get(actor) || 0) + 1;

        this.appearanceRequests.set(actor, request);

        if (!isEquipmentOnly) this.bodyKeys.delete(actor);
        const meshType = this.getMeshType(appearance);
        const group = await asset.getCharGroup(PawnMeshType_T[meshType]), index = group.index;

        if (this.appearanceRequests.get(actor) !== request || actor.isPendingKill()) return;

        actor.charClassId = meshType;
        const hairStyle = group.hairStyles.includes(appearance.hairStyle) ? appearance.hairStyle : group.hairStyles[0];
        const colours = group.hairColours[hairStyle];

        const { itemInfos } = this.network.ui.getStrings();
        let paperdoll = appearance.paperdoll;

        for (let slot = 0; slot < paperdoll.length; slot++) { // User::SetPawnResource 0x1046bc87
            const id = paperdoll[slot];

            if (id > 0 && !itemInfos[id]) {
                if (paperdoll === appearance.paperdoll) paperdoll = paperdoll.slice();
                paperdoll[slot] = 0;
            }
        }
        if (paperdoll !== appearance.paperdoll) appearance = { ...appearance, paperdoll };

        const equipment = this.getEquipment(appearance);

        if (isEquipmentOnly) actor.getComponent<PawnAttackComponent>("pawnAttack").runAfterAction(() => {
            if (this.appearanceRequests.get(actor) !== request || actor.isPendingKill() || !asset.changeWeaponType(actor, this.getWeaponType(equipment))) return;

            const object = this.findObjectByActor(actor);

            if (object) this.network.combat.setIdleAnimation(object);
        });
        if (isEquipmentOnly) await asset.loadCharacterEquipment(this.network.getParent().getComponent("render"), actor, index, hairStyle, equipment);
        else {
            await asset.loadCharacter(
                this.network.getParent().getComponent("render"),
                index,
                Math.min(appearance.face, group.faceVariants - 1),
                hairStyle,
                colours.includes(appearance.hairColor) ? appearance.hairColor : colours[0],
                this.getArmor(appearance.paperdoll),
                actor,
                equipment,
                deferSoundsAndEffects
            );

            if (this.appearanceRequests.get(actor) === request) this.bodyKeys.set(actor, bodyKey);
        }

        if (actor.scriptClassId) actor.setUnrealScriptProperty("WalkAnimFrameInMove", group.walkAnimationFrames); // UGameEngine::OnUserInfo 0x1047ba52, OnCharInfo 0x1047ab6f
        const object = this.findObjectByActor(actor);

        if (object && object.kind === "user" || this.network.movement.riders.get(this.userId) === actor) {
            actor.setUnrealScriptProperty("CanIngnoreCollision", false);
            if (!this.missingSector && actor === this.network.getParent().getComponent("render").player) asset.playerController.setPawn(actor);
        }

        if (object) {
            actor.setUnrealScriptProperty("bNpc", object.kind === "npc");
            this.network.community.applySpeeds(actor, object.speeds, object.isRunning);
            this.network.combat.setIdleAnimation(object);
            this.network.community.applyPartyMember(object);
        }

        for (const [objectId, rider] of this.network.movement.riders) {
            if (rider !== actor) continue;

            const mount = this.objects.get(objectId).actor;

            mount.playMovementAnimation(mount.isLocomoting() ? "running" : "idle");
        }

    }

    public async enterWorld(entry: GamePackets.Appearance_T) {
        const render = this.network.getParent().getComponent("render");
        const asset = this.network.getParent().getComponent("asset");
        const physics = this.network.getParent().getComponent("physics");
        const generation = this.teleportGeneration;
        const [x, y] = render.getSectorId(render.player.position);
        const sectorName = `${x}_${y}`;

        asset.setStreaming(render, false);
        try {
            await asset.prepareGameplayEffects();
        } catch (error) {
            if (generation !== this.teleportGeneration) return;
            throw error;
        }
        if (generation !== this.teleportGeneration) return;

        if (!asset.hasSector(sectorName) && !this.network.session.game.isPlayingReplay()) {
            this.missingSector = sectorName;
            render.player.visible = false;
            await this.loadAppearance(entry, render.player);
            if (generation === this.teleportGeneration) this.sendEnterWorld();
            return;
        }

        const loading = asset.setAlwaysLoaded(render, sectorName);
        asset.setStreaming(render, true);
        const level = await loading;

        if (generation !== this.teleportGeneration) {
            asset.unloadAlwaysLoaded(render, sectorName, level);
            return;
        }

        this.worldLevel = level;
        render.setLevel(level);
        level.neverUnload = false;

        await this.loadAppearance(entry, render.player);

        if (generation !== this.teleportGeneration) return;

        render.player.setUnrealScriptProperty("Level", level.levelInfoActor as any);
        asset.playerController.setPawn(render.player);
        physics.setPawnZone(render.player, false, true);
        physics.setPawnVolumes(render.player);

        await waitForAreaLoad(asset, render, () => generation === this.teleportGeneration);

        if (generation !== this.teleportGeneration) return;

        asset.playerController.call("Possess", [render.player]);
        this.sendEnterWorld();
    }

    protected sendEnterWorld(): void {
        this.userAppearanceLoad = null;
        if (this.network.session.game.isPlayingReplay()) this.network.items.skillListLoad = this.network.items.resolveSkillList = null;
        else this.network.items.skillListLoad = new Promise(resolve => this.network.items.resolveSkillList = resolve);
        this.enterWorldRequested = true;
        this.network.session.game.enterWorld();
        this.network.session.game.requestSkillList();
        this.network.session.game.requestSkillCoolTime();
    }

    public resumeWorld(level: SectorObject): void {
        const game = this.network.getParent(), render = game.getComponent("render"), player = render.player;
        const controller = game.getComponent("asset").playerController, physics = game.getComponent("physics");

        this.worldLevel = level;
        render.setLevel(level);
        player.setUnrealScriptProperty("Level", level.levelInfoActor as any);
        controller.setPawn(player);
        physics.setPawnZone(player, false, true);
        physics.setPawnVolumes(player);
        if (player.ridePawn) {
            player.ridePawn.setUnrealScriptProperty("Level", level.levelInfoActor as any);
            physics.setPawnZone(player.ridePawn, false, true);
            physics.setPawnVolumes(player.ridePawn);
        }
        controller.call("Possess", [player]);
        this.missingSector = null;
        player.visible = true;
    }

    public showMissingSector(): void {
        this.network.ui.showWorld();
        this.network.ui.showMessage(`Map ${this.missingSector} is missing. Use /unstuck, a Scroll of Escape, or To Village if dead.`);
    }

    public updateWorldLevel(): void {
        if (!this.worldLevel || !this.inWorld || this.userAppearanceLoad) return;

        const render = this.network.getParent().getComponent("render"), level = render.getSector(render.player.position);

        if (!level || level === this.worldLevel || level.isRetired || !level.staticMeshGroup || !render.isSectorWarm(level)) return;

        const previous = this.worldLevel, physics = this.network.getParent().getComponent("physics");

        render.setLevel(level, previous.levelInfoActor.getUnrealScriptProperty("NetMode") as any, false);
        this.worldLevel = level;
        this.network.getParent().getComponent("asset").playerController.scriptProperties.set("Level", level.levelInfoActor as any);

        const pawns = new Set<BaseActor>();
        for (const host of previous.moveLevelActors(level)) {
            const actor = host as BaseActor;

            if (actor.findComponent && actor.findComponent("pawnMovement")) pawns.add(actor);
        }

        function refreshZone(pawn: BaseActor): void {
            if (!pawns.delete(pawn)) return;
            if (pawn.scriptBase) refreshZone(pawn.scriptBase);
            physics.setPawnZone(pawn, false, true);
            physics.setPawnVolumes(pawn);
        }

        for (const pawn of pawns) refreshZone(pawn);
    }

    protected createObject(objectId: number, kind: NetObjectKind_T, info: GamePackets.CreatureInfo_T): NetObject_T {
        const object: NetObject_T = {
            objectId,
            npcId: kind === "npc" ? (info as GamePackets.NpcInfo_T).npcId : 0,
            selectedId: 0,
            clanId: 0,
            clanCrestId: 0,
            allyId: 0,
            allyCrestId: 0,
            kind,
            actor: null,
            actorReady: null,
            resolveActor: null,
            isRemoved: false,
            position: setVector(new Vector3(), info),
            destination: null,
            moveTime: this.network.getParent().getCurrentTime(),
            moveOffset: 0,
            heading: info.heading,
            name: info.name,
            title: info.title,
            curHp: 0,
            maxHp: 0,
            curMp: 0,
            maxMp: 0,
            levelDifference: 0,
            karma: info.karma,
            pvpFlag: info.pvpFlag,
            recommendations: info.recommendations,
            nameColor: info.nameColor,
            titleColor: 0,
            isLookingForParty: (info as GamePackets.CharInfo_T).isLookingForParty,
            isSummon: false,
            questMarkType: -1,
            isAttackable: false,
            relation: GamePackets.UserRelation_T.None,
            isDead: info.isAlikeDead,
            chairStaticObjectId: 0,
            cubics: (info as any).cubics || [],
            abnormalState: info.abnormalState,
            appendixState: 0,
            isHero: false,
            pendingTeam: null,
            fishing: null,
            appearanceKey: null,
            speeds: info,
            isRunning: info.isRunning,
            environment: null,
            isInCombat: info.isInCombat,
            waitType: (info as any).isSitting ? GamePackets.WaitType_T.WT_SITTING : GamePackets.WaitType_T.WT_STANDING,
            privateStoreType: (info as any).privateStoreType || GamePackets.PrivateStoreType_T.STORE_PRIVATE_NONE,
            matchedStoreType: GamePackets.PrivateStoreType_T.STORE_PRIVATE_NONE,
            chatMessage: null,
            chatTime: 0,
            pendingFly: null,
            pendingVehicleMove: null,
            pendingRotation: null,
            pendingAttack: null,
            pendingSkill: null,
            pendingTransientSkills: []
        };

        object.actorReady = new Promise(resolve => object.resolveActor = resolve);
        this.objects.set(objectId, object);
        this.network.combat.flushPendingSkills(objectId);

        return object;
    }

    public onDoorInfo(packet: PacketReader) {
        const objectId = packet.d(), doorId = packet.d();

        if (objectId <= 0 || doorId <= 0 || packet.getRemaining()) throw new Error("Invalid DoorInfo payload.");
        this.doors.set(objectId, doorId);
    }

    public onDoorStatusUpdate(packet: PacketReader) {
        const objectId = packet.d(), isClosed = packet.d(), damage = packet.d(), showHp = packet.d(), doorId = packet.d(), maxHp = packet.d(), currentHp = packet.d();

        if (objectId <= 0 || (isClosed !== 0 && isClosed !== 1) || damage < 0 || (showHp !== 0 && showHp !== 1) || doorId <= 0 || maxHp < 0 || currentHp < 0 || currentHp > maxHp || packet.getRemaining())
            throw new Error("Invalid DoorStatusUpdate payload.");

        const previous = this.doorStates.get(doorId);
        const damageGrades = previous?.objectId === objectId ? previous.damageGrades : [];
        const canBeAttacked = showHp !== 0;
        const updateDamage = damage <= 6;

        // Native movers retain the last available mesh when an intermediate grade is missing.
        if (updateDamage && damageGrades[0] !== damage) {
            const index = damageGrades.indexOf(damage);
            if (index >= 0) damageGrades.splice(index, 1);
            damageGrades.unshift(damage);
        }

        const mover = this.network.getParent().getComponent("render").findMovableByRealId(doorId);

        this.doorStates.set(doorId, { objectId, canBeAttacked, damageGrades });
        this.doorStatuses.set(objectId, { curHp: currentHp, maxHp, showHp: canBeAttacked });
        this.doorPositions.set(doorId, isClosed === 0 ? 1 : 0);
        if (mover) {
            mover.setUnrealScriptProperty("bCanBeAttacked", canBeAttacked);
            mover.setOpen(isClosed === 0);
            if (updateDamage && mover.setDamageGrade(damage, damageGrades))
                mover.playBrokenSound(this.network.getParent().getComponent("audio"));
        }
        if (objectId === this.network.getTargetId()) this.network.combat.updateTarget();
    }

    public getDoorObjectId(mover: MovableObject): number {
        const realId = mover.getUnrealScriptProperty("L2ServerObjectRealID") as number;

        for (const [objectId, doorId] of this.doors) if (doorId === realId) return objectId;

        return 0;
    }

    public getDoorPosition(mover: MovableObject): number {
        const doorId = mover.getUnrealScriptProperty("L2ServerObjectRealID") as number;
        const door = this.doorStates.get(doorId);

        if (door) {
            mover.setUnrealScriptProperty("bCanBeAttacked", door.canBeAttacked);
            if (door.damageGrades.length) mover.setDamageGrade(door.damageGrades[0], door.damageGrades);
        }
        return this.doorPositions.get(doorId);
    }

    public clearDoors(): void {
        this.doorStates.clear();
        this.doors.clear();
        this.doorPositions.clear();
        this.doorStatuses.clear();
    }

    protected clearDoor(objectId: number): void {
        const doorId = this.doors.get(objectId);

        if (this.doorStates.get(doorId)?.objectId === objectId) {
            this.doorStates.delete(doorId);
            this.doorPositions.delete(doorId);
        }
        this.doors.delete(objectId);
        this.doorStatuses.delete(objectId);
    }

    public onUserInfo(packet: PacketReader) {
        const info = GamePackets.readUserInfo(packet);
        if (!this.enterWorldRequested) return; // EnterWorld.java:185 sends a fresh UserInfo.

        const render = this.network.getParent().getComponent("render");
        const player = this.network.movement.riders.get(info.objectId) || render.player;
        const isFirst = !this.inWorld;
        let object = this.objects.get(info.objectId);

        info.isRunning = this.network.movement.isRunning;
        info.environment = object?.environment;

        if (this.userInfo) {
            const played = new Set<number>();

            for (let slot = 0; slot < info.paperdollObjects.length; slot++) {
                const previous = this.userInfo.paperdollObjects[slot], current = info.paperdollObjects[slot];
                const objectId = current || previous;

                if (previous === current || played.has(objectId)) continue;

                played.add(objectId);
                const itemId = current ? info.paperdoll[slot] : this.userInfo.paperdoll[slot];
                const sound = this.network.ui.getStrings().itemInfos[itemId]?.equipSound; // OnEquipItemPlaySound 0x1047ee37

                if (sound && sound.toLowerCase() !== "none") void this.network.getParent().getComponent("audio").playInterfaceSound(sound); // Engine 0x10424468/0x10424549: UserInfo equipment transitions, outgoing sound on removal.
            }
        }

        this.userInfo = info;

        if (!object) {
            object = this.createObject(info.objectId, "user", info);
            object.actor = player;
            player.setUnrealScriptProperty("CreatureID", info.objectId);
            object.resolveActor(player);
            object.appearanceKey = this.getAppearanceKey(this.network.session.game.isPlayingReplay() ? info : this.network.session.characters[this.network.session.selectedSlot]);
        }

        this.objects.delete(info.objectId);
        this.objects.set(info.objectId, object);
        object.isAttackable = false;

        this.userId = info.objectId;
        this.appearances.set(info.objectId, { ...info, paperdoll: info.paperdoll.slice() });
        object.heading = info.heading;
        object.pendingRotation = null;
        setVector(object.position, info);
        object.name = info.name;
        object.title = info.title;
        object.clanId = info.clanId;
        object.clanCrestId = info.clanCrestId;
        object.allyId = info.allyId;
        object.allyCrestId = info.allyCrestId;
        if (info.clanId > 0) this.network.community.updatePledgeInfo(info.clanId, info.clanCrestId, info.allyId, info.allyCrestId, info.largeCrestId);
        object.curHp = info.curHp;
        object.maxHp = info.maxHp;
        object.curMp = info.curMp;
        object.maxMp = info.maxMp;
        object.karma = info.karma;
        object.pvpFlag = info.pvpFlag;
        object.relation = info.clanRelation;
        object.recommendations = info.recommendations;
        object.nameColor = info.nameColor;
        object.isLookingForParty = info.isLookingForParty;
        object.speeds = info;
        object.cubics = info.cubics;
        object.isRunning = this.network.movement.isRunning;
        object.privateStoreType = info.privateStoreType;

        player.setUnrealScriptProperty("bNpc", false);
        player.setUnrealScriptProperty("CanIngnoreCollision", false);
        if (!info.mountType || this.network.movement.riders.has(info.objectId)) this.network.community.applySpeeds(object.actor, info, this.network.movement.isRunning);
        if (isFirst || this.teleportInfoPending || this.network.session.game.isPlayingReplay()) object.actor.setRotationYaw(info.heading);
        this.network.combat.setIdleAnimation(object, false);

        if (isFirst) {
            this.inWorld = true;
            player.teleportTo(setVector(object.position, info), true);
        }

        this.network.combat.updateCubics(object);
        this.network.combat.updateAbnormalState(object, info.abnormalState);
        this.network.movement.isMounted = info.mountType !== GamePackets.MountType_T.NONE;
        this.updateMountable();
        this.network.ui.setInventoryOrderOwner(info.name, this.network.items.inventoryOrderNamespace);
        this.network.ui.setWindowOwner(JSON.stringify([this.network.session.gameServerUrl, info.objectId]));
        this.network.ui.setStatus(info);
        this.network.ui.setClan(this.network.community.clanInfo);

        const key = this.getAppearanceKey(info);

        if (key !== object.appearanceKey) {
            object.appearanceKey = key;
            void this.loadUserAppearance(info, player);
        }

        this.updatePlayerState(object, info);

        if (isFirst) this.worldLoad = this.finishLoading();
        this.teleportInfoPending = false;
    }

    protected async finishLoading() {
        const render = this.network.getParent().getComponent("render");
        const asset = this.network.getParent().getComponent("asset");
        const generation = this.teleportGeneration;

        if (this.missingSector) {
            this.showMissingSector();
            return;
        }

        void this.preloadUserSkills();
        setLoadingProgress(0.1, loadingTexts.playerAppearance());
        await this.userAppearanceLoad;
        if (!this.inWorld || generation !== this.teleportGeneration) return;

        setLoadingProgress(0.3, loadingTexts.skills());
        await this.network.items.skillListLoad;

        while (this.inWorld && generation === this.teleportGeneration) {
            const isAreaLoaded = asset.isAreaLoaded(render, render.player.position);

            if (isAreaLoaded && render.areProgramsReady() && this.npcSpawnCount === 0 && this.npcSpawnWaiters.length === 0) break;

            setLoadingProgress(isAreaLoaded ? 0.9 : 0.5, isAreaLoaded ? loadingTexts.nearbyCharacters(this.npcSpawnCount + this.npcSpawnWaiters.length) : loadingTexts.area());
            await new Promise(resolve => setTimeout(resolve, 100));
        }

        if (!this.inWorld || generation !== this.teleportGeneration) return;

        if (!this.network.session.game.isPlayingReplay() && !this.network.movement.isMounted) {
            const player = render.player, movement = player.getComponent<PawnMovementComponent>("pawnMovement");
            movement.adjustSpawnLocation(setVector(new Vector3(), this.userInfo));
        }

        render.setZoneMusicEnabled(true);
        this.network.items.requestManorList(); // NConsole 0x1006fa20 -> 0x1006db90 on the switch into the game console
        if (!this.network.session.replayLoading) this.network.ui.showWorld();
    }

    protected async preloadUserSkills() {
        const skillListLoad = this.network.items.skillListLoad;

        await this.userAppearanceLoad;
        await skillListLoad;
        if (!this.inWorld || skillListLoad !== this.network.items.skillListLoad) return;
        this.network.items.skillListLoad = null;
        if (!this.network.session.game.isPlayingReplay()) void this.network.items.preloadSkills();
    }

    public onCharInfo(packet: PacketReader) { this.setCharInfo(GamePackets.readCharInfo(packet)); }

    public setCharInfo(info: GamePackets.CharInfo_T) {
        if (info.clanId > 0) this.network.community.updatePledgeInfo(info.clanId, info.clanCrestId, info.allyId, info.allyCrestId, info.largeCrestId);
        let object = this.objects.get(info.objectId);

        if (info.isInvisible) {
            if (object) this.removeObject(info.objectId);
            return;
        }

        this.appearances.set(info.objectId, { ...info, paperdoll: info.paperdoll.slice() });

        if (object) {
            Object.assign(object, { clanId: info.clanId, clanCrestId: info.clanCrestId, allyId: info.allyId, allyCrestId: info.allyCrestId });
            this.objects.delete(info.objectId);
            this.objects.set(info.objectId, object);
            object.isAttackable = false;

            const wasDead = object.isDead;
            object.heading = info.heading;
            object.pendingRotation = null;
            this.network.movement.adjustPawnLocation(object, info);
            object.name = info.name;
            object.title = info.title;
            object.karma = info.karma;
            object.pvpFlag = info.pvpFlag;
            object.nameColor = info.nameColor; // CharInfo builds a new user and keeps only the pawn and the relation, C4 0x10422a86
            object.isLookingForParty = info.isLookingForParty;
            object.recommendations = info.recommendations;
            object.speeds = info;
            object.isRunning = info.isRunning;
            object.isInCombat = info.isInCombat;
            object.isDead = info.isAlikeDead;
            object.privateStoreType = info.privateStoreType;
            object.cubics = info.cubics;
            this.network.combat.updateCubics(object);
            this.network.combat.updateAbnormalState(object, info.abnormalState);

            if (object.isDead) {
                object.destination = null;
                object.pendingFly = null;
                object.pendingVehicleMove = null;
                object.pendingAttack = null;
                object.pendingTransientSkills.length = 0;
                this.network.combat.stopSkill(object.objectId);
            }

            if (object.actor) {
                if (!info.mountType || this.network.movement.riders.has(info.objectId)) this.network.community.applySpeeds(object.actor, info, info.isRunning);
                if (object.isDead) {
                    if (!wasDead) object.actor.playDeathAnimation(() => { });
                } else {
                    this.network.combat.setIdleAnimation(object);
                    if (wasDead) object.actor.revive();
                }
            }
            this.network.community.applyPartyMember(object);

            const key = this.getAppearanceKey(info);

            if (object.actor && key !== object.appearanceKey) {
                object.appearanceKey = key;
                void this.loadAppearance(info, this.network.movement.riders.get(info.objectId) || object.actor);
            }

            this.updatePlayerState(object, info);
            return;
        }

        object = this.createObject(info.objectId, "player", info);
        Object.assign(object, { clanId: info.clanId, clanCrestId: info.clanCrestId, allyId: info.allyId, allyCrestId: info.allyCrestId });
        object.appearanceKey = this.getAppearanceKey(info);
        this.network.community.applyPartyMember(object);
        this.updatePlayerState(object, info);

        void this.spawnInWorld(object, () => this.spawnPlayer(object, info));
    }

    protected updatePlayerState(object: NetObject_T, info: GamePackets.UserInfo_T | GamePackets.CharInfo_T) {
        this.network.movement.setRide({ objectId: info.objectId, isMounted: info.mountType !== GamePackets.MountType_T.NONE, mountType: info.mountType, npcId: info.mountNpcId });
        this.updateHero(object, info.isHero);
        this.network.combat.updateTeam(object, info.team);
        if (object.objectId === this.network.getTargetId()) this.network.combat.updateTarget();
    }

    protected async spawnInWorld(object: NetObject_T, spawn: () => Promise<void>): Promise<void> {
        while (!this.worldLevel && !this.missingSector && !object.isRemoved) await new Promise(resolve => setTimeout(resolve, 50)); // some servers send neighbours before EnterWorld, a pawn needs its level from the start

        if (object.isRemoved) return;
        if (this.missingSector) object.resolveActor(null);
        else await spawn();
    }

    public spawnSimulatedPlayer(info: GamePackets.CharInfo_T): NetObject_T {
        const object = this.createObject(info.objectId, "player", info);
        this.appearances.set(info.objectId, info);
        void this.spawnPlayer(object, info);
        return object;
    }

    protected async spawnPlayer(object: NetObject_T, info: GamePackets.CreatureInfo_T & GamePackets.Appearance_T) {
        const render = this.network.getParent().getComponent("render");
        const actor = new BaseActor(render);

        actor.name = info.name;
        actor.position.copy(object.position);

        try {
            let appearance: GamePackets.Appearance_T = info;

            do {
                object.appearanceKey = this.getAppearanceKey(appearance);
                await this.loadAppearance(appearance, actor);
                appearance = this.appearances.get(object.objectId);
            } while (!object.isRemoved && this.getAppearanceKey(appearance) !== object.appearanceKey);
        } catch (e) {
            actor.release();
            object.resolveActor(null);
            console.error(`[network] player '${info.name}' failed to load:`, e);
            return;
        }

        if (object.isRemoved) {
            actor.release();
            return;
        }

        render.addPawn(actor);
        this.attachActor(object, actor);
        const ride = this.network.movement.mounts.get(object.objectId);

        if (ride) await this.network.movement.enterRide(ride);
    }

    public onNpcInfo(packet: PacketReader) {
        const info = GamePackets.readNpcInfo(packet);

        info.abnormalState = packet.d(); // NpcInfo 0x6f66ca: PetInfo's shared prefix stops before this field.
        const clanId = packet.d(), clanCrestId = packet.d(), allyId = packet.d(), allyCrestId = packet.d();
        const environment = packet.c() << 24 >> 24, team = packet.c() << 24 >> 24;

        info.originalCollisionRadius = packet.f();
        info.originalCollisionHeight = packet.f();
        const enchantLevel = packet.d(); // NpcInfo writes the weapon level to APawn (C4 0x10426b88).
        if (info.rightHand && enchantLevel > 0) info.enchantLevel = enchantLevel;

        // Retained NPCs go straight from SetPawnResource to the exit (C4 0x10426bc1).
        const object = this.setNpc(info, "none", "template");

        this.network.combat.updateTeam(object, team);

        object.environment = environment;
        if (object.actor) object.actor.setUnrealScriptProperty("Environment", environment);

        // NpcInfo applies the owning clan to both new and retained NPCs (C4 0x104268b1).
        object.clanId = clanId;
        object.clanCrestId = clanCrestId;
        object.allyId = allyId;
        object.allyCrestId = allyCrestId;
        if (clanId > 0) this.network.community.updatePledgeInfo(clanId, clanCrestId, allyId, allyCrestId, 0);
    }

    public onServerObjectInfo(packet: PacketReader) {
        const info = GamePackets.readServerObjectInfo(packet);
        const existing = this.objects.get(info.objectId);

        if (existing) keepNpcEquipment(info, existing.speeds as GamePackets.NpcInfo_T);

        const object = this.setNpc(info, "all", "none");

        object.curHp = info.curHp;
        object.maxHp = info.maxHp;
        // ServerObjectInfo 0x6ee613..0x6ee676 only notifies an existing pawn.
        if (object.actor && info.objectType === 3 && info.state >= 0 && info.state < arrGameActions.length) {
            object.actor.getComponent<ScriptComponent>("script").call("L2GameActionNotify", [arrGameActions[info.state]]);
            this.network.combat.setIdleAnimation(object);
        }
        if (object.objectId === this.network.getTargetId()) this.network.combat.updateTarget();
    }

    public onPetInfo(packet: PacketReader) {
        const info = GamePackets.readPetInfo(packet);

        if (info.objectId === this.deletedPetId) return;

        Object.assign(this.petInfo, info, { name: info.name || this.network.ui.getStrings().npcNames[info.npcId] });
        this.network.ui.setPetRenameAvailable(info.name.length === 0);
        this.network.ui.setPetInfo(this.petInfo);
        this.updateMountable();
        const existing = this.objects.get(info.objectId);
        if (existing) {
            keepNpcEquipment(info, existing.speeds as GamePackets.NpcInfo_T); // PetInfo 0x1042dbdd writes the item ids, no User::SetPawnResource
            existing.environment = info.environment;
            if (existing.actor) existing.actor.setUnrealScriptProperty("Environment", info.environment);
        }
        const object = this.setNpc(info, "pose", "none");
        this.network.combat.updateTeam(object, info.team);

        object.curHp = info.curHp;
        object.maxHp = info.maxHp;
        object.curMp = info.curMp;
        object.maxMp = info.maxMp;
        if (object.objectId === this.network.getTargetId()) this.network.combat.updateTarget();
        if (info.spawnType === 0 || info.spawnType === 2) this.network.ui.showPetStatus(info.statusType);
    }

    public updateMountable() { this.network.ui.setMountable(this.network.movement.isMounted || this.petInfo.objectId >= 0 && this.petInfo.isMountable); }

    public onPetStatusShow(packet: PacketReader) {
        const summonType = packet.d() as GamePackets.PetStatusType_T;

        if (summonType < 0 || packet.getRemaining()) throw new Error("Invalid PetStatusShow payload.");
        this.petStatusType = summonType;
        this.network.ui.setPetInfo(this.petInfo);
        this.network.ui.showPet(summonType);
    }

    public onPetDelete(packet: PacketReader) { // Engine 0x103fefd0.
        const statusType = packet.d() as GamePackets.PetStatusType_T, objectId = packet.d();

        this.clearPetStatus(statusType);
        this.removeObject(objectId);
        this.deletedPetId = objectId;
    }

    protected clearPetStatus(statusType: GamePackets.PetStatusType_T) {
        this.network.ui.hidePet();
        Object.assign(this.petInfo, { statusType, objectId: -1, x: 0, y: 0, z: 0 });
        this.updateMountable();
    }

    public onSetSummonRemainTime(packet: PacketReader) {
        const maxTime = packet.d(), remainingTime = packet.d();

        if (packet.getRemaining()) throw new Error("Invalid SetSummonRemainTime payload.");

        this.petRemainTime = { maxTime, remainingTime };
        this.network.ui.setSummonRemainTime(maxTime, remainingTime);
    }

    public onPetStatusUpdate(packet: PacketReader) {
        const statusType = packet.d() as GamePackets.PetStatusType_T, objectId = packet.d(), x = packet.d(), y = packet.d(), z = packet.d();

        packet.S();

        const curFood = packet.d(), maxFood = packet.d();
        const curHp = packet.d(), maxHp = packet.d(), curMp = packet.d(), maxMp = packet.d();
        const level = packet.d(), exp = packet.d(), minExp = packet.d(), nextExp = packet.d();

        Object.assign(this.petInfo, { statusType, objectId, x, y, z, curFood, maxFood, curHp, maxHp, curMp, maxMp, level, exp, minExp, nextExp }); // Engine 0x103fecfb..0x103feda6.
        this.network.ui.setPetInfo(this.petInfo);

        const object = this.objects.get(objectId);

        if (!object) return;

        object.curHp = curHp;
        object.maxHp = maxHp;
        object.curMp = curMp;
        object.maxMp = maxMp;
        if (objectId === this.network.getTargetId()) this.network.combat.updateTarget();
    }

    public setNpc(info: GamePackets.NpcInfo_T, update: "all" | "pose" | "none" = "all", resourceMode: NpcResourceMode_T = "equipment") {
        const object = this.objects.get(info.objectId);

        if (object) {
            const wasDead = object.isDead;
            const changesTemplate = object.npcId !== info.npcId;
            const changesPendingTemplate = !object.actor && changesTemplate;
            const changesEquipment = !isSameNpcEquipment(object.speeds as GamePackets.NpcInfo_T, info);
            const pendingResource = resourceMode === "template" ? this.pendingNpcResources.get(object) : null;
            object.npcId = info.npcId;
            if (resourceMode !== "none" && this.pendingNpcSpawns.has(object)) this.pendingNpcSpawns.set(object, info);
            if (update === "all") this.network.movement.adjustPawnLocation(object, info);
            if (info.name || changesPendingTemplate) object.name = info.name;
            object.title = info.title || this.network.ui.getStrings().npcTitles[info.npcId] || "";
            const titleColor = this.network.ui.getStrings().npcTitleColors[info.npcId];
            if (!info.name && titleColor !== undefined) object.titleColor = titleColor;
            else if (changesPendingTemplate) object.titleColor = 0;
            if (update !== "none") {
                object.heading = info.heading;
                object.pendingRotation = null;
                object.isRunning = info.isRunning;
                object.isInCombat = info.isInCombat;
                object.isDead = info.isAlikeDead;
            }
            object.isSummon = info.isSummon;
            object.isAttackable = info.isAttackable;
            if (object.actor && resourceMode === "template" && ((pendingResource?.npcId ?? object.actor.getUnrealScriptProperty("NpcClassID")) !== info.npcId || pendingResource && !isSameNpcEquipment(pendingResource, info)))
                void this.loadNpcResource(object, info);
            else if (object.actor && resourceMode !== "none" && !pendingResource && changesEquipment) void this.loadNpcEquipment(object, info);
            object.speeds = info;
            this.network.combat.updateAbnormalState(object, info.abnormalState);

            if (object.isDead) {
                object.destination = null;
                object.pendingFly = null;
                object.pendingVehicleMove = null;
                object.pendingAttack = null;
                object.pendingTransientSkills.length = 0;
                this.network.combat.stopSkill(object.objectId);
            }

            if (object.actor) {
                this.network.community.applySpeeds(object.actor, info, object.isRunning);
                if (update !== "none") object.actor.setRotationYaw(info.heading);
                if (object.isDead) {
                    if (!wasDead) object.actor.playDeathAnimation(() => { });
                } else {
                    this.network.combat.setIdleAnimation(object);
                    if (wasDead) object.actor.revive();
                }
            }
            if (object.objectId === this.network.getTargetId()) this.network.combat.updateTarget();

            return object;
        }

        const created = this.createObject(info.objectId, "npc", info);

        created.title = info.title || this.network.ui.getStrings().npcTitles[info.npcId] || "";
        if (!info.name) created.titleColor = this.network.ui.getStrings().npcTitleColors[info.npcId] || 0;
        created.isSummon = info.isSummon;
        created.isAttackable = info.isAttackable;

        if (!this.missingSector) this.pendingNpcSpawns.set(created, info);
        void this.spawnInWorld(created, () => this.spawnNpc(created));

        return created;
    }

    protected withFallbackCollision<T extends GamePackets.Speeds_T>(info: T, actor: BaseActor) {
        return { ...info, hasFallbackCollision: true, collisionRadius: actor.getCollisionRadius(), collisionHeight: actor.getCollisionHeight() };
    }

    protected async spawnNpc(object: NetObject_T) {
        const render = this.network.getParent().getComponent("render");
        const getPendingInfo = () => this.pendingNpcSpawns.get(object);
        let info = getPendingInfo();
        let actor: BaseActor;
        let npc: INpcDefinition;

        while (this.npcSpawnCount >= NPC_SPAWN_CONCURRENCY) await new Promise<void>(resolve => this.npcSpawnWaiters.push(resolve));
        if (object.isRemoved) {
            this.pendingNpcSpawns.delete(object);
            this.npcSpawnWaiters.shift()?.();
            return;
        }
        this.npcSpawnCount++;

        try {
            while (!object.isRemoved) {
                const pending = getPendingInfo();
                if (pending.npcId !== info.npcId) info = pending;
                const npcId = info.npcId;

                try {
                    npc = await this.network.getParent().getComponent("asset").resolveNpc(npcId);
                    if (object.isRemoved || getPendingInfo().npcId !== npcId) continue;

                    actor = await render.spawnNpc(
                        npcId,
                        object.position.clone(),
                        getNpcEquipment(info),
                        false,
                        false,
                        [info.collisionRadius, info.collisionHeight],
                        false
                    );
                } catch (e) {
                    if (object.isRemoved || getPendingInfo().npcId !== npcId) continue;

                    object.resolveActor(null);
                    debugger;
                    throw new Error(`[network] npc ${npcId} (object ${object.objectId}) failed to spawn: ${(e as Error).message}`);
                }

                if (!object.isRemoved && getPendingInfo().npcId === npcId) break;

                render.removePawn(actor);
                actor = null;
            }
        } finally {
            this.npcSpawnCount--;
            this.npcSpawnWaiters.shift()?.();
            if (!actor) this.pendingNpcSpawns.delete(object);
        }

        if (!actor) return;

        // OnNpcInfo gives a missing class its own bounds after the packet size (C4 0x10474019).
        if (npc.isMissingClass) object.speeds = this.withFallbackCollision(object.speeds, actor);
        const speeds = object.speeds, pending = getPendingInfo();
        this.pendingNpcSpawns.delete(object);

        if (speeds.runSpd <= 0) {
            const groundSpeed = Number(actor.getUnrealScriptProperty("GroundSpeed"));
            const walkingPct = Number(actor.getUnrealScriptProperty("WalkingPct"));
            const waterSpeed = Number(actor.getUnrealScriptProperty("WaterSpeed"));
            const runSpeed = groundSpeed > 0 ? groundSpeed : 1;
            const walkPct = walkingPct > 0 ? walkingPct : 0.5;

            speeds.runSpd = runSpeed;
            speeds.walkSpd = runSpeed * walkPct;
            speeds.swimRunSpd = waterSpeed > 0 ? waterSpeed : runSpeed;
            speeds.swimWalkSpd = speeds.swimRunSpd * walkPct;
        }

        if (!object.name) object.name = actor.name;

        this.setQuestMark(object, npc);
        this.network.movement.advancePendingMovement(object);
        this.attachActor(object, actor, this.findNpcSpawnLocation(object, actor, object.environment ?? (info as GamePackets.PetInfo_T).environment));
        if (info.spawnType === 2 && npc.enterEvent) actor.spawnEnterEvent(npc.enterEvent);
        render.player.ignoreOverlappingActors([actor]);
        if (!isSameNpcEquipment(pending, info)) void this.loadNpcEquipment(object, pending);
    }

    protected async loadNpcEquipment(object: NetObject_T, info: GamePackets.NpcInfo_T) { // NpcInfo 0x1042699b..0x10426bbc: item ids, then User::SetPawnResource
        const actor = object.actor;

        await this.network.getParent().getComponent("asset").loadNpcEquipment(this.network.getParent().getComponent("render"), actor, getNpcEquipment(info));
        if (object.actor === actor && !actor.isPendingKill()) this.network.combat.setIdleAnimation(object);
    }

    protected async loadNpcResource(object: NetObject_T, info: GamePackets.NpcInfo_T) {
        const actor = object.actor, game = this.network.getParent();
        const isCurrent = () => !object.isRemoved && this.objects.get(object.objectId) === object && object.actor === actor && this.pendingNpcResources.get(object) === info;

        this.pendingNpcResources.set(object, info);
        try {
            const npc = await game.getComponent("asset").loadNpcResource(game.getComponent("render"), actor, info.npcId, getNpcEquipment(info), isCurrent);

            if (!npc || !isCurrent()) return;

            const current = object.speeds as GamePackets.NpcInfo_T;

            if (object.npcId === info.npcId && !current.name) {
                object.name = npc.name;
                object.titleColor = this.network.ui.getStrings().npcTitleColors[npc.id] || 0;
            }
            this.setQuestMark(object, npc);
            this.network.community.applySpeeds(actor, current, object.isRunning);
            this.network.combat.setIdleAnimation(object);
            if (object.objectId === this.network.getTargetId()) this.network.combat.updateTarget();
        } finally {
            if (this.pendingNpcResources.get(object) === info) this.pendingNpcResources.delete(object);
        }
    }

    protected setQuestMark(object: NetObject_T, npc: INpcDefinition) {
        const questMark = npc.questMark, user = this.userInfo;

        object.questMarkType = questMark && user && user.level >= questMark.minLevel && user.level <= questMark.maxLevel && (!questMark.classIds.length || questMark.classIds.includes(user.classId)) ? 1 : -1;
    }

    protected findNpcSpawnLocation(object: NetObject_T, actor: BaseActor, environment: number = object.environment): Vector3 {
        if (environment === 1) return tmpNpcSpawnPosition.copy(object.position).setZ(object.position.z - actor.getCollisionHeight()); // OnNpcInfo 0x7498ae spawns at the packet position

        const render = this.network.getParent().getComponent("render");

        if (!render.isSectorCollisionReady(object.position) || object.pendingFly || this.network.movement.getVehicleIdOf(object.objectId)) return null;

        const height = actor.getCollisionHeight(), query = tmpNpcSpawnQuery;
        query.sourceActor = actor;
        query.extent.set(actor.getCollisionRadius(), actor.getCollisionRadius(), height);

        // UGameEngine::OnNpcInfo 0x10479461..0x104798ae places the pawn before SpawnEnterEvent.
        for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 30; i++) {
            query.location.copy(object.position);
            query.location.z += height + 20 + (pass ? i * 30 : 0);
            query.delta.set(0, 0, object.position.z - 10 - i * 30 - query.location.z);

            const hit = render.getPhysicsManager().singleLineCheck(query);

            if (!hit || hit.time === 0 || hit.location.z === 0) continue;

            tmpNpcSpawnPosition.copy(hit.location);
            tmpNpcSpawnPosition.z -= height;
            const distance = hit.time * 12;
            if (distance < 1.9) tmpNpcSpawnPosition.z += (2.4 + 1.9) * 0.5 - distance;
            return tmpNpcSpawnPosition;
        }
        return null;
    }

    protected updateHero(object: NetObject_T, isHero: boolean = object.isHero): void {
        object.isHero = isHero;
        const actor = this.network.movement.riders.get(object.objectId) || object.actor;

        if (!actor) return;
        const component = actor.findComponent<PawnHeroComponent>("pawnHero");

        if (isHero) {
            if (!component) actor.addComponent(new PawnHeroComponent(this.network.getParent().getComponent("render")));
        } else if (component) actor.removeComponent(component);
    }

    protected attachActor(object: NetObject_T, actor: BaseActor, position: Vector3 = null) {
        if (!position) this.network.movement.advancePendingMovement(object);
        object.actor = actor;

        actor.setUnrealScriptProperty("CreatureID", object.objectId);
        actor.setUnrealScriptProperty("bNpc", object.kind === "npc");
        if (object.environment !== null) actor.setUnrealScriptProperty("Environment", object.environment);
        if (!(object.speeds as GamePackets.CharInfo_T).mountType) this.network.community.applySpeeds(actor, object.speeds, object.isRunning);
        this.network.combat.setIdleAnimation(object);
        if (object.waitType === GamePackets.WaitType_T.WT_SITTING) actor.playMovementAnimation("idle");
        actor.setRotationYaw(object.heading);

        actor.teleportTo(object.pendingFly ? object.pendingFly.origin : position || object.position, !position);
        actor.beginPlay();
        const vehicle = this.network.movement.vehicles.get(this.network.movement.getVehicleIdOf(object.objectId));

        if (vehicle) {
            actor.setUnrealScriptProperty("bGetOnVehicle", true);
            this.network.movement.placeVehicleRider(vehicle, object.objectId);
        }
        this.network.combat.updateCubics(object);
        this.network.combat.updateAbnormalState(object);
        this.network.combat.updateAppendixState(object);
        this.updateHero(object);
        if (object.pendingVehicleMove) {
            const move = object.pendingVehicleMove;
            this.network.movement.moveInVehicle(object, move.vehicleId, move.position);
        } else if (object.pendingFly) {
            if (object.kind === "user") actor.flyTo(object.pendingFly.destination);
            else actor.addFlyTo(object.pendingFly.origin, object.pendingFly.destination);
            object.pendingFly = null;
        } else if (object.destination) actor.goTo(object.destination);
        if (object.pendingRotation) {
            actor.startRotating(object.pendingRotation.direction, object.pendingRotation.speed);
            object.pendingRotation = null;
        }
        if (object.isDead) actor.playDeathAnimation(() => { });
        if (object.objectId === this.network.getTargetId()) this.network.combat.updateTarget();
        object.resolveActor(actor);
        this.network.combat.flushPendingAttacks();
        this.network.combat.flushPendingSkills();
        this.network.combat.flushSkillTargets(object.objectId);
        this.network.combat.startFishing(object);
    }

    public async onDice(info: GamePackets.Dice_T): Promise<void> {
        if (this.missingSector) return;

        const render = this.network.getParent().getComponent("render"), asset = this.network.getParent().getComponent("asset");
        const generation = this.teleportGeneration, owner = this.objects.get(info.objectId);
        const origin = owner && owner.actor ? owner.actor.getWorldPosition(new Vector3()) : null;

        if (origin) origin.z += owner.actor.getCollisionHeight();
        const library = await asset.loadItem(info.itemId);

        if (!this.inWorld || generation !== this.teleportGeneration) return;
        const dice = new L2Dice(render, info.itemId, info.number, origin);

        setVector(dice.position, info);
        dice.setMeshes(library);
        render.addPickup(dice);
    }

    public async onSpawnItem(packet: PacketReader, dropped: boolean) {
        if (this.missingSector) return;

        const ownerId = dropped ? packet.d() : 0;

        const objectId = packet.d(), itemId = packet.d();
        const position = setVector(new Vector3(), this.network.movement.readLocation(packet));
        const stackable = packet.d() !== 0, count = packet.d(), heading = packet.d();

        this.removeObject(objectId);
        if (!(itemId in this.network.ui.getStrings().itemIcons)) return;

        const render = this.network.getParent().getComponent("render");
        const asset = this.network.getParent().getComponent("asset");
        const owner = this.objects.get(ownerId);
        const origin = owner && owner.actor ? owner.actor.getWorldPosition(new Vector3()) : null;
        const pickup = new GroundPickup(render, objectId, itemId, count, stackable, dropped, origin);

        pickup.position.copy(position);
        pickup.quaternion.fromArray(getRotatorQuaternionElements(0, heading, 0));
        this.pickups.set(objectId, pickup);

        const library = await asset.loadItem(itemId);

        if (this.pickups.get(objectId) !== pickup) return;

        if (!library.pickup.items.length) {
            this.pickups.delete(objectId);
            return;
        }

        const sound = library.pickup.dropSound, animation = library.pickup.dropAnimType;
        const [dropSound, throwSound] = dropped ? await Promise.all([
            sound && sound.toLowerCase() !== "none" ? asset.loadSound(sound, false) : null, // OnDropItem C4 0x1047dc91: itemequip_etc_swordbody is in no package, the item still lies there
            animation >= 1 && animation <= 3 ? asset.loadSound("ItemSound.Item_throw") : null
        ]) : [null, null];

        if (this.pickups.get(objectId) !== pickup) return;

        pickup.setMeshes(library);
        pickup.setDropSounds(dropSound, throwSound);
        render.addPickup(pickup);
    }

    public onGetItem(packet: PacketReader) {
        const object = this.objects.get(packet.d());
        const objectId = packet.d();
        const position = this.network.movement.readLocation(packet);
        const pickup = this.pickups.get(objectId);

        if (object) {
            object.destination = null;
            object.pendingFly = null;
            object.pendingVehicleMove = null;
            setVector(object.position, position);
        }

        if (object && object.actor) {
            const actor = object.actor;

            this.network.movement.stopActor(actor);
            this.network.movement.adjustPawnLocation(object, position);

            if (pickup) actor.setRotationYaw(Math.atan2(pickup.position.y - actor.position.y, pickup.position.x - actor.position.x) * 32768 / Math.PI);

            const animation = (actor.getUnrealScriptProperty("PicItemAnimName") as string[])[actor.getUnrealScriptProperty("CurWeaponType") as number];

            if (animation.toLowerCase() !== "none") actor.playAnimation(animation, 0.1, actor.getUnrealScriptProperty("NonAttackSpeedRate") as number, false, true); // OnGetItem 0x7455a9..0x7455f3.
            this.network.macroExecutor.notifyCommand([CommandType_T.pickup], 1);
        }

        this.removeObject(objectId);
    }

    public onDeleteObject(packet: PacketReader) { // OnDeleteUser 0x1047f4a0, a dead NPC rises unless the second field is set.
        const objectId = packet.d(), isDisappearing = packet.getRemaining() >= 4 && packet.d() !== 0, object = this.objects.get(objectId);
        const actor = object && object.kind === "npc" && object.isDead ? object.actor : null;

        this.removeObject(objectId, true);
        if (!isDisappearing && this.disappearNpcActions.has(actor)) this.risingNpcs.add(actor);
    }

    public removeObject(objectId: number, disappear = false) {
        const wasTarget = objectId === this.network.getTargetId();

        if (objectId === this.deletedPetId) this.deletedPetId = 0;
        this.network.monRace.removeRacer(objectId);

        if (this.petInfo.objectId === objectId) {
            Object.assign(this.petInfo, { objectId: -1, x: 0, y: 0, z: 0 });
            this.updateMountable();
        }

        for (const object of this.objects.values()) {
            if (object.selectedId === objectId) object.selectedId = 0;
            if (object.pendingAttack?.hits.some(hit => hit.targetObjectId === objectId)) object.pendingAttack = null;
            if (object.pendingSkill?.targetObjectId === objectId) object.pendingSkill = null;
            if (object.pendingSkill) object.pendingSkill.associatedObjectIds = object.pendingSkill.associatedObjectIds.filter(id => id !== objectId);
            for (let i = object.pendingTransientSkills.length - 1; i >= 0; i--) {
                const pending = object.pendingTransientSkills[i];

                if (pending.targetObjectId === objectId) object.pendingTransientSkills.splice(i, 1);
                else pending.associatedObjectIds = pending.associatedObjectIds.filter(id => id !== objectId);
            }
            if (object.skill) object.skill.associatedObjectIds = object.skill.associatedObjectIds.filter(id => id !== objectId);
        }

        if (wasTarget) this.network.combat.updateTarget();

        this.network.movement.leaveDestroyedVehicle(objectId);
        this.network.movement.removeVehicle(objectId);
        this.clearDoor(objectId);
        for (const [realId, id] of this.staticObjects) if (id === objectId) this.staticObjects.delete(realId);
        for (const vehicle of this.network.movement.vehicles.values()) vehicle.riders.delete(objectId);
        this.network.movement.endRide(objectId);
        this.network.movement.mounts.delete(objectId);
        this.network.items.privateStoreSellMsgs.delete(objectId);
        this.network.items.privateStoreBuyMsgs.delete(objectId);

        const pickup = this.pickups.get(objectId);

        if (pickup) {
            this.pickups.delete(objectId);
            this.network.getParent().getComponent("render").removePickup(pickup);
        }

        const object = this.objects.get(objectId);

        if (!object || object.kind === "user") return;

        object.isRemoved = true;
        object.resolveActor(null);
        this.objects.delete(objectId);
        this.appearances.delete(objectId);

        if (object.actor) {
            if (disappear) {
                object.actor.getComponent<PawnRenderableComponent>("pawnRenderable").setActorViewType(EActorViewType_T.EAVT_Deleting);
                this.disappearNpcActions.set(object.actor, 0);
            } else this.network.getParent().getComponent("render").removePawn(object.actor);
        }
    }

    public updateDisappearNpcActions(deltaTime: number): void {
        const render = this.network.getParent().getComponent("render");

        if (this.arrDetachedPawns.length > 0) render.releasePawn(this.arrDetachedPawns.pop()); // a group that left together expires on one tick, freeing meshes costs half a millisecond per pawn
        if (!this.disappearNpcActions.size) return;

        const level = render.getLevel();
        const dilation = level ? level.levelInfoActor.getUnrealScriptProperty("TimeDilation") as number : 1;
        const delta = Math.fround(Math.max(MIN_ACTOR_DELTA, Math.min(MAX_ACTOR_DELTA, Math.fround(Math.fround(deltaTime / 1000) * dilation))));

        // DisappearNpcAction::Tick 0x10499f90..0x1049a08d.
        for (const [actor, previous] of this.disappearNpcActions) {
            const elapsed = Math.fround(previous + delta);

            if (elapsed > 2) {
                this.disappearNpcActions.delete(actor);
                this.risingNpcs.delete(actor);
                if (render.detachPawn(actor)) this.arrDetachedPawns.push(actor);
            } else {
                this.disappearNpcActions.set(actor, elapsed);
                if (this.risingNpcs.has(actor)) actor.position.z += (60 - elapsed * 10) / (elapsed * 20) * delta; // DeleteNpcAction::Tick 0x10499db0
                actor.getComponent<PawnRenderableComponent>("pawnRenderable").setAlphaTexModifier(Math.trunc(Math.max(0, Math.min(255, 255 - elapsed * 127.5))));
            }
        }
    }

    public clearDisappearNpcActions(): void {
        const render = this.network.getParent().getComponent("render");

        for (const actor of this.disappearNpcActions.keys()) render.removePawn(actor);
        this.disappearNpcActions.clear();
        this.risingNpcs.clear();
        for (const actor of this.arrDetachedPawns) render.releasePawn(actor);
        this.arrDetachedPawns.length = 0;
    }

    public withActor(objectId: number, callback: (actor: BaseActor, object: NetObject_T) => void) {
        const object = this.objects.get(objectId);

        if (object && object.actor) callback(object.actor, object);
    }

    public clearKnownObjects() {
        this.network.pawnSimulation.clear();
        this.clearDisappearNpcActions();
        for (const objectId of this.objects.keys()) if (objectId !== this.userId) this.removeObject(objectId);
        for (const objectId of this.pickups.keys()) this.removeObject(objectId);
        this.network.getParent().getComponent("render").clearDice();

        for (const objectId of this.network.movement.vehicles.keys()) this.network.movement.removeVehicle(objectId);
    }

    public getUserId() { return this.userId; }

    public getActor(objectId: number) {
        const object = this.objects.get(objectId);
        return object && !object.isRemoved ? object.actor : null;
    }

    public getDice() { return this.dice; }

    public getNameplates(): Nameplate_T[] {
        const player = this.network.getParent().getComponent("render").player;
        const mouseTarget = this.network.getParent().getComponent("input").getMouseTarget();
        const plates: Nameplate_T[] = [];
        const now = this.network.getParent().getCurrentTime();
        const display = this.network.getParent().getComponent("asset").userConfig.characterDisplay;
        const clanId = this.objects.get(this.userId)?.clanId || 0;

        for (const object of this.objects.values()) {
            const actor = object.actor;

            if (!actor || !actor.parent || !object.name) continue;

            let parent = actor;

            while (parent && parent.visible) parent = parent.parent as BaseActor;
            if (parent) continue;

            const isTarget = object.objectId === this.network.getTargetId(), isMouseTarget = actor === mouseTarget;
            const distance = Math.trunc(actor.position.distanceTo(player.position));

            if (!isTarget && !isMouseTarget && (!display.name || distance >= display.dist)) continue; // FDynamicActor::Render branch C

            const storeMessages = object.privateStoreType === GamePackets.PrivateStoreType_T.STORE_PRIVATE_BUY ?
                this.network.items.privateStoreBuyMsgs :
                object.privateStoreType === GamePackets.PrivateStoreType_T.STORE_PRIVATE_MANUFACTURE ? this.network.items.recipeShopMessages : this.network.items.privateStoreSellMsgs;

            plates.push({
                actor,
                name: object.name,
                title: object.title,
                isNpc: object.kind === "npc",
                questMarkType: object.questMarkType,
                isSummon: object.isSummon,
                isAttackable: object.isAttackable,
                isSelf: object.objectId === this.userId,
                isPartyMember: this.network.community.partyMembers.has(object.objectId),
                isPledgeMember: clanId !== 0 && object.clanId === clanId,
                isDead: object.isDead || object.waitType === GamePackets.WaitType_T.WT_START_FAKEDEATH,
                isSitting: object.waitType === GamePackets.WaitType_T.WT_SITTING,
                isChairSitting: object.waitType === GamePackets.WaitType_T.WT_SITTING && object.chairStaticObjectId > 0,
                abnormalState: object.abnormalState,
                karma: object.karma,
                pvpFlag: object.pvpFlag,
                relation: object.relation,
                recommendations: object.recommendations,
                nameColor: object.nameColor,
                titleColor: object.titleColor,
                isLookingForParty: object.isLookingForParty,
                clanCrestId: object.clanCrestId,
                allyCrestId: object.allyCrestId,
                isTarget,
                isMouseTarget,
                isChatRange: distance <= display.dist,
                privateStoreType: object.privateStoreType,
                matchedStoreType: object.matchedStoreType,
                storeMessage: storeMessages.get(object.objectId) || "",
                chatMessage: now - object.chatTime < CHAT_BALLOON_TIME ? object.chatMessage : null
            });
        }

        return this.network.eventMatch.getState().observing ? this.hideMatchNames(plates) : plates;
    }

    protected hideMatchNames(plates: Nameplate_T[]): Nameplate_T[] { // UCanvas::DrawTargetName 0x1051dd51
        const ids = new Map(this.network.eventMatch.getState().teams.flat().map(player => [this.objects.get(player.objectId)?.actor, player.objectId]));

        return plates.map(plate => ids.has(plate.actor) && this.network.ui.isMatchNameHidden(ids.get(plate.actor)) ? { ...plate, isNpc: true, isAttackable: false, name: "", title: "", relation: GamePackets.UserRelation_T.None, clanCrestId: 0, allyCrestId: 0, isTarget: false, isMouseTarget: false } : plate);
    }
}

function getNpcEquipment(info: GamePackets.NpcInfo_T): INpcEquipment | null {
    return info.rightHand || info.leftHand || info.chest ? { rightHand: info.rightHand, leftHand: info.leftHand, chest: info.chest, enchantLevel: info.enchantLevel, attackRange: NETWORK_BOW_RANGE } : null;
}

function keepNpcEquipment(info: GamePackets.NpcInfo_T, previous: GamePackets.NpcInfo_T): void {
    info.rightHand = previous.rightHand;
    info.leftHand = previous.leftHand;
    info.chest = previous.chest;
    info.enchantLevel = previous.enchantLevel;
}

function isSameNpcEquipment(a: GamePackets.NpcInfo_T, b: GamePackets.NpcInfo_T): boolean { return a.rightHand === b.rightHand && a.leftHand === b.leftHand && a.chest === b.chest && a.enchantLevel === b.enchantLevel; }

export default NetworkActors;
