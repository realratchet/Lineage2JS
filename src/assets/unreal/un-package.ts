import "./un-object-mixin";
import createPrebuiltClasses from "@generated/classes";
import { makePrebuiltLayout } from "@l2js/core/unreal/un-struct";
import { ANativePackage, APackage, type CorePackage_T, type EnginePackage_T, type NativeTypes_T, type UExport, type UImport, type UName, type UObject as CoreUObject, type UStruct, addClassDependency, addPackageDependendency } from "@l2js/core";
import UObject from "./un-object";
import UAActor from "./un-aactor";
import AInfo from "./un-info";
import UPrimitive from "./un-primitive";
import UMesh from "./un-mesh";
import ULodMesh from "./un-lod-mesh";
import UMeshInstance from "./un-mesh-instance";
import UClient from "./un-client";
import UPlayer from "./un-player";
import UViewport from "./un-viewport";
import UController, { ULineagePlayerController, UPlayerController } from "./un-controller";
import UInventory from "./un-inventory";
import UWeapon from "./un-weapon";
import UVolume from "./un-volume";
import UModel from "./model/un-model";
import UPolys from "./un-polys";
import ULevel, { ULevelBase } from "@chronicle/assets/unreal/un-level";
import FScale from "./un-scale";
import FVector from "./un-vector";
import UBrush from "./un-brush";
import FColor from "./un-color";
import ULevelInfo from "./un-level-info";
import FZoneInfo from "./un-zone-info";
import ATerrainInfo from "@chronicle/assets/unreal/un-terrain-info";
import USkyZoneInfo from "./un-sky-zone-info";
import UNSun from "./un-nsun";
import UNMoon from "./un-nmoon";
import UNMovableSunLight from "./un-movable-sunlight";
import ULight from "./un-light";
import UStaticMeshActor, { FAccessory } from "./static-mesh/un-static-mesh-actor";
import UPlayerStart from "./un-player-start";
import UPathNode, { UNavigationPoint } from "./un-path-node";
import UPhysicsVolume from "./un-physics-volume";
import UDefaultPhysicsVolume from "./un-physics";
import UBlockingVolume from "./un-blocking-volume";
import UMusicVolume from "./un-music-volume";
import UConvexVolume from "./un-convex-volume";
import UAntiPortalActor from "./un-anti-portal-actor";
import UEmitter from "@chronicle/assets/unreal/un-emitter";
import UMeshEmitter from "@chronicle/assets/unreal/emitters/un-mesh-emitter";
import UVertMesh from "./un-vert-mesh";
import UVertMeshEmitter from "./emitters/un-vert-mesh-emitter";
import USpriteEmitter from "./emitters/un-sprite-emitter";
import FRotator from "./un-rotator";
import UCamera from "./un-camera";
import UPointRegion from "./un-point-region";
import UL2Event from "./un-l2-event";
import UNMagicInfo from "./un-nmagic-info";
import UNSilhouetteParam from "./un-nsilhouette-param";
import UNPrimeActionParam from "./un-nprime-action-param";
import UNAtkConsumeItemParam from "./un-natk-consume-item-param";
import UTextureModifyInfo from "./un-texture-modify-info";
import UWhenExtinctionCreate from "./un-when-extinction-create";
import UTexture from "./un-texture";
import UPlatte from "./un-palette";
import FBox from "./un-box";
import { FPlane } from "./un-plane";
import * as UnMaterials from "@chronicle/assets/unreal/un-material";
import UCubemap from "./un-cubemap";
import FMatrix from "./un-matrix";
import UTerrainLayer from "./un-terrain-layer";
import UDecoLayer from "./un-deco-layer";
import UWetTexture, { UADrop } from "./un-wet-texture";
import UBeamEmitter from "./emitters/un-beam-emitter";
import URibbonEmitter from "./emitters/un-ribbon-emitter";
import FRange, { FRangeVector } from "./un-range";
import FProjectorRenderInfoPtr from "./un-projector-render-info-ptr";
import UProjector from "./un-projector";
import FTIntMap from "./un-tint-map";
import UTerrainSector from "./un-terrain-sector";
import UTerrainPrimitive from "./un-terrain-primitive";
import UReachSpec from "./un-reach-spec";
import FCoords from "./un-coords";
import FQuaternion from "./un-quaternion";
import UStaticMeshInstance from "./static-mesh/un-static-mesh-instance";
import UStaticMesh from "./static-mesh/un-static-mesh";
import ULevelSummary from "./un-level-summary";
import USound from "./un-sound";
import UFont from "./un-font";
import UAmbientSoundObject, { UKeypointAmbientSound } from "./un-ambient-sound";
import UMover from "@chronicle/assets/unreal/un-mover";
import * as NEnv from "./un-l2env";
import * as PEmitter from "@chronicle/assets/unreal/emitters/un-particle-emitter"
import UMovableStaticMeshActor, { FL2RotatorTime } from "./static-mesh/un-movable-static-mesh-actor";
import UL2FogInfo, { UL2EnvironmentColorInfo } from "./un-fog-info";
import UL2SeamlessInfo from "./un-l2-seamless-info";
import { isConvertiblePackage } from "./package-metadata";
import { fetchAssetBuffer, fetchPackageSource } from "./asset-handle";
import UPawn from "./un-pawn";
import UL2Float from "./un-l2-float";
import USkeletalMesh from "./skeletal-mesh/un-skeletal-mesh";
import USkeletalMeshInstance from "./un-skeletal-mesh-instance";
import UMeshAnimation from "./skeletal-mesh/un-mesh-animation";
import USkillVisualEffect, { USkillAction, FSkillActionInfo, USkillActionLocateEffect, USkillActionSwordTrail } from "./un-skill-visual-effect";
import * as AnimNotify from "@chronicle/assets/unreal/skeletal-mesh/un-anim-notify";
import USceneManager, { UMatAction, UActionMoveCamera, UInterpolationPoint } from "./un-scene-manager";

