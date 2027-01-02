import { Box3, CustomBlending, DstColorFactor, Material, Matrix4, Mesh, NormalBlending, Sphere, SrcAlphaFactor, Vector3, type Object3D } from "three";
import { COMPONENT_EVENT_NOT_HANDLED, ComponentEventResult_T, ObjectComponent } from "../../game/components";
import { MESHES_CHANGED_EVENT, MESH_SCALE_CHANGED_EVENT } from "../../objects/components/animation-component";
import { PAWN_COLLISION_SIZE_CHANGED_EVENT, type PawnMovementComponent } from "../../physics/components/pawn-movement-component";
import type { CollisionQuery_T } from "../../physics/collision-world";
import type BaseActor from "../../base-actor";
import type RenderManager from "../render-manager";
import GLOBAL_UNIFORMS from "../../materials/global-uniforms";
import PawnMesh, { createPawnMeshes } from "../../objects/pawn-mesh";
import type LitSkinnedMesh from "../../objects/lit-skinned-mesh";
import type { SectorObject } from "../../objects/zone-object";
import { SCRIPT_NATIVE_EVENT } from "../../game/script-component";
import type { Vector3Arr } from "@l2js/engine";
import type { ScriptNativeCall_T } from "../../ue-script/vm";
import { EActorViewType_T } from "@l2js/engine/contracts/actor";
import MeshStaticMaterial from "../../materials/mesh-static-material/mesh-static-material";

const HALF_PI = Math.PI / 2;
const SUNLIGHT_UPDATE_TIME = 350;
const SUNLIGHT_CHECK_DISTANCE_SQ = 512 * 512;

export const EQUIPMENT_MESHES_CHANGED_EVENT = "equipmentMeshesChanged";

const tmpSphere = new Sphere();
const tmpBox = new Box3();
const tmpSphereBox = new Box3();
const tmpMatrix = new Matrix4();
const tmpOrigin = new Matrix4();
const tmpVec = new Vector3();
const tmpActorCenter = new Vector3();
const tmpWhite = new Vector3(1, 1, 1);
const tmpViewPosition = new Vector3();
const tmpSunlightTrace: CollisionQuery_T = {
    location: new Vector3(), delta: new Vector3(), extent: new Vector3(),
    sourceIsPlayer: false, traceWorld: true, traceShadowCast: true, ignorePawns: true
};

function transformBox(box: Box3, e: ArrayLike<number>, target: Box3): Box3 {
    if (box.isEmpty()) return target.copy(box);

    const min = box.min, max = box.max;

    target.min.set(
        Math.min(e[0] * min.x, e[0] * max.x) + Math.min(e[4] * min.y, e[4] * max.y) + Math.min(e[8] * min.z, e[8] * max.z) + e[12],
        Math.min(e[1] * min.x, e[1] * max.x) + Math.min(e[5] * min.y, e[5] * max.y) + Math.min(e[9] * min.z, e[9] * max.z) + e[13],
        Math.min(e[2] * min.x, e[2] * max.x) + Math.min(e[6] * min.y, e[6] * max.y) + Math.min(e[10] * min.z, e[10] * max.z) + e[14]
    );
    target.max.set(
        Math.max(e[0] * min.x, e[0] * max.x) + Math.max(e[4] * min.y, e[4] * max.y) + Math.max(e[8] * min.z, e[8] * max.z) + e[12],
        Math.max(e[1] * min.x, e[1] * max.x) + Math.max(e[5] * min.y, e[5] * max.y) + Math.max(e[9] * min.z, e[9] * max.z) + e[13],
        Math.max(e[2] * min.x, e[2] * max.x) + Math.max(e[6] * min.y, e[6] * max.y) + Math.max(e[10] * min.z, e[10] * max.z) + e[14]
    );

    return target;
}

function getModelLevel(mesh: LitSkinnedMesh, scale: number): number { // USkeletalMeshInstance::Render C4 0x1069a784..0x1069a7f3
    const { detail, displayFactors, hysteresis } = mesh.reducedModels, factor = scale * detail, current = mesh.modelLevel;
    let level = 0;

    while (level < displayFactors.length - 1 && displayFactors[level] >= factor) level++;

    return current < level && displayFactors[current] <= factor + hysteresis[current] ? current : level;
}

