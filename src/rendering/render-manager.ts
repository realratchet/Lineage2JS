import SkillLightProbe from "./skill-light-probe";
import { disposeStaticLighting, pollStaticLighting } from "./static-lighting";
import ParticleRefraction, { type RefractionMaterial_T } from "./particle-refraction";
import NameplateDepth from "./nameplate-depth";
import TranslucentRenderList from "./translucent-render-list";
import TerrainDecorationRenderList from "./terrain-decoration-render-list";
import PortalVisibility from "./portal-visibility";
import MeshBounds from "./mesh-bounds";
import BatchAngleVisibility from "./batch-angle-visibility";
import SectorOcclusion from "./sector-occlusion";
import ProgramVariants from "./program-variants";
import { ENetMode_T } from "../assets/unreal/un-level-info";
import { EDrawType_T } from "../assets/unreal/un-aactor";
import "./ue2-conventions";
import { setTerrainTextureUnits } from "../materials/mesh-terrain-material/mesh-terrain-material";
import "../materials/shader-chunks/register-chunks";
import { ColorManagement, WebGLRenderer, LinearSRGBColorSpace, PerspectiveCamera, Vector2, Scene, Mesh, type InstancedBufferGeometry, BoxGeometry, Vector3, Frustum, Matrix4, Object3D, Box3, MeshBasicMaterial, Camera, Color, Sprite, NormalBlending, AnimationClip, CameraHelper, Fog, MathUtils, WebGLRenderTarget, RGBAFormat, LinearFilter, Sphere, Group, Quaternion, DepthTexture, FloatType, WebGLCoordinateSystem } from "three";
import UGlowPass from "./postprocessing/uglow-pass";
import AmbientOcclusion from "./postprocessing/ambient-occlusion";
import type { AmbientOcclusionMode_T } from "../assets/unreal/conf-files/un-conf-system";
import LightShafts from "./postprocessing/light-shafts";
import GLOBAL_UNIFORMS, { getLocalUniforms } from "../materials/global-uniforms";
import Player from "../player";
import type BaseActor from "../base-actor";
import type CollidingMesh from "../objects/colliding-mesh";
import Visualizer, { VisualizerMode, LeafVisualizerDetail, EmitterDebugInfo_T } from "./visualizer";
import L2Environment, { CLIPPING_RANGE_SCALE, FogBlendState, interpolateFogInfoColor, interpolateFogInfoSkyColor, interpolateFogInfoHazeColor, interpolateFogInfoCloudColor, interpolateFogInfoHazeColors } from "./l2-env";
import SkyRenderer from "./sky-renderer";
import Terrain from "../objects/terrain";
import { ColorByte } from "../utils/color-byte";
import EnvInfo from "./env-info";
import AudioManager from "../audio/audio-manager";
import { getMintedSoundUri } from "../assets/sound-uris";
import { retainSharedTextureBuffer } from "../assets/decoders/texture-decoder";
import { setUseTrilinear, setTextureDetail } from "../materials/texture-settings";
import InstancedSpriteBatcher from "../objects/emitters/instanced-sprite-batcher";
import type MovableObject from "../objects/movable-object";
import type AgitStaticMeshActor from "../objects/agit-static-mesh-actor";
import DisplayGammaPass from "./display-gamma";
import ColliderOverlay from "./collider-overlay";
import type PhysicsManager from "../physics/physics-manager";
import LitSkinnedMesh from "../objects/lit-skinned-mesh";
import SkeletalAnimationMixer from "../objects/skeletal-animation-mixer";
import LocalSpaceSkeleton from "../objects/local-space-skeleton";
import type GroundPickup from "../objects/ground-pickup";
import ShadowProjector, { isInShadowRange, SHADOW_RANGE } from "../objects/shadow-projector";
import ProjectorRenderer from "./projector-renderer";
import PawnCrowd from "../objects/pawn-crowd";
import boneAtlas from "../objects/bone-atlas";
import type PawnMesh from "../objects/pawn-mesh";
import type DynamicLight from "../objects/dynamic-light";
import { ALPHA_CORE_REF, NUM_ACTOR_LIGHTS, usesAlphaCore, type default as MeshStaticMaterial } from "../materials/mesh-static-material/mesh-static-material";
import type { ZoneObject, SectorObject, FogInfoObject } from "../objects/zone-object";
import { sortTerrainDecorations, type default as TerrainDecoration } from "../objects/terrain-decoration";
import { IEngineComponent, IObject } from "../game/components";
import type GameManager from "../game/game-manager";
import type UIManager from "../game/ui-manager";
import type InputManager from "../game/input-manager";
import type WaterEffectsComponent from "../physics/components/water-effects-component";
import EffectLifetimeComponent from "./components/effect-lifetime-component";
import PawnRenderableComponent from "./components/pawn-renderable-component";
import type ActorMeshComponent from "./components/actor-mesh-component";
import type { ScriptComponent } from "../game/script-component";
import type AnimationComponent from "../objects/components/animation-component";
import type NpcLifecycleComponent from "../objects/components/npc-lifecycle-component";
import { getProperty, setProperty, unregisterLevelActor, type ScriptHost_T, type ScriptValue_T } from "../ue-script/vm";
import ActorOwnershipComponent from "../objects/components/actor-ownership-component";
import { setScriptObjectProperty } from "../objects/actor-properties";
import type PawnAttackComponent from "../objects/components/pawn-attack-component";
import type SkillVisualEffect from "@l2js/engine/skills/skill-visual-effect";
import NPawnLightComponent from "./components/pawn-light-component";
import AmbientSoundComponent from "../audio/components/ambient-sound-component";
import type HairSimulationComponent from "../objects/components/hair-simulation-component";
import type { INpcDefinition, INpcEquipment } from "@l2js/engine/contracts/pawn";
import type { IAnimationViewShakeNotifyDecodeInfo, IAnimationScreenFadeNotifyDecodeInfo } from "@l2js/engine/contracts/anim-notify";
import Radar from "./radar";
import OverHeadAlarm from "./over-head-alarm";
import WideScreenBars from "./wide-screen-bars";
import QuestArrow from "./quest-arrow";
import ViewportWindow from "./viewport-window";
import type PawnFishingComponent from "../objects/components/pawn-fishing-component";

const MIN_SCREEN_FADE_ALPHA = Math.fround(0.0001);
const MIN_ACTOR_DELTA = Math.fround(0.0005);
const MAX_ACTOR_DELTA = Math.fround(0.4);

export type HTMLViewportElement_T = HTMLDivElement;

// const tmpBox = new Box3();
const tmpShaderCompileGroup = new Scene();
const tmpShaderCompileFog = new Fog(0);
const tmpCamDir = new Vector3();
const tmpSize = new Vector2();
const tmpFarPoint = new Vector3();
const tmpPawnWorldPos = new Vector3();
const tmpPawnViewOrigin = new Vector3();
const tmpAudioViewOrigin = new Vector3();
const tmpAudioListenerOrigin = new Vector3();
const tmpPawnSunAmbient = new ColorByte();
const arrSectorIndex: [number, number] = [0, 0];
const arrPawnLights: DynamicLight[] = [];
const arrLightingObjects: THREE.Object3D[] = [];
const arrPawnEffects: Object3D[] = [];
const tmpShadowDirection = new Vector3(0, 0, -1);
const arrShadowCasters: THREE.Object3D[] = [];
const tmpViewShakePosition = new Vector3();
const tmpViewShakeQuaternion = new Quaternion();
const tmpViewShakeDirection = new Vector3();
const tmpL2EventPosition = new Vector3();
const tmpBillboardUp = new Vector3();
const tmpBillboardFront = new Vector3();
const tmpBillboardRight = new Vector3();
const tmpEmitterOrigin = new Vector3();
const tmpViewMatrix = new Matrix4();
const tmpViewSphere = new Sphere();
const arrBSPGroups: Object3D[] = [];
const arrBSPIntersections: THREE.Intersection[] = [];
const tmpColorByte = new ColorByte();
const tmpHardwareSun = { color: new Color(), attenuation: new Vector2(), cone: 0 };
const tmpColorByte_2 = new ColorByte();
const tmpColorByte_3 = new ColorByte();
const tmpColorByte_4 = new ColorByte();
const tmpColorByte_5 = new ColorByte();

const DEFAULT_FAR = 65536; // Core.dll FAR_CLIPPING_PLANE 0x101cff8c.
const SECTOR_FADE_MS = 1000;
const DEFAULT_CLEAR_COLOR = 0x0c0c0c;
const DEFAULT_HORIZONTAL_FOV = 60; // Matches user.ini DefaultFOV/DesiredFOV (was 90 from l2.ini)

type ViewShakeState_T = {
    type: IAnimationViewShakeNotifyDecodeInfo["shakeType"];
    direction: Vector3;
    remainingTime: number;
    target: number;
    savedTarget: number;
    phase: number;
    rate: number;
    repeats: number;
    countLimit: number;
    requiresRotationFrequency: boolean;
    requiresPositionFrequency: boolean;
    requiresRotationScale: boolean;
};
const PAWN_LIGHTING_MOVE_DISTANCE_SQ = 144;

type PawnLightingState_T = {
    position: Vector3,
    lightingPosition: Vector3,
    lightingRootPosition: Vector3,
    lightingRadius: number,
    sector: SectorObject | null,
    lightingSector: SectorObject | null,
    leafIndex: number | null,
    lightingLeafIndex: number | null,
    lightingSpecialLit: boolean,
    zoneIndex: number | null,
    lightingZoneIndex: number | null,
    envVersion: number,
    ambientZoneVersion: number,
    pawnLightVersion: number,
    skillLightVersion: number,
    ambientR: number,
    ambientG: number,
    ambientB: number,
    lights: DynamicLight[]
};
type Disposable_T = { dispose(): void };
const SWITCH_SKILL_LIGHTS = 1;

type SwitchedMaterial_T = THREE.ShaderMaterial & { shaderSwitches?: number, isStaticMeshMaterial?: boolean, isTerrainMaterial?: boolean };
type SectorMaterialBinding_T = { object: THREE.Mesh, material: THREE.Material, materialIndex: number, textureQueue: THREE.Texture[], program?: { isReady(): boolean }, shadowPrograms?: { isReady(): boolean }[] };
type SectorWarmup_T = {
    sector: SectorObject,
    root: THREE.Object3D,
    materialQueue: SectorMaterialBinding_T[],
    warmedTextures: Set<THREE.Texture>,
    lightingQueue: any[],
    fallbackMaterials: Set<THREE.Material>,
    releaseEmitters: boolean
};

const frozenUpdateMatrixWorld = function () { };

function resetDynamicActorFilter(pawn: BaseActor): boolean {
    const script = pawn.findComponent<ScriptComponent>("script");

    if (!script || !script.getVM().isA(pawn, "Pawn")) return false;
    // RenderLevel 0x1064ee01; ProcessLeaf 0x1064b0e0 / 0x1064b44d.
    if (getProperty(pawn, "DrawType") === EDrawType_T.DT_Mesh && !getProperty(pawn, "bIgnoredRange"))
        setProperty(pawn, "bDynamicActorFilterState", false);
    return true;
}

function updateEmitterRenderState(scene: Object3D, emitters: ReadonlySet<any>): void {
    for (const emitter of emitters)
        for (let node = emitter; node; node = node.parent) {
            if (!node.visible) break;
            if (node === scene) {
                emitter.onRender();
                break;
            }
        }
}

function unfreezeAncestors(node: THREE.Object3D): void {
    for (let n = node.parent; n; n = n.parent)
        if (n.updateMatrixWorld === frozenUpdateMatrixWorld)
            n.updateMatrixWorld = Object3D.prototype.updateMatrixWorld;
}

function findVisibleMaterialBinding(bindings: SectorMaterialBinding_T[], cacheVisibleMaterials: WeakMap<THREE.Mesh, Set<number>>, visibleOnly = true): number {
    for (let i = bindings.length - 1; i >= 0; i--) {
        const binding = bindings[i];
        if (binding.program && !binding.program.isReady()) continue;
        if (!visibleOnly) return i;
        if (!binding.object.visible) continue;
        if (binding.materialIndex < 0) return i;

        let visibleMaterials = cacheVisibleMaterials.get(binding.object);

        if (!visibleMaterials) {
            visibleMaterials = new Set(binding.object.geometry.groups.map(group => group.materialIndex));
            cacheVisibleMaterials.set(binding.object, visibleMaterials);
        }

        if (visibleMaterials.has(binding.materialIndex)) return i;
    }

    return -1;
}

function freezeStaticSubtree(node: THREE.Object3D): boolean {
    if ((node as any).isMovableObject) {
        (node as MovableObject).freezeMover();
        return false;
    }

    if ((node as any).isRotatingObject) return false;

    node.matrixAutoUpdate = false;

    if ((node as any).particlePool) return false;

    let allChildrenFrozen = true;

    for (const child of node.children)
        if (!freezeStaticSubtree(child)) allChildrenFrozen = false;

    if (allChildrenFrozen) node.updateMatrixWorld = frozenUpdateMatrixWorld;

    return allChildrenFrozen;
}

function checkViewShake(state: ViewShakeState_T): void {
    const crossed = state.target > 0 ? state.phase >= state.target : state.phase <= state.target;

    if (!crossed) return;

    state.phase = state.target;

    if (state.repeats <= 1) {
        state.target = 0;
        state.phase = 0;
        state.rate = 0;
        return;
    }

    if (state.target <= 0) state.target *= -1;
    else switch (state.type) {
        case "damage": state.target *= 1 / (state.countLimit - state.repeats) - 1; break;
        case "down": state.target *= 1 / state.repeats - 1; break;
        case "up":
        case "upDown": state.target *= -1.1; break;
    }

    state.repeats -= 1;
    state.rate *= -1;
}

function updateViewShake(state: ViewShakeState_T, deltaTime: number): boolean {
    if (deltaTime === 0 || state.remainingTime === 0) return false;

    state.remainingTime -= deltaTime;

    if (state.remainingTime <= 0.0001) return false;

    // FNViewShake::Update (0x7bf7e9..0x7bf893) rejects zero vector channels with zero scalar rates.
    if ((state.requiresRotationFrequency && state.rate === 0) || (state.requiresPositionFrequency && state.repeats === 0) || (state.requiresRotationScale && state.target === 0)) return false;

    if (state.rate !== 0) {
        state.phase = (Math.trunc(state.phase) + Math.trunc(deltaTime * state.rate)) & 0xffff;
        // FNViewShake::Update 0x7bf8d4..0x7bf8ed retains exactly 32768; only greater values wrap.
        if (state.phase > 0x8000) state.phase -= 0x10000;

        if (state.type === "upDown" && state.target > state.savedTarget) {
            // FNViewShake::Update 0x7bf922..0x7bf956: VST_UPDOWN becomes VST_DOWN at the saved threshold.
            state.type = "down";
            state.target = state.savedTarget;
            state.countLimit = Math.trunc(state.repeats + 2);
        }

        if (state.type === "damage" || state.type === "up" || state.type === "down" || state.type === "upDown") checkViewShake(state);
    }

    return true;
}

export class RenderManager implements IEngineComponent<GameManager> {
    public readonly renderer: THREE.WebGLRenderer;
    protected readonly programVariants: ProgramVariants;
    public readonly viewport: HTMLViewportElement_T;
    public getDomElement() { return this.renderer.domElement; }
    public readonly camera = new PerspectiveCamera(DEFAULT_HORIZONTAL_FOV, 1, 0.1, DEFAULT_FAR);
    protected horizontalFov = DEFAULT_HORIZONTAL_FOV;
    protected fovMaxAspect = Infinity;
    public readonly cameraTarget = new Vector3(-87086.51708877791, 239936.94718888338, -3685.930229617832);
    public readonly scene = new Scene();
    public readonly nameplateScene = new Scene();
    protected readonly translucentRenderList = new TranslucentRenderList();
    protected readonly cacheSectorResources = new WeakMap<THREE.Object3D, Set<Disposable_T>>();
    protected readonly arrAlphaCores: any[] = [];
    protected alphaCoreCount = 0;
    protected worldCamera: Camera = null;
    public readonly objectGroup = new Object3D();
    public readonly lastSize = new Vector2();
    public needsUpdate: boolean = true;
    public isPersistentRendering: boolean = true;
    public keepMinFrameRate: boolean = false; // GL2KeepMinFrameRate.
    public readonly mixer = new SkeletalAnimationMixer(this.scene);
    public readonly skyRenderer = new SkyRenderer();

    protected readonly uGlowPass = new UGlowPass();
    protected postProcessType = 0;
    protected postProcessPending = false;
    protected readonly ambientOcclusion = new AmbientOcclusion();
    protected ambientOcclusionMode: AmbientOcclusionMode_T = "off";
    protected ambientOcclusionCanReuseDepth = false;
    protected readonly lightShafts = new LightShafts();
    protected lightShaftsShareAmbientOcclusionDepth = false;
    protected lightShaftsCanReuseDepth = false;
    protected lightShaftsEnabled = false;
    protected lightShaftStrength = 0;
    protected mainRenderTarget: WebGLRenderTarget;
    protected displayGammaPass: DisplayGammaPass;
    protected displayGammaEnabled: boolean = false;
    protected displayGamma = 0;

    public bspHelperCamera: PerspectiveCamera | null = null;
    public bspHelperCameraHelper: CameraHelper | null = null;
    public bspHelperActive: boolean = false;
    protected usePawnCullingCamera = false;
    public frustumCullingEnabled: boolean = true;
    public readonly visualizer: Visualizer;
    public readonly radar = new Radar();
    public readonly overHeadAlarm = new OverHeadAlarm();
    protected readonly wideScreenBars = new WideScreenBars();
    protected readonly fogBlend = new FogBlendState();
    protected shaderSwitches = 0;
    protected fogSource: L2Environment | ZoneObject | FogInfoObject | null = null;
    protected readonly skyColors: ColorByte[] = [];
    protected readonly prevSkyColors: ColorByte[] = [];
    public readonly questArrow = new QuestArrow(this);
    protected viewportWindow: ViewportWindow = null;
    protected viewportSceneCanvas: HTMLCanvasElement = null;
    protected readonly manuallyHiddenEmitterUuids: Set<string> = new Set();
    protected readonly particleBatcher = new InstancedSpriteBatcher();
    protected readonly pawnCrowd: PawnCrowd;
    protected readonly visibleWorldBatchEmitters: any[] = [];
    protected lastObjectUpdateTime = -1;
    protected readonly arrViewportBatchEmitters: any[] = [];
    protected readonly particleRefraction = new ParticleRefraction();
    protected readonly nameplateDepth: NameplateDepth;
    protected readonly neighborVisibilitySectors: SectorObject[] = [];
    protected neighborVisibilityCursor = 0;
    protected sectorFadeTime = 0;
    protected isCameraCut = false;
    protected readonly deferredMixerOperations: (() => void)[] = [];
    protected readonly pawnRenderables = new Set<PawnRenderableComponent>();
    protected pawnRange: number = null;
    protected pawnLimit = 10000;
    protected readonly arrVisiblePawns: PawnRenderableComponent[] = [];
    protected readonly largeShadowCasters = new Set<BaseActor>();
    protected pawnShadow = true;
    protected pawnRelightDistanceSq = 0; // retail relights on any root bone movement
    protected pawnShadowLimited = false;
    protected pawnShadowFrameTime = 1000 / 60;
    protected pawnShadowLowFrameRateTime = 0;
    protected pawnShadowRecoveryTime = 0;
    protected pawnShadowLastTickTime = 0;
    public readonly skillLightProbe = new SkillLightProbe();
    protected readonly skillLightFocus = new Vector3();
    protected sortTransparent = true;
    protected staticMeshLod = false;
    protected renderDeco = true;
    protected readonly pawnFishing = new Set<PawnFishingComponent>();
    protected readonly actorMeshes = new Set<ActorMeshComponent>();
    protected readonly pickups = new Set<GroundPickup>();
    protected readonly transientResources = new WeakMap<Object3D, Set<Disposable_T>>();
    protected readonly retainedSkillVisuals = new Map<SkillVisualEffect, { effects: Object3D[], caster: BaseActor }>();
    protected readonly hairSimulations = new Set<HairSimulationComponent>();
    protected isUpdatingMixer = false;
    protected pawnLightingStates = new WeakMap<THREE.Object3D, PawnLightingState_T>();

    protected environment: L2Environment;
    protected activeFogId: string | null = null;

    protected readonly sectors = new Map<number, Map<number, SectorObject>>();
    protected level: SectorObject = null;
    protected levelTimeSeconds = 0;
    protected readonly arrLoadedSectors: SectorObject[] = [];
    protected readonly arrSceneSectors: SectorObject[] = [];

    protected readonly pendingSectorWarmups: SectorWarmup_T[] = [];
    protected readonly pendingShaderCompiles = new Set<THREE.Object3D>();

    // deferred shader link/compile error reporting, see processShaderDiagnostics
    protected readonly pendingShaderChecks: any[] = [];
    protected readonly seenPrograms = new WeakSet<object>();
    protected parallelShaderCompileExt: any = undefined; // resolved lazily, null if unsupported
    protected isRendering = false;
    protected isRenderingFrame = false;
    protected readonly lastListenerPos = new Vector3(Infinity, Infinity, Infinity);
    protected readonly lastListenerQuat = new Quaternion(0, 0, 0, 0);
    protected pixelRatio: number = global.devicePixelRatio;
    protected readonly frustum = new Frustum();
    protected readonly lastProjectionScreenMatrix = new Matrix4();
    protected readonly viewShakeStates: ViewShakeState_T[] = [];
    protected readonly arrL2EventActors: { actor: Object3D & ScriptHost_T, sector: SectorObject }[] = [];
    protected viewShakeDelta = 1 / 60;
    protected readonly screenFadeElement = document.createElement("div");
    protected screenFadeStartedAt = -1;
    protected screenFadeOutDuration = 0;
    protected screenBlackOutDuration = 0;
    protected screenFadeInDuration = 0;
    protected screenFadeColorAlpha = 1;
    protected screenFadeDone: () => void = null;
    protected screenFadeElapsed = 0;
    protected screenFadeLastTime = 0;
    protected manPhysics: PhysicsManager = null;
    protected manUI: UIManager = null;
    protected manInput: InputManager = null;

    public player = new Player(this);
    public getWaterEffects(): WaterEffectsComponent { return this.player.getComponent<WaterEffectsComponent>("waterEffects"); }

    public setPlayer(player: Player): void {
        this.getWaterEffects().underWaterEffect.removeFromParent();
        this.player.deleteLandmark();
        this.player = player;
        this.manGame.getComponent("asset").playerController.setPawn(player);
        this.scene.add(this.getWaterEffects().underWaterEffect);
    }
    protected readonly shadowProjector = new ShadowProjector();
    protected readonly projectorRenderer = new ProjectorRenderer(this.shadowProjector);
    protected readonly meshBounds = new MeshBounds(this.shadowProjector);
    protected readonly terrainDecorationRenderList = new TerrainDecorationRenderList(this.meshBounds);
    protected readonly portalVisibility = new PortalVisibility(this.meshBounds);
    protected readonly batchAngleVisibility = new BatchAngleVisibility(this.meshBounds);
    protected readonly sectorOcclusion: SectorOcclusion;
    protected readonly colliderOverlay = new ColliderOverlay();
    protected showColliders = false;

