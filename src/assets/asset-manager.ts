import DecodeLibrary, { mergeLibraryScripts } from "@l2js/engine/decode-library";
import loginServer from "../network/login-server";
import { setLoadingProgress, loadingTexts } from "../loading-progress";
import { printLoadingProfile } from "../loading-profile";
import decodeCursors from "./decoders/cursor-decoder";
import fetchAssetHandle from "./unreal/asset-handle";
import RenderManager from "../rendering/render-manager";
import BaseActor from "@chronicle/base-actor";
import Actor from "../objects/actor";
import type LitSkinnedMesh from "../objects/lit-skinned-mesh";
import type { WarriorAnimations_T, LocalizationProperty_T, UserConfig_T, LoadSettings_T } from "@l2js/engine/contracts/config";
import { PawnMeshType_T, WeaponType, type NpcSkillAttack_T, type ICharacterGroup, type ICharacterArmorSelection, type INpcDefinition, type ICharacterEquipment, type INpcEquipment } from "@l2js/engine/contracts/pawn";
import type { IScriptFieldDecodeInfo, ScriptPropertyValue_T } from "@l2js/engine/contracts/script";
import type { ITextureDecodeInfo } from "@l2js/engine/contracts/texture";
import { PropertyFlags_T } from "@l2js/core";

const DEFAULT_CHAR_INDEX = 1;
import { WebGLCapabilities } from "three/src/renderers/webgl/WebGLCapabilities";
import { createSectorStaticMeshDecodeJob, decodeAnimations, decodeObject3D, decodePackage, decodeSectorCoreSteps, decodeSpawnableStaticMesh, fetchGeometry, stepSectorStaticMeshDecodeJob } from "./decoders/object3d-decoder";
import decodeEnv from "./decoders/env-decoder";
import DecodeWorkerClient from "./decode-worker/decode-worker-client";
import type { ClientConfig_T, GameStrings_T, IntrinsicAlpha_T, MatineeScene_T, PlayerSkillInfo_T, UITexture_T } from "@chronicle/assets/decode-worker/decode-protocol";
import { hasCachedLibrary } from "./decode-worker/decode-cache";
import { refreshSoundBlobUris, revokeSoundUri } from "./sound-uris";
import { AnimationClip, BufferAttribute, MathUtils, type BufferGeometry, Matrix4, Vector3 } from "three";
import type { SectorObject } from "../objects/zone-object";
import UnScriptVM, { getProperty, type ScriptHost_T } from "../ue-script/vm";
import ConfigCache from "../ue-script/config-cache";
import { getAssetSourceId, type AssetList_T } from "./asset-source";
import { allCharacterCreationRacesEnabled, characterCreationRaces } from "../build-settings";
import PlayerController from "@chronicle/objects/player-controller";
import { IEngineComponent } from "../game/components";
import type { GameManager } from "../game/game-manager"
import SoundComponent from "@chronicle/audio/components/sound-component";
import EffectsComponent from "../rendering/components/effects-component";
import AnimationComponent from "@chronicle/objects/components/animation-component";
import TransformComponent from "@chronicle/objects/components/transform-component";
import HairSimulationComponent from "../objects/components/hair-simulation-component";
import FaceRotationComponent from "@chronicle/objects/components/face-rotation-component";
import SkinNotifyComponent from "../objects/components/skin-notify-component";
import NpcLifecycleComponent from "@chronicle/objects/components/npc-lifecycle-component";
import { SHOT_ATTACK_EFFECT, MOVER_IMPACT_EFFECTS } from "@l2js/engine/skills/attack-impact-effects";
import { APPENDIX_EFFECTS } from "../objects/components/pawn-appendix-component";
import { CUBIC_EFFECTS } from "../objects/components/pawn-cubic-component";
import { ABNORMAL_EFFECTS } from "../objects/components/pawn-abnormal-component";
import PawnAttackComponent from "@chronicle/objects/components/pawn-attack-component";
import PawnEquipmentComponent from "@chronicle/objects/components/pawn-equipment-component";
import PawnRenderableComponent from "@chronicle/rendering/components/pawn-renderable-component";
import WaterHitEffectComponent from "@chronicle/physics/components/water-hit-effect-component";
import ActorMeshComponent from "../rendering/components/actor-mesh-component";
import { ScriptComponent } from "../game/script-component";
import type LocalSpaceSkeleton from "../objects/local-space-skeleton";

const characterMeshTypesByRace = [
    [PawnMeshType_T.MFighter, PawnMeshType_T.FFighter, PawnMeshType_T.MMagic, PawnMeshType_T.FMagic],
    [PawnMeshType_T.MElf, PawnMeshType_T.FElf],
    [PawnMeshType_T.MDarkElf, PawnMeshType_T.FDarkElf],
    [PawnMeshType_T.MOrc, PawnMeshType_T.FOrc, PawnMeshType_T.MShaman, PawnMeshType_T.FShaman],
    [PawnMeshType_T.MDwarf, PawnMeshType_T.FDwarf]
];

const startupCharacterNames = loginServer && !allCharacterCreationRacesEnabled ? characterCreationRaces.flatMap(race => characterMeshTypesByRace[race].map(type => PawnMeshType_T[type])) : null;

const tmpCameraPosition = new Vector3();
const tmpAttachMatrix = new Matrix4();
const tmpNpcFloorStart = new Vector3();
const npcFloorDirection = new Vector3(0, 0, -1);
const npcSpawnOffset = new Vector3(-600, -600, 0);

const FAILED_SECTOR_RETRY_MS = 30_000;
const RETIRED_SECTOR_DISPOSE_MS = 30_000;
const SECTOR_RETIRE_DELAY_MS = 1000; // prefetch reach follows frame time, uneven frames flicker the sector ahead
const SECTOR_WORLD_SIZE = 256 * 128;
const SECTOR_PREFETCH_LOOKAHEAD_MS = 1500;
const SECTOR_PREFETCH_MAX_DISTANCE = SECTOR_WORLD_SIZE;
const BIND_POSE_EPSILON = 1e-3;
const NPC_SPAWN_FLOOR_DISTANCE = 2000;
const LANDMARK_EFFECTS = ["LineageEffect.e_u093_a", "LineageEffect.e_u093_b"];
const UNDERWATER_EFFECTS = ["LineageEffect.e_u061_cam", "LineageEffect.e_u061_beam"] as const;
const SOCIAL_EFFECTS = ["LineageEffect.e_u004_a", "LineageEffect.e_u091_a"];
export const RACE_WINNER_EFFECT = "LineageEffect.s_u007_b";
const PAWN_EFFECTS = [...SOCIAL_EFFECTS, ...APPENDIX_EFFECTS, ...CUBIC_EFFECTS, ...ABNORMAL_EFFECTS, ...MOVER_IMPACT_EFFECTS, SHOT_ATTACK_EFFECT, RACE_WINNER_EFFECT];
const PLAYER_CONTROLLER_CLASS = "Engine.LineagePlayerController";

const tmpPrefetchPosition = new Vector3();
const tmpCameraMovement = new Vector3();

type PendingStaticMeshBuild_T = { sector: SectorObject, library: DecodeLibrary, steps: Generator<void, void> };
type BuildSteps_T = { steps: Generator<void, unknown>, resolve: (value: any) => void, reject: (error: unknown) => void };
export type { AssetList_T };

type StartupStage_T = "settings" | "character data" | "environment" | "music" | "player model" | "player scripts" | "effects" | "sky" | "game text";
type StartupProgress_T = { pending: Set<StartupStage_T>, completed: number };

function updateProgress(progress: StartupProgress_T): void {
    if (loginServer) setLoadingProgress(null, loadingTexts.gameDataParts(progress.completed, progress.completed + progress.pending.size, [...progress.pending]), true);
}

async function loadStartup<T>(progress: StartupProgress_T, stage: StartupStage_T, task: Promise<T>): Promise<T> {
    progress.pending.add(stage);
    const result = await task;

    progress.pending.delete(stage);
    progress.completed++;
    updateProgress(progress);
    return result;
}

function findScriptField(library: DecodeLibrary, classId: string, name: string): IScriptFieldDecodeInfo | null {
    const lowerName = name.toLowerCase();
    let cls = library.scriptClasses[classId];

    while (cls) {
        const field = cls.fields.find(field => field.name.toLowerCase() === lowerName);

        if (field) return field;
        cls = cls.superClassId ? library.scriptClasses[cls.superClassId] : null;
    }

    return null;
}

function findScriptDefault(library: DecodeLibrary, classId: string, name: string): ScriptPropertyValue_T {
    const lowerName = name.toLowerCase();
    let cls = library.scriptClasses[classId];

    while (cls) {
        const key = Object.keys(cls.defaults).find(key => key.toLowerCase() === lowerName);

        if (key) return cls.defaults[key];
        cls = cls.superClassId ? library.scriptClasses[cls.superClassId] : null;
    }

    throw new Error(`UnrealScript class '${classId}' has no default for '${name}'.`);
}

function parseLocalizedValue(field: IScriptFieldDecodeInfo, value: string): ScriptPropertyValue_T {
    switch (field.type.toLowerCase()) {
        case "name":
        case "str":
        case "string": return value.length >= 2 && value[0] === '"' && value[value.length - 1] === '"' ? value.slice(1, -1) : value;
        case "byte":
        case "int":
        case "float": {
            const number = Number(value);

            if (!Number.isFinite(number)) throw new Error(`Localized UnrealScript property '${field.id}' has invalid number '${value}'.`);

            return number;
        }
        case "bool":
            if (/^(true|1)$/i.test(value)) return true;
            if (/^(false|0)$/i.test(value)) return false;
            throw new Error(`Localized UnrealScript property '${field.id}' has invalid bool '${value}'.`);
        default: throw new Error(`Localized UnrealScript property '${field.id}' has unsupported type '${field.type}'.`);
    }
}

function applyScriptLocalization(library: DecodeLibrary, classId: string, properties: LocalizationProperty_T[]): Set<string> {
    const cls = library.scriptClasses[classId], names = new Set<string>();

    if (!cls) throw new Error(`UnrealScript class '${classId}' is not in '${library.name}'.`);

    cls.defaults = { ...cls.defaults };
    for (const property of properties) {
        const field = findScriptField(library, classId, property.name);

        // Core.dll LoadLocalized 0x10163cab / 0x1015c19d reads only declared CPF_Localized properties.
        if (!field || !(field.flags & PropertyFlags_T.CPF_Localized)) continue;

        if (property.index < 0) {
            names.add(field.name);
            cls.defaults[field.name] = parseLocalizedValue(field, property.value);
            continue;
        }

        const inherited = findScriptDefault(library, classId, field.name);

        if (!Array.isArray(inherited)) throw new Error(`Localized UnrealScript property '${field.id}' is not an array.`);
        if (property.index >= field.arrayDimensions) continue;

        const values = Array.isArray(cls.defaults[field.name]) ? (cls.defaults[field.name] as ScriptPropertyValue_T[]).slice() : inherited.slice();

        values[property.index] = parseLocalizedValue(field, property.value);
        cls.defaults[field.name] = values;
        names.add(field.name);
    }
    return names;
}

function setPawnComponents(renderManager: RenderManager, library: DecodeLibrary, actor: BaseActor): void {
    const sound = actor.findComponent<SoundComponent>("sound") || actor.addComponent(new SoundComponent(renderManager.audioManager));

    sound.setLibrary(library);
    const effects = actor.findComponent<EffectsComponent>("effects") || actor.addComponent(new EffectsComponent(renderManager));

    effects.setLibrary(library);
    if (!actor.findComponent("animation")) actor.addComponent(new AnimationComponent(renderManager));
    if (!actor.findComponent("hairSimulation")) actor.addComponent(new HairSimulationComponent(renderManager));
    if (!actor.findComponent("skinNotify")) actor.addComponent(new SkinNotifyComponent(renderManager));
    if (!actor.findComponent("transform")) actor.addComponent(new TransformComponent(renderManager));
    if (!actor.findComponent("faceRotation")) actor.addComponent(new FaceRotationComponent(renderManager));
    if (!actor.findComponent("npcLifecycle")) actor.addComponent(new NpcLifecycleComponent());
    if (!actor.findComponent("pawnRenderable")) actor.addComponent(new PawnRenderableComponent(renderManager));
    if (!actor.findComponent("waterHitEffect")) actor.addComponent(new WaterHitEffectComponent());
}

function mergePawnLibrary(target: DecodeLibrary, source: DecodeLibrary): void {
    mergeLibraryScripts(target, source);
    for (const key of ["geometries", "geometryInstances", "materials", "materialModifiers", "effectTemplates", "actorTemplates", "scriptMeshes", "scriptMaterials", "sounds"] as const)
        for (const [id, value] of Object.entries(source[key])) {
            if (id in target[key]) continue;

            (target[key] as any)[id] = value;
        }

    for (const [name, sound] of source.soundBlobCache) {
        if (!target.soundBlobCache.has(name)) target.soundBlobCache.set(name, sound);
        else revokeSoundUri(sound);
    }
}

