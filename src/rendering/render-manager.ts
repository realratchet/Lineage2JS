import { getClientVersion } from "../assets/asset-source";
import type { PawnCrowdMesh } from "../objects/pawn-crowd";
import ScreenFadeComponent from "./components/screen-fade-component";
import ViewShakeComponent from "./components/view-shake-component";
import SkillLightProbe from "./skill-light-probe";
import { disposeStaticLighting } from "./static-lighting";
import ParticleRefraction, { type RefractionMaterial_T } from "./particle-refraction";
import NameplateDepth from "./nameplate-depth";
import TranslucentRenderList from "./translucent-render-list";
import TerrainDecorationRenderList from "./terrain-decoration-render-list";
import TerrainDecorationBatcher from "./terrain-decoration-batcher";
import TerrainWind from "./terrain-wind";
import FogInfoVolumes from "./fog-info-volumes";
import WorldVisibilityComponent from "./components/world-visibility-component";
import SectorWarmupComponent, { collectMaterialTextures, setLightingGate, setReversedDepth } from "./components/sector-warmup-component";
import { ENetMode_T } from "@l2js/engine/contracts/actor";
import "./ue2-conventions";
import { setTerrainTextureUnits } from "../materials/mesh-terrain-material/mesh-terrain-material";
import "../materials/shader-chunks/register-chunks";
import { ColorManagement, WebGLRenderer, LinearSRGBColorSpace, PerspectiveCamera, Vector2, Scene, Mesh, type InstancedBufferGeometry, BoxGeometry, Vector3, Frustum, Matrix4, Object3D, Box3, Camera, Color, NormalBlending, AnimationClip, CameraHelper, Fog, MathUtils, WebGLRenderTarget, RGBAFormat, LinearFilter, Sphere, Quaternion, DepthTexture, FloatType, WebGLCoordinateSystem } from "three";
import type { RenderItem } from "three/src/renderers/webgl/WebGLRenderLists.js";
import PostProcessingComponent from "@chronicle/rendering/components/post-processing-component";
import type { AmbientOcclusionMode_T } from "@l2js/engine/contracts/config";
import GLOBAL_UNIFORMS from "../materials/global-uniforms";
import type Player from "../player";
import LocalPlayerComponent from "./components/local-player-component";
import type BaseActor from "../base-actor";
import type CollidingMesh from "../objects/colliding-mesh";
import { VisualizerMode, type LeafVisualizerDetail, type EmitterDebugInfo_T, type default as Visualizer } from "./visualizer";
import RenderDebugComponent from "./components/render-debug-component";
import L2Environment, { CLIPPING_RANGE_SCALE } from "@chronicle/rendering/l2-env";
import EnvironmentPresentationComponent from "./components/environment-presentation-component";
import CoronaRenderer from "./corona-renderer";
import SkyRenderer from "@chronicle/rendering/sky-renderer";
import WaterReflection from "@chronicle/rendering/water-reflection";
import Terrain from "../objects/terrain";
import { ColorByte } from "../utils/color-byte";
import EnvInfo from "./env-info";
import type AudioManager from "../audio/audio-manager";
import ReverbEnvironment from "../audio/reverb-environment";
import { getMintedSoundUri } from "../assets/sound-uris";
import { retainSharedTextureBuffer } from "../assets/decoders/texture-decoder";
import { setUseTrilinear, setTextureDetail } from "../materials/texture-settings";
import InstancedSpriteBatcher from "../objects/emitters/instanced-sprite-batcher";
import type MovableObject from "../objects/movable-object";
import type AgitStaticMeshActor from "../objects/agit-static-mesh-actor";
import ColliderOverlay from "./collider-overlay";
import type PhysicsManager from "../physics/physics-manager";
import LitSkinnedMesh from "../objects/lit-skinned-mesh";
import boneAtlas from "../objects/bone-atlas";
import SkeletalAnimationMixer from "../objects/skeletal-animation-mixer";
import { isInShadowRange } from "../objects/shadow-projector";
import type GroundPickup from "../objects/ground-pickup";
import ProjectorComponent from "./components/projector-component";
import PawnCrowdComponent from "@chronicle/rendering/components/pawn-crowd-component";
import type PawnMesh from "../objects/pawn-mesh";
import type DynamicLight from "../objects/dynamic-light";
import { ALPHA_CORE_REF, NUM_ACTOR_LIGHTS, usesAlphaCore, type default as MeshStaticMaterial } from "../materials/mesh-static-material/mesh-static-material";
import type { SectorClippingRanges_T, SectorObject } from "../objects/zone-object";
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
import type NpcLifecycleComponent from "../objects/components/npc-lifecycle-component";
import { getProperty, setProperty, unregisterLevelActor, type ScriptHost_T, type ScriptValue_T } from "../ue-script/vm";
import ActorOwnershipComponent from "../objects/components/actor-ownership-component";
import { setScriptObjectProperty } from "../objects/actor-properties";
import type PawnAttackComponent from "../objects/components/pawn-attack-component";
import type SkillVisualEffect from "@l2js/engine/skills/skill-visual-effect";
import NPawnLightComponent from "@chronicle/rendering/components/pawn-light-component";
import AmbientSoundComponent from "../audio/components/ambient-sound-component";
import type HairSimulationComponent from "../objects/components/hair-simulation-component";
import type { INpcDefinition, INpcEquipment } from "@l2js/engine/contracts/pawn";
import type { IAnimationViewShakeNotifyDecodeInfo, IAnimationScreenFadeNotifyDecodeInfo } from "@l2js/engine/contracts/anim-notify";
import HudComponent from "./components/hud-component";
import QuestArrowComponent from "./components/quest-arrow-component";
import ViewportWindow from "./viewport-window";
import type PawnFishingComponent from "../objects/components/pawn-fishing-component";

export type HTMLViewportElement_T = HTMLDivElement;

// const tmpBox = new Box3();
const tmpCamDir = new Vector3();
const tmpFarPoint = new Vector3();
const tmpPawnWorldPos = new Vector3();
const tmpPlayerLocation = new Vector3();
const tmpPawnViewOrigin = new Vector3();
const tmpAudioViewOrigin = new Vector3();
const tmpAudioListenerOrigin = new Vector3();
const tmpPawnSunAmbient = new ColorByte();
const arrSectorIndex: [number, number] = [0, 0];
const arrPawnLights: DynamicLight[] = [];
const arrLightingObjects: THREE.Object3D[] = [];
const arrPawnEffects: Object3D[] = [];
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

const DEFAULT_FAR = 65536; // Core.dll FAR_CLIPPING_PLANE 0x101cff8c.
const SECTOR_FADE_MS = 1000;
const DEFAULT_CLEAR_COLOR = 0x0c0c0c;
const MAX_MODEL_CHANGES = 8; // pawns per frame, each change merges its parts again
const DEFAULT_HORIZONTAL_FOV = 60; // Matches user.ini DefaultFOV/DesiredFOV (was 90 from l2.ini)

const PAWN_LIGHTING_MOVE_DISTANCE_SQ = 144;
const MAX_MOVING_PAWN_RELIGHTS = 20;

const SWITCH_SKILL_LIGHTS = 1;
const SWITCH_ENHANCED_FOG = 2;

type SwitchedMaterial_T = THREE.ShaderMaterial & { shaderSwitches?: number, isStaticMeshMaterial?: boolean, isTerrainMaterial?: boolean };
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
    lightingSunlight: boolean,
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
const frozenUpdateMatrixWorld = function () { };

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

const minimumFrameRateKey = `option:IsKeepMinFrameRate:${getClientVersion()}`;
const minimumFrameRateClipping: SectorClippingRanges_T = {
    terrain: (4 * CLIPPING_RANGE_SCALE) ** 2,
    staticMesh: 2 * CLIPPING_RANGE_SCALE,
    staticMeshLod: 4 * CLIPPING_RANGE_SCALE
}; // Engine 0x1052c040, 0x1061f1f5..0x1061f2df, 0x106b2669..0x106b27a6.

export class RenderManager implements IEngineComponent<GameManager> {
    public readonly renderer: THREE.WebGLRenderer;
    public readonly viewport: HTMLViewportElement_T;
    public readonly lastSize = new Vector2();

    public readonly camera = new PerspectiveCamera(DEFAULT_HORIZONTAL_FOV, 1, 0.1, DEFAULT_FAR);
    public readonly cameraTarget = new Vector3(-87086.51708877791, 239936.94718888338, -3685.930229617832);
    public bspHelperCamera: PerspectiveCamera | null = null;
    public bspHelperCameraHelper: CameraHelper | null = null;
    public bspHelperActive: boolean = false;
    public get visualizer(): Visualizer { return this.renderDebug.getVisualizer(); }

