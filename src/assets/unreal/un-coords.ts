import FRotator from "./un-rotator";
import FScale from "./un-scale";
import FVector from "./un-vector";
import UObject from "./un-object";
import { cosAngle, getOrthoRotationQuaternionElements, sinAngle } from "./utils/rotator";

export abstract class FCoords extends UObject {
    declare public ["constructor"]: typeof FCoords;

    public static readonly plainStructFields = true; // values live in fields, not propertyDict (see UObject.loadNative)

    public static getOrthoRotationQuaternionElements = getOrthoRotationQuaternionElements;

    declare public origin: FVector;
    declare public xAxis: FVector;
    declare public yAxis: FVector;
    declare public zAxis: FVector;

    protected getPropertyMap() {
        return Object.assign({}, super.getPropertyMap(), {
            "Origin": "origin",
            "XAxis": "xAxis",
            "YAxis": "yAxis",
            "ZAxis": "zAxis",
        });
    }


    public toString(): string {
        return `Corrds=(name=${this.objectName}, orig=${this.origin}, x=${this.xAxis}, y=${this.yAxis}, ${this.zAxis})`;
    }

    public constructor(origin?: FVector, xAxis?: FVector, yAxis?: FVector, zAxis?: FVector) {
        super();

        this.origin = origin || this.origin;
        this.xAxis = xAxis || this.xAxis;
        this.yAxis = yAxis || this.yAxis;
        this.zAxis = zAxis || this.zAxis;
    }

    public transpose() {
        return FCoords.make(
            this.origin.multiplyScalar(-1).transformVectorBy(this),
            FVector.make(this.xAxis.x, this.yAxis.x, this.zAxis.x),
            FVector.make(this.xAxis.y, this.yAxis.y, this.zAxis.y),
            FVector.make(this.xAxis.z, this.yAxis.z, this.zAxis.z)
        );
    }

    public mul(other: FCoords): FCoords;
    public mul(other: FRotator): FCoords;
    public mul(other: FVector): FCoords;
    public mul(other: FScale): FCoords;
    public mul(other: unknown): FCoords {
        if (other instanceof FCoords) return mulCoords(this, other);
        if (other instanceof FRotator) return mulRotator(this, other);
        if (other instanceof FVector) return mulVector(this, other);
        if (other instanceof FScale) return mulScale(this, other);

        debugger;
        throw new Error("Invalid multiplication");
    }

    public div(other: FRotator): FCoords;
    public div(other: FVector): FCoords;
    public div(other: FScale): FCoords;
    public div(other: unknown): FCoords {
        if (other instanceof FRotator) return divRotator(this, other);
        if (other instanceof FVector) return divVector(this, other);
        if (other instanceof FScale) return divScale(this, other);

        debugger;
        throw new Error("Invalid division");
    }

    public static fromRotator(rotation: FRotator): FCoords {
        const unit = FCoords.make(FVector.make(0, 0, 0), FVector.make(1, 0, 0), FVector.make(0, 1, 0), FVector.make(0, 0, 1));
        return unit.div(rotation);
    }
}

export default FCoords;

function mulCoords(coord: FCoords, other: FCoords): FCoords {
    const origin = coord.origin.transformPointBy(other);
    const xAxis = coord.xAxis.transformVectorBy(other);
    const yAxis = coord.yAxis.transformVectorBy(other);
    const zAxis = coord.zAxis.transformVectorBy(other);

    return FCoords.make(origin, xAxis, yAxis, zAxis);
}

function mulRotator(coord: FCoords, other: FRotator): FCoords {
    coord = coord.mul(
        FCoords.make
            (
                FVector.make(0, 0, 0),
                FVector.make(+cosAngle(other.yaw), +sinAngle(other.yaw), +0),
                FVector.make(-sinAngle(other.yaw), +cosAngle(other.yaw), +0),
                FVector.make(+0, +0, +1)
            )
    );

    coord = coord.mul(
        FCoords.make
            (
                FVector.make(0, 0, 0),
                FVector.make(+cosAngle(other.pitch), +0, +sinAngle(other.pitch)),
                FVector.make(+0, +1, +0),
                FVector.make(-sinAngle(other.pitch), +0, +cosAngle(other.pitch))
            )
    );

    coord = coord.mul(
        FCoords.make
            (
                FVector.make(0, 0, 0),
                FVector.make(+1, +0, +0),
                FVector.make(+0, +cosAngle(other.roll), -sinAngle(other.roll)),
                FVector.make(+0, +sinAngle(other.roll), +cosAngle(other.roll))
            )
    );

    return coord;
}

function mulVector(coord: FCoords, other: FVector): FCoords {
    return FCoords.make(
        coord.origin.sub(other),
        coord.xAxis, coord.yAxis, coord.zAxis
    );
}

function mulScale(_coord: FCoords, _other: FScale): FCoords {
    throw new Error("not implemented")
}

function divRotator(coord: FCoords, other: FRotator): FCoords {
    // const roll = FCoords.make
        // (
            // FVector.make(0, 0, 0),
            // FVector.make(+1, -0, +0),
            // FVector.make(-0, +GMath().cos(other.roll), +GMath().sin(other.roll)),
            // FVector.make(+0, -GMath().sin(other.roll), +GMath().cos(other.roll))
        // );

    // const pitch = FCoords.make
        // (
            // FVector.make(0, 0, 0),
            // FVector.make(+GMath().cos(other.pitch), +0, -GMath().sin(other.pitch)),
            // FVector.make(+0, +1, -0),
            // FVector.make(+GMath().sin(other.pitch), +0, +GMath().cos(other.pitch))
        // );

    // const yaw = FCoords.make
        // (
            // FVector.make(0, 0, 0),
            // FVector.make(+GMath().cos(other.yaw), -GMath().sin(other.yaw), -0),
            // FVector.make(+GMath().sin(other.yaw), +GMath().cos(other.yaw), +0),
            // FVector.make(-0, +0, +1)
        // );

    coord = coord.mul(
        FCoords.make
            (
                FVector.make(0, 0, 0),
                FVector.make(+1, -0, +0),
                FVector.make(-0, +cosAngle(other.roll), +sinAngle(other.roll)),
                FVector.make(+0, -sinAngle(other.roll), +cosAngle(other.roll))
            )
    );

    coord = coord.mul(
        FCoords.make
            (
                FVector.make(0, 0, 0),
                FVector.make(+cosAngle(other.pitch), +0, -sinAngle(other.pitch)),
                FVector.make(+0, +1, -0),
                FVector.make(+sinAngle(other.pitch), +0, +cosAngle(other.pitch))
            )
    );

    coord = coord.mul(
        FCoords.make
            (
                FVector.make(0, 0, 0),
                FVector.make(+cosAngle(other.yaw), -sinAngle(other.yaw), -0),
                FVector.make(+sinAngle(other.yaw), +cosAngle(other.yaw), +0),
                FVector.make(-0, +0, +1)
            )
    );

    return coord;
}

function divVector(coord: FCoords, other: FVector): FCoords {
    const origin = coord.origin.add(other);

    return FCoords.make(
        origin,
        coord.xAxis, coord.yAxis, coord.zAxis
    );
}

function divScale(_coord: FCoords, _other: FScale): FCoords {
    throw new Error("not implemented");
}
