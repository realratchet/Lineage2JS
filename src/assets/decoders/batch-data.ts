import { Matrix4, Matrix3, Vector3, Quaternion } from "three";
import { generateUUID } from "three/src/math/MathUtils";
import buildTriangleIndex from "../../physics/triangle-index";
import { buildStaticLightIndices } from "./static-lighting";
import type { DecodeLibrary, Vector3Arr, IBaseObjectOrInstanceDecodeInfo, IGeometryDecodeInfo } from "@l2js/engine";
import type { IMaterialGroupDecodeInfo } from "@l2js/engine/contracts/material";
import type { StaticMeshBatchManifest_T, StaticMeshBatchInfo_T, BatchElement_T, BatchElementGroup_T, BatchLightEntry_T, BatchHardwareLighting_T, IStaticMeshSwayDecodeInfo, IStaticMeshActorDecodeInfo, IMaterialInstancedDecodeInfo, ILightInstanceDecodeInfo } from "@l2js/engine/contracts/mesh";

// data-only half of static mesh batching: merges shared material sections into library.geometries plus a
// library.staticMeshBatches manifest and rewrites library.leafActors - worker-safe (three.js math only),
// object-batching.ts instantiates CollidingMesh objects from the manifest on the main thread

type ColorTypedArray_T = Float32Array | Uint8Array | Uint8ClampedArray;

type PreparedActorGeometryData_T = {
    positions: Float32Array;
    normals: Float32Array;
    uvs: Float32Array | null;
    colors: ColorTypedArray_T | null;
    vertexAlpha: Uint8Array | null;
    colorsInstance: ColorTypedArray_T | null;
    lods: IStaticMeshActorDecodeInfo["instance"]["mesh"]["lods"];
    sway: IStaticMeshSwayDecodeInfo | null;
    swayPhase: number;
    indices: ArrayLike<number> | null;
    groups: [number, number, number?][];
    materialIndices: number[];
    vertexCount: number;
    worldMatrix: Matrix4;
    normalMatrix: Matrix3;
    reverseWinding: boolean;
    lights: { scene: BatchLightEntry_T[]; environment: BatchLightEntry_T[] } | null;
    ambient: { glow: number, vector: Vector3Arr, isUnlit: boolean, hardwareLighting?: boolean };
    scaledGlow: number;
    isSunAffected: boolean;
    hardware: BatchHardwareLighting_T | null;
    collider: Uint32Array | null;
    collision: any;
}

function groupActorsForBatching(
    library: DecodeLibrary,
    uniqueActors: Map<string, IBaseObjectOrInstanceDecodeInfo>,
    unbatchable: IStaticMeshActorDecodeInfo[]
): Map<string, IStaticMeshActorDecodeInfo[]> {
    const batchGroups = new Map<string, IStaticMeshActorDecodeInfo[]>();
    const dynamicLights = library.lightActors.filter(light => light.dynamic);

    uniqueActors.forEach(actorBase => {
        const actor = actorBase as IStaticMeshActorDecodeInfo;
        const meshMaterials = actor.instance?.mesh?.materials;
        const meshGeometry = library.geometries[actor.instance?.mesh?.geometry];
        const collision = actor.collision;
        const hasDistinctCollision = collision.useCylinderCollision
            || collision.blockZeroExtent !== collision.blockNonZeroExtent
            || !!meshGeometry?.staticMeshCollision?.collisionModel
            || !!(actor.scriptProperties.bOnlyAffectPawns ?? actor.sharedScriptProperties?.bOnlyAffectPawns);
        const isBatchable = !(actor as any).dontBatch && !hasDistinctCollision && meshMaterials && meshGeometry && !(actor.ambient?.hardwareLighting && isReachedByDynamicLight(dynamicLights, (actor as any).bounds));

        if (!isBatchable) {
            unbatchable.push(actor);
            return;
        }

        // A merged collider must retain one Actor collision profile.
        const batchKey = `${meshGeometry.attributes.colors ? 1 : 0}:${actor.instance.attributes?.colors ? 1 : 0}:${actor.instance.mesh.sway ? 1 : 0}:${JSON.stringify(collision)}`;
        if (!batchGroups.has(batchKey)) batchGroups.set(batchKey, []);
        batchGroups.get(batchKey)!.push(actor);
    });

    batchGroups.forEach((actors, key) => {
        if (actors.length < 2) {
            unbatchable.push(...actors);
            batchGroups.delete(key);
        }
    });

    for (const actor of unbatchable) {
        if (!actor.sharedScriptProperties) continue;

        actor.scriptProperties = { ...actor.sharedScriptProperties, ...actor.scriptProperties };
        delete actor.sharedScriptProperties;
    }

    return batchGroups;
}