export class PawnRenderableComponent extends ObjectComponent<BaseActor> {
    protected static sunlightIndex = 0;
    public readonly componentName = "pawnRenderable";
    public isRendered: boolean = false;
    protected readonly meshRenderCallbacks = new WeakMap<Mesh, { before: Mesh["onBeforeRender"], after: Mesh["onAfterRender"] }>();
    public readonly texModifierColor = new Vector3(1, 1, 1);
    protected readonly renderManager: RenderManager;
    protected readonly worldSphere = new Sphere();
    protected readonly lightingSphere = new Sphere();
    protected readonly primitiveSphere = new Sphere();
    protected readonly worldBox = new Box3();
    protected readonly boundsMatrix = new Matrix4();
    protected boundsNeedUpdate = true;
    protected readonly predictedBox = new Box3();
    protected ambientSector: SectorObject = null;
    protected readonly ambientZone = { isSunAffected: false, ambient: [0, 0, 0], leaves: [] as number[], permeatingLights: [] as string[], version: 0 };
    protected sunlightSector: SectorObject = null;
    // 137 and 350 are coprime so consecutive spawns spread across the full interval.
    protected readonly sunlightPhase = PawnRenderableComponent.sunlightIndex++ * 137 % SUNLIGHT_UPDATE_TIME;
    protected sunlightTraceTime = -Infinity;
    protected sunlightMoving = false;
    protected sunlightPending = false;
    protected sunlightVisible = false;
    protected lastSunlightVisible = false;
    protected meshes: Mesh[] = [];
    protected equipmentMeshes: Mesh[] = [];
    protected batches: PawnMesh[] = [];
    protected lastRenderTime = -Infinity;
    protected texModifierAlpha = -1;
    protected cameraAlpha = 255;
    protected readonly fadeMaterials = new Map<MeshStaticMaterial, MeshStaticMaterial>();
    protected readonly fadeMeshes = new Map<Mesh, { source: Material | Material[], material: Material | Material[] }>();

    public constructor(renderManager: RenderManager) {
        super();

        this.renderManager = renderManager;
    }

    public onAttach(): void { this.renderManager.registerPawnRenderable(this); }
    public onDetach(): void {
        this.clearAlphaTexModifier();
        this.releaseBatches();
        this.renderManager.unregisterPawnRenderable(this);
    }

    public tickActorView(deltaTime: number): void {
        const pawn = this.getParent(), type = pawn.getUnrealScriptProperty("L2ActorViewtype");
        if (type !== EActorViewType_T.EAVT_InSighting &&
            type !== EActorViewType_T.EAVT_OutSighting &&
            type !== EActorViewType_T.EAVT_Hiding &&
            type !== EActorViewType_T.EAVT_Showing &&
            type !== EActorViewType_T.EAVT_Spawning) return;

        if (type === EActorViewType_T.EAVT_Hiding && pawn.getUnrealScriptProperty("bHidden")) return;

        const duration = pawn.getUnrealScriptProperty("L2ActorViewDuration") as number;
        const elapsed = (pawn.getUnrealScriptProperty("L2ActorViewElapsedTime") as number) + deltaTime;

        if (elapsed >= duration) {
            this.clearAlphaTexModifier();
            // Resetting to None starts a second fade in the last 256 units of range.
            if (type === EActorViewType_T.EAVT_Hiding) pawn.setUnrealScriptProperty("bHidden", true);
            else pawn.setUnrealScriptProperty(
                "L2ActorViewtype",
                type === EActorViewType_T.EAVT_OutSighting ? EActorViewType_T.EAVT_OutSight : EActorViewType_T.EAVT_InSight
            );
            pawn.setUnrealScriptProperty("L2ActorViewElapsedTime", 0);
            return;
        }

        pawn.setUnrealScriptProperty("L2ActorViewElapsedTime", Math.fround(elapsed));
        this.texModifierAlpha = Math.trunc(Math.max(
            0,
            Math.min(
                255,
                Math.fround(type === EActorViewType_T.EAVT_InSighting || type === EActorViewType_T.EAVT_Showing || type === EActorViewType_T.EAVT_Spawning ? elapsed / duration * 255 : 255 - 255 / duration * elapsed)
            )
        )) / 255;
    }

