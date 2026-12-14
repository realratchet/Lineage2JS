import type { QuaternionArr, Vector3Arr } from "../library-types";

export function applyQuaternionElements(vector: Vector3Arr, rotation: QuaternionArr, out: Vector3Arr): Vector3Arr {
    const x = vector[0], y = vector[1], z = vector[2];
    const qx = rotation[0], qy = rotation[1], qz = rotation[2], qw = rotation[3];
    const ix = qw * x + qy * z - qz * y;
    const iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x;
    const iw = -qx * x - qy * y - qz * z;

    out[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    out[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    out[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return out;
}

export function multiplyElements(a: QuaternionArr, b: QuaternionArr, out: QuaternionArr): QuaternionArr {
    const ax = a[0], ay = a[1], az = a[2], aw = a[3];
    const bx = b[0], by = b[1], bz = b[2], bw = b[3];

    out[0] = ax * bw + aw * bx + ay * bz - az * by;
    out[1] = ay * bw + aw * by + az * bx - ax * bz;
    out[2] = az * bw + aw * bz + ax * by - ay * bx;
    out[3] = aw * bw - ax * bx - ay * by - az * bz;
    return out;
}

export function removeEulerY(rotation: QuaternionArr, out: QuaternionArr): QuaternionArr {
    const x = rotation[0], y = rotation[1], z = rotation[2], w = rotation[3];
    const m11 = 1 - 2 * (y * y + z * z);
    const m21 = 2 * (x * y + z * w);
    const m31 = 2 * (x * z - y * w);
    const m32 = 2 * (y * z + x * w);
    const m33 = 1 - 2 * (x * x + y * y);
    let eulerX: number, eulerZ: number;

    if (Math.abs(m31) < 0.9999999) {
        eulerX = Math.atan2(m32, m33);
        eulerZ = Math.atan2(m21, m11);
    } else {
        eulerX = 0;
        eulerZ = Math.atan2(-2 * (x * y - z * w), 1 - 2 * (x * x + z * z));
    }

    const sx = Math.sin(eulerX / 2), cx = Math.cos(eulerX / 2);
    const sz = Math.sin(eulerZ / 2), cz = Math.cos(eulerZ / 2);

    out[0] = sx * cz;
    out[1] = sx * sz;
    out[2] = cx * sz;
    out[3] = cx * cz;
    return out;
}