    protected readonly sun: THREE.Mesh;
    protected readonly sunCam: THREE.Camera;

    public getPhysicsManager(): PhysicsManager { return this.manPhysics || (this.manPhysics = this.manGame.getComponent("physics")); }
    public getInputManager(): InputManager { return this.manInput || (this.manInput = this.manGame.getComponent("input")); }
    protected sectorBounds = new Array<THREE.Box3>();
    protected currentSectorIndex: THREE.Vector2 | null = null;
    public readonly globalSky = new Group();
    public readonly audioManager: AudioManager = new AudioManager();
    protected activeMusicId: number = -1;
    protected isZoneMusicEnabled = true;

    protected manGame: GameManager;
    public setParent(parent: GameManager): this {
        this.manGame = parent;
        this.manUI = parent.getComponent("ui");

        return this;
    }
    public getParent(): GameManager { return this.manGame; }

    public constructor(viewport: HTMLViewportElement_T) {
        this.viewport = viewport;
        ColorManagement.enabled = false;
        try {
            const canvas = document.createElement("canvas");
            canvas.style.display = "block";
            const context = canvas.getContext("webgl2", { antialias: false, stencil: true, preserveDrawingBuffer: true, premultipliedAlpha: false, alpha: true });
            if (!context) throw new Error(`WebGL2 context is unavailable`);
            const reversedDepthBuffer = !!context.getExtension("EXT_clip_control");
            this.renderer = new WebGLRenderer({
                canvas,
                context,
                antialias: false,
                preserveDrawingBuffer: true,
                premultipliedAlpha: false,
                reversedDepthBuffer,
                logarithmicDepthBuffer: !reversedDepthBuffer,
                alpha: true,
            });
        } catch (error) {
            document.body.dataset.gpuUnavailable = "";
            throw error;
        }

        this.programVariants = new ProgramVariants(this.renderer);
        (this.camera as any)._reversedDepth = this.renderer.capabilities.reversedDepthBuffer;
        this.camera.updateProjectionMatrix();
        const render = this.renderer.render;
        this.pawnCrowd = new PawnCrowd(this.renderer);
        this.renderer.render = (scene, camera) => {
            setReversedDepth(this.renderer, camera.reversedDepth);
            this.shaderSwitches = this.skillLightProbe.mode === "all" ? SWITCH_SKILL_LIGHTS : 0;
            if (scene !== this.scene) {
                render.call(this.renderer, scene, camera);
                return;
            }

            this.worldCamera = camera;
            this.pawnCrowd.begin();
            try {
                this.projectorRenderer.prepare(this.arrSceneSectors, this.scene);
                render.call(this.renderer, scene, camera);
            } finally {
                this.projectorRenderer.finish();
            }
        };
        this.nameplateDepth = new NameplateDepth(this.renderer);
        this.ambientOcclusion.item.object.onBeforeRender = (renderer, scene, camera) => {
            if (renderer.getRenderTarget() !== this.displayGammaPass.getTarget()) return;

            const depth = this.nameplateDepth.captureWorldDepth(this.ambientOcclusionCanReuseDepth);
            if (this.ambientOcclusionMode !== "off") this.ambientOcclusion.render(renderer, scene as Scene, camera as PerspectiveCamera, depth, this.ambientOcclusionMode);
            if (this.lightShaftsShareAmbientOcclusionDepth) this.lightShafts.render(renderer, scene as Scene, camera as PerspectiveCamera, depth, this.lightShaftStrength);
        };
        this.lightShafts.item.object.onBeforeRender = (renderer, scene, camera) => {
            if (renderer.getRenderTarget() !== this.displayGammaPass.getTarget()) return;

            const depth = this.nameplateDepth.captureWorldDepth(this.lightShaftsCanReuseDepth);
            this.lightShafts.render(renderer, scene as Scene, camera as PerspectiveCamera, depth, this.lightShaftStrength);
        };
        this.sectorOcclusion = new SectorOcclusion(this.renderer, this.meshBounds);
        this.renderer.domElement.addEventListener("webglcontextrestored", () => {
            this.projectorRenderer.resetUploads();
            this.uGlowPass.resetExposure();
            this.displayGammaPass.resetHDRSamples();
            for (const job of this.pendingSectorWarmups)
                for (const binding of job.materialQueue) binding.program = null;
        });
        this.setBatchAngleCulling(5);
        this.setPortalCulling(true);
        const renderBufferDirect = this.renderer.renderBufferDirect;
        this.renderer.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
            if (group && group.count === 0) return;
            if ((object as PawnMesh).isPawnMesh) {
                if (scene === this.scene && this.pawnCrowd.accept(object as PawnMesh, material.transparent)) return;
                if (!boneAtlas.upload(this.renderer)) return;
            } else if (scene === this.scene &&
                (object as LitSkinnedMesh).isLitSkinnedMesh &&
                (object as LitSkinnedMesh).actorRenderable &&
                this.pawnCrowd.acceptPart(object as LitSkinnedMesh, material as MeshStaticMaterial, group)) return;

            if (!(object as PawnMesh).isPawnMesh && (object as LitSkinnedMesh).skeleton && ((object as LitSkinnedMesh).skeleton as LocalSpaceSkeleton).isAtlasPacked)
                ((object as LitSkinnedMesh).skeleton as LocalSpaceSkeleton).resolveMatrices();

            this.applyShaderSwitches(material);
            if (scene === this.scene || scene === this.nameplateScene) this.nameplateDepth.beforeRender(material, object); // a fading pawn in the shadow pass made it copy the 256x256 shadow depth
            if ((material as RefractionMaterial_T).refractionMask && scene === this.scene) {
                if ((geometry as InstancedBufferGeometry).instanceCount === 0) return;
                const refract = material as RefractionMaterial_T;
                this.particleRefraction.prepare(this.renderer, scene, camera, refract);
                try {
                    renderBufferDirect.call(this.renderer, camera, scene, geometry, material, object, group);
                } finally {
                    refract.uniforms.refractionScene.value = null;
                }
            } else renderBufferDirect.call(this.renderer, camera, scene, geometry, material, object, group);
            if (scene === this.scene && material.transparent && (object as LitSkinnedMesh).isLitSkinnedMesh)
                this.nameplateDepth.drawHairDepth(renderBufferDirect, camera, this.scene, geometry, material, object as LitSkinnedMesh, group);
            this.sectorOcclusion.afterRender(camera, scene, geometry, material, object, group);
        };

        const dispose = this.renderer.dispose;
        this.renderer.dispose = () => {
            this.skillLightProbe.dispose();
            this.particleBatcher.dispose();
            this.pawnCrowd.dispose();
            this.projectorRenderer.dispose();
            disposeStaticLighting(this.renderer);
            this.nameplateDepth.dispose();
            this.ambientOcclusion.dispose();
            this.lightShafts.dispose();
            this.skyRenderer.disposeSunFlare();
            this.uGlowPass.dispose();
            this.mainRenderTarget.dispose();
            this.particleRefraction.dispose();
            this.sectorOcclusion.dispose();
            dispose.call(this.renderer);
        };

        this.renderer.outputColorSpace = LinearSRGBColorSpace;
        this.renderer.setOpaqueSort((a, b) => {
            const programA = (this.renderer.properties.get(a.material) as { currentProgram?: { id: number } }).currentProgram?.id ?? -1;
            const programB = (this.renderer.properties.get(b.material) as { currentProgram?: { id: number } }).currentProgram?.id ?? -1;

            return a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || programA - programB || a.material.id - b.material.id || a.materialVariant - b.materialVariant || a.z - b.z || a.id - b.id;
        });
        this.renderer.setTransparentSort((a, b) => {
            const nameA = !!(a.object as any).isNameplate, nameB = !!(b.object as any).isNameplate;
            if (nameA !== nameB) return nameA ? 1 : -1;

            return a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || b.z - a.z || a.id - b.id;
        });
        const worldList = this.renderer.renderLists.get(this.scene, 0), sortWorldList = worldList.sort;
        const arrDeferredOpaque: typeof worldList.opaque = [];
        worldList.sort = (opaque, transparent) => {
            (sortWorldList as (a: typeof opaque, b: typeof transparent) => void)(opaque, transparent);
            // Engine 0x1065238d draws opaque actors before the translucent world list.
            let count = 0, coreCount = 0;
            for (const item of worldList.transparent) {
                const material = item.material as MeshStaticMaterial;
                if (!material.isStaticMeshMaterial) continue;
                if ((item.object as TerrainDecoration).isTerrainDecoration ? ALPHA_CORE_REF.value <= 0 || !material.transparent || material.blending !== NormalBlending : !(item.object as CollidingMesh).isStaticMeshActor || !usesAlphaCore(material)) continue;

                const core = this.arrAlphaCores[coreCount] || (this.arrAlphaCores[coreCount] = {});
                Object.assign(core, item);
                core.material = material.getAlphaCore();
                item.material = material.getAlphaFringe();
                let index = coreCount++;
                while (index && this.arrAlphaCores[index - 1].material.id > core.material.id) {
                    this.arrAlphaCores[index] = this.arrAlphaCores[index - 1];
                    index--;
                }
                this.arrAlphaCores[index] = core;
            }
            for (let i = 0; i < coreCount; i++) worldList.opaque.push(this.arrAlphaCores[i]);
            for (let i = coreCount; i < this.alphaCoreCount; i++) {
                const core = this.arrAlphaCores[i];
                core.object = core.geometry = core.material = core.group = null;
            }
            this.alphaCoreCount = coreCount;
            for (const item of worldList.transparent) {
                const actor = (item.object as LitSkinnedMesh).actorRenderable;
                if (actor && actor.isOpaque() && item.material.blending === NormalBlending && item.material.depthWrite) worldList.opaque.push(item);
                else worldList.transparent[count++] = item;
            }
            worldList.transparent.length = count;
            if (this.sortTransparent) this.translucentRenderList.sort(worldList.transparent, this.worldCamera, this.arrSceneSectors);
            if (this.portalVisibility.enabled || this.batchAngleVisibility.angle > 0) {
                const camera = this.worldCamera === this.camera && this.bspHelperCamera && this.bspHelperActive ? this.bspHelperCamera : this.worldCamera;
                const sector = this.getSector(camera.position);
                if (this.portalVisibility.prepare(camera, sector)) {
                    this.portalVisibility.filter(worldList.opaque, sector);
                    this.portalVisibility.filter(worldList.transmissive, sector);
                    this.portalVisibility.filter(worldList.transparent, sector);
                }
                if (this.batchAngleVisibility.prepare(camera)) {
                    this.batchAngleVisibility.filter(worldList.opaque, camera);
                    this.batchAngleVisibility.filter(worldList.transmissive, camera);
                    this.batchAngleVisibility.filter(worldList.transparent, camera);
                }
            }
            this.terrainDecorationRenderList.sort(worldList.transparent, this.sortTransparent ? this.worldCamera as PerspectiveCamera : null);
            this.sectorOcclusion.sort(worldList.opaque);
            if ((this.ambientOcclusionMode !== "off" || this.lightShaftStrength) && this.worldCamera === this.camera && this.renderer.getRenderTarget() === this.displayGammaPass.getTarget()) {
                const items = worldList.opaque;
                let ambientOcclusionIndex = -1;
                this.lightShaftsShareAmbientOcclusionDepth = false;
                if (this.ambientOcclusionMode !== "off") {
                    let index = 0;
                    for (const item of items) {
                        if (isAmbientOcclusionStatic(item.object)) items[index++] = item;
                        else arrDeferredOpaque.push(item);
                    }
                    if (index > 0) {
                        ambientOcclusionIndex = index;
                        this.ambientOcclusionCanReuseDepth = arrDeferredOpaque.length === 0;
                        this.ambientOcclusion.item.object.layers.mask = this.worldCamera.layers.mask;
                        items[index++] = this.ambientOcclusion.item as typeof items[number];
                    }
                    for (const item of arrDeferredOpaque) items[index++] = item;
                    arrDeferredOpaque.length = 0;
                }
                if (!this.lightShaftStrength) return;

                let index = items.length;
                while (index > 0) {
                    const { material, object } = items[index - 1];
                    if (!material.transparent || !material.depthWrite || material.blending !== NormalBlending || !(object as LitSkinnedMesh).actorRenderable) break;
                    index--;
                }

                if (ambientOcclusionIndex >= 0 && index === ambientOcclusionIndex + 1) {
                    this.lightShaftsShareAmbientOcclusionDepth = true;
                    return;
                }

                this.lightShaftsCanReuseDepth = index === items.length;
                this.lightShafts.item.object.layers.mask = this.worldCamera.layers.mask;
                for (let i = items.length; i > index; i--) items[i] = items[i - 1];
                items[index] = this.lightShafts.item as typeof items[number];
            }
        };
        this.renderer.info.autoReset = false;
        this.renderer.debug.checkShaderErrors = false; // profiled at ~90ms/sector; processShaderDiagnostics polls KHR_parallel_shader_compile instead

        this.mainRenderTarget = new WebGLRenderTarget(256, 256, {
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            format: RGBAFormat,
            stencilBuffer: false
        });
        this.mainRenderTarget.texture.name = "RenderManager.mainTarget";
        if (this.camera.reversedDepth) this.mainRenderTarget.depthTexture = new DepthTexture(256, 256, FloatType);

        this.displayGammaPass = new DisplayGammaPass(256, 256, this.renderer.capabilities.isWebGL2 ? 4 : 0, this.camera.reversedDepth);
        setTerrainTextureUnits(this.renderer.capabilities.maxTextures);

        this.renderer.autoClear = false;

        this.renderer.setClearColor(DEFAULT_CLEAR_COLOR);
        this.camera.up.set(0, 0, 1);
        this.camera.position.set(0, 15, 5);
        this.camera.lookAt(0, 0, 0);
        const box = new Mesh(new BoxGeometry());
        this.scene.add(box);
        this.queueShaderCompile(box);
        this.scene.matrixAutoUpdate = false;
        this.objectGroup.matrixAutoUpdate = false;

        this.objectGroup.name = "SectorGroup"
        this.scene.add(this.objectGroup);
        this.scene.add(this.pawnCrowd);
        this.scene.add(this.colliderOverlay);
        this.scene.add(this.getWaterEffects().underWaterEffect);
        this.objectGroup.add(this.particleBatcher.root);
        this.mixer.addEventListener("finished", (event: any) => {
            let object = event.action.getRoot() as Object3D;

            while (object && !(object as any).isActor) object = object.parent;
            if (object) (object as BaseActor).onAnimationFinished(event.action);
        });

        this.visualizer = new Visualizer(this.scene);
        this.wireEmitterVisibilityHandlers();
        this.wireAudioMuteHandlers();

        // lightmapped water
        // this.camera.position.set(2187.089541437192, -1232.1649850535432, 110751.03244741965);
        // this.cameraTarget.set(2183.2765321590364, -3123.9848865795666, 111582.45872830588);


        // // tower planes
        // this.camera.position.set(16317.62354947573, -11492.261077168214, 114151.68197851974);
        // this.cameraTarget.set(17908.226612501945, -11639.21923814191, 114223.45684942426);

        // blinking roof
        // this.camera.position.set(20532.18926265955, -11863.06999059111, 117553.43156512016);
        // this.cameraTarget.set(20532.191127608294, -9998.087698878093, 117553.4315763069);

        // rotating crystal
        // this.camera.position.set(12503.665976183796, -1081.0665384462375, 116917.6052756099);
        // this.cameraTarget.set(11939.418010659865, -1153.9097602263002, 116384.32683375604);

        // this.camera.position.set(10484.144790506707, -597.9622026194365, 114224.52489243896);
        // this.cameraTarget.set(17301.599545134217, -3594.4818114739037, 114022.41226029034);

        // // elven ruins colon
        // this.camera.position.set(-113512.77219040602, 235526.6777673793, -3451.3266495528937);
        // this.cameraTarget.set(-113585.56931966537, 235592.2972700526, -3471.192671814631);

        // // elven ruins light fixture with two lights
        // this.camera.position.set(-114663.6589876172, -3794.0658040717663, 235906.27471226442);
        // this.cameraTarget.set(-114748.37491935505, -3810.9831230352693, 235855.90592005264);

        // // tower ceiling fixture (too red)
        // this.camera.position.set(17589.39507123414, -5841.085927319365, 116621.38351101281);
        // this.cameraTarget.set(17611.91280729978, -5819.704399240179, 116526.32678153258);

        // tower outside
        this.camera.position.set(13202.948810614555, 114479.97315173852, -3573.003864493672);
        this.cameraTarget.set(13298.353862721668, 114463.56670278899, -3547.92988464792);

        // // cruma doors
        // this.camera.position.set(17635.92785265722, 110567.1123199521, -6404.763840433224);
        // this.cameraTarget.set(17642.91796377946, 110666.86770886739, -6404.736843065529);

        // // execution grounds necropolis
        // this.camera.position.set(39685.67263674792, -2453.9874334636006, 145466.98825143554);
        // this.cameraTarget.set(39689.71781138217, -2528.306592105407, 145400.2027798047);

        // // cruma top
        // this.camera.position.set(17493.974642555284, 20660.858986037056, 112602.20721151105);
        // this.cameraTarget.set(17494.774633985846, 20560.86218601999, 112602.20697106984);

        // // talking island
        // this.camera.position.set(-94565.5599208028, 241247.1267543205, -2757.6753131407077);
        // this.cameraTarget.set(-94641.92540931691, 241183.01219001279, -2765.2670723330143);

        // // cruma colons
        // this.camera.position.set(15177.670008783623, -1250.655953785669, 110435.92329177055);
        // this.cameraTarget.set(15196.267093016691, -1310.1615119775258, 110520.73820444682);

        // // ti - should have terrain light
        // this.camera.position.set(-82762.45963652806, -3191.734390136169, 243599.79809435847);
        // this.cameraTarget.set(-82695.39500085678, -3262.698174694781, 243530.66588287643);

        // // world origin
        // this.camera.position.set(20, 20, 20);
        // this.cameraTarget.set(0, 0, 0);

        // // look player
        // this.camera.position.set(-87021.22448304677, -3660.4757138727023, 240008.2840185369);
        // this.cameraTarget.set(-87086.51708877791, -3685.930229617832, 239936.94718888338);

        // // ti church
        // this.camera.position.set(-85586.61119566132, -2490.4046838818504, 243228.59559104982);
        // this.cameraTarget.set(-85561.73216987512, -2537.9950047641682, 243312.95313626213);

        // // ti emitter
        // this.camera.position.set(-85696.00014079512, -3058.804150841089, 242023.70085962766);
        // this.cameraTarget.set(-85624.11634173596, -3062.40244455436, 241954.27628389848);

        // // should see moon
        // this.camera.position.set(18345, -3583, 115670);
        // this.cameraTarget.set(18443.62146027629, -3569.731060885415, 115660.11350275649);

        // // seam
        // this.camera.position.set(-93965.70166078406, -933.6590151180576, 245523.81285369548);
        // this.cameraTarget.set(-94050.79558721324, -982.1451458289137, 245503.61090295907);

        // // horrible performance
        // this.camera.position.set(13773.791753219824, -3153.232327352311, 122575.56746151186);
        // this.cameraTarget.set(13761.929509381232, -3152.8878889174143, 122674.86080737793);

        // // gludin can shouldn't see TI
        // this.camera.position.set(-90330.83499953813, -1207.7678030803706, 146939.94639475344);
        // this.cameraTarget.set(-90359.97311195015, -1202.9687177995381, 147035.4866437877);

        // // dion castle entrance
        // this.camera.position.set(22052.797714747463, 159177.43425453003, -2671.964680416157);
        // this.cameraTarget.set(22051.027404387085, 159277.34078819313, -2668.0212640478444);

        // // ruins floaties
        // this.camera.position.set(-12399.707502148249, 140833.20344635643, -3689.855733687225);
        // this.cameraTarget.set(-12493.044965894152, 140869.09225839243, -3690.188948525243);

        // // heine fountain
        // this.camera.position.set(112055.37149242389, 220146.2276990017, -3588.410935323853);
        // this.cameraTarget.set(111955.37806611139, 220146.29848444465, -3587.266521191006);

        // // heine gondolas (L2MovementTag movables)
        // this.camera.position.set(112647.60327885527, 217944.6616276716, -3567.649639418127);
        // this.cameraTarget.set(112555.89831315387, 217948.10425167627, -3607.378062564142);

        // // catacombs hanging fire bowls (L2MovementTag movables)
        // this.camera.position.set(-50336.06572467676, 81322.44437284899, -4586.177393335977);
        // this.cameraTarget.set(-50419.82278206141, 81376.9776969517, -4589.47464985799);

        // // d.elf village emitters
        // this.camera.position.set(12158.026449046782, 20754.01777389806, -4161.473395142065);
        // this.cameraTarget.set(12138.27794879715, 20656.34094915463, -4153.152659241246);

        // // mother tree, sprites out of place
        // this.camera.position.set(49328.8568559967, 42729.35547846491, -2762.193021570927);
        // this.cameraTarget.set(49252.46811535074, 42664.84372426251, -2760.462740595816);

        // // negropolis near delf forest
        // this.camera.position.set(-48757.64540781602, 81179.19605056658, -4673.552599009336);
        // this.cameraTarget.set(-48856.90593897058, 81180.50046917332, -4685.620964557865);

        // // tower of incolsence missing floor piece
        // this.camera.position.set(113246.97446580934, 15207.952910975075, 11869.48379043878);
        // this.cameraTarget.set(113312.05364404147, 15251.799469956664, 11807.498470998573);

        // // tree leaf alpha sorting
        // this.camera.position.set(73459.19761207198, 92466.6152928568, -2799.239596681226);
        // this.cameraTarget.set(73507.4944756768, 92379.14544429531, -2803.294045912458);

        // this.camera.position.set(-160498.80097106379, 147444.77329136943, -2160.401920637207);
        // this.cameraTarget.set(-160411.158574305, 147397.90024984805, -2171.4349741089036);

        // // neighbor sector's water plane floating in front of trees
        // this.camera.position.set(-75102.0413513907, 254532.21528121945, -2647.6340093257513);
        // this.cameraTarget.set(-75022.26420482268, 254592.21245772878, -2653.629482315672);

        // // same bug, different sector
        // this.camera.position.set(-94267.46807869655, 90614.94062961312, -2563.8085497287193);
        // this.cameraTarget.set(-94325.95049631658, 90695.2733064729, -2575.054342624675);

        // cruma bad light (stale Region -> zoneNumber 0 ambient bug, fixed in un-static-mesh-actor.ts)
        // this.camera.position.set(19547.91987263343, 116964.69226804674, -11334.275986974659);
        // this.cameraTarget.set(19646.060323410617, 116958.96763240216, -11352.59757173109);

