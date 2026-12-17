import { Box3, Sphere, type BufferGeometry, type Camera, type Mesh, type Object3D } from "three";
import type { RenderItem } from "three/src/renderers/webgl/WebGLRenderLists.js";
import type { IStaticMeshActorDecodeInfo } from "../assets/unreal/static-mesh/un-static-mesh-actor";
import type { ZoneObject, SectorObject } from "../objects/zone-object";
import TranslucentDrawList from "./translucent-draw-list";

type SkyActor_T = { center: THREE.Vector3, radius: number, path: number, leaves: number[] };
type NodeRange_T = { node: number, start: number, end: number };
type Section_T = { index: BufferGeometry["index"], version: number, ranges: NodeRange_T[] };
type DrawRange_T = { start: number, count: number, materialIndex: number };
type DrawSlice_T = { item: RenderItem, group: DrawRange_T };

const tmpBounds = new Box3();
const tmpSphere = new Sphere();

export class SkyDrawList {
    protected readonly nodeCount: number;
    protected readonly list: TranslucentDrawList;
    protected readonly visibleNodes: Uint8Array;
    protected readonly visibleActors: Uint8Array;
    protected readonly actorIndices = new Map<Object3D, number>();
    protected readonly cacheSections = new WeakMap<BufferGeometry, Section_T>();
    protected readonly arrBuckets: RenderItem[][] = [];
    protected readonly arrActiveNodes: number[] = [];
    protected readonly arrActiveActors: number[] = [];
    protected readonly arrPending: RenderItem[] = [];
    protected readonly arrPendingEntries: number[] = [];
    protected readonly arrSorted: RenderItem[] = [];
    protected readonly arrSlots: (RenderItem | null)[] = [];
    protected readonly arrSlices: DrawSlice_T[] = [];
    protected readonly emitted: Uint8Array;
    protected sliceCount = 0;

    public constructor(zone: ZoneObject, sector: SectorObject) {
        const actors: SkyActor_T[] = [], leaves: number[][] = [], meshes = new Map<string, Mesh>();
        const library = sector.decodeLibrary, zoneIndex = sector.zones.children.indexOf(zone);
        const info = library.bspZones[zoneIndex]?.zoneInfo;

        zone.updateWorldMatrix(true, true);
        zone.traverse(object => {
            const mesh = object as Mesh;

            if ((mesh as any).isStaticMeshActor) meshes.set((mesh as any).actorUuid, mesh);
        });

        for (const child of info?.children || []) {
            if (child.type !== "StaticMeshActor") continue;

            const actor = child as IStaticMeshActorDecodeInfo, mesh = meshes.get(actor.uuid);
            const sphere = library.geometries[actor.instance.mesh.geometry]?.bounds?.sphere;

            if (!mesh || !actor.bounds?.isValid || !sphere) continue;

            tmpBounds.min.fromArray(actor.bounds.min);
            tmpBounds.max.fromArray(actor.bounds.max);
            const membership = sector.boxLeafIndices(tmpBounds, [], actor.forcedRegionTag, actor.forcedRegion);

            if (!membership.length) continue;

            tmpSphere.center.fromArray(sphere.center);
            tmpSphere.radius = sphere.radius;
            tmpSphere.applyMatrix4(mesh.matrixWorld);

            const index = actors.length;
            actors.push({ center: tmpSphere.center.clone(), radius: tmpSphere.radius, path: 1, leaves: membership });
            this.actorIndices.set(mesh, index);
            for (const leaf of membership)
                (leaves[leaf] || (leaves[leaf] = [])).push(index);
        }

        this.nodeCount = sector.bspNodes.length;
        this.list = new TranslucentDrawList(sector.bspNodes, actors, leaves);
        this.visibleNodes = new Uint8Array(this.nodeCount);
        this.visibleActors = new Uint8Array(actors.length);
        this.emitted = new Uint8Array(this.nodeCount + actors.length);
    }