const getPrebuiltClass = createPrebuiltClasses(makePrebuiltLayout);

export type NativeClientTypes_T =
    | NativeTypes_T
    | "Controller"
    | "PlayerController"
    | "Keypoint"
    | "NavigationPoint"
    | "PathNode"
    | "Volume"
    | "ParticleEmitter"
    | "VertMesh"
    | "WaterHitEmitter"
    | "VertMeshEmitter"
    | "NMovableSunLight"
    | "NSun"
    | "NMoon"
    | "L2FogInfo"
    | "L2SeamlessInfo"
    | "L2NTimeLight"
    | "L2NEnvLight"
    | "SceneManager"
    | "MovableStaticMeshActor"
    | "Combiner"
    | "VertexColor"
    | "LineagePlayerController"
    | "SkillVisualEffect"
    | "SkillAction"
    | "SkillAction_LocateEffect"
    | "SkillAction_SwordTrail"
    | "NProjectile"
    | "L2Float"
    | "NSkillProjectile"
    | "AnimNotify"
    | "AnimNotify_IdleSound"
    | "AnimNotify_MatSubAction"
    | "AnimNotify_Scripted"
    | "AnimNotify_Script"
    | "AnimNotify_Sound"
    | "AnimNotify_SwimSound"
    | "AnimNotify_DestroyEffect"
    | "AnimNotify_Effect"
    | "AnimNotify_AttackVoice"
    | "AnimNotify_Channeling"
    | "AnimNotify_AttackPreShot"
    | "AnimNotify_AttackShot"
    | "AnimNotify_AttackItem"
    | "AnimNotify_ScreenFade"
    | "AnimNotify_ViewShake"
    | "AnimNotify_BoneScale"
    | "ReachSpec"
    | "NCubics"
    | "RibbonEmitter"
    | "TexOscillatorTriggered"
    | "ConstantColor"
    | "MatObject"
    | "MatSubAction"
    | "MatAction"
    | "ActionWarp"
    | "ActionPause"
    | "ActionMoveCamera";

export type CoreStructs_T =
    | "Vector"
    | "Plane"
    | "Box"
    | "Matrix"
    | "Color"
    | "Coords";

export type CoreStructsReturnType_T<T extends CoreStructs_T> =
    | T extends "Vector" ? FVector
    : T extends "Plane" ? FPlane
    : T extends "Box" ? FBox
    : T extends "Matrix" ? FMatrix
    : T extends "Color" ? FColor
    : T extends "Coords" ? FCoords
    : never;

export class UPackage extends APackage {
    public cachedResolver: any = null;
    protected restoringResolver: Promise<this> = null;
    public rawOnly = false;
    public keepRawSource = false;
    public requiresRawDependencies = false;

    public getClassSignature(): string {
        const { version, guid, nameCount, exportCount, importCount } = this.header;
        const bytes = guid.value;

        return JSON.stringify([version, Array.from(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)), nameCount, exportCount, importCount]);
    }

    public async decode(): Promise<this> {
        if (this.isDecoded()) return this;
        if (this.restoringResolver) return this.restoringResolver;
        this.restoringResolver = this.decodePackage();
        try {
            return await this.restoringResolver;
        } finally {
            this.restoringResolver = null;
        }
    }

    protected async decodePackage(): Promise<this> {
        const settings = (this.loader as any).packageCacheSettings;
        if (!this.rawOnly && settings && globalThis.isSecureContext && isConvertiblePackage(this.path)) {
            const { restorePackageResolver } = await import("./package-resolver");
            const restored = await restorePackageResolver(this, settings);
            if (restored) {
                this.cachedResolver = restored;
                this.source = restored.source;
                this.buffer = new ArrayBuffer(0);
                this.contentOffset = 0;
                return this;
            }
        }
        this.cachedResolver = null;
        try {
            return await super.decode();
        } catch (error) {
            this.free();
            throw error;
        }
    }

    public free(): void {
        super.free();
        this.cachedResolver = null;
    }

    public resetRawPackage(): void {
        this.free();
        this.rawOnly = true;
        this.cachedResolver = null;
        this.header = null;
        this.exports = null;
        this.imports = null;
        this.nameTable = null;
    }

    protected async readArrayBuffer() {
        const source = await fetchPackageSource(this.path);

        if (source) {
            this.handle.source = source;
            return new ArrayBuffer(0);
        }

        return fetchAssetBuffer(this.path);
    }

    public toBuffer(): ArrayBuffer { throw new Error("Method not implemented."); }

    // public addDependencies(pkg: APackage, ...deps: ["Struct" | "Class", CoreStructs_T][]): void {
    //     const pkgCore = pkg.loader.getCorePackage();
    //     const pkgNative = pkg.loader.getNativePackage();

    //     for (let [clsType, clsName] of deps) {
    //         const cls = pkgCore.fetchObjectByType<UClass>(clsType, clsName);

    //         if (!cls) throw new Error(`Could not find '${clsName}' of type '${clsType}'`);

    //         cls.loadSelf().buildClass(pkgNative);
    //     }
    // }

    public loadNativeClasses() {
        const native = this.loader.getNativePackage();

        this.exportGroups["Struct"].forEach(exp => {
            if (exp.export.isFake)
                return;

            const obj = this.fetchObject<UStruct>(exp.index + 1);


            obj.loadSelf().buildClass(native);
        });

        //     this.exportGroups["Class"].forEach(exp => {
        //         const obj = this.fetchObject<UClass>(exp.index + 1);

        //         obj.loadSelf().buildClass(native);
        //     });
    }
}

