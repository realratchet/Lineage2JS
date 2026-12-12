import StaticMeshLod from "../../objects/static-mesh-lod";
import { createStaticMeshTextureBatchJob } from "./static-mesh-texture-batching";
import { BufferGeometry, BufferAttribute, DataArrayTexture, DynamicDrawUsage, Mesh, Matrix4, Group, Object3D, Material, MeshBasicMaterial, NormalBlending, Quaternion, Vector3 } from "three";
import { canonicalizeStaticMeshMaterials, decodeStaticMeshMaterial } from "@chronicle/assets/decoders/material-decoder";
import SortedIndexBuffer from "../../rendering/sorted-index-buffer";
import Terrain from "../../objects/terrain";
import type MeshTerrainMaterial from "../../materials/mesh-terrain-material/mesh-terrain-material";
import CollidingMesh from "../../objects/colliding-mesh";
import { SectorObject } from "../../objects/zone-object";
import { MeshLight_T } from "../../objects/lit-actor";
import { buildStaticMeshBatchData } from "./batch-data";
import type { DecodeLibrary, IGeometryDecodeInfo, IBaseObjectOrInstanceDecodeInfo } from "@l2js/engine";
import type { StaticMeshBatchManifest_T, BatchElement_T, IStaticMeshSwayDecodeInfo, IStaticMeshActorDecodeInfo, ILightInstanceDecodeInfo, IStaticMeshInstanceDecodeInfo } from "@l2js/engine/contracts/mesh";
import type { CollisionTriangleIndex_T } from "../../objects/objects";

const tmpLodMatrix = new Matrix4(), tmpPosition = new Vector3(), tmpQuaternion = new Quaternion(), tmpScale = new Vector3();

type StaticMeshIndexArray_T = Uint8Array | Uint16Array | Uint32Array;

export type StaticMeshBatchJob_T = {
    library: DecodeLibrary,
    sector: SectorObject,
    staticMeshGroup: Group,
    fetchGeometry: (info: IGeometryDecodeInfo) => BufferGeometry,
    decodeObject3D: (library: DecodeLibrary, info: IBaseObjectOrInstanceDecodeInfo) => Object3D,
    manifest: StaticMeshBatchManifest_T,
    batchIndex: number,
    actorIndex: number,
    batchBuild: Generator<void, void, unknown>,
    prepareBounds: (root: Object3D) => Generator<void, void, unknown>,
    boundsBuild: Generator<void, void, unknown>
};

function frozenUpdateMatrixWorld(): void { }

export function makeSwayAttribute(vertexCount: number, info: IStaticMeshSwayDecodeInfo, phase: number = 0): Float32Array {
    const sway = new Float32Array(vertexCount * 4);

    for (let i = 0; i < vertexCount; i++) {
        sway[i * 4] = info.pivotZ;
        sway[i * 4 + 1] = info.frequency;
        sway[i * 4 + 2] = info.maxAngle;
        sway[i * 4 + 3] = phase;
    }

    return sway;
}