    public updateActorView(distance: number, range: number): boolean {
        const type = distance <= range - 256 ? EActorViewType_T.EAVT_InSight : distance < range ? EActorViewType_T.EAVT_InSighting : distance < range + 256 ? EActorViewType_T.EAVT_OutSighting : EActorViewType_T.EAVT_OutSight;
        return this.setActorViewType(type);
    }

    public setAlphaTexModifier(alpha: number): void {
        this.texModifierAlpha = alpha / 255;
        this.prepareActorView();
    }

    public setCameraAlpha(alpha: number): void { // SetActorViewType 0x104f4780: type 9 with an alpha, type 0 ends it.
        if (alpha === this.cameraAlpha) return;

        this.cameraAlpha = alpha;
        if (alpha === 255) this.clearAlphaTexModifier();
        else this.setAlphaTexModifier(alpha);
    }

    public setActorViewType(type: EActorViewType_T): boolean {
        const pawn = this.getParent(), previous = pawn.getUnrealScriptProperty("L2ActorViewtype") as EActorViewType_T;

        if (type === EActorViewType_T.EAVT_Hiding || type === EActorViewType_T.EAVT_Showing) {
            if (type === previous) return this.prepareActorView(previous);

            const elapsed = previous === EActorViewType_T.EAVT_Hiding || previous === EActorViewType_T.EAVT_Showing ?
                Math.fround((pawn.getUnrealScriptProperty("L2ActorViewDuration") as number) - (pawn.getUnrealScriptProperty("L2ActorViewElapsedTime") as number)) :
                0;

            pawn.setUnrealScriptProperty("L2ActorViewtype", type);
            pawn.setUnrealScriptProperty("L2ActorViewElapsedTime", elapsed);
            if (type === EActorViewType_T.EAVT_Showing) pawn.setUnrealScriptProperty("bHidden", false);
            return this.prepareActorView(type);
        }

        // DisappearNpcAction takes over the alpha even during spawn (C4 0x104f48c4).
        if (previous === EActorViewType_T.EAVT_Spawning && type === EActorViewType_T.EAVT_Deleting) {
            pawn.setUnrealScriptProperty("L2ActorViewtype", type);
            return this.prepareActorView(type);
        }

        let elapsed = 0;

        // AActor::SetActorViewType 0x104f4780 preserves repeated requests and mirrors reversals.
        switch (previous) {
            case EActorViewType_T.EAVT_None:
                pawn.setUnrealScriptProperty("L2ActorViewDuration", 1);
                if (type === EActorViewType_T.EAVT_InSight || type === EActorViewType_T.EAVT_OutSight) {
                    this.clearAlphaTexModifier();
                    elapsed = pawn.getUnrealScriptProperty("L2ActorViewElapsedTime") as number;
                }
                break;
            case EActorViewType_T.EAVT_InSight:
            case EActorViewType_T.EAVT_InSighting:
                if (type === EActorViewType_T.EAVT_InSight || type === EActorViewType_T.EAVT_InSighting) return this.prepareActorView(previous);
                if (previous === EActorViewType_T.EAVT_InSighting && type !== EActorViewType_T.EAVT_Spawning) {
                    if (type === EActorViewType_T.EAVT_OutSight) this.clearAlphaTexModifier();
                    else elapsed = Math.fround((pawn.getUnrealScriptProperty("L2ActorViewDuration") as number) - (pawn.getUnrealScriptProperty("L2ActorViewElapsedTime") as number));
                }
                break;
            case EActorViewType_T.EAVT_OutSight:
            case EActorViewType_T.EAVT_OutSighting:
                if (type === EActorViewType_T.EAVT_OutSight || type === EActorViewType_T.EAVT_OutSighting) return this.prepareActorView(previous);
                if (previous === EActorViewType_T.EAVT_OutSight && type === EActorViewType_T.EAVT_InSighting) this.texModifierAlpha = 0;
                if (previous === EActorViewType_T.EAVT_OutSighting && type !== EActorViewType_T.EAVT_Spawning) {
                    if (type === EActorViewType_T.EAVT_InSight) this.clearAlphaTexModifier();
                    else elapsed = Math.fround((pawn.getUnrealScriptProperty("L2ActorViewDuration") as number) - (pawn.getUnrealScriptProperty("L2ActorViewElapsedTime") as number));
                }
                break;
            default: return this.prepareActorView(previous);
        }

        pawn.setUnrealScriptProperty("L2ActorViewtype", type);
        pawn.setUnrealScriptProperty("L2ActorViewElapsedTime", elapsed);
        return this.prepareActorView(type);
    }