function resolveMaterialSlots(
    library: DecodeLibrary,
    materialUuid: string,
    variants: Map<string, string>,
    modifiers: string[] = []
): string[] {
    const info = library.materials[materialUuid];

    if (!info) return [materialUuid];

    if (info.materialType === "group") {
        return (info as IMaterialGroupDecodeInfo).materials.flatMap(uuid =>
            resolveMaterialSlots(library, uuid, variants, modifiers)
        );
    }

    if (info.materialType === "instance") {
        const instance = info as IMaterialInstancedDecodeInfo;
        return resolveMaterialSlots(library, instance.baseMaterial, variants, [...modifiers, ...instance.modifiers]);
    }

    if (modifiers.length === 0) return [materialUuid];

    const variantKey = `${materialUuid}:${modifiers.join(":")}`;
    let variantUuid = variants.get(variantKey);

    if (!variantUuid) {
        variantUuid = generateUUID();
        variants.set(variantKey, variantUuid);
        library.materials[variantUuid] = {
            name: variantUuid,
            materialType: "instance",
            baseMaterial: materialUuid,
            modifiers
        } as IMaterialInstancedDecodeInfo;
    }

    return [variantUuid];
}

// same view-building as decodeStaticMeshActorLight minus the THREE.Matrix4, merged batch light matrix is always identity
function prepareActorLights(info?: ILightInstanceDecodeInfo): { scene: BatchLightEntry_T[]; environment: BatchLightEntry_T[] } | null {
    if (!info) return null;

    const buffer = info.flags;
    const [scene, environment] = [info.scene, info.environment].map(elems =>
        elems.map(([uuid, byteOffset, length]) => ({
            light: uuid,
            flags: new Uint8Array(buffer, byteOffset, length)
        }))
    );

    return { scene, environment };
}

const tmpHardwareCenter = new Vector3();

function getHardwareLighting(actor: IStaticMeshActorDecodeInfo, sphere: { center: number[], radius: number }, worldMatrix: Matrix4): BatchHardwareLighting_T { // the stored UPrimitive sphere the unbatched path reads back through geometry.boundingSphere
    tmpHardwareCenter.fromArray(sphere.center).applyMatrix4(worldMatrix);

    return { sphere: [tmpHardwareCenter.x, tmpHardwareCenter.y, tmpHardwareCenter.z, sphere.radius * worldMatrix.getMaxScaleOnAxis()], permeatingLights: actor.permeatingLights, isSpecialLit: !!actor.isSpecialLit };
}

function isReachedByDynamicLight(dynamicLights: DecodeLibrary["lightActors"], bounds: { min: number[], max: number[] }): boolean {
    for (const light of dynamicLights) {
        const position = light.position as number[], reach = 25 * (light.radius + 1);
        let distanceSq = 0;

        for (let axis = 0; axis < 3; axis++) {
            const delta = Math.max(bounds.min[axis] - position[axis], 0, position[axis] - bounds.max[axis]);

            distanceSq += delta * delta;
        }

        if (distanceSq < reach * reach) return true;
    }

    return false;
}