type CachedLibrary_T = Promise<DecodeLibrary> | WeakRef<DecodeLibrary>;
type NpcResourceUpdate_T = { npc: INpcDefinition, isCurrent: () => boolean };

const arrNpcResourceAnimations = ["WaitAnimName", "AtkWaitAnimName", "WalkAnimName", "RunAnimName", "SwimAnimName", "SwimWaitAnimName", "DeathAnimName", "DeathWaitAnimName", "Atk01AnimName", "Atk02AnimName", "Atk03AnimName", "TurnAnimName"];

async function loadCachedLibrary(cache: Map<string, CachedLibrary_T>, key: string, decode: () => Promise<DecodeLibrary>): Promise<DecodeLibrary> {
    const cached = cache.get(key);
    const library = cached && "deref" in cached ? cached.deref() : null;

    if (library) return library;

    const request = cached && !("deref" in cached) ? cached : decode();

    cache.set(key, request);
    try {
        const library = await request;

        cache.set(key, new WeakRef(library));
        return library;
    } catch (error) {
        if (cache.get(key) === request) cache.delete(key);
        throw error;
    }
}

function copyPawnLibrary(source: DecodeLibrary): DecodeLibrary {
    const library = Object.assign(
        Object.create(Object.getPrototypeOf(source)),
        source,
        { sourceLibrary: source, npcSkillAttacks: source.npcSkillAttacks.map(skill => Object.assign({}, skill, { sounds: skill.sounds.slice() })), soundBlobCache: new Map() }
    );

    for (const key of ["geometries", "geometryInstances", "materials", "materialModifiers", "scriptClasses", "scriptFunctions", "scriptStates", "scriptObjects", "effectTemplates", "actorTemplates", "scriptMeshes", "scriptMaterials", "sounds"] as const)
        library[key] = Object.assign({}, source[key]);

    for (const [id, value] of Object.entries(source.materials)) {
        const material = Object.assign({}, value) as any;

        if (material.materialType === "sprite") material.sprites = material.sprites.map((texture: ITextureDecodeInfo) => Object.assign({}, texture));
        library.materials[id] = material;
    }

    for (const [name, sound] of source.soundBlobCache)
        library.soundBlobCache.set(name, { uri: null, data: sound.data, mimeType: sound.mimeType, assetName: sound.assetName });

    refreshSoundBlobUris(library);
    return library;
}

export class AssetManager implements IEngineComponent<GameManager> {
    protected isTicking: boolean = false;
    protected isStreaming: boolean = true;
    protected streamingGeneration = 0;
    protected loadSettings: LoadSettings_T;
    protected glCapabilities: WebGLCapabilities;
    protected hasS3TC: boolean;
    protected decodeWorker: DecodeWorkerClient = null;
    protected scriptConfig: ConfigCache = null;
    protected isWorkerReady = false;
    protected failedSectors = new Map<string, number>();
    protected retiredSectors = new Map<string, { sector: SectorObject, retiredAt: number }>();
    protected readonly arrRemovedSectors: SectorObject[] = [];
    protected inFlightSectors = new Map<string, number>();
    protected readonly requiredSectors = new Set<string>();
    protected readonly l2SeamlessMaps = new Set<string>();
    protected nextSectorRequest = 0;

    protected readonly pendingStaticMeshBuilds: PendingStaticMeshBuild_T[] = [];
    protected readonly levelSectors = new Set<string>();
    protected preferCompressedTextures = false;
    public userConfig: UserConfig_T = null;
    public playerController: PlayerController = null;
    public readonly hasSystemVoice: boolean = false;
    public readonly hasTutorialVoice: boolean = false;
    protected warriorAnimations: Record<string, WarriorAnimations_T> = null;
    protected charGroups: ICharacterGroup[] = [];
    protected characterPrecache: Promise<void> = null;
    protected startupLevelLibrary: Promise<DecodeLibrary> = null;
    protected effectLibrary: DecodeLibrary = null;
    protected gameplayEffectsLoad: Promise<void> = null;
    protected arrCursors: string[] = [];
    protected cursorLoad: Promise<void> = null;
    protected bigHeadScales: Promise<Record<string, number>> = null;
    protected fishingLibrary: Promise<DecodeLibrary> = null;
    protected readonly pawnLibraries = new WeakMap<BaseActor, DecodeLibrary>();
    protected readonly cacheSounds = new Map<string, Promise<string>>();
    protected readonly characterLoads = new WeakMap<BaseActor, number>();
    protected readonly pawnSkillRequests = new WeakMap<BaseActor, number>();
    protected readonly cacheSkillVisuals = new Map<string, Promise<DecodeLibrary>>();
    protected readonly cacheNpcLibraries = new Map<string, CachedLibrary_T>();
    protected readonly localizedClasses = new Set<string>();
    protected pawnBuildTick: Promise<void> = null;
    protected readonly pendingBuildSteps: BuildSteps_T[] = [];
    protected readonly cacheCharacterSoundsAndEffects = new Map<string, CachedLibrary_T>();
    protected readonly cacheCharacterLibraries = new Map<string, CachedLibrary_T>();
    protected readonly reducedModels = new Map<string, BufferGeometry[]>();
    protected readonly cacheCharacterScripts = new Map<string, Promise<DecodeLibrary>>();
    protected readonly cacheNpcs = new Map<string | number, Promise<INpcDefinition>>();
    protected readonly cacheScriptLocalizations = new Map<string, Promise<LocalizationProperty_T[]>>();
    protected readonly decodeWorkerPoolSize: number;
    protected readonly maxConcurrentDecodes: number;
    protected readonly lastCameraPosition = new Vector3();
    protected lastCameraSampleTime = 0;

    protected gameManager: GameManager;
    public setParent(parent: GameManager): this { this.gameManager = parent; return this; }
    public getParent(): GameManager { return this.gameManager; }
    public getPendingAssetCount(): number { return this.decodeWorker.getPendingAssetCount() + this.pendingStaticMeshBuilds.length + this.pendingBuildSteps.length; }

    public constructor(loadSettings: LoadSettings_T, assetList: AssetList_T) {
        this.loadSettings = loadSettings;
        this.decodeWorkerPoolSize = loadSettings.decodeWorkerPoolSize ?? 3;
        this.maxConcurrentDecodes = 2;

        for (const path of Object.keys(assetList.supported)) {
            if (path.startsWith("voice/")) {
                if (path.startsWith("voice/systemmsg_") && path.endsWith(".uax")) this.hasSystemVoice = true;
                if (path.endsWith("-e.ogg")) this.hasTutorialVoice = true;
            }
            if (!path.endsWith(".unr")) continue;

            this.levelSectors.add(path.slice(path.lastIndexOf("/") + 1, -".unr".length));
        }

    }

    public hasSector(sectorIdx: string): boolean {
        return this.levelSectors.has(sectorIdx.toLowerCase());
    }

    public isAreaLoaded(renderManager: RenderManager, position: THREE.Vector3): boolean {
        const progress = this.getAreaLoadProgress(renderManager, position);

        return progress.ready === progress.total;
    }

    protected getRenderDistance(renderManager: RenderManager, preset = Number(this.gameManager.getComponent("ui").fogPreset)): number {
        return renderManager.getEnvironment().getEnv().fog.ranges[preset - 1].y * 2048;
    }

    public getAreaLoadProgress(renderManager: RenderManager, position: THREE.Vector3, fogPreset?: number) {
        const progress = { total: 0, decoded: 0, built: 0, ready: 0, building: 0 };
        const renderDistance = this.getRenderDistance(renderManager, fogPreset);
        const [sx, sy] = renderManager.getSectorId(position), ring = Math.ceil(renderDistance / SECTOR_WORLD_SIZE);

        for (let x = sx - ring; x <= sx + ring; x++) {
            for (let y = sy - ring; y <= sy + ring; y++) {
                const isCenter = x === sx && y === sy;

                if (!isCenter && (!this.hasSector(`${x}_${y}`) || sectorDistance(position, x, y) > renderDistance)) continue;

                progress.total++;
                const sector = isCenter ? renderManager.getSector(position) : renderManager.getSectorByCoords(x, y);
                const isWarm = sector && sector.hasFinishedLoading && renderManager.isSectorWarm(sector);

                if (!isWarm && this.decodeWorker.isBuildingSector(`${x}_${y}`)) progress.building++;

                if (!sector) continue;
                progress.decoded++;
                if (!sector.staticMeshGroup) continue;
                progress.built++;
                if (isWarm) progress.ready++;
            }
        }

        return progress;
    }

    protected prepareDecodeWorker(): void {
        const manRender = this.getParent().getComponent("render");
        const textureMode = (this.loadSettings as any).textures ?? "auto";

        this.glCapabilities = manRender.renderer.capabilities;
        this.hasS3TC = !!manRender.renderer.extensions.get("WEBGL_compressed_texture_s3tc");
        this.preferCompressedTextures = textureMode === "compressed" || (textureMode === "auto" && this.hasS3TC);

        (this.loadSettings as any).rgbaTextures = !this.preferCompressedTextures;

        this.decodeWorker = this.createDecodeWorker();
        this.decodeWorker.waitFrame = () => this.isStreaming && this.gameManager.getCurrentTime() > 0 ? this.waitFrameBudget() : null;
    }

    protected createDecodeWorker(): DecodeWorkerClient { return new DecodeWorkerClient(this.decodeWorkerPoolSize); }

    protected applyClientConfig(clientConfig: ClientConfig_T, charGroups: ICharacterGroup[]): void {
        this.userConfig = clientConfig.userConfig;
        this.warriorAnimations = clientConfig.warriorAnimations;
        this.charGroups = charGroups?.slice() ?? [];
        this.getParent().getComponent("render").audioManager.setSubsystemConfig(this.userConfig.alAudio);
    }

    public getScriptConfig(): ConfigCache { return this.scriptConfig; }

    protected async loadPlayerController(clientConfigLoad: Promise<ClientConfig_T>): Promise<PlayerController> {
        const [library, config] = await Promise.all([this.decodeWorker.decodeEffectTemplates(this.loadSettings, [], [], [PLAYER_CONTROLLER_CLASS]), clientConfigLoad]);

        const scriptConfig = this.scriptConfig = new ConfigCache(config.scriptConfig, "l2.ini", "user.ini", localStorage, `unrealConfig:${getAssetSourceId()}`);

        UnScriptVM.setConfig(scriptConfig);
        this.getParent().getComponent("input").initBindings(scriptConfig);
        const controller = new PlayerController(library, this.gameManager.getComponent("script"));
        const inputClass = controller.scriptProperties.get("InputClass") as string;

        if (!inputClass) throw new Error(`Player controller has no InputClass.`);
        const input = await this.decodeWorker.decodeScriptClass(this.loadSettings, inputClass);
        mergePawnLibrary(library, input);
        this.gameManager.getComponent("script").registerLibrary(input);
        controller.initInputSystem();
        return controller;
    }

    protected async decodeGameplayEffects(playerControllerLoad: Promise<PlayerController>): Promise<DecodeLibrary> {
        const controller = await playerControllerLoad;

        return this.decodeWorker.decodeEffectTemplates(
            this.loadSettings,
            [...LANDMARK_EFFECTS, ...UNDERWATER_EFFECTS, ...PAWN_EFFECTS, "LineageEffect.e_u056_a", "LineageEffect.e_u056_b", "LineageEffect.e_u088_a", "LineageEffect.e_u088_b", "LineageEffect.e_u091_aura", "LineageEffect.e_u061_bubble", "LineageEffect.e_u061_breath"],
            [controller.getUnderWaterLoopSound()],
            [...PAWN_EFFECTS, "LineageEffect.e_u091_aura"]
        );
    }

    public async prepareGameplayEffects(): Promise<void> {
        if (this.effectLibrary) return;
        if (!this.gameplayEffectsLoad) this.gameplayEffectsLoad = this.loadGameplayEffects();
        await this.gameplayEffectsLoad;
    }

    protected async loadGameplayEffects(): Promise<void> {
        try {
            this.installGameplayEffects(await this.decodeGameplayEffects(Promise.resolve(this.playerController)));
        } catch (error) {
            this.effectLibrary = null;
            throw error;
        } finally {
            this.gameplayEffectsLoad = null;
        }
    }