    public prepareActorView(type = this.getParent().getUnrealScriptProperty("L2ActorViewtype") as EActorViewType_T): boolean {
        if (this.texModifierAlpha >= 0) {
            for (const batch of this.batches) {
                const material = batch.material as MeshStaticMaterial;
                if (!material.transparent) {
                    material.transparent = true;
                    material.needsUpdate = true;
                }
            }
            for (const mesh of this.meshes) this.prepareAlphaMaterial(mesh);
            for (const mesh of this.equipmentMeshes) this.prepareAlphaMaterial(mesh);
        }
        return type !== EActorViewType_T.EAVT_OutSight;
    }

    public getViewAlpha() { return this.texModifierAlpha < 0 ? 1 : this.texModifierAlpha; }

    public hasStandardMeshRender(mesh: Mesh): boolean {
        const callbacks = this.meshRenderCallbacks.get(mesh);

        return !!callbacks && callbacks.before === mesh.onBeforeRender && callbacks.after === mesh.onAfterRender;
    }

    public getSourceMaterial(mesh: Mesh): Material | Material[] {
        const entry = this.fadeMeshes.get(mesh);

        return entry && entry.material === mesh.material ? entry.source : mesh.material;
    }

    public markRendered(): void {
        // FDynamicActor::Render 0x8eef4e sets Pawn.bRendered before mesh submission.
        this.isRendered = true;
        const time = Math.fround(GLOBAL_UNIFORMS.globalTimeSeconds.value);

        if (this.lastRenderTime !== time) {
            this.getParent().setUnrealScriptProperty("LastRenderTime", time);
            this.lastRenderTime = time;
        }
    }

    public isOpaque(): boolean {
        if (this.texModifierAlpha >= 0 || !this.meshes.length) return false;

        const material = this.meshes[0].material;
        return !(Array.isArray(material) ? material[0] : material).transparent;
    }

    protected prepareAlphaMaterial(mesh: Mesh): void {
        if (mesh.layers.mask === 0 || this.fadeMeshes.get(mesh)?.material === mesh.material) return;
        const source = mesh.material;
        const material = Array.isArray(source) ? source.map(value => this.getAlphaMaterial(value)) : this.getAlphaMaterial(source);

        if (material !== source) {
            this.fadeMeshes.set(mesh, { source, material });
            mesh.material = material;
        }
    }

    protected getAlphaMaterial(source: Material): Material {
        if (!(source as MeshStaticMaterial).isStaticMeshMaterial || source.blending !== NormalBlending) return source;
        let material = this.fadeMaterials.get(source as MeshStaticMaterial);

        if (!material) {
            material = (source as MeshStaticMaterial).clone();
            for (const [name, uniform] of Object.entries((source as MeshStaticMaterial).uniforms))
                if ((uniform.value as any)?.isTexture) material.uniforms[name].value = uniform.value;
            material.transparent = true;
            this.fadeMaterials.set(source as MeshStaticMaterial, material);
        }
        return material;
    }

    protected clearAlphaTexModifier(): void {
        this.texModifierAlpha = -1;
        for (const [mesh, entry] of this.fadeMeshes)
            if (mesh.material === entry.material) mesh.material = entry.source;
        if (this.fadeMeshes.size) this.renderManager.invalidatePawnLighting(this.getParent());
        this.fadeMeshes.clear();
        for (const material of this.fadeMaterials.values()) material.dispose();
        this.fadeMaterials.clear();
        for (const batch of this.batches) {
            const material = batch.material as MeshStaticMaterial;
            if (material.transparent) {
                material.transparent = false;
                material.needsUpdate = true;
            }
        }
    }

    public createSkin(): void {
        const pawn = this.getParent();
        if (!this.meshes.length || !pawn.findComponent("script") || pawn.getUnrealScriptProperty("bCreatedResource")) return;

        // APawn::CreateSkin 0x8b56e4..0x8b57aa; decoded meshes precede this render preparation phase.
        if (pawn.getUnrealScriptProperty("LoadingResourceRef") === 0) {
            pawn.setUnrealScriptProperty("LoadingResourceRef", -1);
            if (this.renderManager.getParent().getComponent("network")?.isInWorld()) {
                this.setActorViewType(EActorViewType_T.EAVT_Spawning);
                this.setAlphaTexModifier(1);
            }
        }
        pawn.setUnrealScriptProperty("bCreatedResource", true);
    }