function prepareActorGeometriesData(
    library: DecodeLibrary,
    actors: IStaticMeshActorDecodeInfo[],
    variants: Map<string, string>
): { actorGeometries: PreparedActorGeometryData_T[], materialUuids: string[] } {
    const materialUuids: string[] = [];
    const materialIndexes = new Map<string, number>();

    const actorGeometries = actors.map(actor => {
        const info = actor.instance;
        const meshGeo = library.geometries[info.mesh.geometry];
        const positions = meshGeo.attributes.positions as Float32Array;
        const vertexCount = positions.length / 3;
        const uvs = Array.isArray(meshGeo.attributes.uvs) ? meshGeo.attributes.uvs[0] : meshGeo.attributes.uvs;

        const worldMatrix = new Matrix4();
        const pos = actor.position || [0, 0, 0];
        const scl = actor.scale || [1, 1, 1];
        const quat = actor.quaternion || [0, 0, 0, 1];
        const slots = resolveMaterialSlots(library, info.mesh.materials, variants);
        const actorMaterialIndices = slots.map(uuid => {
            let index = materialIndexes.get(uuid);

            if (index === undefined) {
                index = materialUuids.length;
                materialIndexes.set(uuid, index);
                materialUuids.push(uuid);
            }

            return index;
        });

        worldMatrix.compose(
            new Vector3(pos[0], pos[1], pos[2]),
            new Quaternion(quat[0], quat[1], quat[2], quat[3]),
            new Vector3(scl[0], scl[1], scl[2])
        );

        return {
            positions,
            normals: meshGeo.attributes.normals as Float32Array,
            uvs: (uvs as Float32Array) ?? null,
            colors: (meshGeo.attributes.colors as ColorTypedArray_T) ?? null,
            vertexAlpha: meshGeo.attributes.vertexAlpha ?? null,
            colorsInstance: ((info.attributes as any)?.colors as ColorTypedArray_T) ?? null,
            lods: info.mesh.lods,
            sway: info.mesh.sway ?? null,
            swayPhase: info.swayPhase ?? 0,
            indices: meshGeo.indices ?? null,
            groups: (meshGeo.groups?.length > 0 ? meshGeo.groups : (meshGeo.indices ? [[0, meshGeo.indices.length, 0]] : [])) as [number, number, number?][],
            materialIndices: actorMaterialIndices,
            vertexCount,
            worldMatrix,
            normalMatrix: new Matrix3().getNormalMatrix(worldMatrix),
            reverseWinding: worldMatrix.determinant() < 0,
            lights: prepareActorLights(info.lights),
            ambient: actor.ambient,
            scaledGlow: actor.scaledGlow,
            isSunAffected: actor.isSunAffected ?? true,
            hardware: actor.ambient?.hardwareLighting ? getHardwareLighting(actor, meshGeo.bounds.sphere, worldMatrix) : null,
            collider: meshGeo.colliderIndices || null,
            collision: (actor as any).collision || null
        } as PreparedActorGeometryData_T;
    });

    return { actorGeometries, materialUuids };
}

// rangeStart/rangeEnd bound the actors that actually reference this light, so
// getAffectedVertices (lit-actor.ts) can skip scanning the rest of the batch
function mergeMeshLightFlags(
    totalVertices: number,
    vertexCounts: number[],
    flagArrays: Uint8Array[]
): { flags: Uint8Array, rangeStart: number, rangeEnd: number, flagsOffset: number } {
    let globalVertex = 0;
    let rangeStart = totalVertices;
    let rangeEnd = 0;

    for (let ai = 0; ai < vertexCounts.length; ai++) {
        if (flagArrays[ai]) {
            rangeStart = Math.min(rangeStart, globalVertex);
            rangeEnd = globalVertex + vertexCounts[ai];
        }
        globalVertex += vertexCounts[ai];
    }

    if (rangeStart > rangeEnd) {
        rangeStart = 0;
        rangeEnd = 0;
    }

    const flagsOffset = rangeStart >> 3;
    const result = new Uint8Array(Math.ceil(rangeEnd / 8) - flagsOffset);
    globalVertex = 0;

    for (let ai = 0; ai < vertexCounts.length; ai++) {
        const actorVertexCount = vertexCounts[ai];
        const actorFlags = flagArrays[ai];

        if (actorFlags) {
            const count = Math.min(actorFlags.length, Math.ceil(actorVertexCount / 8));
            const shift = globalVertex & 7;
            const offset = Math.floor(globalVertex / 8) - flagsOffset;
            const tail = actorVertexCount & 7;

            for (let bi = 0; bi < count; bi++) {
                const bits = tail && bi === Math.floor(actorVertexCount / 8) ? actorFlags[bi] & ((1 << tail) - 1) : actorFlags[bi];

                result[offset + bi] |= bits << shift;
                if (shift) result[offset + bi + 1] |= bits >>> (8 - shift);
            }
        }
        globalVertex += actorVertexCount;
    }

    return { flags: result, rangeStart, rangeEnd, flagsOffset };
}