    public readonly scene = new Scene();
    public readonly objectGroup = new Object3D();
    public readonly mixer = new SkeletalAnimationMixer(this.scene);
    public readonly skyRenderer = new SkyRenderer();
    public readonly waterReflection = new WaterReflection();
    public hasWaterReflection() { return this.waterReflection.available; }
    public setWaterReflection(mode: number) {
        this.waterReflection.setMode(mode);
        this.needsUpdate = true;
    }
    protected readonly coronas = new CoronaRenderer();
    public get globalSky() { return this.skyRenderer.globalSky; }
    public readonly skillLightProbe = new SkillLightProbe();

    public get player(): Player { return this.localPlayer.getPlayer(); }
    public readonly questArrow = new QuestArrowComponent(this);
    public get nameplateScene() { return this.nameplateDepth.scene; }
    public get radar() { return this.hud.radar; }
    public get overHeadAlarm() { return this.hud.overHeadAlarm; }

    public get audioManager(): AudioManager { return this.manGame.getComponent("audio"); }

    public needsUpdate: boolean = true;
    public isPersistentRendering: boolean = true;
    public get keepMinFrameRate() { return this.minimumFrameRate || this.projectors.keepMinFrameRate; }
    public set keepMinFrameRate(enabled: boolean) { this.projectors.keepMinFrameRate = enabled; }
    public frustumCullingEnabled: boolean = true;
    public enableZoneCulling = true;

    protected manGame: GameManager;
    protected manPhysics: PhysicsManager = null;
    protected manUI: UIManager = null;
    protected manInput: InputManager = null;

    protected pixelRatio: number = global.devicePixelRatio;
    protected viewportWindow: ViewportWindow = null;
    protected viewportSceneCanvas: HTMLCanvasElement = null;

    protected minimumFrameRate = localStorage.getItem(minimumFrameRateKey) === "true";
    protected configuredTextureDetail = 0;
    protected configuredPawnRange: number = null;
    protected configuredRenderDeco = true;
    protected configuredExtendedGroundDetail = false;
    protected configuredPawnShadow = false;
    protected configuredExtendedShadows = false;
    protected configuredPostProcessType = 0;
    protected reducePawnModels = false;
    protected skipPawnAnimations = false;
    protected hasReducedModels = false;

    protected isRendering = false;
    protected isRenderingFrame = false;
    protected lastObjectUpdateTime = -1;

    protected horizontalFov = DEFAULT_HORIZONTAL_FOV;
    protected fovMaxAspect = Infinity;
    protected worldCamera: Camera = null;
    protected readonly viewShake = new ViewShakeComponent(this.camera);
    protected usePawnCullingCamera = false;
    protected readonly frustum = new Frustum();
    protected readonly lastProjectionScreenMatrix = new Matrix4();

    protected readonly worldVisibility: WorldVisibilityComponent;
    protected readonly sectors = new Map<number, Map<number, SectorObject>>();
    protected level: SectorObject = null;
    protected levelTimeSeconds = 0;
    protected readonly arrLoadedSectors: SectorObject[] = [];
    protected readonly arrSceneSectors: SectorObject[] = [];
    protected sectorBounds = new Array<THREE.Box3>();
    protected readonly neighborVisibilitySectors: SectorObject[] = [];
    protected neighborVisibilityCursor = 0;
    protected sectorFadeTime = 0;
    protected readonly cacheSectorResources = new WeakMap<THREE.Object3D, Set<Disposable_T>>();
    protected readonly arrL2EventActors: { actor: Object3D & ScriptHost_T, sector: SectorObject }[] = [];

    protected environment: L2Environment;
    protected readonly environmentPresentation: EnvironmentPresentationComponent;
    protected fogInfoVolumes: FogInfoVolumes = null;
    protected readonly reverbEnvironment = new ReverbEnvironment();

    protected readonly sectorWarmup: SectorWarmupComponent;
    protected readonly postProcessing: PostProcessingComponent;
    protected postProcessPending = false;
    protected mainRenderTarget: WebGLRenderTarget;

    protected readonly projectors: ProjectorComponent = new ProjectorComponent(this.scene, position => this.getSector(position), () => this.manGame.getComponent("gui"));
    protected readonly meshBounds = this.projectors.meshBounds;
    protected readonly terrainDecorationRenderList = new TerrainDecorationRenderList(this.meshBounds);
    protected readonly terrainDecorationBatcher = new TerrainDecorationBatcher(this.projectors);
    protected terrainDecorationInspect: { decoration: TerrainDecoration, draw: (peers: Set<TerrainDecoration>, transparent: RenderItem[]) => void } = null;
    protected readonly terrainWind: TerrainWind;
    protected readonly translucentRenderList = new TranslucentRenderList();
    protected readonly arrAlphaCores: any[] = [];
    protected alphaCoreCount = 0;
    protected sortTransparent = true;
    protected staticMeshLod = false;
    protected renderDeco = !this.minimumFrameRate;
    protected extendedGroundDetail = false;

    protected readonly localPlayer = new LocalPlayerComponent(this, this.scene, () => this.manGame.getComponent("asset").playerController);
    protected readonly crowd: PawnCrowdComponent;
    protected get pawnRenderables() { return this.crowd.pawnRenderables; }
    protected readonly actorMeshes = new Set<ActorMeshComponent>();
    protected readonly pickups = new Set<GroundPickup>();
    protected pawnRelightDistanceSq = 0; // retail relights on any root bone movement
    protected pawnLightingStates = new WeakMap<THREE.Object3D, PawnLightingState_T>();
    protected readonly pendingPawnLighting = new Set<PawnRenderableComponent>();

    protected isUpdatingMixer = false;
    protected readonly deferredMixerOperations: (() => void)[] = [];
    protected readonly hairSimulations = new Set<HairSimulationComponent>();
    protected readonly pawnFishing = new Set<PawnFishingComponent>();

    protected readonly particleBatcher = new InstancedSpriteBatcher(true);
    protected readonly visibleWorldBatchEmitters: any[] = [];
    protected readonly arrViewportBatchEmitters: any[] = [];
    protected readonly particleRefraction = new ParticleRefraction();
    protected readonly retainedSkillVisuals = new Map<SkillVisualEffect, { effects: Object3D[], caster: BaseActor }>();
    protected readonly transientResources = new WeakMap<Object3D, Set<Disposable_T>>();

    protected readonly hud = new HudComponent();
    protected readonly nameplateDepth: NameplateDepth;
    protected readonly screenFade: ScreenFadeComponent;

    protected activeMusicId: number = -1;
    protected isZoneMusicEnabled = true;
    protected isVehicleMusicEnabled = false;
    protected readonly lastListenerPos = new Vector3(Infinity, Infinity, Infinity);
    protected readonly lastListenerQuat = new Quaternion(0, 0, 0, 0);

    protected readonly renderDebug: RenderDebugComponent;
    protected static readonly EMITTER_DEBUG_MAX = 80;
    protected readonly manuallyHiddenEmitterUuids: Set<string> = new Set();
    protected readonly colliderOverlay = new ColliderOverlay();
    protected showColliders = false;

    public getDomElement() { return this.renderer.domElement; }

    public getWaterEffects(): WaterEffectsComponent { return this.localPlayer.getWaterEffects(); }
    public setPlayer(player: Player): void { this.localPlayer.setPlayer(player); }

    public getPhysicsManager(): PhysicsManager { return this.manPhysics || (this.manPhysics = this.manGame.getComponent("physics")); }
    public getInputManager(): InputManager { return this.manInput || (this.manInput = this.manGame.getComponent("input")); }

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

        this.terrainWind = new TerrainWind(this.renderer);