enum ERunningOS {
    OS_WIN95 = 0,
    OS_WIN98,
    OS_WINME,
    OS_WIN2K,
    OS_WINXP,
    OS_WINNT,
    OS_LINUX_X86,
    OS_FREEBSD_X86,
    OS_LINUX_X86_64,
    OS_MAC_OSX_PPC,
    OS_UNKNOWN = 255
};


export class UCorePackage extends UPackage implements CorePackage_T {
    public readonly isCore = true;
    public readonly isEngine = false;
    public readonly isNative = false;

    // ripped directly from memory, likely some parts are calculated based on settings
    public static readonly NEAR_CLIPPING_PLANE = 10.0;
    public static readonly FAR_CLIPPING_PLANE = 65536.0;
    public static readonly GRunningOS = ERunningOS.OS_UNKNOWN;
    public static readonly GL2AntiPortalCR = 1.0;
    public static readonly GL2ProjectorCR = 0.2;
    public static readonly GL2OriginTerrainCR = 4.0;
    public static readonly GL2OriginStaticMeshCR = 2.0;
    public static readonly GL2OriginStaticMeshLodCR = 4.0;
    public static readonly GL2OriginPawnCR = 1.0;
    public static readonly GL2TerrainCR = 4.0;
    public static readonly GL2StaticMeshCR = 2.0;
    public static readonly GL2StaticMeshLodCR = 4.0;
    public static readonly GL2PawnCR = 1.0;
    public static readonly GIsL2Projector = false;
    public static readonly GIsL2Seamless = true;
    public static readonly GIsNative = true;
    public static readonly GL2ShowMyName = true;
    public static readonly GL2ShowNPCName = true;
    public static readonly GL2ShowPledgeMemberName = true;
    public static readonly GL2ShowPartyMemberName = true;
    public static readonly GL2ShowOtherPCName = true;
    public static readonly GIsStickyWindow = true;
    public static readonly GIsOldChat = true;
    public static readonly GIsKeyboardSecurity = true;
    public static readonly GIsTransparencyMode = true;
    public static readonly GIsArrowMode = true;
    public static readonly GL2ActorCR = 4.0;
    public static readonly GL2RenderDeco = false;
    public static readonly GL2FogStart = 1.0;
    public static readonly GL2FogEnd = 4.0;
    public static readonly GL2FogSpeed = 1.0;
    public static readonly GL2SeamlessMaginotLine = 0.75;
    public static readonly GL2UseColorCursor = true;
    public static readonly GL2EnableStaticMeshShadow = true;
    public static readonly GSEKScreenX = 1920;
    public static readonly GSEKScreenY = 1080;
    public static readonly GColorBits = 32;
    public static readonly GRefreshRate = 60;
    public static readonly GIsLoadL2WaterEffect = true;
    public static readonly GL2NeedEditChange = true;
    public static readonly GL2UseBoneSimul = true;
    public static readonly GL2UseHitWateEffect = true;
    public static readonly GL2UseTrilinear = true;
    public static readonly GL2UseAutoTrackingPawn = false;
    public static readonly GL2RenderActorLimit = 50;
    public static readonly GL2RenderActorLimitOpt = true;
    public static readonly GL2ShowZoneTitle = true;
    public static readonly GL2SystemMsgWnd = true;
    public static readonly GL2SystemMsgWndDamage = true;
    public static readonly GL2SystemMsgWndExpendableItem = true;
    public static readonly GL2DrawTargetName = true;
    public static readonly GUnicode = true;
}

export class UEnginePackage extends UPackage implements EnginePackage_T {
    public readonly isCore = false;
    public readonly isEngine = true;
    public readonly isNative = false;

    protected addClassDependencies(nameTable: UName[], nameHash: Map<string, number>, imports: UImport[], exports: UExport<UObject>[]): void {
        addPackageDependendency(nameTable, nameHash, imports, "Native");

        addClassDependency(nameTable, nameHash, imports, exports, "Native", "Font");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "Sound");

        addClassDependency(nameTable, nameHash, imports, exports, "Native", "Primitive");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "Model");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "Polys");

        addClassDependency(nameTable, nameHash, imports, exports, "Native", "ConvexVolume");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "Mesh");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "LodMesh");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "VertMesh");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "SkeletalMesh");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "StaticMesh");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "MeshInstance");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "LodMeshInstance");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "SkeletalMeshInstance");

        addClassDependency(nameTable, nameHash, imports, exports, "Native", "MeshAnimation");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "StaticMeshInstance");

        addClassDependency(nameTable, nameHash, imports, exports, "Native", "Viewport");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "Player");

        addClassDependency(nameTable, nameHash, imports, exports, "Native", "TerrainSector");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "TerrainPrimitive");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "ReachSpec");

        addClassDependency(nameTable, nameHash, imports, exports, "Native", "LevelBase");
        addClassDependency(nameTable, nameHash, imports, exports, "Native", "Level");

        addClassDependency(nameTable, nameHash, imports, exports, "Native", "Client");
    }

    protected registerNativeClasses(): void {
        super.registerNativeClasses();

        this.registerNativeClass("StaticMeshMaterial", "Modifier");
    }
}


export class UNativePackage extends ANativePackage {

    public getPrebuiltClass(struct: UStruct) { return getPrebuiltClass(struct, this); }

