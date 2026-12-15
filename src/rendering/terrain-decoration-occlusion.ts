import { Box3, Frustum, Matrix4, Mesh, Vector4, WebGLCoordinateSystem } from "three";
import type { BufferAttribute, BufferGeometry, Camera, Material, Object3D, Scene, WebGLRenderer, WebGLRenderTarget } from "three";
import type { RenderItem, WebGLRenderList } from "three/src/renderers/webgl/WebGLRenderLists.js";
import type TerrainDecoration from "../objects/terrain-decoration";

type Query_T = { bounds: Box3, tested: Box3, proxy: Mesh, query: WebGLQuery, hidden: boolean };

const tmpMatrix = new Matrix4(), tmpViewport = new Vector4(), identity = new Matrix4();
const QUERY_BUDGET = 24;

function isTerrainDepth(item: RenderItem): boolean {
    const object = item.object as Object3D & { isTerrain?: boolean, isTerrainBatch?: boolean };
    const material = item.material as Material & { isTerrainMaterial?: boolean };
    return (object.isTerrain || object.isTerrainBatch) && material.isTerrainMaterial && material.visible &&
        !material.transparent && material.depthTest && material.depthWrite && !material.stencilWrite && !material.clippingPlanes?.length;
}

function getDecoration(item: RenderItem): TerrainDecoration {
    const object = item.object as TerrainDecoration;
    if (object.isTerrainDecoration && !object.forceRender && object.fadeoutScale > 1 && object.terrainSegment &&
        object.count > 0 && object.matrixWorld.equals(identity)) return object;
    return null;
}

export class TerrainDecorationOcclusion {
    public pending = false;
    protected readonly gl: WebGL2RenderingContext;
    protected readonly records = new Map<string, Query_T>();
    protected readonly frustum = new Frustum();
    protected readonly view = new Matrix4();
    protected readonly projection = new Matrix4();
    protected readonly viewport = new Vector4();
    protected readonly terrain: RenderItem[] = [];
    protected readonly opaque: RenderItem[] = [];
    protected readonly depth: unknown[] = [];
    protected readonly previousDepth: unknown[] = [];
    protected camera: Camera = null;
    protected target: WebGLRenderTarget = null;
    protected samples = 0;
    protected layers = 0;
    protected stableFrames = 0;
    protected readonly proxies: Mesh[] = [];
    protected contextRestored = () => {
        for (const record of this.records.values()) record.query = null;
        this.invalidate();
    };

    public constructor(protected readonly renderer: WebGLRenderer, public readonly scene: Scene, protected readonly geometry: BufferGeometry, protected readonly material: Material) {
        this.gl = renderer.getContext() as WebGL2RenderingContext;
        renderer.domElement.addEventListener("webglcontextrestored", this.contextRestored);
    }

    protected reset(record: Query_T): void {
        if (record.query) this.gl.deleteQuery(record.query);
        record.query = null;
        record.tested.makeEmpty();
        record.hidden = false;
    }

    public invalidate(): void {
        this.end();
        for (const record of this.records.values()) {
            this.reset(record);
            record.proxy.removeFromParent();
        }
        this.records.clear();
        this.depth.length = this.previousDepth.length = 0;
        this.stableFrames = 0;
        this.pending = false;
    }

    public begin(camera: Camera, enabled: boolean): void {
        this.camera = null;
        const target = this.renderer.getRenderTarget();
        if (!enabled || this.renderer.clippingPlanes.length || this.renderer.getScissorTest() || target?.scissorTest || this.gl.isContextLost()) {
            if (this.stableFrames) this.invalidate();
            return;
        }

        const samples = target ? target.samples : 0;
        this.renderer.getCurrentViewport(tmpViewport);
        if (!this.view.equals(camera.matrixWorldInverse) || !this.projection.equals(camera.projectionMatrix) ||
            !this.viewport.equals(tmpViewport) || this.target !== target || this.samples !== samples || this.layers !== camera.layers.mask) {
            if (this.stableFrames) this.invalidate();
            this.view.copy(camera.matrixWorldInverse);
            this.projection.copy(camera.projectionMatrix);
            this.viewport.copy(tmpViewport);
            this.target = target;
            this.samples = samples;
            this.layers = camera.layers.mask;
            this.frustum.setFromProjectionMatrix(tmpMatrix.multiplyMatrices(this.projection, this.view), WebGLCoordinateSystem, camera.reversedDepth);
        }

        if (++this.stableFrames >= 3) this.camera = camera;
        this.pending = this.stableFrames < 3;
    }

