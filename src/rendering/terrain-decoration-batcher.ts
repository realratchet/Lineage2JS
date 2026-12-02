import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, MeshBasicMaterial, Scene, StreamDrawUsage, type BufferGeometry, type Camera, type Material, type WebGLRenderer } from "three";
import type { RenderItem } from "three/src/renderers/webgl/WebGLRenderLists.js";
import type TerrainDecoration from "../objects/terrain-decoration";
import type { TerrainDecorationGroup_T } from "../objects/terrain-decoration";
import type ProjectorComponent from "./components/projector-component";

function compatible(first: RenderItem, item: RenderItem): boolean {
    const a = first.object as TerrainDecoration, b = item.object as TerrainDecoration;
    if (!b.isTerrainDecoration || !b.count || first.material !== item.material || a.sourceGeometry !== b.sourceGeometry ||
        !a.matrixWorld.equals(b.matrixWorld) || a.forceRender !== b.forceRender) return false;

    if (!a.forceRender && (a.fadeoutRadius[0] !== b.fadeoutRadius[0] || a.fadeoutRadius[1] !== b.fadeoutRadius[1])) return false;

    const ga = first.geometry, gb = item.geometry;
    if (ga.drawRange.start !== gb.drawRange.start || ga.drawRange.count !== gb.drawRange.count) return false;

    const pa = first.group as unknown as TerrainDecorationGroup_T, pb = item.group as unknown as TerrainDecorationGroup_T;
    return (pa?.start ?? 0) === (pb?.start ?? 0) && (pa?.count ?? Infinity) === (pb?.count ?? Infinity) &&
        (pa?.decorationNear ?? 0) === (pb?.decorationNear ?? 0) && (pa?.decorationFar ?? Infinity) === (pb?.decorationFar ?? Infinity);
}

class TerrainDecorationBatch extends InstancedMesh<InstancedBufferGeometry, MeshBasicMaterial> {
    public readonly sources: TerrainDecoration[] = [];
    protected readonly versions: number[] = [];
    protected readonly colors: InstancedBufferAttribute;
    protected readonly arrItems: RenderItem[] = [];
    protected itemCount = 0;
    public frame = 0;

    public constructor(public readonly sourceGeometry: BufferGeometry, public readonly capacity: number, material: MeshBasicMaterial) {
        const geometry = new InstancedBufferGeometry();
        geometry.setIndex(sourceGeometry.index && sourceGeometry.index.clone());
        for (const name of Object.keys(sourceGeometry.attributes))
            if (name !== "colorInstance") geometry.setAttribute(name, sourceGeometry.getAttribute(name).clone());
        const colors = new InstancedBufferAttribute(new Uint8Array(capacity * 3), 3, true).setUsage(StreamDrawUsage);
        geometry.setAttribute("colorInstance", colors);
        super(geometry, material, capacity);

        this.colors = colors;
        this.instanceMatrix.setUsage(StreamDrawUsage);
        this.frustumCulled = false;
        this.matrixAutoUpdate = this.matrixWorldAutoUpdate = false;
    }

    public onBeforeRender(renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, material: Material, group: unknown): void {
        this.sources[0].onBeforeRender(renderer, scene, camera, geometry, material, group);
    }

    public matches(items: RenderItem[], start: number, end: number): boolean {
        if (this.sources.length !== end - start) return false;
        for (let i = start; i < end; i++) if (this.sources[i - start] !== items[i].object) return false;
        return true;
    }

    protected updateInstances(items: RenderItem[], start: number, end: number, renderer: WebGLRenderer): void {
        let offset = 0, dirtyStart = Infinity, dirtyEnd = 0;
        for (let i = start; i < end; i++) {
            const item = items[i], decoration = item.object as TerrainDecoration, count = decoration.count;
            const matrix = decoration.instanceMatrix, color = item.geometry.getAttribute("colorInstance") as InstancedBufferAttribute;
            const slot = i - start, v = slot * 4;
            if (this.sources[slot] !== decoration || this.versions[v] !== matrix.version || this.versions[v + 1] !== color.version ||
                this.versions[v + 2] !== count || this.versions[v + 3] !== offset) {
                const matrixCount = count * 16, colorCount = count * 3;
                this.instanceMatrix.array.set(matrixCount === matrix.array.length ? matrix.array : matrix.array.subarray(0, matrixCount), offset * 16);
                this.colors.array.set(colorCount === color.array.length ? color.array : color.array.subarray(0, colorCount), offset * 3);
                this.sources[slot] = decoration;
                this.versions[v] = matrix.version;
                this.versions[v + 1] = color.version;
                this.versions[v + 2] = count;
                this.versions[v + 3] = offset;
                dirtyStart = Math.min(dirtyStart, offset);
                dirtyEnd = offset + count;
            }
            offset += count;
        }
        this.sources.length = end - start;
        this.count = offset;
        if (dirtyEnd) {
            this.instanceMatrix.clearUpdateRanges();
            this.instanceMatrix.addUpdateRange(dirtyStart * 16, (dirtyEnd - dirtyStart) * 16);
            this.instanceMatrix.needsUpdate = true;
            this.colors.clearUpdateRanges();
            this.colors.addUpdateRange(dirtyStart * 3, (dirtyEnd - dirtyStart) * 3);
            this.colors.needsUpdate = true;
            (renderer as any).uploadGeometry(this);
        }
    }