    protected installGameplayEffects(effectLibrary: DecodeLibrary): void {
        const underwaterLoopSound = this.playerController.getUnderWaterLoopSound();
        const underwaterSoundName = effectLibrary.sounds[underwaterLoopSound];
        const underwaterSound = effectLibrary.soundBlobCache.get(underwaterSoundName);

        if (!underwaterSound?.uri) throw new Error(`Underwater loop sound '${underwaterLoopSound}' failed to decode.`);

        const manRender = this.getParent().getComponent("render");
        effectLibrary.anisotropy = this.glCapabilities.getMaxAnisotropy();
        (effectLibrary as any).preferCompressedTextures = this.preferCompressedTextures;

        this.effectLibrary = effectLibrary;
        this.gameManager.getComponent("script").registerLibrary(effectLibrary);

        manRender.getWaterEffects().underWaterEffect.setEffects(this.createEffect(UNDERWATER_EFFECTS[0]), this.createEffect(UNDERWATER_EFFECTS[1]));
        manRender.audioManager.setUnderwaterLoopSound(underwaterSound.uri);
    }

    protected loadSkyLevel(): Promise<DecodeLibrary> {
        return this.decodeWorker.decodeSector("skylevel", {
            ...this.loadSettings, isSkyLevel: true,
            loadTerrain: true,
            loadBaseModel: true,
            loadStaticModels: false,
            loadEmitters: false,
            loadStaticModelList: undefined,
            loadAudio: false,
            batching: { staticMeshes: false, terrain: false }
        });
    }

    public async onInit(): Promise<this> {
        const manRender = this.getParent().getComponent("render");

        this.prepareDecodeWorker();
        if (loginServer) setLoadingProgress(null, loadingTexts.gameDataWorkers(), true);
        await this.decodeWorker.ready;
        this.isWorkerReady = true;

        const isLogin = !!loginServer;

        if (isLogin) setPawnComponents(manRender, new DecodeLibrary(), manRender.player);

        const clientConfigLoad = this.decodeWorker.getClientConfig(this.loadSettings);
        const playerControllerLoad = this.loadPlayerController(clientConfigLoad);
        const progress: StartupProgress_T = { pending: new Set(), completed: 0 };
        const startup = Promise.all([
            loadStartup(progress, "settings", clientConfigLoad),
            isLogin ? null : loadStartup(progress, "character data", this.decodeWorker.getCharGroups(this.loadSettings, startupCharacterNames)),
            loadStartup(progress, "environment", this.decodeWorker.decodeEnv(this.loadSettings)),
            loadStartup(progress, "music", this.decodeWorker.getMusicInfo()),
            isLogin ? null : loadStartup(progress, "player model", this.decodeWorker.decodeCharacter(this.loadSettings)),
            loadStartup(progress, "player scripts", playerControllerLoad),
            isLogin ? null : loadStartup(progress, "effects", this.decodeGameplayEffects(playerControllerLoad)),
            loadStartup(progress, "sky", this.loadSkyLevel()),
            isLogin ? loadStartup(progress, "game text", this.decodeWorker.getGameStrings(this.loadSettings)) : null
        ]);
        updateProgress(progress);

        if (isLogin) {
            this.startupLevelLibrary = this.decodeWorker.decodeSector("lobby", this.loadSettings, true);
            // Surface an early lobby decode failure while the other startup loads are pending.
            await Promise.race([startup, this.startupLevelLibrary]);
        }
        const [clientConfig, charGroups, envInfo, musicInfo, characterLibrary, playerController, effectLibrary, skyLibrary, gameStrings] = await startup;
        printLoadingProfile(true);
        if (isLogin) setLoadingProgress(null, loadingTexts.gameSky(), true);

        await manRender.waterReflection.init(clientConfig.scriptConfig.get("l2.ini")?.get("l2watereffect"));
        if (gameStrings) this.gameStrings = gameStrings;
        UnScriptVM.setLocalization(clientConfig.scriptLocalization);
        this.playerController = playerController;
        if ((playerController.scriptProperties.get("MinZoomingDist") as number) > (playerController.scriptProperties.get("MaxZoomingDist") as number)) throw new Error(`Invalid camera zoom limits.`);
        // The comparison client's User.ini allows 10000; stock C4 CABs restrict it to 250.
        playerController.scriptProperties.set("MaxZoomingDist", Math.max(10000, playerController.scriptProperties.get("MaxZoomingDist") as number));
        this.applyClientConfig(clientConfig, charGroups);
        manRender.audioManager.setSoundVolume(this.userConfig.audio.soundVolume);
        manRender.audioManager.setMusicVolume(this.userConfig.audio.musicVolume);
        manRender.audioManager.setWavVoiceVolume(this.userConfig.audio.wavVoiceVolume);
        manRender.audioManager.setOggVoiceVolume(this.userConfig.audio.oggVoiceVolume);

        skyLibrary.anisotropy = this.glCapabilities.getMaxAnisotropy();
        (skyLibrary as any).preferCompressedTextures = this.preferCompressedTextures;
        if (effectLibrary) this.installGameplayEffects(effectLibrary);

        if (characterLibrary) await this.applyCharacter(manRender, characterLibrary, undefined, DEFAULT_CHAR_INDEX);

        manRender.setEnv(decodeEnv(envInfo));
        manRender.setSky(decodePackage(skyLibrary, this.gameManager.getComponent("script")));
        manRender.audioManager.setMusicInfo(musicInfo);

        return this;
    }

    public getMemoryStats() { return this.decodeWorker.getMemoryStats(); }

    public async loadCubicEffects(): Promise<DecodeLibrary> {
        return this.effectLibrary;
    }

    public async loadRaceEffects(): Promise<DecodeLibrary> {
        return this.effectLibrary;
    }

    public async loadMoverImpactEffects(): Promise<DecodeLibrary> {
        return this.effectLibrary;
    }

    public async loadSocialEffects(): Promise<DecodeLibrary> {
        return this.effectLibrary;
    }

    public loadBigHeadScales(): Promise<Record<string, number>> {
        if (!this.bigHeadScales) this.bigHeadScales = this.decodeBigHeadScales();
        return this.bigHeadScales;
    }

    protected async decodeBigHeadScales(): Promise<Record<string, number>> {
        try {
            return await this.decodeWorker.getBigHeadScales(this.loadSettings);
        } catch (error) {
            this.bigHeadScales = null;
            throw error;
        }
    }

    public async loadHeroEffects(): Promise<DecodeLibrary> {
        return this.effectLibrary;
    }

    public async loadAppendixEffects(): Promise<DecodeLibrary> {
        return this.effectLibrary;
    }

    public async loadAbnormalEffects(): Promise<DecodeLibrary> {
        return this.effectLibrary;
    }

    public loadFishingLibrary(): Promise<DecodeLibrary> {
        if (!this.fishingLibrary) this.fishingLibrary = this.decodeFishingLibrary();
        return this.fishingLibrary;
    }

    protected async decodeFishingLibrary(): Promise<DecodeLibrary> {
        const [library, effects] = await Promise.all([
            this.decodeWorker.decodeSkeletalMesh(this.loadSettings, "LineageDecos", "float_m00"),
            this.decodeWorker.decodeEffectTemplates(this.loadSettings, ["LineageEffect.e_u075_w"], [], ["Engine.L2Float"])
        ]);

        mergePawnLibrary(library, effects);
        return library;
    }

    public async loadSkeletalMeshes(packageName: string, meshNames: string[], texturePaths: string[] = []): Promise<LitSkinnedMesh[]> {
        const libraries = await Promise.all(meshNames.map(name => this.decodeWorker.decodeSkeletalMesh(this.loadSettings, packageName, name, null, texturePaths)));

        return libraries.map(library => {
            library.anisotropy = this.glCapabilities.getMaxAnisotropy();
            (library as any).preferCompressedTextures = this.preferCompressedTextures;

            return decodeObject3D(library, library.pawnActors[0]) as LitSkinnedMesh;
        });
    }

    public async loadVehicle(): Promise<DecodeLibrary> {
        const library = await this.decodeWorker.decodeVehicle(this.loadSettings);

        library.anisotropy = this.glCapabilities.getMaxAnisotropy();
        (library as any).preferCompressedTextures = this.preferCompressedTextures;

        return library;
    }

    public async loadItem(id: number): Promise<DecodeLibrary> {
        const library = await this.decodeWorker.decodeItem(this.loadSettings, id);

        library.anisotropy = this.glCapabilities.getMaxAnisotropy();
        (library as any).preferCompressedTextures = this.preferCompressedTextures;

        return library;
    }

    public async loadCursors() {
        if (!this.cursorLoad) this.cursorLoad = this.decodeCursors();
        await this.cursorLoad;
    }

    protected async decodeCursors() {
        const handle = await fetchAssetHandle("assets/system/NWindow.dll");
        const readable = await handle.getReadable();

        this.arrCursors = decodeCursors(readable.buffer).map(cursor => `url("${URL.createObjectURL(new Blob([cursor.data], { type: "image/x-icon" }))}") ${cursor.x} ${cursor.y}, default`);
    }

    public getCursor(index: number) {
        if (!this.arrCursors[index]) throw new Error(`Cursor ${index} is not loaded.`);
        return this.arrCursors[index];
    }

    public loadSound(path: string, required: boolean = true): Promise<string> {
        const key = required ? path.toLowerCase() : `${path.toLowerCase()}:optional`;

        if (!this.cacheSounds.has(key)) this.cacheSounds.set(key, this.decodeSound(path, required));

        return this.cacheSounds.get(key);
    }

    protected async decodeSound(path: string, required: boolean): Promise<string> {
        const library = await this.decodeWorker.decodeEffectTemplates(this.loadSettings, [], [path], [], required);

        if (library.sounds[path] === null) return null;
        const sound = library.soundBlobCache.get(library.sounds[path]);

        if (!sound || !sound.uri) throw new Error(`Sound '${path}' has no decoded audio.`);

        return sound.uri;
    }

    public async loadStaticMeshes(paths: string[]) {
        const library = await this.decodeWorker.decodeEffectTemplates(this.loadSettings, [], [], [], true, paths);
        return library.leafActors.flat().map(info => () => decodeSpawnableStaticMesh(library, info as any));
    }

    public async loadEffectTemplates(paths: string[]): Promise<DecodeLibrary> {
        return await this.decodeWorker.decodeEffectTemplates(this.loadSettings, paths, [], paths);
    }

    public createLandmarkEffect(classPath: string): THREE.Object3D {
        return this.createEffect(classPath);
    }

    public createEffect(classPath: string): THREE.Object3D {
        if (!this.effectLibrary) throw new Error("Effect templates have not loaded.");

        const info = this.effectLibrary.effectTemplates[classPath] || this.effectLibrary.effectTemplates[classPath.toLowerCase()];

        if (!info) throw new Error(`Effect template '${classPath}' is missing.`);

        return this.createScriptObject(this.getParent().getComponent("render"), this.effectLibrary, classPath);
    }

