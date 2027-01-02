import { Box3, Color, Texture, Matrix3, Matrix4, Object3D, Quaternion, Vector3, Vector4 } from "three";
import { clamp, lerp, mapLinear } from "three/src/math/MathUtils";
import { SpriteParticles } from "three-wasm/Particles";
import { bindSpriteParticle } from "./sprite-particle-state";
import InstancedSpriteMesh from "./instanced-sprite-mesh";
import type EmitterActor from "../emitter-actor";
import type { SectorObject } from "../zone-object";
import type { CollisionQuery_T } from "../../physics/collision-world";
import type { LocalSpaceSkeleton } from "../local-space-skeleton";
import type InstancedMeshParticles from "./instanced-mesh-particles";
import { isOrderIndependentAdditive } from "../../materials/particle-blending";
import Rotator from "../../utils/rotator";
import type { ParticleMaterial, ParticleMaterialInitSettings_T } from "../../materials/particle-material/particle-material";
import type { IParticleSoundDecodeInfo, EmitterConfig_T } from "@l2js/engine/contracts/emitter";
import { findScriptPropertyKey, getScriptPropertyName } from "../../ue-script/script-properties";
import type { ScriptNativeCall_T, ScriptValue_T } from "../../ue-script/vm";

const minVelocityScale = Math.fround(0.001);
const rotationUnit = Math.PI * 2 / 65536;

const frozenUpdateMatrixWorld = function () { };

const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Y = new Vector3(0, 1, 0);
const AXIS_Z = new Vector3(0, 0, 1);
const ZERO_VECTOR3 = new Vector3();
const ONE_VECTOR3 = new Vector3(1, 1, 1);
const WHITE_COLOR = new Vector4(255, 255, 255, 255);
const tmpCollisionQuery: CollisionQuery_T = { location: new Vector3(), delta: new Vector3(), extent: new Vector3(), sourceIsPlayer: false, traceWorld: true, traceMovers: false, onlyWorldGeometry: true, ignorePawns: true, zeroExtent: true };
const tmpCollisionNormal = new Vector3();
const tmpCollisionOffset = new Vector3();
const tmpCollisionPosition = new Vector3();
const tmpCollisionMatrix = new Matrix4();
const tmpCollisionNormalMatrix = new Matrix3();
const tmpBoneMatrix = new Matrix4();
const tmpEmitterInverse = new Matrix4();
const tmpPhysicsVector = new Vector3();
const tmpPhysicsVector2 = new Vector3();
const tmpCurrentAcceleration = new Vector3();
const tmpOwnerOffset = new Vector3();
const tmpWorldToLocal = new Matrix4();
const tmpWorldRotation = new Matrix4();
const tmpSprayTransform = new Matrix4();
const tmpSprayVelocityTransform = new Matrix3();
const tmpFadeColor = new Vector4();
const tmpParticleQuaternion = new Quaternion();
const tmpParticleRotator = new Rotator();
const tmpSoundWorldPos = new Vector3();
const tmpVelocityLossRange: Range3_T = { min: new Vector3(), max: new Vector3() };

const tmpSubdivUV: [number, number, number, number] = [0, 0, 1, 1];
const tmpSubdivBlend = new Vector3();


function rangeVec3(v: any) { return v && Array.isArray(v.min) ? { min: new Vector3().fromArray(v.min), max: new Vector3().fromArray(v.max) } : v; }

function range(v: any) { return Array.isArray(v) ? { min: v[0], max: v[1] } : v; }

function vec4(v: any) { return Array.isArray(v) ? new Vector4().fromArray(v) : v; }

function vec3(v: any) { return Array.isArray(v) ? new Vector3().fromArray(v) : v; }

class Particle_T {
    public readonly position = new Vector3();
    public readonly oldLocation = new Vector3();
    public readonly velocity = new Vector3();
    public readonly acceleration = new Vector3();
    public readonly startSize = new Vector3();
    public readonly spinsPerSecond = new Vector3();
    public readonly startSpin = new Vector3();
    public readonly revolutionCenter = new Vector3();
    public readonly revolutionsPerSecond = new Vector3();
    public readonly revolutionsMultiplier = new Vector3();
    public readonly scale = new Vector3();
    public readonly startLocation = new Vector3();
    public readonly colorMultiplier = new Vector3();
    public readonly velocityMultiplier = new Vector3();
    public readonly oldMeshLocation = new Vector3();
    public readonly color = new Vector4();
    public time: number = 0;
    public maxLifetime: number = 0;
    public mass: number = 0;
    public hitCount: number = 0;
    public flags: number = 0;
    public subdivision: number = 0;
    public boneIndex: number = 0;
}

export enum EParticleFlags_T {
    PTF_None = 0,
    PTF_Active = 1,
    PTF_NoTick = 2,
    PTF_InitialSpawn = 4
}

enum EParticleSpawnFlags_T {
    PSF_None = 0,
    PSF_NoGlobalOffset = 1,
    PSF_NoOwnerLocation = 2
}

type CoordinateSystem_T = "independent" | "relative" | "absolute" | "relativeRotation" | "spray";
type EffectAxis_T = "negativeX" | "positiveZ";
type MeshSpawning_T = "none" | "linear" | "random";
type RotationSource_T = "none" | "actor" | "offset" | "normal";
type SkeletalLocationUse_T = "none" | "spawnOffset" | "location";
type CollisionSound_T = "none" | "linearGlobal" | "linearLocal" | "random";
type VelocityDirection_T = "none" | "startPositionAndOwner" | "ownerAndStartPosition" | "addRadial";
type StartLocationShape_T = "box" | "sphere" | "polar" | "all";
type DrawStyle_T = "normal" | "alpha" | "modulate" | "translucent" | "alphaModulate" | "darken" | "brighten";

export abstract class BaseEmitter extends Object3D {
    protected static warmupDeadline: number = Infinity;
    protected static warmupOwner: Object3D = null;
    protected readonly isUpdatable = true;
    public scriptClassId: string;
    public scriptProperties: Map<string, ScriptValue_T>;

    public warmupGate: boolean = true; // set false by PhysicsManager while a sector's higher-priority tiers are still loading
    public budgetWarmup: boolean = false;
    public simulationPhase: number = 0;
    public simulationSlot: number;
    public readonly pendingSounds: PendingEmitterSound_T[] = []; // spawning-sound requests queued by spawnParticle(), drained by RenderManager each frame

    protected fadingSettings: FadeSettings_T;
    protected generalSettings: { colorMultiplierRange: Range3_T, opacity: number, maxParticles: number; acceleration: THREE.Vector3; lifetime: Range_T; particlesPerSecond: number };
    protected initialSettings: { particlesPerSecond: number, position: { min: THREE.Vector3; max: THREE.Vector3; }, offset: THREE.Vector3, scale: { min: THREE.Vector3; max: THREE.Vector3; }; velocity: { min: THREE.Vector3; max: THREE.Vector3; }; angularVelocity: { min: THREE.Vector3; max: THREE.Vector3; }; };
    protected changesOverLifetimeSettings: ChangesOverTime_T;

    protected particlePool: Array<Particle>;
    protected tmpVec = new Vector3();

    protected currentTime: number;
    protected lastSpawned: number;
    protected isSpinning: boolean;
    protected isSpriteEmitter: boolean = false;
    protected isMeshEmitter: boolean = false;
    protected ignoreParticleColor: boolean = false;
    protected spinParticles: boolean;
    protected secondsBeforeInactive: number;
    protected inactive: boolean = false;
    protected childrenNeedMatrixUpdate: boolean = false;
    protected inactiveTime: number = 0;
    protected needsParticleSync: boolean = false;
    protected syncTime: number = 0;

    protected isInstancedRendering: boolean = false;
    protected instancedMesh: InstancedSpriteMesh | InstancedMeshParticles | null = null;
    protected material: ParticleMaterialInitSettings_T;
    protected rangeFade: THREE.IUniform = { value: 1 };

    protected warmedUp: boolean;
    protected warmupTime: number;
    protected warmupTicksPerSecond: number;
    protected maxParticles: number;
    protected boundingBox = new Box3();
    public worldParticleExtent: number = 0;
    protected particleGeometryRadius: number = 1;
    protected drawScale: number = 1;
    protected addLocationFromOtherEmitter: number;
    protected addVelocityFromOtherEmitter: number;
    protected spawnFromOtherEmitter: number;
    protected rotateVelocityLossRange: boolean;
    protected realVelocityLossRange: Range3_T;
    protected velocityLossRange: Range3_T;
    protected rotationSource: RotationSource_T;

    protected rotationOffset = new Quaternion();
    protected rotationNormal: THREE.Vector3;

    protected skeletalMeshActor: string | Object3D;
    protected useSkeletalLocationAs: SkeletalLocationUse_T;

    protected oldOwnerLocation: THREE.Vector3;
    protected oldSprayMatrix = new Matrix4();
    protected hasOldSprayMatrix: boolean = false;
    protected particleSpace: Object3D = this;
    protected lastDeltaTime: number = 0.016;
    protected activeParticles: number = 0;
    protected activeCount: number = 0;
    protected maxActiveParticles: number;
    protected isAutomaticInitialSpawning: boolean;

    protected lifetimeRange: { min: number, max: number };
    protected initialParticlesPerSecond: number;
    protected particlesPerSecond: number;

    protected currentSpawnOnTrigger: number = 0;
    protected spawnOnTriggerPPS: number;
    protected spawnOnTriggerRange: Range_T;
    protected autoResetTimeRange: Range_T;
    protected timeTillReset: number = 0;
    protected isAutoDestroyed: boolean;
    protected isAutoReset: boolean;
    protected isTriggerDisabled: boolean;
    protected isResetOnTrigger: boolean;

    protected killPending: boolean = false;

    protected ppsFraction: number = 0;

    protected deferredParticles: number = 0;
    protected particleIndex: number;

    protected coordinateSystem: CoordinateSystem_T;
    protected isIndependentSprayAccel: boolean;
    protected particles: Particle_T[];
    public spriteParticles: SpriteParticles | null;
    protected isRespawningDeadParticles: boolean;
    protected forcedLifeTime: boolean = false;
    protected forcedFade: boolean = false;
    protected forcedMaxParticles: boolean = false;
    protected initialTimeRange: { min: number, max: number };
    protected initialDelayRange: { min: number, max: number };
    protected initialDelay: number = null;

    protected acceleration: THREE.Vector3;
    protected skeletalScale: THREE.Vector3;
    protected meshVertsAndNormals = new Array<THREE.Vector3>();

    protected isUsingRevolution: boolean;
    protected isUsingCollision: boolean;
    protected isUsingCollisionPlanes: boolean;
    protected isUsingSizeScale: boolean;
    protected isScaleSizeRegular: boolean;
    protected maxAbsVelocity: THREE.Vector3;
    protected startMassRange: { min: number, max: number };
    protected meshNormal: THREE.Vector3;
    protected meshNormalThresholdRange: Range_T;
    protected meshScaleRange: Range3_T;
    protected meshSpawning: MeshSpawning_T;
    protected meshSpawningStaticMesh: THREE.Mesh;
    protected isVelocityFromMesh: boolean;
    protected velocityScaleRange: Range3_T;
    protected isUsingColorFromMesh: boolean;
    protected isUniformMeshScale: boolean;
    protected isUniformVelocityScale: boolean;
    protected addVelocityMultiplierRange: Range3_T;
    protected globalOffset = new Vector3();
    protected relativeBoneIndexRange: Range_T;
    protected effectAxis: EffectAxis_T;
    protected revolutionCenterOffsetRange: Range3_T;
    protected revolutionsPerSecondRange: Range3_T;
    protected colorMultiplierRange: Range3_T;
    protected startSizeRange: Range3_T;
    protected isUniformScale: boolean;
    protected startVelocityRadialRange: Range_T;
    protected addVelocityFromOwner: boolean;
    protected scaleSizeByVelocityMax: number;
    protected startSpinRange: Range3_T;
    protected spinsPerSecondRange: Range3_T;
    protected clockwiseSpinChance: THREE.Vector3;
    protected isUsingRandomSubdiv: boolean;
    protected isBlendBetweenSubdivisions: boolean;
    protected subdivStart: number;
    protected subdivEnd: number;
    protected texSubdivU: number;
    protected texSubdivV: number;
    protected spawningSound: CollisionSound_T;
    protected spawningSoundIndex: Range_T;
    protected spawningSoundProbability: Range_T;
    protected isDisabled: boolean;

    protected extentMultiplier: Vector3;
    protected collisionPlanes: THREE.Vector4[];
    protected collisionSound: CollisionSound_T;
    protected currentCollisionSoundIndex: number = 0;
    protected collisionSoundIndex: Range_T;
    protected spawnAmount: number;
    protected sounds: IParticleSoundDecodeInfo[];
    protected collisionSoundProbability: Range_T;
    protected isUsingSpawnedVelocityScale: boolean;
    protected spawnedVelocityScaleRange: Range3_T;
    protected isUsingMaxCollisions: boolean;
    protected maxCollisions: Range_T;
    protected dampingFactorRange: Range3_T;
    protected isDampingRotation: boolean;
    protected rotationDampingFactorRange: Range3_T;
    protected useAbsoluteTimeForSizeScale: boolean;
    protected sizeScaleRepeats: number;
    protected sizeScale: { relTime: number, relSize: number }[];
    protected isUsingVelocityScale: boolean;
    protected velocityScaleRepeats: number;
    protected velocityScale: { relativeTime: number, relativeVelocity: THREE.Vector3 }[];
    protected scaleSizeXByVelocity: boolean;
    protected scaleSizeYByVelocity: boolean;
    protected scaleSizeZByVelocity: boolean;
    protected scaleSizeByVelocityMultiplier: THREE.Vector3;
    protected determineVelocityByLocationDifference: boolean;
    protected isUsingRevolutionScale: boolean;
    protected revolutionScaleRepeats: number;
    protected revolutionScale: { relativeTime: number, relativeRevolution: THREE.Vector3 }[];
    protected isUsingColorScale: boolean;
    protected colorScaleRepeats: number;
    protected colorScale: { relativeTime: number, color: THREE.Vector4 }[];
    protected drawStyle: DrawStyle_T;
    protected isFadingOut: boolean;
    protected fadeOutStartTime: number;
    protected fadeOutFactor: THREE.Vector4;
    protected isFadingIn: boolean;
    protected fadeInEndTime: number;
    protected fadeInFactor: THREE.Vector4;
    protected fadeFactor: number = 1;
    protected fadeOutDuration: number = 0;
    protected opacity: number;
    protected minSquaredVelocity: number;
    protected allParticlesDead: boolean;
    protected startLocationShape: StartLocationShape_T;
    protected startLocationOffset: THREE.Vector3;
    protected startVelocityRange: Range3_T;
    protected startLocationRange: any; // unused - never populated from decode data, no shape to confirm
    protected sphereRadiusRange: Range_T;
    protected startLocationPolarRange: Range3_T;
    protected currentMeshSpawningIndex: number;
    protected isSpawningTowardsNormal: boolean;
    protected realMeshNormal: any;
    protected meshNormalThreshold: Range_T;
    protected uniformMeshScale: boolean;
    protected uniformVelocityScale: boolean;
    protected otherIndex: number = 0;
    protected getVelocityDirectionFrom: VelocityDirection_T;
    protected maxSizeScale: number;
    protected currentSpawningSoundIndex: number = 0;