    protected getSection(geometry: BufferGeometry): Section_T | null {
        const index = geometry.index, nodeIndex = geometry.getAttribute("nodeIndex");

        if (!index || !nodeIndex) return null;
        let section = this.cacheSections.get(geometry);

        if (section && section.index === index && section.version === index.version) return section;

        const ranges: NodeRange_T[] = [];
        for (let start = 0; start < index.count; start += 3) {
            const node = nodeIndex.getX(index.getX(start)), previous = ranges[ranges.length - 1];

            if (!(node >= 0 && node < this.nodeCount)) return null;
            if (previous && previous.node === node) previous.end = start + 3;
            else ranges.push({ node, start, end: start + 3 });
        }

        this.cacheSections.set(geometry, section = { index, version: index.version, ranges });
        return section;
    }

    protected getSlice(item: RenderItem, start: number, end: number, materialIndex: number): RenderItem {
        let slice = this.arrSlices[this.sliceCount];

        if (!slice) slice = this.arrSlices[this.sliceCount] = { item: { ...item }, group: { start: 0, count: 0, materialIndex: 0 } };
        this.sliceCount++;
        Object.assign(slice.item, item);
        slice.group.start = start;
        slice.group.count = end - start;
        slice.group.materialIndex = materialIndex;
        slice.item.group = slice.group as unknown as RenderItem["group"];
        return slice.item;
    }

    protected submit(entry: number, item: RenderItem): void {
        const bucket = this.arrBuckets[entry] || (this.arrBuckets[entry] = []);
        bucket.push(item);
        this.arrSlots.push(null);
        this.arrPending.push(item);
        this.arrPendingEntries.push(entry);
    }

    public sort(items: RenderItem[], camera: Camera): void {
        for (const node of this.arrActiveNodes) {
            this.visibleNodes[node] = this.emitted[node] = 0;
            this.arrBuckets[node].length = 0;
        }
        for (const actor of this.arrActiveActors) {
            const entry = this.nodeCount + actor;
            this.visibleActors[actor] = this.emitted[entry] = 0;
            this.arrBuckets[entry].length = 0;
        }
        this.arrActiveNodes.length = this.arrActiveActors.length = 0;
        this.arrSlots.length = this.arrPending.length = this.arrPendingEntries.length = this.arrSorted.length = this.sliceCount = 0;

        for (const item of items) {
            const actor = this.actorIndices.get(item.object);
            if (actor !== undefined) {
                if (!this.visibleActors[actor]) this.arrActiveActors.push(actor);
                this.visibleActors[actor] = 1;
                this.submit(this.nodeCount + actor, item);
                continue;
            }

            const section = (item.object as any).isBSPSection && item.geometry && this.getSection(item.geometry);
            if (!section) {
                this.arrSlots.push(item);
                continue;
            }

            const group = item.group as unknown as DrawRange_T, draw = item.geometry.drawRange;
            const start = Math.max(draw.start, group?.start ?? 0);
            const end = Math.min(draw.start + draw.count, group ? group.start + group.count : Infinity, section.index.count);

            for (const range of section.ranges) {
                if (range.end <= start) continue;
                if (range.start >= end) break;

                const first = Math.max(start, range.start), last = Math.min(end, range.end);
                if (last <= first) continue;

                const node = range.node;
                if (!this.visibleNodes[node]) this.arrActiveNodes.push(node);
                this.visibleNodes[node] = 1;
                this.submit(node, this.getSlice(item, first, last, group?.materialIndex ?? 0));
            }
        }

        this.list.sort(camera.position, this.visibleNodes, this.visibleActors, this.arrActiveNodes, this.arrActiveActors);
        for (let i = 0; i < this.list.count; i++) {
            const id = this.list.order[i], entry = id >= 0 ? id : this.nodeCount + ~id;
            this.emitted[entry] = 1;
            for (const item of this.arrBuckets[entry]) this.arrSorted.push(item);
        }

        for (let i = 0; i < this.arrPending.length; i++)
            if (!this.emitted[this.arrPendingEntries[i]]) this.arrSorted.push(this.arrPending[i]);

        let sorted = 0;
        for (let i = 0; i < this.arrSlots.length; i++) items[i] = this.arrSlots[i] || this.arrSorted[sorted++];
        items.length = this.arrSlots.length;
    }
}

export default SkyDrawList;