    protected async applyCharacter(renderManager: RenderManager, characterLibrary: DecodeLibrary, actor?: BaseActor, charIndex: number = DEFAULT_CHAR_INDEX, request: number = null) {
        if (!this.charGroups.some(group => group.index === charIndex)) await this.getCharGroup(characterLibrary.name);
        const classPath = `LineageWarrior.${this.getClassName(charIndex)}`;
        const [scriptLibrary, localization] = await Promise.all([this.getCharacterScript(classPath), this.getScriptLocalization(classPath)]);
        const classId = Object.keys(scriptLibrary.scriptClasses).find(id => id.toLowerCase() === classPath.toLowerCase());

        if (!classId) throw new Error(`Character class '${classPath}' was not decoded.`);

        mergePawnLibrary(characterLibrary, scriptLibrary);
        if (request !== null) await this.waitForActionEnd(actor);
        if (request !== null && (this.characterLoads.get(actor) !== request || actor.isPendingKill())) {
            for (const sound of characterLibrary.soundBlobCache.values())
                revokeSoundUri(sound);
            return;
        }

        const vm = this.gameManager.getComponent("script").registerLibrary(characterLibrary);
        this.localizePawnClass(vm, classId, localization);
        characterLibrary.anisotropy = this.glCapabilities.getMaxAnisotropy();
        (characterLibrary as any).preferCompressedTextures = this.preferCompressedTextures;

        const bodyparts = characterLibrary.pawnActors.map(info => decodeObject3D(characterLibrary, info) as THREE.SkinnedMesh);
        const animations = (bodyparts[0] as any).meshAnimations as Record<string, THREE.AnimationClip>;
        const player = actor || renderManager.player;
        const previousLibrary = this.pawnLibraries.get(player);
        const previousAttack = player.findComponent<PawnAttackComponent>("pawnAttack");
        const animationSet = characterLibrary.pawnActors[0].animationSet;
        const preserveAnimation = !!previousAttack && player.scriptClassId === classId && !!animationSet && previousLibrary?.pawnActors[0]?.animationSet === animationSet;

        if (!preserveAnimation) {
            if (player === renderManager.player) this.pawnSkillRequests.set(player, (this.pawnSkillRequests.get(player) || 0) + 1);
            if (previousAttack) player.removeComponent(previousAttack);
        }

        if (!animations) throw new Error(`'${characterLibrary.name}' animations failed to decode.`);

        shareSkeletons(bodyparts);
        attachLooseBoneChains(bodyparts);

        const className = this.getClassName(charIndex).toLowerCase();
        const declared = this.warriorAnimations[className];

        if (!declared) throw new Error(`'assets/system/lineagewarrior.int' has no '${className}' class.`);

        setPawnComponents(renderManager, characterLibrary, player);
        if (!preserveAnimation) {
            player.setAnimations(animations);
            player.setIdleAnimation(findAnimation(animations, declared.wait));
            player.setWalkingAnimation(findAnimation(animations, declared.walk));
            player.setRunningAnimation(findAnimation(animations, declared.run));
            player.setDeathAnimation(findAnimation(animations, declared.death));
            player.setFallingAnimation(findAnimation(animations, declared.falling));
            player.setSwimmingAnimation(findAnimation(animations, declared.swim));
            player.setSwimmingIdleAnimation(findAnimation(animations, declared.swimWait));
            player.setMeshes(bodyparts);
        }
        vm.setHostLibrary(player, characterLibrary);

        player.setScriptRuntime(vm, classId, effectClassId => this.createScriptObject(renderManager, characterLibrary, effectClassId));
        if (renderManager.getLevel()) player.setUnrealScriptProperty("Level", renderManager.getLevel().levelInfoActor as any);
        player.setUnrealScriptProperty("bActorShadows", false);

        for (const part of bodyparts) {
            if (!/_l_ad\d+$/i.test(part.name)) continue;

            const host = bodyparts[0].skeleton as LocalSpaceSkeleton;
            const boneName = player.getUnrealScriptProperty("LowbodyBone") as string;
            const index = host.matchRefBone(boneName);

            if (index < 0) throw new Error(`Character has no lower-body bone '${boneName}'.`);

            (part.skeleton as LocalSpaceSkeleton).rootBoneSource = host.bones[index];
        }

        if (preserveAnimation) player.setMeshes(bodyparts, true);
        if (characterLibrary.pawnEquipment) applyCharacterEquipment(renderManager, characterLibrary, player, animations, !preserveAnimation);
        else {
            const equipment = player.findComponent<PawnEquipmentComponent>("pawnEquipment");

            if (equipment) player.removeComponent(equipment);
        }
        player.effectSpawnBoneIndex = characterLibrary.effectSpawnBoneIndex;
        if (preserveAnimation) {
            characterLibrary.npcSkillAttacks.push(...previousLibrary.npcSkillAttacks);
            previousAttack.setWeapon(characterLibrary);
        } else {
            player.initAnimations();
            player.addComponent(new PawnAttackComponent(renderManager, player.getAnimationNames(), [], characterLibrary));
        }

        this.pawnLibraries.set(player, characterLibrary);
        renderManager.queueShaderCompile(player);
    }

    public getReducedModel(mesh: LitSkinnedMesh, level: number): BufferGeometry {
        const path = mesh.reducedModels.path;

        if (!this.reducedModels.has(path)) {
            this.reducedModels.set(path, null);
            void this.loadReducedModels(mesh, path);
        }

        return this.reducedModels.get(path)?.[level - 1] ?? null;
    }

    protected async loadReducedModels(mesh: LitSkinnedMesh, path: string) {
        const library = await this.decodeWorker.decodeReducedModels(this.loadSettings, path);
        const models = mesh.reducedModels.displayFactors.slice(1).map((_, i) => fetchGeometry(library.geometries[i + 1]));

        for (const geometry of models) {
            if (mesh.fullGeometry.hasAttribute("skinWeight2") === geometry.hasAttribute("skinWeight2")) continue;

            const count = geometry.getAttribute("position").count;

            if (geometry.hasAttribute("skinWeight2")) throw new Error(`Reduced model of '${path}' has more bone influences than the full one.`);

            geometry.setAttribute("skinIndex2", new BufferAttribute(new Uint8Array(count * 4), 4));
            geometry.setAttribute("skinWeight2", new BufferAttribute(new Float32Array(count * 4), 4));
        }
        if (this.reducedModels.has(path)) this.reducedModels.set(path, models);
        this.gameManager.getComponent("render").needsUpdate = true;
    }

    public clearReducedModels() { this.reducedModels.clear(); }

    public changeWeaponType(actor: BaseActor, weaponType: WeaponType): boolean { // User::SetPawnResource sets CurWeaponType before the meshes load, C4 0x1046c077
        if (actor.getUnrealScriptProperty("CurWeaponType") === weaponType) return false;

        this.pawnLibraries.get(actor).npcBow = null;
        applyWeaponType(actor, Object.fromEntries(actor.getAnimationNames().map(name => [name, null as THREE.AnimationClip])), weaponType);
        actor.getComponent<PawnAttackComponent>("pawnAttack").setWeapon(null);
        return true;
    }

    protected waitForActionEnd(actor: BaseActor): Promise<void> {
        const attack = actor.findComponent<PawnAttackComponent>("pawnAttack");

        return new Promise(resolve => attack ? attack.runAfterAction(resolve) : resolve());
    }

    public async loadCharacterEquipment(renderManager: RenderManager, actor: BaseActor, charIndex: number, hairVariant: number, equipment: ICharacterEquipment) { // UGameEngine::OnEquipItem 0x7456d0 queues a ChangeItemAction on a loaded pawn instead of User::SetPawnResource.
        const request = (this.characterLoads.get(actor) || 0) + 1;

        this.characterLoads.set(actor, request);

        const library = await this.decodeWorker.decodeCharacterEquipment(this.loadSettings, charIndex, hairVariant, equipment);

        await this.waitForActionEnd(actor);
        const pawnLibrary = this.pawnLibraries.get(actor);

        if (this.characterLoads.get(actor) !== request || actor.isPendingKill()) {
            for (const sound of library.soundBlobCache.values())
                revokeSoundUri(sound);
            return;
        }

        mergePawnLibrary(pawnLibrary, library);
        this.gameManager.getComponent("script").registerLibrary(library);
        pawnLibrary.pawnEquipment = library.pawnEquipment;
        pawnLibrary.npcBow = library.npcBow;
        applyCharacterEquipment(renderManager, pawnLibrary, actor, Object.fromEntries(actor.getAnimationNames().map(name => [name, null as THREE.AnimationClip])), false);
        library.anisotropy = pawnLibrary.anisotropy;
        (library as any).preferCompressedTextures = this.preferCompressedTextures;
        actor.getComponent<PawnAttackComponent>("pawnAttack").setWeapon(library);
        renderManager.queueShaderCompile(actor);
        renderManager.needsUpdate = true;
    }

    public async loadCharacter(renderManager: RenderManager, charIndex: number, faceVariant: number, hairVariant: number, hairColour: number, armor: ICharacterArmorSelection, actor: BaseActor = renderManager.player, equipment: ICharacterEquipment = null, deferSoundsAndEffects = false) {
        const request = (this.characterLoads.get(actor) || 0) + 1;

        this.characterLoads.set(actor, request);
        if (deferSoundsAndEffects) {
            const group = this.charGroups.find(group => group.index === charIndex);
            if (group) await this.decodeWorker.prefetchScriptClass(this.loadSettings, `LineageWarrior.${group.name}`);
            if (this.characterLoads.get(actor) !== request || actor.isPendingKill()) return;
        }

        const library = await this.getCharacterLibrary(charIndex, faceVariant, hairVariant, hairColour, armor, equipment, !deferSoundsAndEffects);
        await this.applyCharacter(renderManager, library, actor, charIndex, request);
        if (!library.pawnSounds && this.pawnLibraries.get(actor) === library)
            void this.loadCharacterSoundsAndEffects(library, charIndex, armor, equipment, actor);

        renderManager.needsUpdate = true;
    }

    protected async loadCharacterSoundsAndEffects(library: DecodeLibrary, charIndex: number, armor: ICharacterArmorSelection, equipment: ICharacterEquipment, actor?: BaseActor) {
        const key = JSON.stringify([charIndex, armor.chest, equipment?.leftHand || 0, armor.boots, this.loadSettings.rgbaTextures !== false]);
        const assets = await loadCachedLibrary(this.cacheCharacterSoundsAndEffects, key, () => this.decodeWorker.decodeCharacterSoundsAndEffects(this.loadSettings, charIndex, armor, equipment));

        if (actor) {
            if (actor.isPendingKill() || this.pawnLibraries.get(actor) !== library) return;
            this.gameManager.getComponent("script").registerLibrary(assets);
            actor.effectSpawnBoneIndex = assets.effectSpawnBoneIndex;
        }

        mergePawnLibrary(library, copyPawnLibrary(assets));
        library.pawnSounds = assets.pawnSounds;
        library.damageEffect = assets.damageEffect;
        library.effectSpawnBoneIndex = assets.effectSpawnBoneIndex;
    }

    protected async getCharacterLibrary(charIndex: number, faceVariant: number = 0, hairVariant: number = 0, hairColour: number = 0, armor: ICharacterArmorSelection = { chest: 0, legs: 0, gloves: 0, boots: 0 }, equipment: ICharacterEquipment = null, includeSoundsAndEffects = true): Promise<DecodeLibrary> {
        const key = JSON.stringify([
            charIndex,
            faceVariant,
            hairVariant,
            hairColour,
            armor.underwear,
            armor.chest,
            armor.legs,
            armor.gloves,
            armor.boots,
            equipment && [equipment.rightHand, equipment.leftHand, equipment.head, equipment.hair, equipment.back, equipment.enchantLevel],
            this.loadSettings.rgbaTextures !== false
        ]);

        const library = copyPawnLibrary(await loadCachedLibrary(this.cacheCharacterLibraries, key, () => this.decodeWorker.decodeCharacter(this.loadSettings, charIndex, faceVariant, hairVariant, hairColour, armor, equipment, includeSoundsAndEffects)));
        if (includeSoundsAndEffects && !library.pawnSounds) await this.loadCharacterSoundsAndEffects(library, charIndex, armor, equipment);
        return library;
    }

    protected async getCharacterScript(classPath: string): Promise<DecodeLibrary> {
        if (!this.cacheCharacterScripts.has(classPath)) this.cacheCharacterScripts.set(classPath, this.decodeWorker.decodeScriptClass(this.loadSettings, classPath));

        return copyPawnLibrary(await this.cacheCharacterScripts.get(classPath));
    }

    public async castPlayerSkill(renderManager: RenderManager, id: number, level: number, target: BaseActor, previewRange?: number): Promise<void> {
        if (!target) throw new Error(`Player skill '${id}:${level}' has no target.`);

        const player = renderManager.player;
        this.pawnSkillRequests.set(player, (this.pawnSkillRequests.get(player) || 0) + 1);
        const pending = this.loadPawnSkill(player, id, level);
        const request = this.pawnSkillRequests.get(player);
        const skill = await pending;

        if (!skill || request !== this.pawnSkillRequests.get(player)) return;
        if (!target.parent) throw new Error(`Player skill '${id}:${level}' target was removed while loading.`);

        const attack = player.getComponent<PawnAttackComponent>("pawnAttack");

        attack.attack(target, attack.addSkill(previewRange === undefined ? skill : { ...skill, castRange: previewRange }), [], [target]);
    }

    public getPawnLibrary(actor: BaseActor): DecodeLibrary { return this.pawnLibraries.get(actor); }

    public async loadPawnSkill(actor: BaseActor, id: number, level: number, isTransient: boolean = false) {
        const pawnLibrary = this.pawnLibraries.get(actor);

        if (!pawnLibrary) throw new Error(`Pawn '${actor.name}' has not loaded.`);

        const request = this.pawnSkillRequests.get(actor);
        const existing = pawnLibrary.npcSkillAttacks.find(skill => skill.id === id && skill.level === level);

        if (existing?.visual) return existing;

        const skill = await this.getPawnSkill(actor, pawnLibrary, id, level, true);
        const canceled = !isTransient && request !== this.pawnSkillRequests.get(actor) || pawnLibrary !== this.pawnLibraries.get(actor);

        return canceled ? null : skill;
    }

    public async preloadPawnSkill(actor: BaseActor, id: number, level: number) {
        const pawnLibrary = this.pawnLibraries.get(actor);

        if (!pawnLibrary) throw new Error(`Pawn '${actor.name}' has not loaded.`);

        await this.getPawnSkill(actor, pawnLibrary, id, level);
    }