    public getCurrentTime() { return this.currentTime; }
    public isFinished() { return this.isDisabled || this.allParticlesDead; }
    public setDisabled(disabled: boolean): void { this.isDisabled = disabled; }
    public kill() {
        this.isRespawningDeadParticles = false;
        this.initialParticlesPerSecond = 0;
        this.generalSettings.particlesPerSecond = 0;
        this.isAutoReset = this.isAutoDestroyed = false;
        this.killPending = true;
    }
    public fadeOut(duration: number): void {
        this.kill();
        this.fadeOutDuration = duration;
    }
    public getUnrealScriptProperty(id: string): ScriptValue_T {
        const name = getScriptPropertyName(id);

        if (name === "initialdelayrange") return { Min: this.initialDelayRange.min, Max: this.initialDelayRange.max };
        const key = findScriptPropertyKey(this.scriptProperties, name);

        return key === undefined ? null : this.scriptProperties.get(key);
    }

    public setUnrealScriptProperty(id: string, value: ScriptValue_T): void {
        const name = getScriptPropertyName(id);

        if (name === "initialdelayrange") {
            this.initialDelayRange = { min: (value as any).Min, max: (value as any).Max };
            return;
        }

        if (name === "skeletalmeshactor") this.skeletalMeshActor = value as string | Object3D;
        this.scriptProperties.set(findScriptPropertyKey(this.scriptProperties, name) ?? id.slice(id.lastIndexOf(".") + 1), value);
    }

    public handlesUnrealNative(_index: number, name: string): boolean { return name.toLowerCase() === "trigger"; }
    public callUnrealNative(call: ScriptNativeCall_T): ScriptValue_T {
        if (call.context === this && call.name.toLowerCase() === "trigger") { this.trigger(); return undefined; }
        if (call.self !== this && call.self.callUnrealNative) return call.self.callUnrealNative(call);

        throw new Error(`UnrealScript native '${call.name}' (${call.index}) is not implemented for '${call.context.scriptClassId}'.`);
    }
    public trigger(): void {
        // Engine.dll UParticleEmitter::execTrigger 0x89dcae..0x89dcf5.
        if (!this.isDisabled) return;
        if (this.isTriggerDisabled) this.isDisabled = false;
        if (this.isResetOnTrigger) this.reset();
        if (!this.spawnOnTriggerRange || !Number.isFinite(this.spawnOnTriggerRange.min) || !Number.isFinite(this.spawnOnTriggerRange.max)) throw new Error(`Emitter '${this.name}' has invalid SpawnOnTriggerRange.`);

        this.currentSpawnOnTrigger = Math.trunc(this.currentSpawnOnTrigger + randRange(this.spawnOnTriggerRange.min, this.spawnOnTriggerRange.max));
        if (this.currentSpawnOnTrigger) this.allParticlesDead = false;
    }
    public reset(): void {
        if (!this.autoResetTimeRange || !Number.isFinite(this.autoResetTimeRange.min) || !Number.isFinite(this.autoResetTimeRange.max)) throw new Error(`Emitter '${this.name}' has invalid AutoResetTimeRange.`);

        // UParticleEmitter::Reset 0x89dfd0..0x89e060; visual flags mirror native ActiveParticles=0.
        this.activeParticles = 0;
        this.particleIndex = 0;
        this.otherIndex = 0;
        this.activeCount = 0;
        this.allParticlesDead = false;
        this.warmedUp = false;
        this.initialDelay = Math.fround(randRange(this.initialDelayRange.min, this.initialDelayRange.max));
        this.timeTillReset = Math.fround(randRange(this.autoResetTimeRange.min, this.autoResetTimeRange.max));
        if (this.parent) this.oldOwnerLocation.copy(this.parent.position);
        for (const particle of this.particles) particle.flags = 0;
        for (const particle of this.particlePool) particle.visible = false;
        if (this.instancedMesh) this.instancedMesh.clearInstances();
    }
    public setRenderOrder(renderOrder: number): void {
        this.traverse(object => object.renderOrder = renderOrder);
    }
    public setDelayed(delay: number): void {
        this.initialDelayRange.min += delay;
        this.initialDelayRange.max += delay;
    }
    public getForcedLifeTime(): number { return this.forcedLifeTime ? this.lifetimeRange.max : 0; }

    public adjustParticleLife(lifetime: number, delta: number): void {
        // Engine.dll SetParticleLifeTimeRange 0x8a2e3c: ForcedFade is nested under ForcedLifeTime.
        if (this.forcedLifeTime) {
            this.lifetimeRange.min += delta;
            this.lifetimeRange.max += delta;
            if (this.forcedFade) this.fadeOutStartTime += delta;
        }

        if (!this.forcedMaxParticles) return;

        // Engine.dll SetParticleMaxParticles 0x8a2f6c: truncate the initial rate before multiplying.
        const count = Math.trunc(Math.trunc(this.initialParticlesPerSecond) * (lifetime - (this.lifetimeRange.min + this.lifetimeRange.max) / 2));

        if (!Number.isFinite(count)) throw new Error(`Invalid adjusted particle count '${count}' for '${this.name}'.`);

        // Engine.dll 0x8a2f8c stores signed counts; Core.dll FArray::Add 0x10109f7f..82 does not reject negatives.
        this.maxParticles = count;
        if (this.currentTime !== undefined) return;

        this.maxActiveParticles = count;
        if (count <= this.particles.length) return;

        if (this.instancedMesh) {
            const previous = this.instancedMesh;
            this.instancedMesh = previous.withCapacity(count);
            this.instancedMesh.renderOrder = previous.renderOrder;
            previous.removeFromParent();
            previous.geometry.dispose();
            this.particleSpace.add(this.instancedMesh);
        }

        for (let i = this.particles.length; i < count; i++) {
            this.particles[i] = new Particle_T();
            if (this.instancedMesh) continue;

            const particle = this.particlePool[i] = Particle.init(this, this.initParticleMesh());

            particle.name = this.name + "_" + i;
            if (particle.children[0]) {
                particle.children[0].name = this.name + "_" + i + "_vis";
                particle.children[0].renderOrder = this.renderOrder;
            }
            this.particleSpace.add(particle);
        }
    }

    public setSizeScale(scale: number): void {
        if (!Number.isFinite(scale) || scale < 0) throw new Error(`Invalid emitter size scale '${scale}'.`);

        this.acceleration.multiplyScalar(scale);
        this.initialSettings.position.min.multiplyScalar(scale);
        this.initialSettings.position.max.multiplyScalar(scale);
        this.sphereRadiusRange.min *= scale;
        this.sphereRadiusRange.max *= scale;
        this.startLocationPolarRange.min.multiplyScalar(scale);
        this.startLocationPolarRange.max.multiplyScalar(scale);
        this.initialSettings.scale.min.multiplyScalar(scale);
        this.initialSettings.scale.max.multiplyScalar(scale);
        this.initialSettings.velocity.min.multiplyScalar(scale);
        this.initialSettings.velocity.max.multiplyScalar(scale);
    }

    public setSpeedScale(scale: number): void {
        if (!Number.isFinite(scale)) throw new Error(`Invalid emitter speed scale '${scale}'.`);
        if (scale <= 0) scale = minVelocityScale;

        const inverse = Math.fround(1 / scale);
        this.lifetimeRange.min = Math.fround(this.lifetimeRange.min * inverse);
        this.lifetimeRange.max = Math.fround(this.lifetimeRange.max * inverse);
        this.initialParticlesPerSecond = Math.fround(this.initialParticlesPerSecond * scale);
        this.fadeInEndTime = Math.fround(this.fadeInEndTime * inverse);
        this.fadeOutStartTime = Math.fround(this.fadeOutStartTime * inverse);
        this.minSquaredVelocity = Math.fround(this.minSquaredVelocity * scale);

        this.acceleration.set(Math.fround(this.acceleration.x * scale * scale), Math.fround(this.acceleration.y * scale * scale), Math.fround(this.acceleration.z * scale * scale));
        for (const range of [this.spinsPerSecondRange, this.initialSettings.velocity, this.velocityLossRange]) {
            range.min.set(Math.fround(range.min.x * scale), Math.fround(range.min.y * scale), Math.fround(range.min.z * scale));
            range.max.set(Math.fround(range.max.x * scale), Math.fround(range.max.y * scale), Math.fround(range.max.z * scale));
        }

        // Engine 105D3278/105D3290 both scale MaxAbsVelocity.X; Y is untouched.
        this.maxAbsVelocity.x = Math.fround(Math.fround(this.maxAbsVelocity.x * scale) * scale);
        this.maxAbsVelocity.z = Math.fround(this.maxAbsVelocity.z * scale);
    }
    public setStartLocationRangeXZ(x: number, z: number): void {
        this.initialSettings.position.min.x = this.initialSettings.position.max.x = x;
        this.initialSettings.position.min.z = this.initialSettings.position.max.z = z;
    }

    public setStartVelocityRangeX(velocity: number): void {
        this.initialSettings.velocity.min.x = this.initialSettings.velocity.max.x = velocity;
    }

    public multiplyOpacity(opacity: number): void { this.opacity *= opacity; }

