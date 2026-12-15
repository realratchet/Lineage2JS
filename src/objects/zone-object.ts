import { expandBillboardBounds } from "./static-mesh-lod";
import type DynamicLight from "./dynamic-light";
import type BaseEmitter from "./emitters/base-emitter";
import type BaseActor from "../base-actor";
import type Terrain from "./terrain";
import type { L2Environment } from "../rendering/l2-env";
import { Box3, BufferAttribute, Color, DynamicDrawUsage, Fog, InstancedBufferAttribute, Object3D, Sphere, Vector3, Vector4, Mesh, Quaternion, BufferGeometry, Material } from "three";
import type { TerrainDecoration } from "./terrain-decoration";
import type { EnvWind_T } from "@l2js/engine/contracts/config";
import type TerrainWind from "../rendering/terrain-wind";
import { encompassesVolume } from "../physics/volume-bsp";
import { GameObject } from "../game/components";
import type VolumeCollisionComponent from "../physics/components/volume-collision-component";
import PhysicsVolume from "./physics-volume";
import type MovableObject from "./movable-object";
import { isPortalBlocked } from "../rendering/door-portals";
import ZoneVisibility from "../rendering/zone-visibility";
import MusicVolume from "./music-volume";
import Actor, { execL2GameEvent, type L2GameEvent_T } from "./actor";
import Projector from "./projector";
import AntiPortalActor from "./anti-portal-actor";
import { PolyFlags_T, type BSPBrushPolygonDecodeInfo_T, type IBaseZoneDecodeInfo, type IBSPSectionDecodeInfo_T, type IBSPZoneDecodeInfo_T, type IBSPNodeDecodeInfo_T, type IBSPLeafDecodeInfo_T } from "@l2js/engine/contracts/zone";
import { decodeProjectorTexture } from "../assets/decoders/material-decoder";
import type { BatchGroup_T, BatchRenderGroup_T, LitActorMesh } from "./lit-actor";
import type { BatchElement_T, IStaticMeshActorDecodeInfo } from "@l2js/engine/contracts/mesh";
import { type default as MeshStaticMaterial, usesAlphaCore } from "../materials/mesh-static-material/mesh-static-material";
import { EActorViewType_T } from "@l2js/engine/contracts/actor";
import { setScriptObjectProperty } from "./actor-properties";
import type { ScriptObjectFactory_T } from "../game/script-component";

import { ColorByte } from "../utils/color-byte";
import UnScriptVM, { getProperty, setProperty, setLevelActors, registerLevelActor, updateLevelActor, unregisterLevelActor, type ScriptHost_T, type ScriptValue_T, type ScriptTraceQuery_T, type ScriptTraceResult_T } from "../ue-script/vm";
import type { DecodeLibrary, Vector3Arr, ColorArr, IAmbientSoundObjectDecodeInfo } from "@l2js/engine";
import type { LightType_T, LightEffect_T } from "@l2js/engine/contracts/light";
import type { IMusicVolumeDecodeInfo, IWaterVolumeDecodeInfo, PhysicsVolumeDecodeInfo_T } from "@l2js/engine/contracts/volume";
import type PhysicsManager from "../physics/physics-manager";
import type { Reverb_T } from "../audio/reverb-environment";
import type { CollisionQuery_T, CheckResult_T } from "../physics/collision-world";
import { getScriptActor, type ICollidable } from "./objects";

const tmpColor = new Color();
const tmpTraceStart = new Vector3();
const tmpTraceDelta = new Vector3();
const tmpTraceExtent = new Vector3();
const traceQuery: CollisionQuery_T = { location: tmpTraceStart, delta: tmpTraceDelta, extent: tmpTraceExtent, sourceIsPlayer: false };
const tmpColorByte = new ColorByte();
const tmpColorByte2 = new ColorByte();
const tmpVec3 = new Vector3();
const tmpMusicPosition = new Vector3();
const tmpVec4 = new Vector4();
const tmpSphere = new Sphere();
const tmpActorBox = new Box3();
const tmpEmitterBox = new Box3();
const arrPawnBoundsMin = [0, 0, 0], arrPawnBoundsMax = [0, 0, 0];
const arrLightSortKeys = new Float64Array(8);
let arrBSPStack = new Int32Array(256);
const arrLightNodes: number[] = [];
const arrLightLeaves: number[] = [];
const arrLightCandidates: number[] = [];
const tmpLightCenter = new Vector3();
const tmpLightExtent = new Vector3();
const EMPTY_EMITTER_LIST: BaseEmitter[] = [];

// Portal recursion depth limit (matches UE2's MAX_RECURSION_DEPTH)
const MAX_RECURSION_DEPTH = 4;

type BatchBoundsNode_T = { min: number[], max: number[], start: number, end: number, left: number, right: number };
type L2SeamlessInfo_T = { index: number; location: Vector3Arr; rangeSq: number; map: string; loaded: boolean };
type TerrainVisibility_T = { key?: string, visible: number[] };
type BatchVisibility_T = { version: number, visible: Uint8Array, centers: Float64Array, nodes: BatchBoundsNode_T[], order: number[], frustumVisible: Uint8Array, rangeIgnored: Uint8Array, indices: Uint32Array };
type StaticMeshVisibilityEntry_T = { object: THREE.Object3D; uuid: string; actorIndex: number };
type BSPSectionIndices_T = { mesh: Mesh; source: Uint8Array | Uint16Array | Uint32Array; nodes: Int32Array; starts: Uint32Array; counts: Uint32Array; order: Int32Array; hidden?: Uint8Array; occluded?: Set<number> };
type TranslucentBSPNode_T = { index: number, plane: THREE.Vector4, front: number, back: number };
type BSPVisibility_T = { visibleNodes: Set<number>, visibleLeaves: Set<number>, finalZoneMask: bigint, zonesAddedThroughPortals: Set<number>, occludedNodes?: Set<number> };
type BatchBounds_T = { position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, version: number, source: Uint8Array | Uint16Array | Uint32Array, ranges: Map<number, { count: number, bounds: Box3 }> };
type BatchMaterialLayout_T = { lookup: Uint8Array, count: number, offsets: Uint32Array, transparentStart: number };
type BatchRunBounds_T = { bounds: Box3, start: number, count: number, position: BatchBounds_T["position"], version: number, stamp: number };
type BatchPacking_T = { source: BatchBounds_T["source"], index: THREE.BufferAttribute, indexVersion: number, layout: BatchMaterialLayout_T, stamp: number, ranges: Map<number, { offset: number, count: number, stamp: number, copied: boolean }>, opaqueBounds: BatchRunBounds_T[] };
type ActorView_T = { type: EActorViewType_T, start: number, alpha: number };
type ActorViewMaterials_T = { source: Material | Material[], fade: Material | Material[] };
type BatchActorView_T = { alpha: Uint8Array, attribute: BufferAttribute, base: Material | Material[], source: Material[], materials: Material[], slots: Map<number, number> };
const ACTOR_VIEW_BAND = 256;
const ACTOR_VIEW_DURATION = 1000;
const cacheBatchBounds = new WeakMap<BufferGeometry, BatchBounds_T>();
const cacheBatchPacking = new WeakMap<BufferGeometry, BatchPacking_T>();
const cacheBatchMaterialLayout = new WeakMap<BatchElement_T[], BatchMaterialLayout_T>();

function hasLightmap(m: any) { return m?.defines?.USE_LIGHTMAP !== undefined; }

function getBSPSectionIndices(mesh: Mesh): BSPSectionIndices_T {
    const source = (mesh.geometry.index.array as BSPSectionIndices_T["source"]).slice();
    const nodeAttr = mesh.geometry.getAttribute("nodeIndex").array as Uint32Array;
    const nodes: number[] = [], starts: number[] = [], counts: number[] = [];

    for (let i = 0; i < source.length; i += 3) {
        const node = nodeAttr[source[i]];

        if (nodes.length && nodes[nodes.length - 1] === node) counts[counts.length - 1] += 3;
        else { nodes.push(node); starts.push(i); counts.push(3); }
    }

    const order = new Int32Array(nodes.length);
    for (let i = 0; i < order.length; i++) order[i] = i;

    return { mesh, source, nodes: Int32Array.from(nodes), starts: Uint32Array.from(starts), counts: Uint32Array.from(counts), order };
}

function packBSPSection(section: BSPSectionIndices_T, occluded: Set<number>, changed = false): void {
    const { mesh, source, nodes, starts, counts, order } = section;

    if (section.occluded !== occluded) {
        section.occluded = occluded;
        if (!section.hidden && occluded && nodes.some(node => occluded.has(node))) section.hidden = new Uint8Array(nodes.length);
        if (section.hidden) for (let i = 0; i < nodes.length; i++) {
            const hidden = occluded && occluded.has(nodes[i]) ? 1 : 0;
            if (section.hidden[i] === hidden) continue;

            section.hidden[i] = hidden;
            changed = true;
        }
    }
    if (!changed) return;

    const geometry = mesh.geometry, index = geometry.index, target = index.array as BSPSectionIndices_T["source"];
    let offset = 0, first = 0, end = 0;

    for (const block of order) {
        if (section.hidden && section.hidden[block]) continue;

        const start = starts[block], count = counts[block];
        if (start !== end) {
            if (first !== end) {
                target.set(source.subarray(first, end), offset);
                offset += end - first;
            }
            first = start;
        }
        end = start + count;
    }
    if (first !== end) {
        target.set(source.subarray(first, end), offset);
        offset += end - first;
    }

    geometry.setDrawRange(0, offset === source.length ? Infinity : offset);
    if (offset > 0) {
        index.clearUpdateRanges();
        index.addUpdateRange(0, offset);
        index.needsUpdate = true;
    }
}

function sortTerrainSectorKeys(keys: number[]) {
    const stack = [0, keys.length - 1];

    // Engine.dll 0x9a4a50..0x9a4bce, signed subtraction comparisons.
    while (stack.length) {
        let high = stack.pop(), low = stack.pop();

        while (low < high) {
            if (high - low < 8) {
                while (low < high) {
                    let largest = low;

                    for (let i = low + 1; i <= high; i++)
                        if (((keys[i] - keys[largest]) | 0) > 0) largest = i;
                    const value = keys[high];
                    keys[high--] = keys[largest];
                    keys[largest] = value;
                }
                break;
            }

            const middle = low + Math.floor((high - low + 1) / 2);
            const pivot = keys[middle];
            keys[middle] = keys[low];
            keys[low] = pivot;
            let left = low, right = high + 1;

            for (; ;) {
                do { left++; } while (left <= high && ((keys[left] - keys[low]) | 0) <= 0);
                do { right--; } while (right > low && ((keys[right] - keys[low]) | 0) >= 0);
                if (left > right) break;
                const value = keys[left];
                keys[left] = keys[right];
                keys[right] = value;
            }

            keys[low] = keys[right];
            keys[right] = pivot;
            if (right - low - 1 >= high - left) {
                if (low + 1 < right) stack.push(low, right - 1);
                low = left;
            } else {
                if (left < high) stack.push(left, high);
                high = right - 1;
            }
        }
    }
}

function buildTranslucentBSPTree(nodes: BSPNodeData[], sections: BSPSectionIndices_T[]): TranslucentBSPNode_T[] {
    const used = new Uint8Array(nodes.length);
    const roots = new Int32Array(nodes.length).fill(-1);
    const stack = nodes.length ? [0] : [];
    const order: number[] = [];
    const tree: TranslucentBSPNode_T[] = [];
    for (const section of sections)
        if (section.order.length > 1) for (const node of section.nodes) used[node] = 1;

    while (stack.length) {
        const index = stack.pop()!, node = nodes[index];
        order.push(index);
        if (node.front >= 0) stack.push(node.front);
        if (node.back >= 0) stack.push(node.back);
    }
    for (let i = order.length - 1; i >= 0; i--) {
        const index = order[i], node = nodes[index];
        const front = node.front >= 0 ? roots[node.front] : -1, back = node.back >= 0 ? roots[node.back] : -1;
        let relevant = false;
        for (let coplanar = index; coplanar >= 0; coplanar = nodes[coplanar].iPlane)
            if (used[coplanar]) { relevant = true; break; }

        if (!relevant && (front < 0 || back < 0)) roots[index] = Math.max(front, back);
        else {
            roots[index] = tree.length;
            tree.push({ index, plane: node.plane, front, back });
        }
    }
    return tree;
}