function createBatchObject(
    name: string,
    mergedGeometry: BufferGeometry,
    materials: Material | Material[],
    mergedLightInfo: MeshLight_T | null,
    mergedColliderIndices: Uint32Array | null,
    collisionIndex: CollisionTriangleIndex_T | null,
    actors: IStaticMeshActorDecodeInfo[],
    perActorAmbient: any[],
    batchElements: BatchElement_T[]
): CollidingMesh {
    const mergedObject = new CollidingMesh({
        geometry: mergedGeometry,
        materials,
        lightInfo: mergedLightInfo,
        colliderIndices: mergedColliderIndices,
        collisionIndex,
        collision: actors[0].collision,
        scaledGlow: actors[0].scaledGlow,
        isSunAffected: actors.some(a => a.isSunAffected ?? true),
        ambient: actors[0].ambient && { glow: actors[0].ambient.glow, vector: actors[0].ambient.vector, isUnlit: actors[0].ambient.isUnlit } // hardware-lit elements are baked per element (LitActorMesh.computeHardwareLighting)
    });

    mergedObject.material = canonicalizeStaticMeshMaterials(mergedObject.material);

    mergedObject.name = name;
    mergedObject.isBatch = true;
    mergedObject.batchActorUuids = actors.map(a => a.uuid);
    mergedObject.setPerActorAmbient(perActorAmbient);
    mergedObject.batchElements = batchElements;
    const rangeIgnored = new Uint8Array(mergedGeometry.getAttribute("position").count);
    batchElements.forEach((element, index) => { if (element.isRangeIgnored) rangeIgnored.fill(255, perActorAmbient[index].startVertex, perActorAmbient[index].startVertex + perActorAmbient[index].count); });
    mergedGeometry.setAttribute("actorRangeIgnored", new BufferAttribute(rangeIgnored, 1, true));
    mergedObject.allGroups = mergedGeometry.groups.map(g => ({ ...g })) as typeof mergedObject.allGroups;
    mergedObject.batchIndices = null;
    mergedGeometry.index.setUsage(DynamicDrawUsage);

    // Transparent actor indices are depth-sorted during visibility updates.
    const matList = materials instanceof Array ? materials : [materials];
    const transparentMats = new Set<number>();
    const sortedTransparentMats = new Set<number>();

    matList.forEach((m, i) => {
        if (!m?.transparent) return;
        transparentMats.add(i);
        if (m.blending === NormalBlending) sortedTransparentMats.add(i);
    });

    mergedObject.transparentMaterialIndexes = transparentMats;
    mergedObject.sortedTransparentMaterialIndexes = sortedTransparentMats;

    if (actors.some(actor => actor.instance.mesh.lods)) {
        const groups = batchElements.flatMap(element => element.groups.filter(group => !group.lod && group.count && !transparentMats.has(group.materialIndex)));
        groups.sort((a, b) => a.start - b.start);
        mergedGeometry.clearGroups();
        for (const group of groups) {
            const last = mergedGeometry.groups[mergedGeometry.groups.length - 1];
            if (last && last.materialIndex === group.materialIndex && last.start + last.count === group.start) last.count += group.count;
            else mergedGeometry.addGroup(group.start, group.count, group.materialIndex);
        }
    } else if (transparentMats.size > 0) {
        const opaque = mergedGeometry.groups.filter(g => !transparentMats.has(g.materialIndex));

        mergedGeometry.clearGroups();
        for (const g of opaque) mergedGeometry.addGroup(g.start, g.count, g.materialIndex);
    }

    return mergedObject;
}

function makeSortedIndexBuffers(library: DecodeLibrary, object: CollidingMesh, batch: StaticMeshBatchManifest_T["batches"][number]) {
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const buffers = new Map<number, SortedIndexBuffer>();

    for (let i = 0; i < batch.actors.length; i++) {
        const actor = batch.actors[i], geometry = library.geometries[actor.instance.mesh.geometry];
        let inverse: Matrix4 = null, center: Vector3 = null;

        for (const group of object.batchElements[i].groups) {
            if (!(materials[group.materialIndex] as any).requiresSorting || !group.count) continue;

            if (!inverse) {
                const matrix = new Matrix4().compose(new Vector3().fromArray(actor.position), new Quaternion().fromArray(actor.quaternion), new Vector3().fromArray(actor.scale));
                center = new Vector3().fromArray(geometry.bounds.sphere.center).applyMatrix4(matrix);
                center.set(Math.fround(center.x), Math.fround(center.y), Math.fround(center.z));
                inverse = matrix.invert();
            }
            if (group.count % 3) throw new Error(`Invalid sorted static mesh section: ${actor.name}`);
            buffers.set(group.start, new SortedIndexBuffer(geometry.attributes.positions as Float32Array, object.batchIndices, group.start, group.count, batch.perActorAmbient[i].startVertex, inverse, center));
        }
    }
    if (buffers.size) {
        object.sortedIndexBuffers = buffers;
        object.sortedIndexRange = { start: 0, count: 0 };
    }
}