    public getLightTexture(): Texture | null {
        const mesh = (this.instancedMesh || this.particlePool[0]) as { material?: THREE.Material | THREE.Material[] };
        const material = mesh ? (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as any : null;

        if (material && material.isShaderMaterial && material.uniforms.map) return material.uniforms.map.value;
        if (!this.material) return null;

        return this.material.type === "sprite" ? this.material.sprites[0].uniforms.map.texture : this.material.map?.uniforms.map.texture ?? null;
    }

    public sampleLight(position: Vector3, color: Color): number {
        position.set(0, 0, 0);
        color.setRGB(0, 0, 0);
        if (!this.visible || this.drawStyle === "modulate" || this.drawStyle === "darken" || (!this.material && !this.isMeshEmitter)) return 0;

        let weight = 0, count = 0, extent = 0;
        const stride = Math.max(1, Math.ceil(this.particles.length / 32));

        for (let i = 0; i < this.particles.length; i += stride) {
            const particle = this.particles[i];

            if (!(particle.flags & EParticleFlags_T.PTF_Active)) continue;

            const brightness = Math.max(particle.color.x, particle.color.y, particle.color.z);

            position.addScaledVector(particle.position, brightness);
            color.r += particle.color.x;
            color.g += particle.color.y;
            color.b += particle.color.z;
            weight += brightness;
            extent = Math.max(extent, particle.scale.length() * this.particleGeometryRadius);
            count++;
        }
        if (weight <= 0 || count === 0) return 0;

        position.divideScalar(weight);
        this.particleSpace.localToWorld(position);
        color.multiplyScalar(1 / count);
        return Math.min(400, Math.max(120, extent * this.matrixWorld.getMaxScaleOnAxis() * 2));
    }

    public constructor(config: EmitterConfig_T) {
        super();

        this.fadingSettings = {
            fadeIn: config.fadeIn ? { time: config.fadeIn.time * 1000, color: new Vector4().fromArray(config.fadeIn.color || [1, 1, 1, 1]) } : null,
            fadeOut: config.fadeOut ? { time: config.fadeOut.time * 1000, color: new Vector4().fromArray(config.fadeOut.color || [1, 1, 1, 1]) } : null
        };

        this.generalSettings = {
            colorMultiplierRange: { min: new Vector3().fromArray(config.colorMultiplierRange?.min ?? [1, 1, 1]), max: new Vector3().fromArray(config.colorMultiplierRange?.max ?? [1, 1, 1]) },
            opacity: config.opacity ?? 1,
            maxParticles: config.maxParticles ?? 2,
            acceleration: new Vector3().fromArray(config.acceleration ?? [0, 0, 0]),
            lifetime: { min: config.lifetime[0] * 1000, max: config.lifetime[1] * 1000 },
            particlesPerSecond: config.particlesPerSecond ?? 0
        };

        this.changesOverLifetimeSettings = {
            scale: buildChangeRanges(config.changesOverLifetime.scale)
        };

        this.sizeScale = (config.changesOverLifetime.scale?.values ?? [])
            .map(([relTime, relSize]) => ({ relTime, relSize }));
        this.velocityScale = ((config.changesOverLifetime as any).velocity?.values ?? [])
            .map(([relTime, v]: [number, [number, number, number]]) => ({ relativeTime: relTime, relativeVelocity: new Vector3().fromArray(v) }));
        this.revolutionScale = (config.changesOverLifetime.revolution?.values ?? [])
            .map(([relTime, v]) => ({ relativeTime: relTime, relativeRevolution: new Vector3().fromArray(v) }));
        this.revolutionScaleRepeats = config.changesOverLifetime.revolution?.repeats ?? 0;
        this.colorScale = ((config.changesOverLifetime as any).color?.values ?? [])
            .map(([relTime, c]: [number, number[]]) => ({ relativeTime: relTime, color: new Vector4().fromArray(c) }));

        this.initialSettings = {
            particlesPerSecond: config.initial.particlesPerSecond || 0,
            scale: {
                min: new Vector3().fromArray(config.initial.scale?.min || [1, 1, 1]),
                max: new Vector3().fromArray(config.initial.scale?.max || [1, 1, 1])
            },
            velocity: {
                min: new Vector3().fromArray(config.initial.velocity?.min || [1, 1, 1]),
                max: new Vector3().fromArray(config.initial.velocity?.max || [1, 1, 1])
            },
            position: {
                min: new Vector3().fromArray(config.initial.position?.min || [0, 0, 0]),
                max: new Vector3().fromArray(config.initial.position?.max || [0, 0, 0])
            },
            offset: new Vector3().fromArray(config.initial.offset || [0, 0, 0]),
            angularVelocity: {
                min: new Vector3().fromArray(config.initial.angularVelocity?.min || [1, 1, 1]),
                max: new Vector3().fromArray(config.initial.angularVelocity?.max || [1, 1, 1])
            }
        };
        this.drawScale = config.drawScale ?? 1;
        this.opacity = config.opacity ?? 1; // updateParticles' fade logic reads this.opacity, not generalSettings.opacity above
        this.sounds = config.sounds ?? [];

        Object.assign(this, config.settings);
        this.rotationOffset.fromArray(config.rotationOffset || [0, 0, 0, 1]);

        this.startLocationShape = this.startLocationShape ?? "box";
        this.meshSpawning = this.meshSpawning ?? "none";
        this.rotationSource = this.rotationSource ?? "none";
        this.coordinateSystem = this.coordinateSystem ?? "independent";
        this.isIndependentSprayAccel = this.isIndependentSprayAccel ?? false;
        this.effectAxis = this.effectAxis ?? "negativeX";
        this.getVelocityDirectionFrom = this.getVelocityDirectionFrom ?? "none";
        this.useSkeletalLocationAs = this.useSkeletalLocationAs ?? "none";
        this.spawningSound = this.spawningSound ?? "none";
        this.drawStyle = this.drawStyle ?? "normal";
        this.scaleSizeByVelocityMax = this.scaleSizeByVelocityMax ?? Infinity; // no cap unless the data provides one
        this.secondsBeforeInactive = this.secondsBeforeInactive ?? 0; // Lineage II overrides stock UE2's one-second default


        this.maxAbsVelocity = vec3(this.maxAbsVelocity) ?? new Vector3();
        this.meshNormal = vec3(this.meshNormal) ?? new Vector3(0, 0, 1);
        this.rotationNormal = vec3(this.rotationNormal) ?? new Vector3();
        this.clockwiseSpinChance = vec3(this.clockwiseSpinChance) ?? new Vector3();
        this.skeletalScale = vec3(this.skeletalScale) ?? new Vector3(1, 1, 1);
        this.relativeBoneIndexRange = range(this.relativeBoneIndexRange) ?? { min: 0, max: 1 };
        this.extentMultiplier = vec3(this.extentMultiplier) ?? new Vector3();
        this.collisionPlanes = (this.collisionPlanes ?? []).map(vec4);
        this.collisionSound = this.collisionSound ?? "none";
        this.collisionSoundIndex = range(this.collisionSoundIndex) ?? { min: 0, max: 0 };
        this.collisionSoundProbability = range(this.collisionSoundProbability) ?? { min: 1, max: 1 };
        this.maxCollisions = range(this.maxCollisions);
        this.dampingFactorRange = rangeVec3(this.dampingFactorRange);
        this.rotationDampingFactorRange = rangeVec3(this.rotationDampingFactorRange);
        this.spawnedVelocityScaleRange = rangeVec3(this.spawnedVelocityScaleRange);
        this.scaleSizeByVelocityMultiplier = vec3(this.scaleSizeByVelocityMultiplier) ?? new Vector3(1, 1, 1);
        this.spawningSoundIndex = range(this.spawningSoundIndex) ?? { min: 0, max: 0 };
        this.spawningSoundProbability = range(this.spawningSoundProbability) ?? { min: 1, max: 1 };
        this.meshScaleRange = rangeVec3(this.meshScaleRange);
        this.startSpinRange = rangeVec3(this.startSpinRange);
        this.initialDelayRange = range(this.initialDelayRange) ?? { min: 0, max: 0 };
        this.spawnOnTriggerRange = range(this.spawnOnTriggerRange);
        this.autoResetTimeRange = range(this.autoResetTimeRange);
        this.startVelocityRadialRange = range(this.startVelocityRadialRange) ?? { min: 0, max: 0 };
        this.fadeInFactor = vec4(this.fadeInFactor);
        this.fadeOutFactor = vec4(this.fadeOutFactor);

        this.acceleration = new Vector3().fromArray(config.acceleration ?? [0, 0, 0]);
        this.realVelocityLossRange = config.velocityLossRange ? {
            min: new Vector3().fromArray(config.velocityLossRange.min),
            max: new Vector3().fromArray(config.velocityLossRange.max)
        } : { min: new Vector3(0, 0, 0), max: new Vector3(0, 0, 0) };

        this.oldOwnerLocation = this.parent?.position.clone() ?? new Vector3();

        this.startMassRange = { min: config.startMassRange?.[0] ?? 0, max: config.startMassRange?.[1] ?? 0 };
        this.initialTimeRange = { min: config.initialTimeRange?.[0] ?? 0, max: config.initialTimeRange?.[1] ?? 0 };
        this.lifetimeRange = { min: config.lifetime?.[0] ?? 0, max: config.lifetime?.[1] ?? 0 };
        this.colorMultiplierRange = { 
            min: new Vector3().fromArray(config.colorMultiplierRange?.min || [1, 1, 1]), 
            max: new Vector3().fromArray(config.colorMultiplierRange?.max || [1, 1, 1]) 
        };
        this.revolutionCenterOffsetRange = config.revolutionCenterOffsetRange ? {
            min: new Vector3().fromArray(config.revolutionCenterOffsetRange.min),
            max: new Vector3().fromArray(config.revolutionCenterOffsetRange.max)
        } : { min: new Vector3(), max: new Vector3() };
        this.revolutionsPerSecondRange = config.revolutionsPerSecondRange ? {
            min: new Vector3().fromArray(config.revolutionsPerSecondRange.min),
            max: new Vector3().fromArray(config.revolutionsPerSecondRange.max)
        } : { min: new Vector3(), max: new Vector3() };

        this.forcedLifeTime = !!config.forcedLifeTime;
        this.forcedFade = !!config.forcedFade;
        this.forcedMaxParticles = !!config.forcedMaxParticles;
        this.warmupTime = config.warmupTime ?? 0;
        this.warmupTicksPerSecond = config.warmupTicksPerSecond ?? 1;
        this.initialTimeRange = config.initialTimeRange ? { min: config.initialTimeRange[0], max: config.initialTimeRange[1] } : { min: 0, max: 0 };
        this.startLocationPolarRange = config.startLocationPolarRange ? {
            min: new Vector3().fromArray(config.startLocationPolarRange.min),
            max: new Vector3().fromArray(config.startLocationPolarRange.max)
        } : { min: new Vector3(), max: new Vector3() };
        this.addVelocityMultiplierRange = config.addVelocityMultiplierRange ? {
            min: new Vector3().fromArray(config.addVelocityMultiplierRange.min),
            max: new Vector3().fromArray(config.addVelocityMultiplierRange.max)
        } : { min: new Vector3(), max: new Vector3() };
        this.velocityLossRange = config.velocityLossRange ? {
            min: new Vector3().fromArray(config.velocityLossRange.min),
            max: new Vector3().fromArray(config.velocityLossRange.max)
        } : { min: new Vector3(), max: new Vector3() };
        this.sphereRadiusRange = config.sphereRadiusRange ? { min: config.sphereRadiusRange[0], max: config.sphereRadiusRange[1] } : { min: 0, max: 0 };
        this.startSpinRange = {
            min: new Vector3().fromArray(config.initial.angularVelocity?.min || [0, 0, 0]),
            max: new Vector3().fromArray(config.initial.angularVelocity?.max || [0, 0, 0])
        };
        this.spinsPerSecondRange = config.angularVelocity ? {
            min: new Vector3().fromArray(config.angularVelocity.min),
            max: new Vector3().fromArray(config.angularVelocity.max)
        } : { min: new Vector3(), max: new Vector3() };


        this.activeParticles = 0;
        this.particleIndex = 0;
        this.allParticlesDead = false;
        this.warmedUp = false;

        this.maxParticles = this.maxParticles ?? this.generalSettings.maxParticles;

        const poolSize = this.getPoolSize();

        this.particles = new Array(poolSize).fill(1).map(() => new Particle_T())
        this.realMeshNormal = new Vector3().copy(this.meshNormal).normalize();

        this.maxActiveParticles = this.maxParticles;

        // debugger;
    }

    protected getPoolSize(): number { return this.forcedMaxParticles ? this.maxParticles : this.maxParticles * 2; }

    protected finishConstruction(config: EmitterConfig_T): void {
        this.initSettings(config);

        if (this.coordinateSystem === "spray" || this.coordinateSystem === "independent") {
            // Engine.dll RenderParticles 0x106ac0e8 keeps non-relative particles in world space.
            this.particleSpace = new ParticleSpace(this.oldSprayMatrix);
            this.add(this.particleSpace);
        }

        const poolSize = this.getPoolSize();

        this.particlePool = [];

        if (this.isInstancedRendering) {
            this.instancedMesh = this.createInstancedMesh(poolSize);
        }

        if (this.instancedMesh) {
            this.particleSpace.add(this.instancedMesh); // instances are written straight from this.particles, the pool stays empty
        } else {
            for (let i = 0; i < poolSize; i++) {
                const particle = this.particlePool[i] = Particle.init(this, this.initParticleMesh());

                particle.name = this.name + "_" + i;
                if (particle.children[0]) particle.children[0].name = this.name + "_" + i + "_vis";

                this.particleSpace.add(particle);
            }
        }

        if (this.drawScale > 0) {
            this.scale.setScalar(1 / this.drawScale);
        }
    }

    protected applyVelocityDirection(particle: Particle_T): void {
        if (this.getVelocityDirectionFrom === "none") return;

        const direction = tmpPhysicsVector.copy(particle.position).normalize();

        // Engine.dll 0x89f1b7: relative/spray point outwards; other modes point to the owner (our particles are emitter-local).
        if (this.coordinateSystem !== "relative" && this.coordinateSystem !== "spray") direction.negate();

        switch (this.getVelocityDirectionFrom) {
            case "startPositionAndOwner":
                particle.velocity.negate().multiply(direction);
                break;
            case "ownerAndStartPosition":
                particle.velocity.multiply(direction);
                break;
            case "addRadial":
                // Engine.dll SpawnParticle 0x89f23d: scalar FRange sample times radial direction.
                particle.velocity.addScaledVector(direction, randRange(this.startVelocityRadialRange.min, this.startVelocityRadialRange.max));
                // randVector(this.tmpVec, this.startVelocityRadialRange.min, this.startVelocityRadialRange.max), particle.velocity.add(this.tmpVec.clone().multiply(Direction));
                break;
            default: throw new Error(`Unknown particle velocity direction '${this.getVelocityDirectionFrom}'.`);
        }
    }

    public static beginWarmupFrame(): void {
        BaseEmitter.warmupDeadline = 0;
        BaseEmitter.warmupOwner = null;
    }

    public static endWarmupFrame(): void {
        BaseEmitter.warmupDeadline = Infinity;
        BaseEmitter.warmupOwner = null;
    }

    protected canWarmUp(): boolean {
        if (!this.budgetWarmup || BaseEmitter.warmupDeadline === Infinity || BaseEmitter.warmupOwner === this.parent) return true;

        const time = performance.now();
        if (BaseEmitter.warmupDeadline === 0) BaseEmitter.warmupDeadline = time + 2;
        if (time >= BaseEmitter.warmupDeadline) return false;

        BaseEmitter.warmupOwner = this.parent;
        return true;
    }

    public warmUp(relativeTime: number, ticksPerSecond: number) {
        if (relativeTime <= 0 || ticksPerSecond <= 0) return;

        // UE2 warmup (UnParticleSystem.cpp lines 201-208):
        // PrimeTime = LifetimeRange.GetCenter() * RelativeWarmupTime
        // DeltaTime = 1 / WarmupTicksPerSecond
        // Loop: UpdateParticles(DeltaTime) for (WarmupTicksPerSecond * PrimeTime) iterations
        const primeTime = ((this.lifetimeRange.min + this.lifetimeRange.max) / 2) * relativeTime;
        const dt = 1 / ticksPerSecond;
        const numTicks = Math.floor(ticksPerSecond * primeTime);

        for (let i = 0; i < numTicks; i++) {
            this.updateParticles(dt);
        }
    }

    protected updateParticle(_deltaTime: number, _index: number) {
    }

    protected spawnParticle(index: number, spawnTime: number, flags: number = 0, spawnFlags: number = 0, localLocationOffset = ZERO_VECTOR3) {
        // debugger;
        const owner = this.parent || this;

        if (!this.maxParticles || this.killPending || (this.lifetimeRange.max <= 0))
            return;

        // Engine.dll AEmitter::Tick 0x8a538a / 0x8a53f9: SpawnSound follows the first particle, not actor registration.
        const spawnSound = (owner as any).spawnSound;

        if (spawnSound && !(owner as any).scriptProperties.get("FirstSpawnParticle")) {
            (owner as any).scriptProperties.set("FirstSpawnParticle", true);
            owner.getWorldPosition(tmpSoundWorldPos);
            this.pendingSounds.push({ soundName: spawnSound.soundName, dataUri: spawnSound.dataUri, position: [tmpSoundWorldPos.x, tmpSoundWorldPos.y, tmpSoundWorldPos.z], volume: spawnSound.volume / 255, pitch: 1, refDistance: spawnSound.radius, maxDistance: spawnSound.radius * 100 });
        }


        const particle = this.particles[index];

        particle.position.copy(this.initialSettings.offset);
        randVector(particle.velocity, this.initialSettings.velocity.min, this.initialSettings.velocity.max);
        if (this.coordinateSystem === "spray") {
            // Engine.dll 0x89f442..0x89f4ac stores spawn-frame acceleration; 0x8a03d5 reads it per particle.
            particle.acceleration.copy(this.acceleration);

            if (this.isIndependentSprayAccel) {
                this.updateWorldMatrix(true, false);
                tmpWorldToLocal.copy(this.matrixWorld).invert();
                particle.acceleration.applyMatrix3(tmpSprayVelocityTransform.setFromMatrix4(tmpWorldToLocal));
            }
        }

        const applyAll = this.startLocationShape === "all";
        if (applyAll || this.startLocationShape === "box")
            randVector(this.tmpVec, this.initialSettings.position.min, this.initialSettings.position.max),
            particle.position.add(this.tmpVec);
        if (applyAll || this.startLocationShape === "sphere")
            particle.position.add(this.tmpVec.randomDirection().multiplyScalar(randRange(this.sphereRadiusRange.min, this.sphereRadiusRange.max)));
        if (applyAll || this.startLocationShape === "polar") {
            const polar = this.tmpVec;
            randVector(polar, this.startLocationPolarRange.min, this.startLocationPolarRange.max);
            // L2 authors polar ranges in degrees (azimuth 0..360, inclination 0..180) with Z as radius, polar axis along UE Z-up
            const azimuth = polar.x * Math.PI / 180;
            const inclination = polar.y * Math.PI / 180;
            let x, y, z;
            x = polar.z * Math.cos(azimuth) * Math.sin(inclination);
            y = polar.z * Math.sin(azimuth) * Math.sin(inclination);
            z = polar.z * Math.cos(inclination);
            particle.position.add(this.tmpVec.set(x, y, z));
        }

        particle.colorMultiplier.set(1, 1, 1);
        if ((this.meshSpawning !== "none") && this.meshSpawningStaticMesh) {
            __break__();
            let maxIndex = this.meshSpawningStaticMesh.geometry.getAttribute("position").count;
            if (maxIndex > 0) {
                let vertexIndex = (this.meshSpawning === "linear") ? this.currentMeshSpawningIndex++ : (Math.trunc(Math.random() * maxIndex));
                vertexIndex %= maxIndex;
                vertexIndex = clamp(vertexIndex, 0, maxIndex);

                let attrPositions = this.meshSpawningStaticMesh.geometry.getAttribute("position");
                let attrNormals = this.meshSpawningStaticMesh.geometry.getAttribute("normal");

                if (this.isSpawningTowardsNormal) {

                    let normal = new Vector3().fromBufferAttribute(attrNormals, vertexIndex);
                    if ((normal.dot(this.realMeshNormal)) < (1 - 2 * randRange(this.meshNormalThreshold.min, this.meshNormalThreshold.max))) {
                        particle.flags &= ~EParticleFlags_T.PTF_Active;
                        return;
                    }
                }


                let locationScale = randVector(new Vector3(), this.meshScaleRange.min, this.meshScaleRange.max);
                let location = new Vector3().fromBufferAttribute(attrPositions, vertexIndex);
                particle.position.add(this.uniformMeshScale ? location.multiplyScalar(locationScale.x) : location.multiply(locationScale));

                if (this.isVelocityFromMesh) {
                    let velocityScale = randVector(new Vector3(), this.velocityScaleRange.min, this.velocityScaleRange.max);
                    let meshVelocity = new Vector3().fromBufferAttribute(attrNormals, vertexIndex);
                    particle.velocity.add(this.uniformVelocityScale ? meshVelocity.multiplyScalar(velocityScale.x) : meshVelocity.multiply(velocityScale));
                }

                if (this.isUsingColorFromMesh) {
                    let attrColors = this.meshSpawningStaticMesh.geometry.getAttribute("color");

                    let meshColor = new Vector3().fromBufferAttribute(attrColors, vertexIndex);

                    if (attrColors.normalized) meshColor.multiplyScalar(255);

                    particle.colorMultiplier.x = meshColor.x;
                    particle.colorMultiplier.y = meshColor.y;
                    particle.colorMultiplier.z = meshColor.z;
                }
            }
        }

        // debugger;

        particle.boneIndex = -1;
        if (this.useSkeletalLocationAs !== "none" && this.meshVertsAndNormals.length) {
            const numBones = this.meshVertsAndNormals.length;
            const relativeIndex = randRange(this.relativeBoneIndexRange.min, this.relativeBoneIndexRange.max);
            particle.boneIndex = clamp(Math.trunc(relativeIndex * numBones), 0, numBones - 1);
            particle.oldMeshLocation.copy(this.meshVertsAndNormals[particle.boneIndex]).multiply(this.skeletalScale);
            particle.position.add(particle.oldMeshLocation);
        }

        this.otherIndex++;
        if (this.addLocationFromOtherEmitter >= 0) {
            const otherEmitter = owner.children[this.addLocationFromOtherEmitter] as BaseEmitter;

            // Engine.dll 0x89eb62: sibling positions are already emitter-local here.
            if (otherEmitter.activeParticles > 0)
                particle.position.add(otherEmitter.particles[this.otherIndex % otherEmitter.activeParticles].position);
            // let OtherEmitter = owner.Emitters[this.addLocationFromOtherEmitter] as BaseEmitter;
            // if (OtherEmitter.activeParticles > 0)
            //     particle.position.add(OtherEmitter.particles[this.otherIndex % OtherEmitter.activeParticles].position.clone().sub(ownerLocation()));
        }

        switch (this.rotationSource) {
            case "actor":
                // Particle.Location = Particle.Location.TransformVectorBy(GMath.UnitCoords*RotationOffset*owner->Rotation);
                tmpParticleQuaternion.copy(owner.quaternion).multiply(this.rotationOffset);
                particle.position.applyQuaternion(tmpParticleQuaternion);
                break;
            case "offset":
                // Particle.Location = Particle.Location.TransformVectorBy(GMath.UnitCoords*RotationOffset);
                particle.position.applyQuaternion(this.rotationOffset);
                break;
            case "normal": {
                // Engine.dll 0x105cec15: positive-Z effects subtract a quarter turn from the normal's pitch.
                const { x, y, z } = this.rotationNormal;
                const unit = 65535 / (2 * Math.PI);
                const pitch = Math.trunc(Math.atan2(z, Math.hypot(x, y)) * unit);
                const yaw = Math.trunc(Math.atan2(y, x) * unit);
                tmpParticleRotator.set(pitch - (this.effectAxis === "positiveZ" ? 16384 : 0), yaw, 0).toQuaternion(tmpParticleQuaternion);
                particle.position.applyQuaternion(tmpParticleQuaternion);
                break;
            }
        }

        randVector(particle.revolutionCenter, this.revolutionCenterOffsetRange.min, this.revolutionCenterOffsetRange.max);
        randVector(particle.revolutionsPerSecond, this.revolutionsPerSecondRange.min, this.revolutionsPerSecondRange.max);

        if (this.coordinateSystem === "independent") {
            // particle.revolutionCenter.add(ownerLocation());
        }

        if (!(spawnFlags & EParticleSpawnFlags_T.PSF_NoGlobalOffset))
            particle.position.add(this.globalOffset);

        particle.position.add(localLocationOffset);

        particle.oldLocation.copy(particle.position);
        particle.startLocation.copy(particle.position);
        randVector(particle.colorMultiplier, this.colorMultiplierRange.min, this.colorMultiplierRange.max);
        particle.maxLifetime = randRange(this.lifetimeRange.min, this.lifetimeRange.max);
        particle.time = spawnTime + randRange(this.initialTimeRange.min, this.initialTimeRange.max);
        particle.hitCount = 0;
        particle.flags = EParticleFlags_T.PTF_Active | flags;
        particle.mass = randRange(this.startMassRange.min, this.startMassRange.max);
        randVector(particle.startSize, this.initialSettings.scale.min, this.initialSettings.scale.max);
        if (this.isUniformScale) {
            particle.startSize.y = particle.startSize.x;
            particle.startSize.z = particle.startSize.x;
        }
        particle.scale.copy(particle.startSize);
        const currentAccel = tmpCurrentAcceleration.copy(this.coordinateSystem === "spray" ? particle.acceleration : this.acceleration);
        if (this.coordinateSystem === "independent") {
            this.updateWorldMatrix(true, false);
            tmpWorldToLocal.copy(this.matrixWorld).invert();
            tmpWorldRotation.extractRotation(tmpWorldToLocal);
            currentAccel.applyMatrix4(tmpWorldRotation);
        }
        particle.velocity.add(currentAccel.multiplyScalar(spawnTime));
        particle.velocityMultiplier.set(1, 1, 1);
        particle.revolutionsMultiplier.set(1, 1, 1);

        switch (this.rotationSource) {
            case "actor":
                // particle.velocity = particle.velocity.TransformVectorBy(GMath.UnitCoords*RotationOffset*owner->Rotation);
                tmpParticleQuaternion.copy(owner.quaternion).multiply(this.rotationOffset);
                particle.velocity.applyQuaternion(tmpParticleQuaternion);
                break;
            case "offset":
                // particle.velocity = particle.velocity.TransformVectorBy(GMath.UnitCoords*RotationOffset);
                particle.velocity.applyQuaternion(this.rotationOffset);
                break;
            case "normal": {
                // Engine.dll 0x105cf100: velocity uses the unadjusted normal rotation.
                const { x, y, z } = this.rotationNormal;
                const unit = 65535 / (2 * Math.PI);
                tmpParticleRotator.set(Math.trunc(Math.atan2(z, Math.hypot(x, y)) * unit), Math.trunc(Math.atan2(y, x) * unit), 0).toQuaternion(tmpParticleQuaternion);
                particle.velocity.applyQuaternion(tmpParticleQuaternion);
                break;
            }
        }

        // Engine.dll SpawnParticle 0x89f3ce / UpdateParticles 0x8a18f4: PTCS_Spray particles stay in world space after birth.
        if (this.coordinateSystem === "spray") {
            const emitterRotation = (owner as any).emitterRotation as Quaternion;

            if (emitterRotation) {
                particle.position.applyQuaternion(emitterRotation);
                particle.velocity.applyQuaternion(emitterRotation);
            }
        }

        this.applyVelocityDirection(particle);


        if (this.addVelocityFromOwner && this.coordinateSystem !== "relative")
            __break__(); // && particle.velocity.add(randVector(this.tmpVec, this.addVelocityMultiplierRange.min, this.addVelocityMultiplierRange.max).clone().multiply(owner.AbsoluteVelocity));

        if (this.addVelocityFromOtherEmitter >= 0) {
            const otherEmitter = owner.children[this.addVelocityFromOtherEmitter] as BaseEmitter;

            // Engine.dll 0x89f2e8: use the same OtherIndex as sibling location.
            if (otherEmitter.activeParticles > 0)
                particle.velocity.add(randVector(this.tmpVec, this.addVelocityMultiplierRange.min, this.addVelocityMultiplierRange.max).multiply(otherEmitter.particles[this.otherIndex % otherEmitter.activeParticles].velocity));
            // let OtherEmitter = owner.Emitters[this.addVelocityFromOtherEmitter];
            // if (OtherEmitter.ActiveParticles > 0)
            //     particle.velocity.add(randVector(this.tmpVec, this.addVelocityMultiplierRange.min, this.addVelocityMultiplierRange.max).clone().multiply(OtherEmitter.Particles[this.otherIndex % OtherEmitter.ActiveParticles].Velocity));
        }

        if (this.coordinateSystem === "independent" && spawnTime > 0) {
            const ownerVelocity = tmpPhysicsVector.copy(owner.position).sub(this.oldOwnerLocation).divideScalar(clamp(this.lastDeltaTime, 0.001, 1.0));
            particle.position.sub(ownerVelocity.multiplyScalar(spawnTime));
        }
        particle.position.add(tmpPhysicsVector.copy(particle.velocity).multiplyScalar(spawnTime));

        if (this.scaleSizeXByVelocity || this.scaleSizeYByVelocity || this.scaleSizeZByVelocity) {
            let VelocitySize = Math.min(particle.velocity.length(), this.scaleSizeByVelocityMax);
            if (this.scaleSizeXByVelocity)
                particle.scale.x *= VelocitySize * this.scaleSizeByVelocityMultiplier.x;
            if (this.scaleSizeYByVelocity)
                particle.scale.y *= VelocitySize * this.scaleSizeByVelocityMultiplier.y;
            if (this.scaleSizeZByVelocity)
                particle.scale.z *= VelocitySize * this.scaleSizeByVelocityMultiplier.z;
        }

        if (particle.mass)
            particle.mass = 1 / particle.mass;

        randVector(particle.startSpin, this.startSpinRange.min, this.startSpinRange.max);
        randVector(particle.spinsPerSecond, this.spinsPerSecondRange.min, this.spinsPerSecondRange.max);

        if (this.clockwiseSpinChance.x > Math.random())
            particle.spinsPerSecond.x *= -1;
        if (this.clockwiseSpinChance.y > Math.random())
            particle.spinsPerSecond.y *= -1;
        if (this.clockwiseSpinChance.z > Math.random())
            particle.spinsPerSecond.z *= -1;

        particle.startSpin.multiplyScalar(0xFFFF);
        particle.spinsPerSecond.multiplyScalar(0xFFFF);

        if (this.isUsingRandomSubdiv) {
            if (this.subdivEnd)
                particle.subdivision = Math.trunc((this.subdivEnd - this.subdivStart) * Math.random() + this.subdivStart);
            else
                particle.subdivision = Math.trunc(Math.random() * this.texSubdivU * this.texSubdivV);
        }
        else
            particle.subdivision = -1;


        if ((particle.time > particle.maxLifetime) && particle.maxLifetime)
            this.spawnParticle(index, (particle.time % particle.maxLifetime));

        if ((this.spawningSound !== "none") && this.sounds.length) {
            let soundIndex = 0;
            switch (this.spawningSound) {
                case "linearGlobal":
                case "linearLocal":
                    soundIndex = this.currentSpawningSoundIndex++;
                    break;
                case "random":
                    soundIndex = Math.trunc(1000 * Math.random());
                    break;
            }

            soundIndex %= Math.trunc((this.spawningSoundIndex.max - this.spawningSoundIndex.min) ? (this.spawningSoundIndex.max - this.spawningSoundIndex.min) + 1 : this.sounds.length);
            soundIndex += Math.trunc(this.spawningSoundIndex.min);
            soundIndex = clamp(soundIndex, 0, this.sounds.length - 1);

            const sound = this.sounds[soundIndex];

            if (Math.random() <= (randRange(sound.probability[0], sound.probability[1]) * randRange(this.spawningSoundProbability.min, this.spawningSoundProbability.max))) {
                tmpSoundWorldPos.copy(particle.position);
                this.localToWorld(tmpSoundWorldPos);

                const refDistance = randRange(sound.radius[0], sound.radius[1]);

                this.pendingSounds.push({
                    soundName: sound.soundName, dataUri: sound.dataUri,
                    position: [tmpSoundWorldPos.x, tmpSoundWorldPos.y, tmpSoundWorldPos.z],
                    volume: randRange(sound.volume[0], sound.volume[1]), // UE2 also factors in owner.TransientSoundVolume, not tracked here
                    pitch: randRange(sound.pitch[0], sound.pitch[1]),
                    refDistance,
                    maxDistance: refDistance * 100 // GAudioMaxRadiusMultiplier = 100 in UE2
                });
            }
        }

        this.allParticlesDead = false;
    }

    protected getLevel(): SectorObject {
        for (let object = this.parent; object; object = object.parent)
            if ((object as any).isSectorObject) return object as SectorObject;
        return null;
    }

    protected updateMeshJointsAndNormals(): number {
        if (!this.skeletalMeshActor || this.useSkeletalLocationAs === "none") {
            this.meshVertsAndNormals.length = 0;
            return 0;
        }

        const level = this.getLevel() ?? (this.parent as EmitterActor)?.physicsManager?.getParent().getComponent("render").getLevel();
        const actor = typeof this.skeletalMeshActor === "string" ? level?.getLevelActorByUuid(this.skeletalMeshActor) as unknown as Object3D : this.skeletalMeshActor;
        if (!actor?.traverse || (actor as any).isPendingKill?.()) {
            this.meshVertsAndNormals.length = 0;
            return 0;
        }

        let skeleton: LocalSpaceSkeleton;
        actor.traverse(object => {
            if (!skeleton && (object as any).isSkinnedMesh) skeleton = (object as any).skeleton;
        });
        if (!skeleton?.getBoneWorldMatrix) {
            this.meshVertsAndNormals.length = 0;
            return 0;
        }

        this.updateWorldMatrix(true, false);
        tmpEmitterInverse.copy(this.matrixWorld).invert();
        const start = skeleton.bones.length > 1 ? 1 : 0;
        const count = skeleton.bones.length - start;
        const vectors = this.meshVertsAndNormals;
        while (vectors.length < count * 2) vectors.push(new Vector3());
        vectors.length = count * 2;
        // Engine.dll GetMeshJointsAndNormals 0x94ab51 stores each joint followed by its parent direction.
        for (let i = 0; i < count; i++) {
            const index = i + start;
            skeleton.getBoneWorldMatrix(index, tmpBoneMatrix);
            vectors[i * 2].setFromMatrixPosition(tmpBoneMatrix.premultiply(tmpEmitterInverse));
            const parent = skeleton.bones.indexOf(skeleton.bones[index].parent as any);
            if (parent >= 0 && parent !== index) {
                skeleton.getBoneWorldMatrix(parent, tmpBoneMatrix);
                vectors[i * 2 + 1].setFromMatrixPosition(tmpBoneMatrix.premultiply(tmpEmitterInverse)).sub(vectors[i * 2]).normalize();
            } else vectors[i * 2 + 1].set(1, 0, 0);
        }
        return vectors.length;
    }

    protected collideParticle(particle: Particle_T, index: number, deltaTime: number): boolean {
        this.updateWorldMatrix(true, false);
        const query = tmpCollisionQuery;
        query.location.copy(particle.oldLocation).applyMatrix4(this.matrixWorld);
        query.delta.copy(particle.position).applyMatrix4(this.matrixWorld).sub(query.location);
        if (!query.delta.lengthSq()) return false;

        const normal = tmpCollisionNormal;
        const position = tmpCollisionPosition;
        const offset = tmpCollisionOffset.copy(query.delta).normalize().multiply(this.extentMultiplier).multiply(particle.scale);
        const physics = (this.parent as EmitterActor)?.physicsManager ?? this.getLevel()?.physicsManager;
        let collided = false;
        if (this.isUsingCollision && physics) {
            query.delta.add(offset);
            const hit = physics.singleLineCheck(query);
            if (hit) {
                normal.copy(hit.normal);
                position.copy(hit.location).sub(offset);
                collided = true;
            }
        }

        if (!collided && this.isUsingCollisionPlanes) {
            query.delta.copy(particle.position).applyMatrix4(this.matrixWorld).sub(query.location);
            for (const plane of this.collisionPlanes) {
                normal.set(plane.x, plane.y, plane.z);
                const start = normal.dot(query.location) - plane.w;
                const end = start + normal.dot(query.delta);
                if (Math.sign(start) === Math.sign(end) || start === end) continue;
                position.copy(query.location).addScaledVector(query.delta, start / (start - end));
                collided = true;
                break;
            }
        }
        if (!collided) return false;

        if (this.collisionSound !== "none" && this.sounds.length) {
            let soundIndex = 0;
            switch (this.collisionSound) {
                case "linearGlobal": soundIndex = this.currentCollisionSoundIndex++; break;
                case "linearLocal": soundIndex = particle.hitCount; break;
                case "random": soundIndex = Math.trunc(Math.random() * 1000); break;
            }
            const range = this.collisionSoundIndex;
            soundIndex %= Math.trunc(range.max !== range.min ? range.max - range.min + 1 : this.sounds.length);
            soundIndex = clamp(soundIndex + Math.trunc(range.min), 0, this.sounds.length - 1);

            const sound = this.sounds[soundIndex];
            if (Math.random() <= randRange(sound.probability[0], sound.probability[1]) * randRange(this.collisionSoundProbability.min, this.collisionSoundProbability.max)) {
                const radius = randRange(sound.radius[0], sound.radius[1]);
                this.pendingSounds.push({ soundName: sound.soundName, dataUri: sound.dataUri, position: position.toArray(), volume: randRange(sound.volume[0], sound.volume[1]), pitch: randRange(sound.pitch[0], sound.pitch[1]), refDistance: radius, maxDistance: radius * 100 });
            }
        }

        particle.hitCount++;
        if (this.isUsingMaxCollisions && particle.hitCount >= Math.floor(randRange(this.maxCollisions.min, this.maxCollisions.max))) {
            if (!this.isRespawningDeadParticles) {
                particle.flags &= ~EParticleFlags_T.PTF_Active;
                return true;
            }
            this.spawnParticle(index, deltaTime * 0.5);
            return true;
        }

        tmpCollisionMatrix.copy(this.matrixWorld).invert();
        position.addScaledVector(normal, 0.01);
        normal.applyMatrix3(tmpCollisionNormalMatrix.getNormalMatrix(tmpCollisionMatrix)).normalize();
        particle.velocity.addScaledVector(this.updateAcceleration, -0.5).reflect(normal);
        if (this.dampingFactorRange) particle.velocity.multiply(randVector(this.tmpVec, this.dampingFactorRange.min, this.dampingFactorRange.max));
        if (this.isDampingRotation && this.rotationDampingFactorRange)
            particle.spinsPerSecond.multiply(randVector(this.tmpVec, this.rotationDampingFactorRange.min, this.rotationDampingFactorRange.max));

        particle.position.copy(position).applyMatrix4(tmpCollisionMatrix);
        particle.oldLocation.copy(particle.position);

        const target = this.parent?.children[this.spawnFromOtherEmitter] as BaseEmitter;
        if (target && target !== this && this.spawnAmount) {
            const spawnPosition = this.childSpawnPosition.copy(particle.position);
            const spawnNormal = this.childSpawnNormal.copy(normal);
            for (let i = 0; i < this.spawnAmount; i++) {
                const child = target.spawnChildParticle(spawnPosition, deltaTime);
                if (child && this.isUsingSpawnedVelocityScale && this.spawnedVelocityScaleRange)
                    child.velocity.add(this.tmpVec.copy(spawnNormal).multiply(randVector(tmpPhysicsVector2, this.spawnedVelocityScaleRange.min, this.spawnedVelocityScaleRange.max)));
            }
        }
        return true;
    }

    protected readonly childSpawnPosition = new Vector3();
    protected readonly childSpawnNormal = new Vector3();
    protected readonly updateAcceleration = new Vector3();
    protected spawningChild = false;
    protected spawningBranches = false;

    public spawnChildParticle(position: Vector3, time: number, linked?: Particle_T) {
        if (this.spawningChild || this.spawningBranches || !this.maxActiveParticles || this.killPending) return null;

        this.spawningChild = true;
        try {
            const index = this.particleIndex;
            const active = this.particles[index].flags & EParticleFlags_T.PTF_Active;
            this.spawnParticle(index, time, 0, EParticleSpawnFlags_T.PSF_NoGlobalOffset | EParticleSpawnFlags_T.PSF_NoOwnerLocation, position);
            const particle = this.particles[index];
            if (linked) {
                particle.time = linked.time;
                particle.maxLifetime = linked.maxLifetime;
            }
            if (!active && particle.flags & EParticleFlags_T.PTF_Active) this.activeCount++;
            this.activeParticles = Math.max(this.activeParticles, index + 1);
            this.particleIndex = (index + 1) % this.maxActiveParticles;
            return particle;
        } finally {
            this.spawningChild = false;
        }
    }

    protected spawnParticles(oldLeftover: number, rate: number, deltaTime: number) {
        const owner = this.parent || this; // Fallback to self (identity) for warmup

        if (rate <= 0)
            return 0;

        // debugger

        let newLeftover = oldLeftover + deltaTime * rate;
        let spawnCount = Math.trunc(newLeftover);

        newLeftover = newLeftover - spawnCount;

        const increment = 1 / rate;
        const startTime = deltaTime + oldLeftover * increment - increment;

        spawnCount = clamp(spawnCount, 0, this.maxActiveParticles);
        if (this.currentSpawnOnTrigger) {
            spawnCount = clamp(spawnCount, 0, this.currentSpawnOnTrigger);
            this.currentSpawnOnTrigger -= spawnCount;
        }

        let percent;
        const shouldInterpolate = this.oldOwnerLocation.distanceToSquared(owner.position) > 1;

        for (let i = 0; i < spawnCount; i++) {

            this.spawnParticle(this.particleIndex, startTime - i * increment, EParticleFlags_T.PTF_InitialSpawn);

            // Laurent -- location interpolation
            if (shouldInterpolate && this.coordinateSystem === "independent") {
                percent = 1 - (i + 1) / spawnCount;
                this.particles[this.particleIndex].position.add(tmpPhysicsVector.copy(this.oldOwnerLocation).sub(owner.position).multiplyScalar(percent));
            }

            this.activeParticles = Math.max(this.activeParticles, this.particleIndex + 1);
            this.activeCount++;
            this.particleIndex = (this.particleIndex + 1) % this.maxActiveParticles;
        }

        return newLeftover;
    }

    protected initSpriteParticles() {
        this.spriteParticles = null;
        if (!this.isSpriteEmitter || !this.instancedMesh
            || this.useSkeletalLocationAs !== "none" || this.isUsingCollision || this.isUsingCollisionPlanes || this.isUsingRevolution || this.isUsingRevolutionScale
            || this.isUsingVelocityScale || this.scaleSizeXByVelocity || this.scaleSizeYByVelocity || this.scaleSizeZByVelocity
            || (this.isFadingIn && !this.fadeInFactor) || (this.isFadingOut && !this.fadeOutFactor))
            return;

        const spriteParticles = this.spriteParticles = SpriteParticles.create(this.particles.length,
            this.isUsingSizeScale && !this.isScaleSizeRegular ? this.sizeScale : [],
            this.isUsingColorScale ? this.colorScale : []);
        if (!spriteParticles) return;

        this.particles.forEach((particle, index) => bindSpriteParticle(particle, spriteParticles, index));

        const geometry = this.instancedMesh.geometry;
        const dispose = () => {
            geometry.removeEventListener("dispose", dispose);
            spriteParticles.dispose();
            this.spriteParticles = null;
        };
        geometry.addEventListener("dispose", dispose);
    }

    protected respawnParticle(index: number) {
        const particle = this.particles[index];
        let time = particle.time - particle.maxLifetime + randRange(this.initialTimeRange.min, this.initialTimeRange.max);
        time = particle.maxLifetime > 0 ? time % particle.maxLifetime : 0;
        this.spawnParticle(index, time);
        // Engine.dll 0x8a03c5..0x8a03c8: respawn skips this frame's physics after advancing by NewTime.
        particle.flags |= EParticleFlags_T.PTF_InitialSpawn;
    }

    protected updateParticles(deltaTime: number) {
        if (this.spriteParticles === undefined && this.currentTime !== undefined) this.initSpriteParticles();
        const spriteParticles = this.spriteParticles;

        const owner = this.parent || this; // Fallback to self (identity) for warmup

        // debugger;

        this.boundingBox.makeEmpty();
        const boundsMin = this.boundingBox.min, boundsMax = this.boundingBox.max;
        let deadParticles = 0;
        let maxParticleExtent = 0;

        // Verify range of critical variables.
        if (owner) {
            if (this.addLocationFromOtherEmitter >= 0)
                this.addLocationFromOtherEmitter = Math.min(this.addLocationFromOtherEmitter, owner.children.length - 1);
            if (this.addVelocityFromOtherEmitter >= 0)
                this.addVelocityFromOtherEmitter = Math.min(this.addVelocityFromOtherEmitter, owner.children.length - 1);
            if (this.spawnFromOtherEmitter >= 0)
                this.spawnFromOtherEmitter = Math.min(this.spawnFromOtherEmitter, owner.children.length - 1);
        }
        else
            return 0;

        if (this.coordinateSystem === "spray") {
            this.updateWorldMatrix(true, false);

            if (this.hasOldSprayMatrix && !this.oldSprayMatrix.equals(this.matrixWorld)) {
                tmpSprayTransform.copy(this.matrixWorld).invert().multiply(this.oldSprayMatrix);
                if (spriteParticles) spriteParticles.rebase(this.activeParticles, tmpSprayTransform);
                else {
                    tmpSprayVelocityTransform.setFromMatrix4(tmpSprayTransform);

                    for (let i = 0; i < this.activeParticles; i++) {
                        const particle = this.particles[i];

                        if (!(particle.flags & EParticleFlags_T.PTF_Active)) continue;

                        particle.position.applyMatrix4(tmpSprayTransform);
                        particle.oldLocation.applyMatrix4(tmpSprayTransform);
                        particle.startLocation.applyMatrix4(tmpSprayTransform);
                        particle.revolutionCenter.applyMatrix4(tmpSprayTransform);
                        particle.velocity.applyMatrix3(tmpSprayVelocityTransform);
                        particle.acceleration.applyMatrix3(tmpSprayVelocityTransform);
                    }
                }
            }

            this.oldSprayMatrix.copy(this.matrixWorld);
            this.hasOldSprayMatrix = true;
        }

        if (!this.rotateVelocityLossRange) {
            this.realVelocityLossRange = this.velocityLossRange;
        } else {
            __break__();
            tmpVelocityLossRange.min.copy(this.velocityLossRange.min);
            tmpVelocityLossRange.max.copy(this.velocityLossRange.max);

            // switch (this.rotationSource) {
            //     case "actor":
            //         tmpVelocityLossRange.min.copy(tmpVelocityLossRange.min.TransformVectorBy(GMath.UnitCoords * owner.Rotation * this.rotationOffset));
            //         tmpVelocityLossRange.max.copy(tmpVelocityLossRange.max.TransformVectorBy(GMath.UnitCoords * owner.Rotation * this.rotationOffset));
            //         break;
            //     case "offset":
            //         tmpVelocityLossRange.min.copy(tmpVelocityLossRange.min.TransformVectorBy(GMath.UnitCoords * this.rotationOffset));
            //         tmpVelocityLossRange.max.copy(tmpVelocityLossRange.max.TransformVectorBy(GMath.UnitCoords * this.rotationOffset));
            //         break;
            //     case "normal":
            //         tmpVelocityLossRange.min.copy(tmpVelocityLossRange.min.TransformVectorBy(GMath.UnitCoords * this.rotationNormal.Rotation()));
            //         tmpVelocityLossRange.max.copy(tmpVelocityLossRange.max.TransformVectorBy(GMath.UnitCoords * this.rotationNormal.Rotation()));
            //         break;
            // }

            this.realVelocityLossRange.min.copy(tmpVelocityLossRange.min);
            this.realVelocityLossRange.max.copy(tmpVelocityLossRange.max);
        }

        const numBones = this.updateMeshJointsAndNormals();

        let rate;
        // UE2 logic: Use initial/automatic rate while filling up to the TARGET count, then switch to PPS.
        // maxParticles is the target count, maxActiveParticles may be larger (soft limit buffer)
        if (this.activeParticles < this.maxParticles) {
            if (this.isAutomaticInitialSpawning) {
                rate = this.maxParticles / ((this.lifetimeRange.min + this.lifetimeRange.max) / 2);
            } else {
                rate = this.initialParticlesPerSecond;
            }
        } else {
            rate = this.generalSettings.particlesPerSecond;
        }

        if (this.currentSpawnOnTrigger)
            rate += this.spawnOnTriggerPPS;

        if (rate > 0 && !this.killPending)
            this.ppsFraction = this.spawnParticles(this.ppsFraction, rate, deltaTime);

        if (!this.killPending) {

            let Amount = clamp(this.deferredParticles, 0, this.maxActiveParticles);

            for (let i = 0; i < Amount; i++) {
                debugger;
                if (this.particleIndex !== -1) {
                    this.spawnParticle(this.particleIndex, 0);
                    this.activeParticles = Math.max(this.activeParticles, this.particleIndex + 1);
                    this.particleIndex = (this.particleIndex + 1) % this.maxActiveParticles;
                }
            }
            this.deferredParticles = 0;
        }


        if (spriteParticles) {
            deadParticles = spriteParticles.age(Math.min(this.maxActiveParticles, this.activeParticles), deltaTime, this.isRespawningDeadParticles);
            const expired = spriteParticles.expired;
            for (let i = 0, count = spriteParticles.expiredCount; i < count; i++) this.respawnParticle(expired[i]);
        } else for (let index = 0; index < Math.min(this.maxActiveParticles, this.activeParticles); index++) {
            let particle = this.particles[index];

            if (!(particle.flags & EParticleFlags_T.PTF_Active)) {
                deadParticles++;
                continue;
            }

            // Don't tick particle if it just got spawned via initial spawning.
            if (!(particle.flags & EParticleFlags_T.PTF_InitialSpawn))
                particle.time += deltaTime;

            if (particle.time > particle.maxLifetime) {
                if (!this.isRespawningDeadParticles) {
                    particle.flags &= ~EParticleFlags_T.PTF_Active;
                    deadParticles++;
                    this.activeCount--;
                    continue;
                }

                this.respawnParticle(index);
            }
        }

        let maxVelocityScale = 1;
        let oneOverDeltaTime = 1 / clamp(deltaTime, 0.001, 0.15);
        const coordinateSystem = this.coordinateSystem;
        const currentAcceleration = this.updateAcceleration.copy(this.acceleration);
        const ownerOffset = tmpOwnerOffset.copy(owner.position).sub(this.oldOwnerLocation);

        if (coordinateSystem === "independent") {
            // Independent acceleration is emitter-wide, not per-particle.
            this.updateWorldMatrix(true, false);
            tmpWorldToLocal.copy(this.matrixWorld).invert();
            tmpWorldRotation.extractRotation(tmpWorldToLocal);
            currentAcceleration.applyMatrix4(tmpWorldRotation);
        }
        // Engine.dll SpawnParticle 0x89ee60 / UpdateParticles 0x8a03d5: acceleration is not divided by DrawScale.
        currentAcceleration.multiplyScalar(deltaTime);

        const drawStyle = this.drawStyle, maxAbsVelocity = this.maxAbsVelocity, sizeScale = this.sizeScale, opacity = this.opacity;
        const velocityScale = this.velocityScale;
        const scaleSizeByVelocityMultiplier = this.scaleSizeByVelocityMultiplier;
        const revolutionScale = this.revolutionScale;
        const colorScale = this.colorScale;
        const fadeOutStartTime = this.fadeOutStartTime;
        const scaleSizeXByVelocity = this.scaleSizeXByVelocity;
        const scaleSizeYByVelocity = this.scaleSizeYByVelocity;
        const scaleSizeZByVelocity = this.scaleSizeZByVelocity;
        const fadeInEndTime = this.fadeInEndTime;
        const fadeFactor = this.fadeFactor;
        const isUsingSizeScale = this.isUsingSizeScale;
        const isScaleSizeRegular = this.isScaleSizeRegular;
        const useAbsoluteTimeForSizeScale = this.useAbsoluteTimeForSizeScale;
        const sizeScaleRepeats = this.sizeScaleRepeats;
        const isUsingVelocityScale = this.isUsingVelocityScale;
        const velocityScaleRepeats = this.velocityScaleRepeats;
        const isUsingRevolution = this.isUsingRevolution;
        const isFadingOut = this.isFadingOut;
        const isFadingIn = this.isFadingIn;
        const fadeOutFactor = this.fadeOutFactor;
        const fadeInFactor = this.fadeInFactor;
        const isUsingRevolutionScale = this.isUsingRevolutionScale;
        const revolutionScaleRepeats = this.revolutionScaleRepeats;
        const isUsingColorScale = this.isUsingColorScale;
        const colorScaleRepeats = this.colorScaleRepeats;
        const determineVelocityByLocationDifference = this.determineVelocityByLocationDifference;
        const isUsingCollision = this.isUsingCollision;
        const particleGeometryRadius = this.particleGeometryRadius;
        const realVelocityLossRange = this.realVelocityLossRange, minSquaredVelocity = this.minSquaredVelocity;

        if (spriteParticles) {
            const config = spriteParticles.config;
            maxAbsVelocity.toArray(config, 0);
            realVelocityLossRange.min.toArray(config, 3);
            realVelocityLossRange.max.toArray(config, 6);
            if (isFadingIn) fadeInFactor.toArray(config, 9);
            if (isFadingOut) fadeOutFactor.toArray(config, 13);
            const style = drawStyle === "normal" ? 0 : drawStyle === "alpha" ? 1 : drawStyle === "modulate" ? 2 : drawStyle === "alphaModulate" ? 3 : -1;
            const sizeMode = isUsingSizeScale ? isScaleSizeRegular ? 1 : useAbsoluteTimeForSizeScale ? 3 : 2 : 0;
            maxParticleExtent = spriteParticles.tick(Math.min(this.maxActiveParticles, this.activeParticles), deltaTime, currentAcceleration,
                coordinateSystem === "independent" ? ownerOffset : ZERO_VECTOR3, coordinateSystem === "relative", coordinateSystem === "spray",
                particleGeometryRadius, opacity, fadeFactor, style, !this.isRespawningDeadParticles && this.generalSettings.particlesPerSecond === 0 && this.initialParticlesPerSecond === 0,
                isFadingIn, isFadingOut, fadeOutStartTime, fadeInEndTime, sizeMode, sizeScaleRepeats + 1, colorScaleRepeats + 1);
            boundsMin.fromArray(config, 17);
            boundsMax.fromArray(config, 20);
        } else for (let index = 0; index < Math.min(this.maxActiveParticles, this.activeParticles); index++) {
            let particle = this.particles[index];

            if (!(particle.flags & EParticleFlags_T.PTF_Active))
                continue;

            // UE2: UBOOL tickParticle = !(particle.flags & PTF_NoTick) || (coordinateSystem == PTCS_Relative);
            let tickParticle = !(particle.flags & EParticleFlags_T.PTF_NoTick) || (coordinateSystem === "relative");

            // Don't tick particle if it just got spawned via initial spawning or respawn.
            if (particle.flags & EParticleFlags_T.PTF_InitialSpawn) {
                tickParticle = false;
                particle.flags &= ~EParticleFlags_T.PTF_InitialSpawn;
            }

            if (tickParticle) {
                particle.velocity.add(coordinateSystem === "spray" ? tmpPhysicsVector.copy(particle.acceleration).multiplyScalar(deltaTime) : currentAcceleration);

                // Support Independent Coordinate System:
                if (coordinateSystem === "independent") {
                    particle.position.sub(ownerOffset);
                }

                particle.oldLocation.copy(particle.position);
                particle.position.add(tmpPhysicsVector.copy(particle.velocity).multiply(particle.velocityMultiplier).multiplyScalar(deltaTime));

                if (particle.boneIndex >= 0 && particle.boneIndex < numBones && this.useSkeletalLocationAs === "location") {
                    const newMeshLocation = tmpPhysicsVector.copy(this.meshVertsAndNormals[particle.boneIndex]).multiply(this.skeletalScale);
                    particle.position.add(tmpPhysicsVector2.copy(newMeshLocation).sub(particle.oldMeshLocation));
                    particle.oldMeshLocation.copy(newMeshLocation);
                }

                if (isUsingRevolution) {
                    // Engine.dll 0x8a05cd..0x8a0693; Core RotateAngleAxis 0x10110e3e quantizes the angle table index.
                    const revCenter = particle.revolutionCenter;
                    const loc = this.tmpVec.copy(particle.position).sub(revCenter);
                    const angleScale = deltaTime * 0xFFFF;

                    loc.applyAxisAngle(AXIS_X, ((particle.revolutionsPerSecond.x * particle.revolutionsMultiplier.x * angleScale >> 2) & 0x3FFF) * Math.PI / 8192);
                    loc.applyAxisAngle(AXIS_Y, ((particle.revolutionsPerSecond.y * particle.revolutionsMultiplier.y * angleScale >> 2) & 0x3FFF) * Math.PI / 8192);
                    loc.applyAxisAngle(AXIS_Z, ((particle.revolutionsPerSecond.z * particle.revolutionsMultiplier.z * angleScale >> 2) & 0x3FFF) * Math.PI / 8192);

                    particle.position.copy(loc.add(revCenter));
                }
            }

            let collided = false;
            if (tickParticle && coordinateSystem !== "relative" && (isUsingCollision || this.isUsingCollisionPlanes)) {
                collided = this.collideParticle(particle, index, deltaTime);
                if (!(particle.flags & EParticleFlags_T.PTF_Active)) {
                    deadParticles++;
                    this.activeCount--;
                    continue;
                }
            }

            let relativeTime;
            let timeFactor = 1.0;
            let time = particle.time;
            const color = particle.color.set(1, 1, 1, 1);

            if (particle.maxLifetime)
                relativeTime = clamp(time / particle.maxLifetime, 0, 1);
            else
                relativeTime = 0;

            if (isUsingSizeScale) {
                if (isScaleSizeRegular)
                    timeFactor = timeFactor / (1 + particle.time);
                else {
                    let sizeRelativeTime = ((useAbsoluteTimeForSizeScale ? time : relativeTime) * (sizeScaleRepeats + 1)) % 1;
                    for (let n = 0; n < sizeScale.length; n++) {
                        if (sizeScale[n].relTime >= sizeRelativeTime) {
                            let s1, r1;
                            let s2 = sizeScale[n].relSize;
                            let r2 = sizeScale[n].relTime;
                            if (n) {
                                s1 = sizeScale[n - 1].relSize;
                                r1 = sizeScale[n - 1].relTime;
                            }
                            else {
                                s1 = 1;
                                r1 = 0;
                            }
                            let a;
                            if (r2)
                                a = (sizeRelativeTime - r1) / (r2 - r1);
                            else
                                a = 1;

                            // Interpolate between two scales.
                            timeFactor = lerp(s1, s2, a);
                            break;
                        }
                    }
                }
            }
            particle.scale.copy(particle.startSize).multiplyScalar(timeFactor);

            if (isUsingVelocityScale) {
                if (particle.maxLifetime) {
                    let velocityRelativeTime = (relativeTime * (velocityScaleRepeats + 1)) % 1;
                    for (let n = 0; n < velocityScale.length; n++) {
                        if (velocityScale[n].relativeTime >= velocityRelativeTime) {
                            let v1,
                                v2 = velocityScale[n].relativeVelocity;
                            let r1,
                                r2 = velocityScale[n].relativeTime;
                            if (n) {
                                v1 = velocityScale[n - 1].relativeVelocity;
                                r1 = velocityScale[n - 1].relativeTime;
                            }
                            else {
                                v1 = ONE_VECTOR3;
                                r1 = 0;
                            }
                            let a;
                            if (r2)
                                a = (velocityRelativeTime - r1) / (r2 - r1);
                            else
                                a = 1;

                            // Interpolate between two scales.
                            particle.velocityMultiplier.lerpVectors(v1, v2, a);
                            break;
                        }
                    }
                }
            }

            if (scaleSizeXByVelocity || scaleSizeYByVelocity || scaleSizeZByVelocity) {
                let velocitySize = determineVelocityByLocationDifference
                    ? tmpPhysicsVector.copy(particle.position).sub(particle.oldLocation).length() * oneOverDeltaTime
                    : tmpPhysicsVector.copy(particle.velocity).multiply(particle.velocityMultiplier).length();
                maxVelocityScale = Math.max(maxVelocityScale, velocitySize);
                if (scaleSizeXByVelocity)
                    particle.scale.x *= velocitySize * scaleSizeByVelocityMultiplier.x;
                if (scaleSizeYByVelocity)
                    particle.scale.y *= velocitySize * scaleSizeByVelocityMultiplier.y;
                if (scaleSizeZByVelocity)
                    particle.scale.z *= velocitySize * scaleSizeByVelocityMultiplier.z;
            }

            if (isUsingRevolutionScale) {
                // Engine.dll UParticleEmitter::UpdateParticles 0x8a1058..0x8a1200.
                if (particle.maxLifetime > 0) {
                    let revolutionRelativeTime = (relativeTime * (revolutionScaleRepeats + 1)) % 1;
                    for (let n = 0; n < revolutionScale.length; n++) {
                        if (revolutionScale[n].relativeTime >= revolutionRelativeTime) {
                            let v1,
                                v2 = revolutionScale[n].relativeRevolution;
                            let r1,
                                r2 = revolutionScale[n].relativeTime;
                            if (n) {
                                v1 = revolutionScale[n - 1].relativeRevolution;
                                r1 = revolutionScale[n - 1].relativeTime;
                            }
                            else {
                                v1 = ONE_VECTOR3;
                                r1 = 0;
                            }
                            let a;
                            if (r2)
                                a = (revolutionRelativeTime - r1) / (r2 - r1);
                            else
                                a = 1;

                            // Interpolate between two scales.
                            particle.revolutionsMultiplier.lerpVectors(v1, v2, a);
                            break;
                        }
                    }
                }
            }

            if (isUsingColorScale && particle.maxLifetime) {
                let colorRelativeTime = (relativeTime * (colorScaleRepeats + 1)) % 1;
                for (let n = 0; n < colorScale.length; n++) {
                    if (colorScale[n].relativeTime >= colorRelativeTime) {
                        let r1;
                        let r2 = colorScale[n].relativeTime;
                        let c1;
                        let c2 = colorScale[n].color;
                        if (n) {
                            c1 = colorScale[n - 1].color;
                            r1 = colorScale[n - 1].relativeTime;
                        }
                        else {
                            c1 = WHITE_COLOR;
                            r1 = 0;
                        }
                        let a;
                        if (r2)
                            a = (colorRelativeTime - r1) / (r2 - r1);
                        else
                            a = 1;

                        // Engine.dll UpdateParticles 0x8a14ab..0x8a153d truncates byte channels; only PTDS_AlphaBlend interpolates alpha.
                        color.lerpVectors(c1, c2, a);
                        color.set(
                            Math.trunc(color.x) / 255,
                            Math.trunc(color.y) / 255,
                            Math.trunc(color.z) / 255,
                            drawStyle === "alpha" ? Math.trunc(color.w) / 255 : 1
                        );
                        break;
                    }
                }
            }


            if (!this.isRespawningDeadParticles) {
                if (this.generalSettings.particlesPerSecond === 0 && this.initialParticlesPerSecond === 0) {
                    color.x *= opacity;
                    color.y *= opacity;
                    color.z *= opacity;
                }
            }

            color.x *= particle.colorMultiplier.x;
            color.y *= particle.colorMultiplier.y;
            color.z *= particle.colorMultiplier.z;

            if ((isFadingOut && (time > fadeOutStartTime) && (particle.maxLifetime != fadeOutStartTime))
                || (isFadingIn && (time < fadeInEndTime) && fadeInEndTime)
            ) {
                let fadeFactor;
                let maxFade: THREE.Vector4;

                if (isFadingOut && (time > fadeOutStartTime)) {
                    fadeFactor = time - fadeOutStartTime;
                    fadeFactor /= (particle.maxLifetime - fadeOutStartTime);
                    maxFade = fadeOutFactor;
                } else {
                    fadeFactor = fadeInEndTime - time;
                    fadeFactor /= fadeInEndTime;
                    maxFade = fadeInFactor;
                }

                if (drawStyle === "modulate") {
                    color.set(
                        0.5,
                        0.5,
                        0.5,
                        1 - fadeFactor * maxFade.w
                    );
                }
                else if (drawStyle === "alpha") {
                    color.w -= fadeFactor * maxFade.w;
                } else {
                    color.sub(tmpFadeColor.copy(maxFade).multiplyScalar(fadeFactor));
                }

                color.clampScalar(0, 1); // UnParticleEmitter.cpp clamps post-fade too, else color can go negative
            }

            // Laurent -- Global Opacity
            if (opacity < 1 && drawStyle !== "normal") //don't do Opacity for Regular blend mode
            {
                if (drawStyle === "alpha" ||
                    drawStyle === "modulate" ||
                    drawStyle === "alphaModulate") {
                    color.w *= opacity;
                }
                else {
                    color.x *= opacity;
                    color.y *= opacity;
                    color.z *= opacity;
                }
            }

            if (fadeFactor < 1) {
                if (drawStyle === "alpha" || drawStyle === "modulate" || drawStyle === "alphaModulate") color.w *= fadeFactor;
                else color.multiplyScalar(fadeFactor);
            }

            const particleExtent = Math.max(particle.scale.x, particle.scale.y, particle.scale.z) * particleGeometryRadius;
            const position = particle.position;
            boundsMin.x = Math.min(boundsMin.x, position.x + particleExtent, position.x - particleExtent);
            boundsMin.y = Math.min(boundsMin.y, position.y + particleExtent, position.y - particleExtent);
            boundsMin.z = Math.min(boundsMin.z, position.z + particleExtent, position.z - particleExtent);
            boundsMax.x = Math.max(boundsMax.x, position.x + particleExtent, position.x - particleExtent);
            boundsMax.y = Math.max(boundsMax.y, position.y + particleExtent, position.y - particleExtent);
            boundsMax.z = Math.max(boundsMax.z, position.z + particleExtent, position.z - particleExtent);
            if (particleExtent > maxParticleExtent) maxParticleExtent = particleExtent;

            if (maxAbsVelocity.x)
                particle.velocity.x = clamp(particle.velocity.x, -maxAbsVelocity.x, maxAbsVelocity.x);
            if (maxAbsVelocity.y)
                particle.velocity.y = clamp(particle.velocity.y, -maxAbsVelocity.y, maxAbsVelocity.y);
            if (maxAbsVelocity.z)
                particle.velocity.z = clamp(particle.velocity.z, -maxAbsVelocity.z, maxAbsVelocity.z);

            const loss = randVector(this.tmpVec, realVelocityLossRange.min, realVelocityLossRange.max), velocity = particle.velocity;
            velocity.x -= velocity.x * loss.x * deltaTime;
            velocity.y -= velocity.y * loss.y * deltaTime;
            velocity.z -= velocity.z * loss.z * deltaTime;

            if (collided && particle.velocity.lengthSq() < minSquaredVelocity)
                particle.flags |= EParticleFlags_T.PTF_NoTick;

            this.updateParticle(deltaTime, index);
        }

        let maxScale = 1;
        if (isUsingSizeScale && !isScaleSizeRegular) {
            for (let i = 0; i < sizeScale.length; i++)
                maxScale = Math.max(sizeScale[i].relSize, maxScale);
        }

        let maxScaleSizeByVelocityMultiplier = 1;
        if (scaleSizeXByVelocity || scaleSizeYByVelocity || scaleSizeZByVelocity) {
            maxScaleSizeByVelocityMultiplier = 0;
            if (scaleSizeXByVelocity)
                maxScaleSizeByVelocityMultiplier = Math.max(maxScaleSizeByVelocityMultiplier, scaleSizeByVelocityMultiplier.x);
            if (scaleSizeYByVelocity)
                maxScaleSizeByVelocityMultiplier = Math.max(maxScaleSizeByVelocityMultiplier, scaleSizeByVelocityMultiplier.y);
            if (scaleSizeZByVelocity)
                maxScaleSizeByVelocityMultiplier = Math.max(maxScaleSizeByVelocityMultiplier, scaleSizeByVelocityMultiplier.z);
        }

        this.maxSizeScale = maxScale * maxVelocityScale * maxScaleSizeByVelocityMultiplier;

        if (this.instancedMesh) this.worldParticleExtent = maxParticleExtent * this.maxSizeScale;

        if ((deadParticles >= this.maxActiveParticles || (this.activeParticles - deadParticles) <= 0) && (this.killPending || rate === 0 && !this.isRespawningDeadParticles))
            this.allParticlesDead = true;
        else
            this.allParticlesDead = false;

        this.activeCount = this.activeParticles - deadParticles;
        if (this.parent)
            this.oldOwnerLocation.copy(owner.position);
        return this.activeCount;
    }

    public updateMatrixWorld(force?: boolean): void {
        if (!this.visible && (this as any).emitterActorUuid && !(this as any).isActorAttachedEmitter) {
            this.updateWorldMatrix(false, false, force);
            this.childrenNeedMatrixUpdate = true;
            return;
        }
        super.updateMatrixWorld(force || this.childrenNeedMatrixUpdate);
        this.childrenNeedMatrixUpdate = false;
    }

    public onRender(): void { if (!this.isDisabled) this.inactive = false; }
    public isInactive(): boolean { return this.isDisabled || this.inactive && this.inactiveTime > 1; }

    public getRenderBounds(target: Box3): Box3 {
        const bounds = this.boundingBox, matrix = this.matrixWorld, m = matrix.elements;
        if (bounds.isEmpty()) return target.copy(bounds);
        if (m[3] !== 0 || m[7] !== 0 || m[11] !== 0 || m[15] !== 1) return target.copy(bounds).applyMatrix4(matrix);

        const min = bounds.min, max = bounds.max;
        const xx = m[0], xy = m[4], xz = m[8], yx = m[1], yy = m[5], yz = m[9], zx = m[2], zy = m[6], zz = m[10];
        target.min.set(
            xx * (xx >= 0 ? min.x : max.x) + xy * (xy >= 0 ? min.y : max.y) + xz * (xz >= 0 ? min.z : max.z) + m[12],
            yx * (yx >= 0 ? min.x : max.x) + yy * (yy >= 0 ? min.y : max.y) + yz * (yz >= 0 ? min.z : max.z) + m[13],
            zx * (zx >= 0 ? min.x : max.x) + zy * (zy >= 0 ? min.y : max.y) + zz * (zz >= 0 ? min.z : max.z) + m[14]
        );
        target.max.set(
            xx * (xx < 0 ? min.x : max.x) + xy * (xy < 0 ? min.y : max.y) + xz * (xz < 0 ? min.z : max.z) + m[12],
            yx * (yx < 0 ? min.x : max.x) + yy * (yy < 0 ? min.y : max.y) + yz * (yz < 0 ? min.z : max.z) + m[13],
            zx * (zx < 0 ? min.x : max.x) + zy * (zy < 0 ? min.y : max.y) + zz * (zz < 0 ? min.z : max.z) + m[14]
        );
        if (!Number.isFinite(target.min.x + target.min.y + target.min.z + target.max.x + target.max.y + target.max.z)) return target.copy(bounds).applyMatrix4(matrix);

        return target;
    }

    public setRenderVisible(visible: boolean): void { this.visible = visible && !this.isDisabled; }
    public getRangeFade(): number { return this.rangeFade.value; }
    public setRangeFade(fade: number): void { this.rangeFade.value = fade; }

    protected updateReset(deltaTime: number): void {
        const properties = (this.parent as any).scriptProperties as Map<string, boolean>;
        if (this.isAutoReset && properties?.get("AutoReset") !== true) {
            const timeTillReset = Math.fround(this.timeTillReset - deltaTime);
            if (timeTillReset > 0) { this.timeTillReset = timeTillReset; return; }

            if (!this.autoResetTimeRange || !Number.isFinite(this.autoResetTimeRange.min) || !Number.isFinite(this.autoResetTimeRange.max)) throw new Error(`Emitter '${this.name}' has invalid AutoResetTimeRange.`);
            // AEmitter::Tick 105D54C4 then UParticleEmitter::Reset 105CE03D sample the reset range twice.
            this.timeTillReset = Math.fround(randRange(this.autoResetTimeRange.min, this.autoResetTimeRange.max));
            this.reset();
        } else if (this.isAutoDestroyed && properties?.get("AutoDestroy") !== true) this.isDisabled = true;
    }

    public update(currentTime: number, deltaTime?: number): "disabled" | "delayed" | "dead" | "normal" {
        if (currentTime === 0) return "disabled";

        const owner = this.parent as any;
        if (owner && owner.updateEmitterRotation) owner.updateEmitterRotation(currentTime);

        // USpriteEmitter::RenderParticles 0x106ac0e8 uses the identity transform outside PTCS_Relative.
        if (this.coordinateSystem === "independent" && owner) owner.getWorldQuaternion(this.quaternion).invert();

        // Engine.dll 0x8a3630 / 0x97a438..0x97a491: Relative particles draw with the emitter's current rotation.
        if (this.coordinateSystem === "relative" && owner?.emitterRotation) this.quaternion.copy(owner.emitterRotation);

        // if (this.name !== "SpriteEmitter3" || this.parent.name !== "Emitter7") return;

        if (this.isDisabled)
            return "disabled";

        if (this.currentTime === undefined) {
            this.currentTime = currentTime;
            this.initialDelay = Math.fround(randRange(this.initialDelayRange.min, this.initialDelayRange.max));

            if (deltaTime === undefined) return "delayed";
        }

        // Engine.dll AEmitter::Tick 0x8a4f88 scales emitter delta after the ordinary actor tick.
        const delta = deltaTime === undefined ? clamp((currentTime - this.currentTime) / 1000, 0, 0.15) : deltaTime;
        const dt = Math.fround(delta * (owner && owner.getSpeedRate ? owner.getSpeedRate() : 1));

        if (this.fadeOutDuration > 0) this.fadeFactor = Math.max(0, this.fadeFactor - delta / this.fadeOutDuration);

        if (this.initialDelay > 0) {
            this.initialDelay = Math.fround(this.initialDelay - dt);
            this.currentTime = currentTime;

            if (this.initialDelay > 0) return "delayed";

            this.initialDelay = 0;
        }


        if (owner?.isEmitterActor) this.globalOffset.copy(owner.globalOffset);

        if (!this.warmedUp && this.parent && this.warmupGate && (this.warmupTime <= 0 || this.canWarmUp())) {
            this.oldOwnerLocation.copy(this.parent.position);
            
            // Engine.dll AEmitter::Tick 0x8a5297..0x8a5322: only explicit warmup precedes normal emission.
            if (this.warmupTime > 0) this.warmUp(this.warmupTime, this.warmupTicksPerSecond);
            this.warmedUp = true;
        }

        this.lastDeltaTime = dt;
        if (this.allParticlesDead) {
            this.updateReset(dt);
            this.currentTime = currentTime;
            return "dead";
        }

        this.inactiveTime = this.inactive ? Math.fround(this.inactiveTime + dt) : 0;
        this.inactive = true;
        if (this.secondsBeforeInactive > 0 && this.inactiveTime > this.secondsBeforeInactive) {
            this.currentTime = currentTime;
            return "normal";
        }

        this.updateParticles(dt);
        if (this.coordinateSystem === "independent") this.oldSprayMatrix.copy(this.matrixWorld);

        this.needsParticleSync = true; // several fixed ticks can run per frame, only the last state gets drawn
        this.syncTime = currentTime;
        this.currentTime = currentTime;
        return "normal";
    }

    public syncParticles(): void {
        if (!this.needsParticleSync) return;

        const currentTime = this.syncTime;

        this.needsParticleSync = false;
        if (!this.visible && (this as any).emitterActorUuid && !(this as any).isActorAttachedEmitter) return;

        if (this.instancedMesh) this.instancedMesh.visible = true;

        // mirrors instanced-sprite-batcher's grouping test - whatever it rejects still has to fill its own mesh below
        if (this.instancedMesh?.isWorldBatchCandidate && this.activeCount > 0 && isOrderIndependentAdditive(this.instancedMesh.material)) {
            // Batched emitters write directly from simulation state.
            this.instancedMesh.clearInstances();
            if (this.instancedMesh.material.isUpdatable) this.instancedMesh.material.update(currentTime);
            return;
        }

        if (this.instancedMesh) {
            this.syncInstances(currentTime);
            return;
        }

        this.particlePool.forEach((p, i) => {
            const settings = this.particles[i];

            p.visible = (settings.flags & EParticleFlags_T.PTF_Active) !== 0;
            p.matrixAutoUpdate = p.visible; // hidden pool entries skip matrix composition

            // Inactive particles must also skip three's child traversal.
            p.updateMatrixWorld = p.visible ? Object3D.prototype.updateMatrixWorld : frozenUpdateMatrixWorld;

            if (!p.visible) return;

            p.position.copy(settings.position);
            p.oldLocation.copy(settings.oldLocation);
            if (this.isSpriteEmitter) p.scale.set(1, 1, 1);
            else p.scale.copy(settings.scale);
            p.velocity.copy(settings.velocity);

            let spin = 0;

            if (this.isSpinning || this.spinParticles) {
                const yaw = settings.startSpin.x + settings.time * settings.spinsPerSecond.x;
                const pitch = settings.startSpin.y + settings.time * settings.spinsPerSecond.y;
                const roll = settings.startSpin.z + settings.time * settings.spinsPerSecond.z;

                if (this.isSpriteEmitter) {
                    spin = roll * (rotationUnit);
                    (p as any).spin = spin;
                } else if (this.isMeshEmitter) {
                    // Engine.dll 0x880c37 / 0x9da422: particle X/Y/Z -> FRotator Yaw/Pitch/Roll.
                    tmpParticleRotator.set(Math.trunc(pitch), Math.trunc(yaw), Math.trunc(roll)).toQuaternion(p.quaternion);
                } else {
                    p.rotation.set(roll * (rotationUnit), pitch * (rotationUnit), yaw * (rotationUnit), "XYZ");
                }
            }

            const subdivision = this.resolveSubdivision(settings);
            this.computeSubdivUV(subdivision, tmpSubdivUV);
            if (this.isSpriteEmitter && this.isBlendBetweenSubdivisions && !this.isUsingRandomSubdiv)
                this.computeSubdivBlend(settings, subdivision, tmpSubdivBlend);

            const visualizer = p.children[0] as THREE.Mesh;
            if (!visualizer) return;

            if (this.isSpriteEmitter) visualizer.scale.copy(settings.scale);
            const mats = visualizer.material instanceof Array ? visualizer.material : [visualizer.material];
            for (const mat of mats) {
                if ((mat as any).isMeshEmitterMaterial) {
                    const emat = mat as any;
                    if (emat.isUpdatable) emat.update(settings.time * 1000);
                    emat.uniforms.diffuse.value.setRGB(settings.color.x, settings.color.y, settings.color.z);
                    emat.uniforms.opacity.value = settings.color.w;
                } else if ((mat as any).isStaticMeshMaterial) {
                    const smat = mat as any;
                    if (smat.isUpdatable) smat.update(settings.time * 1000);

                    if (!this.ignoreParticleColor) {
                        smat.uniforms.diffuse.value.setRGB(settings.color.x, settings.color.y, settings.color.z);
                        smat.uniforms.opacity.value = settings.color.w;
                    }
                } else if ((mat as any).isParticleMaterial) {
                    const pmat = mat as any;
                    if (pmat.isUpdatable) pmat.update(settings.time * 1000);

                    pmat.uniforms.diffuse.value.setRGB(settings.color.x, settings.color.y, settings.color.z);
                    pmat.uniforms.opacity.value = settings.color.w;
                    if (pmat.uniforms.uvOffsetScale) pmat.uniforms.uvOffsetScale.value.set(tmpSubdivUV[0], tmpSubdivUV[1], tmpSubdivUV[2], tmpSubdivUV[3]);
                    if (pmat.uniforms.subdivisionBlend) pmat.uniforms.subdivisionBlend.value.copy(tmpSubdivBlend);
                } else {
                    (mat as any).color.setRGB(settings.color.x, settings.color.y, settings.color.z);
                    mat.opacity = settings.color.w;
                }
            }

            if (i > 0) return;

        })
    }

    protected syncInstances(currentTime: number): void {
        const isSpinning = this.isSpinning || this.spinParticles;

        const wroteInstances = this.spriteParticles && (this.instancedMesh as InstancedSpriteMesh).writeParticles(this.spriteParticles, isSpinning, this.texSubdivU, this.texSubdivV, this.subdivStart, this.subdivEnd);

        if (!wroteInstances) for (let i = 0; i < this.particles.length; i++) {
            const settings = this.particles[i];

            if ((settings.flags & EParticleFlags_T.PTF_Active) === 0) {
                this.instancedMesh.setInactive(i);
                continue;
            }

            if (this.isMeshEmitter) {
                tmpParticleQuaternion.identity();

                // Engine.dll 0x880c37 / 0x9da422: particle X/Y/Z -> FRotator Yaw/Pitch/Roll.
                if (isSpinning) tmpParticleRotator.set(
                    Math.trunc(settings.startSpin.y + settings.time * settings.spinsPerSecond.y),
                    Math.trunc(settings.startSpin.x + settings.time * settings.spinsPerSecond.x),
                    Math.trunc(settings.startSpin.z + settings.time * settings.spinsPerSecond.z)
                ).toQuaternion(tmpParticleQuaternion);

                (this.instancedMesh as InstancedMeshParticles).setInstance(i, settings.position, tmpParticleQuaternion, settings.scale, settings.color);
                continue;
            }

            const sprites = this.instancedMesh as InstancedSpriteMesh;
            const spin = isSpinning ? (settings.startSpin.z + settings.time * settings.spinsPerSecond.z) * (rotationUnit) : 0;
            const subdivision = this.resolveSubdivision(settings);

            this.computeSubdivUV(subdivision, tmpSubdivUV);
            if (this.isBlendBetweenSubdivisions && !this.isUsingRandomSubdiv)
                this.computeSubdivBlend(settings, subdivision, tmpSubdivBlend);

            sprites.setInstance(i, settings.position, settings.scale.x, settings.scale.y, spin, settings.color, tmpSubdivUV[0], tmpSubdivUV[1], tmpSubdivUV[2], tmpSubdivUV[3], tmpSubdivBlend);
            if (sprites.getUsesDirection()) sprites.setInstanceDirection(i, settings.position, settings.oldLocation);
        }

        // shared material for the whole pool - driven off the emitter's own clock, no per-particle Time
        if (this.instancedMesh.material.isUpdatable) this.instancedMesh.material.update(currentTime);
        this.instancedMesh.commit();
        this.instancedMesh.visible = this.instancedMesh.geometry.instanceCount > 0;
    }

    // public update(currentTime: number) {
    //     if (currentTime === 0) return;

    //     this.currentTime = currentTime;

    //     let deadParticlesCount = 0;
    //     const deadParticlePool = new Array<Particle>(this.particlePool.length);

    //     for (const particle of this.particlePool) {
    //         if (!particle.isAlive) {
    //             deadParticlePool[deadParticlesCount++] = particle;
    //             continue;
    //         }

    //         particle.update(currentTime);

    //         if (!particle.isAlive) // particle has died after update
    //             deadParticlePool[deadParticlesCount++] = particle;
    //     }

    //     const needsToSpawn = !isFinite(this.lastSpawned) || ((currentTime - this.lastSpawned) > this.initialSettings.particlesPerSecond * 1000);

    //     if (!needsToSpawn)
    //         return;

    //     const timePassed = isFinite(this.lastSpawned) ? currentTime - this.lastSpawned : 1000;
    //     const particlesToSpawn = Math.min((timePassed / 1000) * this.initialSettings.particlesPerSecond, deadParticlesCount);

    //     for (let i = 0; i < particlesToSpawn; i++)
    //         deadParticlePool[i].spawn({
    //             lifetime: this.generalSettings.lifetime,
    //             fading: this.fadingSettings,
    //             acceleration: this.generalSettings.acceleration,
    //             velocity: this.initialSettings.velocity,
    //             scale: this.initialSettings.scale,
    //             position: this.initialSettings.position,
    //             changesOverLifetime: this.changesOverLifetimeSettings,
    //             opacity: this.generalSettings.opacity,
    //             colorMultiplierRange: this.generalSettings.colorMultiplierRange
    //         });

    //     this.lastSpawned = currentTime;
    // }

    // Matches UnSpriteEmitter.cpp: V is the fast-varying index (cells stack downward within
    // a column before the next column), not U. Native assigns VMin to the quad's top vertices
    // and VMax to its bottom vertices; PlaneGeometry uses UV.y=1 at the top, so the atlas cell
    // needs a negative V scale. subdivision -1 = no cropping.
    protected computeSubdivUV(subdivision: number, out: [number, number, number, number]) {
        if (subdivision < 0 || !this.texSubdivU || !this.texSubdivV) {
            out[0] = 0; out[1] = 0; out[2] = 1; out[3] = 1;
            return out;
        }

        const vIndex = subdivision % this.texSubdivV;
        const uIndex = Math.floor(subdivision / this.texSubdivV);
        const scaleX = 1 / this.texSubdivU;
        const scaleY = 1 / this.texSubdivV;

        out[0] = uIndex * scaleX;
        out[1] = (vIndex + 1) * scaleY;
        out[2] = scaleX;
        out[3] = -scaleY;

        return out;
    }

    // Subdivision -1 (UseRandomSubdivision off) isn't a permanent "no cropping" signal -
    // UnSpriteEmitter.cpp derives the cell every frame from lifetime progress instead
    protected resolveSubdivision(settings: { subdivision: number, time: number, maxLifetime: number }): number {
        if (settings.subdivision !== -1) return settings.subdivision;
        if (!this.texSubdivU || !this.texSubdivV || !settings.maxLifetime) return -1;

        const relativeTime = clamp(settings.time / settings.maxLifetime, 0, 1);
        let subDivs = this.texSubdivU * this.texSubdivV;
        let section: number;

        if (this.subdivEnd) {
            subDivs = Math.max(1, this.subdivEnd - this.subdivStart);
            section = Math.floor(relativeTime * subDivs) + this.subdivStart;
        } else {
            section = Math.floor(relativeTime * subDivs);
        }

        return clamp(section, 0, this.texSubdivU * this.texSubdivV - 1);
    }

    protected computeSubdivBlend(settings: Particle_T, section: number, out: Vector3): Vector3 {
        if (section < 0) return out.set(0, 0, settings.color.w);

        // Engine.dll FillVertexBuffer 0x97b0d6..0x97b1e0: final cell holds, blend alpha truncates to a byte.
        const subDivs = this.subdivEnd ? Math.max(1, this.subdivEnd - this.subdivStart) : this.texSubdivU * this.texSubdivV;
        const next = section + 1 === subDivs ? section : section + 1;
        const time = clamp(settings.time / settings.maxLifetime, 0, 1) * subDivs;

        return out.set(Math.floor(next / this.texSubdivV) / this.texSubdivU, (next % this.texSubdivV + 1) / this.texSubdivV, Math.trunc(255 * (time - Math.floor(time))) / 255);
    }

    protected abstract initSettings(info: EmitterConfig_T): void;
    protected abstract initParticleMesh(): THREE.Mesh<THREE.BufferGeometry, ParticleMaterial> | null;

    protected createInstancedMesh(_capacity: number): InstancedSpriteMesh | InstancedMeshParticles | null { return null; }
}

export default BaseEmitter;

class ParticleSpace extends Object3D {
    public constructor(matrixWorld: Matrix4) {
        super();

        this.matrixWorld = matrixWorld;
        this.matrixAutoUpdate = false;
        this.matrixWorldAutoUpdate = false;
    }