export function getBatchBounds(geometry: BufferGeometry, source: BatchBounds_T["source"], group: { start: number, count: number }): Box3 {
    const position = geometry.getAttribute("position");
    const version = (position as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (position as THREE.InterleavedBufferAttribute).data.version : (position as THREE.BufferAttribute).version;
    let cache = cacheBatchBounds.get(geometry);

    if (!cache || cache.position !== position || cache.version !== version || cache.source !== source) {
        cache = { position, version, source, ranges: new Map() };
        cacheBatchBounds.set(geometry, cache);
    }

    const cached = cache.ranges.get(group.start);
    if (cached && cached.count === group.count) return cached.bounds;

    const bounds = new Box3();
    const billboard = geometry.attributes.lodBillboard;
    for (let i = group.start, end = Math.min(group.start + group.count, source.length); i < end; i++) {
        bounds.expandByPoint(tmpVec3.fromBufferAttribute(position, source[i]));
        if (billboard) expandBillboardBounds(bounds, billboard, source[i]);
    }

    cache.ranges.set(group.start, { count: group.count, bounds });
    return bounds;
}

function considerLight(light: DynamicLight, position: THREE.Vector3, radius: number, target: DynamicLight[], maxLights: number, allowSunlight: boolean, isSpecialLit: boolean) {
    if (light.isSpecialLit !== isSpecialLit) return;
    if (light.isSunlight && !allowSunlight) return;

    const key = light.getSortKey(position, radius);

    if (key <= 0) return;
    if (target.length === maxLights && key <= arrLightSortKeys[maxLights - 1]) return;

    let index = Math.min(target.length, maxLights - 1);

    while (index > 0 && arrLightSortKeys[index - 1] < key) {
        target[index] = target[index - 1];
        arrLightSortKeys[index] = arrLightSortKeys[index - 1];
        index--;
    }

    target[index] = light;
    arrLightSortKeys[index] = key;

    if (target.length > maxLights) target.length = maxLights;
}

function getTransparentLookup(object: any, transparentMaterials: Set<number>): Uint8Array {
    let lookup = object.transparentLookup as Uint8Array;
    if (lookup) return lookup;

    const allTransparent = (object.transparentMaterialIndexes as Set<number>) ?? transparentMaterials;

    lookup = object.transparentLookup = new Uint8Array(Array.isArray(object.material) ? object.material.length : 1);
    allTransparent.forEach(materialIndex => lookup[materialIndex] = 1);

    return lookup;
}

function getBatchMaterialLayout(elements: BatchElement_T[], geometry: BufferGeometry, lookup: Uint8Array): BatchMaterialLayout_T {
    const count = geometry.index.count;
    if (geometry.drawRange.start !== 0 || geometry.drawRange.count < count) return null;

    let layout = cacheBatchMaterialLayout.get(elements);
    if (!layout || layout.lookup !== lookup || layout.count !== count) {
        const offsets = new Uint32Array(lookup.length);
        let transparentCount = 0, valid = true;
        for (const element of elements) for (const group of element.groups) {
            if (!Number.isInteger(group.materialIndex) || group.materialIndex < 0 || group.materialIndex >= offsets.length) {
                valid = false;
                continue;
            }
            if (lookup[group.materialIndex]) transparentCount += group.count;
            else offsets[group.materialIndex] += group.count;
        }

        // Keep opaque material offsets stable while visibility changes in other materials.
        let transparentStart = 0;
        for (let i = 0; i < offsets.length; i++) {
            const size = offsets[i];
            offsets[i] = transparentStart;
            transparentStart += size;
        }
        layout = { lookup, count, offsets: valid && transparentStart + transparentCount <= count ? offsets : null, transparentStart };
        cacheBatchMaterialLayout.set(elements, layout);
    }

    return layout.offsets ? layout : null;
}

function rebuildBatchGroups(object: any, geometry: BufferGeometry, visibleGroups: BatchGroup_T[], transparentMaterials: Set<number>, actorView: BatchActorView_T | undefined) {
    // same-object render items draw in insertion order, so transparent groups must interleave material indexes far->near
    const transparentLookup = getTransparentLookup(object, transparentMaterials);

    let hasActorViewGroups = false;
    for (let i = 0, len = visibleGroups.length; i < len; i++) {
        const group = visibleGroups[i];
        if (actorView && group.materialIndex >= actorView.source.length) {
            hasActorViewGroups = true;
            group.transparent = 1;
        } else group.transparent = transparentLookup[group.materialIndex] && usesAlphaCore(Array.isArray(object.material) ? object.material[group.materialIndex] : object.material) ? 2 : transparentLookup[group.materialIndex];
    }

    visibleGroups.sort((a, b) => {
        if (a.transparent !== b.transparent) return a.transparent - b.transparent;
        if (a.transparent === 2) return (a.materialIndex - b.materialIndex) || (b.distance - a.distance) || (a.ordinal - b.ordinal);
        if (a.transparent) return (b.distance - a.distance) || (a.materialIndex - b.materialIndex) || (a.ordinal - b.ordinal);

        return (a.materialIndex - b.materialIndex) || (a.start - b.start);
    });
    geometry.clearGroups();

    const index = geometry.index;
    const source = (object as any).batchIndices as Uint8Array | Uint16Array | Uint32Array | null;

    if (!index || !source) {
        let run: BatchGroup_T = null;
        let offset = 0;

        for (const group of visibleGroups) {
            group.packedStart = offset;
            offset += group.count;
            if (run && run.materialIndex === group.materialIndex && run.start + run.count === group.start) {
                run.count += group.count;
            } else {
                if (run) geometry.addGroup(run.start, run.count, run.materialIndex);
                run = { ...group };
            }
        }

        if (run) geometry.addGroup(run.start, run.count, run.materialIndex);
        return;
    }

    const target = index.array as Uint8Array | Uint16Array | Uint32Array;
    const position = geometry.getAttribute("position");
    const positionVersion = (position as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (position as THREE.InterleavedBufferAttribute).data.version : (position as THREE.BufferAttribute).version;
    const groups: BatchRenderGroup_T[] = object.batchRenderGroups || (object.batchRenderGroups = []);
    const layout = hasActorViewGroups ? null : getBatchMaterialLayout(object.batchElements, geometry, transparentLookup);
    let packing = cacheBatchPacking.get(geometry);
    if (!packing || packing.source !== source || packing.index !== index || packing.indexVersion !== index.version || packing.layout !== layout) {
        packing = { source, index, indexVersion: index.version, layout, stamp: 0, ranges: new Map(), opaqueBounds: [] };
        cacheBatchPacking.set(geometry, packing);
    }
    const stamp = packing.stamp + 1;
    const ranges = index.updateRanges;
    if (ranges.length > 1) {
        let start = ranges[0].start, end = start + ranges[0].count;
        for (let i = 1; i < ranges.length; i++) {
            start = Math.min(start, ranges[i].start);
            end = Math.max(end, ranges[i].start + ranges[i].count);
        }
        ranges[0].start = start; ranges[0].count = end - start;
        ranges.length = 1;
    }
    let offset = 0;
    let copyStart = 0, copyCount = 0;
    let dirtyStart = 0, dirtyCount = 0, copied = false;
    let run: BatchRenderGroup_T = null;
    let groupCount = 0;
    let slot = -1;
    let runFirst = 0, runDirty = true, runOpaque = false, groupIndex = 0;

    function finishRun(end: number) {
        if (!run) return;

        const cached = runOpaque ? packing.opaqueBounds[run.materialIndex] : null;
        if (!runDirty && cached && cached.stamp === packing.stamp && cached.start === run.start && cached.count === run.count &&
            cached.position === position && cached.version === positionVersion) {
            run.bounds.copy(cached.bounds);
            cached.stamp = stamp;
        } else {
            run.bounds.makeEmpty();
            for (let i = runFirst; i < end; i++)
                run.bounds.union(getBatchBounds(geometry, source, visibleGroups[i]));

            if (cached) {
                cached.bounds.copy(run.bounds);
                cached.start = run.start;
                cached.count = run.count;
                cached.position = position;
                cached.version = positionVersion;
                cached.stamp = stamp;
            } else if (runOpaque) {
                packing.opaqueBounds[run.materialIndex] = { bounds: run.bounds.clone(), start: run.start, count: run.count, position, version: positionVersion, stamp };
            }
        }
        run.boundsStart = run.start;
        run.boundsCount = run.count;
    }

    for (const group of visibleGroups) {
        if (layout) {
            const materialSlot = group.transparent ? layout.offsets.length : group.materialIndex;
            if (slot !== materialSlot) {
                const start = materialSlot === layout.offsets.length ? layout.transparentStart : layout.offsets[materialSlot];
                if (offset !== start) {
                    if (copyCount) {
                        target.set(source.subarray(copyStart, copyStart + copyCount), offset - copyCount);
                        copied = true;
                        copyCount = 0;
                    }
                    if (dirtyCount) { index.addUpdateRange(dirtyStart, dirtyCount); dirtyCount = 0; }
                    offset = start;
                }
                slot = materialSlot;
            }
        }
        group.packedStart = offset;
        const packed = packing.ranges.get(group.start);
        const unchanged = packed && packed.stamp === packing.stamp && packed.offset === offset && packed.count === group.count;
        if (copyCount && (unchanged || copyStart + copyCount !== group.start)) {
            target.set(source.subarray(copyStart, copyStart + copyCount), offset - copyCount);
            copied = true;
            copyCount = 0;
        }

        if (unchanged) {
            if (dirtyCount) { index.addUpdateRange(dirtyStart, dirtyCount); dirtyCount = 0; }
        } else {
            if (!copyCount) copyStart = group.start;
            if (!dirtyCount) dirtyStart = offset;
            copyCount += group.count;
            dirtyCount += group.count;
        }
        if (packed) {
            packed.offset = offset;
            packed.count = group.count;
            packed.stamp = stamp;
            packed.copied = !unchanged;
        }
        else packing.ranges.set(group.start, { offset, count: group.count, stamp, copied: true });

        if (run && run.materialIndex === group.materialIndex && run.start + run.count === offset) {
            run.count += group.count;
        } else {
            finishRun(groupIndex);
            runFirst = groupIndex;
            runDirty = false;
            runOpaque = !!layout && !group.transparent;
            run = groups[groupCount];
            if (!run) run = groups[groupCount] = { start: 0, count: 0, materialIndex: 0, bounds: new Box3(), boundsStart: 0, boundsCount: 0, position, index, positionVersion, indexVersion: 0 };
            run.start = offset;
            run.count = group.count;
            run.materialIndex = group.materialIndex;
            run.position = position;
            run.index = index;
            run.positionVersion = positionVersion;
            run.indexVersion = index.version;
            geometry.groups.push(run);
            groupCount++;
        }

        if (!unchanged) runDirty = true;
        groupIndex++;

        offset += group.count;
    }
    finishRun(groupIndex);

    if (copyCount) {
        target.set(source.subarray(copyStart, copyStart + copyCount), offset - copyCount);
        copied = true;
    }
    if (dirtyCount) index.addUpdateRange(dirtyStart, dirtyCount);

    if (copied) index.needsUpdate = true;
    for (const group of geometry.groups) (group as BatchRenderGroup_T).indexVersion = index.version;
    packing.indexVersion = index.version;
    packing.stamp = stamp;
}

export class FogInfoObject extends Object3D {
    public readonly isFogInfo = true;
    public affectRange: { A: number, B: number };
    public fogRange1: { A: number, B: number };
    public fogRange2: { A: number, B: number };
    public fogRange3: { A: number, B: number };
    public fogRange4: { A: number, B: number };
    public fogRange5: { A: number, B: number };
    public colors: any[];
    public zoneMask: bigint = 0n;

    public getFogRange(preset: string) {
        const range = (this as any)[`fogRange${preset}`] as FogInfoObject["fogRange1"];

        return !range || (range.A === 0 && range.B === 0) ? this.fogRange1 : range;
    }
}


function intersectsActorBounds(min: number[], max: number[], frustum: THREE.Frustum, ignoreRange = false): boolean {
    for (let i = 0; i < 6; i++) {
        if (ignoreRange && i === 4) continue;
        const plane = frustum.planes[i], normal = plane.normal;
        if (normal.x * (normal.x > 0 ? max[0] : min[0]) + normal.y * (normal.y > 0 ? max[1] : min[1]) + normal.z * (normal.z > 0 ? max[2] : min[2]) + plane.constant < 0) return false;
    }
    return true;
}

function intersectsBoxIgnoringRange(box: THREE.Box3, frustum: THREE.Frustum): boolean {
    const min = box.min, max = box.max;
    for (let i = 0; i < 6; i++) {
        if (i === 4) continue;
        const plane = frustum.planes[i], normal = plane.normal;
        if (normal.x * (normal.x > 0 ? max.x : min.x) + normal.y * (normal.y > 0 ? max.y : min.y) + normal.z * (normal.z > 0 ? max.z : min.z) + plane.constant < 0) return false;
    }
    return true;
}

function isActorInRange(min: number[], max: number[], position: Vector3, rangeSq: number): boolean {
    const x = Math.max(min[0] - position.x, 0, position.x - max[0]);
    const y = Math.max(min[1] - position.y, 0, position.y - max[1]);
    const z = Math.max(min[2] - position.z, 0, position.z - max[2]);
    return x * x + y * y + z * z <= rangeSq;
}

export type SectorClippingRanges_T = { staticMesh: number, staticMeshLod: number, terrain: number };

function isWithinPlanarRange(x: number, y: number, view: Vector3, rangeSq: number) {
    const dx = x - view.x, dy = y - view.y;

    return dx * dx + dy * dy <= rangeSq;
}

function buildBatchBounds(elements: any[], centers: Float64Array, order: number[], nodes: BatchBoundsNode_T[], start: number, end: number): number {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = start; i < end; i++) {
        const elem = elements[order[i]];
        for (let axis = 0; axis < 3; axis++) {
            min[axis] = Math.min(min[axis], elem.boundsMin[axis]);
            max[axis] = Math.max(max[axis], elem.boundsMax[axis]);
        }
    }
    const index = nodes.length, node = { min, max, start, end, left: -1, right: -1 };
    nodes.push(node);
    if (end - start > 8) {
        let axis = 0;
        if (max[1] - min[1] > max[axis] - min[axis]) axis = 1;
        if (max[2] - min[2] > max[axis] - min[axis]) axis = 2;
        const sorted = order.slice(start, end).sort((a, b) => centers[a * 3 + axis] - centers[b * 3 + axis]);
        for (let i = 0; i < sorted.length; i++) order[start + i] = sorted[i];
        const middle = (start + end) >>> 1;
        node.left = buildBatchBounds(elements, centers, order, nodes, start, middle);
        node.right = buildBatchBounds(elements, centers, order, nodes, middle, end);
    }
    return index;
}

function updateBatchFrustum(cache: BatchVisibility_T, elements: any[], frustum: THREE.Frustum, index: number, mask: number): void {
    const node = cache.nodes[index], min = node.min, max = node.max;
    for (let i = 0; i < 6; i++) {
        if (!(mask & (1 << i))) continue;
        const plane = frustum.planes[i], normal = plane.normal;
        if (normal.x * (normal.x > 0 ? max[0] : min[0]) + normal.y * (normal.y > 0 ? max[1] : min[1]) + normal.z * (normal.z > 0 ? max[2] : min[2]) + plane.constant < 0) return;
        if (normal.x * (normal.x > 0 ? min[0] : max[0]) + normal.y * (normal.y > 0 ? min[1] : max[1]) + normal.z * (normal.z > 0 ? min[2] : max[2]) + plane.constant >= 0) mask &= ~(1 << i);
    }
    if (!mask) {
        for (let i = node.start; i < node.end; i++) cache.frustumVisible[cache.order[i]] = 1;
    } else if (node.left >= 0) {
        updateBatchFrustum(cache, elements, frustum, node.left, mask);
        updateBatchFrustum(cache, elements, frustum, node.right, mask);
    } else {
        for (let i = node.start; i < node.end; i++) {
            const ei = cache.order[i], elem = elements[ei];
            if (intersectsActorBounds(elem.boundsMin, elem.boundsMax, frustum)) cache.frustumVisible[ei] = 1;
        }
    }
}

type StaticMeshActorDecodeInfo_T = {
    uuid: string;
    type: "StaticMeshActor";
    zoneMask: bigint; // Added for conservative culling
    dontBatch?: boolean;
    position?: Vector3Arr;
    instance?: IStaticMeshActorDecodeInfo["instance"];
    bounds: {
        min: number[];
        max: number[];
    };
}

export type LensFlare_T = { texture: THREE.Texture, offset: number, scale: number };

export class ZoneObject extends Object3D {
    public fog: Fog = null;
    public isFogZone: boolean = false;
    public isSunAffected: boolean = false;
    public isSkyZoneInfo: boolean = false;
    public readonly skyOrigin = new Vector3();

    public readonly boundsRender = new Box3();
    public readonly boundsRenderSphere = new Sphere();

    public readonly isCullable: boolean = true;
    public readonly isZoneObject = true;
    public readonly type: "Zone" | "Sector" | "Sky" = "Zone";

    public setRenderBounds(min: Vector3Arr, max: Vector3Arr): this {

        this.boundsRender.min.fromArray(min);
        this.boundsRender.max.fromArray(max);
        this.boundsRender.getBoundingSphere(this.boundsRenderSphere);

        return this;
    }

    public setFogInfo(start: number, end: number, color: ColorArr): this {
        this.fog = new Fog(tmpColor.fromArray(color), start, end);

        return this;
    }

    // public update(enableZoneCulling: boolean, frustum: THREE.Frustum) {
    //     if (this.isCullable && enableZoneCulling && !frustum.intersectsSphere(this.boundsRenderSphere)) {
    //         this.children = [];
    //         return false;
    //     }

    //     this.children = this.childObjects;
    //     this.childZones.forEach(z => z.update(enableZoneCulling, frustum));

    //     return true;
    // }
}

export type LightInfo_T = {
    uuid: string;
    type: "Light" | "Sunlight";
    name: string;



    position: Vector3,
    quaternion: Quaternion,

    isDynamic: boolean,
    color: Color,
    radius: number,
    isDirectional: boolean,
    lightType: LightType_T,
    lightEffect: LightEffect_T,
    cone: number
}

export class SectorObject extends GameObject {
    public readonly isSectorObject = true;
    public readonly isLevelActor = false;
    public readonly scriptClassId = "engine.Level";
    public readonly scriptProperties = new Map<string, ScriptValue_T>();
    public readonly type = "Sector";
    public neverUnload = false; // exempt from distance-based unloading (setAlwaysLoaded)
    public isRetired = false;
    public hasFinishedLoading = false;
    public lastInRangeTime = 0;
    public fade = 0;
    public meshFade = 0;
    protected readonly fadeAttribute = new InstancedBufferAttribute(new Float32Array([1]), 1, false, 4); // shadow receivers draw 4 projector instances, three clamps to meshPerAttribute * count
    protected readonly meshFadeAttribute = new InstancedBufferAttribute(new Float32Array([1]), 1, false, 4);
    public scriptVM: UnScriptVM;
    public decodeLibrary: DecodeLibrary;
    public physicsManager: PhysicsManager = null;
    public readonly zones = new Object3D();
    public readonly helpers = new Object3D();
    public readonly pawns = new Object3D(); // players/mobs - scene-graph home only, visibility resolved live (RenderManager.updatePawnVisibility)
    public readonly fogInfos: FogInfoObject[] = [];

    public levelInfo: IBaseZoneDecodeInfo;
    public levelActorUuids: (string | null)[] = [];
    protected readonly arrLevelActors: (ScriptHost_T | null)[] = [];
    protected readonly arrLevelActorRecords: DecodeLibrary["levelActors"] = [];
    public readonly projectors: Projector[] = [];
    public readonly antiPortals: AntiPortalActor[] = [];
    protected firstDynamicActor = 0;
    protected hasRearrangedLevelActors = false;
    protected readonly cacheLevelActorIndices = new Map<string, number>();
    protected readonly cacheLevelActorObjects = new Map<string, ScriptHost_T>();
    protected levelActorHostsReady = false;
    protected readonly initializedL2GameEventActors = new WeakSet<ScriptHost_T>();
    protected readonly arrPendingL2GameEvents: [number, number][] = [];
    protected readonly arrL2SeamlessInfos: L2SeamlessInfo_T[] = [];
    protected hasInitializedL2GameEvents = false;
    protected readonly hiddenActorUuids = new Set<string>();
    public bspZones: BSPZoneData[];
    public bspNodes: BSPNodeData[];
    public hasBSPAntiPortals = false;
    protected bspAntiPortalRange = Infinity;
    protected bspAntiPortalOrigin: Vector3;
    public bspLeaves: BSPLeafData[];
    public index: THREE.Vector2;
    public sunTexture: any; // MapData_T - texture with size info
    public readonly lensFlares: LensFlare_T[] = [];
    public readonly coronaLights: DynamicLight[] = [];
    public celestials: { type: string; sprite: any; material: Material | Material[]; data: any }[] = []; // Decoded celestial data with textures
    public brightness: number = 1.0;
    public lastZoneMask: bigint = 0n;
    public readonly worldBounds = new Box3();
    public readonly gridBounds = new Box3();

    public musicVolumes?: IMusicVolumeDecodeInfo[];
    public musicVolumeInfos: IMusicVolumeDecodeInfo[] = [];
    public waterVolumes?: IWaterVolumeDecodeInfo[];
    public physicsVolumes: PhysicsVolumeDecodeInfo_T[] = [];
    public readonly physicsVolumeActors: PhysicsVolume[] = [];
    public readonly musicVolumeActors: MusicVolume[] = [];
    public levelInfoActor: Actor = null;
    public readonly zoneInfoActors: Actor[] = [];
    protected physicsVolumeObjectFactory: ScriptObjectFactory_T = null;
    public ambientSounds?: IAmbientSoundObjectDecodeInfo[];

    public bspSections?: IBSPSectionDecodeInfo_T[];
    public nodeToSection?: number[];
    public nodeZoneMasks?: bigint[];
    public bspGroup?: THREE.Group;
    public staticMeshGroup?: THREE.Group;
    public staticMeshMap: Map<string, THREE.Object3D> = new Map();
    public visibleEmitterUuids: Set<string> = new Set();
    protected zoneVisibility = new ZoneVisibility();
    public visibleLeaves: Set<number> = new Set();
    protected cachedLeafZoneMask: bigint = null;
    protected readonly cacheLeafZoneVisibility = new Map<number, boolean>();
    protected occludedBSPNodes: Set<number>;
    protected readonly cacheOpaqueBSPIndices = new Map<Mesh, BSPSectionIndices_T>();
    protected arrTranslucentBSP: BSPSectionIndices_T[] = null;
    protected arrBSPRanks: Int32Array = null;
    protected arrTranslucentBSPNodes: TranslucentBSPNode_T[] = null;
    public readonly lights: Record<string, DynamicLight> = {};
    public readonly lightList: DynamicLight[] = [];
    protected readonly cacheLightIndicesByName = new Map<string, number[]>();
    protected readonly arrSunAndDynamicLightIndices: number[] = [];
    public readonly retainedResources = new Set<{ dispose(): void }>();

    public outdoorZoneMask: bigint = 1n << 1n; // sun-affected zones, visible from outside the sector
    public backdropZoneMask = 0n;

    protected renderDeco = true;
    protected extendedGroundDetail = false;
    protected sortTransparent = true;
    protected staticMeshLod = false;
    public lodTransitioning = false;
    public staticMeshActorViewTransitioning = false;
    protected readonly staticMeshActorViews = new Map<string, ActorView_T>();
    protected readonly cacheBatchActorViews = new WeakMap<LitActorMesh, BatchActorView_T>();
    protected readonly cacheActorViewMaterials = new WeakMap<LitActorMesh, ActorViewMaterials_T>();
    protected readonly cacheBatchActorViewMaterials = new Map<MeshStaticMaterial, MeshStaticMaterial>();
    protected readonly actorViewMaterials = new Set<MeshStaticMaterial>();
    protected readonly cacheTerrainVisibility = new WeakMap<Mesh, TerrainVisibility_T>();
    protected readonly terrainRangeHidden = new WeakSet<Terrain>();
    protected cacheTerrainSegments: Map<string, Terrain[]>;
    protected readonly arrTerrainSectorKeys: number[] = [];
    protected terrainRenderables?: { batches: THREE.Mesh[], standalone: any[], stitched: Terrain[], decorations: Map<string, TerrainDecoration[]>, decorationGroups: Object3D[] };
    protected staticMeshVisibilityEntries?: StaticMeshVisibilityEntry_T[];
    protected readonly cacheStaticActorIndices = new Map<string, number>();
    protected readonly cacheStaticLeafActors: { actor: StaticMeshActorDecodeInfo_T, actorIndex: number }[][] = [];
    protected readonly cacheStaticVisibleLeaves = new Set<number>();
    protected readonly cacheBatchVisibility = new WeakMap<object, BatchVisibility_T>();
    protected staticLeafVisibilityVersion = 0;
    protected readonly arrBSPStack: number[] = [];
    protected rangeIgnoredNodes?: Uint8Array;
    protected rangeIgnoredBatches?: DecodeLibrary["staticMeshBatches"];
    protected staticActorCandidateStamps = new Uint32Array(256);
    protected staticActorVisibleStamps = new Uint32Array(256);
    protected staticVisibilityStamp = 0;
    protected topLevelBSPResult?: BSPVisibility_T;
    protected visibilityCacheInitialized = false;
    protected doorPortalsDirty = true;
    public doorPortalVersion = 0;
    protected readonly blockedDoorPortals = new Set<number>();
    protected readonly visibilityCachePosition = new Vector3();
    protected readonly visibilityCachePlanes = new Float64Array(24);
    protected visibilityCacheFrustumCulling = true;
    protected visibilityCacheTopLevelOnly = false;
    protected visibilityCacheDistanceSq = Infinity;
    protected visibilityCacheEmitterDistanceSq = Infinity;
    protected visibilityCacheClippingRanges: SectorClippingRanges_T | null = null;
    protected visibilityCacheEnvVersion = -1;
    protected visibilityCacheTimeStep = -1;
    protected lastLoggedStaticMeshLeaf: number | null = null;

    protected lastLoggedZone: number | null = null;
    protected lastLoggedLeaf: number | null = null;

    public getLevelActorCount(): number { return this.arrLevelActors.length; }
    public getFirstDynamicActor(): number { return this.firstDynamicActor; }
    public get hasActiveAntiPortals(): boolean { return this.zoneVisibility.hasAntiPortals; }
    public invalidateVisibility(): void { this.visibilityCacheInitialized = false; }

    public setBSPAntiPortalView(position: Vector3, range: number): void {
        if (this.bspAntiPortalRange === range && this.bspAntiPortalOrigin?.equals(position)) return;
        if (!this.bspAntiPortalOrigin) this.bspAntiPortalOrigin = new Vector3();

        this.bspAntiPortalRange = range;
        this.bspAntiPortalOrigin.copy(position);
        this.invalidateVisibility();
    }

    public isPawnOccluded(bounds: Box3, leaves: readonly number[]): boolean {
        let mask = 0n;

        for (const index of leaves) {
            const zone = this.bspLeaves[index].zone;
            if (zone >= 0) mask |= 1n << BigInt(zone);
        }

        bounds.min.toArray(arrPawnBoundsMin);
        bounds.max.toArray(arrPawnBoundsMax);
        return this.zoneVisibility.isOccluded(mask, arrPawnBoundsMin, arrPawnBoundsMax);
    }

    public isPointVisible(position: Vector3): boolean {
        const zone = this.findPositionZone(position);

        if (zone === null) return true;

        const mask = 1n << BigInt(zone);

        position.toArray(arrPawnBoundsMin);
        return !!(this.lastZoneMask & mask) && this.zoneVisibility.intersectsBounds(mask, arrPawnBoundsMin, arrPawnBoundsMin);
    }

    public finishLoading(): void {
        this.hasFinishedLoading = true;
        for (const projector of this.projectors) projector.activateCollision();
    }

    public setActorHidden(uuid: string, hidden: boolean): void {
        if (this.hiddenActorUuids.has(uuid) === hidden) return;

        if (hidden) this.hiddenActorUuids.add(uuid);
        else this.hiddenActorUuids.delete(uuid);
        this.visibilityCacheInitialized = false;
    }

    protected getLevelActorProperty(index: number, name: string): ScriptValue_T {
        const actor = this.arrLevelActors[index];

        if (actor) return getProperty(actor, name);
        const info = this.arrLevelActorRecords[index];

        if (!info) return null;
        const value = getProperty(info as ScriptHost_T, name);

        if (value !== null) return value;
        const shared = info.sharedScriptProperties && getProperty({ scriptClassId: info.scriptClassId, scriptProperties: info.sharedScriptProperties }, name);

        return shared ?? getProperty(this.scriptVM.getDefaultObject(info.scriptClassId), name);
    }

    public initializeL2GameEventActor(object: any): boolean {
        if (!object.isEmitterActor || this.initializedL2GameEventActors.has(object)) return false;

        this.scriptVM.initializeHost(object, this.decodeLibrary);
        Actor.prototype.postBeginPlay.call(object);
        this.initializedL2GameEventActors.add(object);
        return true;
    }

    public initializeL2GameEvents(): void {
        if (this.hasInitializedL2GameEvents) return;

        this.traverse(object => { this.initializeL2GameEventActor(object); });
        if (!this.staticMeshGroup) return;

        // AActor::PostBeginPlay 0x8583f0..0x858424 runs independently of the script event.
        for (let index = 0; index < this.arrLevelActors.length; index++) {
            if (this.arrLevelActors[index] === null) continue;
            const info = this.arrLevelActorRecords[index];

            if (info && this.staticMeshMap.has(info.uuid)) this.setActorHidden(info.uuid, !!this.getLevelActorProperty(index, "bHidden"));
            const arrEvents = this.getLevelActorProperty(index, "L2GameEvent") as L2GameEvent_T[];

            if (!arrEvents.length) continue;
            const actor = this.getLevelActor(index);

            if (this.initializedL2GameEventActors.has(actor)) continue;
            Actor.prototype.postBeginPlay.call(actor);
            this.initializedL2GameEventActors.add(actor);
        }

        this.hasInitializedL2GameEvents = true;
        for (const [id, value] of this.arrPendingL2GameEvents) this.l2EventTrigger(id, value);
        this.arrPendingL2GameEvents.length = 0;
    }

    public l2EventTrigger(id: number, value: number): void {
        if (!this.hasInitializedL2GameEvents) {
            this.arrPendingL2GameEvents.push([id, value]);
            return;
        }

        for (let index = 0; index < this.arrLevelActors.length; index++) {
            if (this.arrLevelActors[index] === null) continue;
            for (let eventIndex = 0; ; eventIndex++) {
                const arrEvents = this.getLevelActorProperty(index, "L2GameEvent") as L2GameEvent_T[];

                if (eventIndex >= arrEvents.length) break;
                const event = arrEvents[eventIndex];

                if (event.EventCmd && event.EventID === id) execL2GameEvent(this.getLevelActor(index), event.EventCmd, value);
            }
        }
    }

    protected addL2SeamlessInfo(index: number): void {
        if (this.getLevelActorProperty(index, "bLoaded")) return;

        const location = this.getLevelActorProperty(index, "Location") as Vector3Arr;
        const range = this.getLevelActorProperty(index, "AffectRange") as number;
        const mapX = this.getLevelActorProperty(index, "MapX"), mapY = this.getLevelActorProperty(index, "MapY");

        if (!Array.isArray(location) || location.length !== 3 || !location.every(Number.isFinite) || !Number.isFinite(range) || !Number.isInteger(mapX) || !Number.isInteger(mapY))
            throw new Error(`Invalid L2SeamlessInfo '${this.arrLevelActorRecords[index].name}' in '${this.name}'.`);
        if (range > 0) this.arrL2SeamlessInfos.push({ index, location, rangeSq: range * range, map: `${mapX}_${mapY}`, loaded: false });
    }

    public collectL2SeamlessMaps(pawn: BaseActor, maps: Set<string>): void {
        if (!this.arrL2SeamlessInfos.length || !this.hasFinishedLoading || !pawn.scriptProperties) return;

        const [x, y, z] = pawn.getUnrealScriptProperty("Location") as Vector3Arr;

        for (const info of this.arrL2SeamlessInfos) {
            if (this.arrLevelActors[info.index] === null) continue;
            if (!info.loaded) {
                const dx = info.location[0] - x, dy = info.location[1] - y, dz = info.location[2] - z;

                // AL2SeamlessInfo::Tick 0x83c076..0x83c0c8 queues on strict 3D distance and sets bLoaded.
                if (dx * dx + dy * dy + dz * dz >= info.rangeSq) continue;

                setProperty(this.getLevelActor(info.index), "bLoaded", true);
                info.loaded = true;
            }
            maps.add(info.map);
        }
    }

    public rearrangeLevelActors(): void {
        if (this.hasRearrangedLevelActors) return;

        const entries = Array.from(this.arrLevelActors, (actor, index) => {
            const info = this.arrLevelActorRecords[index];
            const host = actor === undefined && info ? info : actor;

            return { actor, info, exists: !!host, isStatic: host && !!getProperty(host as ScriptHost_T, "bStatic"), isAlwaysRelevant: host && !!getProperty(host as ScriptHost_T, "bAlwaysRelevant") };
        });
        const ordered = entries.slice(0, 2);

        // UGameEngine::LoadMap 0x105622af..0x1056249f; EndLoadSWLevel 0x105a4542..0x105a46a3.
        for (let group = 0; group < 3; group++) {
            if (group === 2) this.firstDynamicActor = ordered.length;
            for (let index = 2; index < entries.length; index++) {
                const entry = entries[index];

                if (entry.exists && (entry.isStatic ? entry.isAlwaysRelevant ? 1 : 0 : 2) === group) ordered.push(entry);
            }
        }

        this.arrLevelActors.length = this.arrLevelActorRecords.length = 0;
        this.cacheLevelActorIndices.clear();
        for (const entry of ordered) {
            const index = this.arrLevelActors.length;

            if (entry.info) this.cacheLevelActorIndices.set(entry.info.uuid, index);
            this.arrLevelActors.push(entry.actor);
            this.arrLevelActorRecords.push(entry.info);

            if (entry.info?.scriptClassId?.toLowerCase() === "engine.l2seamlessinfo") this.addL2SeamlessInfo(index);
        }
        this.hasRearrangedLevelActors = true;
    }

    public allocateLevelActor(construct: () => ScriptHost_T): ScriptHost_T {
        const index = this.arrLevelActors.length;

        this.arrLevelActors.push(null);
        this.arrLevelActorRecords.push(null);
        const actor = construct();

        if (!actor || typeof actor !== "object" || typeof actor.scriptClassId !== "string" || !actor.scriptClassId || actor.isLevelActor === false) throw new Error(`Invalid constructed level actor in '${this.name}'.`);
        this.arrLevelActors[index] = actor;
        return actor;
    }

    public addLevelActor(actor: ScriptHost_T): void {
        const index = this.cacheLevelActorIndices.get((actor as any).actorUuid);

        if (index !== undefined) {
            const previous = this.arrLevelActors[index];

            if (previous === null || previous && previous !== actor) throw new Error(`Level actor '${(actor as any).actorUuid}' already has a different identity`);
            this.arrLevelActors[index] = actor;
        } else if (!this.arrLevelActors.includes(actor)) {
            this.arrLevelActors.push(actor);
            this.arrLevelActorRecords.push(null);
        }
    }

    public removeLevelActor(actor: ScriptHost_T): void {
        const index = this.arrLevelActors.indexOf(actor);

        if (index < 0) throw new Error(`Actor '${actor.scriptClassId}' is absent from '${this.name}'`);
        this.arrLevelActors[index] = null;
    }

    public getDecoLayerAlpha(location: THREE.Vector3, radius: number = 0): number {
        let uuid: string = null;

        for (let i = 0; i < this.bspZones.length; i++) {
            const terrains = this.bspZones[i].zoneInfo.terrains;

            if (!terrains || !terrains.length) continue;
            uuid = terrains[0];
            break;
        }
        if (!uuid) return 0;

        if (!this.cacheTerrainSegments) {
            const segments = new Map<string, Terrain[]>();
            const add = (terrain: Terrain) => {
                if (!segments.has(terrain.terrainInfoUuid)) segments.set(terrain.terrainInfoUuid, []);
                segments.get(terrain.terrainInfoUuid).push(terrain);
            };

            this.zones.traverse(object => {
                if ((object as any).isTerrainBatch) (object as any).sectors.forEach(add);
                else if ((object as any).isTerrain && !(object as any).batchGeometry) add(object as Terrain);
            });
            for (const terrains of segments.values()) terrains.sort((a, b) => a.terrainSectorIndex - b.terrainSectorIndex);
            this.cacheTerrainSegments = segments;
        }

        const terrains = this.cacheTerrainSegments.get(uuid);

        if (!terrains) throw new Error(`TerrainInfo '${uuid}' has no decoded sectors.`);
        const keys = this.arrTerrainSectorKeys;
        keys.length = terrains.length;
        for (let i = 0; i < terrains.length; i++) {
            const terrain = terrains[i];

            if (terrain.terrainSectorIndex !== i) throw new Error(`TerrainInfo '${uuid}' has no sector '${i}'.`);
            const dx = terrain.decorationCenter.x - location.x;
            const dy = terrain.decorationCenter.y - location.y;
            const dz = terrain.decorationCenter.z - location.z;

            keys[i] = (Math.trunc(Math.sqrt(dz * dz + dy * dy + dx * dx)) << 16) + i | 0;
        }
        sortTerrainSectorKeys(keys);
        return terrains[keys[0] & 0xffff].getDecoLayerAlpha(location, radius);
    }

    public getLevelActorByUuid(uuid: string): ScriptHost_T | null {
        const index = this.cacheLevelActorIndices.get(uuid);
        return index === undefined || !this.staticMeshGroup ? null : this.getLevelActor(index);
    }

    public getTerrainInfoActor(uuid: string): ScriptHost_T {
        const index = this.cacheLevelActorIndices.get(uuid);

        if (index === undefined) throw new Error(`Actor '${uuid}' is absent from '${this.name}'.`);
        const info = this.arrLevelActorRecords[index];

        if (!this.scriptVM.isClassChildOf(info.scriptClassId, "engine.TerrainInfo")) throw new Error(`Actor '${uuid}' is not a TerrainInfo.`);
        let actor = this.arrLevelActors[index];

        if (actor === undefined) {
            const object = new Actor(info as any);

            this.setActorScriptRuntime(object);
            this.arrLevelActors[index] = actor = object;
        }
        if (!actor) throw new Error(`Actor '${uuid}' has been removed from '${this.name}'.`);
        return actor;
    }

    public findLevelActorByRealId(realId: number): ScriptHost_T | null {
        for (let i = 0; i < this.arrLevelActors.length; i++) {
            const actor = this.arrLevelActors[i], info = actor === undefined ? this.arrLevelActorRecords[i] : actor;

            if (info && getProperty(info as ScriptHost_T, "L2ServerObjectRealID") === realId) return this.getLevelActor(i);
        }
        return null;
    }

    public getLevelActor(index: number): ScriptHost_T | null {
        if (!Number.isInteger(index) || index < 0 || index >= this.arrLevelActors.length) throw new Error(`Invalid actor slot '${index}' in '${this.name}'`);
        if (this.arrLevelActors[index] !== undefined) return this.arrLevelActors[index];
        if (!this.staticMeshGroup) throw new Error(`Level actors in '${this.name}' are not ready`);

        if (!this.levelActorHostsReady) {
            this.traverse((object: any) => {
                if (object.scriptActor) this.cacheLevelActorObjects.set(object.scriptActor.actorUuid, object.scriptActor);
                else if (object.actorUuid && object.scriptClassId) this.cacheLevelActorObjects.set(object.actorUuid, object);
            });
            this.levelActorHostsReady = true;
        }

        const info = this.arrLevelActorRecords[index];
        let actor = this.cacheLevelActorObjects.get(info.uuid);
        const mesh = this.staticMeshMap.get(info.uuid) as any;

        if (!actor && mesh && mesh.collisionActors) {
            const record = mesh.collisionActors.find((record: any) => record.actor.uuid === info.uuid);

            if (record) actor = mesh.getCollisionActor(record.firstTriangle);
        }
        if (!actor) {
            const object = new Actor(info as any);

            this.setActorScriptRuntime(object);
            actor = object;
        } else {
            if (!(actor as any).findComponent || !(actor as any).findComponent("script")) this.scriptVM.initializeHost(actor, this.decodeLibrary);
            setScriptObjectProperty(actor as any, "Level", this.levelInfoActor);
            setScriptObjectProperty(actor as any, "XLevel", this);
            registerLevelActor(actor);
        }
        if (actor.scriptClassId !== info.scriptClassId) throw new Error(`Actor '${info.uuid}' has class '${actor.scriptClassId}', expected '${info.scriptClassId}'`);
        this.arrLevelActors[index] = actor;
        return actor;
    }

    public moveLevelActors(level: SectorObject): ScriptHost_T[] {
        const actors: ScriptHost_T[] = [];
        const defaultVolume = this.levelInfoActor.getUnrealScriptProperty("PhysicsVolume");

        for (let i = 0; i < this.arrLevelActors.length; i++) {
            const actor = this.arrLevelActors[i];

            if (!actor || this.arrLevelActorRecords[i] || actor === defaultVolume) continue;

            setProperty(actor, "Level", level.levelInfoActor as any);
            updateLevelActor(actor);
            actors.push(actor);
        }

        return actors;
    }

    public releaseLevelActors(): void {
        for (const portal of this.antiPortals) {
            portal.release(false);
            portal.removeFromParent();
        }
        this.antiPortals.length = 0;
        this.zoneVisibility.reset();
        for (const projector of this.projectors) {
            projector.release(false);
            projector.removeFromParent();
        }
        this.projectors.length = 0;
        for (const actor of this.arrLevelActors) if (actor) unregisterLevelActor(actor);
        this.arrLevelActors.length = 0;
        this.arrLevelActorRecords.length = 0;
        this.scriptVM.releaseLevel(this.decodeLibrary);
        this.firstDynamicActor = 0;
        this.hasRearrangedLevelActors = false;
        this.hasInitializedL2GameEvents = false;
        this.arrPendingL2GameEvents.length = 0;
        this.arrL2SeamlessInfos.length = 0;
        this.hiddenActorUuids.clear();
        this.cacheLevelActorObjects.clear();
        this.cacheLevelActorIndices.clear();
    }

    protected setActorScriptRuntime(actor: Actor): void {
        this.scriptVM.setHostLibrary(actor, this.decodeLibrary);
        actor.setScriptRuntime(this.scriptVM, this.physicsVolumeObjectFactory, false);
    }

    public setPhysicsVolumeScriptRuntime(objectFactory: ScriptObjectFactory_T): void {
        this.physicsVolumeObjectFactory = objectFactory;
        this.createZoneInfoActors();
        for (const actor of new Set([this.levelInfoActor, ...this.zoneInfoActors])) this.setActorScriptRuntime(actor);
        for (const projector of this.projectors) this.setActorScriptRuntime(projector);
        for (const portal of this.antiPortals) this.setActorScriptRuntime(portal);
        this.createPhysicsVolumeActors();
        for (const actor of this.physicsVolumeActors) this.setActorScriptRuntime(actor);
        this.createMusicVolumeActors();
        const volume = this.levelInfoActor.getUnrealScriptProperty("PhysicsVolume") as unknown as PhysicsVolume;
        if (volume) this.setActorScriptRuntime(volume);
    }

    public createZoneInfoActors(): void {
        if (this.levelInfoActor) return;
        if (!this.physicsVolumeObjectFactory) throw new Error(`Sector '${this.name}' has no zone script runtime.`);

        const actors = new Map<string, Actor>();
        function create(info: IBaseZoneDecodeInfo) {
            if (actors.has(info.uuid)) return actors.get(info.uuid);
            if (!info.scriptClassId || !info.scriptProperties) throw new Error(`Zone '${info.name}' has no decoded script data.`);

            const actor = new Actor({ uuid: info.uuid, name: info.name, scriptClassId: info.scriptClassId, scriptProperties: info.scriptProperties });
            actors.set(info.uuid, actor);
            return actor;
        }

        this.levelInfoActor = create(this.levelInfo);
        const library = this.decodeLibrary, records = library.levelActors;

        this.arrLevelActors.length = records.length;
        this.arrLevelActorRecords.push(...records);
        for (let index = 0; index < records.length; index++) {
            if (records[index]) this.cacheLevelActorIndices.set(records[index].uuid, index);
            else this.arrLevelActors[index] = null;
        }
        this.scriptVM.setLevelInfo(this.levelInfoActor, this.decodeLibrary);
        setLevelActors(this.levelInfoActor, this);
        for (const info of library.antiPortals || []) {
            const index = this.cacheLevelActorIndices.get(info.uuid);

            if (index === undefined) throw new Error(`AntiPortalActor '${info.uuid}' has no actor slot in '${this.name}'.`);
            const actor = new AntiPortalActor(records[index], info);

            this.antiPortals.push(actor);
            this.add(actor);
        }
        for (const info of library.projectors || []) {
            const index = this.cacheLevelActorIndices.get(info.uuid);

            if (index === undefined) throw new Error(`Projector '${info.uuid}' has no actor slot in '${this.name}'.`);
            const actor = new Projector(records[index], info, decodeProjectorTexture(library, info.material));

            this.projectors.push(actor);
            this.add(actor);
        }
        for (const zone of this.bspZones) this.zoneInfoActors.push(create(zone.zoneInfo));
        for (const actor of actors.values()) setScriptObjectProperty(actor, "Level", this.levelInfoActor as any);
        if (this.levelInfo.physicsVolume) {
            const volume = new PhysicsVolume(this.levelInfo.physicsVolume, this.cacheLevelActorIndices.has(this.levelInfo.physicsVolume.uuid));
            setScriptObjectProperty(volume, "Level", this.levelInfoActor as any);
            setScriptObjectProperty(volume, "bNoDelete", true);
            setScriptObjectProperty(this.levelInfoActor, "PhysicsVolume", volume as any);
            this.setActorScriptRuntime(volume);
        } else if (this.levelInfoActor.getUnrealScriptProperty("PhysicsVolume")) {
            throw new Error(`Level '${this.levelInfo.name}' has an unresolved PhysicsVolume.`);
        }
        for (const actor of actors.values()) this.setActorScriptRuntime(actor);
    }

    public releaseZoneInfoActors(): void {
        if (this.levelInfoActor) {
            const volume = this.levelInfoActor.getUnrealScriptProperty("PhysicsVolume") as unknown as PhysicsVolume;
            if (volume) volume.release(false);
            setScriptObjectProperty(this.levelInfoActor, "PhysicsVolume", null);
        }

        const actors = new Set(this.zoneInfoActors);
        if (this.levelInfoActor) actors.add(this.levelInfoActor);
        for (const actor of actors) actor.release(!actor.getUnrealScriptProperty("bStatic") && !actor.getUnrealScriptProperty("bNoDelete"));
        this.zoneInfoActors.length = 0;
        this.levelInfoActor = null;
    }

    public getDefaultPhysicsVolume(): PhysicsVolume {
        this.createZoneInfoActors();
        const cached = this.levelInfoActor.getUnrealScriptProperty("PhysicsVolume") as unknown as PhysicsVolume;
        if (cached) return cached;

        const info: PhysicsVolumeDecodeInfo_T = { uuid: `${this.levelInfoActor.actorUuid}.DefaultPhysicsVolume`, type: "PhysicsVolume", name: "DefaultPhysicsVolume", objectPath: "Engine.DefaultPhysicsVolume", scriptClassId: "engine.DefaultPhysicsVolume", scriptProperties: {}, bsp: null };
        this.scriptVM.initializeHost(info as any, this.decodeLibrary);
        const volume = new PhysicsVolume(info);
        setScriptObjectProperty(volume, "Level", this.levelInfoActor as any);
        this.setActorScriptRuntime(volume);
        setScriptObjectProperty(this.levelInfoActor, "PhysicsVolume", volume as any);
        setScriptObjectProperty(volume, "Priority", -1e6);
        setScriptObjectProperty(volume, "bNoDelete", true);
        return volume;
    }

    public createPhysicsVolumeActors(): void {
        if (this.physicsVolumeActors.length || !this.physicsVolumes.length) return;
        if (!this.physicsVolumeObjectFactory) throw new Error(`Sector '${this.name}' has no physics volume script runtime.`);

        const cached = this.levelInfoActor.getUnrealScriptProperty("PhysicsVolume") as unknown as PhysicsVolume;
        for (const info of this.physicsVolumes) this.physicsVolumeActors.push(cached && cached.actorUuid === info.uuid ? cached : new PhysicsVolume(info));
        for (const actor of this.physicsVolumeActors) setScriptObjectProperty(actor, "Level", this.levelInfoActor as any);
        for (const actor of this.physicsVolumeActors) this.setActorScriptRuntime(actor);
    }

    public releasePhysicsVolumeActors(): void {
        for (const actor of this.physicsVolumeActors) actor.release(!actor.getUnrealScriptProperty("bStatic") && !actor.getUnrealScriptProperty("bNoDelete"));
        this.physicsVolumeActors.length = 0;
    }

    public createMusicVolumeActors(): void {
        if (this.musicVolumeActors.length || !this.musicVolumeInfos.length) return;

        for (const info of this.musicVolumeInfos) {
            if (!info.scriptClassId || !info.scriptProperties) throw new Error(`Volume '${info.name}' has no decoded script data.`);

            const actor = new MusicVolume(info);
            actor.setUnrealScriptProperty("Level", this.levelInfoActor);
            this.setActorScriptRuntime(actor);
            this.musicVolumeActors.push(actor);
        }
    }

    public releaseMusicVolumeActors(): void {
        for (const actor of this.musicVolumeActors) actor.release(!actor.getUnrealScriptProperty("bStatic") && !actor.getUnrealScriptProperty("bNoDelete"));
        this.musicVolumeActors.length = 0;
    }

    public setLights(lights: DynamicLight[]): this {
        for (const light of lights) {
            const index = this.lightList.length;

            this.lights[light.name] = light;
            this.lightList.push(light);

            if (light.corona) this.coronaLights.push(light);
            if (light.isSunlight || light.isDynamic) this.arrSunAndDynamicLightIndices.push(index);
            if (this.cacheLightIndicesByName.has(light.name)) this.cacheLightIndicesByName.get(light.name)!.push(index);
            else this.cacheLightIndicesByName.set(light.name, [index]);
        }

        return this;
    }

    public getSoundUri(soundName: string): string {
        const entry = (this as any).decodeLibrary?.soundBlobCache?.get(soundName);

        if (!entry?.uri) throw new Error(`Sector '${this.name}' has no decoded sound '${soundName}'.`);

        return entry.uri;
    }

    public getSoundData(soundName: string): Uint8Array | Blob {
        const entry = (this as any).decodeLibrary?.soundBlobCache?.get(soundName);

        if (!entry?.data) throw new Error(`Sector '${this.name}' has no decoded sound '${soundName}'.`);

        return entry.data;
    }

    public getPermeatingLights(bounds: Box3, target: string[], forcedRegionTag: string = "None", forcedRegion: number = 0): string[] {
        this.boxLeafIndices(bounds, arrLightLeaves, forcedRegionTag, forcedRegion);
        target.length = 0;

        for (const index of arrLightLeaves)
            for (const name of this.bspLeaves[index].permeatingLights) if (!target.includes(name)) target.push(name);

        return target;
    }

    public boxLeafIndices(bounds: Box3, target: number[], forcedRegionTag: string = "None", forcedRegion: number = 0): number[] {
        target.length = 0;
        arrLightNodes.length = 0;
        if (!this.bspNodes.length) return target;

        bounds.getCenter(tmpLightCenter);
        bounds.getSize(tmpLightExtent).multiplyScalar(0.5);
        const tag = forcedRegionTag.toLowerCase();
        arrLightNodes.push(0);

        while (arrLightNodes.length) {
            const node = this.bspNodes[arrLightNodes.pop()], plane = node.plane;
            const distance = tmpLightCenter.x * plane.x + tmpLightCenter.y * plane.y + tmpLightCenter.z * plane.z - plane.w;
            const pushOut = Math.abs(tmpLightExtent.x * plane.x) + Math.abs(tmpLightExtent.y * plane.y) + Math.abs(tmpLightExtent.z * plane.z);

            for (let side = 0; side < 2; side++) {
                if ((side ? -distance : distance) >= pushOut) continue;
                const child = side ? node.front : node.back;
                if (child >= 0) {
                    arrLightNodes.push(child);
                    continue;
                }
                if (node.leaves[side] < 0) continue;
                const leaf = this.bspLeaves[node.leaves[side]];
                if (tag === "none") {
                    if (forcedRegion && leaf.zone !== forcedRegion) continue;
                } else if (this.bspZones[leaf.zone].zoneInfo.scriptProperties.ZoneTag.toLowerCase() !== tag) continue;

                target.push(node.leaves[side]);
            }
        }

        return target;
    }

    public getSunLight(): DynamicLight | null {
        for (const index of this.arrSunAndDynamicLightIndices)
            if (this.lightList[index].lightMethod === "Sunlight") return this.lightList[index];

        return null;
    }

    // GetRelevantLights, UnRenderVisibility.cpp line 439: Consider only contains zone-relevant lights.
    public getRelevantLights(position: THREE.Vector3, radius: number, target: DynamicLight[], maxLights: number, allowSunlight: boolean, permeatingLights: string[] = null, isSpecialLit: boolean = false): DynamicLight[] {
        target.length = 0;

        if (!permeatingLights) {
            for (const light of this.lightList) considerLight(light, position, radius, target, maxLights, allowSunlight, isSpecialLit);

            return target;
        }

        let count = 0; // Consider = leaf permeating lights only, never the zone list (sub_919BA0 0x919de0..0x919fe4)
        for (const index of this.arrSunAndDynamicLightIndices) arrLightCandidates[count++] = index;
        for (const name of permeatingLights) {
            const indices = this.cacheLightIndicesByName.get(name);

            if (indices) for (const index of indices) arrLightCandidates[count++] = index;
        }

        for (let i = 1; i < count; i++) {
            const index = arrLightCandidates[i];
            if (index >= arrLightCandidates[i - 1]) continue;

            if (count > 32) {
                arrLightCandidates.length = count;
                arrLightCandidates.sort((a, b) => a - b);
                break;
            }

            let j = i;
            while (j > 0 && arrLightCandidates[j - 1] > index) {
                arrLightCandidates[j] = arrLightCandidates[j - 1];
                j--;
            }
            arrLightCandidates[j] = index;
        }

        for (let i = 0; i < count; i++)
            if (i === 0 || arrLightCandidates[i] !== arrLightCandidates[i - 1]) considerLight(this.lightList[arrLightCandidates[i]], position, radius, target, maxLights, allowSunlight, isSpecialLit);

        return target;
    }

    public constructor() {
        super();

        this.helpers.name = "SectorHelpers";
        this.zones.name = "SectorZones";
        this.pawns.name = "SectorPawns";

        this.add(this.helpers, this.zones, this.pawns);
    }

    public singleLineCheck(query: ScriptTraceQuery_T): ScriptTraceResult_T | null {
        if (!this.physicsManager) throw new Error(`Level '${this.name}' has no collision world.`);
        tmpTraceStart.fromArray(query.start);
        tmpTraceDelta.fromArray(query.end).sub(tmpTraceStart);
        tmpTraceExtent.fromArray(query.extent);
        traceQuery.sourceActor = query.sourceActor;
        const source = query.sourceActor as ICollidable;

        traceQuery.sourceProfile = source.getCollisionProfile ? source.getCollisionProfile() : undefined;
        traceQuery.traceActors = query.traceActors;
        traceQuery.traceMaterial = query.material;
        let hit: CheckResult_T | null;

        try {
            hit = this.physicsManager.singleLineCheck(traceQuery);
        } finally {
            traceQuery.sourceActor = undefined;
            traceQuery.sourceProfile = undefined;
        }

        if (!hit) return null;

        return {
            actor: getScriptActor(hit.actor),
            location: hit.location.toArray().map(Math.fround) as Vector3Arr,
            normal: hit.normal.toArray().map(Math.fround) as Vector3Arr,
            material: query.material ? hit.material : null
        };
    }

    public setBSPInfo(bspZones: IBSPZoneDecodeInfo_T[], bspNodes: IBSPNodeDecodeInfo_T[], bspLeaves: IBSPLeafDecodeInfo_T[], bspAntiPortals: Record<number, BSPBrushPolygonDecodeInfo_T> = {}, bspPortalPolygons: Record<number, BSPBrushPolygonDecodeInfo_T> = {}) {
        this.bspZones = bspZones.map(BSPZoneData.fromInfo);
        this.bspNodes = bspNodes.map(info => BSPNodeData.fromInfo(info, bspAntiPortals[info.antiPortal], bspPortalPolygons[info.portalPolygon]));
        this.hasBSPAntiPortals = Object.keys(bspAntiPortals).length !== 0;
        this.bspLeaves = bspLeaves.map(BSPLeafData.fromInfo);
        this.rangeIgnoredNodes = null;
        this.invalidateDoorPortals();

        let outdoorMask = 1n << 0n;

        this.bspZones.forEach((zone, index) => {
            if (index === 0 || zone.zoneInfo?.isSunAffected) outdoorMask |= 1n << BigInt(index);
        });

        if (outdoorMask === (1n << 0n)) outdoorMask |= 1n << 1n;

        this.outdoorZoneMask = outdoorMask;
        this.backdropZoneMask = 0n;
        for (const node of this.bspNodes)
            if (node.surfFlags & PolyFlags_T.PF_FakeBackdrop && node.zones[1] >= 0) this.backdropZoneMask |= 1n << BigInt(node.zones[1]);
    }

    protected getRangeIgnoredNodes(library: DecodeLibrary): Uint8Array {
        if (this.rangeIgnoredNodes && this.rangeIgnoredBatches === library.staticMeshBatches) return this.rangeIgnoredNodes;

        const leaves = new Uint8Array(this.bspLeaves.length), nodes = new Uint8Array(this.bspNodes.length);
        for (let i = 0; i < library.leafActors.length; i++)
            for (const actor of library.leafActors[i])
                if (actor.type === "StaticMeshActor" && (actor as any).isRangeIgnored) { leaves[i] = 1; break; }

        for (const batch of library.staticMeshBatches?.batches || [])
            for (const element of batch.batchElements)
                if (element.isRangeIgnored && element.leaves)
                    for (const leaf of element.leaves) leaves[leaf] = 1;

        const stack = this.bspNodes.length ? [0] : [], order: number[] = [];
        while (stack.length) {
            const index = stack.pop()!, node = this.bspNodes[index];
            order.push(index);
            if (node.front >= 0) stack.push(node.front);
            if (node.back >= 0) stack.push(node.back);
        }
        for (let i = order.length - 1; i >= 0; i--) {
            const index = order[i], node = this.bspNodes[index];
            nodes[index] = (node.front >= 0 ? nodes[node.front] : leaves[node.leaves[1]]) || (node.back >= 0 ? nodes[node.back] : leaves[node.leaves[0]]) ? 1 : 0;
        }

        this.rangeIgnoredNodes = nodes;
        this.rangeIgnoredBatches = library.staticMeshBatches;
        return nodes;
    }

    public invalidateDoorPortals(): void {
        this.doorPortalVersion++;
        this.doorPortalsDirty = true;
        this.visibilityCacheInitialized = false;
    }

    protected updateDoorPortals(): void {
        if (!this.doorPortalsDirty) return;

        const doors: MovableObject[] = [];
        this.traverse(object => {
            const door = object as MovableObject;

            if (door.isMovableObject && door.isServerControlled() && !door.getUnrealScriptProperty("bInterpolating")) doors.push(door);
        });
        this.blockedDoorPortals.clear();
        for (let i = 0; i < this.bspNodes.length; i++)
            if (isPortalBlocked(this.bspNodes[i], doors)) this.blockedDoorPortals.add(i);

        this.doorPortalsDirty = false;
    }

    protected cacheSectionZoneAmbient = new Map<number, ColorByte | null>();

    // retail clears BSP lightmaps to zone ambient * 0.5 before accumulating light (0x908c80, zone FGetHSV bytes at [zone+0x3E0])
    public getSectionZoneAmbient(sectionIndex: number): ColorByte | null {
        if (this.cacheSectionZoneAmbient.has(sectionIndex)) return this.cacheSectionZoneAmbient.get(sectionIndex);

        let r = 0, g = 0, b = 0;
        const nodeIndices = (this.bspSections?.[sectionIndex] as any)?.nodeIndices;

        if (nodeIndices && this.bspZones) {
            for (const ni of nodeIndices) {
                const node = this.bspNodes[ni];
                if (!node) continue;

                for (const zi of node.zones) {
                    if (!zi) continue;

                    const amb = this.bspZones[zi]?.zoneInfo?.ambient;
                    if (!amb) continue;

                    r = Math.max(r, amb[0]);
                    g = Math.max(g, amb[1]);
                    b = Math.max(b, amb[2]);
                }
            }
        }

        const color = r || g || b ? new ColorByte(r >> 1, g >> 1, b >> 1) : null;
        this.cacheSectionZoneAmbient.set(sectionIndex, color);
        return color;
    }

    public pointRegion(position: THREE.Vector3) {
        if (!this.levelInfoActor) throw new Error(`Sector '${this.name}' has no LevelInfo.`);
        if (this.bspNodes.length === 0) return { Zone: this.levelInfoActor, iLeaf: -1, ZoneNumber: 0 };

        const x = Math.fround(position.x), y = Math.fround(position.y), z = Math.fround(position.z);
        let index = 0;

        while (true) {
            const node = this.bspNodes[index], plane = node.plane;
            const side = y * plane.y + z * plane.z + x * plane.x - plane.w >= 0 ? 1 : 0;
            const child = side ? node.front : node.back;

            if (child >= 0) {
                index = child;
                continue;
            }

            const zone = this.bspZones.length ? node.zones[side] : 0;
            return { Zone: this.zoneInfoActors[zone] || this.levelInfoActor, iLeaf: node.leaves[side], ZoneNumber: zone };
        }
    }

    public findPositionZone(position: THREE.Vector3) {
        if (this.bspNodes.length === 0) return null;

        const findZonePosition = tmpVec4.set(position.x, position.y, position.z, -1);

        let nodeIndex = 0;
        let node: BSPNodeData;
        let side = 0;

        while (true) {
            node = this.bspNodes[nodeIndex];
            const plane = node.plane;
            side = findZonePosition.dot(plane);

            if (node.front >= 0 && side >= 0) nodeIndex = node.front;
            else if (node.back >= 0 && side < 0) nodeIndex = node.back;
            else {
                break;
            }
        }

        const foundZone = side >= 0 ? node.zones[1] : node.zones[0];

        return foundZone;
    }

    public findPositionLeaf(position: THREE.Vector3): number | null {
        if (this.bspNodes.length === 0) return null;

        const findZonePosition = tmpVec4.set(position.x, position.y, position.z, -1);

        let nodeIndex = 0;
        let node: BSPNodeData;

        while (true) {
            node = this.bspNodes[nodeIndex];
            const plane = node.plane;
            const side = findZonePosition.dot(plane);

            if (node.front >= 0 && side >= 0) {
                nodeIndex = node.front;
            } else if (node.back >= 0 && side <= 0) {
                nodeIndex = node.back;
            } else {
                const candidateLeaf = side >= 0 ? node.leaves[1] : node.leaves[0];
                if (candidateLeaf >= 0 && candidateLeaf < this.bspLeaves.length) {
                    return candidateLeaf;
                } else {
                    const fallbackLeaf = side >= 0 ? node.leaves[0] : node.leaves[1];
                    if (fallbackLeaf >= 0 && fallbackLeaf < this.bspLeaves.length) {
                        return fallbackLeaf;
                    }
                }
                return null;
            }
        }
    }

    public setSun(sunMaterial: any) { this.sunTexture = sunMaterial; }

    public getMusicIdAt(position: THREE.Vector3): { musicId: number | null, isLooped: boolean, isForced: boolean } {
        const hits = this.musicVolumeActors[0]?.findComponent<VolumeCollisionComponent>("volumeCollision")?.pointCheck(tmpMusicPosition.copy(position).addScalar(0.01)) ?? this.levelActorUuids; // a point exactly on an octree plane hits nothing
        let selected: IMusicVolumeDecodeInfo = null;

        // ALevelInfo::GetMusicVolume C4 0x1058e8e0: the first hit, then every later forced one; the octree lists its hits last to first
        for (let i = hits.length - 1; i >= 0 && this.musicVolumes; i--) {
            const volume = this.musicVolumes.find(info => info.uuid === hits[i]);

            if (volume && (!selected || volume.isMusicForced) && encompassesVolume(position, volume.bsp)) selected = volume;
        }

        return { musicId: selected ? selected.musicId : null, isLooped: !!selected?.isMusicLooped, isForced: !!selected?.isMusicForced };
    }

    public getWaterVolumeAt(position: THREE.Vector3): IWaterVolumeDecodeInfo | null {
        let selected: IWaterVolumeDecodeInfo = null;

        if (!this.waterVolumes) return selected;

        for (const volume of this.waterVolumes) {
            if (selected && volume.priority < selected.priority) continue;
            if (encompassesVolume(position, volume.bsp)) selected = volume;
        }

        return selected;
    }

    public getActiveZoneMask(cameraPosition: THREE.Vector3, leafIndex?: number | null): bigint {
        if (this.bspNodes.length === 0 || !this.bspLeaves) {
            return (1n << 64n) - 1n;
        }

        if (leafIndex === undefined) leafIndex = this.findPositionLeaf(cameraPosition);

        const cameraZone = leafIndex !== null && leafIndex >= 0 && leafIndex < this.bspLeaves.length
            ? this.bspLeaves[leafIndex].zone
            : this.findPositionZone(cameraPosition);

        if (cameraZone === null || cameraZone < 0) {
            return (1n << 64n) - 1n;
        }

        const cameraZoneBit = 1n << BigInt(cameraZone);
        let activeZoneMask = cameraZoneBit;

        let cameraConnectivity: bigint | null = null;
        if (this.bspZones && cameraZone >= 0 && cameraZone < this.bspZones.length) {
            const zoneData = this.bspZones[cameraZone];
            if (zoneData && zoneData.connectivity) {
                cameraConnectivity = zoneData.connectivity;
            }
        }

        // intersect PVS with connectivity, but invalid PVS (all zones or zero) must not fall back to connectivity - reachability is not visibility
        if (leafIndex !== null && leafIndex >= 0 && leafIndex < this.bspLeaves.length) {
            const leaf = this.bspLeaves[leafIndex];
            const pvsMask = leaf.visibleZones;

            if (pvsMask && pvsMask !== 0n && pvsMask !== (1n << 64n) - 1n) {
                if (cameraConnectivity !== null) {
                    activeZoneMask = pvsMask & cameraConnectivity;
                } else activeZoneMask = pvsMask;

                activeZoneMask |= cameraZoneBit;
            }
        }

        // portals add more zones during traverseBSP, expansion is also constrained to connectivity

        return activeZoneMask;
    }

    protected clipZonePortal(polygon: BSPBrushPolygonDecodeInfo_T, cameraZone: number, source: bigint, targetZone: number): boolean {
        const viewer = this.zoneInfoActors[cameraZone], target = this.zoneInfoActors[targetZone];

        if (viewer && target) {
            if (this.scriptVM.isA(target, "WarpZoneInfo")) return true;

            // Engine.dll 0x91c7d3 checks the view zone's ManualExcludes.
            const excludes = getProperty(viewer, "ManualExcludes") as ScriptHost_T[];
            if (getProperty(viewer, "bLonelyZone") || getProperty(target, "bLonelyZone") || excludes && excludes.includes(target)) {
                this.zoneVisibility.hideBSPPortal(polygon);
                return false;
            }
        }
        return this.zoneVisibility.clipBSPPortal(polygon, source, 1n << BigInt(targetZone));
    }

    public traverseBSP(
        cameraPosition: THREE.Vector3,
        activeZoneMask: bigint,
        cameraFrustum: THREE.Frustum,
        frustumCullingEnabled: boolean = true,
        recursionDepth: number = 0,
        leafOnlyMode: boolean = false,
        topLevelOnly: boolean = false
    ): BSPVisibility_T {
        this.zoneVisibility.reset();
        this.updateDoorPortals();
        const visibleNodes = new Set<number>();
        const visibleLeaves = new Set<number>();

        if (this.bspNodes.length === 0 || !this.nodeZoneMasks) {
            this.lastZoneMask = activeZoneMask;
            return { visibleNodes, visibleLeaves, finalZoneMask: activeZoneMask, zonesAddedThroughPortals: new Set<number>() };
        }

        if (topLevelOnly && frustumCullingEnabled)
            activeZoneMask = this.zoneVisibility.prepare(this, cameraPosition, cameraFrustum, (1n << 64n) - 1n, true);

        if (topLevelOnly && (!frustumCullingEnabled || !(activeZoneMask & ~this.outdoorZoneMask))) {
            if (this.topLevelBSPResult) return this.topLevelBSPResult;

            for (let nodeIndex = 0; nodeIndex < this.bspNodes.length; nodeIndex++) {
                const sectionIndex = this.nodeToSection ? this.nodeToSection[nodeIndex] : -1;
                if (sectionIndex >= 0) {
                    const sectionInfo = this.bspSections ? this.bspSections[sectionIndex] as any : null;
                    if (sectionInfo?.isOutdoor) {
                        visibleNodes.add(nodeIndex);
                    }
                } else if (this.nodeZoneMasks) {
                    if (this.nodeZoneMasks[nodeIndex] & this.outdoorZoneMask) {
                        visibleNodes.add(nodeIndex);
                    }
                }
            }

            if (this.bspLeaves) {
                for (let leafIndex = 0; leafIndex < this.bspLeaves.length; leafIndex++) {
                    const zone = this.bspLeaves[leafIndex].zone;

                    if (zone >= 0 && (this.outdoorZoneMask & (1n << BigInt(zone))))
                        visibleLeaves.add(leafIndex);
                }
            }
            return this.topLevelBSPResult = { visibleNodes, visibleLeaves, finalZoneMask: this.outdoorZoneMask, zonesAddedThroughPortals: new Set<number>() };
        }

        if (leafOnlyMode) {
            if (this.bspLeaves && this.bspLeaves.length > 1) {
                const leaf1 = this.bspLeaves[1];
                if (leaf1 && leaf1.zone >= 0) {
                    visibleLeaves.add(1);
                    for (let nodeIndex = 0; nodeIndex < this.bspNodes.length; nodeIndex++) {
                        const node = this.bspNodes[nodeIndex];
                        if ((node.leaves[0] === 1 || node.leaves[1] === 1) && this.nodeToSection && this.nodeToSection[nodeIndex] !== undefined && this.nodeToSection[nodeIndex] >= 0) {
                            visibleNodes.add(nodeIndex);
                        }
                    }
                }
            }
            return { visibleNodes, visibleLeaves, finalZoneMask: activeZoneMask, zonesAddedThroughPortals: new Set<number>() };
        }

        const cameraPos = tmpVec4.set(cameraPosition.x, cameraPosition.y, cameraPosition.z, -1);
        const library = (this as any).decodeLibrary as DecodeLibrary;
        const rangeIgnoredNodes = library ? this.getRangeIgnoredNodes(library) : null;
        let currentZoneMask = activeZoneMask;

        const cameraZone = this.findPositionZone(cameraPosition);
        const hasViewZone = cameraZone !== null && cameraZone >= 0;
        const cullBSPAntiPortals = this.hasBSPAntiPortals && frustumCullingEnabled;
        const rangeOrigin = this.bspAntiPortalOrigin || cameraPosition;
        let occludedNodes: Set<number>;

        const zoneDepthMap = new Map<number, number>();
        const zonesAddedThroughPortals = new Set<number>();
        const nodeStack = this.arrBSPStack;
        let stackCount = 1;
        nodeStack[0] = 0;
        let previousNodeZoneMask: bigint = null;
        let previousZoneMask: bigint = null;
        let nodeZoneVisible = false;

        while (stackCount > 0) {
            const entry = nodeStack[--stackCount];
            const nodeIndex = entry >= 0 ? entry : -entry - 1;
            const node = this.bspNodes[nodeIndex];

            if (entry >= 0) {
                const nodeZoneMask = this.nodeZoneMasks[nodeIndex];
                if (hasViewZone && (previousNodeZoneMask !== nodeZoneMask || previousZoneMask !== currentZoneMask)) {
                    previousNodeZoneMask = nodeZoneMask;
                    previousZoneMask = currentZoneMask;
                    nodeZoneVisible = !!nodeZoneMask && currentZoneMask !== 0n && (nodeZoneMask === currentZoneMask || !!(nodeZoneMask & currentZoneMask));
                }
                if (hasViewZone && nodeZoneMask && nodeZoneMask !== 0n && currentZoneMask !== 0n) {
                    if (!nodeZoneVisible) {
                        continue;
                    }
                }

                // Model->Bounds(Node.iRenderBound), UnRenderVisibility.cpp lines 1800-1819.
                if (hasViewZone && this.bspGroup && node.iRenderBound !== undefined && node.iRenderBound >= 0 && library?.bspRenderBounds) {
                    const renderBound = library.bspRenderBounds[node.iRenderBound];
                    if (renderBound && renderBound.isValid) {
                        if (!nodeZoneVisible) continue;
                        if (frustumCullingEnabled) {
                            tmpActorBox.min.fromArray(renderBound.min);
                            tmpActorBox.max.fromArray(renderBound.max);
                            if (!cameraFrustum.intersectsBox(tmpActorBox) && (!rangeIgnoredNodes[nodeIndex] || !intersectsActorBounds(renderBound.min, renderBound.max, cameraFrustum, true))) continue;
                        }
                    }
                }

                const planeDot = cameraPos.dot(node.plane);
                const isFront = planeDot > 0;

                const farChild = isFront ? node.back : node.front;
                const nearChild = isFront ? node.front : node.back;

                const farLeafIndex = isFront ? node.leaves[0] : node.leaves[1];
                const nearLeafIndex = isFront ? node.leaves[1] : node.leaves[0];

                if (farChild >= 0) {
                    nodeStack[stackCount++] = farChild;
                } else {
                    if (farLeafIndex >= 0 && farLeafIndex < (this.bspLeaves?.length || 0)) {
                        const leaf = this.bspLeaves[farLeafIndex];
                        if (leaf && leaf.zone >= 0) {
                            visibleLeaves.add(farLeafIndex);
                        }
                    }
                }

                nodeStack[stackCount++] = -nodeIndex - 1;

                if (nearChild >= 0) {
                    nodeStack[stackCount++] = nearChild;
                } else {
                    if (nearLeafIndex >= 0 && nearLeafIndex < (this.bspLeaves?.length || 0)) {
                        const leaf = this.bspLeaves[nearLeafIndex];
                        if (leaf && leaf.zone >= 0) {
                            visibleLeaves.add(nearLeafIndex);
                        }
                    }
                }

            } else { // pass === "plane"
                let current: number = nodeIndex;

                while (current >= 0) {
                    const currentNode = this.bspNodes[current];

                    const nodeZone0 = currentNode.zones[0];
                    const nodeZone1 = currentNode.zones[1];
                    const hasPortalFlag = currentNode.surfFlags !== undefined && (currentNode.surfFlags & PolyFlags_T.PF_Portal) !== 0;

                    if (hasViewZone && hasPortalFlag && nodeZone0 >= 0 && nodeZone1 >= 0 && nodeZone0 !== nodeZone1) {
                        const planeDot = cameraPos.dot(currentNode.plane);
                        const isFront = planeDot > 0;

                        const currentZone = isFront ? nodeZone1 : nodeZone0;
                        const oppositeZone = isFront ? nodeZone0 : nodeZone1;

                        const currentZoneBit = 1n << BigInt(currentZone);
                        const isCurrentZoneActive = !!(currentZoneBit & currentZoneMask);

                        const portalSphere = currentNode.exclusiveSphereBound;
                        // shortcut: retain indoor-to-outdoor visibility until indoor BSP boundary visibility is verified.
                        const isDoorOccluded = !!(currentZoneBit & this.outdoorZoneMask) && !(this.outdoorZoneMask & (1n << BigInt(oppositeZone))) && this.blockedDoorPortals.has(current) && Math.abs(planeDot) > portalSphere.radius;

                        const portalVisible = isCurrentZoneActive &&
                            !isDoorOccluded &&
                            (!frustumCullingEnabled || cameraFrustum.intersectsSphere(portalSphere)) &&
                            (!cullBSPAntiPortals || (cameraZone > 0 && currentNode.portalPolygon
                                ? this.clipZonePortal(currentNode.portalPolygon, cameraZone, currentZoneBit, oppositeZone)
                                : !this.zoneVisibility.isBSPSphereOccluded(currentZoneBit, portalSphere)));

                        if (!leafOnlyMode && portalVisible && oppositeZone >= 0 && oppositeZone < 64) {
                            const alreadyAdded = !!(currentZoneMask & (1n << BigInt(oppositeZone)));

                            if (!alreadyAdded) {
                                // ue2 bases new-zone recursion depth on the *current* zone's depth, min-depth across active zones would flatten multi-portal chains to depth 1
                                const sourceDepth = zoneDepthMap.get(currentZone) ?? recursionDepth;

                                // connectivity is per-zone, expand only into connected zones
                                let isConnected = true;
                                if (this.bspZones && currentZone >= 0 && currentZone < this.bspZones.length) {
                                    const zoneData = this.bspZones[currentZone];
                                    if (zoneData && zoneData.connectivity) {
                                        isConnected = !!(zoneData.connectivity & (1n << BigInt(oppositeZone)));
                                    }
                                }

                                if (isConnected) {
                                    const newDepth = sourceDepth + 1;

                                    if (newDepth < MAX_RECURSION_DEPTH) {
                                        currentZoneMask |= (1n << BigInt(oppositeZone));
                                        zoneDepthMap.set(oppositeZone, newDepth);
                                        zonesAddedThroughPortals.add(oppositeZone);
                                    }
                                }
                            }
                        }
                    }

                    let isInFrustum = true;
                    if (frustumCullingEnabled) {
                        isInFrustum = cameraFrustum.intersectsSphere(currentNode.exclusiveSphereBound);
                    }

                    if (isInFrustum && cullBSPAntiPortals && (currentNode.antiPortal || this.zoneVisibility.hasBSPAntiPortals)) {
                        const front = cameraPos.dot(currentNode.plane) > 0;
                        const sourceZone = currentNode.zones[front ? 1 : 0];
                        const zoneMask = 1n << BigInt(cameraZone > 0 ? sourceZone : 0);
                        const sphere = currentNode.exclusiveSphereBound;
                        if (this.zoneVisibility.isBSPSphereOccluded(zoneMask, sphere)) {
                            isInFrustum = false;
                            if (this.nodeToSection && this.nodeToSection[current] >= 0) {
                                if (!occludedNodes) occludedNodes = new Set();
                                occludedNodes.add(current);
                            }
                        }
                        else if (currentNode.antiPortal && !(cameraZone && hasPortalFlag) && (!cameraZone || front || currentNode.surfFlags & (PolyFlags_T.PF_TwoSided | PolyFlags_T.PF_Unused5)) && (zoneMask & currentZoneMask))
                            this.zoneVisibility.addBSPAntiPortal(currentNode.antiPortal, cameraPosition, rangeOrigin, this.bspAntiPortalRange, sphere, 1n << BigInt(sourceZone));
                    }

                    if (isInFrustum && this.nodeToSection && this.nodeToSection[current] !== undefined && this.nodeToSection[current] >= 0) {
                        visibleNodes.add(current);
                    }

                    current = currentNode.iPlane;
                }
            }
        }

        if (frustumCullingEnabled) {
            currentZoneMask = this.zoneVisibility.prepare(this, cameraPosition, cameraFrustum, currentZoneMask, topLevelOnly);
            this.zoneVisibility.prepareAntiPortals(this, cameraPosition, cameraFrustum, currentZoneMask);
            if (this.zoneVisibility.active || this.zoneVisibility.hasActorAntiPortals) visibleNodes.forEach(nodeIndex => {
                const node = this.bspNodes[nodeIndex];
                const mask = (1n << BigInt(node.zones[0])) | (1n << BigInt(node.zones[1]));
                node.exclusiveSphereBound.getBoundingBox(tmpActorBox);
                if (!this.zoneVisibility.intersectsBox(mask, tmpActorBox, false)) visibleNodes.delete(nodeIndex);
            });
        }

        if (this.cachedLeafZoneMask !== currentZoneMask) {
            this.cacheLeafZoneVisibility.clear();
            this.cachedLeafZoneMask = currentZoneMask;
        }
        visibleLeaves.forEach(leafIndex => {
            const leaf = this.bspLeaves[leafIndex];
            if (!leaf || leaf.zone < 0) { visibleLeaves.delete(leafIndex); return; }

            let visible = this.cacheLeafZoneVisibility.get(leaf.zone);
            if (visible === undefined) {
                visible = !!(currentZoneMask & (1n << BigInt(leaf.zone)));
                this.cacheLeafZoneVisibility.set(leaf.zone, visible);
            }
            if (!visible) visibleLeaves.delete(leafIndex);
        });

        this.lastZoneMask = currentZoneMask;
        return { visibleNodes, visibleLeaves, finalZoneMask: currentZoneMask, zonesAddedThroughPortals, occludedNodes };
    }



    public updateVisibleBSPSections(cameraPosition: THREE.Vector3, cameraFrustum: THREE.Frustum, frustumCullingEnabled: boolean = true) {
        if (!this.bspGroup || !this.bspSections || !this.nodeToSection) return;

        const cameraLeaf = this.findPositionLeaf(cameraPosition);
        const isCameraInSector = cameraLeaf !== null && cameraLeaf >= 0;

        this.helpers.visible = isCameraInSector;

        const leafOnlyMode = !isCameraInSector;

        const activeZoneMask = leafOnlyMode ? this.outdoorZoneMask : this.getActiveZoneMask(cameraPosition, cameraLeaf);

        let currentZone: number | null = null;
        const leafIndex = cameraLeaf;
        if (leafIndex !== null && leafIndex >= 0 && leafIndex < this.bspLeaves.length) {
            currentZone = this.bspLeaves[leafIndex].zone;
        }
        if (currentZone === null || currentZone < 0) {
            currentZone = this.findPositionZone(cameraPosition);
        }

        const zoneChanged = currentZone !== null && currentZone >= 0 && (this.lastLoggedZone === null || this.lastLoggedZone !== currentZone);
        const leafChanged = leafIndex !== null && leafIndex >= 0 && (this.lastLoggedLeaf === null || this.lastLoggedLeaf !== leafIndex);

        if (zoneChanged || leafChanged) {
            if (zoneChanged) {
                const previousZone = this.lastLoggedZone !== null ? this.lastLoggedZone : "unknown";
                console.log(`[Zone Change] Zone: ${previousZone} -> ${currentZone}`);
                this.lastLoggedZone = currentZone;
            }
            if (leafChanged) {
                const previousLeaf = this.lastLoggedLeaf !== null ? this.lastLoggedLeaf : "unknown";
                console.log(`[Leaf Change] Leaf: ${previousLeaf} -> ${leafIndex}`);
                this.lastLoggedLeaf = leafIndex;
            }
        }

        const { visibleNodes, finalZoneMask, occludedNodes } = this.traverseBSP(cameraPosition, activeZoneMask, cameraFrustum, frustumCullingEnabled, 0, leafOnlyMode);
        this.occludedBSPNodes = occludedNodes;

        const visibleSections = new Set<number>();
        visibleNodes.forEach(nodeIndex => {
            const sectionIndex = this.nodeToSection![nodeIndex];
            if (sectionIndex !== undefined && sectionIndex >= 0) {
                visibleSections.add(sectionIndex);
            }
        });

        let visibleMeshCount = 0;
        const visibleMeshNames: string[] = [];
        const hiddenMeshNames: string[] = [];
        this.bspGroup.children.forEach((child) => {
            if (child instanceof Mesh && (child as any).sectionIndex !== undefined) {
                const sectionIndex = (child as any).sectionIndex;
                const wasVisible = child.visible;
                child.visible = visibleSections.has(sectionIndex);
                if (child.visible) {
                    visibleMeshCount++;
                    if (!wasVisible) visibleMeshNames.push(`${child.name || `Section_${sectionIndex}`}`);
                } else {
                    if (wasVisible) hiddenMeshNames.push(`${child.name || `Section_${sectionIndex}`}`);
                }
            }
        });
        this.sortTranslucentBSP(cameraPosition);

        if (zoneChanged && currentZone !== null && currentZone >= 0) {
            const finalActiveZones: number[] = [];
            for (let i = 0; i < 64; i++) {
                if (finalZoneMask & (1n << BigInt(i))) {
                    finalActiveZones.push(i);
                }
            }
            console.log(`[BSP Visibility] Zone: ${currentZone}, Active zones: [${finalActiveZones.join(', ')}], Visible nodes: ${visibleNodes.size}, Visible sections: ${visibleSections.size}/${this.bspSections!.length}, Visible meshes: ${visibleMeshCount}`);
        }
    }

    protected animatedLights?: DynamicLight[];
    protected lastLightEnvVersion = -1;

    public prepareLights(environment: L2Environment): void {
        if (this.lastLightEnvVersion !== environment.getEnvVersion()) this.updateLights(environment);
    }

    protected updateLights(environment: L2Environment) {
        const envVersion = environment.getEnvVersion();

        if (this.lastLightEnvVersion !== envVersion || !this.animatedLights) {
            this.lastLightEnvVersion = envVersion;
            this.animatedLights = [];

            for (const light of Object.values(this.lights)) {
                light.update(environment, this.brightness);

                if (light.isDynamic || light.isTimeBased) {
                    this.animatedLights.push(light);
                } else {
                    light.needsUpdate = false;
                }
            }
            return;
        }

        for (const light of this.animatedLights) light.update(environment, this.brightness);
    }

    protected isVisibilityCacheValid(environment: L2Environment, cameraPosition: Vector3, cameraFrustum: THREE.Frustum, frustumCullingEnabled: boolean, topLevelOnly: boolean, staticMeshCullDistanceSq: number, emitterCullDistanceSq: number, clippingRanges: SectorClippingRanges_T | null) {
        const envVersion = environment.getEnvVersion();
        const timeStep = Math.floor(environment.getTimeOfDay() * 600);
        let unchanged = this.visibilityCacheInitialized
            && this.visibilityCachePosition.equals(cameraPosition)
            && this.visibilityCacheFrustumCulling === frustumCullingEnabled
            && this.visibilityCacheTopLevelOnly === topLevelOnly
            && this.visibilityCacheDistanceSq === staticMeshCullDistanceSq
            && this.visibilityCacheEmitterDistanceSq === emitterCullDistanceSq
            && this.visibilityCacheClippingRanges === clippingRanges
            && this.visibilityCacheEnvVersion === envVersion
            && this.visibilityCacheTimeStep === timeStep;

        for (let i = 0, offset = 0; unchanged && i < cameraFrustum.planes.length; i++) {
            const plane = cameraFrustum.planes[i];
            unchanged = this.visibilityCachePlanes[offset++] === plane.normal.x
                && this.visibilityCachePlanes[offset++] === plane.normal.y
                && this.visibilityCachePlanes[offset++] === plane.normal.z
                && this.visibilityCachePlanes[offset++] === plane.constant;
        }

        if (unchanged) return true;

        this.visibilityCacheInitialized = true;
        this.visibilityCachePosition.copy(cameraPosition);
        this.visibilityCacheFrustumCulling = frustumCullingEnabled;
        this.visibilityCacheTopLevelOnly = topLevelOnly;
        this.visibilityCacheDistanceSq = staticMeshCullDistanceSq;
        this.visibilityCacheEmitterDistanceSq = emitterCullDistanceSq;
        this.visibilityCacheClippingRanges = clippingRanges;
        this.visibilityCacheEnvVersion = envVersion;
        this.visibilityCacheTimeStep = timeStep;

        for (let i = 0, offset = 0; i < cameraFrustum.planes.length; i++) {
            const plane = cameraFrustum.planes[i];
            this.visibilityCachePlanes[offset++] = plane.normal.x;
            this.visibilityCachePlanes[offset++] = plane.normal.y;
            this.visibilityCachePlanes[offset++] = plane.normal.z;
            this.visibilityCachePlanes[offset++] = plane.constant;
        }

        return false;
    }

    public updateFade(step: number): boolean {
        const fade = Math.min(Math.max(this.fade + step, 0), 1);
        const meshFade = this.staticMeshGroup
            ? Math.min(Math.max(this.meshFade + step, 0), fade)
            : 0;

        if (fade === this.fade && meshFade === this.meshFade)
            return false;

        this.fade = fade;
        this.meshFade = meshFade;
        this.fadeAttribute.setX(0, fade).needsUpdate = true;
        this.meshFadeAttribute.setX(0, meshFade).needsUpdate = true;

        this.traverse(object => {
            const mesh = object as any;
            const attribute = mesh.isBatch
                ? this.meshFadeAttribute
                : mesh.isTerrainBatch || mesh.isBSPSection
                    ? this.fadeAttribute
                    : null;

            if (attribute && mesh.geometry.getAttribute("sectorFade") !== attribute)
                mesh.geometry.setAttribute("sectorFade", attribute);
        });

        return true;
    }

    public setSortTransparent(enabled: boolean) {
        if (this.sortTransparent === enabled) return;

        this.sortTransparent = enabled;
        this.visibilityCacheInitialized = false;
        if (this.staticMeshGroup) this.staticMeshGroup.traverse(object => {
            const mesh = object as LitActorMesh;
            if (!mesh.sortedIndexBuffers) return;

            cacheBatchPacking.delete(mesh.geometry);
            if (mesh.elemVisibility) mesh.elemVisibility.fill(2);
            if (!enabled) mesh.sortedIndexBuffers.forEach(buffer => buffer.dispose());
        });
    }

    public setStaticMeshLod(enabled: boolean) {
        if (this.staticMeshLod === enabled) return;
        this.staticMeshLod = enabled;
        this.visibilityCacheInitialized = false;
    }

    public setRenderDeco(enabled: boolean, extended = false) {
        if (this.renderDeco === enabled && this.extendedGroundDetail === extended) return;

        this.renderDeco = enabled;
        this.extendedGroundDetail = extended;
        this.visibilityCacheInitialized = false;
    }

    public getTranslucentBSP() {
        if (this.arrTranslucentBSP) return this.arrTranslucentBSP;

        this.arrTranslucentBSP = [];
        for (const child of this.bspGroup.children as THREE.Mesh[]) {
            if ((child as any).priority !== "transparent" || !child.geometry.index) continue;

            this.arrTranslucentBSP.push(getBSPSectionIndices(child));
        }

        this.arrTranslucentBSPNodes = buildTranslucentBSPTree(this.bspNodes, this.arrTranslucentBSP);
        return this.arrTranslucentBSP;
    }

    public sortTranslucentBSP(cameraPosition: THREE.Vector3) { // Engine 0x1064d596: translucent nodes are prepended during the front-to-back walk, so 0x106523ec draws them back to front
        const occluded = this.occludedBSPNodes;
        if (occluded) for (const mesh of this.bspGroup.children as Mesh[]) {
            if (!mesh.visible || (mesh as any).priority !== "opaque" || this.cacheOpaqueBSPIndices.has(mesh)) continue;
            if (this.bspSections[(mesh as any).sectionIndex].nodeIndices.some(node => occluded.has(node)))
                this.cacheOpaqueBSPIndices.set(mesh, getBSPSectionIndices(mesh));
        }
        for (const section of this.cacheOpaqueBSPIndices.values())
            if (section.mesh.visible) packBSPSection(section, occluded);

        const sections = this.getTranslucentBSP();
        let hasVisible = false;

        for (const section of sections) if (section.mesh.visible && section.order.length > 1) { hasVisible = true; break; }
        if (!hasVisible || !this.bspNodes.length) return;

        const nodes = this.bspNodes;
        const tree = this.arrTranslucentBSPNodes;
        const ranks = this.arrBSPRanks || (this.arrBSPRanks = new Int32Array(nodes.length));
        const x = cameraPosition.x, y = cameraPosition.y, z = cameraPosition.z;
        let top = 0, rank = 0;

        if (!tree.length) return;
        arrBSPStack[top++] = tree.length - 1;
        while (top > 0) {
            const entry = arrBSPStack[--top];

            if (entry < 0) {
                let lastRank = rank;
                for (let coplanar = tree[~entry].index; coplanar >= 0; coplanar = nodes[coplanar].iPlane) lastRank++;
                rank = lastRank;
                for (let coplanar = tree[~entry].index; coplanar >= 0; coplanar = nodes[coplanar].iPlane) ranks[coplanar] = --lastRank;
                continue;
            }

            const node = tree[entry], plane = node.plane;
            const isFront = x * plane.x + y * plane.y + z * plane.z - plane.w > 0;
            const near = isFront ? node.front : node.back, far = isFront ? node.back : node.front;

            if (top + 3 > arrBSPStack.length) {
                const grown = new Int32Array(arrBSPStack.length * 2);
                grown.set(arrBSPStack);
                arrBSPStack = grown;
            }
            if (near >= 0) arrBSPStack[top++] = near;
            arrBSPStack[top++] = ~entry;
            if (far >= 0) arrBSPStack[top++] = far;
        }

        for (const section of sections) {
            if (!section.mesh.visible || section.order.length <= 1) continue;

            const { order, nodes: sectionNodes } = section;

            let isChanged = false;

            for (let i = 1; i < order.length; i++) if (ranks[sectionNodes[order[i - 1]]] > ranks[sectionNodes[order[i]]]) { isChanged = true; break; }
            if (isChanged) order.sort((a, b) => ranks[sectionNodes[a]] - ranks[sectionNodes[b]]);
            packBSPSection(section, occluded, isChanged);
        }
    }

    protected getStaticMeshActorViewAlpha(uuid: string, x: number, y: number, camera: Vector3, range: number, now: number, auxiliary: boolean): number {
        const distanceSq = (x - camera.x) ** 2 + (y - camera.y) ** 2;

        if (auxiliary) return distanceSq < (range + ACTOR_VIEW_BAND) ** 2 ? 255 : -1;
        let view = this.staticMeshActorViews.get(uuid);

        if (!view) this.staticMeshActorViews.set(uuid, view = { type: EActorViewType_T.EAVT_None, start: now, alpha: 255 });
        let previous = view.type;
        let elapsed = Math.max(0, now - view.start);

        if (elapsed >= ACTOR_VIEW_DURATION) {
            if (previous === EActorViewType_T.EAVT_InSighting) previous = EActorViewType_T.EAVT_InSight;
            if (previous === EActorViewType_T.EAVT_OutSighting) previous = EActorViewType_T.EAVT_OutSight;
        }

        const type = distanceSq <= (range - ACTOR_VIEW_BAND) ** 2 ? EActorViewType_T.EAVT_InSight
            : distanceSq < range ** 2 ? EActorViewType_T.EAVT_InSighting
            : distanceSq < (range + ACTOR_VIEW_BAND) ** 2 ? EActorViewType_T.EAVT_OutSighting : EActorViewType_T.EAVT_OutSight;
        const inSight = type <= EActorViewType_T.EAVT_InSighting;

        // AActor::SetActorViewType C4 0x104f4780
        if (previous === EActorViewType_T.EAVT_None || inSight !== (previous <= EActorViewType_T.EAVT_InSighting)) {
            const reverse = previous === EActorViewType_T.EAVT_InSighting && type === EActorViewType_T.EAVT_OutSighting || previous === EActorViewType_T.EAVT_OutSighting && type === EActorViewType_T.EAVT_InSighting;

            elapsed = reverse ? ACTOR_VIEW_DURATION - elapsed : 0;
            view.start = now - elapsed;
            previous = type;
        }

        view.type = previous;
        if (previous === EActorViewType_T.EAVT_InSighting || previous === EActorViewType_T.EAVT_OutSighting) {
            this.staticMeshActorViewTransitioning = true;
            const fraction = Math.min(1, elapsed / ACTOR_VIEW_DURATION);

            view.alpha = Math.trunc(Math.fround((previous === EActorViewType_T.EAVT_InSighting ? fraction : 1 - fraction) * 255));
        } else view.alpha = previous === EActorViewType_T.EAVT_InSight ? 255 : -1;

        return view.alpha;
    }

    protected setStaticMeshActorViewAlpha(mesh: LitActorMesh, alpha: number): void {
        let materials = this.cacheActorViewMaterials.get(mesh);

        if (alpha < 0 || alpha === 255) {
            if (materials && mesh.material === materials.fade) mesh.material = materials.source;
            return;
        }

        if (!materials || mesh.material !== materials.source && mesh.material !== materials.fade) {
            const source = mesh.material;
            const fade = Array.isArray(source) ? source.map(material => this.createActorViewMaterial(material, false)) : this.createActorViewMaterial(source, false);

            this.cacheActorViewMaterials.set(mesh, materials = { source, fade });
        }

        const { source, fade } = materials;
        if (Array.isArray(fade)) {
            for (let i = 0; i < fade.length; i++)
                if (fade[i] !== (source as Material[])[i]) (fade[i] as MeshStaticMaterial).uniforms.texModifierAlpha.value = alpha / 255;
        } else if (fade !== source) (fade as MeshStaticMaterial).uniforms.texModifierAlpha.value = alpha / 255;
        mesh.material = fade;
    }

    protected createActorViewMaterial(material: Material, batched: boolean): Material {
        const source = material as MeshStaticMaterial;
        if (!source.isStaticMeshMaterial) return material;

        let fade = batched ? this.cacheBatchActorViewMaterials.get(source) : null;
        if (!fade) {
            fade = source.createActorViewMaterial(batched);
            if (batched) this.cacheBatchActorViewMaterials.set(source, fade);
            this.actorViewMaterials.add(fade);
        }

        return fade;
    }

    protected getBatchActorView(mesh: LitActorMesh): BatchActorView_T {
        let view = this.cacheBatchActorViews.get(mesh);
        if (view) return view;

        const base = mesh.material, source = Array.isArray(base) ? base : [base];
        const alpha = new Uint8Array(mesh.batchElements.length).fill(255);
        const attribute = new BufferAttribute(new Uint8Array(mesh.geometry.getAttribute("position").count).fill(255), 1, true).setUsage(DynamicDrawUsage);

        mesh.geometry.setAttribute("actorViewAlpha", attribute);
        this.cacheBatchActorViews.set(mesh, view = { alpha, attribute, base, source, materials: source.slice(), slots: new Map() });
        return view;
    }

    protected getBatchActorViewSlot(mesh: LitActorMesh, view: BatchActorView_T, index: number): number {
        let slot = view.slots.get(index);
        if (slot !== undefined) {
            if (slot !== index) mesh.material = view.materials;
            return slot;
        }

        const source = view.source[index], fade = this.createActorViewMaterial(source, true);

        slot = fade === source ? index : view.materials.push(fade) - 1;
        view.slots.set(index, slot);
        if (slot !== index) mesh.material = view.materials;
        return slot;
    }

    public disposeStaticMeshActorViews(): void {
        for (const material of this.actorViewMaterials)
            if (!this.retainedResources.has(material)) material.dispose();
        this.actorViewMaterials.clear();
        this.cacheBatchActorViewMaterials.clear();
        this.staticMeshActorViews.clear();
    }

    public updateVisibility(environment: L2Environment, cameraPosition: THREE.Vector3, cameraFrustum: THREE.Frustum, frustumCullingEnabled: boolean = true, topLevelOnly: boolean = false, staticMeshCullDistanceSq: number = Infinity, emitterCullDistanceSq: number = Infinity, auxiliary = false, now = performance.now(), clippingRanges: SectorClippingRanges_T | null = null) {
        if (!auxiliary) this.updateLights(environment);

        if (this.isVisibilityCacheValid(environment, cameraPosition, cameraFrustum, frustumCullingEnabled, topLevelOnly, staticMeshCullDistanceSq, emitterCullDistanceSq, clippingRanges) && !this.lodTransitioning && !this.staticMeshActorViewTransitioning) {
            if (this.terrainRenderables) for (const terrain of this.terrainRenderables.stitched)
                if (terrain.needsStitchedLightingUpdate()) terrain.update(this, environment);
            return;
        }

        if (!auxiliary) {
            this.lodTransitioning = false;
            this.staticMeshActorViewTransitioning = false;
            if (!clippingRanges) this.staticMeshActorViews.clear();
        }
        const library = (this as any).decodeLibrary as DecodeLibrary;

        if (!this.bspGroup && !this.staticMeshGroup) {
            this.updateTerrainSectors(environment, cameraPosition, cameraFrustum, frustumCullingEnabled, true, 0n, clippingRanges?.terrain);
            return;
        }

        const cameraLeaf = this.findPositionLeaf(cameraPosition);
        const isCameraInSector = cameraLeaf !== null && cameraLeaf >= 0;

        this.helpers.visible = isCameraInSector;

        const leafOnlyMode = !isCameraInSector;
        const activeZoneMask = leafOnlyMode ? this.outdoorZoneMask : this.getActiveZoneMask(cameraPosition, cameraLeaf);

        let currentZone: number | null = null;
        const leafIndex = cameraLeaf;
        if (leafIndex !== null && leafIndex >= 0 && leafIndex < this.bspLeaves.length) {
            currentZone = this.bspLeaves[leafIndex].zone;
        }
        if (currentZone === null || currentZone < 0) {
            currentZone = this.findPositionZone(cameraPosition);
        }

        const zoneChanged = currentZone !== null && currentZone >= 0 && (this.lastLoggedZone === null || this.lastLoggedZone !== currentZone);
        const leafChanged = leafIndex !== null && leafIndex >= 0 && (this.lastLoggedLeaf === null || this.lastLoggedLeaf !== leafIndex);

        if (!auxiliary && (zoneChanged || leafChanged)) {
            if (zoneChanged) {
                const previousZone = this.lastLoggedZone !== null ? this.lastLoggedZone : "unknown";
                console.log(`[Zone Change] Zone: ${previousZone} -> ${currentZone}`);
                this.lastLoggedZone = currentZone;
            }
            if (leafChanged) {
                const previousLeaf = this.lastLoggedLeaf !== null ? this.lastLoggedLeaf : "unknown";
                console.log(`[Leaf Change] Leaf: ${previousLeaf} -> ${leafIndex}`);
                this.lastLoggedLeaf = leafIndex;
            }
        }

        const { visibleNodes, visibleLeaves, finalZoneMask, occludedNodes } = this.traverseBSP(
            cameraPosition,
            activeZoneMask,
            cameraFrustum,
            frustumCullingEnabled,
            0,
            leafOnlyMode,
            topLevelOnly
        );

        this.visibleLeaves = visibleLeaves;
        this.occludedBSPNodes = occludedNodes;

        if (this.bspGroup && this.bspSections && this.nodeToSection) {
            const visibleSections = new Set<number>();
            visibleNodes.forEach(nodeIndex => {
                const sectionIndex = this.nodeToSection![nodeIndex];
                if (sectionIndex !== undefined && sectionIndex >= 0) {
                    visibleSections.add(sectionIndex);
                }
            });
            let visibleMeshCount = 0;
            let bspAmbientColor: ColorByte | null = null;
            let bspLightmapColor: ColorByte | null = null;
            if (environment) {
                bspAmbientColor = environment.getAmbientPlaneBSPLightHalved(tmpColorByte);
                const sunColor = environment.getBaseColorPlaneBSPSunLightScaled(tmpColorByte2);
                bspAmbientColor.set(bspAmbientColor.r + sunColor.r, bspAmbientColor.g + sunColor.g, bspAmbientColor.b + sunColor.b, bspAmbientColor.a);
                bspLightmapColor = environment.getAmbientPlaneBSPLight(tmpColorByte2);
            }

            let outdoorCount = 0, indoorCount = 0;
            this.bspGroup.children.forEach((child) => {
                if (child instanceof Mesh && (child as any).sectionIndex !== undefined) {
                    const sectionIndex = (child as any).sectionIndex;
                    let visible = visibleSections.has(sectionIndex);

                    if (visible && topLevelOnly && frustumCullingEnabled) {
                        if (!child.geometry.boundingSphere) child.geometry.computeBoundingSphere();
                        tmpSphere.copy(child.geometry.boundingSphere).applyMatrix4(child.matrixWorld);
                        visible = cameraFrustum.intersectsSphere(tmpSphere);
                    }

                    child.visible = visible;
                    if (child.visible) {
                        const sectionInfo = this.bspSections![sectionIndex] as any;
                        const isOutdoor = sectionInfo?.isOutdoor;

                        if (isOutdoor) outdoorCount++; else indoorCount++;

                        let material = child.material;

                        const sectionZoneAmbient = isOutdoor ? null : this.getSectionZoneAmbient(sectionIndex);

                        const applyAmbient = (m: any) => {
                            if (m.updateLightmap) m.updateLightmap(isOutdoor && environment ? environment.getTimeOfDay() : 0);
                            if (m?.uniforms?.ambient?.value?.color) {
                                if (isOutdoor && bspLightmapColor && hasLightmap(m) && !sectionInfo.isUnlit && !sectionInfo.isWaterSheet) {
                                    bspLightmapColor.toFloats(m.uniforms.ambient.value.color);
                                    if (m.defines.USE_BSP_AMBIENT === undefined) {
                                        m.defines.USE_BSP_AMBIENT = "";
                                        m.defines.USE_AMBIENT = "";
                                        m.needsUpdate = true;
                                    }
                                } else if (isOutdoor && bspAmbientColor && !hasLightmap(m)) {
                                    bspAmbientColor.toFloats(m.uniforms.ambient.value.color);
                                    if (m.defines && m.defines.USE_AMBIENT === undefined) {
                                        m.defines.USE_AMBIENT = "";
                                        m.needsUpdate = true;
                                    }
                                } else if (sectionZoneAmbient && !hasLightmap(m)) {
                                    sectionZoneAmbient.toFloats(m.uniforms.ambient.value.color);
                                    if (m.defines && m.defines.USE_AMBIENT === undefined) {
                                        m.defines.USE_AMBIENT = "";
                                        m.needsUpdate = true;
                                    }
                                } else {
                                    m.uniforms.ambient.value.color.setRGB(1, 1, 1);
                                }
                            } else if (m?.color) {
                                if (isOutdoor && bspAmbientColor) bspAmbientColor.toFloats(m.color);
                                else m.color.setHex(0xffffff);
                            }
                        };

                        if (Array.isArray(material)) {
                            material.forEach(applyAmbient);
                        } else {
                            applyAmbient(material);
                        }

                        visibleMeshCount++;
                    }
                }
            });

            // if (!auxiliary && zoneChanged && bspAmbientColor) {
            //     console.log(`[BSP Ambient] Outdoor: ${outdoorCount}, Indoor: ${indoorCount}, Color: rgb(${bspAmbientColor.r.toFixed(2)}, ${bspAmbientColor.g.toFixed(2)}, ${bspAmbientColor.b.toFixed(2)})`);
            // }

            this.sortTranslucentBSP(cameraPosition);

            if (zoneChanged && currentZone !== null && currentZone >= 0) {
                const finalActiveZones: number[] = [];
                for (let i = 0; i < 64; i++) {
                    if (finalZoneMask & (1n << BigInt(i))) {
                        finalActiveZones.push(i);
                    }
                }
                // console.log(`[BSP Visibility] Zone: ${currentZone}, Active zones: [${finalActiveZones.join(', ')}], Visible nodes: ${visibleNodes.size}, Visible sections: ${visibleSections.size}/${this.bspSections!.length}, Visible meshes: ${visibleMeshCount}`);
            }
        }

        if (library && this.staticMeshGroup && this.staticMeshMap.size > 0) {
            const stamp = ++this.staticVisibilityStamp;
            this.updateStaticVisibleLeaves(visibleLeaves);

            for (const leafIndex of visibleLeaves) {
                const actors = this.getStaticLeafActors(library, leafIndex);
                if (actors) {
                    for (let i = 0; i < actors.length; i++) {
                        const { actor, actorIndex } = actors[i];
                        if (this.staticActorCandidateStamps[actorIndex] === stamp) continue;
                        this.staticActorCandidateStamps[actorIndex] = stamp;

                        tmpActorBox.min.fromArray(actor.bounds.min);
                        tmpActorBox.max.fromArray(actor.bounds.max);

                        const isRangeIgnored = !!(actor as any).isRangeIgnored;
                        const isFrustumVisible = !frustumCullingEnabled || (isRangeIgnored ? intersectsActorBounds(actor.bounds.min, actor.bounds.max, cameraFrustum, true) : cameraFrustum.intersectsBox(tmpActorBox));
                        const isZoneVisible = !frustumCullingEnabled || !actor.zoneMask || !!(actor.zoneMask & finalZoneMask);
                        if (!isFrustumVisible || !isZoneVisible || !this.zoneVisibility.intersectsBounds(actor.zoneMask, actor.bounds.min, actor.bounds.max)) continue;

                        const inRange = isRangeIgnored || clippingRanges || isActorInRange(actor.bounds.min, actor.bounds.max, cameraPosition, staticMeshCullDistanceSq);

                        if (inRange) {
                            this.staticActorVisibleStamps[actorIndex] = stamp;
                        }
                    }
                }
            }

            let visibleCount = 0;

            if (!this.staticMeshVisibilityEntries) {
                const processedBatches = new Set<string>();
                this.staticMeshVisibilityEntries = [];

                this.staticMeshMap.forEach((object, uuid) => {
                    if ((object as any).isBatch) {
                        if (processedBatches.has(object.uuid)) return;
                        processedBatches.add(object.uuid);
                    }

                    this.staticMeshVisibilityEntries.push({ object, uuid, actorIndex: (object as any).isBatch ? -1 : this.getStaticActorIndex(uuid) });
                });
            }

            for (const { object, uuid, actorIndex } of this.staticMeshVisibilityEntries) {
                if ((object as any).isBatch) {
                    const mesh = object as LitActorMesh;
                    const batchElements = mesh.batchElements;
                    const geometry = mesh.geometry;
                    if (!batchElements || !geometry) continue;

                    const sortedTransparentMats = (object as any).sortedTransparentMaterialIndexes as Set<number> | undefined;
                    let elemVisibility = (object as any).elemVisibility as Uint8Array;
                    if (!elemVisibility || elemVisibility.length !== batchElements.length) {
                        elemVisibility = (object as any).elemVisibility = new Uint8Array(batchElements.length);
                        elemVisibility.fill(2);
                    }
                    let elemDistances = (object as any).elemDistances as Float64Array;
                    if (!elemDistances || elemDistances.length !== batchElements.length)
                        elemDistances = (object as any).elemDistances = new Float64Array(batchElements.length);
                    let elemRelight = (object as any).elemRelight as Uint8Array;
                    if (!elemRelight || elemRelight.length !== batchElements.length)
                        elemRelight = (object as any).elemRelight = new Uint8Array(batchElements.length);
                    const batchVisibility = this.getBatchVisibility(batchElements), leafVisibility = batchVisibility.visible, centers = batchVisibility.centers;
                    let visibilityChanged = false, lodChanged = false;
                    let actorView = this.cacheBatchActorViews.get(mesh), actorViewChanged = false;
                    let alphaStart = Infinity, alphaEnd = 0;
                    const useBounds = frustumCullingEnabled && batchVisibility.nodes.length > 0;
                    const { indices, frustumVisible } = batchVisibility;
                    let count = batchElements.length;
                    if (useBounds) {
                        frustumVisible.set(batchVisibility.rangeIgnored);
                        updateBatchFrustum(batchVisibility, batchElements, cameraFrustum, 0, 63);
                        count = 0;
                        for (let i = 0; i < batchElements.length; i++)
                            if (frustumVisible[i] || elemVisibility[i]) indices[count++] = i;
                    }

                    for (let i = 0; i < count; i++) {
                        const ei = useBounds ? indices[i] : i;
                        const elem = batchElements[ei];

                        let elemVisible = false, distSq = 0, alpha = 255;
                        let inVisibleLeaves = leafVisibility[ei] === 1;
                        if (leafVisibility[ei] === 2) {
                            inVisibleLeaves = !elem.leaves || elem.leaves.length === 0;
                            if (!inVisibleLeaves) {
                                for (const li of elem.leaves) {
                                    if (visibleLeaves.has(li)) { inVisibleLeaves = true; break; }
                                }
                            }
                            leafVisibility[ei] = inVisibleLeaves ? 1 : 0;
                        }

                        if (inVisibleLeaves && (!this.hiddenActorUuids.size || !this.hiddenActorUuids.has(elem.uuid))) {
                            const isFrustumVisible = !frustumCullingEnabled || (elem.isRangeIgnored ? intersectsActorBounds(elem.boundsMin, elem.boundsMax, cameraFrustum, true) : useBounds ? frustumVisible[ei] === 1 : intersectsActorBounds(elem.boundsMin, elem.boundsMax, cameraFrustum));
                            const offset = ei * 3;
                            const x = cameraPosition.x - centers[offset];
                            const y = cameraPosition.y - centers[offset + 1];
                            const z = cameraPosition.z - centers[offset + 2];
                            distSq = x * x + y * y + z * z;
                            if (isFrustumVisible && (!frustumCullingEnabled || !elem.zoneMask || elem.zoneMask === finalZoneMask || !!(elem.zoneMask & finalZoneMask)) && this.zoneVisibility.intersectsBounds(elem.zoneMask, elem.boundsMin, elem.boundsMax)) {
                                if (elem.isRangeIgnored) elemVisible = true;
                                else if (clippingRanges && elem.position) {
                                    const range = elem.hasStaticMeshLod ? clippingRanges.staticMeshLod : clippingRanges.staticMesh;

                                    alpha = this.getStaticMeshActorViewAlpha(elem.uuid, elem.position[0], elem.position[1], cameraPosition, range, now, auxiliary);
                                    elemVisible = alpha >= 0;
                                } else elemVisible = useBounds && distSq <= staticMeshCullDistanceSq || isActorInRange(elem.boundsMin, elem.boundsMax, cameraPosition, staticMeshCullDistanceSq);
                            }
                        }

                        if (!auxiliary) {
                            if (!elemVisible) alpha = 255;
                            const previous = actorView ? actorView.alpha[ei] : 255;

                            if (previous !== alpha) {
                                if (!actorView) actorView = this.getBatchActorView(mesh);
                                const { startVertex, count: vertexCount } = mesh.perActorAmbient[ei];

                                actorView.alpha[ei] = alpha;
                                (actorView.attribute.array as Uint8Array).fill(alpha, startVertex, startVertex + vertexCount);
                                alphaStart = Math.min(alphaStart, startVertex);
                                alphaEnd = Math.max(alphaEnd, startVertex + vertexCount);
                                if ((previous === 255) !== (alpha === 255)) actorViewChanged = true;
                            }
                        }

                        const lod = mesh.batchLods?.[ei];
                        if (!auxiliary && elemVisible && lod) {
                            if (lod.update(cameraPosition, this.staticMeshLod, now)) lodChanged = true;
                            if (lod.transitioning) this.lodTransitioning = true;
                        }
                        elemDistances[ei] = distSq;

                        const visibleValue = elemVisible ? 1 : 0;
                        if (elemVisibility[ei] !== visibleValue) {
                            elemVisibility[ei] = visibleValue;
                            visibilityChanged = true;
                            elemRelight[ei] = visibleValue;
                        }
                    }

                    if (alphaStart < alphaEnd) {
                        const attribute = actorView.attribute, range = attribute.updateRanges[0];
                        if (range) {
                            alphaStart = Math.min(alphaStart, range.start);
                            alphaEnd = Math.max(alphaEnd, range.start + range.count);
                            attribute.clearUpdateRanges();
                        }
                        attribute.addUpdateRange(alphaStart, alphaEnd - alphaStart);
                        attribute.needsUpdate = true;
                    }

                    let sortChanged = false;
                    const previousGroups = (object as any).visibleBatchGroups as BatchGroup_T[];

                    if (!visibilityChanged && !lodChanged && !actorViewChanged && (actorView || sortedTransparentMats?.size) && previousGroups) {
                        let previousDistance = Infinity, previousMaterial = -1;

                        for (const group of previousGroups) {
                            if (!group.transparent) continue;
                            if (group.transparent === 2 && group.materialIndex !== previousMaterial) previousDistance = Infinity;
                            const distance = elemDistances[group.elementIndex];

                            if (distance > previousDistance || distance === previousDistance && group.materialIndex < previousMaterial) {
                                sortChanged = true;
                                break;
                            }
                            previousDistance = distance;
                            previousMaterial = group.materialIndex;
                        }
                    }

                    if (visibilityChanged) (object as any).needsRelightPass = true; // catch up a newly-visible element's dynamic lighting

                    const rebuildGroups = visibilityChanged || lodChanged || actorViewChanged;
                    if (rebuildGroups || sortChanged) {
                        let groupPool = (object as any).batchGroupPool as BatchGroup_T[];
                        if (!groupPool) groupPool = (object as any).batchGroupPool = [];

                        let visibleGroups = (object as any).visibleBatchGroups as BatchGroup_T[];
                        if (!visibleGroups) visibleGroups = (object as any).visibleBatchGroups = [];

                        let groupCount = rebuildGroups ? 0 : visibleGroups.length;

                        if (rebuildGroups) for (let i = 0; i < count; i++) {
                            const ei = useBounds ? indices[i] : i;
                            if (!elemVisibility[ei]) continue;

                            const distance = elemDistances[ei], fading = !auxiliary && clippingRanges && actorView && actorView.alpha[ei] !== 255;

                            for (const g of batchElements[ei].groups) {
                                if (!g.count || g.lod !== undefined && !(mesh.batchLods[ei].mask & (1 << g.lod))) continue;

                                let entry = groupPool[groupCount];
                                if (!entry) entry = groupPool[groupCount] = { elementIndex: 0, start: 0, packedStart: 0, count: 0, materialIndex: 0, distance: 0, transparent: 0, ordinal: 0 };

                                entry.elementIndex = ei;
                                entry.start = g.start;
                                entry.count = g.count;
                                entry.materialIndex = fading ? this.getBatchActorViewSlot(mesh, actorView, g.materialIndex) : g.materialIndex;
                                entry.distance = distance;
                                entry.ordinal = groupCount;

                                visibleGroups[groupCount++] = entry;
                            }
                        } else for (const group of visibleGroups) group.distance = elemDistances[group.elementIndex];

                        visibleGroups.length = groupCount;

                        if (groupCount > 0) {
                            rebuildBatchGroups(object, geometry, visibleGroups, sortedTransparentMats, actorView);
                        } else {
                            geometry.clearGroups();
                        }

                        object.visible = groupCount > 0;
                    }

                    if (!auxiliary && !clippingRanges && actorView && mesh.material === actorView.materials) mesh.material = actorView.base;

                    if (this.sortTransparent && object.visible && (object as any).sortedIndexBuffers) {
                        const index = geometry.index;
                        const packing = cacheBatchPacking.get(geometry), repacked = rebuildGroups || sortChanged;
                        const ranges = packing && packing.index === index && packing.indexVersion === index.version ? packing.ranges : null;
                        let changed = false;

                        for (const group of mesh.visibleBatchGroups) {
                            const sorted = mesh.sortedIndexBuffers.get(group.start);
                            if (sorted && !usesAlphaCore(Array.isArray(mesh.material) ? mesh.material[group.materialIndex] : mesh.material)) {
                                const packed = ranges && ranges.get(group.start);
                                const restored = repacked && (!packed || packed.stamp !== packing.stamp || packed.copied);
                                if (sorted.apply(index.array as Uint8Array | Uint16Array | Uint32Array, group.packedStart, cameraPosition, auxiliary, auxiliary || restored)) {
                                    index.addUpdateRange(group.packedStart, group.count);
                                    changed = true;
                                }
                            }
                        }
                        if (changed) {
                            const previousVersion = index.version;
                            if (index.updateRanges.length > 64) {
                                let start = index.updateRanges[0].start, end = start + index.updateRanges[0].count;
                                for (const range of index.updateRanges) { start = Math.min(start, range.start); end = Math.max(end, range.start + range.count); }
                                index.clearUpdateRanges();
                                index.addUpdateRange(start, end - start);
                            }
                            index.needsUpdate = true;
                            for (const group of mesh.batchRenderGroups) group.indexVersion = index.version;
                            if (packing && packing.index === index && packing.indexVersion === previousVersion) packing.indexVersion = index.version;
                        }
                    }

                    if (object.visible) visibleCount++;

                } else {
                    let isVisible = this.staticActorVisibleStamps[actorIndex] === stamp;
                    const mesh = object as LitActorMesh;

                    if (!isVisible && (object as any).actorBoundsMin && !isCameraInSector) {
                        tmpActorBox.min.fromArray((object as any).actorBoundsMin);
                        tmpActorBox.max.fromArray((object as any).actorBoundsMax);

                        const isFrustumVisible = !frustumCullingEnabled || ((object as any).actorRangeIgnored ? intersectsActorBounds((object as any).actorBoundsMin, (object as any).actorBoundsMax, cameraFrustum, true) : cameraFrustum.intersectsBox(tmpActorBox));
                        const zoneMask = (object as any).actorZoneMask as bigint;
                        const isZoneVisible = !frustumCullingEnabled || !zoneMask || !!(zoneMask & finalZoneMask);
                        if (isFrustumVisible && isZoneVisible)
                            isVisible = mesh.actorRangeIgnored || !!clippingRanges || isActorInRange(mesh.actorBoundsMin, mesh.actorBoundsMax, cameraPosition, staticMeshCullDistanceSq);
                    }

                    if (isVisible && this.hiddenActorUuids.has(uuid)) isVisible = false;
                    let alpha = 255;
                    if (isVisible && clippingRanges && !mesh.actorRangeIgnored) {
                        const range = mesh.hasStaticMeshLod ? clippingRanges.staticMeshLod : clippingRanges.staticMesh;

                        alpha = this.getStaticMeshActorViewAlpha(uuid, mesh.matrixWorld.elements[12], mesh.matrixWorld.elements[13], cameraPosition, range, now, auxiliary);
                    }
                    if (clippingRanges && !auxiliary || this.cacheActorViewMaterials.has(mesh)) this.setStaticMeshActorViewAlpha(mesh, alpha);
                    object.visible = isVisible && alpha >= 0;
                    if (!auxiliary && object.visible && mesh.lod) {
                        mesh.lod.update(cameraPosition, this.staticMeshLod, now, mesh.matrixWorld);
                        if (mesh.lod.transitioning) this.lodTransitioning = true;
                    }
                    if (object.visible) visibleCount++; // relighting happens in Pass 2, see the batch branch above
                }
            }

            if (!auxiliary && leafIndex !== null && leafIndex >= 0 && leafIndex !== this.lastLoggedStaticMeshLeaf) {
                // console.log(`leaf #${leafIndex} meshes ${visibleCount}/${this.staticMeshMap.size}`);
                this.lastLoggedStaticMeshLeaf = leafIndex;
            }
        }

        if (library) {
            const visibleEmitterUuids = new Set<string>();

            for (const actorBase of library.allEmitterActors) {
                const bounds = (actorBase as any).bounds;
                if (!bounds) continue;

                const origin = tmpVec3.fromArray(bounds.min);

                const zoneMask = (actorBase as any).zoneMask as bigint;
                const isZoneVisible = !frustumCullingEnabled || !zoneMask || !!(zoneMask & finalZoneMask);
                if (!isZoneVisible) continue;

                // AEmitter::Render (0x8a2ae0): appSqrt(dx*dx + dy*dy) >= GL2ActorCR * 2048 skips rendering.
                const dx = origin.x - cameraPosition.x;
                const dy = origin.y - cameraPosition.y;
                const isRangeIgnored = !!(actorBase as any).isRangeIgnored;
                const isInRange = isRangeIgnored || (dx * dx + dy * dy) <= emitterCullDistanceSq;
                if (!isInRange) continue;

                let isFrustumVisible = !frustumCullingEnabled || cameraFrustum.containsPoint(origin) && this.zoneVisibility.intersectsBounds(zoneMask, bounds.min, bounds.max);

                if (!isFrustumVisible) {
                    for (const child of this.getEmitterObjects(actorBase.uuid)) {
                        child.getRenderBounds(tmpEmitterBox);
                        if (tmpEmitterBox.isEmpty()) continue;

                        tmpEmitterBox.expandByScalar(child.worldParticleExtent);

                        if (cameraFrustum.intersectsBox(tmpEmitterBox) && this.zoneVisibility.intersectsBox(zoneMask, tmpEmitterBox)) {
                            isFrustumVisible = true;
                            break;
                        }
                    }
                }

                if (isFrustumVisible) visibleEmitterUuids.add(actorBase.uuid);
            }

            this.visibleEmitterUuids = visibleEmitterUuids;
        }

        const terrainZoneVisible = !frustumCullingEnabled || (finalZoneMask & this.outdoorZoneMask) !== 0n;
        this.updateTerrainSectors(environment, cameraPosition, cameraFrustum, frustumCullingEnabled, terrainZoneVisible, finalZoneMask & this.outdoorZoneMask, clippingRanges?.terrain);
    }

    protected updateStaticVisibleLeaves(visibleLeaves: Set<number>): void {
        const previous = this.cacheStaticVisibleLeaves;
        if (previous.size === visibleLeaves.size) {
            let unchanged = true;
            for (const leaf of visibleLeaves) if (!previous.has(leaf)) { unchanged = false; break; }
            if (unchanged) return;
        }
        previous.clear();
        for (const leaf of visibleLeaves) previous.add(leaf);
        this.staticLeafVisibilityVersion++;
    }

    public *prepareBatchVisibility(): Generator<void, void> {
        for (const object of this.staticMeshMap.values()) {
            if (!(object as any).isBatch || !(object as any).batchElements) continue;

            this.getBatchVisibility((object as any).batchElements);
            yield;
        }
    }

    protected getBatchVisibility(elements: any[]): BatchVisibility_T {
        let cached = this.cacheBatchVisibility.get(elements);
        if (!cached || cached.visible.length !== elements.length) {
            const centers = new Float64Array(elements.length * 3);
            for (let i = 0; i < elements.length; i++) {
                const min = elements[i].boundsMin, max = elements[i].boundsMax;
                if (max[0] < min[0] || max[1] < min[1] || max[2] < min[2]) continue;
                centers[i * 3] = (min[0] + max[0]) * .5;
                centers[i * 3 + 1] = (min[1] + max[1]) * .5;
                centers[i * 3 + 2] = (min[2] + max[2]) * .5;
            }
            const order = [], nodes: BatchBoundsNode_T[] = [];
            let finiteBounds = elements.length >= 32;
            for (let i = 0; i < elements.length; i++) {
                order.push(i);
                for (let axis = 0; axis < 3; axis++) {
                    if (!Number.isFinite(elements[i].boundsMin[axis]) || !Number.isFinite(elements[i].boundsMax[axis]) || elements[i].boundsMax[axis] < elements[i].boundsMin[axis]) finiteBounds = false;
                }
            }
            if (finiteBounds) buildBatchBounds(elements, centers, order, nodes, 0, elements.length);
            const rangeIgnored = new Uint8Array(elements.length);
            for (let i = 0; i < elements.length; i++) if (elements[i].isRangeIgnored) rangeIgnored[i] = 1;
            cached = { version: -1, visible: new Uint8Array(elements.length), centers, nodes, order, frustumVisible: new Uint8Array(elements.length), rangeIgnored, indices: new Uint32Array(elements.length) };
            this.cacheBatchVisibility.set(elements, cached);
        }
        if (cached.version !== this.staticLeafVisibilityVersion) {
            cached.visible.fill(2);
            cached.version = this.staticLeafVisibilityVersion;
        }
        return cached;
    }

    protected getStaticLeafActors(library: DecodeLibrary, leafIndex: number) {
        let actors = this.cacheStaticLeafActors[leafIndex];
        if (actors !== undefined) return actors;

        actors = null;
        for (const actor of library.leafActors[leafIndex] || []) {
            if (actor.type !== "StaticMeshActor") continue;

            const mesh = this.staticMeshMap.get(actor.uuid) as LitActorMesh;
            if (!mesh || mesh.isBatch) continue;

            if (!actors) actors = [];
            actors.push({ actor: actor as StaticMeshActorDecodeInfo_T, actorIndex: this.getStaticActorIndex(actor.uuid) });
        }
        this.cacheStaticLeafActors[leafIndex] = actors;
        return actors;
    }

    protected getStaticActorIndex(uuid: string): number { // string-keyed sets dominated the per-frame visibility pass while the camera turns
        let index = this.cacheStaticActorIndices.get(uuid);

        if (index !== undefined) return index;

        index = this.cacheStaticActorIndices.size;
        this.cacheStaticActorIndices.set(uuid, index);

        if (index >= this.staticActorVisibleStamps.length) {
            const size = this.staticActorVisibleStamps.length * 2;
            const candidates = new Uint32Array(size), visible = new Uint32Array(size);

            candidates.set(this.staticActorCandidateStamps);
            visible.set(this.staticActorVisibleStamps);
            this.staticActorCandidateStamps = candidates;
            this.staticActorVisibleStamps = visible;
        }

        return index;
    }

    protected emitterObjectsByUuid?: Map<string, BaseEmitter[]>;

    protected getEmitterObjects(actorUuid: string): BaseEmitter[] {
        if (!this.emitterObjectsByUuid) {
            const map = new Map<string, BaseEmitter[]>();

            this.traverse(object => {
                const uuid = (object as any).emitterActorUuid;
                if (!uuid || !(object as any).particlePool) return;
                if (!map.has(uuid)) map.set(uuid, []);
                map.get(uuid).push(object as BaseEmitter);
            });

            this.emitterObjectsByUuid = map;
        }

        return this.emitterObjectsByUuid.get(actorUuid) ?? EMPTY_EMITTER_LIST;
    }

    protected hasVisibleDecorations() {
        if (!this.terrainRenderables) return false;
        const groups = this.terrainRenderables.decorationGroups;
        for (const group of groups) if (group.visible) return true;
        return groups.length === 0;
    }

    public offerDecorationSort(cameraPosition: THREE.Vector3) {
        if (!this.hasVisibleDecorations()) return;

        for (const decorations of this.terrainRenderables.decorations.values())
            for (let i = 0; i < decorations.length; i++) decorations[i].offerSort(cameraPosition);
    }

    public updateDecorationWind(wind: EnvWind_T, deltaTime: number, cameraPosition: THREE.Vector3, cameraFrustum: THREE.Frustum, simulation: TerrainWind) {
        if (!this.hasVisibleDecorations()) return;

        for (const decorations of this.terrainRenderables.decorations.values())
            for (let i = 0; i < decorations.length; i++) decorations[i].updateWind(wind, deltaTime, cameraPosition, cameraFrustum, simulation);
    }

    protected updateTerrainSectors(environment: L2Environment, cameraPosition: THREE.Vector3, cameraFrustum: THREE.Frustum, frustumCullingEnabled: boolean, zoneVisible: boolean = true, outdoorMask = 0n, terrainCullDistanceSq = Infinity) {
        if (!this.terrainRenderables) {
            const batches: Mesh[] = [];
            const standalone: any[] = [];
            const decorations = new Map<string, TerrainDecoration[]>();
            const decorationGroups: Object3D[] = [];

            this.zones.traverse((object) => {
                if ((object as any).isTerrainBatch) batches.push(object as Mesh);
                else if ((object as any).isTerrain && !(object as any).batchGeometry) standalone.push(object);
                else if ((object as any).isTerrainDecorationGroup) decorationGroups.push(object);
                else if ((object as any).isTerrainDecoration) {
                    const decoration = object as TerrainDecoration;
                    if (!decorations.has(decoration.terrainSegment)) decorations.set(decoration.terrainSegment, []);
                    decorations.get(decoration.terrainSegment).push(decoration);
                }
            });

            this.terrainRenderables = { batches, standalone, stitched: [], decorations, decorationGroups };
        }

        for (const group of this.terrainRenderables.decorationGroups) group.visible = false;
        const renderDeco = this.renderDeco, extended = renderDeco && this.extendedGroundDetail;
        const updateDecorations = (uuid: string, terrainVisible: boolean) => {
            const decorations = this.terrainRenderables.decorations.get(uuid);
            if (!decorations) return;

            for (const decoration of decorations) {
                const extend = extended && !decoration.forceRender;
                decoration.fadeoutScale = extend ? 4 : 1;
                const visible = extend && frustumCullingEnabled
                    ? zoneVisible && cameraFrustum.intersectsBox(decoration.bounds) && (!outdoorMask || this.zoneVisibility.intersectsBox(outdoorMask, decoration.bounds))
                    : terrainVisible;
                decoration.updateVisibility(cameraPosition, visible, renderDeco);
                if (decoration.visible && (decoration.parent as any).isTerrainDecorationGroup) decoration.parent.visible = true;
            }
        };

        this.terrainRenderables.stitched.length = 0;

        for (const batch of this.terrainRenderables.batches) {
            const batchGeo = batch.geometry as BufferGeometry;
            const sectors = (batch as any).sectors as (Terrain & { batchGroupOffset: number, batchGroupCount: number })[];
            const originalGroups = (batch as any).originalGroups as any[];
            if (!sectors || !batchGeo || !originalGroups) continue;

            let cached = this.cacheTerrainVisibility.get(batch);
            let changed = !cached || cached.key !== (batch as any).visibleGroupKey;
            if (changed) {
                cached = { key: (batch as any).visibleGroupKey, visible: [] };
                this.cacheTerrainVisibility.set(batch, cached);
            }

            let visibleCount = 0;
            for (let i = 0; i < sectors.length; i++) {
                const sector = sectors[i];
                const isVisible = zoneVisible && (!frustumCullingEnabled || intersectsBoxIgnoringRange(sector.bounds, cameraFrustum)) // bIgnoredRange meshes draw past the fog plane, terrain must still occlude them
                    && (terrainCullDistanceSq === Infinity || isWithinPlanarRange(sector.decorationCenter.x, sector.decorationCenter.y, cameraPosition, terrainCullDistanceSq));
                if (isVisible) {
                    if (cached.visible[visibleCount] !== i) { changed = true; cached.visible[visibleCount] = i; }
                    visibleCount++;
                    sector.update(this, environment);
                    if (sector.offsetX === 240 || sector.offsetY === 240) this.terrainRenderables.stitched.push(sector);
                }

                updateDecorations(sector.terrainSegmentUuid, isVisible);
            }

            if (cached.visible.length !== visibleCount) { changed = true; cached.visible.length = visibleCount; }
            if (!changed) continue;
            let groupKey = "";
            for (let i = 0; i < cached.visible.length; i++) groupKey += sectors[cached.visible[i]].batchGroupOffset + ",";
            if (groupKey === (batch as any).visibleGroupKey) continue;
            cached.key = (batch as any).visibleGroupKey = groupKey;

            const visibleGroups: BatchRenderGroup_T[] = [];
            const index = batchGeo.index, position = batchGeo.getAttribute("position") as THREE.BufferAttribute;
            for (let i = 0; i < cached.visible.length; i++) {
                const sector = sectors[cached.visible[i]], start = sector.batchGroupOffset, count = sector.batchGroupCount;
                const bounds = getBatchBounds(batchGeo, index.array as Uint32Array, originalGroups[start]);
                const run = visibleGroups.length - count;
                const isAdjacent = run >= 0 && visibleGroups[run].start + visibleGroups[run].count === originalGroups[start].start;

                for (let j = 0; j < count; j++) {
                    const group = originalGroups[start + j];

                    if (isAdjacent) {
                        visibleGroups[run + j].count += group.count;
                        visibleGroups[run + j].boundsCount += group.count;
                        visibleGroups[run + j].bounds.union(bounds);
                    } else visibleGroups.push({ start: group.start, count: group.count, materialIndex: group.materialIndex, bounds: bounds.clone(), boundsStart: group.start, boundsCount: group.count, position, index, positionVersion: position.version, indexVersion: index.version });
                }
            }

            if (visibleGroups.length > 0) {
                batch.visible = true;
                batchGeo.groups = visibleGroups;
            } else {
                batch.visible = false;
            }
        }

        for (const terrain of this.terrainRenderables.standalone) {
            if (terrainCullDistanceSq !== Infinity && !isWithinPlanarRange(terrain.decorationCenter.x, terrain.decorationCenter.y, cameraPosition, terrainCullDistanceSq)) {
                if (terrain.visible) {
                    terrain.visible = false;
                    this.terrainRangeHidden.add(terrain);
                }
            } else if (this.terrainRangeHidden.delete(terrain)) terrain.visible = true;

            const isVisible = zoneVisible && terrain.visible;
            if (isVisible) {
                terrain.update?.(this, environment);
                if (terrain.offsetX === 240 || terrain.offsetY === 240) this.terrainRenderables.stitched.push(terrain);
            }

            updateDecorations(terrain.terrainSegmentUuid, isVisible);
        }
    }

    public updateVisibleStaticMeshActors(environment: L2Environment, cameraPosition: THREE.Vector3, cameraFrustum: THREE.Frustum, frustumCullingEnabled: boolean = true) {
        const library = (this as any).decodeLibrary as DecodeLibrary;
        if (!library || !this.staticMeshGroup || this.staticMeshMap.size === 0) return;

        const now = performance.now();
        const cameraLeaf = this.findPositionLeaf(cameraPosition);
        const isCameraInSector = cameraLeaf !== null && cameraLeaf >= 0;

        this.helpers.visible = isCameraInSector;

        const leafOnlyMode = !isCameraInSector;
        const activeZoneMask = leafOnlyMode ? this.outdoorZoneMask : this.getActiveZoneMask(cameraPosition, cameraLeaf);

        const { finalZoneMask, visibleLeaves } = this.traverseBSP(cameraPosition, activeZoneMask, cameraFrustum, frustumCullingEnabled, 0, leafOnlyMode);

        const visibleActorUuids = new Set<string>();
        const actorBox = new Box3();

        for (const leafIndex of visibleLeaves) {
            const actors = library.leafActors[leafIndex];
            if (actors) {
                for (const actorBase of actors) {
                    if (actorBase.type !== "StaticMeshActor") continue;
                    const actor = actorBase as StaticMeshActorDecodeInfo_T;
                    if (visibleActorUuids.has(actor.uuid)) continue;

                    actorBox.min.fromArray(actor.bounds.min);
                    actorBox.max.fromArray(actor.bounds.max);

                    const isFrustumVisible = !frustumCullingEnabled || cameraFrustum.intersectsBox(actorBox);
                    const isZoneVisible = !frustumCullingEnabled || !actor.zoneMask || !!(actor.zoneMask & finalZoneMask);

                    if (isFrustumVisible && isZoneVisible && !this.hiddenActorUuids.has(actor.uuid)) {
                        visibleActorUuids.add(actor.uuid);
                    }
                }
            }
        }

        let visibleCount = 0;
        const processedBatches = new Set<string>();

        this.staticMeshMap.forEach((object, uuid) => {
            if ((object as any).isBatch) {
                const batchId = object.uuid;
                if (processedBatches.has(batchId)) return;
                processedBatches.add(batchId);

                const batchElements = (object as any).batchElements;
                const geometry = (object as any).geometry;
                if (!batchElements || !geometry) return;

                const visibleGroups: { start: number; count: number; materialIndex: number }[] = [];

                for (let i = 0; i < batchElements.length; i++) {
                    const elem = batchElements[i];
                    let elemVisible = visibleActorUuids.has(elem.uuid);

                    if (!elemVisible) {
                        actorBox.min.fromArray(elem.boundsMin);
                        actorBox.max.fromArray(elem.boundsMax);

                        const isFrustumVisible = !frustumCullingEnabled || cameraFrustum.intersectsBox(actorBox);
                        const isZoneVisible = !frustumCullingEnabled || !elem.zoneMask || !!(elem.zoneMask & finalZoneMask);

                        elemVisible = isFrustumVisible && isZoneVisible;
                    }

                    if (elemVisible && !this.hiddenActorUuids.has(elem.uuid)) {
                        const lod = (object as LitActorMesh).batchLods?.[i];
                        if (lod) lod.update(cameraPosition, this.staticMeshLod, now);
                        for (const g of elem.groups) {
                            if (g.lod === undefined || lod.mask & (1 << g.lod)) visibleGroups.push(g);
                        }
                    }
                }

                if (visibleGroups.length > 0) {
                    geometry.clearGroups();
                    for (const g of visibleGroups) {
                        geometry.addGroup(g.start, g.count, g.materialIndex);
                    }
                    object.visible = true;
                    visibleCount++;
                } else {
                    object.visible = false;
                }

                if (object.visible && (object as any).isUpdatable) {
                    (object as any)?.update(this, environment);
                }
            } else {
                const isVisible = visibleActorUuids.has(uuid) && !this.hiddenActorUuids.has(uuid);
                object.visible = isVisible;
                if (isVisible) {
                    (object as LitActorMesh).lod?.update(cameraPosition, this.staticMeshLod, now, object.matrixWorld);
                    visibleCount++;
                    if ((object as any).isUpdatable) {
                        (object as any)?.update(this, environment);
                    }
                }
            }
        });

        const leafIndex = this.findPositionLeaf(cameraPosition);
        if (leafIndex !== null && leafIndex >= 0 && leafIndex !== this.lastLoggedStaticMeshLeaf) {
            console.log(`leaf #${leafIndex} meshes ${visibleCount}/${this.staticMeshMap.size}`);
            this.lastLoggedStaticMeshLeaf = leafIndex;
        }
    }
}

class BSPZoneData {
    public connectivity: bigint;
    public visibility: bigint;
    public zoneInfo: any;

    protected constructor() { }

    public static fromInfo(info: IBSPZoneDecodeInfo_T) {
        const zone = new BSPZoneData();

        zone.connectivity = info.connectivity
        zone.visibility = info.visibility;
        zone.zoneInfo = info.zoneInfo;

        return zone;
    }
}

class BSPLeafData {
    public reverb?: Reverb_T
    public cacheReverb?: Map<string, Reverb_T>
    public zone: number
    public permiating: number
    public permeatingLights: string[]
    public volumetric: number
    public visibleZones: bigint
    public musicId?: number

    protected constructor() { }

    public static fromInfo(info: IBSPLeafDecodeInfo_T) {
        const leaf = new BSPLeafData();

        leaf.zone = info.zone;
        leaf.permiating = info.permiating;
        leaf.permeatingLights = info.permeatingLights;
        leaf.volumetric = info.volumetric;
        leaf.visibleZones = info.visibleZones;
        leaf.musicId = info.musicId;

        return leaf;
    }
}

class BSPNodeData {
    public portalVertices?: number[];
    declare public portalPolygon?: BSPBrushPolygonDecodeInfo_T;
    declare public antiPortal?: BSPBrushPolygonDecodeInfo_T;
    public back: number;
    public front: number;
    public iPlane: number; // Index to next coplanar node (UE2 line 1472-1473)
    public plane = new Vector4();
    public readonly leaves: [number, number] = [0, 0];
    public readonly zones: [number, number] = [0, 0];
    public surfFlags?: number;
    public iRenderBound?: number; // Index to render bounding box (INDEX_NONE = -1 means no bound)
    public collision?: CollisionInfo_T;
    public exclusiveSphereBound = new Sphere();
    public inclusiveSphereBound = new Sphere();

    protected constructor() { }

    public static fromInfo(info: any, antiPortal?: BSPBrushPolygonDecodeInfo_T, portalPolygon?: BSPBrushPolygonDecodeInfo_T) {
        const node = new BSPNodeData();

        [node.front, node.back] = info.children;
        node.iPlane = info.iPlane !== undefined ? info.iPlane : -1;

        node.plane.fromArray(info.plane);
        node.portalVertices = info.portalVertices;
        if (portalPolygon) node.portalPolygon = portalPolygon;
        if (antiPortal) node.antiPortal = antiPortal;

        node.leaves[0] = info.leaves[0];
        node.leaves[1] = info.leaves[1];

        node.zones[0] = info.zones[0];
        node.zones[1] = info.zones[1];

        node.surfFlags = info.surfFlags;
        node.iRenderBound = info.iRenderBound !== undefined ? info.iRenderBound : undefined;

        if (info.spheres) {
            node.exclusiveSphereBound.center.set(info.spheres.exclusive[0], info.spheres.exclusive[1], info.spheres.exclusive[2]);
            node.exclusiveSphereBound.radius = info.spheres.exclusive[3];

            node.inclusiveSphereBound.center.set(info.spheres.inclusive[0], info.spheres.inclusive[1], info.spheres.inclusive[2]);
            node.inclusiveSphereBound.radius = info.spheres.inclusive[3];
        }

        if ("collision" in info) {
            const bounds = new Box3();

            bounds.min.fromArray(info.collision.bounds.min);
            bounds.max.fromArray(info.collision.bounds.max);

            node.collision = {
                flags: info.collision.flags,
                bounds
            };
        }

        return node;
    }
}

export default ZoneObject;

type CollisionInfo_T = {
    bounds: THREE.Box3,
    flags: number[]
}