export function decodeStaticMeshActorLight(_library: DecodeLibrary, info?: ILightInstanceDecodeInfo): MeshLight_T | null {
    if (!info) return null;

    const matrix = new Matrix4().fromArray(info.matrix);
    const buffer = info.flags;

    const [scene, environment] = [info.scene, info.environment].map(elems =>
        elems.map(([uuid, byteOffset, length]) => ({
            light: uuid,
            flags: new Uint8Array(buffer, byteOffset, length)
        }))
    )

    return { matrix, scene, environment };
}

export function decodeStaticMeshInstance(
    library: DecodeLibrary,
    info: IStaticMeshInstanceDecodeInfo,
    fetchGeometry: (info: IGeometryDecodeInfo) => BufferGeometry
) {
    const geometryUuid = info.mesh.geometry;
    const geometryInfo = library.geometries[geometryUuid];
    const sway = info.mesh.sway ? makeSwayAttribute((geometryInfo.attributes.positions as Float32Array).length / 3, info.mesh.sway, info.swayPhase ?? 0) : null;
    const infoGeo = {
        ...geometryInfo,
        attributes: {
            ...geometryInfo.attributes,
            ...(sway ? { sway } : {}),
            ...Object.fromEntries(Object.keys(info.attributes).map((k: "colors") => [`${k}Instance`, (info.attributes as any)[k]]))
        }
    };

    const geometry = fetchGeometry(infoGeo);
    const meshInfo = info.mesh;

    const infoMats = library.materials[meshInfo.materials];

    const materials = decodeStaticMeshMaterial(library, infoMats, !!infoGeo.attributes.colors, !!info.attributes.colors, !!sway, false, !!info.mesh.lods) || (new MeshBasicMaterial({ color: 0xff00ff }) as Material);

    const collider = infoGeo.colliderIndices || null;
    const lights = decodeStaticMeshActorLight(library, info.lights);

    return { geometry, materials, collider, lights, staticMeshCollision: infoGeo.staticMeshCollision, collisionIndex: (infoGeo as any).collisionIndex as CollisionTriangleIndex_T };
}

export function createStaticMeshBatchJob(
    library: DecodeLibrary,
    sector: SectorObject,
    staticMeshGroup: Group,
    fetchGeometry: (info: IGeometryDecodeInfo) => BufferGeometry,
    decodeObject3D: (library: DecodeLibrary, info: IBaseObjectOrInstanceDecodeInfo) => Object3D
): StaticMeshBatchJob_T {
    const manifest: StaticMeshBatchManifest_T = library.staticMeshBatches ?? buildStaticMeshBatchData(library);
    return { library, sector, staticMeshGroup, fetchGeometry, decodeObject3D, manifest, batchIndex: 0, actorIndex: 0, batchBuild: null, prepareBounds: null, boundsBuild: null };
}