    public updateMatrixWorld(force?: boolean): void {
        for (const child of this.children)
            if (child.matrixWorldAutoUpdate || force) child.updateMatrixWorld(force);
    }

    public updateWorldMatrix(_updateParents: boolean, updateChildren: boolean): void {
        if (updateChildren)
            for (const child of this.children)
                if (child.matrixWorldAutoUpdate) child.updateWorldMatrix(false, true);
    }
}

class Particle extends Object3D {
    protected readonly particleSystem: BaseEmitter;
    protected readonly visualizer: THREE.Mesh<THREE.BufferGeometry, ParticleMaterial> | null;

    public isAlive: boolean = false;
    public visible: boolean = false;
    public spin: number = 0;

    public bornTime: number;
    public deathTime: number;

    protected fadeIn: Fade_T;
    protected fadeOut: Fade_T;

    protected lastUpdate: number;

    public velocity = new Vector3();
    public oldLocation = new Vector3();

    protected acceleration = new Vector3();
    protected changesOverLifetime: ChangesOverTime_T;



    protected initial = {
        scale: new Vector3(),
        color: new Vector4(),
    };


    private constructor(particleSystem: BaseEmitter, visualizer: THREE.Mesh<THREE.BufferGeometry, ParticleMaterial> | null) {
        super();

        this.particleSystem = particleSystem;
        this.visualizer = visualizer;

        if (visualizer) {
            if ("particleRef" in visualizer) {
                (visualizer as any).particleRef = this;
            }

            this.add(visualizer);
        }
    }

