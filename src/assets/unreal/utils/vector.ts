import type { Vector3Arr } from "../library-types";

export function setElements(out: Vector3Arr, x: number, y: number, z: number): Vector3Arr {
    out[0] = x; out[1] = y; out[2] = z;
    return out;
}

export function addElements(a: Vector3Arr, b: Vector3Arr, out: Vector3Arr): Vector3Arr {
    return setElements(out, a[0] + b[0], a[1] + b[1], a[2] + b[2]);
}

export function subElements(a: Vector3Arr, b: Vector3Arr, out: Vector3Arr): Vector3Arr {
    return setElements(out, a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function scaleElements(a: Vector3Arr, scale: number, out: Vector3Arr): Vector3Arr {
    return setElements(out, a[0] * scale, a[1] * scale, a[2] * scale);
}

export function lengthSqElements(a: Vector3Arr): number { return a[0] * a[0] + a[1] * a[1] + a[2] * a[2]; }

export function safeNormalElements(a: Vector3Arr, out: Vector3Arr): Vector3Arr {
    const lengthSq = lengthSqElements(a);

    // Core FVector::SafeNormal 0x1014fc40, double 0x10191798: squared-length cutoff 1e-8.
    if (lengthSq < 1e-8) return setElements(out, 0, 0, 0);
    return scaleElements(a, 1 / Math.sqrt(lengthSq), out);
}

export function normalElements(a: Vector3Arr, out: Vector3Arr): Vector3Arr {
    const length = Math.sqrt(lengthSqElements(a));

    if (length === 0) return setElements(out, a[0], a[1], a[2]);
    return scaleElements(a, 1 / length, out);
}