    protected releaseBatches(): void {
        for (const mesh of this.meshes) this.renderManager.releasePawnParts(mesh as LitSkinnedMesh);
        for (const mesh of this.equipmentMeshes) this.renderManager.releasePawnParts(mesh as LitSkinnedMesh);
        for (const batch of this.batches) {
            batch.release();
            this.renderManager.releaseGeometry(batch.geometry);
        }
        this.batches.length = 0;
    }

    public onEvent(type: string, data: unknown): ComponentEventResult_T<unknown> {
        if (type === SCRIPT_NATIVE_EVENT) {
            const call = data as ScriptNativeCall_T;

            if (call.name.toLowerCase() !== "getrenderboundingsphere") return COMPONENT_EVENT_NOT_HANDLED;
            if (call.context !== this.getParent()) throw new Error(`'${call.context.scriptClassId}' cannot use '${this.getParent().type}' render bounds.`);

            const sphere = this.getPrimitiveRenderSphere();

            return [sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius];
        }

        if (type === PAWN_COLLISION_SIZE_CHANGED_EVENT || type === MESH_SCALE_CHANGED_EVENT) this.invalidateBounds();
        else if (type === MESHES_CHANGED_EVENT) this.setMeshes(data as Mesh[]);
        else if (type === EQUIPMENT_MESHES_CHANGED_EVENT) {
            for (const mesh of this.equipmentMeshes) this.renderManager.releasePawnParts(mesh as LitSkinnedMesh);
            this.equipmentMeshes = data as Mesh[];
            if (this.isAttached()) this.setMeshes(this.meshes); // equipment detaches during a pawn's component clear, possibly after this one
        }
        else return COMPONENT_EVENT_NOT_HANDLED;

        return undefined;
    }

    public updateModelLevels(viewScale: number): boolean {
        const pawn = this.getParent(), hasScript = !!pawn.scriptClassId;
        const scale = !viewScale || !hasScript ? viewScale : viewScale * (pawn.getUnrealScriptProperty("LODBias") as number) * (pawn.getUnrealScriptProperty("DrawScale") as number) * Math.max(...pawn.getUnrealScriptProperty("DrawScale3D") as Vector3Arr);
        let isChanged = false;

        for (const mesh of this.meshes as LitSkinnedMesh[]) {
            if (!mesh.reducedModels) continue;

            const level = scale ? getModelLevel(mesh, scale) : 0;
            const geometry = scale ? this.renderManager.getReducedModel(mesh, Math.min(level + 1, mesh.reducedModels.displayFactors.length - 1)) : mesh.fullGeometry;

            mesh.modelLevel = level;
            if (!geometry || geometry === mesh.geometry) continue;

            this.renderManager.retainGeometry(geometry);
            this.renderManager.releaseGeometry(mesh.geometry);
            mesh.geometry = geometry;
            mesh.skeleton.addGeometry(geometry);
            isChanged = true;
        }
        if (isChanged) this.setMeshes(this.meshes);

        return isChanged;
    }

