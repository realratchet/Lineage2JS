
import { applyQuaternionElements } from "./quaternion";
import type { QuaternionArr, Vector3Arr } from "../library-types";

const arrSin = new Float64Array(0x4000);

for (let i = 0; i < arrSin.length; i++) arrSin[i] = Math.sin(i * 2 * Math.PI / arrSin.length);

export function sinAngle(value: number): number { return arrSin[(value >> 2) & 0x3fff]; }
export function cosAngle(value: number): number { return sinAngle(value + 0x4000); }

const tmpOrthoRotation: QuaternionArr = [0, 0, 0, 1];
const tmpOrthoAxisY: Vector3Arr = [0, 0, 0];
const tmpOrthoAxisYInput: Vector3Arr = [0, 1, 0];

export function getRotatorQuaternionElements(pitch: number, yaw: number, roll: number, target: QuaternionArr = [0, 0, 0, 1]): QuaternionArr {
    const SR = sinRotator(roll),
        SP = sinRotator(pitch),
        SY = sinRotator(yaw),
        CR = sinRotator(roll + 0x4000),
        CP = sinRotator(pitch + 0x4000),
        CY = sinRotator(yaw + 0x4000);

    const LX = CP * CY;
    const LY = CP * SY;
    const LZ = SP;

    const PX = SR * SP * CY - CR * SY;
    const PY = SR * SP * SY + CR * CY;
    const PZ = - SR * CP;

    const YX = -(CR * SP * CY + SR * SY);
    const YY = CY * SR - CR * SP * SY;
    const YZ = CR * CP;

    // Native UE2 rotation matrix (column-vector convention: columns are the
    // world-space images of the local X/Y/Z axes), no axis swap:
    // m00 = LX, m01 = PX, m02 = YX
    // m10 = LY, m11 = PY, m12 = YY
    // m20 = LZ, m21 = PZ, m22 = YZ
    const m00 = LX, m01 = PX, m02 = YX;
    const m10 = LY, m11 = PY, m12 = YY;
    const m20 = LZ, m21 = PZ, m22 = YZ;

    const trace = m00 + m11 + m22;
    let x, y, z, w;

    if (trace > 0) {
        const s = Math.sqrt(trace + 1.0) * 2; // s = 4 * qw
        w = 0.25 * s;
        x = (m21 - m12) / s;
        y = (m02 - m20) / s;
        z = (m10 - m01) / s;
    } else if ((m00 > m11) && (m00 > m22)) {
        const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2; // s = 4 * qx
        w = (m21 - m12) / s;
        x = 0.25 * s;
        y = (m01 + m10) / s;
        z = (m02 + m20) / s;
    } else if (m11 > m22) {
        const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2; // s = 4 * qy
        w = (m02 - m20) / s;
        x = (m01 + m10) / s;
        y = 0.25 * s;
        z = (m12 + m21) / s;
    } else {
        const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2; // s = 4 * qz
        w = (m10 - m01) / s;
        x = (m02 + m20) / s;
        y = (m12 + m21) / s;
        z = 0.25 * s;
    }

    target[0] = x;
    target[1] = y;
    target[2] = z;
    target[3] = w;

    return target;
}

export function sinRotator(value: number): number {
    const index = (value >> 2) & 0x3fff;

    // Core 0x101e29dc: float32 SinTab; its half-turn value differs from Math.sin(Math.PI).
    return index === 0x2000 ? 1.2246063538223773e-16 : Math.fround(arrSin[index]);
}

export function getRotationQuaternionElements(direction: Vector3Arr, out: QuaternionArr): QuaternionArr {
    // Retail Core FVector::Rotation 0x1014f310: 65535/(2*PI), float-to-int truncation at 0x1017cfa0.
    const unit = 65535 / (2 * Math.PI);

    return getRotatorQuaternionElements(
        Math.trunc(Math.atan2(direction[2], Math.hypot(direction[0], direction[1])) * unit),
        Math.trunc(Math.atan2(direction[1], direction[0]) * unit),
        0,
        out
    );
}

export function getOrthoRotationQuaternionElements(xAxis: Vector3Arr, yAxis: Vector3Arr, zAxis: Vector3Arr, out: QuaternionArr): QuaternionArr {
    const m11 = xAxis[0], m12 = yAxis[0], m13 = zAxis[0];
    const m21 = xAxis[1], m22 = yAxis[1], m23 = zAxis[1];
    const m31 = xAxis[2], m32 = yAxis[2], m33 = zAxis[2];
    // Retail Core FCoords::OrthoRotation 0x1014f940: double[0x10195450]=32768/PI, truncation at 0x1017cfa0.
    const pitch = Math.trunc(Math.atan2(m31, Math.hypot(m11, m21)) * 32768 / Math.PI);
    const yaw = Math.trunc(Math.atan2(m21, m11) * 32768 / Math.PI);

    getRotatorQuaternionElements(pitch, yaw, 0, tmpOrthoRotation);
    applyQuaternionElements(tmpOrthoAxisYInput, tmpOrthoRotation, tmpOrthoAxisY);
    // 0x1014f9f5..0x1014fa3f: atan2(ZAxis dot S.YAxis, YAxis dot S.YAxis).
    const roll = Math.trunc(Math.atan2(
        m13 * tmpOrthoAxisY[0] + m23 * tmpOrthoAxisY[1] + m33 * tmpOrthoAxisY[2],
        m12 * tmpOrthoAxisY[0] + m22 * tmpOrthoAxisY[1] + m32 * tmpOrthoAxisY[2]
    ) * 32768 / Math.PI);

    return getRotatorQuaternionElements(pitch, yaw, roll, out);
}

export default getRotatorQuaternionElements;
