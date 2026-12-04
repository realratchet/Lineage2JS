import { TerrainCollision } from "three-wasm/TerrainCollision";
import { hasPawnWasm, usePawnWasm } from "./pawn-wasm";
import { CollisionCache } from "./collision-cache";
import type { CollisionPrimitive_T, CollisionTriangleIndex_T } from "../objects/objects";

const terrainOption = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("wasmTerrainCollision");
const enabled = terrainOption === null ? usePawnWasm : hasPawnWasm && terrainOption === "1";
const cacheTerrainCollision = new CollisionCache<CollisionTriangleIndex_T, CollisionPrimitive_T<"terrain">, TerrainCollision>(
    primitive => TerrainCollision.create(primitive.vertices, primitive.indices, primitive.index),
    () => TerrainCollision.generation
);

export function getTerrainCollision(primitive: CollisionPrimitive_T<"terrain">): TerrainCollision | null {
    if (!enabled) return null;

    return cacheTerrainCollision.get(primitive.index, primitive);
}

export function releaseTerrainCollision(index: CollisionTriangleIndex_T): void {
    cacheTerrainCollision.release(index);
}