        // // heine stitching issue
        // this.camera.position.set(124282.49579416064, 229057.06415321256, -2057.6773374747354);
        // this.cameraTarget.set(124220.88761327372, 229098.19906750278, -2124.851371700324);

        // // player
        // this.camera.position.set(-87021.22448304677, 240008.2840185369, -3660.4757138727023);

        // // audio regression
        // this.camera.position.set(19254.357244041046, 145494.0525086215, -3056.262971968217);
        // this.cameraTarget.set(19259.976684368154, 145593.79108779877, -3051.7200968751245);

        // // bad colon lights in EG catacombs
        // this.camera.position.set(43373.971750954406, 144251.6743031877, -5272.650685379844);
        // this.cameraTarget.set(43402.97624528142, 144358.5101364896, -5277.364565211859);

        this.camera.lookAt(this.cameraTarget);

        viewport.appendChild(this.renderer.domElement);

        Object.assign(this.screenFadeElement.style, {
            position: "fixed",
            inset: "0px",
            pointerEvents: "none",
            opacity: "0",
            zIndex: "9999"
        });
        viewport.appendChild(this.screenFadeElement);

        this.scene.add(this.player);
        this.player.name = "Player";
        // this.player.visible = false;
        // this.player.position.set(-87063.33997244012, -3257.2213744465607, 239964.66910649382);   // outside village
        // this.player.position.set(-87063.33997244012, -3637.2213744465607, 239964.66910649382);   // outside village
        this.player.position.set(-87063.33997244012, 239964.66910649382, -3637.2213744465607);   // outside village
        // this.player.position.set(-85824.17160558623, -2420.568413807578+100, 247100.09013224754); // on the hill