    protected setMeshes(meshes: Mesh[]): void {
        const alpha = this.texModifierAlpha, wasRendered = Math.fround(GLOBAL_UNIFORMS.globalTimeSeconds.value) - this.lastRenderTime < 0.1;
        this.clearAlphaTexModifier();
        this.texModifierAlpha = alpha;
        const geometries = this.batches.map(batch => batch.geometry);

        for (const geometry of geometries) this.renderManager.retainGeometry(geometry);
        try {
            this.releaseBatches();
            this.meshes = meshes;
            this.batches = createPawnMeshes([...meshes, ...this.equipmentMeshes], this.renderManager.renderer);

            for (const batch of this.batches) {
                this.getParent().add(batch);
                this.renderManager.retainGeometry(batch.geometry);
                if (wasRendered) this.renderManager.joinPawnBatch(batch); // a pawn on screen would miss a frame while its new meshes wait to join the crowd
            }
            if (wasRendered)
                for (const mesh of [...meshes, ...this.equipmentMeshes])
                    if ((mesh as LitSkinnedMesh).isLitSkinnedMesh && mesh.layers.mask !== 0) this.renderManager.joinPawnParts(mesh as LitSkinnedMesh);
        } finally {
            for (const geometry of geometries) this.renderManager.releaseGeometry(geometry);
        }

        for (const mesh of [...meshes, ...this.equipmentMeshes, ...this.batches]) {
            if ((mesh as LitSkinnedMesh).isLitSkinnedMesh) (mesh as LitSkinnedMesh).actorRenderable = this;

            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            const skins = (mesh as any).skinMaterials as Record<number, Material>;
            for (const material of skins ? materials.concat(Object.values(skins)) : materials) {
                const mat = material as MeshStaticMaterial;
                if (!mat?.isStaticMeshMaterial) continue;
                if ((mesh as LitSkinnedMesh).isLitSkinnedMesh && !(mesh as PawnMesh).isPawnMesh && !mat.uniforms.pawnSkinAtlasOffset) {
                    mat.defines.USE_PAWN_SKIN_ATLAS = "";
                    mat.uniforms.pawnSkinAtlasOffset = { value: -1 };
                    mat.needsUpdate = true;
                }
                if ("USE_TEX_MODIFIER" in mat.defines) continue;

                mat.defines.USE_TEX_MODIFIER = "";
                if (mat.transparent) {
                    if (mat.blending === CustomBlending && mat.blendSrc !== SrcAlphaFactor)
                        mat.defines.PAWN_FADE_NEUTRAL = mat.blendSrc === DstColorFactor ? "0.5" : "0.0";
                    else mat.defines.USE_PAWN_ALPHA_BLEND = "";
                }
                mat.needsUpdate = true;
            }

            mesh.onBeforeRender = (_renderer, scene, _camera, _geometry, material) => {
                if ((mesh as PawnMesh).isPawnMesh) (mesh as PawnMesh).updateBatch(_camera);
                const uniforms = (material as any).uniforms;

                if (uniforms && uniforms.texModifierAlpha) {
                    const alpha = scene === this.renderManager.scene ? this.texModifierAlpha : -1;
                    if (uniforms.texModifierAlpha.value !== alpha) {
                        uniforms.texModifierAlpha.value = alpha;
                        (material as any).uniformsNeedUpdate = true;
                    }
                }

                if (uniforms && uniforms.texModifierColor && !uniforms.texModifierColor.value.equals(this.texModifierColor)) {
                    uniforms.texModifierColor.value.copy(this.texModifierColor);
                    (material as any).uniformsNeedUpdate = true;
                }

                if (scene === this.renderManager.scene) this.markRendered();
            };
            mesh.onAfterRender = (_renderer, _scene, _camera, _geometry, material) => {
                const uniforms = (material as any).uniforms;

                if (uniforms && uniforms.texModifierAlpha && uniforms.texModifierAlpha.value !== -1) {
                    uniforms.texModifierAlpha.value = -1;
                    (material as any).uniformsNeedUpdate = true;
                }

                if (uniforms && uniforms.texModifierColor && !uniforms.texModifierColor.value.equals(tmpWhite)) {
                    uniforms.texModifierColor.value.copy(tmpWhite);
                    (material as any).uniformsNeedUpdate = true;
                }
            };
            this.meshRenderCallbacks.set(mesh, { before: mesh.onBeforeRender, after: mesh.onAfterRender });
        }

        this.invalidateBounds();
        this.renderManager.invalidatePawnLighting(this.getParent());
    }

    protected invalidateBounds(): void {
        this.boundsNeedUpdate = true;
    }