    public getStructConstructor<T extends typeof CoreUObject = typeof CoreUObject>(constructorName: string): new () => T {
        let Constructor: any;

        switch (constructorName) {
            case "Scale": Constructor = FScale; break;
            case "Vector": Constructor = FVector; break;
            case "Color": Constructor = FColor; break;
            case "Rotator": Constructor = FRotator; break;
            case "PointRegion": Constructor = UPointRegion; break;
            case "L2Event": Constructor = UL2Event; break;
            case "NMagicInfo": Constructor = UNMagicInfo; break;
            case "NSilhouetteParam": Constructor = UNSilhouetteParam; break;
            case "NPrimeActionParam": Constructor = UNPrimeActionParam; break;
            case "NAtkConsumeItemParam": Constructor = UNAtkConsumeItemParam; break;
            case "TextureModifyinfo": Constructor = UTextureModifyInfo; break;
            case "WhenExtinctionCreate": Constructor = UWhenExtinctionCreate; break;
            case "Box": Constructor = FBox; break;
            case "Plane": Constructor = FPlane; break;
            case "Matrix": Constructor = FMatrix; break;
            case "TerrainLayer": Constructor = UTerrainLayer; break;
            case "DecorationLayer": Constructor = UDecoLayer; break;
            case "RangeVector": Constructor = FRangeVector; break;
            case "Range": Constructor = FRange; break;
            case "TerrainIntensityMap": Constructor = FTIntMap; break;
            case "Coords": Constructor = FCoords; break;
            case "Quat": Constructor = FQuaternion; break;
            case "ProjectorRenderInfoPtr":
            case "StaticMeshProjectorRenderInfoPtr": Constructor = FProjectorRenderInfoPtr; break;

            case "NTimeColor": Constructor = NEnv.FNTimeColor; break;
            case "NTimeHSV": Constructor = NEnv.FNTimeHSV; break;
            case "NTimeScale": Constructor = NEnv.FNTimeScale; break;

            case "L2EnvironmentColorInfo": Constructor = UL2EnvironmentColorInfo; break;

            case "L2RotatorTime": Constructor = FL2RotatorTime; break;
            case "SkillActionInfo": Constructor = FSkillActionInfo; break;
            case "AccessoryType": Constructor = FAccessory; break;

            case "FFighter":
            case "baium":
            case "valakas":
            case "dre_vanul":
            case "lesser_basilisk":
            case "mechanic_golem":
            case "anakim":
            case "onyx_beast": Constructor = UPawn; break;

            // structs we dont care about yet
            case "InterpCurve":
            case "InterpCurvePoint":
            case "CompressedPosition":
            case "BoundingVolume":
            case "Guid":
            case "ActorRenderDataPtr":
            case "LightRenderDataPtr":
            case "NMoverPtr":
            case "Interpolator":
            case "AnimRep":
            case "Orientation":
            case "ParticleBeamEndPoint": Constructor = PEmitter.UParticleBeamEndPoint; break;
            case "ParticleBeamScale": Constructor = PEmitter.UParticleBeamScale; break;
            case "ADrop": Constructor = UADrop; break;

            case "ParticleColorScale": Constructor = PEmitter.UParticleColorScale; break;
            case "ParticleTimeScale": Constructor = PEmitter.UParticleTimeScale; break;
            case "ParticleVelocityScale": Constructor = PEmitter.UParticleVelocityScale; break;
            case "ParticleRevolutionScale": Constructor = PEmitter.UParticleRevolutionScale; break;
            case "ParticleSound": Constructor = PEmitter.UParticleSound; break;
            case "Particle": Constructor = PEmitter.UParticle; break;

            default:
                debugger;
                throw new Error(`Constructor of '${constructorName}' is not yet implemented.`);
        }

        return Constructor;
    }

