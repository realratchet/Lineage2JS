import type { Vector3 } from "three";

export function getDistance(a: Vector3, b: Vector3): number {
    const x = Math.fround(Math.fround(a.x) - Math.fround(b.x)),
        y = Math.fround(Math.fround(a.y) - Math.fround(b.y)),
        z = Math.fround(Math.fround(a.z) - Math.fround(b.z));
    return Math.fround(Math.sqrt(x * x + y * y + z * z));
}

export function getDistance2D(a: Vector3, b: Vector3): number {
    const x = Math.fround(a.x) - Math.fround(b.x), y = Math.fround(a.y) - Math.fround(b.y);
    return Math.fround(Math.sqrt(x * x + y * y));
}