    protected updateBounds(): void {
        const parent = this.getParent();

        parent.updateWorldMatrix(true, false);
        if (!this.boundsNeedUpdate && this.boundsMatrix.equals(parent.matrixWorld)) return;

        this.boundsNeedUpdate = false;
        this.boundsMatrix.copy(parent.matrixWorld);
        this.worldBox.makeEmpty();
        tmpSphereBox.makeEmpty();

        if (!this.meshes.length) {
            this.worldBox.copy(parent.getCollisionPrimitive().bounds);
            this.worldBox.getBoundingSphere(this.worldSphere);
            return;
        }

        const mesh = this.meshes[0] as LitSkinnedMesh;

        mesh.updateMatrix();
        tmpMatrix.multiplyMatrices(parent.matrixWorld, tmpOrigin.makeRotationZ(HALF_PI)).multiply(mesh.matrix);
        if (mesh.isLitSkinnedMesh) tmpMatrix.multiply(tmpOrigin.makeTranslation(-mesh.meshOrigin.x, -mesh.meshOrigin.y, -mesh.meshOrigin.z));

        // FDynamicActor::Update 0x8e7c75..0x8e7fad uses the primary MeshToWorld for all pawn parts.
        const scale = tmpMatrix.getMaxScaleOnAxis();

        for (const part of this.meshes) {
            if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
            if (!part.geometry.boundingSphere) part.geometry.computeBoundingSphere();

            this.worldBox.union(transformBox(part.geometry.boundingBox, tmpMatrix.elements, tmpBox));
            tmpSphere.center.copy(part.geometry.boundingSphere.center).applyMatrix4(tmpMatrix);
            tmpSphere.radius = part.geometry.boundingSphere.radius * scale;
            tmpSphereBox.expandByPoint(tmpVec.copy(tmpSphere.center).addScalar(-tmpSphere.radius));
            tmpSphereBox.expandByPoint(tmpVec.copy(tmpSphere.center).addScalar(tmpSphere.radius));
        }

        tmpSphereBox.getCenter(this.worldSphere.center);
        tmpSphereBox.getSize(tmpVec);
        this.worldSphere.radius = Math.max(tmpVec.x, tmpVec.y, tmpVec.z) * 0.5;
    }

    public getRenderSphere(): Sphere {
        this.updateBounds();
        return this.worldSphere;
    }

    public getPrimitiveRenderSphere(): Sphere {
        const parent = this.getParent();
        const mesh = this.meshes[0] as LitSkinnedMesh;

        if (!mesh || !mesh.isLitSkinnedMesh) throw new Error(`Native render bounds without a skeletal mesh are not implemented for '${parent.scriptClassId}'.`);
        if (!mesh.geometry.boundingSphere) throw new Error(`'${mesh.name}' has no decoded primitive sphere.`);

        parent.updateWorldMatrix(true, false);
        mesh.updateMatrix();
        tmpMatrix.multiplyMatrices(parent.matrixWorld, tmpOrigin.makeRotationZ(HALF_PI)).multiply(mesh.matrix).multiply(tmpOrigin.makeTranslation(-mesh.meshOrigin.x, -mesh.meshOrigin.y, -mesh.meshOrigin.z));

        const e = tmpMatrix.elements;

        // Core.dll FSphere::TransformBy 0x101145a0..0x10114748 stores each squared basis length before FSQRT.
        for (let i = 0; i < 16; i++) e[i] = Math.fround(e[i]);
        const scaleSquared = Math.max(Math.fround(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]), Math.fround(e[4] * e[4] + e[5] * e[5] + e[6] * e[6]), Math.fround(e[8] * e[8] + e[9] * e[9] + e[10] * e[10]));
        const center = this.primitiveSphere.center.copy(mesh.geometry.boundingSphere.center).applyMatrix4(tmpMatrix);

