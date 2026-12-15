import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, MeshBasicMaterial, Scene, StreamDrawUsage, type BufferGeometry, type Camera, type Material, type WebGLRenderer } from "three";
import type { RenderItem } from "three/src/renderers/webgl/WebGLRenderLists.js";
import type TerrainDecoration from "../objects/terrain-decoration";
import type { TerrainDecorationGroup_T } from "../objects/terrain-decoration";
import type ProjectorComponent from "./components/projector-component";

function compatible(first: RenderItem, item: RenderItem): boolean {
    const a = first.object as TerrainDecoration, b = item.object as TerrainDecoration;
    if (!b.isTerrainDecoration || !b.count || first.material !== item.material || a.sourceGeometry !== b.sourceGeometry ||
        !a.matrixWorld.equals(b.matrixWorld) || a.forceRender !== b.forceRender || !!a.windRotation !== !!b.windRotation || a.getWindPage() !== b.getWindPage()) return false;

    if (!a.forceRender && (a.fadeoutScale !== b.fadeoutScale || a.fadeoutRadius[0] !== b.fadeoutRadius[0] || a.fadeoutRadius[1] !== b.fadeoutRadius[1])) return false;

    const ga = first.geometry, gb = item.geometry;
    if (ga.drawRange.start !== gb.drawRange.start || ga.drawRange.count !== gb.drawRange.count) return false;

    const pa = first.group as unknown as TerrainDecorationGroup_T, pb = item.group as unknown as TerrainDecorationGroup_T;
    return (pa?.start ?? 0) === (pb?.start ?? 0) && (pa?.count ?? Infinity) === (pb?.count ?? Infinity) &&
        (pa?.decorationNear ?? 0) === (pb?.decorationNear ?? 0) && (pa?.decorationFar ?? Infinity) === (pb?.decorationFar ?? Infinity);
}

class TerrainDecorationBatch extends InstancedMesh<InstancedBufferGeometry, MeshBasicMaterial> {
    public readonly sources: TerrainDecoration[] = [];
    protected readonly versions: number[] = [];
    protected readonly arrAttributes: InstancedBufferAttribute[];
    protected readonly arrItems: RenderItem[] = [];
    protected itemCount = 0;
    public frame = 0;

    public constructor(public readonly sourceGeometry: BufferGeometry, public readonly capacity: number, public readonly hasWind: boolean, material: MeshBasicMaterial) {
        const geometry = new InstancedBufferGeometry();
        geometry.setIndex(sourceGeometry.index && sourceGeometry.index.clone());
        for (const name of Object.keys(sourceGeometry.attributes))
            if (name !== "colorInstance") geometry.setAttribute(name, sourceGeometry.getAttribute(name).clone());
        const colors = new InstancedBufferAttribute(new Uint8Array(capacity * 3), 3, true).setUsage(StreamDrawUsage);
        geometry.setAttribute("colorInstance", colors);
        const wind = hasWind ? new InstancedBufferAttribute(new Int16Array(capacity * 4), 4).setUsage(StreamDrawUsage) : null;
        if (wind) geometry.setAttribute("decorationWind", wind);
        super(geometry, material, capacity);

        this.instanceMatrix.setUsage(StreamDrawUsage);
        this.arrAttributes = wind ? [this.instanceMatrix, colors, wind] : [this.instanceMatrix, colors];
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
        let count = 0, dirty = false;
        for (let a = 0; a < this.arrAttributes.length; a++) {
            const target = this.arrAttributes[a], size = target.itemSize;
            let offset = 0, dirtyStart = Infinity, dirtyEnd = 0;
            for (let i = start; i < end; i++) {
                const item = items[i], decoration = item.object as TerrainDecoration, count = decoration.count;
                const source = a === 0 ? decoration.instanceMatrix : a === 1 ? item.geometry.getAttribute("colorInstance") as InstancedBufferAttribute : decoration.windRotation;
                const slot = i - start, v = slot * 5;

                if (this.sources[slot] !== decoration || this.versions[v + a] !== source.version ||
                    this.versions[v + 3] !== count || this.versions[v + 4] !== offset) {
                    const length = count * size;
                    target.array.set(length === source.array.length ? source.array : source.array.subarray(0, length), offset * size);
                    this.versions[v + a] = source.version;
                    dirtyStart = Math.min(dirtyStart, offset);
                    dirtyEnd = offset + count;
                }
                if (a === this.arrAttributes.length - 1) {
                    this.sources[slot] = decoration;
                    this.versions[v + 3] = count;
                    this.versions[v + 4] = offset;
                }
                offset += count;
            }

            count = offset;
            if (dirtyEnd) {
                target.clearUpdateRanges();
                target.addUpdateRange(dirtyStart * size, (dirtyEnd - dirtyStart) * size);
                target.needsUpdate = true;
                dirty = true;
            }
        }

        this.sources.length = end - start;
        this.count = count;
        if (dirty) (renderer as any).uploadGeometry(this);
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
                if (candidate.sourceGeometry !== object.sourceGeometry || candidate.capacity < count || candidate.hasWind !== !!object.windRotation) continue;

                if (candidate.frame !== this.frame && (!unused || candidate.sources[0] === object)) unused = candidate;
                if (!candidate.matches(items, start, read)) continue;
                if (candidate.frame === this.frame &&
                    (candidate.geometry.drawRange.start !== first.geometry.drawRange.start || candidate.geometry.drawRange.count !== first.geometry.drawRange.count)) continue;

                batch = candidate;
                break;
            }
            if (!batch) batch = unused;
            if (!batch) {
                batch = new TerrainDecorationBatch(object.sourceGeometry, Math.pow(2, Math.ceil(Math.log2(count))), !!object.windRotation, this.material);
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

    public getPeers(selected: TerrainDecoration, opaque: RenderItem[], transparent: RenderItem[]): Set<TerrainDecoration> {
        const peers = new Set<TerrainDecoration>();
        for (const items of [opaque, transparent]) for (const { object } of items) {
            if (object === selected) peers.add(selected);
            else if (object instanceof TerrainDecorationBatch && object.sources.includes(selected))
                for (const source of object.sources) peers.add(source);
        }
        return peers;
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
