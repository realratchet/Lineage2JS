
import type { IStaticMeshActorDecodeInfo } from "./static-mesh/un-static-mesh-actor";
import type { IStaticMeshCollisionDecodeInfo } from "./static-mesh/un-static-mesh";
import type { Vector3Arr } from "./library-types";

export type CollisionTriangleIndex_T = {
    minX: number;
    minY: number;
    cellSizeX: number;
    cellSizeY: number;
    sizeX: number;
    sizeY: number;
    offsets: Uint32Array;
    triangleIndices: Uint32Array;
    triangleBounds?: Float32Array;
    marks: Uint16Array | Uint32Array;
    queryTag: number;
};

export type BatchElementGroup_T = {
    start: number;
    count: number;
    materialIndex: number;
    lod?: number;
};

export type BatchElement_T = {
    uuid: string;
    position?: Vector3Arr;
    hasStaticMeshLod?: boolean;
    boundsMin: number[];
    boundsMax: number[];
    groups: BatchElementGroup_T[];
    zoneMask: bigint;
    isRangeIgnored: boolean;
    leaves: number[] | null; // bsp leaves holding the actor, for per-element pvs culling
    projector?: { accepts: boolean, tag: string, isUnlit: boolean };
};

export type VertexLightMask_T = {
    flags: Uint8Array;
    vertexRangeStart?: number;
    vertexRangeEnd?: number;
    flagsOffset?: number;
};

export type BatchLightEntry_T = VertexLightMask_T & { light: string };

export type BatchLights_T = { scene: BatchLightEntry_T[], environment: BatchLightEntry_T[] };

export type StaticLightIndices_T = { offsets: Uint32Array, indices: Uint16Array | Uint32Array };

export type BatchHardwareLighting_T = { sphere: [number, number, number, number], permeatingLights: string[], isSpecialLit: boolean };

export type BatchActorAmbient_T = { startVertex: number, count: number, ambient: IStaticMeshActorDecodeInfo["ambient"], scaledGlow: number, isSunAffected: boolean, hardware: BatchHardwareLighting_T | null };

export type StaticMeshBatchInfo_T = {
    uuid: string;
    name: string;
    geometry: string; // key into library.geometries
    materials: string;
    actors: IStaticMeshActorDecodeInfo[];
    colliderIndices: Uint32Array | null;
    actorColliderIndices: Uint32Array | null;
    actorColliders: { actor: IStaticMeshActorDecodeInfo; indexCount: number; collisionIndex: CollisionTriangleIndex_T | null; staticMeshCollision: IStaticMeshCollisionDecodeInfo }[];
    lights: BatchLights_T | null;
    staticLighting?: StaticLightIndices_T & { lights: string[], glow: Float32Array };
    perActorAmbient: BatchActorAmbient_T[];
    batchElements: BatchElement_T[];
};

export type StaticMeshBatchManifest_T = {
    batches: StaticMeshBatchInfo_T[];
    unbatchable: IStaticMeshActorDecodeInfo[];
};