    public static init(particleSystem: BaseEmitter, visualizer: THREE.Mesh<THREE.BufferGeometry, ParticleMaterial> | null): Particle {
        return new Particle(particleSystem, visualizer);
    }

    public update(currentTime: number) {
        if (!this.isAlive) return;

        if (currentTime >= this.deathTime) {
            this.kill();
            return;
        }

        const dtSeconds = (currentTime - this.lastUpdate) / 1000;
        const tmp = new Vector3();

        this.oldLocation.copy(this.position);

        tmp.copy(this.acceleration).multiplyScalar(0.5).multiplyScalar(dtSeconds ** 2);
        this.position.add(tmp);

        tmp.copy(this.velocity).multiplyScalar(dtSeconds);
        this.position.add(tmp);

        const timeAlive = currentTime - this.bornTime;
        const lifespan = this.deathTime - this.bornTime;


        const mats = this.visualizer.material instanceof Array ? this.visualizer.material : [this.visualizer.material];

        for (const mat of mats) {
            if (this.fadeIn && this.fadeIn.time > timeAlive) {
                const fade = mapLinear(timeAlive, 0, this.fadeIn.time, 0, 1);
                const [r, g, b, a] = this.fadeIn.color.toArray().map(v => v * fade);

                mat.color.setRGB(this.initial.color.x * r, this.initial.color.y * g, this.initial.color.z * b);
                mat.opacity = this.initial.color.w * a;
            } else if (this.fadeOut && this.fadeOut.time < timeAlive) {
                const fade = mapLinear(timeAlive, this.fadeOut.time, lifespan, 0, 1);
                const [r, g, b, a] = this.fadeOut.color.toArray().map(v => 1 - v * fade);

                mat.color.setRGB(this.initial.color.x * r, this.initial.color.y * g, this.initial.color.z * b);
                mat.opacity = this.initial.color.w * a;
            } else if (this.fadeIn || this.fadeOut) {
                mat.color.setRGB(this.initial.color.x, this.initial.color.y, this.initial.color.z);
                mat.opacity = this.initial.color.w;
            }
        }

        if (this.changesOverLifetime.scale) {
            const { times, values } = this.changesOverLifetime.scale;
            const timePassed = timeAlive / lifespan;

            let idxStart: number = -1;

            for (let i = 0; i < times.length - 1; i++) {
                if (times[i] > timePassed) break;

                idxStart = i;
            }

            const idxFinish = idxStart + 1;

            if (idxStart < 0)
                debugger;

            const startValue = values[idxStart];
            const finishValue = values[idxFinish];

            const size = mapLinear(timePassed, 0, 1, startValue, finishValue);

            this.scale.copy(this.initial.scale).multiplyScalar(size);

            // debugger;
        }

        this.lastUpdate = currentTime;
    }