    public getPawnSkillRecord(actor: BaseActor, id: number, level: number): NpcSkillAttack_T {
        const pawnLibrary = this.pawnLibraries.get(actor);

        if (!pawnLibrary) throw new Error(`Pawn '${actor.name}' has not loaded.`);

        const existing = pawnLibrary.npcSkillAttacks.find(skill => skill.id === id && skill.level === level);

        if (existing) return Object.assign({}, existing);

        const npcSkill = actor.getUnrealScriptProperty("bNpc") ? pawnLibrary.npcSkillAttacks.find(skill => skill.id === id) : null;
        const record = this.gameStrings?.skillRecords[`${id}:${level}`];

        if (!record) {
            if (npcSkill) return Object.assign({}, npcSkill);
            throw new Error(`Skill '${id}:${level}' has no cast record.`);
        }

        const skill = Object.assign({}, record, { sounds: record.sounds.slice() });

        // Engine.dll 0x72e598 looks up the packet level; 0x7977ca applies the NPC animation separately.
        if (npcSkill) skill.animation = npcSkill.animation;

        return skill;
    }

    protected async getPawnSkill(actor: BaseActor, pawnLibrary: DecodeLibrary, id: number, level: number, urgent: boolean = false): Promise<NpcSkillAttack_T> {
        if (!this.gameStrings) await this.getGameStrings();

        const skill = await this.getSkillVisual(this.getPawnSkillRecord(actor, id, level), urgent);

        if (pawnLibrary === this.pawnLibraries.get(actor) && actor.parent) {
            const existing = pawnLibrary.npcSkillAttacks.find(entry => entry.id === skill.id && entry.level === skill.level);

            if (existing) Object.assign(existing, skill);
            else pawnLibrary.npcSkillAttacks.push(skill);
            actor.getComponent<PawnAttackComponent>("pawnAttack").addSkill(skill);
        }

        return skill;
    }

    protected async getSkillVisual(record: NpcSkillAttack_T, urgent: boolean): Promise<NpcSkillAttack_T> {
        const { id, level } = record;
        const key = record.visualEffect.toLowerCase() === "none" ? JSON.stringify([id, record.name, record.castStyle === 0]) : record.visualEffect.toLowerCase();

        if (urgent || !this.cacheSkillVisuals.has(key))
            this.cacheSkillVisuals.set(key, this.decodeWorker.decodeSkill(this.loadSettings, id, level, urgent, Object.assign({}, record, { visual: null, assets: undefined })));

        const library = await this.cacheSkillVisuals.get(key), prepared = library.npcSkillAttacks[0];

        library.anisotropy = this.glCapabilities.getMaxAnisotropy();
        (library as any).preferCompressedTextures = this.preferCompressedTextures;

        return Object.assign(record, { visual: prepared.visual, flyingTime: prepared.flyingTime, sounds: record.sounds.filter(sound => !!library.sounds[sound.sound]), assets: library });
    }

    public stopPlayerSkill(renderManager: RenderManager): void {
        this.stopPawnSkill(renderManager.player);
    }

    public getPawnSkillRequest(actor: BaseActor) { return this.pawnSkillRequests.get(actor); }

    public stopPawnSkill(actor: BaseActor): void {
        this.pawnSkillRequests.set(actor, (this.pawnSkillRequests.get(actor) || 0) + 1);
        actor.findComponent<PawnAttackComponent>("pawnAttack")?.stop();
    }

    protected async waitFrameBudget(): Promise<number> {
        await this.gameManager.getComponent("network").waitNextTick();

        return this.gameManager.getBackgroundBudget();
    }

    protected async waitPawnBuild(): Promise<void> {
        const network = this.gameManager.getComponent("network");

        if (!this.isStreaming || this.gameManager.getCurrentTime() <= 0 || network.isWorldLoading()) return new Promise<void>(resolve => setTimeout(resolve, 0));

        while (this.pawnBuildTick === network.waitNextTick()) await this.pawnBuildTick;

        this.pawnBuildTick = network.waitNextTick();
    }

    protected localizePawnClass(vm: UnScriptVM, classId: string, localization: LocalizationProperty_T[]): void {
        if (!localization.length || this.localizedClasses.has(classId)) return;
        const names = applyScriptLocalization(vm.getLibrary(), classId, localization);
        vm.refreshClassDefaults(classId, names);
        this.localizedClasses.add(classId);
    }

    public loadSkeletalActor(renderManager: RenderManager, packageName: string, meshName: string, idleAnimation: string, actor: BaseActor, scriptClassPath: string = null, texturePaths: string[] = [], npcId: number = null, enterAnimation: string = null, equipment: INpcEquipment | null = null, preloadSkills: boolean = true): Promise<DecodeLibrary> {
        return this.setSkeletalActor(renderManager, packageName, meshName, idleAnimation, actor, scriptClassPath, texturePaths, npcId, enterAnimation, equipment, preloadSkills, null);
    }

    protected async setSkeletalActor(renderManager: RenderManager, packageName: string, meshName: string, idleAnimation: string, actor: BaseActor, scriptClassPath: string, texturePaths: string[], npcId: number, enterAnimation: string, equipment: INpcEquipment | null, preloadSkills: boolean, update: NpcResourceUpdate_T): Promise<DecodeLibrary> {
        const localizationPromise = scriptClassPath ? this.getScriptLocalization(scriptClassPath) : null;
        const libraryPromise = npcId === null
            ? this.decodeWorker.decodeSkeletalMesh(this.loadSettings, packageName, meshName, scriptClassPath, texturePaths, npcId, equipment)
            : this.getNpcLibrary(packageName, meshName, scriptClassPath, texturePaths, npcId, equipment, preloadSkills);
        const [library, localization] = await Promise.all([libraryPromise, localizationPromise]);

        if (update && !update.isCurrent()) return null;

        library.anisotropy = this.glCapabilities.getMaxAnisotropy();
        (library as any).preferCompressedTextures = this.preferCompressedTextures;

        const meshes: THREE.SkinnedMesh[] = [];
        if (!update)
            for (const info of library.pawnActors) {
                await this.waitPawnBuild();
                meshes.push(decodeObject3D(library, info) as THREE.SkinnedMesh);
            }
        const source = npcId === null ? library : library.sourceLibrary;

        const vm = this.gameManager.getComponent("script");
        if (scriptClassPath && !vm.hasLibrary(source)) {
            if (this.isStreaming && this.gameManager.getCurrentTime() > 0) await this.runBuildSteps(vm.registerLibrarySteps(source));
            else vm.registerLibrary(source);
        }

        await this.waitPawnBuild();

        if (update) {
            if (!update.isCurrent()) return null;

            for (const info of library.pawnActors) meshes.push(decodeObject3D(library, info) as THREE.SkinnedMesh);
        }

        const animations = (meshes.length ? (meshes[0] as any).meshAnimations : {}) as Record<string, THREE.AnimationClip>;
        if (!animations) throw new Error(`'${library.name}' animations failed to decode.`);

        if (Object.keys(animations).length === 0) {
            animations[idleAnimation] = new AnimationClip(idleAnimation, 0, []);

            if (enterAnimation && enterAnimation.toLowerCase() !== "none") animations[enterAnimation] = new AnimationClip(enterAnimation, 0, []);
        }

        const idle = findNpcIdleAnimation(animations, idleAnimation);
        const walking = findNpcMovementAnimation(animations, "walk", idle);
        const running = findNpcMovementAnimation(animations, "run", idle);
        const classId = meshes.length ? library.pawnActors[0].scriptClassId : library.npcScriptClassId;

        if ((scriptClassPath || update) && !classId) throw new Error(`'${library.name}' has no transferred script class.`);

        if (update) this.localizePawnClass(vm, classId, localization);
        const defaults = update ? vm.getDefaultObject(classId) : null;
        const resourceAnimations = defaults ? arrNpcResourceAnimations.map(name => getProperty(defaults, name)) : null;

        if (update) {
            actor.removeComponent(actor.getComponent<PawnAttackComponent>("pawnAttack"));
            const equipment = actor.findComponent<PawnEquipmentComponent>("pawnEquipment");
            if (equipment) actor.removeComponent(equipment);

            actor.name = update.npc.name;
            actor.npcMovementAnimationRate = update.npc.movementAnimationRate;
            actor.setUnrealScriptProperty("NpcClassID", npcId);
        }

        setPawnComponents(renderManager, library, actor);
        this.pawnLibraries.set(actor, library);
        actor.setAnimations(animations);
        actor.setIdleAnimation(idle);
        actor.setWalkingAnimation(walking);
        actor.setRunningAnimation(running);
        actor.setDeathAnimation(idle);
        actor.setFallingAnimation(idle);
        actor.setSwimmingAnimation(idle);
        actor.setSwimmingIdleAnimation(idle);
        actor.setMeshes(meshes, false, !!update);

        if (scriptClassPath) {
            if (!update) this.localizePawnClass(vm, classId, localization);
            vm.setHostLibrary(actor, library);

            actor.setScriptRuntime(vm, update ? actor.scriptClassId : classId, effectClassId => this.createScriptObject(renderManager, library, effectClassId));
            if (resourceAnimations) arrNpcResourceAnimations.forEach((name, i) => {
                const value = resourceAnimations[i];

                actor.setUnrealScriptProperty(name, Array.isArray(value) ? value.slice() : value);
            });
            else if (renderManager.getLevel()) actor.setUnrealScriptProperty("Level", renderManager.getLevel().levelInfoActor as any);
            actor.setUnrealScriptProperty("bActorShadows", false); // RenderManager owns the shared pawn projector pass.

            applyNpcWeapon(library, actor, animations, idle);

            if (npcId !== null && meshes.length) actor.setDeathAnimationFromScript();
        }

        actor.initAnimations();

        if (library.npcBow || library.pawnEquipment) {
            actor.addComponent(new PawnEquipmentComponent(library, renderManager));
        }
        if (update) {
            actor.addComponent(new PawnAttackComponent(renderManager, actor.getAnimationNames(), library.npcSkillAttacks, library));
            renderManager.queueShaderCompile(actor);
        }

        renderManager.needsUpdate = true;

        return library;
    }

    public async loadNpcResource(renderManager: RenderManager, actor: BaseActor, npcId: number, equipment: INpcEquipment | null, isCurrent: () => boolean): Promise<INpcDefinition | null> {
        const request = (this.characterLoads.get(actor) || 0) + 1;

        this.characterLoads.set(actor, request);
        const updateIsCurrent = () => this.characterLoads.get(actor) === request && !actor.isPendingKill() && isCurrent();

        try {
            const npc = await this.resolveNpc(npcId);

            if (!updateIsCurrent()) return null;

            const index = npc.mesh.indexOf(".");

            if (index < 0 && npc.mesh) throw new Error(`NPC '${npc.id}' has invalid mesh path '${npc.mesh}'.`);

            const library = await this.setSkeletalActor(renderManager, npc.mesh.slice(0, index), npc.mesh.slice(index + 1), "Wait", actor, npc.className, npc.textures, npc.id, npc.enterEvent ? npc.enterEvent.animation : null, equipment, false, { npc, isCurrent: updateIsCurrent });

            return library && updateIsCurrent() ? npc : null;
        } catch (error) {
            if (!updateIsCurrent()) return null;

            throw error;
        }
    }

    public async loadNpcEquipment(renderManager: RenderManager, actor: BaseActor, equipment: INpcEquipment | null): Promise<void> {
        const request = (this.characterLoads.get(actor) || 0) + 1;

        this.characterLoads.set(actor, request);

        const npc = await this.resolveNpc(actor.getUnrealScriptProperty("NpcClassID") as number);
        const index = npc.mesh.indexOf(".");
        const source = await this.getNpcLibrary(npc.mesh.slice(0, index), npc.mesh.slice(index + 1), npc.className, npc.textures, npc.id, equipment, false);

        if (this.characterLoads.get(actor) !== request || actor.isPendingKill()) return;

        const library = this.pawnLibraries.get(actor);
        const animations = Object.fromEntries(actor.getAnimationNames().map(name => [name, null as THREE.AnimationClip]));

        this.gameManager.getComponent("script").registerLibrary(source.sourceLibrary);
        Object.assign(library, source, { anisotropy: library.anisotropy, npcSkillAttacks: library.npcSkillAttacks });
        applyNpcWeapon(library, actor, animations, findNpcIdleAnimation(animations, "Wait"));

        const component = actor.findComponent<PawnEquipmentComponent>("pawnEquipment");

        if (component) component.setLibrary(library);
        else actor.addComponent(new PawnEquipmentComponent(library, renderManager));
        actor.getComponent<PawnAttackComponent>("pawnAttack").setWeapon(library);
        renderManager.queueShaderCompile(actor);
        renderManager.needsUpdate = true;
    }

    public getL2Text(name: string): Promise<string> { return this.decodeWorker.getL2Text(name); }

    protected getScriptLocalization(scriptClassPath: string): Promise<LocalizationProperty_T[]> {
        if (!this.cacheScriptLocalizations.has(scriptClassPath)) this.cacheScriptLocalizations.set(scriptClassPath, this.decodeWorker.getScriptLocalization(scriptClassPath));

        return this.cacheScriptLocalizations.get(scriptClassPath);
    }