        center.set(Math.fround(center.x), Math.fround(center.y), Math.fround(center.z));
        this.primitiveSphere.radius = Math.fround(mesh.geometry.boundingSphere.radius * Math.sqrt(scaleSquared));
        return this.primitiveSphere;
    }

    public getLightingSphere(): Sphere {
        this.lightingSphere.copy(this.getRenderSphere());
        if (!this.meshes.length || !(this.meshes[0] as LitSkinnedMesh).isLitSkinnedMesh) return this.lightingSphere;

        const parent = this.getParent();

        // USubSkeletalMeshInstance::Render 0x959b1e..0x959cd5 offsets only the lighting sphere by the animated root.
        parent.getBoneWorldPosition(0, tmpVec);
        tmpActorCenter.set(0, 0, parent.getCollisionHeight()).applyMatrix4(parent.matrixWorld);
        this.lightingSphere.center.add(tmpVec.sub(tmpActorCenter));

        return this.lightingSphere;
    }

    public getRenderBox(): Box3 {
        this.updateBounds();
        return this.worldBox;
    }

    public updateLightingMovement(): boolean {
        const moving = this.getParent().getComponent<PawnMovementComponent>("pawnMovement").getVelocity().lengthSq() > 0;

        if (moving && !this.sunlightMoving) this.sunlightPending = true;
        this.sunlightMoving = moving;
        return moving;
    }

    public isSunlightVisible(sector: SectorObject, position: Vector3, viewTarget: Object3D, currentTime: number): boolean {
        const pawn = this.getParent();
        if (!pawn.getUnrealScriptProperty("bUnlitCheck")) return true;

        if (this.sunlightSector !== sector) {
            if (this.sunlightSector) pawn.setUnrealScriptProperty("bCulledSunlight", false);
            this.sunlightSector = sector;
            this.sunlightTraceTime = -Infinity;
            this.sunlightVisible = this.lastSunlightVisible = false;
        }

        const moving = this.updateLightingMovement();
        const startedMoving = this.sunlightPending;
        this.sunlightPending = false;

        if (!startedMoving && this.sunlightTraceTime !== -Infinity) {
            let nextTrace = this.sunlightTraceTime + SUNLIGHT_UPDATE_TIME;
            if (moving && pawn !== this.renderManager.player)
                nextTrace -= (this.sunlightTraceTime + this.sunlightPhase) % SUNLIGHT_UPDATE_TIME;

            if (currentTime < nextTrace) return this.sunlightVisible || this.lastSunlightVisible;
        }

        // GetRelevantLights 0x9191bb..0x91949b retains bCulledSunlight while velocity is zero.
        let culled = !!pawn.getUnrealScriptProperty("bCulledSunlight");
        if (moving || startedMoving) { // A short move can end before the queued lighting update.
            culled = this.ambientZone.leaves.some(index => !sector.bspZones[sector.bspLeaves[index].zone].zoneInfo.isSunAffected);
            const sun = sector.getSunLight();
            if (!culled && sun) {
                viewTarget.getWorldPosition(tmpViewPosition);
                const dx = position.x - tmpViewPosition.x, dy = position.y - tmpViewPosition.y;
                if (dx * dx + dy * dy <= SUNLIGHT_CHECK_DISTANCE_SQ) {
                    tmpSunlightTrace.location.copy(position).z += pawn.getCollisionHeight();
                    tmpSunlightTrace.delta.copy(sun.lightDirection).multiplyScalar(-65536);
                    tmpSunlightTrace.sourceActor = pawn;
                    try {
                        culled = !!this.renderManager.getPhysicsManager().singleLineCheck(tmpSunlightTrace);
                    } finally {
                        tmpSunlightTrace.sourceActor = null;
                    }
                }
            }
            pawn.setUnrealScriptProperty("bCulledSunlight", culled);
        }

        this.sunlightTraceTime = currentTime;
        this.lastSunlightVisible = this.sunlightVisible;
        this.sunlightVisible = !culled;
        return this.sunlightVisible || this.lastSunlightVisible;
    }

    public getAmbientZone(sector: SectorObject) {
        const bounds = this.getRenderBox();

        if (this.ambientSector === sector && this.predictedBox.containsBox(bounds)) return this.ambientZone;

        const parent = this.getParent();
        const zone = this.ambientZone;

        this.ambientSector = sector;
        this.predictedBox.copy(bounds);
        // AActor::UpdateRenderData 0x7cfdac..0x7cfdf5 retains leaves until the render box leaves this margin.
        if (parent.getComponent<PawnMovementComponent>("pawnMovement").getPhysicsMode() !== "none") this.predictedBox.expandByScalar(128);

        sector.boxLeafIndices(this.predictedBox, zone.leaves, (parent.getUnrealScriptProperty("ForcedRegionTag") as string) ?? "None", parent.getUnrealScriptProperty("ForcedRegion") as number);
        zone.isSunAffected = false;
        zone.ambient.fill(0);
        zone.permeatingLights.length = 0;

        for (const index of zone.leaves) {
            const leaf = sector.bspLeaves[index], info = sector.bspZones[leaf.zone].zoneInfo;

            for (const name of leaf.permeatingLights) if (!zone.permeatingLights.includes(name)) zone.permeatingLights.push(name);

            zone.isSunAffected = zone.isSunAffected || info.isSunAffected;
            if (info.ambient)
                for (let i = 0; i < 3; i++) zone.ambient[i] = Math.max(zone.ambient[i], info.ambient[i]);
        }

        zone.version++;
        parent.setUnrealScriptProperty("bSunAffect", zone.isSunAffected);
        return zone;
    }
}

export default PawnRenderableComponent;
