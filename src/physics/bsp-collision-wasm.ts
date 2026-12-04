import { BspCollision } from "three-wasm/BspCollision";
import { usePawnWasm } from "./pawn-wasm";
import { CollisionCache } from "./collision-cache";
import type { CollisionModel_T } from "../objects/objects";

const cacheBspCollision = new CollisionCache<CollisionModel_T, CollisionModel_T, BspCollision>(
    model => BspCollision.create(model),
    () => BspCollision.generation
);

export function getBspCollision(model: CollisionModel_T): BspCollision | null {
    if (!usePawnWasm) return null;

    return cacheBspCollision.get(model, model);
}

export function releaseBspCollision(model: CollisionModel_T): void {
    cacheBspCollision.release(model);
}