    protected async getNpcLibrary(packageName: string, meshName: string, scriptClassPath: string, texturePaths: string[], npcId: number, equipment: INpcEquipment | null, preloadSkills: boolean = true): Promise<DecodeLibrary> {
        const key = `${npcId}:${JSON.stringify(equipment)}`;

        const library = await loadCachedLibrary(this.cacheNpcLibraries, key, async () => {
            const library = await this.decodeWorker.decodeSkeletalMesh(this.loadSettings, packageName, meshName, scriptClassPath, texturePaths, npcId, equipment);

            return library;
        });

        if (preloadSkills)
            for (let i = 0; i < library.npcSkillAttacks.length; i++) library.npcSkillAttacks[i] = await this.getSkillVisual(library.npcSkillAttacks[i], false);

        return Object.assign(Object.create(Object.getPrototypeOf(library)), library, { sourceLibrary: library, npcSkillAttacks: library.npcSkillAttacks.map(skill => Object.assign({}, skill, { sounds: skill.sounds.slice() })) });
    }

    public resolveNpc(selector: string | number): Promise<INpcDefinition> {
        if (!this.cacheNpcs.has(selector)) this.cacheNpcs.set(selector, this.decodeWorker.resolveNpc(selector, this.loadSettings));

        return this.cacheNpcs.get(selector);
    }

    public createScriptActor(vm: UnScriptVM, classId: string, outer: ScriptHost_T, template: ScriptHost_T = null): Actor {
        const actor = new Actor({ uuid: MathUtils.generateUUID(), name: "", scriptClassId: vm.getDefaultObject(classId).scriptClassId, scriptProperties: null });

        vm.constructActor(actor, outer, template);
        actor.name = getProperty(actor, "Name") as string;
        return actor;
    }

    public createScriptObject(renderManager: RenderManager, library: DecodeLibrary, classId: string): any {
        const vm = this.gameManager.getComponent("script").registerLibrary(library);
        const info = library.effectTemplates[classId] || library.effectTemplates[classId.toLowerCase()];

        if (!info) {
            const actorInfo = library.actorTemplates[classId] || library.actorTemplates[classId.toLowerCase()];

            if (!actorInfo) throw new Error(`Script object template '${classId}' is not in '${library.name}'.`);

            if (actorInfo.type === "SkinnedMesh") {
                const mesh = decodeObject3D(library, actorInfo) as THREE.SkinnedMesh;
                const object = new BaseActor(renderManager);
                const animations = (mesh as any).meshAnimations as Record<string, AnimationClip>;

                if (!animations) throw new Error(`'${actorInfo.scriptClassId}' animations failed to decode.`);
                if (Object.keys(animations).length === 0) animations.Wait = new AnimationClip("Wait", 0, []);

                const idle = findNpcIdleAnimation(animations, "Wait");

                object.name = mesh.name;
                setPawnComponents(renderManager, library, object);
                this.pawnLibraries.set(object, library);
                object.setAnimations(animations);
                object.setIdleAnimation(idle);
                object.setWalkingAnimation(findNpcMovementAnimation(animations, "walk", idle));
                object.setRunningAnimation(findNpcMovementAnimation(animations, "run", idle));
                object.setDeathAnimation(idle);
                object.setFallingAnimation(idle);
                object.setSwimmingAnimation(idle);
                object.setSwimmingIdleAnimation(idle);
                object.setMeshes([mesh]);
                vm.setHostLibrary(object, library);
                object.setScriptRuntime(vm, actorInfo.scriptClassId, classId => this.createScriptObject(renderManager, library, classId));
                object.setUnrealScriptProperty("bActorShadows", false);
                object.setUnrealScriptProperty("Physics", findScriptDefault(library, actorInfo.scriptClassId, "Physics") as number);
                if (renderManager.getLevel()) object.setUnrealScriptProperty("Level", renderManager.getLevel().levelInfoActor as any);
                object.initAnimations();
                return object;
            }

            const object = decodeObject3D(library, actorInfo) as any;

            object.scriptClassId = actorInfo.scriptClassId;
            vm.initializeHost(object, library);
            return object;
        }

        const effect = decodeObject3D(library, info) as any;

        vm.setHostLibrary(effect, library);
        effect.addComponent(new ScriptComponent(vm, classId => this.createScriptObject(renderManager, library, classId), info.scriptClassId));
        if ((info as any).drawType === "mesh") effect.addComponent(new ActorMeshComponent(library, renderManager));

        effect.children.forEach((emitter: any) => {
            emitter.isActorAttachedEmitter = true;
        });

        return effect;
    }

    public async spawnPawnClass(renderManager: RenderManager, className: string, position: Vector3, actor: BaseActor = new BaseActor(renderManager), npcId = 0): Promise<BaseActor> {
        actor.name = className.split(".").pop();
        actor.position.copy(position);

        const library = await this.loadSkeletalActor(renderManager, null, null, "Wait", actor, className);

        actor.setDeathAnimationFromScript(); // OnDie C5 0x1047ca4e plays GetDeathAnimName of the mount.
        actor.addComponent(new PawnAttackComponent(renderManager, actor.getAnimationNames(), library.npcSkillAttacks, library));

        if (npcId > 0) actor.setUnrealScriptProperty("NpcClassID", npcId);

        try { renderManager.addPawn(actor); }
        catch (e) {
            renderManager.removePawn(actor);
            throw e;
        }

        return actor;
    }

    public async spawnNpc(renderManager: RenderManager, selector: string | number, position: Vector3 = null, equipment: INpcEquipment | null = null, isEntering: boolean = true, actor: BaseActor = new BaseActor(renderManager), preloadSkills: boolean = true, collisionSize: readonly [number, number] = null, beginPlay: boolean = true): Promise<BaseActor> {
        const npc = await this.resolveNpc(selector);
        const index = npc.mesh.indexOf(".");

        if (index < 0 && npc.mesh) throw new Error(`NPC '${npc.id}' has invalid mesh path '${npc.mesh}'.`);

        actor.name = npc.name;
        actor.npcMovementAnimationRate = npc.movementAnimationRate;
        actor.position.copy(position || renderManager.player.position);

        if (!position) actor.position.add(npcSpawnOffset);

        let library;

        try {
            library = await this.loadSkeletalActor(renderManager, npc.mesh.slice(0, index), npc.mesh.slice(index + 1), "Wait", actor, npc.className, npc.textures, npc.id, npc.enterEvent ? npc.enterEvent.animation : null, equipment, preloadSkills);
        } catch (e) {
            throw new Error(`NPC '${npc.id}' (${npc.name}) failed to load mesh '${npc.mesh}' as '${npc.className}': ${(e as Error).message}`);
        }

        actor.addComponent(new PawnAttackComponent(renderManager, actor.getAnimationNames(), library.npcSkillAttacks, library));
        actor.setUnrealScriptProperty("NpcClassID", npc.id);

        if (!position) {
            tmpNpcFloorStart.copy(actor.position);
            tmpNpcFloorStart.z += NPC_SPAWN_FLOOR_DISTANCE * 0.5;

            const floor = this.gameManager.getComponent("physics").rayCheck(tmpNpcFloorStart, npcFloorDirection, NPC_SPAWN_FLOOR_DISTANCE, undefined, undefined, false);

            if (!floor) throw new Error(`NPC '${npc.id}' has no floor below its spawn position.`);

            actor.position.copy(floor.location);
        }

        try {
            if (npc.isMissingClass) {
                actor.setUnrealScriptProperty("DrawScale", 10); // OnNpcInfo C4 0x10474009.
                actor.setCollisionSize(50, 100);
            } else if (collisionSize) actor.setCollisionSize(collisionSize[0], collisionSize[1]);
            renderManager.addPawn(actor, beginPlay);

            if (isEntering && npc.enterEvent) actor.spawnEnterEvent(npc.enterEvent);
        } catch (e) {
            renderManager.removePawn(actor);
            throw e;
        }

        return actor;
    }

    public listNpcs(): Promise<INpcDefinition[]> {
        return this.decodeWorker.listNpcs(this.loadSettings);
    }

    public listPlayerSkills(includeAssetVariants: boolean = false): Promise<PlayerSkillInfo_T[]> { return this.decodeWorker.listPlayerSkills(includeAssetVariants); }
    protected gameStrings: GameStrings_T = null;
    public async getGameStrings(): Promise<GameStrings_T> {
        if (!this.gameStrings) this.gameStrings = await this.decodeWorker.getGameStrings(this.loadSettings);

        return this.gameStrings;
    }
    public decodeUITextures(paths: string[], useIntrinsicAlpha: IntrinsicAlpha_T = true): Promise<UITexture_T[]> { return this.decodeWorker.decodeUITextures(this.loadSettings, paths, useIntrinsicAlpha); }
    public decodeMatineeScenes(levelName: string): Promise<MatineeScene_T[]> { return this.decodeWorker.decodeMatineeScenes(levelName); }

    protected getClassName(charIndex: number): string {
        const group = this.charGroups.find(group => group.index === charIndex);

        if (!group) throw new Error(`No character group for index ${charIndex}.`);

        return group.name;
    }

    public precacheNpcBundle(packageName: string): Promise<void> { return this.decodeWorker.precacheNpcBundle(this.loadSettings, packageName); }

    public precacheCharacters(): Promise<void> {
        if (!this.characterPrecache) this.characterPrecache = this.precacheCharacterAssets();

        return this.characterPrecache;
    }

    protected async precacheCharacterAssets(): Promise<void> {
        await Promise.all([this.decodeWorker.precacheCharacters(this.loadSettings, startupCharacterNames), loginServer ? this.prefetchCharacterScripts() : null]);

        if (loginServer) return;

        for (const group of this.charGroups) {
            const library = await this.getCharacterLibrary(group.index);
            const classPath = `LineageWarrior.${this.getClassName(group.index)}`;

            library.pawnActors.forEach(info => decodeAnimations(library, info));
            await Promise.all([this.getCharacterScript(classPath), this.getScriptLocalization(classPath)]);
        }


    }

    public async getCharGroups(): Promise<ICharacterGroup[]> {
        const groups = await this.decodeWorker.getCharGroups(this.loadSettings, startupCharacterNames);
        for (const group of groups)
            if (!this.charGroups.some(entry => entry.index === group.index)) this.charGroups.push(group);

        return this.charGroups;
    }

    public async getCharGroup(name: string): Promise<ICharacterGroup> {
        const group = this.charGroups.find(group => group.name === name);

        if (group) return group;

        const [loaded] = await this.decodeWorker.getCharGroups(this.loadSettings, [name]);
        if (!loaded) throw new Error(`No character group named '${name}'.`);

        if (!this.charGroups.some(group => group.index === loaded.index)) this.charGroups.push(loaded);
        return loaded;
    }

    public async prefetchCharacterScripts(): Promise<void> {
        const groups = await this.decodeWorker.getCharGroups(this.loadSettings, startupCharacterNames);

        for (const group of groups) await this.decodeWorker.prefetchScriptClass(this.loadSettings, `LineageWarrior.${group.name}`);
    }

    public getStreaming() { return this.isStreaming; }

    public setStreaming(renderManager: RenderManager, isStreaming: boolean) {
        if (this.isStreaming !== isStreaming) this.streamingGeneration++;
        this.isStreaming = isStreaming;
        if (!isStreaming && this.decodeWorker) this.decodeWorker.setWorldLoading(false);

        if (isStreaming) return;

        this.requiredSectors.clear();
        this.l2SeamlessMaps.clear();
        this.decodeWorker?.setActiveSector(null);
        this.decodeWorker?.cancelQueuedSectors();

        for (const sector of renderManager.getLoadedSectors().slice())
            if (!sector.neverUnload && sector.index) this.retireSector(renderManager, sector);

        this.destroyExpiredSectors(renderManager, true);
        this.lastCameraSampleTime = 0;
    }

    public unloadAlwaysLoaded(renderManager: RenderManager, sectorName: string, sector: SectorObject) {
        renderManager.removeSector(sector);
        renderManager.disposeSector(sector);
        this.decodeWorker.freeSector(sectorName);
    }

    public async setAlwaysLoaded(renderManager: RenderManager, sectorName: string, gridIndex: [number, number] = null): Promise<SectorObject> {
        const request = ++this.nextSectorRequest;
        const startup = sectorName === "lobby" ? this.startupLevelLibrary : null;
        this.inFlightSectors.set(sectorName, request);

        try {
            const decodeLibrary = await (startup || this.decodeWorker.decodeSector(sectorName, this.loadSettings, this.gameManager.getComponent("network").isWorldLoading()));

            decodeLibrary.anisotropy = this.glCapabilities.getMaxAnisotropy();
            (decodeLibrary as any).preferCompressedTextures = this.preferCompressedTextures;

            if (gridIndex) decodeLibrary.sector = gridIndex;

            const sector = decodePackage(decodeLibrary, this.gameManager.getComponent("script"));
            this.setSectorScriptRuntime(renderManager, decodeLibrary, sector);

            sector.neverUnload = true;

            renderManager.addSector(sector);

            return sector;
        } finally {
            if (startup && startup === this.startupLevelLibrary) this.startupLevelLibrary = null;
            if (this.inFlightSectors.get(sectorName) === request) this.inFlightSectors.delete(sectorName);
        }
    }