        (this.camera as any)._reversedDepth = this.renderer.capabilities.reversedDepthBuffer;
        this.camera.updateProjectionMatrix();
        const render = this.renderer.render;
        this.crowd = new PawnCrowdComponent(this.renderer, this.scene, this.projectors, this.sectors, actor => this.resolvePawnLocation(actor), () => this.manGame.getComponent("asset").userConfig.clippingRange.pawn);
        this.renderer.render = (scene, camera) => {
            setReversedDepth(this.renderer, camera.reversedDepth);
            if (scene !== this.scene) {
                render.call(this.renderer, scene, camera);
                return;
            }

            this.worldCamera = camera;
            this.crowd.begin();
            try {
                this.projectors.prepare(this.arrSceneSectors);
                this.particleBatcher.prepareRender(this.renderer, this.sortTransparent);
                render.call(this.renderer, scene, camera);
            } finally {
                this.projectors.finish();
            }
        };
        this.environmentPresentation = new EnvironmentPresentationComponent(this.renderer, this.scene, this.camera, this.skyRenderer, DEFAULT_FAR, {
            getPawnFogPosition: () => this.manGame.getComponent("network")?.isInWorld() && this.getInputManager().isFollowingPlayer() && this.getInputManager().isUsingOrbitControls() ? this.player.position : null,
            getFogPreset: () => this.getFogPreset(),
            isEnhancedFog: () => !!this.fogInfoVolumes,
            getSector: position => this.getSector(position),
            getSectorByCoords: (x, y) => this.getSectorByCoords(x, y),
            isStreaming: () => this.manGame.getComponent("asset").getStreaming(),
            isAreaLoaded: position => this.manGame.getComponent("asset").isAreaLoaded(this, position),
            setUnderwater: (volume, cellophane) => {
                this.getWaterEffects().underWaterEffect.setVolume(volume, cellophane);
                this.audioManager.setUnderwater(!!volume);
            }
        });
        this.nameplateDepth = new NameplateDepth(this.renderer);
        this.worldVisibility = new WorldVisibilityComponent(this.renderer, this.meshBounds);
        this.sectorWarmup = new SectorWarmupComponent(this.renderer, this.scene, this.camera, this.particleBatcher, this.projectors, {
            applyShaderSwitches: material => this.applyShaderSwitches(material),
            getBudget: () => this.manGame.getComponent("network").isWorldLoading() ? 8 : this.manGame.getBackgroundBudget(),
            releaseEmitters: sector => this.getPhysicsManager().setEmitterWarmupGate(sector, true),
            onSectorReady: sector => this.worldVisibility.addSector(sector)
        });
        this.renderer.domElement.addEventListener("webglcontextlost", () => {
            this.terrainDecorationBatcher.clear();
            this.particleBatcher.onContextLost();
        });
        this.renderer.domElement.addEventListener("webglcontextrestored", () => {
            this.renderer.setClearColor(DEFAULT_CLEAR_COLOR); // three restores a transparent one
            this.terrainWind.reset();
            this.projectors.onContextRestored();
            this.postProcessing.onContextRestored();
            this.sectorWarmup.onContextRestored();
            this.installWorldRenderListSort();
            this.needsUpdate = true;
        });
        this.setBatchAngleCulling(5);
        this.setPortalCulling(true);
        const renderBufferDirect = this.renderer.renderBufferDirect;
        this.renderer.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
            if (group && group.count === 0) return;
            if (this.waterReflection.active && (object as any).isBSPSection) {
                const sheet = this.waterReflection.getSheet(object);
                if (sheet && camera === this.waterReflection.camera) return;
                if (sheet?.material && camera === this.camera && scene === this.scene) material = sheet.material;
            }
            const crowdMesh = object as PawnCrowdMesh;
            if (crowdMesh.isPawnCrowdMesh && crowdMesh.ordered) {
                this.applyShaderSwitches(material);
                this.crowd.drawOrdered(scene, camera, group, renderBufferDirect, !!this.nameplateDepth.getTexture());
                return;
            }
            if (!this.crowd.prepareDraw(scene, object, material, group)) return;