function* buildStaticMeshBatch(job: StaticMeshBatchJob_T, batch: StaticMeshBatchManifest_T["batches"][number]): Generator<void, void, unknown> {
    const { library, sector, staticMeshGroup, fetchGeometry } = job;

    try {
        const geometry = fetchGeometry(library.geometries[batch.geometry]);
        yield;
        const geometryInfo = library.geometries[batch.geometry];
        const materialInfo = library.materials[batch.materials];
        const materials = decodeStaticMeshMaterial(library, materialInfo, !!geometryInfo.attributes.colors, !!geometryInfo.attributes.colorsInstance, !!geometryInfo.attributes.sway, false, batch.actors.some(actor => !!actor.instance.mesh.lods))
            || (new MeshBasicMaterial({ color: 0xff00ff }) as Material);
        yield;
        // The merged light matrix has always been identity (see mergeBatchGeometriesData)
        const lightInfo: MeshLight_T | null = batch.lights
            ? { matrix: new Matrix4(), scene: batch.lights.scene, environment: batch.lights.environment, staticLighting: batch.staticLighting }
            : null;

        if (library.projectors?.length) batch.batchElements.forEach((element, i) => {
            const actor = batch.actors[i], properties = actor.scriptProperties, defaults = actor.sharedScriptProperties;
            element.projector = {
                accepts: !!(properties?.bAcceptsProjectors ?? defaults?.bAcceptsProjectors),
                tag: String(properties?.Tag ?? defaults?.Tag),
                isUnlit: !!actor.ambient?.isUnlit
            };
        });
        const batchObject = createBatchObject(
            batch.name,
            geometry,
            materials,
            lightInfo,
            batch.colliderIndices,
            (geometryInfo as any).collisionIndex,
            batch.actors,
            batch.perActorAmbient,
            batch.batchElements
        );

        yield;
        for (let i = 0; i < batch.actors.length; i++) {
            const actor = batch.actors[i];
            if (!actor.instance.mesh.lods) continue;
            tmpLodMatrix.compose(tmpPosition.fromArray(actor.position), tmpQuaternion.fromArray(actor.quaternion), tmpScale.fromArray(actor.scale));
            if (!batchObject.batchLods) batchObject.batchLods = [];
            batchObject.batchLods[i] = new StaticMeshLod(geometry, actor, batch.perActorAmbient[i].startVertex, library.geometries[actor.instance.mesh.geometry].attributes.positions, tmpLodMatrix);
        }
        const source = geometry.index?.array as StaticMeshIndexArray_T;
        yield* batchObject.setCollisionActors(batch.actorColliders, batch.actorColliderIndices);
        yield;
        yield* createStaticMeshTextureBatchJob(batchObject, source);
        if (source) {
            batchObject.batchIndices = geometryInfo.indices as StaticMeshIndexArray_T;
            makeSortedIndexBuffers(library, batchObject, batch);
        }

        yield;
        staticMeshGroup.add(batchObject);
        for (const actor of batch.actors) (sector as any).staticMeshMap.set(actor.uuid, batchObject);
        (sector as any).staticMeshMap.set(batch.uuid, batchObject);

    } catch (e) {
        console.warn(`[Batch] Failed to instantiate batch '${batch.name}':`, e);
    }
}

export function stepStaticMeshBatchJob(job: StaticMeshBatchJob_T): boolean {
    const { library, sector, staticMeshGroup, decodeObject3D, manifest } = job;

    if (job.batchBuild) {
        if (job.batchBuild.next().done) job.batchBuild = null;
        return false;
    }

    if (job.batchIndex < manifest.batches.length) {
        job.batchBuild = buildStaticMeshBatch(job, manifest.batches[job.batchIndex++]);
        return false;
    }

    if (job.actorIndex < manifest.unbatchable.length) {
        const actor = manifest.unbatchable[job.actorIndex++];

        try {
            const object = decodeObject3D(library, actor);

            // visibility fallback data, same role as batchElements bounds/zoneMask
            const bounds = (actor as any).bounds;

            if (bounds?.min && bounds?.max) {
                (object as any).actorBoundsMin = bounds.min;
                (object as any).actorBoundsMax = bounds.max;
            }

            (object as any).actorZoneMask = (actor as any).zoneMask || 0n;
            (object as any).actorRangeIgnored = !!(actor as any).isRangeIgnored;

            staticMeshGroup.add(object);
            (sector as any).staticMeshMap.set(actor.uuid, object);
        } catch (e) {
            console.warn(`Failed to decode static mesh actor ${actor.uuid}:`, e);
        }

        return false;
    }

    if (job.prepareBounds) {
        if (!job.boundsBuild) job.boundsBuild = job.prepareBounds(staticMeshGroup);
        if (!job.boundsBuild.next().done) return false;
        job.prepareBounds = null;
        job.boundsBuild = null;
    }

    sector.invalidateVisibility();
    sector.add(staticMeshGroup);
    (sector as any).staticMeshGroup = staticMeshGroup;
    staticMeshGroup.updateMatrixWorld(true);
    for (const child of staticMeshGroup.children) {
        if ((child as any).isMovableObject || (child as any).isRotatingObject) continue;

        child.matrixAutoUpdate = false;
        child.updateMatrixWorld = frozenUpdateMatrixWorld;
        child.traverse(node => {
            node.frustumCulled = false;
            node.matrixAutoUpdate = false;
        });
    }

    return true;
}