function mergeBatchGeometriesData(actorGeometries: PreparedActorGeometryData_T[]) {
    let totalVertices = 0;
    let totalIndices = 0;
    let totalColliderIndices = 0;
    let hasColors = false;
    let hasColorsInstance = false;
    let hasVertexAlpha = false;
    let hasSway = false;
    let hasUVs = false;
    let ColorArrayConstructor: any = Float32Array;
    let ColorInstanceConstructor: any = Float32Array;

    for (const geo of actorGeometries) {
        totalVertices += geo.vertexCount;
        totalIndices += geo.indices ? geo.indices.length : 0;
        if (geo.collider) totalColliderIndices += geo.collider.length;
        if (geo.colors) {
            hasColors = true;
            ColorArrayConstructor = geo.colors.constructor;
        }
        if (geo.colorsInstance) {
            hasColorsInstance = true;
            ColorInstanceConstructor = geo.colorsInstance.constructor;
        }
        if (geo.vertexAlpha) hasVertexAlpha = true;
        if (geo.sway) hasSway = true;
        if (geo.uvs) hasUVs = true;
    }

    const mergedPositions = new Float32Array(totalVertices * 3);
    const mergedNormals = new Float32Array(totalVertices * 3);
    const mergedVertexAlpha = hasVertexAlpha ? new Uint8Array(totalVertices).fill(255) : null;
    const mergedUVs = hasUVs ? new Float32Array(totalVertices * 2) : null;
    const mergedColors = hasColors ? new ColorArrayConstructor(totalVertices * 3) : null;
    const mergedColorsInstance = hasColorsInstance ? new ColorInstanceConstructor(totalVertices * 3).fill(127) : null; // 127 = 1.0 in the halved Modulate2X
    const mergedSway = hasSway ? new Float32Array(totalVertices * 4) : null;
    const mergedIndices = new Uint32Array(totalIndices);
    const mergedColliderIndices = totalColliderIndices > 0 ? new Uint32Array(totalColliderIndices) : null;

    const mergedSceneLights = new Map<string, Uint8Array[]>();
    const mergedEnvLights = new Map<string, { light: string, flags: Uint8Array[] }>();
    let hasAnyLights = false;
    const perActorAmbient: { startVertex: number, count: number, ambient: any, scaledGlow: number, isSunAffected: boolean, hardware: BatchHardwareLighting_T | null }[] = [];

    let vertexOffset = 0;
    let indexOffset = 0;
    let colliderIndexOffset = 0;
    const actorColliderIndices: Uint32Array[] = [];
    const mergedGroups: (BatchElementGroup_T & { actorIndex: number })[] = [];

    const tmpV = new Vector3();
    const tmpN = new Vector3();

    for (let ai = 0; ai < actorGeometries.length; ai++) {
        const { positions, normals, uvs, colors, vertexAlpha, colorsInstance, sway, swayPhase, indices, groups, materialIndices, vertexCount, worldMatrix, normalMatrix, reverseWinding, lights, ambient, scaledGlow, isSunAffected, hardware, collider } = actorGeometries[ai];

        for (let vi = 0; vi < vertexCount; vi++) {
            tmpV.fromArray(positions, vi * 3);
            tmpV.applyMatrix4(worldMatrix);
            mergedPositions[(vertexOffset + vi) * 3] = tmpV.x;
            mergedPositions[(vertexOffset + vi) * 3 + 1] = tmpV.y;
            mergedPositions[(vertexOffset + vi) * 3 + 2] = tmpV.z;

            tmpN.fromArray(normals, vi * 3);
            tmpN.applyMatrix3(normalMatrix).normalize();
            mergedNormals[(vertexOffset + vi) * 3] = tmpN.x;
            mergedNormals[(vertexOffset + vi) * 3 + 1] = tmpN.y;
            mergedNormals[(vertexOffset + vi) * 3 + 2] = tmpN.z;
        }

        if (mergedVertexAlpha && vertexAlpha) mergedVertexAlpha.set(vertexAlpha.subarray(0, vertexCount), vertexOffset);
        if (mergedUVs && uvs) mergedUVs.set(uvs.subarray(0, vertexCount * 2), vertexOffset * 2);
        if (mergedColors && colors) mergedColors.set(colors.subarray(0, vertexCount * 3), vertexOffset * 3);
        if (mergedColorsInstance && colorsInstance) mergedColorsInstance.set(colorsInstance.subarray(0, vertexCount * 3), vertexOffset * 3);
        if (mergedSway && sway) {
            tmpV.set(0, 0, sway.pivotZ).applyMatrix4(worldMatrix);

            for (let vi = 0; vi < vertexCount; vi++) {
                const offset = (vertexOffset + vi) * 4;

                mergedSway[offset] = tmpV.z;
                mergedSway[offset + 1] = sway.frequency;
                mergedSway[offset + 2] = sway.maxAngle;
                mergedSway[offset + 3] = swayPhase;
            }
        }

        if (indices) {
            const levels = actorGeometries[ai].lods;
            for (const [start, count, materialIndex] of groups) {
                let level = levels ? levels.length - 1 : 0;
                while (level && start < levels[level].index) level--;
                mergedGroups.push({
                    ...(levels ? { lod: level } : {}),
                    start: indexOffset + start,
                    count,
                    materialIndex: materialIndices[materialIndex ?? 0] ?? 0,
                    actorIndex: ai
                });
            }
            if (reverseWinding) {
                for (let ii = 0; ii < indices.length; ii += 3) {
                    mergedIndices[indexOffset + ii] = indices[ii] + vertexOffset;
                    mergedIndices[indexOffset + ii + 1] = indices[ii + 2] + vertexOffset;
                    mergedIndices[indexOffset + ii + 2] = indices[ii + 1] + vertexOffset;
                }
            } else {
                for (let ii = 0; ii < indices.length; ii++) {
                    mergedIndices[indexOffset + ii] = indices[ii] + vertexOffset;
                }
            }
            indexOffset += indices.length;
        }

        if (mergedColliderIndices && collider) {
            actorColliderIndices.push(mergedColliderIndices.subarray(colliderIndexOffset, colliderIndexOffset + collider.length));
            if (reverseWinding) {
                for (let ci = 0; ci < collider.length; ci += 3) {
                    mergedColliderIndices[colliderIndexOffset + ci] = collider[ci] + vertexOffset;
                    mergedColliderIndices[colliderIndexOffset + ci + 1] = collider[ci + 2] + vertexOffset;
                    mergedColliderIndices[colliderIndexOffset + ci + 2] = collider[ci + 1] + vertexOffset;
                }
            } else {
                for (let ci = 0; ci < collider.length; ci++) {
                    mergedColliderIndices[colliderIndexOffset + ci] = collider[ci] + vertexOffset;
                }
            }
            colliderIndexOffset += collider.length;
        } else actorColliderIndices.push(null);

        if (lights) {
            hasAnyLights = true;
            for (const entry of lights.scene) {
                if (!mergedSceneLights.has(entry.light)) mergedSceneLights.set(entry.light, new Array(actorGeometries.length).fill(null));
                mergedSceneLights.get(entry.light)![ai] = entry.flags;
            }
            lights.environment.forEach((entry, slot) => { // one entry per time slot, all naming the same NMovableSunLight; 0x90bd55 indexes them by slot
                const key = `${slot}:${entry.light}`;

                if (!mergedEnvLights.has(key)) mergedEnvLights.set(key, { light: entry.light, flags: new Array(actorGeometries.length).fill(null) });
                mergedEnvLights.get(key)!.flags[ai] = entry.flags;
            });
        }
        perActorAmbient.push({ startVertex: vertexOffset, count: vertexCount, ambient, scaledGlow, isSunAffected, hardware });
        vertexOffset += vertexCount;
    }

    const vertexCounts = actorGeometries.map(g => g.vertexCount);

    let mergedLights: { scene: BatchLightEntry_T[]; environment: BatchLightEntry_T[] } | null = null;
    if (hasAnyLights) {
        mergedLights = {
            scene: Array.from(mergedSceneLights.entries()).map(([light, flagArrays]) => {
                const { flags, rangeStart, rangeEnd, flagsOffset } = mergeMeshLightFlags(totalVertices, vertexCounts, flagArrays);
                return { light, flags, vertexRangeStart: rangeStart, vertexRangeEnd: rangeEnd, flagsOffset };
            }),
            environment: Array.from(mergedEnvLights.values()).map(({ light, flags: flagArrays }) => {
                const { flags, rangeStart, rangeEnd, flagsOffset } = mergeMeshLightFlags(totalVertices, vertexCounts, flagArrays);
                return { light, flags, vertexRangeStart: rangeStart, vertexRangeEnd: rangeEnd, flagsOffset };
            })
        };
    }

    return {
        attributes: {
            positions: mergedPositions,
            normals: mergedNormals,
            uvs: mergedUVs,
            colors: mergedColors,
            vertexAlpha: mergedVertexAlpha,
            colorsInstance: mergedColorsInstance,
            sway: mergedSway
        },
        mergedLights,
        mergedColliderIndices,
        actorColliderIndices,
        perActorAmbient,
        mergedGroups,
        mergedIndices,
        totalVertices,
        totalIndices
    };
}