    public kill() {
        this.isAlive = false;
        this.visible = false;
    }

    public spawn({ lifetime, fading: { fadeIn, fadeOut }, acceleration, changesOverLifetime, opacity }: {
        lifetime: Range_T, fading: FadeSettings_T,
        acceleration: THREE.Vector3,
        velocity: Range3_T,
        position: Range3_T,
        scale: Range3_T,
        changesOverLifetime: ChangesOverTime_T,
        opacity: number,
        colorMultiplierRange: Range3_T
    }) {

        const now = this.bornTime = this.particleSystem.getCurrentTime();
        const lifespan = randRange(lifetime.min, lifetime.max);

        this.fadeIn = fadeIn;
        this.fadeOut = fadeOut;

        this.deathTime = now + lifespan;
        this.changesOverLifetime = changesOverLifetime;

        // randVector(this.scale, scale.min, scale.max);
        // randVector(this.velocity, velocity.min, velocity.max);
        // randVector(this.position, position.min, position.max);
        // randVector(this.initial.color as any as Vector3, colorMultiplierRange.min, colorMultiplierRange.max);

        const mats = this.visualizer.material instanceof Array ? this.visualizer.material : [this.visualizer.material];

        for (const mat of mats)
            mat.color.setRGB(this.initial.color.x, this.initial.color.y, this.initial.color.z);

        this.acceleration.copy(acceleration);
        this.initial.scale.copy(this.scale);
        this.initial.color.w = opacity;

        this.oldLocation.copy(this.position);

        this.lastUpdate = now;
        this.isAlive = true;

        this.update(now);

        this.visible = true;
    }
}

function randRange(min: number, max: number) { return max + Math.random() * (min - max); }

function randVector(dst: THREE.Vector3, min: THREE.Vector3, max: THREE.Vector3) {
    dst.x = randRange(min.x, max.x);
    dst.y = randRange(min.y, max.y);
    dst.z = randRange(min.z, max.z);

    return dst;
}

function buildChangeRanges(ranges: { values: [number, number][], repeats: number }): { times: number[], values: number[] } {
    if (!ranges) return null;

    // Invalid level repeats can exhaust the particle range arrays.
    const repeats = Math.min(Math.max(Math.floor(ranges.repeats) || 1, 1), 1000);
    const totalSegments = ranges.values.length * repeats;

    const times = new Array<number>(totalSegments);
    const values = new Array<number>(totalSegments);

    let i = 0;
    for (let mul = 1; mul <= repeats; mul++) {
        for (const [it, v] of ranges.values) {
            const t = it / repeats * mul;

            times[i] = t;
            values[i] = v;

            i++;
        }
    }

    return { values, times };
}

type Range_T = { min: number; max: number; };
type Fade_T = { time: number; color: THREE.Vector4; };
type FadeSettings_T = { fadeIn: Fade_T; fadeOut: Fade_T; };
type Range3_T = { min: THREE.Vector3, max: THREE.Vector3 };
type ChangesOverTime_T = { scale?: { times: number[], values: number[] }; };
type PendingEmitterSound_T = { soundName: string, dataUri?: string, position: [number, number, number], volume: number, pitch: number, refDistance: number, maxDistance: number };

function __break__(): boolean {
    debugger;
    throw new Error(`Unimplemented particle feature.`);
}