    protected getNonNativeConstructor<T extends typeof CoreUObject = typeof CoreUObject>(constructorName: NativeClientTypes_T): new () => T {
        let Constructor: any;

        switch (constructorName) {
            case "Actor":
            case "Keypoint": Constructor = UAActor; break;
            case "Info": Constructor = AInfo; break;
            case "Primitive": Constructor = UPrimitive; break;
            case "Mesh": Constructor = UMesh; break;
            case "LodMesh": Constructor = ULodMesh; break;
            case "MeshInstance": Constructor = UMeshInstance; break;
            case "Client": Constructor = UClient; break;
            case "Player": Constructor = UPlayer; break;
            case "Viewport": Constructor = UViewport; break;
            case "Controller": Constructor = UController; break;
            case "PlayerController": Constructor = UPlayerController; break;
            case "LineagePlayerController": Constructor = ULineagePlayerController; break;
            case "Inventory": Constructor = UInventory; break;
            case "Weapon": Constructor = UWeapon; break;
            case "LevelBase": Constructor = ULevelBase; break;
            case "Level": Constructor = ULevel; break;
            case "L2Float": Constructor = UL2Float; break;
            case "Model": Constructor = UModel; break;
            case "Polys": Constructor = UPolys; break;
            case "Brush": Constructor = UBrush; break;

            case "LevelInfo": Constructor = ULevelInfo; break;
            case "ZoneInfo": Constructor = FZoneInfo; break;
            case "SkyZoneInfo": Constructor = USkyZoneInfo; break;
            case "TerrainInfo": Constructor = ATerrainInfo; break;

            case "NSun": Constructor = UNSun; break;
            case "NMoon": Constructor = UNMoon; break;

            case "NMovableSunLight": Constructor = UNMovableSunLight; break;
            case "Light": Constructor = ULight; break;

            case "StaticMesh": Constructor = UStaticMesh; break;
            case "StaticMeshActor": Constructor = UStaticMeshActor; break;
            case "StaticMeshInstance": Constructor = UStaticMeshInstance; break;

            case "PlayerStart": Constructor = UPlayerStart; break;
            case "NavigationPoint": Constructor = UNavigationPoint; break;
            case "PathNode": Constructor = UPathNode; break;
            case "ReachSpec": Constructor = UReachSpec; break;
            case "Camera": Constructor = UCamera; break;
            case "Pawn": Constructor = UPawn; break;

            case "Volume": Constructor = UVolume; break;
            case "PhysicsVolume": Constructor = UPhysicsVolume; break;
            case "DefaultPhysicsVolume": Constructor = UDefaultPhysicsVolume; break;
            case "BlockingVolume": Constructor = UBlockingVolume; break;
            case "MusicVolume": Constructor = UMusicVolume; break;
            case "ConvexVolume": Constructor = UConvexVolume; break;
            case "AntiPortalActor": Constructor = UAntiPortalActor; break;

            case "TerrainSector": Constructor = UTerrainSector; break;
            case "TerrainPrimitive": Constructor = UTerrainPrimitive; break;


            //         case "Font": Constructor = UFont; break;
            //         case "Mesh": Constructor = UMesh; break;
            case "MeshAnimation": Constructor = UMeshAnimation; break;
            //         case "Level": Constructor = ULevel; break;
            case "MovableStaticMeshActor": Constructor = UMovableStaticMeshActor; break;
            //         case "Viewport": Constructor = UViewport; break;
            //         case "Client": Constructor = UClient; break;
            //         case "Player": Constructor = UPlayer; break;
            //         case "MeshInstance": Constructor = UMeshInstance; break;
            case "SkeletalMesh": Constructor = USkeletalMesh; break;
            case "VertMesh": Constructor = UVertMesh; break;
            case "SkeletalMeshInstance": Constructor = USkeletalMeshInstance; break;

            case "Font": Constructor = UFont; break;
            case "Texture": Constructor = UTexture; break;
            case "WetTexture": Constructor = UWetTexture; break;
            case "Palette": Constructor = UPlatte; break;

            case "ParticleEmitter": Constructor = PEmitter.UParticleEmitter; break;
            case "Emitter": Constructor = UEmitter; break;
            case "NCubics": Constructor = UEmitter; break;
            case "NProjectile": Constructor = UEmitter; break;
            case "NSkillProjectile": Constructor = UEmitter; break; // ANSkillProjectile : ANProjectile : AEmitter (EngineClasses.h 3832/3866)
            case "WaterHitEmitter": Constructor = UEmitter; break;
            case "MeshEmitter": Constructor = UMeshEmitter; break;
            case "VertMeshEmitter": Constructor = UVertMeshEmitter; break;
            case "SpriteEmitter": Constructor = USpriteEmitter; break;
            case "BeamEmitter": Constructor = UBeamEmitter; break;
            case "RibbonEmitter": Constructor = URibbonEmitter; break;



            case "LevelSummary": Constructor = ULevelSummary; break;


            case "Material": Constructor = UnMaterials.UMaterial; break;
            case "Modifier": Constructor = UnMaterials.UBaseModifier; break;
            case "TexRotator": Constructor = UnMaterials.UTexRotator; break;
            case "TexPanner": Constructor = UnMaterials.UTexPanner; break;
            case "TexCoordSource": Constructor = UnMaterials.UTexCoordSource; break;
            case "ColorModifier": Constructor = UnMaterials.UColorModifier; break;
            case "TexOscillator": Constructor = UnMaterials.UTexOscillator; break;
            case "TexOscillatorTriggered": Constructor = UnMaterials.UTexOscillatorTriggered; break;
            case "FadeColor": Constructor = UnMaterials.UFadeColor; break;
            case "ConstantColor": Constructor = UnMaterials.UConstantColor; break;
            case "Shader": Constructor = UnMaterials.UShader; break;
            case "FinalBlend": Constructor = UnMaterials.UFinalBlend; break;
            case "TexEnvMap": Constructor = UnMaterials.UTexEnvMap; break;
            case "Cubemap": Constructor = UCubemap; break;
            case "StaticMeshMaterial": Constructor = UnMaterials.UStaticMeshMaterial; break;
            case "Combiner": Constructor = UnMaterials.UCombiner; break;

            case "L2NEnvLight": Constructor = NEnv.UL2NEnvLight; break;
            case "L2NTimeLight": Constructor = NEnv.UL2NTimeLight; break;


            case "MusicVolume": Constructor = UMusicVolume; break;
            case "AmbientSoundObject": Constructor = UAmbientSoundObject; break;
            case "AmbientSound": Constructor = UKeypointAmbientSound; break;
            case "Sound": Constructor = USound; break;

            case "Mover": Constructor = UMover; break;
            case "VertexColor": Constructor = UnMaterials.UVertexColor; break;
            case "L2FogInfo": Constructor = UL2FogInfo; break;
            case "L2SeamlessInfo": Constructor = UL2SeamlessInfo; break;
            case "Projector": Constructor = UProjector; break;

            // Classes we don't care about atm are marked as UObject for general puprose constructor
            case "MatObject":
            case "MatSubAction": Constructor = UObject; break;

            case "SceneManager": Constructor = USceneManager; break;
            case "MatAction":
            case "ActionWarp":
            case "ActionPause": Constructor = UMatAction; break;
            case "ActionMoveCamera": Constructor = UActionMoveCamera; break;
            case "InterpolationPoint": Constructor = UInterpolationPoint; break;

            case "SkillVisualEffect": Constructor = USkillVisualEffect; break;
            case "SkillAction": Constructor = USkillAction; break;
            case "SkillAction_LocateEffect": Constructor = USkillActionLocateEffect; break;
            case "SkillAction_SwordTrail": Constructor = USkillActionSwordTrail; break;

            case "AnimNotify": Constructor = AnimNotify.UAnimNotify; break;
            case "AnimNotify_IdleSound": Constructor = AnimNotify.UAnimNotifyIdleSound; break;
            case "AnimNotify_MatSubAction": Constructor = AnimNotify.UAnimNotifyMatSubAction; break;
            case "AnimNotify_Scripted": Constructor = AnimNotify.UAnimNotifyScripted; break;
            case "AnimNotify_Script": Constructor = AnimNotify.UAnimNotifyScript; break;
            case "AnimNotify_Sound": Constructor = AnimNotify.UAnimNotifySound; break;
            case "AnimNotify_SwimSound": Constructor = AnimNotify.UAnimNotifySwimSound; break;
            case "AnimNotify_DestroyEffect": Constructor = AnimNotify.UAnimNotifyDestroyEffect; break;
            case "AnimNotify_Effect": Constructor = AnimNotify.UAnimNotifyEffect; break;
            case "AnimNotify_AttackVoice": Constructor = AnimNotify.UAnimNotifyAttackVoice; break;
            case "AnimNotify_Channeling": Constructor = AnimNotify.UAnimNotifyChanneling; break;
            case "AnimNotify_AttackPreShot": Constructor = AnimNotify.UAnimNotifyAttackPreShot; break;
            case "AnimNotify_AttackShot": Constructor = AnimNotify.UAnimNotifyAttackShot; break;
            case "AnimNotify_AttackItem": Constructor = AnimNotify.UAnimNotifyAttackItem; break;
            case "AnimNotify_ScreenFade": Constructor = AnimNotify.UAnimNotifyScreenFade; break;
            case "AnimNotify_ViewShake": Constructor = AnimNotify.UAnimNotifyViewShake; break;
            case "AnimNotify_BoneScale": Constructor = AnimNotify.UAnimNotifyBoneScale; break;

            default: // objects that we never saw before
                debugger;
                throw new Error(`Constructor of '${constructorName}' is not yet implemented.`);
        }

        return Constructor;
    }