// replaces the batched actors in the BSP leaves with a single whole-batch entry
function rewriteLeafActors(
    library: DecodeLibrary,
    actors: IStaticMeshActorDecodeInfo[],
    batchUuid: string
) {
    const actorUuidSet = new Set(actors.map(a => a.uuid));
    const batchActorEntry = {
        uuid: batchUuid,
        type: "StaticMeshActor" as const,
        zoneMask: actors.reduce((mask, a) => mask | ((a as any).zoneMask || 0n), 0n),
        bounds: { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
    };

    for (const actor of actors) {
        if (actor.bounds) {
            for (let i = 0; i < 3; i++) {
                batchActorEntry.bounds.min[i] = Math.min(batchActorEntry.bounds.min[i], actor.bounds.min[i]);
                batchActorEntry.bounds.max[i] = Math.max(batchActorEntry.bounds.max[i], actor.bounds.max[i]);
            }
        }
    }

    for (let li = 0; li < library.leafActors.length; li++) {
        const leaf = library.leafActors[li];
        let hasBatchActor = false;
        for (let ai = leaf.length - 1; ai >= 0; ai--) {
            if (actorUuidSet.has(leaf[ai].uuid)) {
                if (!hasBatchActor) {
                    leaf[ai] = batchActorEntry as any;
                    hasBatchActor = true;
                } else {
                    leaf.splice(ai, 1);
                }
            }
        }
    }
}

// spatial sort keeps frustum-visible elements contiguous in the merged index buffer,
// so their per-material runs collapse into few draws at rebuild time
function mortonKey(position: number[] | undefined): number {
    if (!position) return 0;

    let x = Math.max(0, Math.min(0xffff, ((position[0] + 165000) / 6) | 0));
    let y = Math.max(0, Math.min(0xffff, ((position[1] + 165000) / 6) | 0));
    x = (x | x << 8) & 0x00ff00ff;
    y = (y | y << 8) & 0x00ff00ff;
    x = (x | x << 4) & 0x0f0f0f0f;
    y = (y | y << 4) & 0x0f0f0f0f;
    x = (x | x << 2) & 0x33333333;
    y = (y | y << 2) & 0x33333333;
    x = (x | x << 1) & 0x55555555;
    y = (y | y << 1) & 0x55555555;

    return (x | y << 1) >>> 0;
}

function equalScriptProperties(a: any, b: any): boolean {
    if (Object.is(a, b)) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b) || (Array.isArray(a) && a.length !== b.length)) return false;

    const keys = Object.keys(a);

    if (keys.length !== Object.keys(b).length) return false;

    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];

        if (!Object.prototype.hasOwnProperty.call(b, key) || !equalScriptProperties(a[key], b[key])) return false;
    }

    return true;
}