    protected setSectorScriptRuntime(renderManager: RenderManager, library: DecodeLibrary, sector: SectorObject): void {
        const steps = this.stepSectorScriptRuntime(renderManager, library, sector);

        while (!steps.next().done) { }
    }

    protected *stepSectorScriptRuntime(renderManager: RenderManager, library: DecodeLibrary, sector: SectorObject): Generator<void, void> {
        const objects: any[] = [];

        sector.physicsManager = renderManager.getPhysicsManager();
        sector.setPhysicsVolumeScriptRuntime(classId => this.createScriptObject(renderManager, library, classId));
        sector.traverse(object => { objects.push(object); });
        for (const object of objects) {
            if (object.isBSPCollider && !object.isVolume) object.levelInfoActor = sector.levelInfoActor;
            if (object.isTerrain) object.setTerrainInfo(sector);
            if (object.isTerrainBatch)
                for (const terrain of object.sectors) terrain.setTerrainInfo(sector);

            if (!object.isVolume && !object.isStaticMeshActor) continue;

            sector.scriptVM.setHostLibrary(object, library);
            object.setScriptRuntime(sector.scriptVM, (classId: string) => this.createScriptObject(renderManager, library, classId));
            if (object.isMovableObject && !object.findComponent("sound")) object.addComponent(new SoundComponent(renderManager.audioManager).setLibrary(library));
            if (object.isStaticMeshActor && object.scriptClassId && !object.getUnrealScriptProperty("bStatic") && object.getUnrealScriptProperty("bMovable") && !object.findComponent("transform"))
                object.addComponent(new TransformComponent(renderManager, object.getBasedActors()));
            yield;
        }
        sector.rearrangeLevelActors();
        yield;
        for (const object of objects)
            if (sector.initializeL2GameEventActor(object)) yield;
        sector.initializeL2GameEvents();
    }

    protected *stepStaticMeshBuild(renderManager: RenderManager, library: DecodeLibrary, sector: SectorObject): Generator<void, void> {
        const job = createSectorStaticMeshDecodeJob(library, sector);

        job.prepareBounds = root => renderManager.prepareSector(sector, root);

        while (!stepSectorStaticMeshDecodeJob(job)) yield;

        yield;
        yield* this.stepSectorScriptRuntime(renderManager, library, sector);
        yield; // the last build step, the level events and the attach cost 5-7 ms each
        renderManager.attachStaticMeshGroup(sector);
    }

    protected runBuildSteps<T>(steps: Generator<void, T>): Promise<T> {
        return new Promise((resolve, reject) => this.pendingBuildSteps.push({ steps, resolve, reject }));
    }

    protected requestSector(renderManager: RenderManager, sectorIdx: string, maxInFlight: number = this.maxConcurrentDecodes, isActive: boolean = false): boolean {
        const retired = this.retiredSectors.get(sectorIdx);

        if (retired) {
            this.retiredSectors.delete(sectorIdx);
            retired.sector.isRetired = false;
            renderManager.needsUpdate = true;
            return true;
        }

        if (this.inFlightSectors.has(sectorIdx)) return false;

        const retryAt = this.failedSectors.get(sectorIdx);

        if (retryAt !== undefined && performance.now() < retryAt) return false;

        if (!this.isWorkerReady || this.decodeWorker.isDead()) return false;
        if (this.inFlightSectors.size >= maxInFlight && !isActive) return false;

        const request = ++this.nextSectorRequest;
        this.inFlightSectors.set(sectorIdx, request);
        const generation = this.streamingGeneration;

        void this.loadSector(renderManager, sectorIdx, request, generation);

        return true;
    }

    protected async loadSector(renderManager: RenderManager, sectorIdx: string, request: number, generation: number): Promise<void> {
        const network = this.gameManager.getComponent("network");

        try {
            if (network.movement.getPendingTeleportPosition() && await hasCachedLibrary(sectorIdx, this.loadSettings)) {
                while (network.movement.getPendingTeleportPosition()) await network.waitNextTick();

                const [x, y] = sectorIdx.split("_").map(Number);

                if (!this.l2SeamlessMaps.has(sectorIdx) && sectorDistance(renderManager.player.position, x, y) > this.getRenderDistance(renderManager)) return;
            }

            if (generation !== this.streamingGeneration || this.inFlightSectors.get(sectorIdx) !== request) return;

            const decodeLibrary = await this.decodeWorker.decodeSector(sectorIdx, this.loadSettings, network.isWorldLoading() || !!network.movement.getPendingTeleportPosition(), true);

            while (network.movement.getPendingTeleportPosition()) await network.waitNextTick();

            if (generation !== this.streamingGeneration || this.inFlightSectors.get(sectorIdx) !== request || !this.requiredSectors.has(sectorIdx)) {
                if (this.inFlightSectors.get(sectorIdx) === request) this.decodeWorker.freeSector(sectorIdx);
                return;
            }

            decodeLibrary.anisotropy = this.glCapabilities.getMaxAnisotropy();
            (decodeLibrary as any).preferCompressedTextures = this.preferCompressedTextures;

            const sector = await this.runBuildSteps(decodeSectorCoreSteps(decodeLibrary, this.gameManager.getComponent("script")));

            await this.runBuildSteps(this.stepSectorScriptRuntime(renderManager, decodeLibrary, sector));
            await this.runBuildSteps(renderManager.prepareSector(sector, sector));

            if (generation !== this.streamingGeneration || this.inFlightSectors.get(sectorIdx) !== request || !this.requiredSectors.has(sectorIdx)) {
                if (this.inFlightSectors.get(sectorIdx) === request) this.decodeWorker.freeSector(sectorIdx);
                return;
            }

            const steps = renderManager.addSectorSteps(sector);

            steps.next();
            this.gameManager.getComponent("physics").setEmitterWarmupGate(sector, false);

            this.pendingStaticMeshBuilds.push({ sector, library: decodeLibrary, steps: null });
            this.failedSectors.delete(sectorIdx);
            await this.runBuildSteps(steps);
        } catch (e) {
            if (e.name === "AbortError") return;

            console.error(`Failed to decode sector '${sectorIdx}':`, e);
            if (generation === this.streamingGeneration && this.inFlightSectors.get(sectorIdx) === request)
                this.failedSectors.set(sectorIdx, performance.now() + FAILED_SECTOR_RETRY_MS);
        } finally {
            if (this.inFlightSectors.get(sectorIdx) === request) this.inFlightSectors.delete(sectorIdx);
        }
    }

    protected retireSector(_renderManager: RenderManager, sector: SectorObject) {
        if (sector.isRetired) return;
        const sectorIdx = `${sector.index.x}_${sector.index.y}`;

        // console.log(`Retiring sector '${sectorIdx}'.`);

        sector.isRetired = true;
        sector.visible = false;
        this.retiredSectors.set(sectorIdx, { sector, retiredAt: performance.now() });
    }

    protected destroyExpiredSectors(renderManager: RenderManager, immediate = false) {
        const now = performance.now();

        while (this.arrRemovedSectors.length > 0) {
            renderManager.disposeSector(this.arrRemovedSectors.pop());
            if (!immediate) return;
        }

        for (const [sectorIdx, { sector, retiredAt }] of this.retiredSectors) {
            if (!immediate && now - retiredAt < RETIRED_SECTOR_DISPOSE_MS) continue;

            console.log(`Disposing sector '${sectorIdx}'.`);

            this.retiredSectors.delete(sectorIdx);
            this.dropPendingBuild(sector);
            renderManager.removeSector(sector);
            this.decodeWorker?.freeSector(sectorIdx);

            if (immediate) renderManager.disposeSector(sector);
            else {
                this.arrRemovedSectors.push(sector); // removal and disposal cost 7 ms each
                return;
            }
        }
    }

    protected dropPendingBuild(sector: SectorObject) {
        const jobIndex = this.pendingStaticMeshBuilds.findIndex(job => job.sector === sector);

        if (jobIndex >= 0) this.pendingStaticMeshBuilds.splice(jobIndex, 1);
    }

    protected processPendingBuildSteps(deadline: number): void {
        while (this.pendingBuildSteps.length > 0) {
            const pending = this.pendingBuildSteps[0];
            let step: IteratorResult<void, unknown>;

            try {
                do step = pending.steps.next();
                while (!step.done && performance.now() < deadline);
            } catch (e) {
                this.pendingBuildSteps.shift();
                pending.reject(e);
                continue;
            }

            if (!step.done) return;

            this.pendingBuildSteps.shift();
            pending.resolve(step.value);
            if (performance.now() >= deadline) return; // every queued job runs at least one step, ten short ones took 20 ms of a 1 ms budget
        }
    }

    protected processPendingBuilds(renderManager: RenderManager, cameraPosition: THREE.Vector3) {
        const deadline = performance.now() + (this.gameManager.getComponent("network").isWorldLoading() ? 8 : this.gameManager.getBackgroundBudget());

        this.processPendingBuildSteps(deadline);
        if (this.pendingBuildSteps.length > 0 || performance.now() >= deadline) return;

        let jobIndex = -1;
        let jobDistance = Infinity;

        for (let i = 0; i < this.pendingStaticMeshBuilds.length; i++) {
            const sector = this.pendingStaticMeshBuilds[i].sector;

            if (!sector.parent || sector.isRetired) continue;

            const distance = sectorDistance(cameraPosition, sector.index.x, sector.index.y);

            if (distance >= jobDistance) continue;

            jobIndex = i;
            jobDistance = distance;
        }

        const job = jobIndex < 0 ? null : this.pendingStaticMeshBuilds[jobIndex];

        if (!job) return;

        try {
            if (!job.steps) job.steps = this.stepStaticMeshBuild(renderManager, job.library, job.sector);

            let step: IteratorResult<void, void>;

            do step = job.steps.next();
            while (!step.done && performance.now() < deadline);

            if (!step.done) return;

            this.pendingStaticMeshBuilds.splice(jobIndex, 1);
        } catch (e) {
            this.pendingStaticMeshBuilds.splice(jobIndex, 1);
            console.error(`Failed to build static meshes for sector '${job.sector.name}':`, e);
        }
    }