    protected registerNativeClasses() {
        super.registerNativeClasses();

        this.registerNativeClass("Texture", "Object");
        this.registerNativeClass("Font", "Object");
        this.registerNativeClass("Sound", "Object");

        this.registerNativeClass("Primitive", "Object");
        this.registerNativeClass("Model", "Primitive");
        this.registerNativeClass("Polys", "Object");
        this.registerNativeClass("ConvexVolume", "Primitive");
        this.registerNativeClass("StaticMesh", "Primitive");
        this.registerNativeClass("Mesh", "Primitive");
        this.registerNativeClass("LodMesh", "Mesh");
        this.registerNativeClass("VertMesh", "LodMesh");
        this.registerNativeClass("SkeletalMesh", "LodMesh");
        this.registerNativeClass("MeshInstance", "Primitive");
        this.registerNativeClass("LodMeshInstance", "MeshInstance");
        this.registerNativeClass("SkeletalMeshInstance", "LodMeshInstance");

        this.registerNativeClass("MeshAnimation", "Object");
        this.registerNativeClass("StaticMeshInstance", "Object");

        this.registerNativeClass("Player", "Object");
        this.registerNativeClass("Viewport", "Player");

        this.registerNativeClass("TerrainSector", "Object");
        this.registerNativeClass("TerrainPrimitive", "Primitive");
        this.registerNativeClass("ReachSpec", "Object");

        this.registerNativeClass("LevelBase", "Object");
        this.registerNativeClass("Level", "LevelBase");

        this.registerNativeClass("Client", "Object");
    }

    // public readonly nativeClassess = new Map<NativeTypes_T, typeof UObject>();


    // constructor(loader: AAssetLoader) {
    //     super(loader, "__native__.u");
    // }

    // protected registerNativeClass(className: NativeTypes_T, baseClass: NativeTypes_T | "None" = "None"): void {
    //     if (!this.nameHash.has(className)) {
    //         const name = new UName();

    //         name.name = className;
    //         name.flags = 0;

    //         this.nameTable.push(name);
    //         this.nameHash.set(className, this.nameTable.length - 1);
    //     }

    //     const exp = new UExport();

    //     exp.index = this.exports.length
    //     exp.idClass = 0;
    //     exp.idSuper = baseClass === "None" ? 0 : this.findObjectRef("Class", baseClass);
    //     exp.idPackage = 0;
    //     exp.idObjectName = this.nameHash.get(className);
    //     exp.objectName = className;
    //     exp.flags = ObjectFlags_T.Native;
    //     exp.size = 0;
    //     exp.offset = 0;

    //     this.exports.push(exp);
    // }

    // public async decode(): Promise<this> {
    //     if (this.buffer) return this;

    //     const tStart = performance.now();

    //     this.imports = [];
    //     this.exports = [];
    //     this.nameTable = [];
    //     this.nameHash = new Map();

    //     this.registerNativeClass("Object");
    //     this.registerNativeClass("Field", "Object");
    //     this.registerNativeClass("Struct", "Field");
    //     this.registerNativeClass("State", "Struct");
    //     this.registerNativeClass("Class", "State");
    //     this.registerNativeClass("Function", "Struct");

    //     this.registerNativeClass("Const", "Field");
    //     this.registerNativeClass("Enum", "Field");

    //     this.registerNativeClass("Property", "Field");
    //     // this.registerNativeClass("PointerProperty", "Property");
    //     this.registerNativeClass("DelegateProperty", "Property");
    //     this.registerNativeClass("ByteProperty", "Property");
    //     this.registerNativeClass("ObjectProperty", "Property");
    //     this.registerNativeClass("ClassProperty", "ObjectProperty");
    //     // this.registerNativeClass("FixedArrayProperty", "Property");
    //     this.registerNativeClass("ArrayProperty", "Property");
    //     // this.registerNativeClass("MapProperty", "Property");
    //     this.registerNativeClass("StructProperty", "Property");
    //     this.registerNativeClass("IntProperty", "Property");
    //     this.registerNativeClass("BoolProperty", "Property");
    //     this.registerNativeClass("FloatProperty", "Property");
    //     this.registerNativeClass("NameProperty", "Property");
    //     this.registerNativeClass("StrProperty", "Property");
    //     // this.registerNativeClass("StringProperty", "Property");