    protected getRecord(segment: string): Query_T {
        let record = this.records.get(segment);
        if (record) return record;

        const proxy = new Mesh(this.geometry, this.material);
        proxy.frustumCulled = false;
        proxy.visible = false;
        proxy.layers.enableAll();
        this.scene.add(proxy);
        record = { bounds: new Box3(), tested: new Box3(), proxy, query: null, hidden: false };
        let drawCount: number;
        proxy.onBeforeRender = () => {
            record.query = this.gl.createQuery();
            if (!record.query) return;
            drawCount = this.renderer.info.render.calls;
            this.gl.beginQuery(this.gl.ANY_SAMPLES_PASSED_CONSERVATIVE, record.query);
        };
        proxy.onAfterRender = () => {
            if (!record.query) return;
            this.gl.endQuery(this.gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
            if (drawCount === this.renderer.info.render.calls) this.reset(record);
            else record.tested.copy(record.bounds);
        };
        this.records.set(segment, record);
        return record;
    }

    public prepare(list: WebGLRenderList, isOccluder: (item: RenderItem) => boolean): RenderItem {
        if (!this.camera || !this.camera.matrixWorldInverse.equals(this.view) || !this.camera.projectionMatrix.equals(this.projection)) return null;

        const depth = this.depth, terrain = this.terrain;
        for (const item of list.opaque) {
            if (!isTerrainDepth(item) || !isOccluder(item)) continue;
            const { object, material, geometry } = item, group = item.group as unknown as THREE.GeometryGroup;
            const position = geometry.getAttribute("position") as BufferAttribute, fade = geometry.getAttribute("sectorFade") as BufferAttribute, index = geometry.index;
            terrain.push(item);
            depth.push(object, material, material.version, material.depthFunc, material.side, material.polygonOffset,
                material.polygonOffsetFactor, material.polygonOffsetUnits, geometry, position, position.version, fade, fade?.version,
                index, index?.version, geometry.drawRange.start, geometry.drawRange.count, group?.start, group?.count, group?.materialIndex,
                ...object.matrixWorld.elements);
        }

        const previous = this.previousDepth;
        if (depth.length !== previous.length || depth.some((value, i) => value !== previous[i])) {
            const hadDepth = previous.length > 0;
            for (const record of this.records.values()) this.reset(record);
            previous.length = 0;
            for (const value of depth) previous.push(value);
            if (hadDepth) {
                this.stableFrames = 1;
                this.pending = true;
                depth.length = terrain.length = 0;
                return null;
            }
        }
        depth.length = 0;
        if (!terrain.length) return null;

        const lists = [list.opaque, list.transmissive, list.transparent];
        for (const record of this.records.values()) record.bounds.makeEmpty();
        for (const items of lists) for (const item of items) {
            const decoration = getDecoration(item);
            if (decoration) this.getRecord(decoration.terrainSegment).bounds.union(decoration.bounds);
        }

        let budget = QUERY_BUDGET;
        for (const [segment, record] of this.records) {
            const { bounds, proxy } = record;
            proxy.visible = false;
            if (bounds.isEmpty()) {
                this.reset(record);
                proxy.removeFromParent();
                this.records.delete(segment);
                continue;
            }
            bounds.expandByScalar(1);
            if (!bounds.equals(record.tested)) this.reset(record);
            if (record.query && this.gl.getQueryParameter(record.query, this.gl.QUERY_RESULT_AVAILABLE)) {
                record.hidden = !this.gl.getQueryParameter(record.query, this.gl.QUERY_RESULT);
                this.gl.deleteQuery(record.query);
                record.query = null;
            }
            if (record.query) this.pending = true;
            if (!budget || record.query || !record.tested.isEmpty() || !this.frustum.intersectsBox(bounds) ||
                bounds.containsPoint(this.camera.position) || bounds.intersectsPlane(this.frustum.planes[5])) continue;
            bounds.getCenter(proxy.position);
            bounds.getSize(proxy.scale);
            proxy.visible = true;
            this.proxies.push(proxy);
            budget--;
        }

        for (const items of lists) {
            let count = 0;
            for (const item of items) {
                const decoration = getDecoration(item);
                if (!decoration || !this.records.get(decoration.terrainSegment)?.hidden) items[count++] = item;
            }
            items.length = count;
        }

        if (budget === QUERY_BUDGET) {
            terrain.length = 0;
            return null;
        }

        this.pending = true;
        const opaque = this.opaque;
        for (const item of list.opaque) if (!isTerrainDepth(item) || !isOccluder(item)) opaque.push(item);
        let count = 0;
        for (const item of terrain) list.opaque[count++] = item;
        const last = terrain[terrain.length - 1];
        for (const item of opaque) list.opaque[count++] = item;
        terrain.length = opaque.length = 0;
        return last;
    }

    public end(): void {
        for (const proxy of this.proxies) proxy.visible = false;
        this.proxies.length = 0;
        this.camera = null;
    }

    public dispose(): void {
        this.invalidate();
        this.renderer.domElement.removeEventListener("webglcontextrestored", this.contextRestored);
    }
}

export default TerrainDecorationOcclusion;