        addResizeListeners(this);
    }

    public setEnv(env: EnvInfo): this {
        this.environment = new L2Environment(env);

        return this;
    }

    public getEnvironment(): L2Environment { return this.environment; }

    public debugPrintCamera(): void {
        const camera = this.camera, controls = this.getInputManager().controls;

        console.log([
            `this.camera.position.set(${camera.position.toArray().join(",")});`,
            `this.cameraTarget.set(${controls.orbit.target.toArray().join(",")});`
        ].join("\n"));
    }


    public toggleFrustumCulling(): void {
        this.frustumCullingEnabled = !this.frustumCullingEnabled;
        console.log(`Frustum culling is now: ${this.frustumCullingEnabled}`);
    }

    public toggleVisualizer(): void {
        this.visualizer.toggle();
        this.refreshVisualizer();
    }

    public setVisualizerMode(mode: VisualizerMode): void {
        this.visualizer.setMode(mode);
        if (mode === VisualizerMode.None) {
            if (this.visualizer.isEnabled()) this.visualizer.toggle();
            return;
        }
        if (!this.visualizer.isEnabled()) this.visualizer.toggle();
        this.refreshVisualizer();
    }

    public setVisualizerLeafDetail(detail: LeafVisualizerDetail): void {
        this.visualizer.setLeafDetail(detail);
        this.refreshVisualizer(true);
    }

    protected refreshVisualizer(leavesOnly: boolean = false): void {
        const currentSector = this.getSector(this.camera.position);

        if (!currentSector || !this.visualizer.isEnabled()) return;
        if (leavesOnly && this.visualizer.getMode() !== VisualizerMode.Leaves) return;

        const cameraPos = this.bspHelperActive && this.bspHelperCamera ? this.bspHelperCamera.position : this.camera.position;
        const cameraFrustum = this.bspHelperActive && this.bspHelperCamera
            ? new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(this.bspHelperCamera.projectionMatrix, this.bspHelperCamera.matrixWorldInverse), WebGLCoordinateSystem, this.bspHelperCamera.reversedDepth)
            : this.frustum;
        const currentSectorMap = new Map<number, Map<number, SectorObject>>();

        if (currentSector.index) {
            const sectorXMap = new Map<number, SectorObject>();

            sectorXMap.set(currentSector.index.y, currentSector);
            currentSectorMap.set(currentSector.index.x, sectorXMap);
        }

        if (leavesOnly) this.visualizer.updateLeaves(currentSectorMap, cameraPos, cameraFrustum, this.frustumCullingEnabled);
        else {
            switch (this.visualizer.getMode()) {
                case VisualizerMode.Portals: this.visualizer.updatePortals(currentSectorMap, cameraPos); break;
                case VisualizerMode.Zones: this.visualizer.updateZones(currentSectorMap, cameraPos); break;
                case VisualizerMode.Leaves: this.visualizer.updateLeaves(currentSectorMap, cameraPos, cameraFrustum, this.frustumCullingEnabled); break;
                case VisualizerMode.Fogs: this.visualizer.updateFogs(currentSectorMap, this.activeFogId || undefined); break;
            }

            if (this.visualizer.getMode() !== VisualizerMode.Fogs) this.visualizer.updateFogs(currentSectorMap, this.activeFogId || undefined);
        }

        this.needsUpdate = true;
    }

    public getActiveMusicId(): number { return this.activeMusicId; }

    public cancelMusic(): void {
        this.activeMusicId = null;
        this.audioManager.cancelMusic();
    }

    public cutCamera(): void { this.isCameraCut = true; }

    public setZoneMusicEnabled(isEnabled: boolean): void {
        this.isZoneMusicEnabled = isEnabled;
        if (!isEnabled) this.cancelMusic();
    }

    public getSectorBounds(): readonly Box3[] { return this.sectorBounds; }

    public updateCameraMatrices(): void {
        this.camera.updateMatrixWorld();
        this.lastProjectionScreenMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
        this.frustum.setFromProjectionMatrix(this.lastProjectionScreenMatrix, WebGLCoordinateSystem, this.camera.reversedDepth);
    }


    public pickBSPNode(raycaster: THREE.Raycaster, maxDistance: number) {
        arrBSPGroups.length = 0;
        arrBSPIntersections.length = 0;

        for (const column of this.sectors.values())
            for (const sector of column.values())
                if (sector.bspGroup) arrBSPGroups.push(sector.bspGroup);

        if (arrBSPGroups.length === 0) return;

        const prevFar = raycaster.far;

        raycaster.far = maxDistance;
        raycaster.intersectObjects(arrBSPGroups, true, arrBSPIntersections);
        raycaster.far = prevFar;

        if (arrBSPIntersections.length === 0) return;

        const intersection = arrBSPIntersections[0];
        const geometry = (intersection.object as THREE.Mesh).geometry;
        const nodeIndexAttr = geometry.attributes.nodeIndex;

        if (!nodeIndexAttr) return;

        // const indexAttr = geometry.index;
        // const vertexIndex = indexAttr ? indexAttr.getX(intersection.faceIndex * 3) : intersection.faceIndex * 3;

        // console.log(intersection, `Node ID: ${nodeIndexAttr.getX(vertexIndex)}`);
    }

    public setSize(width: number, height: number, updateStyle?: boolean) {
        this.pixelRatio = global.devicePixelRatio;

        this.renderer.setPixelRatio(this.pixelRatio);
        this.renderer.setSize(width, height, updateStyle);

        this.lastSize.set(width, height);
    }

    public setHorizontalFov(fov = DEFAULT_HORIZONTAL_FOV, maxAspect = Infinity) {
        this.horizontalFov = fov;
        this.fovMaxAspect = maxAspect;
        const hFOV = MathUtils.degToRad(fov);
        const vFOV = 2 * Math.atan(Math.tan(hFOV / 2) / Math.min(this.camera.aspect, maxAspect));
        this.camera.fov = MathUtils.radToDeg(vFOV);

        if (this.bspHelperCamera) {
            this.bspHelperCamera.aspect = this.camera.aspect;
            this.bspHelperCamera.fov = this.camera.fov;
            this.bspHelperCamera.updateProjectionMatrix();
        }

        this.camera.updateProjectionMatrix();
    }

    protected onHandleResize(): void {
        const oldStyle = this.getDomElement().style.display;
        this.getDomElement().style.display = "none";
        const { width, height } = this.viewport.getBoundingClientRect();

        this.camera.aspect = width / height;
        this.setHorizontalFov(this.horizontalFov, this.fovMaxAspect);
        this.setSize(width, height);

        const pixelRatio = this.pixelRatio;
        const rtWidth = width * pixelRatio;
        const rtHeight = height * pixelRatio;

        this.mainRenderTarget.setSize(rtWidth, rtHeight);
        this.uGlowPass.setSize(rtWidth, rtHeight);
        this.displayGammaPass.setSize(rtWidth, rtHeight);
        this.getDomElement().style.display = oldStyle;
        this.needsUpdate = true;
    }

    public enableZoneCulling = true;

    public screenFadeOut(duration: number, color: readonly number[], done: () => void = null): boolean {
        if (this.screenFadeStartedAt >= 0) return false;

        this.screenFadeBlink({ fadeOutDuration: duration, blackOutDuration: Infinity, fadeInDuration: 0, fadeOutColor: [color[0], color[1], color[2], 255] } as IAnimationScreenFadeNotifyDecodeInfo);
        this.screenFadeElement.style.zIndex = "9";
        this.screenFadeDone = done;
        this.screenFadeElapsed = 0;
        this.screenFadeLastTime = this.screenFadeStartedAt;
        return true;
    }

    public resetScreenFade(): void {
        this.screenFadeStartedAt = -1;
        this.screenFadeDone = null;
        this.screenFadeElement.style.opacity = "0";
        this.needsUpdate = true;
    }

    public screenFadeBlink(info: IAnimationScreenFadeNotifyDecodeInfo): void {
        // UGameEngine::ScreenFadeBlink (L2.exe 0x825650) rejects a blink while either fade state is active.
        if (this.screenFadeStartedAt >= 0) return;

        const color = info.fadeOutColor;

        this.screenFadeOutDuration = Math.max(0, info.fadeOutDuration);
        this.screenBlackOutDuration = Math.max(0, info.blackOutDuration);
        this.screenFadeInDuration = Math.max(0, info.fadeInDuration);
        this.screenFadeColorAlpha = color[3] / 255;
        this.screenFadeElement.style.zIndex = "9999";
        this.screenFadeElement.style.backgroundColor = `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
        this.screenFadeStartedAt = this.manGame.getCurrentTime();
        this.needsUpdate = true;
    }

    public addViewShake(actor: BaseActor, info: IAnimationViewShakeNotifyDecodeInfo): void {
        const direction = new Vector3().fromArray(info.shakeVector);

        if (direction.lengthSq() === 0) direction.set(Math.random(), Math.random(), 0);
        direction.normalize();
        direction.z = 0;
        direction.normalize();

        const sourcePosition = actor.getWorldPosition(new Vector3());
        const distance = this.player.position.distanceTo(sourcePosition);
        const intensity = sourcePosition.lengthSq() !== 0 && info.shakeRange !== 0 ? info.shakeIntensity / Math.cosh(distance / info.shakeRange) : info.shakeIntensity;
        const frameRate = 1 / this.viewShakeDelta;
        const frameScale = frameRate < 30 ? frameRate / 30 : 1;
        const repeats = info.shakeCount * frameScale;
        const target = info.shakeType === "upDown" ? 1 : intensity;

        this.viewShakeStates.push({
            type: info.shakeType,
            direction,
            remainingTime: 5 + info.shakeCount * this.viewShakeDelta,
            target,
            savedTarget: intensity,
            phase: 0,
            rate: info.shakeIntensity * 50,
            repeats,
            countLimit: Math.trunc(Math.max(direction.x * frameScale, direction.y * frameScale, direction.z * frameScale, repeats) + 2),
            requiresRotationFrequency: false,
            requiresPositionFrequency: false,
            requiresRotationScale: false
        });
        this.needsUpdate = true;
    }

    // ALineagePlayerController::AddViewShakeState (0x809d10), VST_DAMAGE/VST_UPDOWN.
    public addViewShakeState(duration: number, rotationScale: number, rotationFrequency: number, positionFrequency: number, rotationAmplitude: Vector3, rotationVelocity: Vector3, positionAmplitude: Vector3, position: Vector3, strength: number, range: number, type: "damage" | "upDown" = "damage"): void {
        // PlayerCalcView (0x80cedb..0x80ceee) stores the prior camera location at controller+0x1bc.
        const intensity = position.lengthSq() !== 0 && range !== 0 ? strength / Math.cosh(this.camera.position.distanceTo(position) / range) : strength;
        const frameRate = 1 / this.viewShakeDelta;
        const frameScale = frameRate < 30 ? frameRate / 30 : 1;
        const repeats = positionFrequency * frameScale;

        // FVector::SafeNormal (Core.dll 0x1014fc40) zeros squared lengths below 1e-8.
        this.viewShakeStates.unshift({
            type,
            direction: rotationAmplitude.lengthSq() < 1e-8 ? new Vector3() : rotationAmplitude.clone().normalize(),
            remainingTime: duration,
            // Engine.dll 0x809f4d..0x809f5c: VST_UPDOWN saves the attenuated threshold and starts at 1.
            target: type === "upDown" ? 1 : rotationScale * intensity,
            savedTarget: rotationScale * intensity,
            phase: 0,
            rate: rotationFrequency,
            repeats,
            countLimit: Math.trunc(Math.max(positionAmplitude.x * frameScale, positionAmplitude.y * frameScale, positionAmplitude.z * frameScale, repeats) + 2),
            requiresRotationFrequency: rotationVelocity.x === 0 && rotationVelocity.y === 0 && rotationVelocity.z === 0,
            requiresPositionFrequency: positionAmplitude.x * frameScale === 0 && positionAmplitude.y * frameScale === 0 && positionAmplitude.z * frameScale === 0,
            requiresRotationScale: rotationAmplitude.x * intensity === 0 && rotationAmplitude.y * intensity === 0 && rotationAmplitude.z * intensity === 0
        });
        this.needsUpdate = true;
    }

    public l2EventTrigger(id: number, value: number): void {
        // UGameEngine::L2EventTrigger 0x826140..0x8262a6 visits the main and streaming levels.
        if (this.level && !this.arrSceneSectors.includes(this.level)) this.level.l2EventTrigger(id, value);
        for (const sector of this.arrSceneSectors) sector.l2EventTrigger(id, value);
        this.needsUpdate = true;
    }

    public triggerL2Event(name: string, position: Vector3, radius: number): void {
        name = name.toLowerCase();

        // Engine.dll 0x7a9ed1..0x7a9f3f: the first Shot only fills Level.L2EventActors.
        if (this.arrL2EventActors.length === 0) {
            for (const sector of this.arrLoadedSectors) {
                sector.traverse(object => {
                    const actor = object as Object3D & ScriptHost_T;
                    const tag = actor.scriptProperties instanceof Map ? actor.scriptProperties.get("Tag") : null;

                    if (typeof tag !== "string" || tag.toLowerCase() !== name) return;

                    sector.scriptVM.initializeHost(actor, sector.decodeLibrary);
                    this.arrL2EventActors.push({ actor, sector });
                });
            }
            return;
        }

        // ULevel::ExecL2EventActors (0x8727a0..0x87296d).
        for (const { actor, sector } of this.arrL2EventActors) {
            if ((actor.scriptProperties as Map<string, string>).get("Tag").toLowerCase() !== name) continue;

            if (name === "antarascave_smoke" && radius !== 0) {
                if (position.lengthSq() === 0) continue;

                const distance = actor.getWorldPosition(tmpL2EventPosition).distanceTo(position);

                if (Math.random() >= 1 / Math.cosh(distance / radius)) continue;
                if (!(actor as any).isEmitterActor) continue;

                // 0x8728f3 clears AEmitter.FirstSpawnParticle (+0x450, bit0).
                (actor.scriptProperties as Map<string, any>).set("FirstSpawnParticle", false);
            }

            sector.scriptVM.call(actor, "Trigger", [null, null]);
        }
    }

    protected updateScreenFade(currentTime: number): void {
        if (this.screenFadeStartedAt < 0) return;

        let time = currentTime - this.screenFadeStartedAt;
        let opacity: number;
        let done: () => void = null;

        if (this.screenFadeDone) {
            const elapsed = this.screenFadeElapsed + Math.fround((currentTime - this.screenFadeLastTime) / 1000) * 1000;

            this.screenFadeElapsed = Math.fround(elapsed);
            this.screenFadeLastTime = currentTime;
            time = this.screenFadeOutDuration > 0 ? Math.max(MIN_SCREEN_FADE_ALPHA, Math.min(1, Math.fround(elapsed / this.screenFadeOutDuration))) * this.screenFadeOutDuration : 0;
        }

        if (time < this.screenFadeOutDuration) {
            opacity = this.screenFadeOutDuration > 0 ? time / this.screenFadeOutDuration : 1;
        } else {
            time -= this.screenFadeOutDuration;

            if (time < this.screenBlackOutDuration) {
                opacity = 1;
                if (this.screenBlackOutDuration === Infinity) {
                    this.screenFadeStartedAt = -1;
                    done = this.screenFadeDone;
                    this.screenFadeDone = null;
                }
            } else {
                time -= this.screenBlackOutDuration;

                if (time < this.screenFadeInDuration) opacity = this.screenFadeInDuration > 0 ? 1 - time / this.screenFadeInDuration : 0;
                else {
                    opacity = 0;
                    this.screenFadeStartedAt = -1;
                }
            }
        }

        this.screenFadeElement.style.opacity = `${opacity * this.screenFadeColorAlpha}`;
        if (done) done();
    }

    protected applyViewShake(_currentTime: number): boolean {
        if (this.viewShakeStates.length === 0) return false;

        tmpViewShakePosition.copy(this.camera.position);
        tmpViewShakeQuaternion.copy(this.camera.quaternion);

        let pitch = 0, yaw = 0;

        for (let i = this.viewShakeStates.length - 1; i >= 0; i--) {
            const state = this.viewShakeStates[i];

            if (!updateViewShake(state, this.viewShakeDelta)) {
                this.viewShakeStates.splice(i, 1);
                continue;
            }

            // FNViewShake::Update 0x7bf8a4 bypasses rotation output when its frequency is zero.
            if (state.rate === 0) continue;

            pitch += Math.trunc(Math.abs(state.direction.y) * state.phase);
            yaw += Math.trunc(Math.abs(state.direction.x) * state.phase);
        }

        tmpViewShakeDirection.set(0, 0, -1).applyQuaternion(this.camera.quaternion);

        const currentYaw = Math.atan2(tmpViewShakeDirection.y, tmpViewShakeDirection.x);
        const currentPitch = Math.atan2(tmpViewShakeDirection.z, Math.hypot(tmpViewShakeDirection.x, tmpViewShakeDirection.y));
        const nextYaw = currentYaw + yaw / 32768 * Math.PI;
        const nextPitch = currentPitch + pitch / 32768 * Math.PI;
        const cosPitch = Math.cos(nextPitch);

        tmpViewShakeDirection.set(Math.cos(nextYaw) * cosPitch, Math.sin(nextYaw) * cosPitch, Math.sin(nextPitch)).add(this.camera.position);
        this.camera.lookAt(tmpViewShakeDirection);

        this.camera.updateMatrixWorld();

        return true;
    }

    protected restoreViewShake(): void {
        this.camera.position.copy(tmpViewShakePosition);
        this.camera.quaternion.copy(tmpViewShakeQuaternion);
        this.camera.updateMatrixWorld();
    }

    public getSectorId(position: THREE.Vector3, target: [number, number] = [0, 0]): [number, number] {
        const sectorSize = 256 * 128;
        // UGameEngine::GetSWMapXY 0x824ba0 truncates FVector components before map conversion.
        const sectorX = Math.trunc(Math.trunc(Math.fround(position.x)) / sectorSize + 20);
        const sectorY = Math.trunc(Math.trunc(Math.fround(position.y)) / sectorSize + 18);

        target[0] = sectorX;
        target[1] = sectorY;
        return target;
    }

    public getSector(position: THREE.Vector3): SectorObject | null {
        const [sectorX, sectorY] = this.getSectorId(position, arrSectorIndex);

        return this.getSectorByCoords(sectorX, sectorY);
    }

    public getCurrentSWLevel(location: THREE.Vector3): SectorObject {
        const sector = this.getSector(location);

        return sector && sector.hasFinishedLoading ? sector : this.level;
    }

    public areProgramsReady(): boolean { return this.programVariants.isReady(); }
    public isSectorWarm(sector: SectorObject): boolean { return !this.pendingSectorWarmups.some(job => job.sector === sector); }

    public isSectorCollisionReady(position: THREE.Vector3): boolean {
        const sector = this.getSector(position);

        return !!sector && sector.hasFinishedLoading;
    }

    public getSectorByCoords(sectorX: number, sectorY: number): SectorObject | null {
        return this.sectors.get(sectorX)?.get(sectorY) ?? null;
    }

    protected static readonly EMITTER_DEBUG_MAX = 80;

    public collectEmitterDebugInfo(): EmitterDebugInfo_T[] {
        const cameraPosition = this.camera.position;
        const currentSector = this.getSector(cameraPosition);
        const results: EmitterDebugInfo_T[] = [];

        this.scene.traverse(obj => {
            const emitter = obj as any;
            if (!emitter.particlePool) return;

            let sectorParent = emitter.parent;
            while (sectorParent && !sectorParent.isSectorObject) sectorParent = sectorParent.parent;
            if (sectorParent !== currentSector) return;

            const worldPos = new Vector3().setFromMatrixPosition(emitter.matrixWorld);
            const isVisible = emitter.visible && (emitter.instancedMesh
                ? !!emitter.instancedMesh.visible
                : (emitter.particlePool as any[]).some((p: any) => p.visible));

            results.push({
                uuid: emitter.uuid,
                name: emitter.name || emitter.uuid,
                type: emitter.constructor?.name ?? "Emitter",
                worldPos,
                distance: worldPos.distanceTo(cameraPosition),
                activeCount: emitter.activeCount ?? 0,
                maxParticles: emitter.maxParticles ?? 0,
                isDisabled: !!emitter.isDisabled,
                isVisible,
                isManuallyHidden: this.manuallyHiddenEmitterUuids.has(emitter.uuid),
                parentUuid: emitter.parent?.uuid ?? "",
                parentName: emitter.parent?.name || "?",
            });
        });

        results.sort((a, b) => a.distance - b.distance);
        return results.slice(0, RenderManager.EMITTER_DEBUG_MAX);
    }

    public setEmitterVisible(uuid: string, visible: boolean): void {
        if (visible) this.manuallyHiddenEmitterUuids.delete(uuid);
        else this.manuallyHiddenEmitterUuids.add(uuid);

        const obj = this.scene.getObjectByProperty("uuid", uuid);
        if (obj) obj.visible = visible;
        this.needsUpdate = true;
    }

    public setAllEmittersVisible(visible: boolean): void {
        this.scene.traverse(obj => {
            if (!(obj as any).particlePool) return;
            if (visible) this.manuallyHiddenEmitterUuids.delete(obj.uuid);
            else this.manuallyHiddenEmitterUuids.add(obj.uuid);
            obj.visible = visible;
        });
        this.needsUpdate = true;
    }

    public setLevelVisible(visible: boolean): void { this.objectGroup.visible = visible; }

    public onFollowPlayerChanged(follow: boolean): void {
        if (!follow) this.viewShakeStates.length = 0;
        this.needsUpdate = true;
    }

    public invalidateSectorVisibility(): void {
        for (const column of this.sectors.values())
            for (const sector of column.values())
                (sector as any).visibilityCacheInitialized = false;

        this.needsUpdate = true;
    }

    public setDisplayGamma(display: any, value: unknown): void {
        this.displayGamma = display.gamma = parseFloat(value as any);
        this.displayGammaEnabled = display.gamma !== 0;

        if (this.displayGammaEnabled) this.displayGammaPass.setRamp(display);

        this.needsUpdate = true;
    }

    public getDisplayGamma() { return this.displayGamma; }

    public setPostProcessType(type: number): void {
        if (type === this.postProcessType) return;

        this.postProcessType = type;
        this.needsUpdate = true;
    }

    public setAmbientOcclusion(mode: AmbientOcclusionMode_T) {
        this.ambientOcclusionMode = mode;
        this.needsUpdate = true;
    }

    public setLightShafts(enabled: boolean) {
        this.lightShaftsEnabled = enabled;
        this.needsUpdate = true;
    }

    public getAntiAliasingLevels() { return [0, 1, 2].filter(level => level * 2 <= this.renderer.capabilities.maxSamples); }

    public setAntiAliasing(level: number) {
        const target = this.displayGammaPass.getTarget(), samples = Math.min(level * 2, this.renderer.capabilities.maxSamples);
        if (target.samples === samples) return;

        target.dispose();
        target.samples = samples;
        if (this.viewportWindow) {
            this.viewportWindow.target.dispose();
            this.viewportWindow.target.samples = samples;
        }
        this.needsUpdate = true;
    }

    protected wireEmitterVisibilityHandlers(): void {
        this.visualizer.setEmitterVisibilityHandlers(
            (uuid, visible) => this.setEmitterVisible(uuid, visible),
            (visible) => this.setAllEmittersVisible(visible)
        );
    }

    protected wireAudioMuteHandlers(): void {
        this.visualizer.setAudioMuteHandlers(
            (id, muted) => this.audioManager.setAmbientSoundMuted(id, muted),
            muted => this.audioManager.setAllAmbientSoundsMuted(muted)
        );
    }

    public getLevel(): SectorObject { return this.level; }
    public setLevel(level: SectorObject, netMode: ENetMode_T = ENetMode_T.NM_Standalone, resetTime: boolean = true): void {
        this.level = level;
        this.fogSource = null;
        if (level) {
            level.levelInfoActor.setUnrealScriptProperty("NetMode", netMode);
            for (const sector of this.arrSceneSectors) sector.levelInfoActor.setUnrealScriptProperty("NetMode", netMode);
        }
        if (resetTime) this.levelTimeSeconds = 0;
        this.updateLevelTime(0);
    }

    protected updateLevelTime(deltaTime: number): void { // ULevel::Tick 0x1059b8ff..0x1059b9d2 publishes before clamping actor delta.
        if (!this.level) return;
        const info = this.level.levelInfoActor;

        if (!(info.getUnrealScriptProperty("Pauser") && (info.getUnrealScriptProperty("PauseDelay") as number) <= this.levelTimeSeconds))
            this.levelTimeSeconds += Math.fround(Math.fround(deltaTime / 1000) * (info.getUnrealScriptProperty("TimeDilation") as number));

        const timeSeconds = Math.fround(this.levelTimeSeconds);
        GLOBAL_UNIFORMS.levelTimeSeconds.value = timeSeconds;

        info.setUnrealScriptProperty("TimeSeconds", timeSeconds);
        for (const column of this.sectors.values()) for (const sector of column.values())
            if (sector !== this.level) sector.levelInfoActor.setUnrealScriptProperty("TimeSeconds", timeSeconds);
    }

    public addPawn(pawn: BaseActor, beginPlay: boolean = true): void {
        this.scene.add(pawn);
        pawn.updateMatrixWorld(true);
        this.getPhysicsManager().addPawn(pawn);
        if (beginPlay) pawn.beginPlay();
        this.queueShaderCompile(pawn);
        this.needsUpdate = true;
    }

    public addTransientEffect(effect: Object3D, owner: Object3D & IObject = null, instigator?: ScriptHost_T, isCombat: boolean = false): void {
        if (!(effect as any).isGameObject) throw new Error(`Transient effect '${effect.name}' is not a game object.`);

        const object = effect as Object3D & IObject;

        if (isCombat || owner && this.audioManager.hasCombatSounds(owner)) this.audioManager.markCombatSounds(effect);

        const lifetime = object.findComponent<EffectLifetimeComponent>("effectLifetime") || object.addComponent(new EffectLifetimeComponent(this));

        this.retainTransientResources(effect);
        this.scene.add(effect);
        this.getPhysicsManager().registerPhysicsComponent(lifetime);
        this.getPhysicsManager().registerSimulationObjects(effect);

        if (owner) (owner.findComponent<ActorOwnershipComponent>("actorOwnership") || owner.addComponent(new ActorOwnershipComponent())).gainScriptChild(effect);
        const script = object.findComponent<ScriptComponent>("script");

        if (script && !getProperty(object as any, "Level")) {
            const level = owner ? getProperty(owner as any, "Level") : this.level ? this.level.levelInfoActor : null;

            if (level) setScriptObjectProperty(object, "Level", level);
        }
        if (instigator !== undefined) setProperty(object as any, "Instigator", instigator);
        if (object.findComponent("pawnMovement")) (object as BaseActor).beginPlay();
        else if (script) script.beginPlay();
        this.queueShaderCompile(effect);
        this.needsUpdate = true;
    }

    public removeTransientEffect(effect: Object3D): void {
        this.skillLightProbe.remove(effect);
        this.retainTransientResources(effect);

        const base = (effect as any).scriptBase as BaseActor;
        const owner = (effect as any).scriptOwner as Object3D & IObject;

        if (base) base.detachBoneObject(effect);
        if (owner) owner.getComponent<ActorOwnershipComponent>("actorOwnership").loseScriptChild(effect);

        const ownership = (effect as Object3D & IObject).findComponent<ActorOwnershipComponent>("actorOwnership");

        // Engine.dll ULevel::DestroyActor 0x859709..0x859734: SetOwner(NULL) on surviving children.
        if (ownership)
            for (const child of ownership.getScriptChildren()) ownership.loseScriptChild(child);

        this.getPhysicsManager().unregisterSimulationObjects(effect);
        effect.removeFromParent();

        effect.traverse(child => {
            const mesh = child as any;

            if (!mesh.isMesh) return;

            const materials = mesh.material instanceof Array ? mesh.material : [mesh.material];

            for (const material of materials)
                if (!(material as any).isSharedMaterial && !resourceRefs.has(material)) material.dispose();
            if (mesh.isInstancedSpriteMesh) mesh.geometry.dispose();
        });

        if ((effect as any).isActor) (effect as BaseActor).release();
        else (effect as Object3D & IObject).detachComponents();
        unregisterLevelActor(effect as any);

        for (const resource of this.transientResources.get(effect)) releaseResource(resource);
        this.transientResources.delete(effect);

        this.needsUpdate = true;
    }

    public retainGeometry(geometry: THREE.BufferGeometry): void { retainResource(geometry); }
    public releaseGeometry(geometry: THREE.BufferGeometry): void { releaseResource(geometry); }

    public retainMeshResources(meshes: THREE.Mesh[], target: Set<THREE.Material | THREE.Texture>): void {
        const resources = new Set<THREE.Material | THREE.Texture>();

        for (const mesh of meshes) {
            for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
                if (material) collectMaterialResources(material, resources);
            if ((mesh as any).skinMaterials)
                for (const material of Object.values((mesh as any).skinMaterials) as THREE.Material[])
                    collectMaterialResources(material, resources);
        }

        for (const resource of resources) {
            if (target.has(resource)) continue;

            target.add(resource);
            retainResource(resource);
        }
    }

    public releaseMeshResources(resources: Set<THREE.Material | THREE.Texture>): void {
        for (const resource of resources) releaseResource(resource);

        resources.clear();
    }

    public addPickup(pickup: GroundPickup): void {
        for (let part = pickup; part; part = part.getNextPickup()) {
            this.pickups.add(part);
            this.scene.add(part);
        }
    }

    public removePickup(pickup: GroundPickup): void {
        this.pickups.delete(pickup);
        pickup.release();
    }

    public clearDice(): void {
        for (const pickup of this.pickups)
            if ((pickup as any).isL2Dice) this.removePickup(pickup);
    }

    protected retainTransientResources(effect: Object3D): void {
        let retained = this.transientResources.get(effect);

        if (!retained) this.transientResources.set(effect, retained = new Set());

        const resources = new Set<Disposable_T>();

        effect.traverse((object: any) => {
            // ActorMeshComponent owns skinned meshes; sprite instance buffers are private to each emitter.
            if (!object.geometry || object.isSkinnedMesh) return;
            if (!object.isInstancedSpriteMesh) resources.add(object.geometry);

            for (const material of Array.isArray(object.material) ? object.material : [object.material])
                if (material) collectMaterialResources(material, resources);
        });

        for (const resource of resources) {
            if (retained.has(resource)) continue;

            retained.add(resource);
            retainResource(resource);
        }
    }

    public removePawn(pawn: BaseActor): void {
        if (this.detachPawn(pawn)) this.releasePawn(pawn);
    }

    public detachPawn(pawn: BaseActor): boolean {
        if (!this.getPhysicsManager().removePawn(pawn)) return false;

        pawn.findComponent<PawnAttackComponent>("pawnAttack")?.detachSkillVisuals();
        pawn.getComponent<NpcLifecycleComponent>("npcLifecycle").release();
        arrPawnEffects.length = 0;
        for (const effect of pawn.getScriptChildren()) arrPawnEffects.push(effect);
        pawn.traverse(object => { // bone attachments are the only objects with a scriptBase
            if ((object as any).scriptBase === pawn && !arrPawnEffects.includes(object)) arrPawnEffects.push(object);
        });
        for (const effect of arrPawnEffects) this.removeTransientEffect(effect);

        pawn.removeFromParent();
        pawn.destroy();

        this.needsUpdate = true;
        return true;
    }

    public releasePawn(pawn: BaseActor): void {
        if (this.isUpdatingMixer) this.deferredMixerOperations.push(() => pawn.release());
        else pawn.release();
    }

    public retainSkillVisual(visual: SkillVisualEffect, effects: Object3D[], caster: BaseActor): void { this.retainedSkillVisuals.set(visual, { effects, caster }); }
    public isRetainingSkillVisual(visual: SkillVisualEffect): boolean { return this.retainedSkillVisuals.has(visual); }
    public replaceRetainedSkillTargets(actor: BaseActor, replacement: BaseActor): void {
        for (const [visual, entry] of this.retainedSkillVisuals) {
            if (replacement && entry.caster === actor) entry.caster = replacement;
            visual.replaceTarget(actor, replacement);
        }
    }

    public setRetainedSkillTargets(caster: BaseActor, skillId: number, actors: readonly (BaseActor | MovableObject)[]): void {
        for (const [visual, entry] of this.retainedSkillVisuals)
            if (entry.caster === caster) visual.setSkillTargets(skillId, actors);
    }

    public clearRetainedSkillVisuals(): void {
        for (const [visual, { effects }] of this.retainedSkillVisuals) {
            for (const effect of effects)
                if (effect.parent) this.removeTransientEffect(effect);
            visual.clear();
            effects.length = 0;
        }
        this.retainedSkillVisuals.clear();
    }

    protected runDeferredMixerOperations(): void {
        for (const operation of this.deferredMixerOperations) operation();

        this.deferredMixerOperations.length = 0;
    }

    public spawnNpc(selector: string | number, position: Vector3 = null, equipment: INpcEquipment | null = null, isEntering: boolean = true, preloadSkills: boolean = true, collisionSize: readonly [number, number] = null, beginPlay: boolean = true): Promise<BaseActor> {
        return this.manGame.getComponent("asset").spawnNpc(this, selector, position, equipment, isEntering, undefined, preloadSkills, collisionSize, beginPlay);
    }

    public listNpcs(): Promise<INpcDefinition[]> {
        return this.manGame.getComponent("asset").listNpcs();
    }

    public registerPawnRenderable(component: PawnRenderableComponent): void { this.pawnRenderables.add(component); }
    public releasePawnParts(mesh: LitSkinnedMesh): void { this.pawnCrowd.unregisterParts(mesh); }
    public joinPawnParts(mesh: LitSkinnedMesh): void { this.pawnCrowd.joinParts(mesh); }
    public joinPawnBatch(mesh: PawnMesh): void { this.pawnCrowd.join(mesh); }
    public getPawnRange(): number { return this.pawnRange ?? this.manGame.getComponent("asset").userConfig.clippingRange.pawn; }
    public setPawnRange(range: number): void {
        if (!Number.isFinite(range) || range <= 0) throw new Error(`Invalid pawn range '${range}'.`);
        this.pawnRange = range;
        this.needsUpdate = true;
    }
    public setPawnLimit(limit: number) {
        if (!Number.isInteger(limit) || limit < 1) throw new Error(`Invalid pawn limit '${limit}'.`);

        this.pawnLimit = limit;
        this.needsUpdate = true;
    }
    public unregisterPawnRenderable(component: PawnRenderableComponent): void { this.pawnRenderables.delete(component); }
    public registerPawnFishing(component: PawnFishingComponent): void { this.pawnFishing.add(component); }
    public unregisterPawnFishing(component: PawnFishingComponent): void { this.pawnFishing.delete(component); }
    public registerActorMesh(component: ActorMeshComponent): void {
        this.actorMeshes.add(component);
        this.invalidatePawnLighting(component.getParent());
    }
    public unregisterActorMesh(component: ActorMeshComponent): void { this.actorMeshes.delete(component); }
    public registerHairSimulation(component: HairSimulationComponent): void { this.hairSimulations.add(component); }
    public unregisterHairSimulation(component: HairSimulationComponent): void { this.hairSimulations.delete(component); }
    public queueShaderCompile(root: THREE.Object3D): void { this.pendingShaderCompiles.add(root); }

    protected updatePawnPresentation(currentTime: number, deltaTime: number): void {
        const timeDilation = this.level ? this.level.levelInfoActor.getUnrealScriptProperty("TimeDilation") as number : 1;
        const actorDelta = Math.fround(Math.max(MIN_ACTOR_DELTA, Math.min(MAX_ACTOR_DELTA, Math.fround(Math.fround(deltaTime / 1000) * timeDilation))));

        for (const component of this.pawnRenderables) {
            const pawn = component.getParent();
            if (pawn !== this.player && !pawn.isInteractive()) continue;
            if (pawn.isInStasis(currentTime)) continue;

            component.tickActorView(actorDelta);

            if (!pawn.visible && !(pawn as any).isPlayer && !pawn.findComponent("npcSimulation")) {
                const animation = pawn.findComponent<AnimationComponent>("animation");
                const attack = pawn.findComponent<PawnAttackComponent>("pawnAttack");
                const lifecycle = pawn.findComponent<NpcLifecycleComponent>("npcLifecycle");
                const script = pawn.findComponent<ScriptComponent>("script");

                if (script) script.onUpdate(currentTime, actorDelta);

                if (animation) animation.onUpdate(currentTime, actorDelta);
                if (attack) attack.onUpdate(currentTime, actorDelta);
                if (lifecycle) lifecycle.onUpdate(currentTime, actorDelta);
                continue;
            }

            pawn.updatePresentation(currentTime, actorDelta);
        }
    }

    protected getViewTarget(): THREE.Object3D {
        const controller = this.manGame.getComponent("asset").playerController;
        const target = getProperty(controller, "ViewTarget");
        return !target || target === controller ? this.player : target as unknown as THREE.Object3D;
    }

    protected updatePawnVisibility(frustum = this.frustum, origin = this.getViewTarget().getWorldPosition(tmpPawnViewOrigin)): void {
        const network = this.manGame.getComponent("network"), inWorld = network.isInWorld(), isObserving = network.isObserving();
        const range = Math.fround(this.getPawnRange()) * CLIPPING_RANGE_SCALE;
        const originX = Math.fround(origin.x), originY = Math.fround(origin.y);
        const limit = inWorld ? this.pawnLimit : 10000;

        this.arrVisiblePawns.length = 0;
        this.largeShadowCasters.clear();
        for (const component of this.pawnRenderables) {
            const pawn = component.getParent();
            const filterPawn = resetDynamicActorFilter(pawn);
            const state = this.resolvePawnLocation(pawn);
            const dx = Math.fround(state.position.x) - originX, dy = Math.fround(state.position.y) - originY;
            const inRange = inWorld ? component.updateActorView(Math.sqrt(dx * dx + dy * dy), range) : component.prepareActorView();

            if (!state.sector || !state.sector.staticMeshGroup) {
                pawn.visible = false;
                continue;
            }

            pawn.visible = !pawn.getUnrealScriptProperty("bHidden") && (pawn !== this.player || !isObserving) && inRange;
            if (pawn.visible) {
                let leafVisible = false;
                if (pawn.findComponent("script")) {
                    const leaves = component.getAmbientZone(state.sector).leaves;

                    for (let i = 0; i < leaves.length; i++)
                        if (state.sector.visibleLeaves.has(leaves[i])) {
                            leafVisible = true;
                            break;
                        }
                    if (leafVisible && state.sector.hasActiveAntiPortals && state.sector.isPawnOccluded(component.getRenderBox(), leaves)) leafVisible = false;
                } else leafVisible = state.leafIndex !== null && state.sector.visibleLeaves.has(state.leafIndex);

                pawn.visible = leafVisible;
                if (leafVisible) {
                    const sphere = component.getRenderSphere();
                    const largeShadow = this.pawnShadow && sphere.radius > SHADOW_RANGE && isInShadowRange(state.position, this.player.position);
                    pawn.visible = !this.frustumCullingEnabled || frustum.intersectsSphere(sphere);
                    if (pawn.visible && filterPawn) setProperty(pawn, "bDynamicActorFilterState", true);
                    if ((pawn.visible || largeShadow) && pawn.checkLoadingResource(false)) pawn.visible = false;
                    else if (largeShadow) this.largeShadowCasters.add(pawn);
                }
            }
            if (pawn.visible) {
                if (limit < 10000 && pawn !== this.player) this.arrVisiblePawns.push(component);
                else component.createSkin();
            }
        }
        if (this.arrVisiblePawns.length > limit)
            this.arrVisiblePawns.sort((a, b) => a.getParent().position.distanceToSquared(origin) - b.getParent().position.distanceToSquared(origin));
        this.arrVisiblePawns.forEach((component, index) => {
            component.getParent().visible = index < limit;
            if (index < limit) component.createSkin();
            else this.largeShadowCasters.delete(component.getParent());
        });

        this.sectors.forEach(row => row.forEach(sector => {
            for (const pawn of sector.pawns.children) {
                const state = this.resolvePawnLocation(pawn);

                if (!state.sector || !state.sector.staticMeshGroup) {
                    pawn.visible = false;
                    continue;
                }

                pawn.visible = state.leafIndex !== null && state.sector.visibleLeaves.has(state.leafIndex);
            }
        }));
    }

    // USkeletalMeshInstance::Render, UnSkeletalMesh.cpp line 4908: zone ambient plus hardware lights.
    protected updatePawnLighting(updateShadow = true, currentTime = 0): void {
        const sunAmbient = this.environment.getAmbientPlaneActorLightHalved(tmpPawnSunAmbient);

        for (const row of this.sectors.values())
            for (const sector of row.values())
                for (const pawn of sector.pawns.children)
                    if (pawn.visible) this.updateActorLighting(pawn, sunAmbient);

        if (updateShadow) this.updatePawnShadow();

        for (const component of this.pawnRenderables)
            if (component.getParent().visible) this.updateActorLighting(component.getParent(), sunAmbient);

        for (const component of this.actorMeshes) {
            let parent = component.getParent().parent;
            while (parent && !(parent as any).isActor) parent = parent.parent;
            if (parent) continue;

            this.updateActorLighting(component.getParent(), sunAmbient);
        }

        for (const pickup of this.pickups) {
            if (updateShadow) pickup.update(currentTime);
            if (pickup.visible) this.updateActorLighting(pickup, sunAmbient);
        }
    }

    // AShadowProjector::UpdateLightInfo 0x9363d0: daylight sun or straight down, never actor lights.
    public setPawnShadow(enabled: boolean) { this.pawnShadow = enabled; }

    public setPawnRelightDistance(distance: number) {
        if (!Number.isFinite(distance) || distance < 0) throw new Error(`Invalid pawn relight distance '${distance}'.`);

        this.pawnRelightDistanceSq = distance * distance;
    }

    public setUseTrilinear(enabled: boolean) { setUseTrilinear(enabled); }

    public setTextureDetail(detail: number) { setTextureDetail(this.renderer, detail); }

    public setSortTransparent(enabled: boolean) {
        this.sortTransparent = enabled;
        this.arrSceneSectors.forEach(sector => sector.setSortTransparent(enabled));
    }

    public setClippingFade(distance: number) {
        GLOBAL_UNIFORMS.clippingFade.value = distance;
        this.needsUpdate = true;
    }

    public setAlphaCore(alpha: number) {
        ALPHA_CORE_REF.value = alpha;
        this.arrSceneSectors.forEach(sector => {
            sector.setSortTransparent(!this.sortTransparent);
            sector.setSortTransparent(this.sortTransparent);
        }); // repacks canonical indices
        this.needsUpdate = true;
    }

    public setStaticMeshLod(enabled: boolean) {
        this.staticMeshLod = enabled;
        this.arrSceneSectors.forEach(sector => sector.setStaticMeshLod(enabled));
        this.needsUpdate = true;
    }

    protected applyShaderSwitches(material: THREE.Material | THREE.Material[]) {
        if (Array.isArray(material)) {
            for (const value of material) this.applyShaderSwitches(value);
            return;
        }

        const switched = material as SwitchedMaterial_T, defines = switched.defines;
        if (switched.shaderSwitches === this.shaderSwitches) return;

        switched.shaderSwitches = this.shaderSwitches; // alpha core and fringe share one defines object, so the defines alone cannot tell who is stale
        if (!defines) return;

        const hasSkillLights = (switched.isStaticMeshMaterial || switched.isTerrainMaterial) && defines.USE_ACTOR_LIGHTS === undefined;
        if (!hasSkillLights && defines.USE_WORLD_SKILL_LIGHTS === undefined) return;
        if (hasSkillLights && this.shaderSwitches & SWITCH_SKILL_LIGHTS) defines.USE_WORLD_SKILL_LIGHTS = "";
        else delete defines.USE_WORLD_SKILL_LIGHTS;
        material.needsUpdate = true;
    }

    public setRenderDeco(enabled: boolean) {
        this.renderDeco = enabled;
        this.arrSceneSectors.forEach(sector => sector.setRenderDeco(enabled));
    }

    protected updatePawnShadow(): void {
        const timeOfDay = this.environment.getTimeOfDay();
        const focus = this.manGame.getComponent("network").isInWorld() || this.player.visible ? this.player : this.camera; // AShadowProjector::execCheckVisible 0x93dd0f..0x93dd31: the controller's Pawn, else the controller

        focus.getWorldPosition(tmpPawnWorldPos);

        const sector = this.getSector(tmpPawnWorldPos);
        let sun: DynamicLight = null;

        if (sector && timeOfDay >= 7 && timeOfDay < 23)
            for (const light of sector.lightList)
                if (light.isSunlight) {
                    sun = light;
                    break;
                }

        if (sun) tmpShadowDirection.copy(sun.lightDirection).normalize();
        else tmpShadowDirection.set(-0, -0, -1);

        const minVertical = Math.abs(tmpShadowDirection.x) * 0.5;

        if (minVertical >= Math.abs(tmpShadowDirection.z))
            tmpShadowDirection.z = tmpShadowDirection.z < 0 ? -minVertical : minVertical;

        arrShadowCasters.length = 0;
        if (this.pawnShadow) arrShadowCasters.push(this.player);

        if (this.pawnShadow && !this.pawnShadowLimited) {
            const gui = this.manGame.getComponent("gui");
            for (const component of this.pawnRenderables) {
                const pawn = component.getParent();
                if (pawn !== this.player && (gui.getScreen() !== "world" || this.largeShadowCasters.has(pawn) || gui.hasNameplate(pawn))) arrShadowCasters.push(pawn);
            }
        }

        this.shadowProjector.update(this.renderer, focus, arrShadowCasters, tmpShadowDirection, this.largeShadowCasters);
    }

    public invalidatePawnLighting(actor: THREE.Object3D): void {
        this.pawnLightingStates.delete(actor);
    }

    protected getPawnLightingState(actor: THREE.Object3D): PawnLightingState_T {
        let state = this.pawnLightingStates.get(actor);

        if (state) return state;

        state = {
            position: new Vector3(NaN, NaN, NaN),
            lightingPosition: new Vector3(NaN, NaN, NaN),
            lightingRootPosition: new Vector3(NaN, NaN, NaN),
            lightingRadius: -1,
            sector: null,
            lightingSector: null,
            leafIndex: null,
            lightingLeafIndex: null,
            lightingSpecialLit: false,
            zoneIndex: null,
            lightingZoneIndex: null,
            envVersion: -1,
            ambientZoneVersion: -1,
            pawnLightVersion: -1,
            skillLightVersion: -1,
            ambientR: -1,
            ambientG: -1,
            ambientB: -1,
            lights: []
        };

        this.pawnLightingStates.set(actor, state);

        return state;
    }

    protected resolvePawnLocation(actor: THREE.Object3D): PawnLightingState_T {
        const state = this.getPawnLightingState(actor);

        actor.getWorldPosition(tmpPawnWorldPos);

        const sector = this.getSector(tmpPawnWorldPos);

        if (state.position.equals(tmpPawnWorldPos) && state.sector === sector) return state;

        state.position.copy(tmpPawnWorldPos);
        state.sector = sector;
        state.leafIndex = state.sector ? state.sector.findPositionLeaf(tmpPawnWorldPos) : null;
        state.zoneIndex = state.sector ? state.sector.findPositionZone(tmpPawnWorldPos) : null;

        return state;
    }

    protected updateActorLighting(actor: THREE.Object3D, sunAmbient: ColorByte): void {
        const state = this.resolvePawnLocation(actor);
        const sector = state.sector;

        if (!sector) return;

        const zoneInfo = state.zoneIndex === null ? null : sector.bspZones[state.zoneIndex]?.zoneInfo;
        const renderable = (actor as BaseActor).isActor ? (actor as BaseActor).findComponent<PawnRenderableComponent>("pawnRenderable") : null;
        const ambientZone = renderable && (actor as BaseActor).findComponent("script") ? renderable.getAmbientZone(sector) : null;
        const ambientZoneVersion = ambientZone ? ambientZone.version : -1;
        const sphere = (actor as BaseActor).isActor ? (actor as BaseActor).getRenderSphere() : null;
        const center = sphere ? sphere.center : state.position;
        const radius = sphere ? sphere.radius : 24;
        const lightingSphere = renderable ? renderable.getLightingSphere() : sphere;
        const rootChanged = state.lightingRootPosition.distanceToSquared(lightingSphere ? lightingSphere.center : center) > this.pawnRelightDistanceSq;
        const isSpecialLit = (actor as BaseActor).isActor && !!(actor as BaseActor).getUnrealScriptProperty("bSpecialLit");
        const specialLitChanged = state.lightingSpecialLit !== isSpecialLit;
        const moved = state.lightingPosition.distanceToSquared(center) >= PAWN_LIGHTING_MOVE_DISTANCE_SQ;
        const boundsChanged = state.lightingRadius !== radius;
        const locationChanged = state.lightingSector !== sector || state.lightingLeafIndex !== state.leafIndex || state.lightingZoneIndex !== state.zoneIndex;
        const envVersion = this.environment.getEnvVersion();
        const renderLeavesChanged = state.ambientZoneVersion !== ambientZoneVersion;
        const ambientChanged = state.envVersion !== envVersion || renderLeavesChanged || state.ambientR !== sunAmbient.r || state.ambientG !== sunAmbient.g || state.ambientB !== sunAmbient.b;
        const pawnLights = (actor as BaseActor).isActor ? (actor as BaseActor).findComponent<NPawnLightComponent>("nPawnLight") : null;
        const pawnLightVersion = pawnLights ? pawnLights.version : -1;
        const skillLights = renderable && (actor === this.player || !this.pawnShadowLimited && isInShadowRange(state.position, this.skillLightFocus)) && (!pawnLights || !pawnLights.getLights().length) ? this.skillLightProbe.sample(actor, lightingSphere) : null;
        const skillLightVersion = skillLights ? this.skillLightProbe.version : -1;
        let relevantLightsChanged = false;
        let relevantLightUpdated = false;

        for (const light of state.lights)
            relevantLightUpdated = relevantLightUpdated || light.needsUpdate;

        if (moved || boundsChanged || locationChanged || specialLitChanged || renderLeavesChanged) {
            const permeatingLights = ambientZone ? ambientZone.permeatingLights : state.leafIndex === null ? null : sector.bspLeaves[state.leafIndex].permeatingLights;

            sector.getRelevantLights(center, radius, arrPawnLights, NUM_ACTOR_LIGHTS, !!(ambientZone || zoneInfo)?.isSunAffected, permeatingLights, isSpecialLit);
            relevantLightsChanged = state.lights.length !== arrPawnLights.length;

            for (let i = 0, len = arrPawnLights.length; i < len; i++) {
                relevantLightsChanged = relevantLightsChanged || state.lights[i] !== arrPawnLights[i];
                relevantLightUpdated = relevantLightUpdated || arrPawnLights[i].needsUpdate;
            }

            state.lights.length = 0;
            state.lights.push(...arrPawnLights);

            state.lightingPosition.copy(center);
            state.lightingRadius = radius;
            state.lightingSector = sector;
            state.lightingLeafIndex = state.leafIndex;
            state.lightingZoneIndex = state.zoneIndex;
            state.lightingSpecialLit = isSpecialLit;
        }

        if (!moved &&
            !boundsChanged &&
            !rootChanged &&
            !locationChanged &&
            !ambientChanged &&
            !relevantLightsChanged &&
            !relevantLightUpdated &&
            state.pawnLightVersion === pawnLightVersion &&
            state.skillLightVersion === skillLightVersion) return;

        if (pawnLights) pawnLights.updateLighting(lightingSphere);

        arrLightingObjects.length = 0;
        arrLightingObjects.push(actor);

        while (arrLightingObjects.length > 0) {
            const object = arrLightingObjects.pop()!;
            if ((object as any).isBone && !object.visible) continue;

            for (const child of object.children) if (!(child as BaseActor).isActor) arrLightingObjects.push(child);

            if (object.layers.mask !== 0 && (object as LitSkinnedMesh).isLitSkinnedMesh)
                (object as LitSkinnedMesh).updateActorLighting(ambientZone || zoneInfo, state.lights, sunAmbient, skillLights ? skillLights.getLights() : pawnLights ? pawnLights.getLights() : undefined, lightingSphere);
        }

        state.lightingRootPosition.copy(lightingSphere ? lightingSphere.center : center);
        state.envVersion = envVersion;
        state.ambientZoneVersion = ambientZoneVersion;
        state.pawnLightVersion = pawnLightVersion;
        state.skillLightVersion = skillLightVersion;
        state.ambientR = sunAmbient.r;
        state.ambientG = sunAmbient.g;
        state.ambientB = sunAmbient.b;
    }

    protected updateViewBillboards(camera: PerspectiveCamera) {
        const projUp = tmpBillboardUp.copy(camera.up).normalize();
        const projFront = tmpBillboardFront.set(0, 0, 1).applyQuaternion(camera.quaternion).normalize();
        const projRight = tmpBillboardRight.crossVectors(projFront, projUp).normalize();
        projUp.crossVectors(projRight, projFront).normalize();
        (GLOBAL_UNIFORMS.cameraBillboardRight.value as Vector3).copy(projRight);
        (GLOBAL_UNIFORMS.cameraBillboardUp.value as Vector3).copy(projUp);
    }

    protected updateViewVisibility(camera: PerspectiveCamera, frustum: Frustum, auxiliary = false) {
        const bspCullingPosition = camera.position;

        const fogFar = (this.scene.fog as Fog)?.far || DEFAULT_FAR;
        const tanHalfFov = Math.tan(camera.fov * Math.PI / 360);
        const fogSphere = tmpViewSphere.set(
            bspCullingPosition,
            fogFar * Math.sqrt(1 + tanHalfFov * tanHalfFov * (1 + camera.aspect * camera.aspect))
        ); // fog is planar view depth, frustum corners reach further

        frustum.setFromProjectionMatrix(tmpViewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), WebGLCoordinateSystem, camera.reversedDepth);

        // UE2: BoundingPlanes[4] = FPlane(ViewOrigin + Z * FarClip, Z)
        {
            tmpCamDir.set(0, 0, -1).applyQuaternion(camera.quaternion);
            tmpFarPoint.copy(bspCullingPosition).addScaledVector(tmpCamDir, fogFar);
            frustum.planes[4].setFromNormalAndCoplanarPoint(tmpCamDir.negate(), tmpFarPoint);
        }

        // TODO: Clip static meshes against [ClippingRange] StaticMesh instead of fog. Or maybe not, I kinda like the extended view
        const STATIC_MESH_CLIPPING_RANGE = 1;
        const staticMeshCullDist = fogFar * STATIC_MESH_CLIPPING_RANGE;
        const staticMeshCullDistSq = staticMeshCullDist * staticMeshCullDist;
        const assetMan = this.manGame.getComponent("asset");
        const emitterCullDist = assetMan.userConfig.clippingRange.actor * CLIPPING_RANGE_SCALE;
        const emitterCullDistSq = emitterCullDist * emitterCullDist;

        const activeSector = this.getSector(bspCullingPosition);
        const hasExteriorView = !this.frustumCullingEnabled || !this.portalVisibility.prepare(camera, activeSector) || this.portalVisibility.hasExteriorView();

        if (!auxiliary) {
            this.getPhysicsManager().setTriggerPosition(this.usePawnCullingCamera ? this.player.position : this.camera.position);
        }

        const fadeStep = auxiliary
            ? 0
            : this.isCameraCut
                ? Infinity
                : (this.manGame.getCurrentTime() - this.sectorFadeTime) / SECTOR_FADE_MS;
        const viewOrigin = this.getViewTarget().getWorldPosition(tmpPawnViewOrigin);

        if (!auxiliary)
            this.sectorFadeTime = this.manGame.getCurrentTime();

        for (const sector of this.arrSceneSectors) {
            const isCameraInSector = activeSector === sector;
            const wasVisible = sector.visible;
            const isInRange = !sector.isRetired && (isCameraInSector || fogSphere.intersectsBox(sector.worldBounds));

            if (!auxiliary && sector.updateFade(!isInRange ? -fadeStep : isCameraInSector ? Infinity : fadeStep)) {
                for (const job of this.pendingSectorWarmups)
                    if (job.sector === sector) job.fallbackMaterials.forEach(material => { if (!material.transparent) material.opacity = job.root === sector ? sector.fade : sector.meshFade; });
                this.needsUpdate = true;
            }

            if ((auxiliary ? !isInRange : sector.fade === 0) || !isCameraInSector && !hasExteriorView) {
                sector.visible = false;
                continue;
            }

            sector.visible = true;

            if (this.frustumCullingEnabled && sector.hasBSPAntiPortals)
                sector.setBSPAntiPortalView(viewOrigin, assetMan.userConfig.clippingRange.antiPortal * CLIPPING_RANGE_SCALE);

            const topLevelOnly = !isCameraInSector;

            if (auxiliary || isCameraInSector || sector.lodTransitioning || !wasVisible || !(sector as any).visibilityCacheInitialized) {
                sector.updateVisibility(
                    this.environment,
                    bspCullingPosition,
                    frustum,
                    this.frustumCullingEnabled,
                    topLevelOnly,
                    staticMeshCullDistSq,
                    emitterCullDistSq,
                    auxiliary,
                    this.manGame.getCurrentTime()
                );
            } else this.neighborVisibilitySectors.push(sector);
        }

        if (!auxiliary && this.neighborVisibilitySectors.length > 0) {
            const index = this.neighborVisibilityCursor++ % this.neighborVisibilitySectors.length;
            this.neighborVisibilitySectors[index].updateVisibility(
                this.environment,
                bspCullingPosition,
                frustum,
                this.frustumCullingEnabled,
                true,
                staticMeshCullDistSq,
                emitterCullDistSq,
                false,
                this.manGame.getCurrentTime()
            );
        }

        if (!auxiliary && this.sortTransparent) {
            for (const sector of this.arrSceneSectors)
                if (sector.visible) sector.offerDecorationSort(bspCullingPosition);

            sortTerrainDecorations(bspCullingPosition);
        }

        this.updatePawnVisibility(frustum, viewOrigin);
        for (const emitter of this.getPhysicsManager().getParticleEmitters()) {
            let sector: SectorObject = null;
            for (let parent = emitter.parent; parent; parent = parent.parent)
                if (parent.isSectorObject) {
                    sector = parent;
                    break;
                }

            if (!emitter.isActorAttachedEmitter && sector && (!sector.visible || !sector.visibleEmitterUuids.has(emitter.emitterActorUuid))) {
                emitter.setRenderVisible(false);
                continue;
            }

            emitter.parent.getWorldPosition(tmpEmitterOrigin);
            const dx = tmpEmitterOrigin.x - camera.position.x, dy = tmpEmitterOrigin.y - camera.position.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            const visible = (emitter.isActorAttachedEmitter || !!sector && sector.visibleEmitterUuids.has(emitter.emitterActorUuid)) && distance < emitterCullDist;
            emitter.setRenderVisible(visible && !this.manuallyHiddenEmitterUuids.has(emitter.uuid));
            emitter.setRangeFade((emitterCullDist - distance) / GLOBAL_UNIFORMS.clippingFade.value);
        }
        return activeSector;
    }

    protected updateObjects(currentTime: number) {
        this.visibleWorldBatchEmitters.length = 0;
        this.neighborVisibilitySectors.length = 0;

        GLOBAL_UNIFORMS.globalTimeSeconds.value = currentTime / 1000;

        const ambientSun = this.environment.getAmbientPlaneStaticMeshSunLightHalved(tmpColorByte); // SetAmbientLight(amb >> 1) at 0x90d482; the HSV*32 add (0x90d3a3) only runs for far-LOD mode 2, which we never draw
        (GLOBAL_UNIFORMS.staticMeshSunAmbient.value as Vector3).set(ambientSun.r / 255, ambientSun.g / 255, ambientSun.b / 255);

        this.updateViewBillboards(this.camera);

        if (this.usePawnCullingCamera) {
            this.bspHelperCamera.position.copy(this.player.position);
            this.bspHelperCamera.updateMatrixWorld(true);
        }

        if (this.bspHelperCamera) {
            if (!this.bspHelperActive) {
                this.bspHelperCamera.position.copy(this.camera.position);
                this.bspHelperCamera.quaternion.copy(this.camera.quaternion);
                this.bspHelperCamera.updateMatrixWorld(true);
                if (this.bspHelperCameraHelper) {
                    this.bspHelperCameraHelper.visible = false;
                }
            } else {
                if (this.bspHelperCameraHelper) {
                    this.bspHelperCameraHelper.visible = !this.usePawnCullingCamera;
                }
            }
            if (this.bspHelperCameraHelper) {
                this.bspHelperCameraHelper.update();
                this.bspHelperCameraHelper.updateMatrixWorld(true);
            }
        }


        const bspCullingCamera = (this.bspHelperCamera && this.bspHelperActive) ? this.bspHelperCamera : this.camera;
        const activeSector = this.updateViewVisibility(bspCullingCamera, this.frustum);
        const sunLight = activeSector?.getSunLight();

        if (sunLight && activeSector.brightness > 0) {
            sunLight.getHardwareLight(this.camera.position, 0, tmpHardwareSun);
            (GLOBAL_UNIFORMS.staticMeshHardwareSunColor.value as Vector3).set(tmpHardwareSun.color.r, tmpHardwareSun.color.g, tmpHardwareSun.color.b).divideScalar(activeSector.brightness); // per-level Brightness comes back from the hardwareSun attribute
            (GLOBAL_UNIFORMS.staticMeshHardwareSunDirection.value as Vector3).copy(sunLight.lightDirection);
        }

        this.overHeadAlarm.clear();
        this.manGame.getComponent("gui").updateNameplates();
        const focus = this.manGame.getComponent("network").isInWorld() || this.player.visible ? this.player : this.camera;
        focus.getWorldPosition(this.skillLightFocus);
        this.skillLightProbe.update(this.renderer, this.skillLightFocus);
        this.updatePawnLighting(true, currentTime);

        for (const emitter of this.getPhysicsManager().getParticleEmitters()) {
            if (!emitter.pendingSounds.length) continue;

            let sector: SectorObject = null;
            for (let parent = emitter.parent; parent; parent = parent.parent)
                if (parent.isSectorObject) {
                    sector = parent;
                    break;
                }

            for (const sound of emitter.pendingSounds)
                if (sound.dataUri || sector) this.audioManager.playOneShotSound(
                    sound.dataUri || sector.getSoundUri(sound.soundName),
                    sound.position,
                    sound.volume,
                    sound.pitch,
                    sound.refDistance,
                    sound.maxDistance,
                    true,
                    undefined,
                    this.audioManager.hasCombatSounds(emitter)
                );
            emitter.pendingSounds.length = 0;
        }

        this.scene.traverseVisible(child => {
            if ((child as any).isUpdatable) {
                let sector: SectorObject | null = null;
                let parent = child.parent;
                while (parent) {
                    if ((parent as any).isSectorObject) {
                        sector = parent as SectorObject;
                        break;
                    }
                    parent = parent.parent;
                }

                if ((child as any).particlePool) {
                    const mesh = (child as any).instancedMesh;
                    if (mesh?.visible && mesh.isWorldBatchCandidate)
                        this.visibleWorldBatchEmitters.push(child);
                } else if ((child as any).isVehicleMesh) {
                    const vehicleSector = this.getSector(child.getWorldPosition(tmpPawnWorldPos));
                    if (vehicleSector) (child as any).update(vehicleSector, this.environment, this.renderer);
                } else if (sector && sector !== activeSector && !(child as any).needsInitialLighting?.() && !(child as any).needsSeenLighting?.(currentTime, this.lastObjectUpdateTime)) return;
                else if (sector && 'computeLighting' in child) (child as any).update(sector, this.environment, this.renderer);
                else (child as any).update(currentTime);
            }

            if ((child as THREE.Mesh).isMesh) {
                const mat = (child as THREE.Mesh).material as any;
                if (mat) {
                    if (mat.isMaterial) {
                        if (mat.isUpdatable) mat.update(currentTime);
                    } else for (const m of mat) if (m && m.isUpdatable) m.update(currentTime);
                }
            }

            if ((child as any).isSkinnedMesh && !(child as any).hasStartedAnimation) {
                const meshAnimations = (child as any).meshAnimations as Record<string, AnimationClip>;
                const clip = meshAnimations?.["Wait"] ?? Object.values(meshAnimations ?? {})[0];

                if (clip) this.mixer.clipAction(clip, child).play();

                (child as any).hasStartedAnimation = true;
            }
        });

        this.lastObjectUpdateTime = currentTime;
        this.particleBatcher.update(this.visibleWorldBatchEmitters, this.camera);

        this.updateEnvironment();
    }

    protected blendSkyColor(color: ColorByte, index: number, update: boolean) {
        let current = this.skyColors[index];

        if (!current) {
            current = this.skyColors[index] = color.clone();
            this.prevSkyColors[index] = color.clone();
        } else if (update) {
            current.copy(this.prevSkyColors[index]).lerp(color, 1 - this.fogBlend.remainingTime / this.fogBlend.totalTime);
        }

        color.copy(current);
    }

    protected updateEnvironment(camera = this.camera, updateAudio = true) {
        const env = this.environment;
        if (!env) return;
        const followsPawn = camera === this.camera && this.manGame.getComponent("network")?.isInWorld() && this.getInputManager().isFollowingPlayer() && this.getInputManager().isUsingOrbitControls();
        const fogCamera = camera === this.camera && this.bspHelperCamera && this.bspHelperActive ? this.bspHelperCamera : camera;
        const fogPosition = followsPawn ? this.player.position : fogCamera.position;

        const targetSkyColor = env.getSkyColor(tmpColorByte);

        const presetIndex = parseInt(String(this.manUI.fogPreset).split(" ")[0]);
        const range = env.getEnv().fog.ranges[presetIndex - 1]; // 0-based array

        let targetFogStart = 2000;
        let targetFogEnd = 8000;

        if (range) {
            targetFogStart = range.x * 2048;
            targetFogEnd = range.y * 2048;
        } else {
            const defRange = env.getEnv().fog.ranges[0];
            if (defRange) {
                targetFogStart = defRange.x * 2048;
                targetFogEnd = defRange.y * 2048;
            }
        }

        let targetFogColor = env.getHazeColor(tmpColorByte_2);
        let fogSource: L2Environment | ZoneObject | FogInfoObject = env;

        // targetFogStart = 1;
        // targetFogEnd = 10

        const sector = this.getSector(fogPosition);
        const blendedHazeColors: ColorByte[] = env.getHazeGradient();
        let skyVisibility = 1.0;
        let isIndoor = false;

        const targetCloudColors: ColorByte[] = [
            env.getCloudColor(0, new ColorByte()),
            env.getCloudColor(1, new ColorByte()),
            env.getCloudColor(2, new ColorByte())
        ];

        if (sector) {
            const zoneIndex = sector.findPositionZone(fogPosition);
            const zone = sector.zones.children[zoneIndex] as ZoneObject;

            isIndoor = zoneIndex !== 0 && !!zone && !zone.isSunAffected;

            // FLevelSceneNode::Render: direct zone fog (0x8f327c); outdoor world fog (0x8f3077-0x8f31b2).
            if (zone && zone.fog && (!zone.isSunAffected || !this.manGame.getComponent("asset").getStreaming())) {
                fogSource = zone;
                targetFogStart = zone.fog.near;
                targetFogEnd = zone.fog.far;
                targetFogColor.set(zone.fog.color.r * 255, zone.fog.color.g * 255, zone.fog.color.b * 255);
            } else if (zone && !zone.isSunAffected) {
                fogSource = zone;
                targetFogStart = DEFAULT_FAR;
                targetFogEnd = DEFAULT_FAR + 1;
            }

            let accSkyR = 0, accSkyG = 0, accSkyB = 0, totalSkyWeight = 0;
            let accHazeR = 0, accHazeG = 0, accHazeB = 0, totalHazeWeight = 0;
            let accCloudR = [0, 0, 0], accCloudG = [0, 0, 0], accCloudB = [0, 0, 0], totalCloudWeight = [0, 0, 0];

            let accStart = 0, accEnd = 0, accR = 0, accG = 0, accB = 0, totalFogWeight = 0;

            let accHArrR: number[] = [], accHArrG: number[] = [], accHArrB: number[] = [];

            let totalHArrWeight = 0;

            const presetIndex = this.manUI.fogPreset;
            const timeOfDay = env.getTimeOfDay();

            const fogInfosAll: any[] = [];
            const sectorSize = 256 * 128;
            const currentX = Math.floor(fogPosition.x / sectorSize) + 20;
            const currentY = Math.floor(fogPosition.y / sectorSize) + 18;

            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    const s = this.getSectorByCoords(currentX + dx, currentY + dy);
                    if (s && s.fogInfos) {
                        for (const fi of s.fogInfos) {
                            if (!fogInfosAll.includes(fi)) {
                                fogInfosAll.push(fi);
                            }
                        }
                    }
                }
            }
            const fogInfos = fogInfosAll;

            this.activeFogId = null;
            let minFogDist = Infinity;
            const fogRefPosition = fogPosition;

            let maxHArrLen = 0;
            const activeInfos: { fogInfo: any, weight: number, hArr: ColorByte[] }[] = [];

            // FLevelSceneNode::Render (0x8f2e20): nearest in-range fog, independent of BSP zone.
            fogInfos.forEach(fogInfo => {
                const affectRange = fogInfo.affectRange;
                if (!affectRange) return;

                const outer = Math.max(affectRange.A, affectRange.B);
                const dist = fogRefPosition.distanceTo(fogInfo.position);

                if (dist <= outer) {
                    if (dist < minFogDist) {
                        minFogDist = dist;
                        this.activeFogId = fogInfo.uuid;
                    }
                }
            });

            fogInfos.forEach(fogInfo => {
                const isActive = fogInfo.uuid === this.activeFogId;
                if (!isActive) return;

                const weight = 1.0;
                const timeOfDay = env.getTimeOfDay();

                const hArr = interpolateFogInfoHazeColors(timeOfDay, fogInfo.colors);
                if (hArr.length > 0) {
                    maxHArrLen = Math.max(maxHArrLen, hArr.length);
                }

                activeInfos.push({ fogInfo, weight, hArr });
            });

            activeInfos.forEach(({ fogInfo, weight, hArr }) => {
                let range = (fogInfo as any)[`fogRange${presetIndex}`] as { A: number, B: number };
                if (!range || (range.A === 0 && range.B === 0)) {
                    range = fogInfo.fogRange1;
                }
                if (!range) return;

                const fogColor = interpolateFogInfoColor(timeOfDay, fogInfo.colors, tmpColorByte);
                const skyColor = interpolateFogInfoSkyColor(timeOfDay, fogInfo.colors, tmpColorByte_3);
                const hazeColor = interpolateFogInfoHazeColor(timeOfDay, fogInfo.colors, tmpColorByte_4);
                const cloudColors = [
                    interpolateFogInfoCloudColor(timeOfDay, fogInfo.colors, tmpColorByte_5, 0),
                    interpolateFogInfoCloudColor(timeOfDay, fogInfo.colors, new ColorByte(), 1),
                    interpolateFogInfoCloudColor(timeOfDay, fogInfo.colors, new ColorByte(), 2)
                ];

                accStart += range.A * weight;
                accEnd += range.B * weight;
                accR += fogColor.r * weight;
                accG += fogColor.g * weight;
                accB += fogColor.b * weight;
                totalFogWeight += weight;

                const skyAlpha = skyColor.a === 0 ? 255 : skyColor.a;
                const skyWeight = weight * (skyAlpha / 255);
                accSkyR += skyColor.r * skyWeight;
                accSkyG += skyColor.g * skyWeight;
                accSkyB += skyColor.b * skyWeight;
                totalSkyWeight += skyWeight;

                const hAlpha = hazeColor.a === 0 ? 255 : hazeColor.a;
                const hazeWeight = weight * (hAlpha / 255);
                accHazeR += hazeColor.r * hazeWeight;
                accHazeG += hazeColor.g * hazeWeight;
                accHazeB += hazeColor.b * hazeWeight;
                totalHazeWeight += hazeWeight;

                cloudColors.forEach((c, idx) => {
                    if (!c) return;
                    const cAlpha = c.a === 0 ? 255 : c.a;
                    const weightC = weight * (cAlpha / 255);
                    accCloudR[idx] += c.r * weightC;
                    accCloudG[idx] += c.g * weightC;
                    accCloudB[idx] += c.b * weightC;
                    totalCloudWeight[idx] += weightC;
                });

                if (hArr.length > 0) {
                    for (let i = 0; i < maxHArrLen; i++) {
                        const color = hArr[i] || hArr[hArr.length - 1];
                        accHArrR[i] = (accHArrR[i] || 0) + color.r * weight;
                        accHArrG[i] = (accHArrG[i] || 0) + color.g * weight;
                        accHArrB[i] = (accHArrB[i] || 0) + color.b * weight;
                    }
                    totalHArrWeight += weight;
                }
            });

            skyVisibility = 1.0;
            activeInfos.forEach(({ fogInfo, weight }) => {
                if ((fogInfo as any).useFogColorClear) {
                    skyVisibility = Math.max(0, skyVisibility - weight);
                }
            });

            if (this.activeFogId) {
                fogSource = activeInfos[0].fogInfo;
                targetFogStart = accStart / totalFogWeight;
                targetFogEnd = accEnd / totalFogWeight;
                targetFogColor.set(
                    accR / totalFogWeight,
                    accG / totalFogWeight,
                    accB / totalFogWeight,
                    255
                );
            }

            if (totalSkyWeight > 0 && this.activeFogId) {
                targetSkyColor.set(
                    accSkyR / totalSkyWeight,
                    accSkyG / totalSkyWeight,
                    accSkyB / totalSkyWeight,
                    255
                );
            }

            targetCloudColors.forEach((tc, idx) => {
                const baseCloud = env.getCloudColor(idx, new ColorByte());
                tc.copy(baseCloud);
                if (this.activeFogId && totalCloudWeight[idx] > 0) {
                    const r = accCloudR[idx] / totalCloudWeight[idx];
                    const g = accCloudG[idx] / totalCloudWeight[idx];
                    const b = accCloudB[idx] / totalCloudWeight[idx];
                    tc.set(r, g, b, 255);
                }
            });

            if (totalHArrWeight > 0) {
                const haW = totalHArrWeight >= 0.95 ? 1.0 : Math.min(totalHArrWeight, 1.0);
                for (let i = 0; i < blendedHazeColors.length; i++) {
                    const baseColor = blendedHazeColors[i];
                    if (accHArrR[i] !== undefined) {
                        baseColor.set(
                            MathUtils.lerp(baseColor.r, accHArrR[i] / totalHArrWeight, haW),
                            MathUtils.lerp(baseColor.g, accHArrG[i] / totalHArrWeight, haW),
                            MathUtils.lerp(baseColor.b, accHArrB[i] / totalHArrWeight, haW),
                            baseColor.a
                        );
                    }
                }
            }

            if (totalHazeWeight > 0) {
                const hW = totalHazeWeight >= 0.95 ? 1.0 : Math.min(totalHazeWeight, 1.0);
                tmpColorByte_4.set(
                    MathUtils.lerp(255, accHazeR / totalHazeWeight, hW), // 255 is base (White) assumption if no fog color used
                    MathUtils.lerp(255, accHazeG / totalHazeWeight, hW),
                    MathUtils.lerp(255, accHazeB / totalHazeWeight, hW),
                    255
                );
            } else tmpColorByte_4.set(255, 255, 255, 255);
        }

        if (camera === this.camera) {
            if (updateAudio) {
                if (!this.fogSource || this.isCameraCut) {
                    this.fogBlend.snapToTarget(targetFogColor, targetFogStart, targetFogEnd);
                    this.skyColors.length = this.prevSkyColors.length = 0;
                    this.isCameraCut = this.isCameraCut && !this.manGame.getComponent("asset").isAreaLoaded(this, fogCamera.position);
                } else if (fogSource !== this.fogSource) {
                    this.prevSkyColors.forEach((color, index) => color.copy(this.skyColors[index]));
                    this.fogBlend.setTarget(targetFogColor, targetFogStart, targetFogEnd);
                } else {
                    this.fogBlend.targetColor.copy(targetFogColor);
                    this.fogBlend.targetStart = targetFogStart;
                    this.fogBlend.targetEnd = targetFogEnd;
                }
                this.fogSource = fogSource;
                this.fogBlend.update(this.viewShakeDelta);
            }
            if (this.fogSource) {
                targetFogColor.copy(this.fogBlend.currentColor);
                targetFogStart = this.fogBlend.currentStart;
                targetFogEnd = this.fogBlend.currentEnd;
                this.blendSkyColor(targetSkyColor, 0, updateAudio);
                this.blendSkyColor(tmpColorByte_4, 1, updateAudio);
                for (let i = 0; i < targetCloudColors.length; i++) this.blendSkyColor(targetCloudColors[i], i + 2, updateAudio);
                for (let i = 0; i < blendedHazeColors.length; i++) this.blendSkyColor(blendedHazeColors[i], i + 5, updateAudio);
            }
        }

        const waterSector = this.getSector(fogCamera.position);
        const waterVolume = waterSector ? waterSector.getWaterVolumeAt(fogCamera.position) : null;

        if (updateAudio) {
            this.getWaterEffects().underWaterEffect.setVolume(waterVolume, env.getEnv().waterVolume.cellophaneColor);
            this.audioManager.setUnderwater(!!waterVolume);
        }

        if (waterVolume) {
            if (waterVolume.fog) {
                targetFogColor.set(waterVolume.fog.color[0], waterVolume.fog.color[1], waterVolume.fog.color[2], 255);
                targetFogStart = waterVolume.fog.start;
                targetFogEnd = waterVolume.fog.end;
            } else {
                const waterEnv = env.getEnv().waterVolume;

                targetFogColor.copy(waterEnv.fogColor);
                targetFogStart = waterEnv.fogStart;
                targetFogEnd = waterEnv.fogEnd;
            }

            skyVisibility = 0;
        }

        const targetClearColor = targetSkyColor.clone();

        if (skyVisibility < 1.0)
            targetClearColor.lerp(targetFogColor, 1.0 - skyVisibility);

        this.skyRenderer.update(camera, env, targetSkyColor, tmpColorByte_4, blendedHazeColors, targetCloudColors, targetFogColor, targetFogStart, targetFogEnd, sector, targetClearColor, skyVisibility);

        const clearColorThree = new Color().setRGB(targetClearColor.r / 255, targetClearColor.g / 255, targetClearColor.b / 255);
        this.renderer.setClearColor(clearColorThree);

        const fogColorThree = new Color().setRGB(targetFogColor.r / 255, targetFogColor.g / 255, targetFogColor.b / 255);
        if (!this.scene.fog || !(this.scene.fog as any).isFog) {
            this.scene.fog = new Fog(fogColorThree, targetFogStart, targetFogEnd);
        } else {
            const sceneFog = this.scene.fog as Fog;
            sceneFog.color.copy(fogColorThree);
            sceneFog.near = targetFogStart;
            sceneFog.far = targetFogEnd;
        }

        GLOBAL_UNIFORMS.fogColor.value.copy(fogColorThree);
        if (GLOBAL_UNIFORMS.fogNear) GLOBAL_UNIFORMS.fogNear.value = targetFogStart;
        if (GLOBAL_UNIFORMS.fogFar) GLOBAL_UNIFORMS.fogFar.value = targetFogEnd;
        GLOBAL_UNIFORMS.clippingSphere.value.set(fogPosition.x, fogPosition.y, fogPosition.z, targetFogEnd - fogCamera.position.distanceTo(fogPosition)); // stays inside the culling camera's range
        GLOBAL_UNIFORMS.indoorRangeIgnored.value = isIndoor ? 1 : 0;
    }

    public onBeforeEngineTick(currentTime: number, deltaTime: number): void {
        const tickTime = performance.now();
        const frameTime = this.pawnShadowLastTickTime > 0 ? tickTime - this.pawnShadowLastTickTime : 0;
        this.pawnShadowLastTickTime = tickTime;
        this.updateLevelTime(deltaTime);
        if (this.manGame.getComponent("network").isInWorld() && frameTime > 0) {
            this.pawnShadowFrameTime += (Math.min(frameTime, 100) - this.pawnShadowFrameTime) * Math.min(frameTime / 500, 1);
            this.pawnShadowLowFrameRateTime = !this.pawnShadowLimited && frameTime > 1000 / 30 ? this.pawnShadowLowFrameRateTime + Math.min(frameTime, 100) : 0;
            if (!this.pawnShadowLimited && this.pawnShadowLowFrameRateTime >= 3000) {
                this.pawnShadowLimited = true;
                this.keepMinFrameRate = true;
                this.pawnShadowRecoveryTime = 0;
            } else if (this.pawnShadowLimited && this.pawnShadowFrameTime < 1000 / 45) {
                this.pawnShadowRecoveryTime += frameTime;
                if (this.pawnShadowRecoveryTime >= 5000) {
                    this.pawnShadowLimited = false;
                    this.keepMinFrameRate = false;
                    this.pawnShadowRecoveryTime = 0;
                }
            } else this.pawnShadowRecoveryTime = 0;
        } else {
            this.pawnShadowLimited = false;
            this.keepMinFrameRate = false;
            this.pawnShadowFrameTime = 1000 / 60;
            this.pawnShadowLowFrameRateTime = 0;
            this.pawnShadowRecoveryTime = 0;
        }
        for (const [visual, { effects }] of this.retainedSkillVisuals) {
            visual.update(currentTime);
            if (visual.hasActiveEffects() || effects.some(effect => effect.parent && (effect as Object3D & IObject).findComponent("nProjectile"))) continue;

            visual.clear();
            effects.length = 0;
            this.retainedSkillVisuals.delete(visual);
        }
        this.isRenderingFrame = this.isRendering && (this.isPersistentRendering || this.needsUpdate);

        if (!this.isRenderingFrame) return;

        this.manUI.beginFrame();
        this.updateScreenFade(currentTime);

        this.manGame.getComponent("asset").tick(this);

        const start = performance.now();

        this.programVariants.update(this.manGame.isWorldLoading());
        this.processSectorWarmups();
        for (const root of this.pendingShaderCompiles) {
            if (!root.parent) continue;
            root.traverse(object => { // compile() rebuilds the cache key of every material it is handed, 25 ms for a warmed sector
                const material = (object as THREE.Mesh).material;

                if (material && (Array.isArray(material) ? material : [material]).some(value => !(this.renderer.properties.get(value) as { currentProgram: unknown }).currentProgram))
                    tmpShaderCompileGroup.children.push(object);
            });
            this.particleBatcher.prepare(root, tmpShaderCompileGroup);
        }

        tmpShaderCompileGroup.fog = this.scene.fog || tmpShaderCompileFog;
        for (const object of tmpShaderCompileGroup.children)
            if ((object as THREE.Mesh).material) this.applyShaderSwitches((object as THREE.Mesh).material);
        if (tmpShaderCompileGroup.children.length) {
            const reversed = this.renderer.state.buffers.depth.getReversed();
            setReversedDepth(this.renderer, this.camera.reversedDepth);
            try {
                this.renderer.compileAsync(tmpShaderCompileGroup, this.camera); // the world has no three lights, so only fog has to match the real scene; roots stay parented where they are
            } finally {
                this.particleBatcher.finishPrepare();
                setReversedDepth(this.renderer, reversed);
            }
        }
        tmpShaderCompileGroup.children.length = 0;
        this.pendingShaderCompiles.clear();
        this.processShaderDiagnostics();
        this.manGame.addBackgroundTime(performance.now() - start);
        this.viewShakeDelta = deltaTime / 1000;

        for (const component of this.pawnRenderables) {
            const pawn = component.getParent(), animation = pawn.findComponent<AnimationComponent>("animation");
            if (animation) animation.setSimulationEnabled((pawn === this.player || pawn.isInteractive()) && !pawn.isInStasis(currentTime));
        }

        for (const simulation of this.hairSimulations)
            if (simulation.getParent().isInteractive() && !simulation.getParent().isInStasis(currentTime)) simulation.restorePose();

        this.isUpdatingMixer = true;
        try {
            this.mixer.update(deltaTime / 1000);
        } finally {
            this.isUpdatingMixer = false;
            this.runDeferredMixerOperations();
        }

        for (const simulation of this.hairSimulations)
            if (simulation.getParent().isInteractive() && !simulation.getParent().isInStasis(currentTime)) simulation.update(deltaTime / 1000);

        const timeScale = this.environment.getTimeScale();

        if (timeScale !== 0) {
            const t = this.environment.getTimeOfDay();
            const dt = deltaTime / 1e5 * timeScale;

            const nt = (t + dt) % 24;

            this.environment.setTimeOfDay(nt);
            this.needsUpdate = true;
        }

        this.lastProjectionScreenMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
        this.frustum.setFromProjectionMatrix(this.lastProjectionScreenMatrix, WebGLCoordinateSystem, this.camera.reversedDepth);

        const timeOfDay = this.environment.getTimeOfDay();

        // UL2NEnvManager::IsDay (L2.exe 0x7b7320): 6.0 <= time <= 24.0.
        this.getWaterEffects().setUnderWaterState(this.camera.position, timeOfDay >= 6 && timeOfDay <= 24);
        this.getWaterEffects().underWaterEffect.updatePresentation(this.camera);

        this.getInputManager().updateCamera();

        // const sector = this.scene.children[1].children[0].children[0] as any;

        // // debugger;

        // const zoneIndex = sector.findPositionZone(this.camera.position);
        // // sector.children.forEach((ch: any) => ch.visible = false);
        // // sector.children[zoneIndex].visible = true;

        // const bspZone = sector.bspZones[zoneIndex];
        // const connectivityFlags = bspZone.connectivity

        // for (let i = 0, len = sector.bspZones.length, flag = 1n; i < len; i++, flag = flag << 1n) {
        //     const flagValue = connectivityFlags & flag;
        //     const isZoneVisible = Boolean(flagValue).valueOf();

        //     sector.zones.children[i].visible = isZoneVisible;
        // }

        this.updatePawnPresentation(currentTime, deltaTime);
        for (const effect of this.getPhysicsManager().getPhysicsComponents<EffectLifetimeComponent>("effectLifetime")) effect.updateTrailerTransform();
        for (const fishing of this.pawnFishing) fishing.tick(deltaTime / 1000);

        this.getInputManager().updateFollowPlayer(deltaTime);
        for (const effect of this.getPhysicsManager().getPhysicsComponents<EffectLifetimeComponent>("effectLifetime")) effect.updateCameraTransform();
        this.getInputManager().updateMouseTarget();

        this.audioManager.update(currentTime);

        this.updateObjects(currentTime);

        const activeSector = this.getSector(this.camera.position);
        const musicPosition = this.getInputManager().isFollowingPlayer() ? this.player.position : this.camera.position;
        const musicSector = this.getSector(musicPosition);
        const musicInfo = musicSector ? musicSector.getMusicIdAt(musicPosition) : { musicId: -1, isLooped: false, isForced: false };
        const musicId = musicInfo.musicId ?? -1;

        if (this.isZoneMusicEnabled && musicId !== this.activeMusicId) {
            this.activeMusicId = musicId;

            if (musicId >= 0) {
                // console.log(`[Music] Playing track ${musicId} (forced: ${musicInfo.isForced})`);
                this.audioManager.playMusic(musicId, musicInfo.isLooped, musicInfo.isForced, currentTime);
            } else {
                // console.log(`[Music] Letting current track finish (left music volume)`);
                this.audioManager.letTrackFinish();
            }
        }

        {
            const camPos = this.camera.position;
            const timeOfDay = this.environment.getTimeOfDay();
            const isSoundDay = timeOfDay >= 5.999 || timeOfDay <= 0.001, isSoundNight = timeOfDay < 6.001 || timeOfDay > 23.999; // UL2NEnvManager::IsSoundDay 0x104e7360 / IsSoundNight 0x104e73a0
            const isSubmerged = !!(activeSector && activeSector.getWaterVolumeAt(camPos));
            const controller = this.manGame.getComponent("asset").playerController;
            const isFollowingPlayer = this.getInputManager().isFollowingPlayer();
            const soundTarget = isFollowingPlayer ? this.getViewTarget() : this.camera;
            const pawn = getProperty(controller, "Pawn") as unknown as BaseActor;
            const listenerTarget = isFollowingPlayer && pawn ? pawn : this.camera;

            soundTarget.getWorldPosition(tmpAudioViewOrigin);
            if ((soundTarget as BaseActor).isActor) tmpAudioViewOrigin.z += (soundTarget as BaseActor).getCollisionHeight();

            // FCameraSceneNode 0x8e9d77..0x8e9dcb: render origin +0x194, audio origin +0x1bc uses Controller.Pawn.Location.
            listenerTarget.getWorldPosition(tmpAudioListenerOrigin);
            if ((listenerTarget as BaseActor).isActor) tmpAudioListenerOrigin.z += (listenerTarget as BaseActor).getCollisionHeight();

            this.audioManager.updateAmbientSounds(currentTime, tmpAudioListenerOrigin.x, tmpAudioListenerOrigin.y, tmpAudioListenerOrigin.z, tmpAudioViewOrigin.x, tmpAudioViewOrigin.y, tmpAudioViewOrigin.z, isSoundDay, isSoundNight, isSubmerged);

            if (!this.lastListenerPos.equals(tmpAudioListenerOrigin) || !this.lastListenerQuat.equals(this.camera.quaternion)) {
                this.lastListenerPos.copy(tmpAudioListenerOrigin);
                this.lastListenerQuat.copy(this.camera.quaternion);

                const fwd = this.camera.getWorldDirection(new Vector3());
                const up = new Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
                this.audioManager.updateListenerPosition(
                    tmpAudioListenerOrigin.x, tmpAudioListenerOrigin.y, tmpAudioListenerOrigin.z,
                    fwd.x, fwd.y, fwd.z,
                    up.x, up.y, up.z,
                );
            }
        }

        this.renderer.clear();
    }

    public setViewportWindowParam(location: Vector3, rotation: Quaternion, screenWidth: number) {
        this.clearViewportWindowParam();
        this.viewportWindow = new ViewportWindow(screenWidth);
        this.viewportWindow.target.samples = this.displayGammaPass.getTarget().samples;
        this.modifyViewportWindowParam(location, rotation);
        return this.viewportWindow.target;
    }

    public modifyViewportWindowParam(location: Vector3, rotation: Quaternion) {
        if (!this.viewportWindow) throw new Error(`Viewport window is not initialized`);

        const camera = this.viewportWindow.camera;
        camera.position.copy(location);
        camera.quaternion.copy(rotation);
        camera.updateMatrixWorld(true);
        this.needsUpdate = true;
    }

    public getViewportSceneTexture() { return this.viewportWindow ? this.viewportWindow.target.texture : null; }
    public setViewportSceneCanvas(canvas: HTMLCanvasElement) { this.viewportSceneCanvas = canvas; }

    public clearViewportWindowParam() {
        if (!this.viewportWindow) return;

        this.viewportWindow.dispose();
        this.viewportWindow = null;
        if (this.viewportSceneCanvas) this.viewportSceneCanvas.getContext("2d").clearRect(0, 0, this.viewportSceneCanvas.width, this.viewportSceneCanvas.height);
    }

    protected drawCameraSceneNode() {
        const viewport = this.viewportWindow;
        if (!viewport) return;

        const renderer = this.renderer;
        const mainFogId = this.activeFogId;
        const shadowActive = GLOBAL_UNIFORMS.shadowActive.value;
        viewport.capture(renderer, this.scene);
        try {
            this.updateEnvironment(viewport.camera, false);
            this.updateViewBillboards(viewport.camera);
            this.updateViewVisibility(viewport.camera, viewport.frustum, true);
            this.updatePawnLighting(false);
            this.particleBatcher.root.visible = true;
            this.visualizer.getGroup().visible = false;
            this.visualizer.getFogGroup().visible = false;
            this.visualizer.getEmitterLabelGroup().visible = false;
            this.colliderOverlay.visible = false;
            this.scene.traverse(object => {
                const node = object as any;
                if (node.isNameplate) node.visible = false;
                if (node.isSectorObject) node.helpers.visible = false;
            });

            renderer.setRenderTarget(viewport.target);
            renderer.setScissorTest(false);
            renderer.setClearColor(0, 1);
            renderer.autoClear = false;
            setReversedDepth(renderer, viewport.camera.reversedDepth);
            renderer.clear(true, true, true);
            GLOBAL_UNIFORMS.shadowActive.value = 0;
            this.skyRenderer.render(renderer);
            GLOBAL_UNIFORMS.shadowActive.value = shadowActive;
            renderer.clearDepth();
            this.arrViewportBatchEmitters.length = 0;
            this.scene.traverseVisible(object => {
                const emitter = object as any;
                if (!emitter.particlePool) return;

                emitter.onRender();
                if (emitter.instancedMesh?.visible && emitter.instancedMesh.isWorldBatchCandidate) this.arrViewportBatchEmitters.push(emitter);
            });
            this.particleBatcher.update(this.arrViewportBatchEmitters, viewport.camera);
            renderer.render(this.scene, viewport.camera);
            if (this.skyRenderer.renderSunFlare(renderer, this.getSector(viewport.camera.position), this.getPhysicsManager())) this.postProcessPending = true;
            if (this.viewportSceneCanvas) {
                const canvas = this.viewportSceneCanvas, ratio = renderer.getPixelRatio(), scale = Math.max(1, Math.floor(ratio));
                const width = 252 * scale, height = 254 * scale;

                if (canvas.width !== width || canvas.height !== height) {
                    canvas.width = width;
                    canvas.height = height;
                }
                renderer.setRenderTarget(null);
                renderer.setViewport(0, 0, width / ratio, height / ratio);
                this.displayGammaPass.render(renderer, viewport.target.texture, this.displayGammaEnabled);
                const context = canvas.getContext("2d");
                context.globalCompositeOperation = "copy";
                context.drawImage(renderer.domElement, 0, renderer.domElement.height - height, width, height, 0, 0, width, height);
            }
        } finally {
            try {
                this.updateEnvironment(this.camera, false);
            } finally {
                this.activeFogId = mainFogId;
                try {
                    this.particleBatcher.update(this.visibleWorldBatchEmitters, this.camera);
                } finally {
                    viewport.restore(renderer, this.scene);
                    const camera = this.bspHelperCamera && this.bspHelperActive ? this.bspHelperCamera : this.camera;
                    for (const sector of this.arrSceneSectors) if (sector.visible && sector.bspGroup) sector.sortTranslucentBSP(camera.position);
                }
            }
        }
    }

    public onEngineTick(currentTime: number, deltaTime: number): void {
        if (!this.isRenderingFrame || document.hidden) return;

        this.renderer.info.reset();
        this.postProcessPending = false;
        this.drawCameraSceneNode();

        const viewShakeActive = this.applyViewShake(currentTime);
        if (viewShakeActive) {
            this.updateViewBillboards(this.camera);
            this.particleBatcher.update(this.visibleWorldBatchEmitters, this.camera);
        }

        const worldRenderTarget = this.displayGammaPass.getTarget();
        const postProcess = this.postProcessType ? this.environment.getEnv().postProcess[this.postProcessType] : null;
        this.displayGammaPass.setPostProcess(this.renderer, !!postProcess?.hdr, !!postProcess?.glow);
        if (!postProcess?.hdr) this.uGlowPass.resetExposure();
        this.lightShaftStrength = this.lightShaftsEnabled ? this.skyRenderer.getLightShaftSource(this.environment.getTimeOfDay(), this.camera, this.lightShafts.source) : 0;
        if (this.lightShaftStrength && this.scene.fog) {
            const fog = this.scene.fog as Fog;
            const fogAmount = MathUtils.clamp((5000 - fog.near) / Math.max(1, fog.far - fog.near), 0, 1);
            this.lightShaftStrength *= 1 + 2 * fogAmount;
        }
        const renderToTarget = !!postProcess || this.ambientOcclusionMode !== "off" || this.lightShaftStrength !== 0 || this.camera.reversedDepth || this.displayGammaEnabled || worldRenderTarget.samples > 0 || this.nameplateScene.children.some(object => object.visible && (object as Sprite).material.visible);
        setReversedDepth(this.renderer, this.camera.reversedDepth);
        this.renderer.setRenderTarget(renderToTarget ? worldRenderTarget : null);

        // Render Sky (Background)
        this.renderer.clear();

        // bProjectActor=False - the sky pass shares the global projector uniforms, mute it for the pass
        const shadowActive = GLOBAL_UNIFORMS.shadowActive.value;

        GLOBAL_UNIFORMS.shadowActive.value = 0;
        this.skyRenderer.render(this.renderer);
        GLOBAL_UNIFORMS.shadowActive.value = shadowActive;

        this.renderer.clearDepth();

        const currentSector = this.getSector(this.camera.position);
        if (currentSector) {
            const sectorIndex = currentSector.index;
            if (this.currentSectorIndex === null ||
                !sectorIndex.equals(this.currentSectorIndex)) {
                const wasEnabled = this.visualizer.isEnabled();
                const currentMode = this.visualizer.getMode();

                this.visualizer.destroy();
                this.scene.remove(this.visualizer.getGroup());
                this.scene.remove(this.visualizer.getFogGroup());
                this.scene.remove(this.visualizer.getEmitterLabelGroup());

                (this as any).visualizer = new Visualizer(this.scene);
                this.wireEmitterVisibilityHandlers();
                this.wireAudioMuteHandlers();
                this.getParent().getComponent("ui").attachVisualizerDebugElements(this.visualizer);

                this.visualizer.setMode(currentMode);
                if (wasEnabled && !this.visualizer.isEnabled()) {
                    this.visualizer.toggle();
                } else if (!wasEnabled && this.visualizer.isEnabled()) {
                    this.visualizer.toggle();
                }

                this.currentSectorIndex = sectorIndex.clone();
            }
        } else if (this.currentSectorIndex !== null) this.currentSectorIndex = null;

        if (currentSector) {
            const cameraPos = this.bspHelperActive && this.bspHelperCamera ? this.bspHelperCamera.position : this.camera.position;

            const currentSectorMap = new Map<number, Map<number, SectorObject>>();
            if (currentSector.index) {
                const sectorXMap = new Map<number, SectorObject>();
                sectorXMap.set(currentSector.index.y, currentSector);
                currentSectorMap.set(currentSector.index.x, sectorXMap);
            }

            if (this.visualizer.isEnabled()) {
                const cameraFrustum = this.bspHelperActive && this.bspHelperCamera
                    ? new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(this.bspHelperCamera.projectionMatrix, this.bspHelperCamera.matrixWorldInverse), WebGLCoordinateSystem, this.bspHelperCamera.reversedDepth)
                    : this.frustum;

                if (this.visualizer.getMode() === VisualizerMode.Portals) {
                    this.visualizer.updatePortals(currentSectorMap, cameraPos);
                } else if (this.visualizer.getMode() === VisualizerMode.Zones) {
                    this.visualizer.updateZones(currentSectorMap, cameraPos);
                } else if (this.visualizer.getMode() === VisualizerMode.Leaves) {
                    this.visualizer.updateLeaves(currentSectorMap, cameraPos, cameraFrustum, this.frustumCullingEnabled);
                } else if (this.visualizer.getMode() === VisualizerMode.Fogs) {
                    this.visualizer.updateFogs(currentSectorMap, this.activeFogId || undefined);
                }
            }
        }

        // Always update HUD in Fogs/Audio mode to prevent stale data when transitioning between sectors or leaving them
        if (this.visualizer.isEnabled()) {
            // Capture raw source colors from the active fog if available
            let activeFogColors: import("./visualizer").FogSourceColors_T | undefined;
            if (this.activeFogId) {
                const s = this.getSector(this.camera.position);
                const fogInfo = s?.fogInfos?.find(fi => fi.uuid === this.activeFogId);
                if (fogInfo) {
                    const timeOfDay = this.environment.getTimeOfDay();
                    activeFogColors = {
                        fog: interpolateFogInfoColor(timeOfDay, fogInfo.colors, new ColorByte()),
                        sky: interpolateFogInfoSkyColor(timeOfDay, fogInfo.colors, new ColorByte()),
                        cloud: interpolateFogInfoCloudColor(timeOfDay, fogInfo.colors, new ColorByte(), 0),
                        haze: interpolateFogInfoHazeColor(timeOfDay, fogInfo.colors, new ColorByte())
                    };
                }
            }
            // Capture global environment colors
            const globalEnvColors: import("./visualizer").GlobalEnvColors_T = {
                fog: this.environment.getFogColor(new ColorByte()),
                sky: this.environment.getSkyColor(new ColorByte()),
                cloud1: this.environment.getCloudColor(0, new ColorByte()),
                cloud2: this.environment.getCloudColor(1, new ColorByte()),
                cloud3: this.environment.getCloudColor(2, new ColorByte()),
                sun: this.environment.getSunColor(new ColorByte()),
                haze: this.environment.getHazeColor(new ColorByte())
            };

            // Capture active zone fog data
            let zoneFogData: import("./visualizer").ZoneFogData_T | undefined;
            const sector = this.getSector(this.camera.position);
            if (sector) {
                const zoneIndex = sector.findPositionZone(this.camera.position);
                if (zoneIndex !== null && sector.bspZones && sector.bspZones[zoneIndex]) {
                    const zoneData = sector.bspZones[zoneIndex];
                    const zi = zoneData.zoneInfo;
                    if (zi) {
                        zoneFogData = {
                            isFogZone: !!zi.isFogZone,
                            color: zi.fog ? new ColorByte().set(zi.fog.color[0] * 255, zi.fog.color[1] * 255, zi.fog.color[2] * 255, 255) : new ColorByte().set(0, 0, 0, 0),
                            start: zi.fog ? zi.fog.start : 0,
                            end: zi.fog ? zi.fog.end : 0
                        };
                    }
                }
            }

            if (this.visualizer.getMode() === VisualizerMode.Fogs) {
                this.visualizer.updateHUD(activeFogColors, globalEnvColors, zoneFogData);
            } else if (this.visualizer.getMode() === VisualizerMode.Audio) {
                const musicState = this.audioManager.getMusicState();
                const ambientSounds = this.audioManager.getAmbientSounds();
                this.visualizer.updateAudioHUD(musicState, ambientSounds, currentTime, this.lastListenerPos);
            } else if (this.visualizer.getMode() === VisualizerMode.Emitters) {
                this.visualizer.updateEmitters(this.collectEmitterDebugInfo());
            }
        }

        this.renderer.autoClear = false;

        // Render World
        const physics = this.getPhysicsManager();
        updateEmitterRenderState(this.scene, physics.getParticleEmitters());
        this.drawWorld();
        if (this.skyRenderer.renderSunFlare(this.renderer, currentSector, physics)) this.postProcessPending = true;
        this.questArrow.draw();

        this.getWaterEffects().underWaterEffect.renderCellophane(this.renderer);

        let output = worldRenderTarget;
        if (postProcess) {
            if (this.uGlowPass.render(this.renderer, worldRenderTarget, this.mainRenderTarget, postProcess, deltaTime / 1000, this.camera.reversedDepth)) output = this.mainRenderTarget;
            else {
                this.postProcessPending = true;
                this.renderer.setRenderTarget(worldRenderTarget);
            }
        }

        this.renderer.getSize(tmpSize);
        if (this.getInputManager().isRenderingWide()) this.wideScreenBars.render(this.renderer, tmpSize);
        this.overHeadAlarm.draw(this.renderer, this.nameplateDepth.getTexture(), this.camera.reversedDepth);
        this.radar.render(this.renderer, this.camera, this.player.position, tmpSize.x, tmpSize.y);

        if (renderToTarget) this.displayGammaPass.render(this.renderer, output.texture, this.displayGammaEnabled);
        this.nameplateDepth.render(this.nameplateScene, this.camera);

        if (viewShakeActive) this.restoreViewShake();
    }

    public setPortalCulling(enabled: boolean): void {
        this.portalVisibility.enabled = enabled;
        this.needsUpdate = true;
    }

    public setSectorOcclusionCulling(enabled: boolean): void {
        this.sectorOcclusion.enabled = enabled;
        this.sectorOcclusion.invalidate();
        this.needsUpdate = true;
    }

    public setBatchAngleCulling(degrees: number): void {
        this.batchAngleVisibility.setAngle(degrees);
        this.needsUpdate = true;
    }

    protected drawWorld() {
        const frame = LocalSpaceSkeleton.renderFrame;
        LocalSpaceSkeleton.renderFrame = ++LocalSpaceSkeleton.nextRenderFrame;
        this.nameplateDepth.begin(this.nameplateScene);
        try {
            const camera = this.bspHelperCamera && this.bspHelperActive ? this.bspHelperCamera : this.camera;
            this.sectorOcclusion.begin(this.camera, camera, this.getSector(camera.position));
            this.renderer.render(this.scene, this.camera);
            this.nameplateDepth.finishWorld();
        } catch (error) {
            this.nameplateDepth.end();
            throw error;
        } finally {
            this.sectorOcclusion.end();
            LocalSpaceSkeleton.renderFrame = frame;
        }
    }

    public onAfterEngineTick(_currentTime: number, _deltaTime: number): void {
        if (!this.isRenderingFrame) return;

        this.manUI.endFrame();
        if (!document.hidden) this.needsUpdate = this.postProcessPending || this.viewShakeStates.length > 0 || this.screenFadeStartedAt >= 0 || this.staticMeshLod && this.arrSceneSectors.some(sector => sector.visible && sector.lodTransitioning);
        this.isRenderingFrame = false;
    }

    public startTicking(_currentTime: number): void {
        this.scene.updateMatrixWorld(true);
        this.getPhysicsManager().registerSimulationObjects(this.scene);
        this.updateColliderOverlay();
        this.stitchTerrains();
        this.isRendering = true;
        this.needsUpdate = true;
    }

    public setCollidersVisible(visible: boolean): void {
        this.showColliders = visible;
        this.colliderOverlay.visible = visible;

        this.updateColliderOverlay();

        this.needsUpdate = true;
    }

    protected updateColliderOverlay(): void {
        if (this.showColliders) this.colliderOverlay.rebuild(this.getPhysicsManager().getColliders());
    }

    public setSky(sector: SectorObject) {
        this.skyRenderer.initSkyLevel(this.environment.getEnv(), sector);
    }

    public getLoadedSectors(): readonly SectorObject[] { return this.arrLoadedSectors; }

    public findLevelActorByRealId(realId: number): ScriptHost_T | null {
        for (const sector of this.arrLoadedSectors) {
            const actor = sector.findLevelActorByRealId(realId);

            if (actor) return actor;
        }
        return null;
    }

    public findMovableByRealId(realId: number): MovableObject | null {
        for (const sector of this.arrLoadedSectors) {
            let result: MovableObject = null;

            sector.traverse(object => {
                if (result || !(object as any).isMovableObject) return;

                const properties = (object as MovableObject & { scriptProperties?: Map<string, unknown> }).scriptProperties;
                if (properties instanceof Map && properties.get("L2ServerObjectRealID") === realId) result = object as MovableObject;
            });

            if (result) return result;
        }

        return null;
    }

    public updateClanHallDecorations(root: THREE.Object3D = this.objectGroup) {
        const network = this.manGame.getComponent("network");

        root.traverse(object => {
            if (!(object as AgitStaticMeshActor).isAgitStaticMeshActor) return;

            const actor = object as AgitStaticMeshActor, info = network.getClanHallDecoration(actor.agit.id), index = actor.agit.index;
            actor.setAgitStatus(info && index > 0 && index < 32 && index <= info.status.length ? info.status[index - 1] : null);
        });
    }

    public addSector(sector: SectorObject) {
        const steps = this.addSectorSteps(sector);

        while (!steps.next().done);
    }

    public *addSectorSteps(sector: SectorObject): Generator<void, void> {
        sector.setStaticMeshLod(this.staticMeshLod);
        sector.setRenderDeco(this.renderDeco);
        sector.setSortTransparent(this.sortTransparent);
        if (this.level) {
            sector.levelInfoActor.setUnrealScriptProperty("TimeSeconds", Math.fround(this.levelTimeSeconds));
            sector.levelInfoActor.setUnrealScriptProperty("NetMode", this.level.levelInfoActor.getUnrealScriptProperty("NetMode"));
        }

        if (sector.index) {
            if (!this.sectors.has(sector.index.x))
                this.sectors.set(sector.index.x, new Map());

            const column = this.sectors.get(sector.index.x);

            if (column.has(sector.index.y) || this.arrLoadedSectors.includes(sector))
                throw new Error(`Sector '${sector.index.x}_${sector.index.y}' is already loaded.`);

            column.set(sector.index.y, sector);
            this.arrLoadedSectors.push(sector);
        }

        if (sector.ambientSounds && sector.getComponents("ambientSound").length === 0)
            for (const info of sector.ambientSounds)
                sector.addComponent(new AmbientSoundComponent(this.audioManager, info));

        this.shadowProjector.attachReceivers(sector);
        this.projectorRenderer.attach(sector, this.scene);
        this.projectorRenderer.attachStaticMeshes(sector, this.scene);
        this.updateClanHallDecorations(sector);
        retainSectorResources(sector, sector, this.cacheSectorResources.get(sector));
        this.pawnLightingStates = new WeakMap();

        sector.worldBounds.setFromObject(sector);
        this.sectorBounds.push(sector.worldBounds);

        this.arrSceneSectors.push(sector);
        this.objectGroup.add(sector);
        this.getPhysicsManager().registerSimulationObjects(sector);
        this.updateColliderOverlay();

        setLightingGate(sector, false);

        if (sector.staticMeshGroup) {
            this.getPhysicsManager().setEmitterWarmupGate(sector, false);
        }

        this.queueSectorWarmup(sector, sector, !!sector.staticMeshGroup);

        sector.updateMatrixWorld(true);
        freezeStaticSubtree(sector);
        yield;
        if (!this.arrSceneSectors.includes(sector)) return;

        this.stitchTerrains();
        this.sectorOcclusion.add(sector);

        const currentSector = this.getSector(this.camera.position);
        if (currentSector && this.visualizer.isEnabled()) {
            const cameraPos = this.bspHelperActive && this.bspHelperCamera ? this.bspHelperCamera.position : this.camera.position;
            const cameraFrustum = this.bspHelperActive && this.bspHelperCamera
                ? new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(this.bspHelperCamera.projectionMatrix, this.bspHelperCamera.matrixWorldInverse), WebGLCoordinateSystem, this.bspHelperCamera.reversedDepth)
                : this.frustum;

            const currentSectorMap = new Map<number, Map<number, SectorObject>>();
            if (currentSector.index) {
                const sectorXMap = new Map<number, SectorObject>();
                sectorXMap.set(currentSector.index.y, currentSector);
                currentSectorMap.set(currentSector.index.x, sectorXMap);
            }

            if (this.visualizer.getMode() === VisualizerMode.Portals) {
                this.visualizer.updatePortals(currentSectorMap, cameraPos);
            } else if (this.visualizer.getMode() === VisualizerMode.Zones) {
                this.visualizer.updateZones(currentSectorMap, cameraPos);
            } else if (this.visualizer.getMode() === VisualizerMode.Leaves) {
                this.visualizer.updateLeaves(currentSectorMap, cameraPos, cameraFrustum, this.frustumCullingEnabled);
            }
        }
        if (sector.staticMeshGroup) sector.finishLoading();
    }

    protected processSectorWarmups() {
        pollStaticLighting();
        let jobIndex = -1;
        let jobDistance = Infinity;
        const cacheVisibleMaterials = new WeakMap<THREE.Mesh, Set<number>>();

        for (let i = 0; i < this.pendingSectorWarmups.length; i++) {
            if (this.pendingSectorWarmups[i].sector.isRetired) continue;
            if (findVisibleMaterialBinding(this.pendingSectorWarmups[i].materialQueue, cacheVisibleMaterials) < 0) continue;

            const distance = this.pendingSectorWarmups[i].sector.worldBounds.distanceToPoint(this.camera.position);

            if (distance >= jobDistance) continue;

            jobIndex = i;
            jobDistance = distance;
        }

        const visibleOnly = jobIndex >= 0;

        if (!visibleOnly) {
            for (let i = 0; i < this.pendingSectorWarmups.length; i++) {
                if (this.pendingSectorWarmups[i].sector.isRetired) continue;
                const distance = this.pendingSectorWarmups[i].sector.worldBounds.distanceToPoint(this.camera.position);

                if (distance >= jobDistance) continue;

                jobIndex = i;
                jobDistance = distance;
            }
        }

        const job = jobIndex < 0 ? null : this.pendingSectorWarmups[jobIndex];
        if (!job) return;

        const deadline = performance.now() + (this.manGame.getComponent("network").isWorldLoading() ? 8 : this.manGame.getBackgroundBudget());
        while (job.materialQueue.length > 0) {
            const bindingIndex = findVisibleMaterialBinding(job.materialQueue, cacheVisibleMaterials, visibleOnly);
            if (bindingIndex < 0) return;

            const binding = job.materialQueue[bindingIndex];

            while (binding.textureQueue.length > 0) {
                const texture = binding.textureQueue.pop();

                if (job.warmedTextures.has(texture)) continue;

                this.renderer.initTexture(texture);
                job.warmedTextures.add(texture);

                if (binding.textureQueue.length > 0 && performance.now() >= deadline) return;
            }

            if (!binding.program) this.compileSectorMaterial(binding);
            if (!binding.program.isReady() || binding.shadowPrograms.some(program => !program.isReady())) {
                if (performance.now() >= deadline) return;
                continue;
            }

            job.materialQueue.splice(bindingIndex, 1);
            if (binding.materialIndex < 0) binding.object.material = binding.material;
            else (binding.object.material as THREE.Material[])[binding.materialIndex] = binding.material;

            if (performance.now() >= deadline) return;
        }

        if (job.materialQueue.length > 0) return;

        for (let i = job.lightingQueue.length - 1; i >= 0; i--) {
            const object = job.lightingQueue[i];

            object.lightingGate = true;
            if (object.needsInitialLighting()) object.update(job.sector, this.environment, this.renderer);
            if (!object.needsInitialLighting()) job.lightingQueue.splice(i, 1);
            if (performance.now() >= deadline) return;
        }

        if (job.lightingQueue.length > 0) return;

        this.pendingSectorWarmups.splice(jobIndex, 1);
        job.fallbackMaterials.forEach(material => material.dispose());

        this.queueShaderCompile(job.sector);

        if (job.releaseEmitters)
            this.getPhysicsManager().setEmitterWarmupGate(job.sector, true);

        job.sector.invalidateDoorPortals();
        this.sectorOcclusion.add(job.sector);
    }

    protected compileSectorMaterial(binding: SectorMaterialBinding_T): void {
        const object = binding.object, material = object.material;
        object.material = binding.material;
        this.applyShaderSwitches(binding.material);

        const reversed = this.renderer.state.buffers.depth.getReversed();
        tmpShaderCompileGroup.fog = this.scene.fog || tmpShaderCompileFog;
        tmpShaderCompileGroup.children.push(object);
        setReversedDepth(this.renderer, this.camera.reversedDepth);
        try {
            this.renderer.compile(tmpShaderCompileGroup, this.camera);
            binding.program = (this.renderer.properties.get(binding.material) as { currentProgram: SectorMaterialBinding_T["program"] }).currentProgram;
            if (!binding.program) throw new Error(`Missing warmed shader program for '${object.name}'.`);
            binding.shadowPrograms = this.shadowProjector.compileReceiver(this.renderer, tmpShaderCompileGroup, this.camera, object);
        } finally {
            tmpShaderCompileGroup.children.length = 0;
            setReversedDepth(this.renderer, reversed);
            object.material = material;
        }
    }

    protected queueSectorWarmup(sector: SectorObject, root: THREE.Object3D, releaseEmitters: boolean) {
        const job = stageSectorWarmup(sector, root, releaseEmitters);

        if (job.materialQueue.length > 0 || job.lightingQueue.length > 0) {
            this.pendingSectorWarmups.push(job);
            return;
        }

        setLightingGate(root, true);
        if (releaseEmitters) this.getPhysicsManager().setEmitterWarmupGate(sector, true);

        this.queueShaderCompile(root);
    }

    // polls COMPLETION_STATUS_KHR instead of gl.getProgramInfoLog directly - see checkShaderErrors above
    protected processShaderDiagnostics() {
        const gl = this.renderer.getContext() as WebGL2RenderingContext;

        if (this.parallelShaderCompileExt === undefined)
            this.parallelShaderCompileExt = this.renderer.extensions.get("KHR_parallel_shader_compile") ?? null;

        for (const program of (this.renderer.info as any).programs ?? []) {
            if (this.seenPrograms.has(program)) continue;

            this.seenPrograms.add(program);
            this.pendingShaderChecks.push(program);

            const destroy = program.destroy;

            program.destroy = () => {
                const index = this.pendingShaderChecks.indexOf(program);

                // Three's WebGLProgram.destroy deletes the handle needed by deferred diagnostics.
                if (index >= 0) {
                    this.pendingShaderChecks.splice(index, 1);
                    reportShaderErrors(gl, program);
                }
                destroy.call(program);
            };
        }

        if (this.pendingShaderChecks.length === 0) return;

        const ext = this.parallelShaderCompileExt;
        if (!ext) return; // no non-blocking way to know when it's safe to check - leave queued

        const deadline = performance.now() + 1;
        for (let i = this.pendingShaderChecks.length - 1; i >= 0; i--) {
            const program = this.pendingShaderChecks[i];

            if (!gl.getProgramParameter(program.program, ext.COMPLETION_STATUS_KHR)) continue; // still compiling, retry next frame

            this.pendingShaderChecks.splice(i, 1);
            reportShaderErrors(gl, program);
            program.getUniforms();
            if (performance.now() >= deadline) return;
        }
    }

    public *prepareSector(sector: SectorObject, root: THREE.Object3D): Generator<void, void> {
        yield* this.meshBounds.prepare(root);
        this.cacheSectorResources.set(root, collectSectorResources(root, new Set()));
        yield;

        if (root !== sector) yield* sector.prepareBatchVisibility();
    }

    // repeats addSector's staticMeshGroup-scoped bookkeeping once decodeSectorStaticMeshes runs
    public attachStaticMeshGroup(sector: SectorObject) {
        this.shadowProjector.attachReceivers(sector.staticMeshGroup);
        this.projectorRenderer.attachStaticMeshes(sector, this.scene);
        this.updateClanHallDecorations(sector.staticMeshGroup);
        retainSectorResources(sector, sector.staticMeshGroup, this.cacheSectorResources.get(sector.staticMeshGroup));

        sector.worldBounds.setFromObject(sector);

        sector.staticMeshGroup.updateMatrixWorld(true);
        this.getPhysicsManager().registerSimulationObjects(sector.staticMeshGroup);
        this.updateColliderOverlay();
        if (!freezeStaticSubtree(sector.staticMeshGroup)) unfreezeAncestors(sector.staticMeshGroup);
        this.sectorOcclusion.add(sector);

        setLightingGate(sector.staticMeshGroup, false);
        this.queueSectorWarmup(sector, sector.staticMeshGroup, true);
        sector.finishLoading();
    }

    public removeSector(sector: SectorObject) {
        sector.hasFinishedLoading = false;
        sector.traverse(object => {
            if ("cancelPendingLighting" in object) (object as any).cancelPendingLighting();
        });
        this.sectorOcclusion.remove(sector);
        this.pawnLightingStates = new WeakMap();

        for (let i = this.arrL2EventActors.length - 1; i >= 0; i--)
            if (this.arrL2EventActors[i].sector === sector) this.arrL2EventActors.splice(i, 1);

        if (sector.index)
            this.sectors.get(sector.index.x)?.delete(sector.index.y);

        const sectorIndex = this.arrLoadedSectors.indexOf(sector);

        if (sectorIndex >= 0) this.arrLoadedSectors.splice(sectorIndex, 1);

        const sceneIndex = this.arrSceneSectors.indexOf(sector);

        if (sceneIndex >= 0) this.arrSceneSectors.splice(sceneIndex, 1);

        const boundsIndex = this.sectorBounds.indexOf(sector.worldBounds);
        if (boundsIndex >= 0) this.sectorBounds.splice(boundsIndex, 1);

        const ambientSounds = sector.getComponents<AmbientSoundComponent>("ambientSound");

        for (let i = ambientSounds.length - 1; i >= 0; i--) sector.removeComponent(ambientSounds[i]);

        this.getPhysicsManager().unregisterSimulationObjects(sector);
        this.updateColliderOverlay();
        this.objectGroup.remove(sector);
        this.stitchTerrains();

        for (let i = this.pendingSectorWarmups.length - 1; i >= 0; i--) {
            const job = this.pendingSectorWarmups[i];
            if (job.sector !== sector) continue;

            restoreSectorMaterials(job);
            this.pendingSectorWarmups.splice(i, 1);
        }
    }

    public disposeSector(sector: SectorObject) {
        if (sector.levelInfoActor) {
            const volumes = new Set<ScriptValue_T>(sector.physicsVolumeActors);
            const defaultVolume = sector.levelInfoActor.getUnrealScriptProperty("PhysicsVolume");

            if (defaultVolume) volumes.add(defaultVolume);
            for (const component of this.pawnRenderables) {
                const pawn = component.getParent();

                for (const name of ["PhysicsVolume", "HeadVolume", "FootVolume"])
                    if (volumes.has(pawn.getUnrealScriptProperty(name))) pawn.setUnrealScriptProperty(name, null);
            }
        }
        sector.releasePhysicsVolumeActors();
        sector.releaseMusicVolumeActors();
        sector.releaseZoneInfoActors();
        sector.traverse(object => {
            const actor = object as CollidingMesh;

            if ((actor as any).scriptActor) (actor as any).scriptActor.release();
            if (actor.collisionActors) for (const record of actor.collisionActors) if (record.object) record.object.release();
            if (actor.isStaticMeshActor && actor.findComponent("script"))
                actor.release(!actor.getUnrealScriptProperty("bStatic") && !actor.getUnrealScriptProperty("bNoDelete"));
        });
        const soundCache = (sector as any).decodeLibrary?.soundBlobCache as Map<string, { uri: string }>;

        if (soundCache) {
            for (const entry of soundCache.values()) {
                const uri = getMintedSoundUri(entry);

                if (!uri) continue;

                this.audioManager.releaseSound(uri);
                entry.uri = null;
            }
        }

        releaseSectorResources(sector);
        sector.releaseLevelActors();
    }

    public setPawnCullingCamera(enabled: boolean): void {
        if (enabled) {
            if (!this.bspHelperCamera) this.toggleBSPHelperCamera();
            this.bspHelperCamera.position.copy(this.player.position);
            this.bspHelperCamera.quaternion.copy(this.camera.quaternion);
            this.bspHelperCamera.updateMatrixWorld(true);
        }

        this.usePawnCullingCamera = enabled;
        this.bspHelperActive = enabled;
        if (this.bspHelperCameraHelper) this.bspHelperCameraHelper.visible = false;
        this.needsUpdate = true;
    }

    public toggleBSPHelperCamera() {
        if (!this.bspHelperCamera) {
            this.bspHelperCamera = new PerspectiveCamera(this.camera.fov, this.camera.aspect, 0.1, DEFAULT_FAR);
            (this.bspHelperCamera as any)._reversedDepth = this.camera.reversedDepth;
            this.bspHelperCamera.updateProjectionMatrix();
            this.bspHelperCamera.position.copy(this.camera.position);
            this.bspHelperCamera.quaternion.copy(this.camera.quaternion);
            this.bspHelperCamera.updateMatrixWorld(true);

            this.bspHelperCameraHelper = new CameraHelper(this.bspHelperCamera);
            this.bspHelperCameraHelper.name = "BSPHelperCameraHelper";
            this.bspHelperCameraHelper.raycast = () => { };
            this.bspHelperCameraHelper.visible = false;
            this.scene.add(this.bspHelperCameraHelper);

            this.bspHelperActive = false;
        } else {
            this.bspHelperActive = !this.bspHelperActive;

            if (this.bspHelperActive) {
                if (this.bspHelperCameraHelper) {
                    this.bspHelperCameraHelper.visible = !this.usePawnCullingCamera;
                }
            } else {
                // Resume following main camera and hide helper
                this.bspHelperCamera.position.copy(this.camera.position);
                this.bspHelperCamera.quaternion.copy(this.camera.quaternion);
                this.bspHelperCamera.updateMatrixWorld(true);
                if (this.bspHelperCameraHelper) {
                    this.bspHelperCameraHelper.visible = false;
                }
            }
        }
        this.needsUpdate = true;
    }

    public setGlobalSkyObject(sky: THREE.Group) {
        this.globalSky.clear();
        this.globalSky.add(sky);
        this.globalSky.updateMatrixWorld(true);
    }

    public stitchTerrains() {
        const owners = new Map<Terrain, SectorObject>();

        for (const sector of this.arrSceneSectors) {
            sector.traverse(child => {
                if ((child as any).isTerrain)
                    owners.set(child as Terrain, sector);
                else if ((child as any).isTerrainBatch)
                    for (const terrain of (child as any).sectors as Terrain[])
                        owners.set(terrain, sector);
            });
        }

        const result = Terrain.stitchAll([...owners.keys()]);

        (window as any).terrainDebug = result;

        const sectors = new Set<SectorObject>();

        // Rebuilding settled terrain trimeshes cost roughly 160ms per sector change.
        for (const terrain of result.modified) {
            this.getPhysicsManager().refreshCollider(terrain);
            sectors.add(owners.get(terrain));
        }

        for (const sector of sectors) this.sectorOcclusion.add(sector);

        this.updateColliderOverlay();
    }
}

function addResizeListeners(manager: RenderManager) {
    global.addEventListener("resize", (manager as any).onHandleResize.bind(manager));
    (manager as any).onHandleResize();
}

// Name-keyed material caches share resources across neighbouring sectors.
const resourceRefs = new Map<Disposable_T, number>();

function retainResource(resource: Disposable_T): void {
    if ((resource as any).isTexture && !resourceRefs.has(resource)) retainSharedTextureBuffer(resource as THREE.Texture);
    resourceRefs.set(resource, (resourceRefs.get(resource) ?? 0) + 1);
}

function releaseResource(resource: Disposable_T): void {
    const refs = resourceRefs.get(resource);

    if (!refs) throw new Error(`Cannot release an unretained render resource.`);
    if (refs > 1) {
        resourceRefs.set(resource, refs - 1);
        return;
    }

    resourceRefs.delete(resource);
    resource.dispose();
}

function collectMaterialResources(material: THREE.Material, target: Set<Disposable_T>) {
    if (target.has(material)) return;

    // Uniform textures may be nested under transform chains and sprite-sheet slots.
    const textures = new Set<THREE.Texture>();

    collectMaterialTextures(material, textures, new WeakSet());
    for (const texture of textures) target.add(texture);

    target.add(material);
}

function collectSectorResources(root: THREE.Object3D, target: Set<Disposable_T>) {
    root.traverse(child => {
        const mesh = child as THREE.Mesh;

        if (!(mesh as any).isMesh && !(child as any).isLine && !(child as any).isPoints) return;

        if (mesh.geometry) target.add(mesh.geometry);
        if ((mesh as any).sortedIndexBuffers) (mesh as any).sortedIndexBuffers.forEach((buffer: Disposable_T) => target.add(buffer));
        if ((child as AgitStaticMeshActor).isAgitStaticMeshActor) target.add((child as AgitStaticMeshActor).emptyGeometry);

        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

        for (const material of materials) {
            if (!material) continue;

            collectMaterialResources(material, target);
        }
    });

    return target;
}

function collectCelestialResources(sector: SectorObject, target: Set<Disposable_T>) {
    for (const celestial of sector.celestials) {
        if (celestial.sprite?.isTexture) target.add(celestial.sprite);

        const materials = Array.isArray(celestial.material) ? celestial.material : [celestial.material];

        for (const material of materials) {
            if (!material) continue;

            collectMaterialResources(material, target);
        }
    }
}

// Retain twice safely because progressive static meshes arrive after the sector root.
function retainSectorResources(sector: SectorObject, root: THREE.Object3D, resources = collectSectorResources(root, new Set())) {
    if (root === sector) {
        collectCelestialResources(sector, resources);
        for (const flare of sector.lensFlares) resources.add(flare.texture);
        for (const projector of sector.projectors) resources.add(projector.texture);
    }

    for (const resource of resources) {
        if (sector.retainedResources.has(resource)) continue;

        sector.retainedResources.add(resource);
        retainResource(resource);
    }
}

function releaseSectorResources(sector: SectorObject) {
    for (const resource of sector.retainedResources) releaseResource(resource);

    sector.retainedResources.clear();
}

// procedural maps nest several levels deep (uniforms.shDiffuse.value.map.texture), needs a real walk
function collectTexturesDeep(value: any, textures: Set<THREE.Texture>, seen: WeakSet<object>): void {
    if (!value || typeof value !== "object" || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return;
    if (value.isTexture) {
        textures.add(value);
        return;
    }
    if (seen.has(value)) return;

    seen.add(value);

    for (const nested of Object.values(value)) collectTexturesDeep(nested, textures, seen);
}

function collectMaterialTextures(material: THREE.Material, textures: Set<THREE.Texture>, seen: WeakSet<object>): void {
    for (const value of Object.values(material)) {
        if ((value as THREE.Texture)?.isTexture) textures.add(value as THREE.Texture);
    }

    if ((material as any).uniforms) collectTexturesDeep(getLocalUniforms((material as any).uniforms), textures, seen);
    if ((material as any).sprites) collectTexturesDeep((material as any).sprites, textures, seen);
    if ((material as any).arrLightmaps) collectTexturesDeep((material as any).arrLightmaps, textures, seen);
}

function isAmbientOcclusionStatic(object: any): boolean {
    return (object.isBSPSection || object.isTerrain || object.isTerrainBatch || object.isTerrainDecoration || object.isStaticMeshActor)
        && !object.actorRenderable && !object.isSkinnedMesh && !object.isMovableObject && !object.isRotatingObject && !object.isVehicleMesh && !object.isAgitStaticMeshActor;
}

function setReversedDepth(renderer: WebGLRenderer, reversedDepth: boolean) {
    const depth = renderer.state.buffers.depth;
    depth.setReversed(reversedDepth);
    depth.setClear(1);
}

function stageSectorWarmup(sector: SectorObject, root: THREE.Object3D, releaseEmitters: boolean): SectorWarmup_T {
    const materialQueue: SectorMaterialBinding_T[] = [];
    const lightingQueue: any[] = [];
    const fallbackCache = new Map<string, MeshBasicMaterial>();
    const cacheMaterialTextures = new Map<THREE.Material, THREE.Texture[]>();

    root.traverse(child => {
        if ("computeLighting" in child) lightingQueue.push(child);

        if ((child as any).isTerrainBatch) {
            for (const terrainSector of (child as any).sectors ?? [])
                lightingQueue.push(terrainSector);
        }

        const mesh = child as THREE.Mesh;

        if (!(mesh as any).isMesh) return;

        for (let parent = child.parent; parent && parent !== root.parent; parent = parent.parent)
            if ((parent as any).particlePool) return;

        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const materialTextures = new Array<THREE.Texture[]>(materials.length);

        for (let i = 0; i < materials.length; i++) {
            const material = materials[i];
            if (!material) continue;

            let textures = cacheMaterialTextures.get(material);

            if (!textures) {
                const collected = new Set<THREE.Texture>();
                collectMaterialTextures(material, collected, new WeakSet());
                cacheMaterialTextures.set(material, textures = Array.from(collected));
            }
            if (textures.length === 0) continue;

            materialTextures[i] = textures.slice();
        }

        if (!materialTextures.some(Boolean)) return;

        const vertexColors = !!mesh.geometry?.getAttribute("color");
        const fallback = materials.map((material, materialIndex) => {
            if (!material || !materialTextures[materialIndex]) return material;

            const key = [material.visible, material.side, material.transparent, material.depthTest, material.depthWrite, material.blending, vertexColors].join(":");
            let fallbackMaterial = fallbackCache.get(key);

            if (!fallbackMaterial) {
                fallbackMaterial = new MeshBasicMaterial({ color: 0x777777, side: material.side, transparent: material.transparent, alphaHash: !material.transparent, opacity: material.transparent ? 0.5 : 1, depthTest: material.depthTest, depthWrite: material.depthWrite, vertexColors });
                fallbackMaterial.visible = material.visible;
                fallbackMaterial.blending = material.blending;
                (fallbackMaterial as any).isSectorFallbackMaterial = true;
                fallbackCache.set(key, fallbackMaterial);
            }

            return fallbackMaterial;
        });

        if (Array.isArray(mesh.material)) {
            for (let i = 0; i < materials.length; i++)
                if (fallback[i] !== materials[i])
                    materialQueue.push({ object: mesh, material: materials[i], materialIndex: i, textureQueue: materialTextures[i] });
        } else if (fallback[0] !== materials[0]) {
            materialQueue.push({ object: mesh, material: materials[0], materialIndex: -1, textureQueue: materialTextures[0] });
        }

        mesh.material = Array.isArray(mesh.material) ? fallback : fallback[0];
    });

    return { sector, root, materialQueue, warmedTextures: new Set(), lightingQueue, fallbackMaterials: new Set(fallbackCache.values()), releaseEmitters };
}

function restoreSectorMaterials(job: SectorWarmup_T): void {
    for (const binding of job.materialQueue) {
        if (binding.materialIndex < 0) binding.object.material = binding.material;
        else (binding.object.material as THREE.Material[])[binding.materialIndex] = binding.material;
    }

    job.materialQueue.length = 0;
    job.fallbackMaterials.forEach(material => material.dispose());
}

// merged Terrain sectors aren't in the scene graph anymore, so isTerrainBatch's .sectors needs gating directly
function setLightingGate(root: THREE.Object3D, allowed: boolean) {
    root.traverse(child => {
        if ("computeLighting" in child) (child as any).lightingGate = allowed;

        if ((child as any).isTerrainBatch) {
            for (const terrainSector of (child as any).sectors ?? [])
                terrainSector.lightingGate = allowed;
        }
    });
}

// mirrors the check three's WebGLProgram itself does behind renderer.debug.checkShaderErrors
function reportShaderErrors(gl: WebGL2RenderingContext, program: any) {
    if (gl.getProgramParameter(program.program, gl.LINK_STATUS)) return;

    console.error(
        `[shader] link error in '${program.name}' (cacheKey=${program.cacheKey}):\n` +
        `Program Info Log: ${gl.getProgramInfoLog(program.program)}\n` +
        `Vertex Shader Log: ${gl.getShaderInfoLog(program.vertexShader)}\n` +
        `Fragment Shader Log: ${gl.getShaderInfoLog(program.fragmentShader)}`
    );
}

export default RenderManager;