    public write(items: RenderItem[], start: number, end: number, camera: Camera, frame: number, renderer: WebGLRenderer): RenderItem {
        const first = items[start];
        if (this.frame !== frame) {
            this.updateInstances(items, start, end, renderer);
            this.frame = frame;
            this.layers.mask = camera.layers.mask;
            this.matrixWorld.copy(first.object.matrixWorld);
            this.geometry.setDrawRange(first.geometry.drawRange.start, first.geometry.drawRange.count);
            this.itemCount = 0;
        }

        const output = this.arrItems[this.itemCount] || (this.arrItems[this.itemCount] = {} as RenderItem);
        this.itemCount++;
        Object.assign(output, first);
        output.object = this;
        output.geometry = this.geometry;
        return output;
    }

    public dispose(): void {
        this.geometry.dispose();
        super.dispose();
    }
}

export class TerrainDecorationBatcher {
    protected readonly material = new MeshBasicMaterial({ visible: false });
    protected readonly batches: TerrainDecorationBatch[] = [];
    protected frame = 0;

    public constructor(protected readonly projectors: ProjectorComponent) {}

    protected mergeList(items: RenderItem[], camera: Camera, renderer: WebGLRenderer): void {
        let read = 0, write = 0;
        while (read < items.length) {
            const start = read, first = items[read++], object = first.object as TerrainDecoration, material = first.material;
            if (!object.isTerrainDecoration || !object.count || material.clippingPlanes?.length || material.stencilWrite ||
                material.polygonOffset || (material as any).refractionMask || material.transparent && material.side === DoubleSide && !material.forceSinglePass) {
                items[write++] = first;
                continue;
            }

            let count = object.count;
            while (read < items.length && compatible(first, items[read]))
                count += (items[read++].object as TerrainDecoration).count;
            if (read - start === 1) {
                items[write++] = first;
                continue;
            }
            if (this.projectors.hasShadowReceiver(first)) {
                for (let i = start; i < read; i++) items[write++] = items[i];
                continue;
            }

            let batch: TerrainDecorationBatch = null, unused: TerrainDecorationBatch = null;
            for (const candidate of this.batches) {
                if (candidate.sourceGeometry !== object.sourceGeometry || candidate.capacity < count) continue;

                if (candidate.frame !== this.frame && (!unused || candidate.sources[0] === object)) unused = candidate;
                if (!candidate.matches(items, start, read)) continue;
                if (candidate.frame === this.frame &&
                    (candidate.geometry.drawRange.start !== first.geometry.drawRange.start || candidate.geometry.drawRange.count !== first.geometry.drawRange.count)) continue;

                batch = candidate;
                break;
            }
            if (!batch) batch = unused;
            if (!batch) {
                batch = new TerrainDecorationBatch(object.sourceGeometry, Math.pow(2, Math.ceil(Math.log2(count))), this.material);
                this.batches.push(batch);
            }
            items[write++] = batch.write(items, start, read, camera, this.frame, renderer);
        }
        items.length = write;
    }

    public merge(opaque: RenderItem[], transparent: RenderItem[], renderer: WebGLRenderer, camera: Camera): void {
        this.frame++;
        this.mergeList(opaque, camera, renderer);
        this.mergeList(transparent, camera, renderer);

        for (let i = this.batches.length - 1; i >= 0; i--) {
            const batch = this.batches[i];
            if (this.frame - batch.frame <= 300) continue;

            batch.dispose();
            this.batches.splice(i, 1);
        }
    }

    public clear(): void {
        for (const batch of this.batches) batch.dispose();
        this.batches.length = 0;
    }

    public dispose(): void {
        this.clear();
        this.material.dispose();
    }
}

export default TerrainDecorationBatcher;