            this.applyShaderSwitches(material);
            if (scene === this.scene || scene === this.nameplateScene) this.nameplateDepth.beforeRender(material, object); // a fading pawn in the shadow pass made it copy the 256x256 shadow depth
            const mesh = object as LitSkinnedMesh, skinAtlasOffset = mesh.isLitSkinnedMesh && (material as MeshStaticMaterial).uniforms?.pawnSkinAtlasOffset;
            const atlasSkeleton = skinAtlasOffset && skinAtlasOffset.value >= 0 ? mesh.skeleton : null;
            const previousBoneTexture = atlasSkeleton?.boneTexture;
            if (atlasSkeleton) atlasSkeleton.boneTexture = boneAtlas.getTexture() as THREE.DataTexture;
            try {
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
                if (scene === this.scene && material.transparent && mesh.isLitSkinnedMesh)
                    this.nameplateDepth.drawHairDepth(renderBufferDirect, camera, this.scene, geometry, material, mesh, group);
            } finally {
                if (atlasSkeleton) {
                    atlasSkeleton.boneTexture = previousBoneTexture;
                    (skinAtlasOffset as THREE.IUniform).value = -1;
                }
            }
            this.onWorldDraw(camera, scene, geometry, material, object, group);
        };

        const dispose = this.renderer.dispose;
        this.renderer.dispose = () => {
            this.skillLightProbe.dispose();
            this.particleBatcher.dispose();
            this.terrainDecorationBatcher.dispose();
            this.terrainWind.dispose();
            this.fogInfoVolumes?.dispose();
            this.crowd.dispose();
            this.projectors.dispose();
            disposeStaticLighting(this.renderer);
            this.nameplateDepth.dispose();
            this.postProcessing.dispose();
            this.skyRenderer.dispose();
            this.waterReflection.dispose();
            this.coronas.dispose();
            this.hud.dispose();
            this.mainRenderTarget.dispose();
            this.particleRefraction.dispose();
            this.worldVisibility.dispose();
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
        this.installWorldRenderListSort();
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

        this.postProcessing = new PostProcessingComponent(this.nameplateDepth, this.renderer.capabilities.isWebGL2 ? 4 : 0, this.camera.reversedDepth);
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
        this.crowd.attach();
        this.scene.add(this.colliderOverlay);
        this.localPlayer.attachWaterEffects();
        this.objectGroup.add(this.particleBatcher.root);
        this.mixer.addEventListener("finished", (event: any) => {
            let object = event.action.getRoot() as Object3D;

            while (object && !(object as any).isActor) object = object.parent;
            if (object) (object as BaseActor).onAnimationFinished(event.action);
        });

        this.renderDebug = new RenderDebugComponent(this.scene, {
            setEmitterVisible: (uuid, visible) => this.setEmitterVisible(uuid, visible),
            setAllEmittersVisible: visible => this.setAllEmittersVisible(visible),
            setAmbientSoundMuted: (id, muted) => this.audioManager.setAmbientSoundMuted(id, muted),
            setAllAmbientSoundsMuted: muted => this.audioManager.setAllAmbientSoundsMuted(muted),
            attach: visualizer => this.getParent().getComponent("ui").attachVisualizerDebugElements(visualizer),
            getSoundZone: () => this.reverbEnvironment.getSoundZone(this.audioManager),
            collectEmitters: () => this.collectEmitterDebugInfo()
        });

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
        this.screenFade = new ScreenFadeComponent(viewport, () => this.manGame.getCurrentTime());

        this.localPlayer.attachPlayer();

        addResizeListeners(this);
    }

    protected installWorldRenderListSort(): void {
        const worldList = this.renderer.renderLists.get(this.scene, 0), sortWorldList = worldList.sort;
        const arrPawnHair: RenderItem[] = [];
        (worldList as any).projectSkinnedMesh = (mesh: PawnMesh, camera: Camera) => mesh.isPawnMesh && !this.scene.overrideMaterial && this.crowd.projectMesh(mesh, camera);
        worldList.sort = (opaque, transparent) => {
            (sortWorldList as (a: typeof opaque, b: typeof transparent) => void)(opaque, transparent);
            // Engine 0x1065238d draws opaque actors before the translucent world list.
            let count = 0, coreCount = 0, promotedCount = 0;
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
                if ((item.material as SwitchedMaterial_T).isTerrainMaterial) {
                    worldList.opaque.push(item);
                    continue;
                }
                const actor = (item.object as LitSkinnedMesh).actorRenderable;
                if (actor && actor.isOpaque() && item.material.blending === NormalBlending && item.material.depthWrite) {
                    promotedCount++;
                    if ((item.object as LitSkinnedMesh).isHair) arrPawnHair.push(item);
                    else worldList.opaque.push(item);
                } else worldList.transparent[count++] = item;
            }
            // L2.elf_hair.trace 7000757–7000797 draws the clothing before the depth-writing hair.
            for (const item of arrPawnHair) worldList.opaque.push(item);
            arrPawnHair.length = 0;
            worldList.transparent.length = count;
            if (this.sortTransparent) this.translucentRenderList.sort(worldList.transparent, this.worldCamera, this.arrSceneSectors);
            if (this.worldVisibility.needsFiltering()) {
                const camera = this.worldCamera === this.camera && this.bspHelperCamera && this.bspHelperActive ? this.bspHelperCamera : this.worldCamera;
                this.worldVisibility.filter(worldList, camera, this.getSector(camera.position));
            }
            if (this.sortTransparent) this.translucentRenderList.mergeBatches(worldList.transparent, this.worldCamera as PerspectiveCamera, this.meshBounds);
            this.worldVisibility.prepareDecorations(worldList);
            this.terrainDecorationRenderList.sort(worldList.transparent, this.sortTransparent ? this.worldCamera as PerspectiveCamera : null);
            if (this.sortTransparent)
                this.particleBatcher.merge(worldList.transparent, this.renderer, this.worldCamera);
            this.worldVisibility.sort(worldList.opaque);
            if (this.postProcessing.hasWorldPasses() && this.worldCamera === this.camera && this.renderer.getRenderTarget() === this.postProcessing.getWorldTarget())
                this.postProcessing.insertWorldPasses(worldList.opaque, this.camera);
            if (this.sortTransparent)
                this.terrainDecorationBatcher.merge(worldList.opaque, worldList.transparent, this.renderer, this.worldCamera);
            if (promotedCount >= 2 && this.worldCamera === this.camera && !this.scene.overrideMaterial && !worldList.transmissive.length)
                this.crowd.orderBlended(worldList.opaque, this.worldCamera);
            this.projectors.insertBatch(worldList.opaque, this.postProcessing.getLightShaftItem()); // the shafts add light in front of the shadows
            if (this.terrainDecorationInspect && this.worldCamera === this.camera) {
                const { decoration, draw } = this.terrainDecorationInspect;
                draw(this.terrainDecorationBatcher.getPeers(decoration, worldList.opaque, worldList.transparent), worldList.transparent);
            }
        };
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

    protected refreshVisualizer(leavesOnly = false): void {
        const helperCamera = this.bspHelperActive ? this.bspHelperCamera : null;
        this.renderDebug.refresh(this.getSector(this.camera.position), this.camera, this.frustum, helperCamera, this.frustumCullingEnabled, leavesOnly, this.environmentPresentation.activeFogId);
    }

    public getActiveMusicId(): number { return this.activeMusicId; }

    protected updateZoneMusic(currentTime: number, _deltaTime: number): void {
        const musicPosition = this.getInputManager().isFollowingPlayer() ? this.player.position : this.camera.position;
        const musicSector = this.getSector(musicPosition);
        const musicInfo = this.isVehicleMusicEnabled ? { musicId: 0, isLooped: true, isForced: true } : musicSector ? musicSector.getMusicIdAt(musicPosition) : { musicId: -1, isLooped: false, isForced: false };
        const musicId = musicInfo.musicId ?? -1;

        if (this.isZoneMusicEnabled && musicId !== this.activeMusicId && !this.audioManager.isServerMusicPlaying()) {
            this.activeMusicId = musicId;

            if (musicId >= 0) {
                // console.log(`[Music] Playing track ${musicId} (forced: ${musicInfo.isForced})`);
                this.audioManager.playMusic(musicId, musicInfo.isLooped, musicInfo.isForced, currentTime);
            } else {
                // console.log(`[Music] Letting current track finish (left music volume)`);
                this.audioManager.letTrackFinish();
            }
        }
    }

    public cancelMusic(): void {
        this.activeMusicId = null;
        this.audioManager.cancelMusic();
    }

    public cutCamera(): void { this.environmentPresentation.isCameraCut = true; }

    public setZoneMusicEnabled(isEnabled: boolean): void {
        this.isZoneMusicEnabled = isEnabled;
        if (!isEnabled) this.cancelMusic();
    }

    public setVehicleMusicEnabled(isEnabled: boolean): void { this.isVehicleMusicEnabled = isEnabled; }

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
        this.postProcessing.setSize(rtWidth, rtHeight);
        this.getDomElement().style.display = oldStyle;
        this.needsUpdate = true;
    }

    public screenFadeOut(duration: number, color: readonly number[], done: () => void = null): boolean {
        if (!this.screenFade.screenFadeOut(duration, color, done)) return false;

        this.needsUpdate = true;
        return true;
    }

    public resetScreenFade(): void {
        this.screenFade.resetScreenFade();
        this.needsUpdate = true;
    }

    public screenFadeBlink(info: IAnimationScreenFadeNotifyDecodeInfo): void {
        if (this.screenFade.screenFadeBlink(info)) this.needsUpdate = true;
    }

    public addViewShake(actor: BaseActor, info: IAnimationViewShakeNotifyDecodeInfo): void {
        this.viewShake.addViewShake(actor, this.player.position, info);
        this.needsUpdate = true;
    }

    public addViewShakeState(duration: number, rotationScale: number, rotationFrequency: number, positionFrequency: number, rotationAmplitude: Vector3, rotationVelocity: Vector3, positionAmplitude: Vector3, position: Vector3, strength: number, range: number, type: "damage" | "upDown" = "damage"): void {
        this.viewShake.addViewShakeState(duration, rotationScale, rotationFrequency, positionFrequency, rotationAmplitude, rotationVelocity, positionAmplitude, position, strength, range, type);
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

    public areProgramsReady(): boolean { return this.sectorWarmup.areProgramsReady(); }
    public isSectorWarm(sector: SectorObject): boolean { return this.sectorWarmup.isSectorWarm(sector); }

    public isSectorCollisionReady(position: THREE.Vector3): boolean {
        const sector = this.getSector(position);

        return !!sector && sector.hasFinishedLoading;
    }

    public getSectorByCoords(sectorX: number, sectorY: number): SectorObject | null {
        return this.sectors.get(sectorX)?.get(sectorY) ?? null;
    }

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
        if (!follow) this.viewShake.clear();
        this.needsUpdate = true;
    }

    public invalidateSectorVisibility(): void {
        for (const column of this.sectors.values())
            for (const sector of column.values())
                (sector as any).visibilityCacheInitialized = false;

        this.needsUpdate = true;
    }

    public setDisplayGamma(display: any, value: unknown): void {
        this.postProcessing.setDisplayGamma(display, value);

        this.needsUpdate = true;
    }

    public getDisplayGamma() { return this.postProcessing.getDisplayGamma(); }


    public setPostProcessType(type: number): void {
        this.configuredPostProcessType = type;
        if (this.minimumFrameRate) type = 0;
        if (type === this.postProcessing.postProcessType) return;

        this.postProcessing.postProcessType = type;
        this.needsUpdate = true;
    }

    public setAmbientOcclusion(mode: AmbientOcclusionMode_T) {
        this.postProcessing.ambientOcclusionMode = mode;
        this.needsUpdate = true;
    }

    public setLightShafts(enabled: boolean) {
        this.postProcessing.lightShaftsEnabled = enabled;
        this.needsUpdate = true;
    }

    public setEnhancedFog(enabled: boolean) {
        if (enabled === !!this.fogInfoVolumes) return;

        this.fogInfoVolumes?.dispose();
        this.fogInfoVolumes = enabled ? new FogInfoVolumes(this.renderer) : null;
        this.needsUpdate = true;
    }

    protected applyShaderSwitches(material: THREE.Material | THREE.Material[]) {
        if (Array.isArray(material)) {
            for (const value of material) this.applyShaderSwitches(value);
            return;
        }

        const switched = material as SwitchedMaterial_T, defines = switched.defines;
        const switches = (this.skillLightProbe.mode === "all" ? SWITCH_SKILL_LIGHTS : 0) | (this.fogInfoVolumes ? SWITCH_ENHANCED_FOG : 0);
        if (switched.shaderSwitches === switches) return;

        switched.shaderSwitches = switches; // alpha core and fringe share one defines object, so the defines alone cannot tell who is stale
        if (!defines) return;

        const hasFog = defines.USE_FOG !== undefined;
        const hasSkillLights = (switched.isStaticMeshMaterial || switched.isTerrainMaterial) && defines.USE_ACTOR_LIGHTS === undefined;
        if (!hasFog && !hasSkillLights && defines.USE_WORLD_SKILL_LIGHTS === undefined && defines.USE_ENHANCED_FOG === undefined) return;

        if (hasFog && switches & SWITCH_ENHANCED_FOG) defines.USE_ENHANCED_FOG = "";
        else delete defines.USE_ENHANCED_FOG;
        if (hasSkillLights && switches & SWITCH_SKILL_LIGHTS) defines.USE_WORLD_SKILL_LIGHTS = "";
        else delete defines.USE_WORLD_SKILL_LIGHTS;
        material.needsUpdate = true;
    }

    public getAntiAliasingLevels() { return [0, 1, 2].filter(level => level * 2 <= this.renderer.capabilities.maxSamples); }

    public setAntiAliasing(level: number) {
        const target = this.postProcessing.getWorldTarget(), samples = Math.min(level * 2, this.renderer.capabilities.maxSamples);
        if (target.samples === samples) return;

        target.dispose();
        target.samples = samples;
        if (this.viewportWindow) {
            this.viewportWindow.target.dispose();
            this.viewportWindow.target.samples = samples;
        }
        this.needsUpdate = true;
    }

    public getLevel(): SectorObject { return this.level; }
    public setLevel(level: SectorObject, netMode: ENetMode_T = ENetMode_T.NM_Standalone, resetTime: boolean = true): void {
        this.level = level;
        this.environmentPresentation.resetFogSource();
        if (level) {
            level.levelInfoActor.setUnrealScriptProperty("NetMode", netMode);
            for (const sector of this.arrSceneSectors) sector.levelInfoActor.setUnrealScriptProperty("NetMode", netMode);
        }
        const controller = this.manGame.getComponent("asset").playerController;
        if (controller) controller.setLevel(level ? level.levelInfoActor : null);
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

    protected getFogPreset() { return this.minimumFrameRate ? "1" : this.manUI.fogPreset; }
    protected getAntiPortalRange() { return this.minimumFrameRate ? 0.5 : this.manGame.getComponent("asset").userConfig.clippingRange.antiPortal; }
    protected getStaticMeshRange() { return this.minimumFrameRate ? 2 : this.manGame.getComponent("asset").userConfig.clippingRange.staticMesh; }
    protected getSectorClippingRanges(): SectorClippingRanges_T | null { return this.minimumFrameRate ? minimumFrameRateClipping : null; }
    protected onWorldDraw(...args: Parameters<WorldVisibilityComponent["afterRender"]>): void { this.worldVisibility.afterRender(...args); }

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
    public releasePawnParts(mesh: LitSkinnedMesh): void { this.crowd.releasePawnParts(mesh); }
    public joinPawnParts(mesh: LitSkinnedMesh): void { this.crowd.joinPawnParts(mesh); }
    public joinPawnBatch(mesh: PawnMesh): void { this.crowd.joinPawnBatch(mesh); }
    public getPawnRange(): number { return this.crowd.getPawnRange(); }
    public getConfiguredPawnRange() { return this.configuredPawnRange ?? this.getPawnRange(); }
    public setPawnRange(range: number): void {
        if (!Number.isFinite(range) || range <= 0) throw new Error(`Invalid pawn range '${range}'.`);

        this.configuredPawnRange = range;
        this.crowd.setPawnRange(this.minimumFrameRate ? 0.7 : range);
        this.needsUpdate = true;
    }
    public setPawnLimit(limit: number) {
        this.crowd.setPawnLimit(limit);
        this.needsUpdate = true;
    }
    public unregisterPawnRenderable(component: PawnRenderableComponent): void {
        this.pendingPawnLighting.delete(component);
        this.pawnRenderables.delete(component);
    }
    public registerPawnFishing(component: PawnFishingComponent): void { this.pawnFishing.add(component); }
    public unregisterPawnFishing(component: PawnFishingComponent): void { this.pawnFishing.delete(component); }
    public registerActorMesh(component: ActorMeshComponent): void {
        this.actorMeshes.add(component);
        this.invalidatePawnLighting(component.getParent());
    }
    public unregisterActorMesh(component: ActorMeshComponent): void { this.actorMeshes.delete(component); }
    public registerHairSimulation(component: HairSimulationComponent): void { this.hairSimulations.add(component); }
    public unregisterHairSimulation(component: HairSimulationComponent): void { this.hairSimulations.delete(component); }
    public queueShaderCompile(root: THREE.Object3D): void { this.sectorWarmup.queueShaderCompile(root); }

    protected updatePawnPresentation(currentTime: number, deltaTime: number): void {
        const timeDilation = this.level ? this.level.levelInfoActor.getUnrealScriptProperty("TimeDilation") as number : 1;
        this.crowd.updatePawnPresentation(this.player, currentTime, deltaTime, timeDilation);
    }

    protected updatePlayerAlpha(): void {
        const input = this.getInputManager(), player = this.player;
        let alpha = 255;

        if (this.manGame.getComponent("network")?.isInWorld() && input.isFollowingPlayer()) {
            const pitch = (this.manGame.getComponent("asset").playerController.scriptProperties.get("Rotation") as number[])[0];

            if (pitch > 0) alpha = this.getPlayerAlpha(pitch, tmpPlayerLocation.copy(player.position).setZ(player.position.z + player.getCollisionHeight()).distanceTo(this.camera.position));
        }

        player.getComponent<PawnRenderableComponent>("pawnRenderable").setCameraAlpha(alpha);
        if (player.ridePawn) this.setMountAlpha(player.ridePawn, alpha);
    }

    protected setMountAlpha(mount: BaseActor, alpha: number): void { mount.getComponent<PawnRenderableComponent>("pawnRenderable").setCameraAlpha(alpha); }

    protected getPlayerAlpha(pitch: number, distance: number): number { // ALineagePlayerController::Tick 0x10598186..0x105983d3
        const [start, end] = this.manGame.getComponent("network").session.isContentLimited() ? [500, 2000] : [3000, 6000];

        if (distance >= 120 || pitch <= start) return 255;

        const alpha = Math.trunc(Math.max(0, 255 * (end - pitch) / (end - start)));

        return distance > 80 ? Math.max(alpha, Math.trunc((distance - 80) * 6.375)) : alpha;
    }

    protected getViewTarget(): THREE.Object3D { return this.localPlayer.getViewTarget(); }

    protected updatePawnVisibility(frustum = this.frustum, origin = this.getViewTarget().getWorldPosition(tmpPawnViewOrigin)): void {
        const network = this.manGame.getComponent("network");
        this.crowd.updatePawnVisibility(this.player, frustum, origin, this.frustumCullingEnabled, network.isInWorld(), network.isObserving());
    }

    // USkeletalMeshInstance::Render, UnSkeletalMesh.cpp line 4908: zone ambient plus hardware lights.
    protected updatePawnLighting(updateShadow = true, currentTime = 0): void {
        const sunAmbient = this.environment.getAmbientPlaneActorLightHalved(tmpPawnSunAmbient);
        const viewTarget = this.getViewTarget();

        for (const row of this.sectors.values())
            for (const sector of row.values())
                for (const pawn of sector.pawns.children)
                    if (pawn.visible) this.updateActorLighting(pawn, sunAmbient, viewTarget);

        let limitLighting = false;
        if (updateShadow) {
            const network = this.manGame.getComponent("network"), inWorld = network.isInWorld();
            const target = inWorld ? network.actors.objects.get(network.getTargetId())?.actor : null;
            this.projectors.updatePawnShadow(this.renderer, this.camera, this.player, this.pawnRenderables, this.environment.getTimeOfDay(), inWorld, target);
            limitLighting = inWorld && this.pawnRenderables.size > MAX_MOVING_PAWN_RELIGHTS;
        }

        const pending = this.pendingPawnLighting;
        if (updateShadow && !limitLighting) pending.clear();

        for (const component of this.pawnRenderables) {
            const pawn = component.getParent();
            if (limitLighting) {
                const state = this.pawnLightingStates.get(pawn);
                if (pawn.visible && pawn !== this.player && pawn !== viewTarget && state?.lightingSector && state.lightingSector === state.sector && (component.updateLightingMovement() || pending.has(component))) {
                    pending.add(component);
                    continue;
                }
                pending.delete(component);
            }
            if (pawn.visible) this.updateActorLighting(pawn, sunAmbient, viewTarget);
        }

        if (limitLighting) {
            let remaining = MAX_MOVING_PAWN_RELIGHTS;
            for (const component of pending) {
                pending.delete(component);
                this.updateActorLighting(component.getParent(), sunAmbient, viewTarget);
                if (--remaining === 0) break;
            }
        }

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

    public setPawnShadow(enabled: boolean, extended = false) { // C4 Engine 0x10596292.
        this.configuredPawnShadow = enabled;
        this.configuredExtendedShadows = extended;
        this.projectors.setPawnShadow(!this.minimumFrameRate && enabled, extended);
    }

    public setPawnRelightDistance(distance: number) {
        if (!Number.isFinite(distance) || distance < 0) throw new Error(`Invalid pawn relight distance '${distance}'.`);

        this.pawnRelightDistanceSq = distance * distance;
    }

    public setUseTrilinear(enabled: boolean) { setUseTrilinear(this.renderer, enabled); }


    public setTextureDetail(detail: number) {
        this.configuredTextureDetail = detail;
        setTextureDetail(this.renderer, this.minimumFrameRate ? 2 : detail);
        this.needsUpdate = true;
    }

    public isMinimumFrameRateEnabled() { return this.minimumFrameRate; }

    public setMinimumFrameRate(enabled: boolean) { // Engine C4 0x105542e0.
        if (enabled === this.minimumFrameRate) return;

        const range = this.getConfiguredPawnRange();

        this.minimumFrameRate = enabled;
        localStorage.setItem(minimumFrameRateKey, String(enabled));
        this.setPawnRange(range);
        this.setTextureDetail(this.configuredTextureDetail);
        this.setRenderDeco(this.configuredRenderDeco, this.configuredExtendedGroundDetail);
        this.setPawnShadow(this.configuredPawnShadow, this.configuredExtendedShadows);
        this.setPostProcessType(this.configuredPostProcessType);
        this.environmentPresentation.resetFogSource();
        for (const sector of this.arrSceneSectors) sector.invalidateVisibility();
        for (const simulation of this.hairSimulations) simulation.reset();
        this.needsUpdate = true;
    }

    public setPawnDetail(reduceModels: boolean, skipAnimations: boolean): void {
        if ((reduceModels || skipAnimations) && !this.reducePawnModels && !this.skipPawnAnimations)
            for (const simulation of this.hairSimulations) simulation.reset();
        this.reducePawnModels = reduceModels;
        this.skipPawnAnimations = skipAnimations;
        this.needsUpdate = true;
    }

    protected holdsPawnPoses(): boolean { return this.minimumFrameRate || this.skipPawnAnimations; } // Prelude 0x105ceb20, Lower Detail sets the skip in NWindow 0x1006db18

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

    public setRenderDeco(enabled: boolean, extended = false) { // ATerrainInfo::RenderDecorations gated at C2 0x105decb0, C3 0x10622af0, C5 0x106695e3, Interlude 0x1068a983.
        this.configuredRenderDeco = enabled;
        this.configuredExtendedGroundDetail = extended;
        if (this.minimumFrameRate) enabled = extended = false;
        if (this.renderDeco === enabled && this.extendedGroundDetail === extended) return;

        this.renderDeco = enabled;
        this.extendedGroundDetail = extended;
        this.arrSceneSectors.forEach(sector => sector.setRenderDeco(enabled, extended));
        this.worldVisibility.invalidateTerrainDecorations();
        this.needsUpdate = true;
    }

    public setTerrainDecorationInspect(decoration: TerrainDecoration, draw?: (peers: Set<TerrainDecoration>, transparent: RenderItem[]) => void): void {
        this.terrainDecorationInspect = decoration ? { decoration, draw } : null;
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
            lightingSunlight: false,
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

    protected updateActorLighting(actor: THREE.Object3D, sunAmbient: ColorByte, viewTarget?: Object3D): void {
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
        const allowSunlight = !!(ambientZone || zoneInfo)?.isSunAffected &&
            (!ambientZone || renderable.isSunlightVisible(sector, state.position, viewTarget || this.getViewTarget(), this.manGame.getCurrentTime()));
        const moved = state.lightingPosition.distanceToSquared(center) >= PAWN_LIGHTING_MOVE_DISTANCE_SQ;
        const boundsChanged = state.lightingRadius !== radius;
        const locationChanged = state.lightingSector !== sector || state.lightingLeafIndex !== state.leafIndex || state.lightingZoneIndex !== state.zoneIndex;
        const envVersion = this.environment.getEnvVersion();
        const renderLeavesChanged = state.ambientZoneVersion !== ambientZoneVersion;
        const ambientChanged = state.envVersion !== envVersion || renderLeavesChanged || state.ambientR !== sunAmbient.r || state.ambientG !== sunAmbient.g || state.ambientB !== sunAmbient.b;
        const pawnLights = (actor as BaseActor).isActor ? (actor as BaseActor).findComponent<NPawnLightComponent>("nPawnLight") : null;
        const pawnLightVersion = pawnLights ? pawnLights.version : -1;
        const skillLights = renderable ? this.skillLightProbe.sampleWorldPawn(actor, lightingSphere, pawnLights, state.position, this.player, this.projectors.isPawnShadowLimited()) : null;
        const skillLightVersion = skillLights ? this.skillLightProbe.version : -1;
        let relevantLightsChanged = false;
        let relevantLightUpdated = false;

        for (const light of state.lights)
            relevantLightUpdated = relevantLightUpdated || light.needsUpdate;

        if (moved || boundsChanged || locationChanged || specialLitChanged || renderLeavesChanged || state.lightingSunlight !== allowSunlight) {
            const permeatingLights = ambientZone ? ambientZone.permeatingLights : state.leafIndex === null ? null : sector.bspLeaves[state.leafIndex].permeatingLights;

            sector.getRelevantLights(center, radius, arrPawnLights, NUM_ACTOR_LIGHTS, allowSunlight, permeatingLights, isSpecialLit);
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
            state.lightingSunlight = allowSunlight;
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

    protected hasSkyView(camera: PerspectiveCamera): boolean { return !this.frustumCullingEnabled || this.worldVisibility.hasSkyView(camera, this.getSector(camera.position)); }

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
        const staticMeshCullDistSq = fogFar * fogFar;
        const sectorClippingRanges = this.getSectorClippingRanges();
        const assetMan = this.manGame.getComponent("asset");
        const emitterCullDist = assetMan.userConfig.clippingRange.actor * CLIPPING_RANGE_SCALE;
        const emitterCullDistSq = emitterCullDist * emitterCullDist;

        const activeSector = this.getSector(bspCullingPosition);
        const hasExteriorView = !this.frustumCullingEnabled || this.worldVisibility.hasExteriorView(camera, activeSector);

        if (!auxiliary) {
            this.getPhysicsManager().setTriggerPosition(this.usePawnCullingCamera ? this.player.position : this.camera.position);
        }

        const fadeStep = auxiliary
            ? 0
            : this.environmentPresentation.isCameraCut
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
                this.sectorWarmup.updateSectorFade(sector);
                this.needsUpdate = true;
            }

            if ((auxiliary ? !isInRange : sector.fade === 0) || !isCameraInSector && !hasExteriorView) {
                sector.visible = false;
                continue;
            }

            sector.visible = true;

            if (this.frustumCullingEnabled && sector.hasBSPAntiPortals)
                sector.setBSPAntiPortalView(viewOrigin, this.getAntiPortalRange() * CLIPPING_RANGE_SCALE);

            const topLevelOnly = !isCameraInSector;

            if (auxiliary || isCameraInSector || sector.lodTransitioning || sector.staticMeshActorViewTransitioning || !wasVisible || !(sector as any).visibilityCacheInitialized) {
                sector.updateVisibility(
                    this.environment,
                    bspCullingPosition,
                    frustum,
                    this.frustumCullingEnabled,
                    topLevelOnly,
                    staticMeshCullDistSq,
                    emitterCullDistSq,
                    auxiliary,
                    this.manGame.getCurrentTime(),
                    sectorClippingRanges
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
                this.manGame.getCurrentTime(),
                sectorClippingRanges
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

    protected updateObjects(currentTime: number, deltaTime: number = 0) {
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

        const wind = this.environment.getWind();
        if (wind && deltaTime > 0) {
            const seconds = deltaTime / 1000;
            for (const sector of this.arrSceneSectors)
                if (sector.visible) sector.updateDecorationWind(wind, seconds, bspCullingCamera.position, this.frustum, this.terrainWind);
            this.terrainWind.update(wind, seconds, bspCullingCamera.position, this.frustum);
        }

        const sunLight = activeSector?.getSunLight();

        if (sunLight && activeSector.brightness > 0) {
            sunLight.getHardwareLight(this.camera.position, 0, tmpHardwareSun);
            (GLOBAL_UNIFORMS.staticMeshHardwareSunColor.value as Vector3).set(tmpHardwareSun.color.r, tmpHardwareSun.color.g, tmpHardwareSun.color.b).divideScalar(activeSector.brightness); // per-level Brightness comes back from the hardwareSun attribute
            (GLOBAL_UNIFORMS.staticMeshHardwareSunDirection.value as Vector3).copy(sunLight.lightDirection);
        }

        this.hud.clearOverHeadAlarms();
        this.manGame.getComponent("gui").updateNameplates();
        const focus = this.manGame.getComponent("network").isInWorld() || this.player.visible ? this.player : this.camera;
        this.skillLightProbe.update(this.renderer, focus);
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

    protected updateEnvironment(camera = this.camera, updateAudio = true): void {
        const helperCamera = this.bspHelperActive ? this.bspHelperCamera : null;
        this.environmentPresentation.update(this.environment, camera, helperCamera, this.viewShake.viewShakeDelta, updateAudio);
    }

    protected updateHairSimulations(currentTime: number, deltaTime: number, inWorld: boolean): void {
        if (this.minimumFrameRate || this.reducePawnModels || this.skipPawnAnimations) return; // USubSkeletalMeshInstance::Render 0x1068bb08 draws the plain hair mesh.

        const player = this.player, limited = this.projectors.isPawnShadowLimited();
        if (inWorld && !limited && this.hairSimulations.size) player.getWorldPosition(tmpPawnViewOrigin);
        for (const simulation of this.hairSimulations) {
            const pawn = simulation.getParent();
            if (!pawn.isInteractive() || pawn.isInStasis(currentTime)) continue;
            if (inWorld && pawn !== player && (limited || !isInShadowRange(pawn.getWorldPosition(tmpPawnWorldPos), tmpPawnViewOrigin, this.projectors.extendedShadows ? 4 : 1))) simulation.reset();
            else simulation.update(deltaTime / 1000);
        }
    }

    public getReducedModel(mesh: LitSkinnedMesh, level: number) { return this.manGame.getComponent("asset").getReducedModel(mesh, level); }

    protected updatePawnModels(): void { // C4 Engine 0x1069a660..0x1069a862, the player keeps the full model.
        const isReduced = this.minimumFrameRate || this.reducePawnModels;

        if (!isReduced && !this.hasReducedModels) return;

        const width = Math.max(820, this.renderer.domElement.clientWidth), view = this.camera.matrixWorldInverse.elements;
        const viewScale = 420 * (width * 0.00109375 + 0.3) / Math.tan(this.horizontalFov * Math.PI / 360);
        let changes = 0;

        for (const component of this.pawnRenderables) {
            const pawn = component.getParent(), position = pawn.getWorldPosition(tmpPawnWorldPos);
            const depth = Math.max(1, -(view[2] * position.x + view[6] * position.y + view[10] * position.z + view[14]));

            if (component.updateModelLevels(isReduced && pawn !== this.player ? viewScale / depth : 0) && ++changes === MAX_MODEL_CHANGES) {
                this.needsUpdate = true;
                return;
            }
        }
        this.hasReducedModels = isReduced;
        if (!isReduced) this.manGame.getComponent("asset").clearReducedModels();
    }

    protected updatePoseHold(deltaTime: number, inWorld: boolean): void { // USkeletalMeshInstance 0x1067b43e..0x1067b576, only up to 15 frames per second.
        const interval = Math.fround((15 - this.projectors.getFrameRate()) * 0.1 + 0.2);

        this.mixer.releasePoses();
        if (!inWorld || interval < 0.2 || !this.holdsPawnPoses()) return;

        const network = this.manGame.getComponent("network"), target = network.actors.objects.get(network.getTargetId())?.actor;

        this.crowd.holdPoses(this.player, target, deltaTime, interval);
    }

    public onBeforeEngineTick(currentTime: number, deltaTime: number): void {
        const tickTime = performance.now(), inWorld = this.manGame.getComponent("network").isInWorld();
        this.updateLevelTime(deltaTime);
        this.projectors.updateFrameRate(tickTime, inWorld);
        for (const [visual, { effects }] of this.retainedSkillVisuals) {
            visual.update(currentTime);
            if (visual.hasActiveEffects() || effects.some(effect => effect.parent && (effect as Object3D & IObject).findComponent("nProjectile"))) continue;

            visual.clear();
            effects.length = 0;
            this.retainedSkillVisuals.delete(visual);
        }
        this.isRenderingFrame = this.isRendering && (this.isPersistentRendering || this.needsUpdate) && !this.renderer.getContext().isContextLost(); // a lost context reports no bound framebuffer

        if (!this.isRenderingFrame) return;

        this.manUI.beginFrame();
        this.screenFade.update(currentTime);

        this.manGame.getComponent("asset").tick(this);

        const start = performance.now();

        this.sectorWarmup.update(this.environment, this.manGame.isWorldLoading(), !!this.fogInfoVolumes);
        this.manGame.addBackgroundTime(performance.now() - start);
        this.viewShake.viewShakeDelta = deltaTime / 1000;

        this.crowd.updateAnimationSimulation(this.player, currentTime);
        this.updatePoseHold(deltaTime / 1000, inWorld);

        for (const simulation of this.hairSimulations)
            if (simulation.getParent().isInteractive() && !simulation.getParent().isInStasis(currentTime)) simulation.restorePose();

        this.isUpdatingMixer = true;
        try {
            this.mixer.update(deltaTime / 1000);
        } finally {
            this.isUpdatingMixer = false;
            this.runDeferredMixerOperations();
        }

        this.updateHairSimulations(currentTime, deltaTime, inWorld);
        this.updatePawnModels();

        const timeScale = this.environment.getTimeScale();

        if (timeScale !== 0) {
            const t = this.environment.getWorldTimeOfDay();
            const dt = deltaTime / 1e5 * timeScale;

            const nt = (t + dt) % 24;

            this.environment.setTimeOfDay(nt);
            this.needsUpdate = true;
        }

        this.lastProjectionScreenMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
        this.frustum.setFromProjectionMatrix(this.lastProjectionScreenMatrix, WebGLCoordinateSystem, this.camera.reversedDepth);

        const timeOfDay = this.environment.getTimeOfDay();

        this.localPlayer.updateWaterPresentation(this.camera, timeOfDay);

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
        this.updatePlayerAlpha();
        for (const effect of this.getPhysicsManager().getPhysicsComponents<EffectLifetimeComponent>("effectLifetime")) effect.updateCameraTransform();
        this.getInputManager().updateMouseTarget();

        this.audioManager.update(currentTime);

        this.updateObjects(currentTime, deltaTime);

        const activeSector = this.getSector(this.camera.position);
        this.updateZoneMusic(currentTime, deltaTime);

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

            const listenerSector = !this.audioManager.getEnhancedAudio() || this.manGame.isWorldLoading() ? null : this.getSector(tmpAudioListenerOrigin);
            this.reverbEnvironment.update(currentTime, tmpAudioListenerOrigin, listenerSector, this.getPhysicsManager(), this.audioManager);
            this.audioManager.updateOcclusion(currentTime, tmpAudioListenerOrigin, listenerSector, this);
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
        this.viewportWindow.target.samples = this.postProcessing.getWorldTarget().samples;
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

    protected drawCameraSceneNode(sunFlareDistance: number) {
        const viewport = this.viewportWindow;
        if (!viewport) return;

        const renderer = this.renderer;
        const mainFogId = this.environmentPresentation.activeFogId;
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
            if (this.hasSkyView(viewport.camera)) this.skyRenderer.render(renderer);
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
            if (this.skyRenderer.renderSunFlare(renderer, this.getSector(viewport.camera.position), this.getPhysicsManager(), sunFlareDistance)) this.postProcessPending = true;
            if (this.viewportSceneCanvas) {
                const canvas = this.viewportSceneCanvas, ratio = renderer.getPixelRatio(), scale = Math.max(1, Math.floor(ratio));
                const width = 252 * scale, height = 254 * scale;

                if (canvas.width !== width || canvas.height !== height) {
                    canvas.width = width;
                    canvas.height = height;
                }
                renderer.setRenderTarget(null);
                renderer.setViewport(0, 0, width / ratio, height / ratio);
                this.postProcessing.present(renderer, viewport.target.texture);
                const context = canvas.getContext("2d");
                context.globalCompositeOperation = "copy";
                context.drawImage(renderer.domElement, 0, renderer.domElement.height - height, width, height, 0, 0, width, height);
            }
        } finally {
            try {
                this.updateEnvironment(this.camera, false);
            } finally {
                this.environmentPresentation.activeFogId = mainFogId;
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
        const sunFlareDistance = this.getStaticMeshRange() * CLIPPING_RANGE_SCALE;
        this.drawCameraSceneNode(sunFlareDistance);

        const viewShakeActive = this.viewShake.apply();
        if (viewShakeActive) {
            this.updateViewBillboards(this.camera);
            this.particleBatcher.update(this.visibleWorldBatchEmitters, this.camera);
        }

        this.waterReflection.render(this.renderer, this.scene, this.skyRenderer, this.camera, this.frustum, this.arrSceneSectors, this.keepMinFrameRate, this.levelTimeSeconds);

        const worldRenderTarget = this.postProcessing.getWorldTarget();
        const postProcessNeedsTarget = this.postProcessing.prepareFrame(this.renderer, this.environment, this.skyRenderer, this.camera, this.scene.fog as Fog);
        const renderToTarget = postProcessNeedsTarget || this.camera.reversedDepth || worldRenderTarget.samples > 0 || this.nameplateDepth.hasVisibleLabels();
        setReversedDepth(this.renderer, this.camera.reversedDepth);
        this.renderer.setRenderTarget(renderToTarget ? worldRenderTarget : null);

        // Render Sky (Background)
        const hasSkyView = this.hasSkyView(this.camera);

        if (!hasSkyView) this.renderer.setClearColor(0, 1); // C4 UGameEngine::Draw 0x1055bbb1 clears to 0xff000000
        this.renderer.clear();

        if (hasSkyView) this.skyRenderer.render(this.renderer);
        if (this.fogInfoVolumes && this.environmentPresentation.outdoorFog)
            this.fogInfoVolumes.draw(this.renderer, this.camera, this.frustum, this.arrSceneSectors, this.environment.getTimeOfDay(), this.getFogPreset());

        this.renderer.clearDepth();

        const currentSector = this.getSector(this.camera.position);
        const helperCamera = this.bspHelperActive ? this.bspHelperCamera : null;
        this.renderDebug.update(currentSector, this.camera, this.frustum, helperCamera, this.frustumCullingEnabled, this.environment, this.environmentPresentation.activeFogId, this.audioManager, this.lastListenerPos, currentTime);

        this.renderer.autoClear = false;

        // Render World
        const physics = this.getPhysicsManager();
        updateEmitterRenderState(this.scene, physics.getParticleEmitters());
        this.drawWorld();
        GLOBAL_UNIFORMS.terrainHaze.value = 0;
        GLOBAL_UNIFORMS.fogInfoTexel.value.x = 0;
        if (this.coronas.render(this.renderer, this.camera, this.frustum, this.arrSceneSectors, physics)) this.postProcessPending = true;
        if (this.skyRenderer.renderSunFlare(this.renderer, currentSector, physics, sunFlareDistance)) this.postProcessPending = true;
        this.questArrow.draw();

        this.getWaterEffects().underWaterEffect.renderCellophane(this.renderer);

        let output = worldRenderTarget;
        if (this.postProcessing.hasPreset()) {
            if (this.postProcessing.render(this.renderer, this.mainRenderTarget, deltaTime / 1000, this.camera.reversedDepth)) output = this.mainRenderTarget;
            else {
                this.postProcessPending = true;
                this.renderer.setRenderTarget(worldRenderTarget);
            }
        }

        this.hud.draw(this.renderer, this.camera, this.player.position, this.getInputManager().isRenderingWide(), this.nameplateDepth.getTexture());

        if (renderToTarget) this.postProcessing.present(this.renderer, output.texture);
        this.nameplateDepth.draw(this.camera);

        if (viewShakeActive) this.viewShake.restore();
    }

    public setPortalCulling(enabled: boolean): void {
        this.worldVisibility.setPortalCulling(enabled);
        this.needsUpdate = true;
    }

    public setSectorOcclusionCulling(enabled: boolean): void {
        this.worldVisibility.setSectorOcclusionCulling(enabled);
        this.needsUpdate = true;
    }

    public setBatchAngleCulling(degrees: number): void {
        this.worldVisibility.setBatchAngleCulling(degrees);
        this.needsUpdate = true;
    }

    protected drawWorld() {
        const frame = this.crowd.beginRenderFrame();
        this.nameplateDepth.begin();
        try {
            const camera = this.bspHelperCamera && this.bspHelperActive ? this.bspHelperCamera : this.camera;
            this.worldVisibility.begin(this.camera, camera, this.getSector(camera.position), this.extendedGroundDetail && this.renderDeco && this.frustumCullingEnabled);
            this.renderer.render(this.scene, this.camera);
            this.nameplateDepth.finishWorld();
        } catch (error) {
            this.nameplateDepth.end();
            throw error;
        } finally {
            this.worldVisibility.end();
            this.crowd.endRenderFrame(frame);
        }
    }

    public onAfterEngineTick(_currentTime: number, _deltaTime: number): void {
        if (!this.isRenderingFrame) return;

        this.manUI.endFrame();
        if (!document.hidden) this.needsUpdate = this.worldVisibility.terrainDecorationsPending || this.postProcessPending || this.postProcessing.hasPendingWorldPasses() || this.viewShake.isActive() || this.screenFade.isActive() || (this.staticMeshLod || !!this.getSectorClippingRanges()) && this.arrSceneSectors.some(sector => sector.visible && (sector.staticMeshActorViewTransitioning || this.staticMeshLod && sector.lodTransitioning));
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
        sector.setRenderDeco(this.renderDeco, this.extendedGroundDetail);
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

        this.projectors.attachSector(sector);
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

        this.sectorWarmup.queueSectorWarmup(sector, sector, !!sector.staticMeshGroup);

        sector.updateMatrixWorld(true);
        freezeStaticSubtree(sector);
        yield;
        if (!this.arrSceneSectors.includes(sector)) return;

        this.stitchTerrains();
        this.worldVisibility.addSector(sector);

        const helperCamera = this.bspHelperActive ? this.bspHelperCamera : null;
        this.renderDebug.updateWorldOverlays(this.getSector(this.camera.position), this.camera, this.frustum, helperCamera, this.frustumCullingEnabled);
        if (sector.staticMeshGroup) sector.finishLoading();
    }

    public *prepareSector(sector: SectorObject, root: THREE.Object3D): Generator<void, void> {
        yield* this.meshBounds.prepare(root);
        this.cacheSectorResources.set(root, collectSectorResources(root, new Set()));
        yield;

        if (root !== sector) yield* sector.prepareBatchVisibility();
    }

    // repeats addSector's staticMeshGroup-scoped bookkeeping once decodeSectorStaticMeshes runs
    public attachStaticMeshGroup(sector: SectorObject) {
        this.projectors.attachStaticMeshes(sector);
        this.updateClanHallDecorations(sector.staticMeshGroup);
        retainSectorResources(sector, sector.staticMeshGroup, this.cacheSectorResources.get(sector.staticMeshGroup));

        sector.worldBounds.setFromObject(sector);

        sector.staticMeshGroup.updateMatrixWorld(true);
        this.getPhysicsManager().registerSimulationObjects(sector.staticMeshGroup, sector);
        this.updateColliderOverlay();
        if (!freezeStaticSubtree(sector.staticMeshGroup)) unfreezeAncestors(sector.staticMeshGroup);
        this.worldVisibility.addSector(sector);

        setLightingGate(sector.staticMeshGroup, false);
        this.sectorWarmup.queueSectorWarmup(sector, sector.staticMeshGroup, true);
        sector.finishLoading();
    }

    public removeSector(sector: SectorObject) {
        sector.hasFinishedLoading = false;
        sector.traverse(object => {
            if ("cancelPendingLighting" in object) (object as any).cancelPendingLighting();
        });
        this.worldVisibility.removeSector(sector);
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

        this.sectorWarmup.removeSector(sector);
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
            if ((object as TerrainDecoration).isTerrainDecoration) (object as TerrainDecoration).releaseWind();
            if ((object as any).isTerrain) (object as Terrain).releaseStitching();
            else if ((object as any).isTerrainBatch)
                for (const terrain of (object as any).sectors as Terrain[]) terrain.releaseStitching();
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

        sector.disposeStaticMeshActorViews();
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
        this.skyRenderer.setGlobalSkyObject(sky);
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

        for (const sector of sectors) this.worldVisibility.addSector(sector);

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
        if ((child as MovableObject).isMovableObject)
            for (const mesh of (child as MovableObject).getDamageMeshes()) {
                target.add(mesh.geometry);
                for (const material of Array.isArray(mesh.materials) ? mesh.materials : [mesh.materials])
                    collectMaterialResources(material, target);
            }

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
        for (const light of sector.coronaLights) resources.add(light.corona.texture);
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
export default RenderManager;