export function shareBatchScriptProperties(manifest: StaticMeshBatchManifest_T): void {
    const classes = new Map<string, IStaticMeshActorDecodeInfo[]>();

    for (const batch of manifest.batches) {
        for (const actor of batch.actors) {
            if (!actor.scriptProperties || actor.sharedScriptProperties) continue;

            let actors = classes.get(actor.scriptClassId);

            if (!actors) classes.set(actor.scriptClassId, actors = []);
            actors.push(actor);
        }
    }

    for (const actors of classes.values()) {
        if (actors.length < 2) continue;

        const shared = { ...actors[0].scriptProperties };

        for (let i = 1; i < actors.length; i++) {
            const properties = actors[i].scriptProperties;

            for (const key of Object.keys(shared))
                if (!Object.prototype.hasOwnProperty.call(properties, key) || !equalScriptProperties(shared[key], properties[key])) delete shared[key];
        }

        if (!Object.keys(shared).length) continue;

        for (const actor of actors) {
            const properties: typeof actor.scriptProperties = {};

            for (const key of Object.keys(actor.scriptProperties))
                if (!Object.prototype.hasOwnProperty.call(shared, key)) properties[key] = actor.scriptProperties[key];

            actor.sharedScriptProperties = shared;
            actor.scriptProperties = properties;
        }
    }
}