    //     this.registerNativeClass("Texture", "Object");
    //     this.registerNativeClass("Font", "Object");
    //     this.registerNativeClass("Sound", "Object");

    //     this.registerNativeClass("Primitive", "Object");
    //     this.registerNativeClass("Model", "Primitive");
    //     this.registerNativeClass("ConvexVolume", "Primitive");
    //     this.registerNativeClass("StaticMesh", "Primitive");
    //     this.registerNativeClass("Mesh", "Primitive");
    //     this.registerNativeClass("MeshInstance", "Primitive");
    //     this.registerNativeClass("LodMeshInstance", "MeshInstance");
    //     this.registerNativeClass("SkeletalMeshInstance", "LodMeshInstance");

    //     this.registerNativeClass("MeshAnimation", "Object");
    //     this.registerNativeClass("StaticMeshInstance", "Object");

    //     this.registerNativeClass("Player", "Object");
    //     this.registerNativeClass("Viewport", "Player");

    //     this.registerNativeClass("TerrainSector", "Object");
    //     this.registerNativeClass("TerrainPrimitive", "Primitive");

    //     this.registerNativeClass("LevelBase", "Object");
    //     this.registerNativeClass("Level", "LevelBase");

    //     this.registerNativeClass("Client", "Object");

    //     this.buffer = new ArrayBuffer(0);

    //     console.log(`'${this.path}' loaded in ${performance.now() - tStart} ms`);

    //     return this;
    // }

    // public getStructConstructor<T extends typeof UObject = typeof UObject>(constructorName: StructTypes_T): new () => T {
    //     let Constructor: any;

    //     switch (constructorName) {
    //         case "DecorationLayer": Constructor = UDecoLayer; break;
    //         case "TerrainIntensityMap": Constructor = FTIntMap; break;
    //         case "Plane": Constructor = UPlane; break;
    //         case "ParticleRevolutionScale": Constructor = UParticleRevolutionScale; break;
    //         case "ParticleTimeScale": Constructor = UParticleTimeScale; break;
    //         case "ParticleSound": Constructor = UParticleSound; break;
    //         case "ParticleVelocityScale": Constructor = UParticleVelocityScale; break;
    //         case "Particle": Constructor = UParticle; break;
    //         case "ParticleColorScale": Constructor = UParticleColorScale; break;
    //         default:
    //             Constructor = UObject;
    //             console.warn(`Native struct '${constructorName}' bindings defined`);
    //     }

    //     return Constructor;
    // }

    // public getConstructor<T extends typeof UObject = typeof UObject>(constructorName: UObjectTypes_T): new () => T {
    //     let Constructor: any;

    //     // if (constructorName.toLocaleLowerCase().includes("fog"))
    //     //     debugger;

    //     switch (constructorName) {

    //         default:
    //             debugger;
    //             throw new Error(`Not implemented native class: ${constructorName}`);
    //     }

    //     return Constructor;
    // }

    // // protected createObject<T extends UObject = UObject>(className: UObjectTypes_T, ...params: any[]) {
    // //     let Constructor: typeof UObject = null;

    // //     debugger;

    // //     // if (className === "Class" && exp.objectName !== "Object")
    // //     //     debugger;