export function batchStaticMeshActors(
    library: DecodeLibrary,
    sector: SectorObject,
    staticMeshGroup: Group,
    fetchGeometry: (info: IGeometryDecodeInfo) => BufferGeometry,
    decodeObject3D: (library: DecodeLibrary, info: IBaseObjectOrInstanceDecodeInfo) => Object3D
) {
    const job = createStaticMeshBatchJob(library, sector, staticMeshGroup, fetchGeometry, decodeObject3D);

    while (!stepStaticMeshBatchJob(job)) { }
}

function createTerrainBatchMaterial(sectors: Terrain[]): MeshTerrainMaterial {
    const source = (Array.isArray(sectors[0].material) ? sectors[0].material[0] : sectors[0].material) as MeshTerrainMaterial;

    if (!source.isTerrainMaterial) throw new Error(`Terrain sector '${sectors[0].name}' has no terrain material.`);

    const size = source.uniforms.uvsSize.value as THREE.Vector2, texture = source.uniforms.uvsMap.value as THREE.DataTexture;
    const layerSize = texture.image.data.length;
    const data = new Float32Array(layerSize * sectors.length);

    for (let i = 0; i < sectors.length; i++) {
        const material = (Array.isArray(sectors[i].material) ? (sectors[i].material as Material[])[0] : sectors[i].material) as MeshTerrainMaterial;

        if (!material.isTerrainMaterial || material.fragmentShader !== source.fragmentShader || !(material.uniforms.uvsSize.value as THREE.Vector2).equals(size))
            throw new Error(`Terrain sector '${sectors[i].name}' does not share the layers of '${sectors[0].name}'.`);

        data.set((material.uniforms.uvsMap.value as THREE.DataTexture).image.data, i * layerSize);
    }

    const uvs = new DataArrayTexture(data, size.x, size.y, sectors.length);

    uvs.format = texture.format;
    uvs.type = texture.type;
    uvs.needsUpdate = true;

    return source.createBatch({ texture: uvs, size });
}

function mergeTerrainGeometries(sectors: Terrain[], indexStride: number) {
    let totalVertices = 0;
    let totalIndices = 0;

    for (const sector of sectors) {
        const pos = sector.geometry.getAttribute("position");
        if (pos) {
            totalVertices += pos.count;
        }
        if (sector.geometry.index) {
            totalIndices += sector.geometry.index.count;
        }
    }

    const mergedPositions = new Float32Array(totalVertices * 3);
    const mergedNormals = new Float32Array(totalVertices * 3);
    const mergedColors = new Uint8ClampedArray(totalVertices * 3);
    const mergedTerrainIndices = new Float32Array(totalVertices);
    const mergedIndices = new Uint32Array(totalIndices);

    const batchSectorInfo: {
        startVertex: number;
        vertexCount: number;
        startIndex: number;
        indexCount: number;
        groupOffset?: number;
        groupCount?: number;
        sector: THREE.Mesh;
    }[] = [];

    let vertexOffset = 0;
    let indexOffset = 0;

    for (let sectorIndex = 0; sectorIndex < sectors.length; sectorIndex++) {
        const sector = sectors[sectorIndex];
        const g = sector.geometry;
        const idx = g.index;
        const pos = g.getAttribute("position");
        const norm = g.getAttribute("normal");
        const color = g.getAttribute("color");
        const terrainIndex = g.getAttribute("terrainIndex");

        const vCount = pos.count;
        const iCount = idx ? idx.count : 0;
        const sectorPos = sector.position;

        const posArray = pos.array as any;
        const normArray = norm ? norm.array as any : null;
        const colorArray = color ? color.array as any : null;
        const terrainIndexArray = terrainIndex ? terrainIndex.array as any : null;

        for (let i = 0; i < vCount; i++) {
            const vi = vertexOffset + i;

            mergedPositions[vi * 3 + 0] = posArray[i * 3 + 0] + sectorPos.x;
            mergedPositions[vi * 3 + 1] = posArray[i * 3 + 1] + sectorPos.y;
            mergedPositions[vi * 3 + 2] = posArray[i * 3 + 2] + sectorPos.z;

            if (normArray) {
                mergedNormals[vi * 3 + 0] = normArray[i * 3 + 0];
                mergedNormals[vi * 3 + 1] = normArray[i * 3 + 1];
                mergedNormals[vi * 3 + 2] = normArray[i * 3 + 2];
            }

            if (colorArray) {
                mergedColors[vi * 3 + 0] = colorArray[i * 3 + 0];
                mergedColors[vi * 3 + 1] = colorArray[i * 3 + 1];
                mergedColors[vi * 3 + 2] = colorArray[i * 3 + 2];
            }

            if (terrainIndexArray) {
                mergedTerrainIndices[vi] = terrainIndexArray[i] + sectorIndex * indexStride;
            }
        }

        if (idx) {
            const idxArray = idx.array as any;
            for (let j = 0; j < iCount; j++) {
                mergedIndices[indexOffset + j] = idxArray[j] + vertexOffset;
            }
        }

        batchSectorInfo.push({
            startVertex: vertexOffset,
            vertexCount: vCount,
            startIndex: indexOffset,
            indexCount: iCount,
            sector
        });

        vertexOffset += vCount;
        indexOffset += iCount;
    }

    const mergedGeometry = new BufferGeometry();
    mergedGeometry.setAttribute("position", new BufferAttribute(mergedPositions, 3));
    mergedGeometry.setAttribute("normal", new BufferAttribute(mergedNormals, 3));
    mergedGeometry.setAttribute("color", new BufferAttribute(mergedColors, 3, true).setUsage(DynamicDrawUsage));
    mergedGeometry.setAttribute("terrainIndex", new BufferAttribute(mergedTerrainIndices, 1));
    mergedGeometry.setIndex(new BufferAttribute(mergedIndices, 1));

    mergedGeometry.computeBoundingBox();
    mergedGeometry.computeBoundingSphere();

    return { mergedGeometry, batchSectorInfo, totalIndices };
}

