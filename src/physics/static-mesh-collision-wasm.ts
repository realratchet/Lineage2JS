import { StaticMeshCollision } from "three-wasm/StaticMeshCollision";
import { usePawnWasm } from "./pawn-wasm";
import { CollisionCache } from "./collision-cache";
import type { CollisionPrimitive_T } from "../objects/objects";

type StaticMeshPrimitive_T = CollisionPrimitive_T<"staticMesh">;
const cacheStaticMeshCollision = new CollisionCache<StaticMeshPrimitive_T, StaticMeshPrimitive_T, StaticMeshCollision>(
    primitive => StaticMeshCollision.create(primitive.vertices, primitive.indices, primitive.collisionNodes, primitive.collisionBounds, primitive.index),
    () => StaticMeshCollision.generation
);

export function getStaticMeshCollision(primitive: StaticMeshPrimitive_T): StaticMeshCollision | null {
    if (!usePawnWasm) return null;

    return cacheStaticMeshCollision.get(primitive, primitive);
}

export function releaseStaticMeshCollision(primitive: StaticMeshPrimitive_T): void {
    cacheStaticMeshCollision.release(primitive);
}