    // //     switch (className) {
    // //         case "Class": {
    // //             Constructor = UClass;
    // //             // console.info(`Creating class: ${exp.objectName} [${exp.index}]`);
    // //             debugger;
    // //         } break
    // //         case "Struct": Constructor = UStruct; break;
    // //         case "Texture": Constructor = UTexture; break;
    // //         case "Palette": Constructor = UPlatte; break;
    // //         case "StaticMesh": Constructor = UStaticMesh; break;
    // //         case "Shader": Constructor = UShader; break;
    // //         case "LevelInfo": Constructor = ULevelInfo; break;
    // //         case "TerrainSector": Constructor = UTerrainSector; break;
    // //         case "ZoneInfo": Constructor = FZoneInfo; break;
    // //         case "PhysicsVolume": Constructor = UPhysicsVolume; break;
    // //         case "SkyZoneInfo": Constructor = USkyZoneInfo; break;
    // //         case "Model": Constructor = UModel; break;
    // //         case "Polys": Constructor = UPolys; break;
    // //         case "Brush": Constructor = UBrush; break;
    // //         case "Level": Constructor = ULevel; break;
    // //         case "AmbientSoundObject": Constructor = UAmbientSoundObject; break;
    // //         case "Sound": Constructor = USound; break;
    // //         case "Light": Constructor = ULight; break;
    // //         case "TerrainInfo": Constructor = ATerrainInfo; break;
    // //         case "NMovableSunLight": Constructor = UNMovableSunLight; break;
    // //         case "StaticMeshActor": Constructor = UStaticMeshActor; break;
    // //         case "WaterVolume": Constructor = UWaterVolume; break;
    // //         case "Emitter": Constructor = UEmitter; break;
    // //         case "NSun": Constructor = UNSun; break;
    // //         case "NMoon": Constructor = UNMoon; break;
    // //         case "L2FogInfo": Constructor = UL2FogInfo; break;
    // //         case "PlayerStart": Constructor = UPlayerStart; break;
    // //         case "MusicVolume": Constructor = UMusicVolume; break;
    // //         case "Mover": Constructor = UMover; break;
    // //         case "BlockingVolume": Constructor = UBlockingVolume; break;
    // //         case "Camera": Constructor = UCamera; break;
    // //         case "FadeColor": Constructor = UFadeColor; break;
    // //         case "StaticMeshInstance": Constructor = UStaticMeshInstance; break;
    // //         case "TexRotator": Constructor = UTexRotator; break;
    // //         case "TexPanner": Constructor = UTexPanner; break;
    // //         case "ColorModifier": Constructor = UColorModifier; break;
    // //         case "TexOscillator": Constructor = UTexOscillator; break;
    // //         case "LevelSummary": Constructor = ULevelSummary; break;
    // //         case "DefaultPhysicsVolume": Constructor = UDefaultPhysicsVolume; break;
    // //         case "TextBuffer": Constructor = UTextBuffer; break;
    // //         case "FinalBlend": Constructor = UFinalBlend; break;
    // //         case "TexEnvMap": Constructor = UTexEnvMap; break;
    // //         case "Cubemap": Constructor = UCubemap; break;
    // //         case "SkeletalMesh": Constructor = USkeletalMesh; break;
    // //         case "MeshAnimation": Constructor = UMeshAnimation; break;
    // //         case "Function": Constructor = UFunction; break;
    // //         case "Enum": Constructor = UEnum; break;
    // //         case "Const": Constructor = UConst; break;
    // //         case "ByteProperty": Constructor = UnProperties.UByteProperty; break;
    // //         case "ObjectProperty": Constructor = UnProperties.UObjectProperty; break;
    // //         case "StructProperty": Constructor = UnProperties.UStructProperty; break;
    // //         case "IntProperty": Constructor = UnProperties.UIntProperty; break;
    // //         case "BoolProperty": Constructor = UnProperties.UBoolProperty; break;
    // //         case "NameProperty": Constructor = UnProperties.UNameProperty; break;
    // //         case "FloatProperty": Constructor = UnProperties.UFloatProperty; break;
    // //         case "ArrayProperty": Constructor = UnProperties.UArrayProperty; break;
    // //         case "ClassProperty": Constructor = UnProperties.UClassProperty; break;
    // //         case "StrProperty": Constructor = UnProperties.UStrProperty; break;
    // //         case "State": Constructor = UState; break;
    // //         case "Font": Constructor = UFont; break;
    // //         case "Weapon": Constructor = UWeapon; break;
    // //         default: throw new Error(`Unknown object type: ${className}`);
    // //     }

    // //     const object = (new (Constructor as any)(...params) as T);

    // //     return object;
    // // }

    // public fetchObject<T extends UObject = UObject>(objref: number): T {
    //     if (objref <= 0) return null;

    //     const entry = this.exports[objref - 1];
    //     const Constructor = this.getConstructor(entry.objectName as NativeTypes_T) as any as T;

    //     const object = Constructor as T;
    //     const pkg = this.loader.getPackage("Core", "Script");

    //     if (!pkg.isDecoded()) throw new Error(`Package must be decoded: 'Core'`)

    //     return object;
    // }
}

export default UPackage;

(global.console as any).assert = function (cond: Function, text: string, dontThrow: boolean) {
    if (cond) return;
    if (dontThrow) {
        debugger;
    } else {
        debugger;
        throw new Error(text || "Assertion failed!");
    }
};

// function registerNameTable(nameTable: UName[], nameHash: Map<string, number>, value: string) {
//     if (nameHash.has(value)) return nameHash.get(value);

//     const name = new UName();

//     name.name = value;
//     name.flags = 0;

//     nameTable.push(name);
//     nameHash.set(value, nameTable.length - 1);

//     return name;
// }

// function addPackageDependendency(nameTable: UName[], nameHash: Map<string, number>, imports: UImport[], classPackage: string) {
//     registerNameTable(nameTable, nameHash, "Native");

//     const imp = new UImport();

//     const className = "Package";
//     const idClassName = nameHash.get("Package");
//     const idClassPackage = nameHash.get(classPackage);

//     imp.className = className;
//     imp.classPackage = classPackage;
//     imp.idClassName = idClassName;
//     imp.idClassPackage = idClassPackage;
//     imp.idObjectName = idClassPackage;
//     imp.idPackage = 0
//     imp.index = imports.length;
//     imp.objectName = classPackage;

//     imports.push(imp);
// }
// function addClassDependency(nameTable: UName[], nameHash: Map<string, number>, imports: UImport[], exports: UExport<UObject>[], classPackage: string, objectName: string) {
//     registerNameTable(nameTable, nameHash, objectName);

//     const imp = new UImport();
//     const exp = new UExport();
//     const idObjectName = nameHash.get(objectName);

//     const nativePackage = imports.find(imp => imp.className === "Package" && imp.classPackage === classPackage);
//     const nativeIndex = -(nativePackage.index + 1);

//     imp.className = "Class";
//     imp.classPackage = classPackage;
//     imp.idClassName = nameHash.get("Class");
//     imp.idClassPackage = nameHash.get(classPackage);
//     imp.idObjectName = idObjectName;
//     imp.idPackage = nativeIndex;
//     imp.index = imports.length;
//     imp.objectName = objectName;

//     exp.index = exports.length
//     exp.idClass = -(imp.index + 1);
//     exp.idSuper = 0;
//     exp.idPackage = nativeIndex;
//     exp.idObjectName = idObjectName;
//     exp.objectName = objectName;
//     exp.flags = ObjectFlags_T.Native;
//     exp.size = 0;
//     exp.offset = 0;

//     imports.push(imp);
//     exports.push(exp);

//     return { imp, exp };
// }