export function buildStaticMeshBatchData(library: DecodeLibrary): StaticMeshBatchManifest_T {
    const manifest: StaticMeshBatchManifest_T = { batches: [], unbatchable: [] };

    (library as any).staticMeshBatches = manifest;
    const staticLights = new Set(library.lightActors.filter(light => !light.dynamic && !light.isSunlightColor && light.type !== "Sunlight").map(light => light.name));

    // per-actor leaf lists, collected before rewriteLeafActors replaces the
    // entries with batch-level ones
    const actorLeaves = new Map<string, number[]>();

    library.leafActors.forEach((actors, leafIndex) => {
        for (const a of actors) {
            if (a.type !== "StaticMeshActor") continue;

            let list = actorLeaves.get(a.uuid);

            if (!list) actorLeaves.set(a.uuid, list = []);
            list.push(leafIndex);
        }
    });

    const uniqueActors = new Map<string, IBaseObjectOrInstanceDecodeInfo>();

    library.leafActors.forEach(leaf => {
        leaf.forEach(actor => {
            if (actor.type === "StaticMeshActor" && library.exportedActors.has(actor.uuid)) {
                uniqueActors.set(actor.uuid, actor);
            }
        });
    });

    if (!library.batching.staticMeshes) {
        uniqueActors.forEach(actor => manifest.unbatchable.push(actor as IStaticMeshActorDecodeInfo));
        return manifest;
    }

    const batchGroups = groupActorsForBatching(library, uniqueActors, manifest.unbatchable);
    const materialVariants = new Map<string, string>();

    batchGroups.forEach((actors, batchKey) => {
        try {
            actors.sort((a, b) => mortonKey(a.position) - mortonKey(b.position));

            const { actorGeometries, materialUuids } = prepareActorGeometriesData(library, actors, materialVariants);
            const {
                attributes,
                mergedLights,
                mergedColliderIndices,
                actorColliderIndices,
                perActorAmbient,
                mergedGroups,
                mergedIndices,
                totalIndices
            } = mergeBatchGeometriesData(actorGeometries);
            const colliderIndices = actorGeometries[0].collision.collideActors ? mergedColliderIndices : null;

            const batchUuid = generateUUID();
            const batchElements: BatchElement_T[] = actors.map(a => ({
                uuid: a.uuid,
                position: a.position,
                hasStaticMeshLod: a.instance.mesh.hasStaticMeshLod,
                boundsMin: a.bounds?.min || [0, 0, 0],
                boundsMax: a.bounds?.max || [0, 0, 0],
                groups: [] as BatchElementGroup_T[],
                zoneMask: (a as any).zoneMask || 0n,
                isRangeIgnored: !!(a as any).isRangeIgnored,
                leaves: actorLeaves.get(a.uuid) ?? null
            }));

            for (const { actorIndex, ...group } of mergedGroups)
                batchElements[actorIndex].groups.push(group);

            // Regroup indices per material if multi-material
            let finalGroups: [number, number, number][];

            if (mergedGroups.some(g => g.materialIndex !== 0)) {
                const sourceIndices = mergedIndices.slice();
                const materialGroupsMap = new Map<number, { start: number, count: number, elementGroup: BatchElementGroup_T }[]>();
                for (const group of mergedGroups) {
                    const matIndex = group.materialIndex;
                    if (!materialGroupsMap.has(matIndex)) materialGroupsMap.set(matIndex, []);
                    const elementGroup = batchElements[group.actorIndex].groups.find(g =>
                        g.start === group.start && g.count === group.count && g.materialIndex === group.materialIndex
                    )!;
                    materialGroupsMap.get(matIndex)!.push({ start: group.start, count: group.count, elementGroup });
                }
                finalGroups = [];
                let globalIndexOffset = 0;
                Array.from(materialGroupsMap.keys()).sort().forEach(matIndex => {
                    const entries = materialGroupsMap.get(matIndex)!;
                    const matGroupStart = globalIndexOffset;
                    let matGroupCount = 0;
                    for (const { start, count, elementGroup } of entries) {
                        elementGroup.start = globalIndexOffset;

                        mergedIndices.set(sourceIndices.subarray(start, start + count), globalIndexOffset);
                        globalIndexOffset += count;
                        matGroupCount += count;
                    }
                    finalGroups.push([matGroupStart, matGroupCount, matIndex]);
                });
            } else {
                finalGroups = [[0, totalIndices, 0]];
            }

            library.geometries[batchUuid] = {
                attributes: {
                    positions: attributes.positions,
                    normals: attributes.normals,
                    ...(attributes.uvs ? { uvs: attributes.uvs } : {}),
                    ...(attributes.colors ? { colors: attributes.colors } : {}),
                    ...(attributes.vertexAlpha ? { vertexAlpha: attributes.vertexAlpha } : {}),
                    ...(attributes.colorsInstance ? { colorsInstance: attributes.colorsInstance } : {}),
                    ...(attributes.sway ? { sway: attributes.sway } : {})
                },
                indices: mergedIndices,
                collisionIndex: colliderIndices && colliderIndices.length >= 384 ? buildTriangleIndex(attributes.positions, colliderIndices, true) : null,
                groups: finalGroups
            } as IGeometryDecodeInfo;
            library.materials[batchUuid] = {
                name: batchUuid,
                materialType: "group",
                materials: materialUuids
            } as IMaterialGroupDecodeInfo;

            let staticLighting: StaticMeshBatchInfo_T["staticLighting"];
            const vertexCount = attributes.positions.length / 3;
            const arrStaticLights = mergedLights ? mergedLights.scene.filter(light => staticLights.has(light.light)) : [];

            if (vertexCount >= 1e5 && arrStaticLights.length >= 128) {
                const glow = new Float32Array(vertexCount);

                for (const actor of perActorAmbient) glow.fill(actor.scaledGlow, actor.startVertex, actor.startVertex + actor.count);
                staticLighting = { ...buildStaticLightIndices(arrStaticLights, vertexCount), lights: arrStaticLights.map(light => light.light), glow };
            }

            manifest.batches.push({
                uuid: batchUuid,
                name: `Batch_${actors.length}_${actors[0].name}`,
                geometry: batchUuid,
                materials: batchUuid,
                actors,
                colliderIndices,
                actorColliderIndices: mergedColliderIndices,
                actorColliders: actors.flatMap((actor, index) => actorColliderIndices[index]?.length ? [{ actor, indexCount: actorColliderIndices[index].length, collisionIndex: actorColliderIndices[index].length < 384 ? null : buildTriangleIndex(attributes.positions, actorColliderIndices[index], true), staticMeshCollision: library.geometries[actor.instance.mesh.geometry].staticMeshCollision }] : []),
                lights: mergedLights,
                staticLighting,
                perActorAmbient,
                batchElements
            });

            rewriteLeafActors(library, actors, batchUuid);
        } catch (e) {
            console.warn(`[Batch] Failed to merge batch group ${batchKey}, falling back to individual:`, e);
            manifest.unbatchable.push(...actors);
        }
    });

    shareBatchScriptProperties(manifest);

    return manifest;
}

export default buildStaticMeshBatchData;