export function batchTerrainSectors(
    library: DecodeLibrary,
    group: Object3D,
    sectors: Terrain[]
) {
    if (!library.batching.terrain || sectors.length < 2) return;

    try {
        const base = createTerrainBatchMaterial(sectors);
        const { mergedGeometry, batchSectorInfo } = mergeTerrainGeometries(sectors, (base.uniforms.uvsSize.value as THREE.Vector2).x);

        const materials: Material[] = [base, ...base.passes];
        mergedGeometry.clearGroups();
        for (let i = 0; i < batchSectorInfo.length; i++) {
            const info = batchSectorInfo[i];

            info.groupOffset = mergedGeometry.groups.length;
            info.groupCount = materials.length;

            for (let pass = 0; pass < materials.length; pass++) mergedGeometry.addGroup(info.startIndex, info.indexCount, pass);
        }

        const batchedTerrain = new Mesh(mergedGeometry, materials as any);
        batchedTerrain.name = `${group.name}_Batch`;

        (batchedTerrain as any).isTerrainBatch = true;
        (batchedTerrain as any).sectors = sectors;

        const originalGroups: any[] = [];
        mergedGeometry.groups.forEach(g => originalGroups.push({ ...g }));
        (batchedTerrain as any).originalGroups = originalGroups;

        group.add(batchedTerrain);
        for (let i = 0; i < batchSectorInfo.length; i++) {
            const info = batchSectorInfo[i];
            const sector = info.sector;

            (sector as any).batchGeometry = mergedGeometry;
            (sector as any).batchVertexOffset = info.startVertex;
            (sector as any).batchIndexOffset = info.startIndex;
            (sector as any).batchSectorIndex = i;

            (sector as any).batchGroupOffset = info.groupOffset;
            (sector as any).batchGroupCount = info.groupCount;

            (sector as any).bounds.min.add(sector.position);
            (sector as any).bounds.max.add(sector.position);

            group.remove(sector);
        }

        // console.log(`[Terrain Batch] Merged ${sectors.length} sectors into ${batchedTerrain.name} (${totalIndices / 3} tris)`);
    } catch (e) {
        console.warn(`[Terrain Batch] Failed to merge terrain sectors:`, e);
    }
}
