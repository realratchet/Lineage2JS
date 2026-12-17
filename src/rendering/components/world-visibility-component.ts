import type { BufferGeometry, Camera, Material, Object3D, Scene, WebGLRenderer } from "three";
import type { RenderItem, WebGLRenderList } from "three/src/renderers/webgl/WebGLRenderLists.js";
import type { SectorObject } from "../../objects/zone-object";
import BatchAngleVisibility from "../batch-angle-visibility";
import type MeshBounds from "../mesh-bounds";
import PortalVisibility from "../portal-visibility";
import SectorOcclusion from "../sector-occlusion";

export class WorldVisibilityComponent {
    protected readonly portalVisibility: PortalVisibility;
    protected readonly batchAngleVisibility: BatchAngleVisibility;
    protected readonly sectorOcclusion: SectorOcclusion;

    public constructor(renderer: WebGLRenderer, meshBounds: MeshBounds) {

        this.portalVisibility = new PortalVisibility(meshBounds);
        this.batchAngleVisibility = new BatchAngleVisibility(meshBounds);
        this.sectorOcclusion = new SectorOcclusion(renderer, meshBounds);
    }

    public setPortalCulling(enabled: boolean): void {
        if (this.portalVisibility.enabled === enabled) return;
        this.portalVisibility.enabled = enabled;
        this.sectorOcclusion.invalidate();
    }

    public setSectorOcclusionCulling(enabled: boolean): void {
        this.sectorOcclusion.enabled = enabled;
        this.sectorOcclusion.invalidate();
    }

    public setBatchAngleCulling(degrees: number): void {
        if (this.batchAngleVisibility.angle === degrees) return;
        this.batchAngleVisibility.setAngle(degrees);
        this.sectorOcclusion.invalidate();
    }

    public hasExteriorView(camera: Camera, sector: SectorObject): boolean {
        return !this.portalVisibility.prepare(camera, sector) || this.portalVisibility.hasExteriorView();
    }

    public hasSkyView(camera: Camera, sector: SectorObject): boolean { // C4 0x1064bd72: only a PF_FakeBackdrop surface in view queues the sky scene
        return !this.portalVisibility.prepare(camera, sector) || this.portalVisibility.hasSkyView();
    }

    public needsFiltering(): boolean { return this.portalVisibility.enabled || this.batchAngleVisibility.angle > 0; }

    public filter(list: WebGLRenderList, camera: Camera, sector: SectorObject): void {
        const portals = this.portalVisibility, batchAngle = this.batchAngleVisibility;
        if (portals.prepare(camera, sector)) {
            portals.filter(list.opaque, sector);
            portals.filter(list.transmissive, sector);
            portals.filter(list.transparent, sector);
        }
        if (batchAngle.prepare(camera)) {
            batchAngle.filter(list.opaque, camera);
            batchAngle.filter(list.transmissive, camera);
            batchAngle.filter(list.transparent, camera);
        }
    }

    public addSector(sector: SectorObject): void { this.sectorOcclusion.add(sector); }
    public removeSector(sector: SectorObject): void { this.sectorOcclusion.remove(sector); }

    public begin(camera: Camera, cullingCamera: Camera, sector: SectorObject, decorationEnabled: boolean): void {
        this.sectorOcclusion.begin(camera, cullingCamera, sector, decorationEnabled);
    }

    public invalidateTerrainDecorations(): void { this.sectorOcclusion.terrainDecoration.invalidate(); }
    public get terrainDecorationsPending(): boolean { return this.sectorOcclusion.terrainDecoration.pending; }
    public prepareDecorations(list: WebGLRenderList): void { this.sectorOcclusion.prepareDecorations(list); }

    public sort(items: RenderItem[]): void { this.sectorOcclusion.sort(items); }

    public afterRender(camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Object3D, group: THREE.GeometryGroup): void {
        this.sectorOcclusion.afterRender(camera, scene, geometry, material, object, group);
    }

    public end(): void { this.sectorOcclusion.end(); }
    public dispose(): void { this.sectorOcclusion.dispose(); }
}

export default WorldVisibilityComponent;