    public async tick(renderManager: RenderManager) {
        if (this.isTicking) return; // avoid too many ticks running at the same time as the tick is done on before render so we defer sector loading

        try {
            this.isTicking = true;

            if (!this.isStreaming) {
                const start = performance.now();

                this.processPendingBuildSteps(start + this.gameManager.getBackgroundBudget());
                this.destroyExpiredSectors(renderManager);
                this.gameManager.addBackgroundTime(performance.now() - start);
                return;
            }

            const input = this.gameManager.getComponent("input");
            const network = this.gameManager.getComponent("network");
            const isWorldLoading = network.isWorldLoading();
            const teleportPosition = network.movement.getPendingTeleportPosition();
            this.decodeWorker.setWorldLoading(isWorldLoading || !!teleportPosition);
            const maxConcurrentDecodes = isWorldLoading || teleportPosition ? Math.max(this.maxConcurrentDecodes, this.decodeWorker.getLoadingWorkerPoolSize()) : this.maxConcurrentDecodes;
            const cameraPosition = input.isFollowingPlayer() || isWorldLoading ? tmpCameraPosition.copy(renderManager.player.position) : renderManager.camera.getWorldPosition(tmpCameraPosition); // orbiting the player must not read as movement, it prefetched the whole 3x3 ring
            const [sx, sy] = renderManager.getSectorId(cameraPosition);
            const originIdx = `${sx}_${sy}`;
            this.decodeWorker?.setActiveSector(isWorldLoading || teleportPosition ? null : originIdx);
            const sectorsLoaded = renderManager.getLoadedSectors();
            const loadedSectorIds = new Set<string>();
            const isValidOrigin = this.hasSector(originIdx);
            const now = performance.now();
            const sampleDelta = now - this.lastCameraSampleTime;
            const renderDistance = this.getRenderDistance(renderManager);

            tmpPrefetchPosition.copy(teleportPosition || cameraPosition);
            tmpCameraMovement.subVectors(cameraPosition, this.lastCameraPosition).setZ(0);
            const teleported = this.lastCameraSampleTime > 0 && tmpCameraMovement.lengthSq() > renderDistance * renderDistance;

            if (!teleportPosition && !isWorldLoading && !teleported && this.lastCameraSampleTime > 0 && sampleDelta > 0 && sampleDelta < 250) {
                tmpCameraMovement.multiplyScalar(SECTOR_PREFETCH_LOOKAHEAD_MS / sampleDelta);

                if (tmpCameraMovement.lengthSq() > SECTOR_PREFETCH_MAX_DISTANCE * SECTOR_PREFETCH_MAX_DISTANCE)
                    tmpCameraMovement.setLength(SECTOR_PREFETCH_MAX_DISTANCE);

                tmpPrefetchPosition.add(tmpCameraMovement);
            } else tmpCameraMovement.set(0, 0, 0);

            this.lastCameraPosition.copy(cameraPosition);
            this.lastCameraSampleTime = now;
            network.actors.updateWorldLevel();

            this.l2SeamlessMaps.clear();
            const pawnSector = renderManager.getSector(renderManager.player.position);

            if (pawnSector && !pawnSector.isRetired)
                pawnSector.collectL2SeamlessMaps(renderManager.player, this.l2SeamlessMaps);

            for (const sector of sectorsLoaded) {
                const sectorIdx = `${sector.index.x}_${sector.index.y}`;

                loadedSectorIds.add(sectorIdx);
                if (sector.neverUnload || sector === renderManager.getLevel()) continue;

                if (this.l2SeamlessMaps.has(sectorIdx) || sectorDistance(cameraPosition, sector.index.x, sector.index.y) <= renderDistance || sectorDistance(tmpPrefetchPosition, sector.index.x, sector.index.y) <= renderDistance) {
                    sector.lastInRangeTime = now;
                    if (sector.isRetired) this.requestSector(renderManager, sectorIdx);
                    continue;
                }

                if (teleported || now - sector.lastInRangeTime >= SECTOR_RETIRE_DELAY_MS) this.retireSector(renderManager, sector);
            }

            let start = performance.now();

            this.destroyExpiredSectors(renderManager, teleported);
            this.gameManager.addBackgroundTime(performance.now() - start);
            start = performance.now();

            this.processPendingBuilds(renderManager, cameraPosition);
            this.gameManager.addBackgroundTime(performance.now() - start);

            const sectorsToLoad: string[] = [];

            for (const map of this.l2SeamlessMaps)
                if (map !== originIdx && this.hasSector(map) && !loadedSectorIds.has(map)) sectorsToLoad.push(map);

            const ring = Math.ceil(renderDistance / SECTOR_WORLD_SIZE);
            const [psx, psy] = renderManager.getSectorId(tmpPrefetchPosition);
            const neighbours: { idx: string, dist: number, prefetchDist: number }[] = [];

            for (let x = Math.min(sx, psx) - ring, xmax = Math.max(sx, psx) + ring; x <= xmax; x++) {
                for (let y = Math.min(sy, psy) - ring, ymax = Math.max(sy, psy) + ring; y <= ymax; y++) {
                    const levelIdx = `${x}_${y}`;

                    if (levelIdx === originIdx || !this.hasSector(levelIdx))
                        continue;

                    if (this.l2SeamlessMaps.has(levelIdx) || loadedSectorIds.has(levelIdx)) continue;

                    const dist = sectorDistance(cameraPosition, x, y);
                    const prefetchDist = sectorDistance(tmpPrefetchPosition, x, y);

                    if (dist <= renderDistance || prefetchDist <= renderDistance)
                        neighbours.push({ idx: levelIdx, dist, prefetchDist });
                }
            }

            neighbours.sort((a, b) => a.prefetchDist - b.prefetchDist || a.dist - b.dist);
            sectorsToLoad.push(...neighbours.map(n => n.idx));

            this.requiredSectors.clear();
            this.requiredSectors.add(originIdx);
            for (const sectorIdx of sectorsToLoad) this.requiredSectors.add(sectorIdx);

            this.decodeWorker?.cancelQueuedSectors(sectorsToLoad, originIdx);

            if (isValidOrigin && !loadedSectorIds.has(originIdx)) {
                this.requestSector(renderManager, originIdx, maxConcurrentDecodes, !isWorldLoading);

                if (!isWorldLoading) return;
            }

            const backgroundLimit = tmpCameraMovement.lengthSq() > 0
                ? Math.max(maxConcurrentDecodes - 1, 1)
                : maxConcurrentDecodes;

            for (let i = 0; i < sectorsToLoad.length; i++) {
                this.requestSector(renderManager, sectorsToLoad[i], backgroundLimit);
            }
        } finally {
            this.isTicking = false;
        }
    }
}

function isHeadBone(name: string) {
    return /^bip01[ _]head$/i.test(name);
}

// system/lineagewarrior.int clip names are case-insensitive against package names.
function applyWeaponType(actor: BaseActor, animations: Record<string, THREE.AnimationClip>, weapon: WeaponType): void {
    actor.setUnrealScriptProperty("CurWeaponType", weapon);
    actor.setWalkingAnimation(findAnimation(animations, (actor.getUnrealScriptProperty("WalkAnimName") as string[])[weapon]));
    actor.setRunningAnimation(findAnimation(animations, (actor.getUnrealScriptProperty("RunAnimName") as string[])[weapon]));
}

function applyCharacterEquipment(renderManager: RenderManager, library: DecodeLibrary, actor: BaseActor, animations: Record<string, THREE.AnimationClip>, updateIdle: boolean): void {
    const weapon = library.pawnEquipment.weaponType;

    applyWeaponType(actor, animations, weapon);
    if (updateIdle) actor.setIdleAnimation(findAnimation(animations, (actor.getUnrealScriptProperty("WaitAnimName") as string[])[weapon]));
    const equipment = actor.findComponent<PawnEquipmentComponent>("pawnEquipment");

    if (equipment) equipment.setLibrary(library);
    else actor.addComponent(new PawnEquipmentComponent(library, renderManager));
}

function findAnimation(animations: Record<string, THREE.AnimationClip>, declared: string): string {
    const match = declared.toLowerCase();
    const name = Object.keys(animations).find(name => name.toLowerCase() === match);

    if (!name) throw new Error(`Character has no '${declared}' animation.`);

    return name;
}

function findNpcIdleAnimation(animations: Record<string, THREE.AnimationClip>, declared: string): string {
    const names = Object.keys(animations);
    const match = declared.toLowerCase();
    const name = names.find(name => name.toLowerCase() === match)
        || names.find(name => /^wait(?:_|$)/i.test(name))
        || names.find(name => /^spwait/i.test(name))
        || names[0];

    if (!name) throw new Error(`NPC has no '${declared}' animation.`);

    return name;
}

function findNpcMovementAnimation(animations: Record<string, THREE.AnimationClip>, movement: string, idle: string): string {
    const names = Object.keys(animations);
    const index = idle.indexOf("_");
    const suffix = index < 0 ? "" : idle.slice(index);
    const match = `${movement}${suffix}`.toLowerCase();

    return names.find(name => name.toLowerCase() === match) || names.find(name => new RegExp(`^${movement}(?:_|$)`, "i").test(name)) || idle;
}

function findNpcDeclaredAnimation(animations: Record<string, THREE.AnimationClip>, declared: string, fallback: string): string {
    if (!declared || declared.toLowerCase() === "none") return fallback;

    return Object.keys(animations).find(name => name.toLowerCase() === declared.toLowerCase()) || fallback;
}

function applyNpcWeapon(library: DecodeLibrary, actor: BaseActor, animations: Record<string, THREE.AnimationClip>, idle: string): void {
    const weaponType = library.pawnEquipment ? library.pawnEquipment.weaponType : library.npcBow ? WeaponType.WT_BOW : WeaponType.WT_HAND; // User::GetAnimType 0x1046a620

    actor.setUnrealScriptProperty("CurWeaponType", weaponType);

    const walk = actor.getUnrealScriptProperty("WalkAnimName") as string[];
    const run = actor.getUnrealScriptProperty("RunAnimName") as string[];
    const swim = actor.getUnrealScriptProperty("SwimAnimName") as string[];
    const swimWait = actor.getUnrealScriptProperty("SwimWaitAnimName") as string[];
    const walking = findNpcDeclaredAnimation(animations, walk && walk[weaponType], findNpcMovementAnimation(animations, "walk", idle)); // APawn::UpdateMovementAnimation 0x105ec4af

    actor.setIdleAnimation(idle);
    actor.setWalkingAnimation(walking);
    actor.setRunningAnimation(findNpcDeclaredAnimation(animations, run && run[weaponType], findNpcMovementAnimation(animations, "run", idle)));
    actor.setSwimmingAnimation(findNpcDeclaredAnimation(animations, swim && swim[weaponType], walking));
    actor.setSwimmingIdleAnimation(findNpcDeclaredAnimation(animations, swimWait && swimWait[weaponType], idle));
}

function shareSkeletons(bodyparts: THREE.SkinnedMesh[]) {
    const host = bodyparts.find(part => part.skeleton.bones.some(bone => isHeadBone(bone.name)));

    if (!host) throw new Error(`Character has no bodypart carrying a head bone to share its skeleton from.`);

    const hosts = [host];

    for (const part of bodyparts) {
        if (part === host) continue;

        const source = hosts.find(mesh => isSameBindPose(mesh, part));

        if (!source) {
            if (!part.skeleton.bones.some(bone => isHeadBone(bone.name))) continue;

            hosts.push(part);
            const skeleton = part.skeleton as LocalSpaceSkeleton;
            let missing: Set<string> = null;
            for (let i = 0; i < host.skeleton.bones.length; i++) { // C3 LinkAnimBonesToMesh 0x10643512 links by name, leaving unmatched bones in the reference pose.
                const name = host.skeleton.bones[i].name;
                if (skeleton.bones[i]?.name === name || skeleton.getBoneByName(name)) continue;

                if (!missing) missing = new Set();
                missing.add(`${name}.position`);
                missing.add(`${name}.quaternion`);
            }
            if (missing) skeleton.unlinkedTracks = { key: [...missing].join("\0"), names: missing };
            continue;
        }

        part.remove(part.skeleton.bones[0]);
        part.bind(source.skeleton, part.bindMatrix);

        (part as any).sharesSkeleton = true;
    }
}

function isSameBindPose(host: THREE.SkinnedMesh, part: THREE.SkinnedMesh): boolean {
    const hostSkeleton = host.skeleton, partSkeleton = part.skeleton;

    if (hostSkeleton.bones.length !== partSkeleton.bones.length) return false;
    if (host.position.distanceTo(part.position) > BIND_POSE_EPSILON) return false;
    if (host.scale.distanceTo(part.scale) > BIND_POSE_EPSILON) return false;
    if (Math.abs(host.quaternion.dot(part.quaternion)) < 1 - BIND_POSE_EPSILON) return false;

    for (let i = 0, len = hostSkeleton.bones.length; i < len; i++) {
        if (hostSkeleton.bones[i].name !== partSkeleton.bones[i].name) return false;

        const hostInverse = hostSkeleton.boneInverses[i].elements, partInverse = partSkeleton.boneInverses[i].elements;

        for (let j = 0; j < 16; j++)
            if (Math.abs(hostInverse[j] - partInverse[j]) > BIND_POSE_EPSILON) return false;
    }

    return true;
}

function attachLooseBoneChains(bodyparts: THREE.SkinnedMesh[]) {
    const host = bodyparts.find(part => part.skeleton.bones.some(bone => isHeadBone(bone.name)));

    if (!host) throw new Error(`Character has no bodypart carrying a head bone to attach its hair to.`);

    const headBone = host.skeleton.bones.find(bone => isHeadBone(bone.name));

    host.updateMatrixWorld(true);

    for (const part of bodyparts) {
        if (part === host || !/(?:^|_)(?:ah|bh)$/i.test(part.name) || part.skeleton.bones.some(bone => isHeadBone(bone.name))) continue;

        const root = part.skeleton.bones[0];

        part.updateMatrixWorld(true);

        tmpAttachMatrix.copy(headBone.matrixWorld).invert().multiply(root.matrixWorld);
        tmpAttachMatrix.decompose(root.position, root.quaternion, root.scale);

        headBone.add(root);

        (part as any).isBoneAttachment = true;
    }
}

function sectorDistance(cameraPosition: THREE.Vector3, x: number, y: number): number {
    const minX = (x - 20) * SECTOR_WORLD_SIZE, maxX = minX + SECTOR_WORLD_SIZE;
    const minY = (y - 18) * SECTOR_WORLD_SIZE, maxY = minY + SECTOR_WORLD_SIZE;

    const dx = Math.max(minX - cameraPosition.x, 0, cameraPosition.x - maxX);
    const dy = Math.max(minY - cameraPosition.y, 0, cameraPosition.y - maxY);

    return Math.sqrt(dx * dx + dy * dy);
}

export default AssetManager;
