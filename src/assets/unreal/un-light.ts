import hsvToRgb, { saturationToBrightness } from "./utils/hsv-to-rgb";
import { generateUUID } from "three/src/math/MathUtils";
import UAActor, { type IEdgesObjectDecodeInfo } from "./un-aactor";
import FVector from "./un-vector";
import type { DecodeLibrary, IBaseObjectDecodeInfo } from "./decode-library";
import type { DecodeLibraryBuilder } from "./decode-library-builder";
import type { Vector3Arr } from "./library-types";
import type { ISunLightDecodeInfo } from "./un-movable-sunlight";

export type CoronaDecodeInfo_T = { texture: string, drawScale: number, scale: Vector3Arr, minSize: number, maxSize: number, rotation: number, rotationOffset: number, scaleGlow: number };

export type ILightDecodeInfo = IBaseObjectDecodeInfo & {
    type: "Light",
    dynamic: boolean,
    isSpecialLit: boolean,
    hsv: [number, number, number],
    radius: number,
    directional: boolean,
    lightType: LightType_T,
    lightEffect: LightEffect_T,
    cone: number,
    isSunlightColor: boolean,
    period: number,
    phase: number,
    corona?: CoronaDecodeInfo_T
};


export abstract class ULight extends UAActor {
    declare public readonly effect: LightEffect_T;
    declare public readonly brightness: number;
    declare public readonly radius: number;
    declare public readonly hue: number;
    declare public readonly saturation: number;

    declare public readonly type: LightType_T;
    declare public readonly hasCorona: boolean;
    declare public readonly period: number;
    declare public readonly phase: number;
    declare public readonly cone: number;
    declare public readonly isDynamic: boolean;
    declare public readonly lightOnTime: number;
    declare public readonly lightOffTime: number;

    declare public readonly minCoronaSize: number;
    declare public readonly maxCoronaSize: number;
    declare public readonly coronaRotation: number;
    declare public readonly coronaRotationOffset: number;

    public worldLightRadius() { return 25 * (this.radius + 1); }

    declare public readonly isSunlightColor: boolean;
    declare public readonly isTimeLight: boolean;
    // protected _lightPrevTime: any;
    // protected _lightLifeTime: any;
    // protected _useOwnFinalBlend: any;

    protected getPropertyMap() {
        return Object.assign({}, super.getPropertyMap(), {
            "LightEffect": "effect",
            "LightRadius": "radius",
            "LightBrightness": "brightness",
            "LightHue": "hue",
            "LightSaturation": "saturation",

            "LightType": "type",
            "bCorona": "hasCorona",

            "LightPeriod": "period",
            "LightPhase": "phase",
            "LightCone": "cone",
            "bDynamicLight": "isDynamic",

            "LightOnTime": "lightOnTime",
            "LightOffTime": "lightOffTime",


            "MinCoronaSize": "minCoronaSize",
            "MaxCoronaSize": "maxCoronaSize",
            "CoronaRotation": "coronaRotation",
            "CoronaRotationOffset": "coronaRotationOffset",

            "bSunlightColor": "isSunlightColor",
            "bTimeLight": "isTimeLight",
            // "LightPrevTime": "_lightPrevTime",
            // "LightLifeTime": "_lightLifeTime",
            // "UseOwnFinalBlend": "_useOwnFinalBlend"
        });
    }

    protected getRegionLineHelper(color: [number, number, number] = [1, 0, 1], ignoreDepth: boolean = false) {
        const lineGeometryUuid = generateUUID();
        const _a = this.region.getZone().location;
        const _b = this.location;

        const a = FVector.make(_a.x, _a.z, _a.y);
        const b = FVector.make(_b.x, _b.z, _b.y);

        const geoPosition = a.sub(b);
        const regionHelper = {
            type: "Edges",
            geometry: lineGeometryUuid,
            color,
            ignoreDepth
        } as IEdgesObjectDecodeInfo;

        const geometryInfo = {
            indices: new Uint8Array([0, 1]),
            attributes: {
                positions: new Float32Array([
                    0, 0, 0,
                    geoPosition.x, geoPosition.y, geoPosition.z
                ])
            }
        };

        return { object: regionHelper, uuid: lineGeometryUuid, geometry: geometryInfo };
    }

    public getColor(): [number, number, number] {
        const [x, y, z] = hsvToRgb(this.hue, this.saturation, 255);
        const brightness = saturationToBrightness(this.brightness);

        // debugger;

        // const lightType = this.type;

        // console.log(`x: ${x}, y: ${y}, z: ${z}, w: ${w}`);

        // let someColor_88 = 0;
        // let actor1: any;
        // let GMath_exref: any;

        // debugger;

        // switch (lightType) {
        //     case 0x7:
        //         someColor_88 = actor1[0x2].field_0xe;
        //         if (someColor_88 === 0x0) {
        //             someColor_88 = 1.401298e-45;
        //         }
        //         let someFloat = actor1[0x2].field_0xf << 0x8;
        //         let uVar4 = FUN_10740ab4();
        //         let tmp_double = (GMath_exref + (uVar4 >> 0x2 & 0x3fff) * 0x4 + 0x8c) * 0.09 + 0.9;

        //         debugger;
        //         break;
        //     default:
        //         debugger;
        //         break;
        // }

        return [x * brightness, y * brightness, z * brightness];
    }

    public getCoronaDecodeInfo(builder: DecodeLibraryBuilder): CoronaDecodeInfo_T {
        const skin = this.hasCorona && this.skins ? this.skins[0] : null;
        const texture = skin ? builder.pullMaterial(skin) : null;

        if (!texture || builder.library.materials[texture].materialType !== "texture") return undefined; // AddCoronaLight 0x105e81dc takes textures only

        return { texture, drawScale: this.drawScale, scale: this.scale.getElements(), minSize: this.minCoronaSize, maxSize: this.maxCoronaSize, rotation: this.coronaRotation, rotationOffset: this.coronaRotationOffset, scaleGlow: this.scaleGlow };
    }

    public getDecodeInfo(_library: DecodeLibrary): ILightDecodeInfo | ISunLightDecodeInfo {
        // debugger;

        return {
            uuid: this.uuid,
            type: "Light",
            hsv: [this.hue, this.saturation, this.brightness],
            dynamic: this.isDynamic,
            isSpecialLit: this.isSpecialLit,
            cone: this.cone,
            lightType: this.type.valueOf(),
            lightEffect: this.effect.valueOf(),
            directional: this.isDirectional,
            radius: this.radius,
            name: this.objectName,
            isSunlightColor: this.isSunlightColor,
            position: this.location.getElements(),
            scale: this.scale.getElements(),
            quaternion: this.rotation.getQuaternionElements() || [0, 0, 0, 1],
            period: this.period,
            phase: this.phase,
            children: [/*this.getRegionLineHelper(library, [1, 0, 0])*/]
        };
    }
}

export enum LightEffect_T {
    LE_None = 0x00,
    LE_TorchWaver = 0x01,
    LE_FireWaver = 0x02,
    LE_WateryShimmer = 0x03,
    LE_Searchlight = 0x04,
    LE_SlowWave = 0x05,
    LE_FastWave = 0x06,
    LE_CloudCast = 0x07,
    LE_StaticSpot = 0x08,
    LE_Shock = 0x09,
    LE_Disco = 0x0A,
    LE_Warp = 0x0B,
    LE_Spotlight = 0x0C,
    LE_NonIncidence = 0x0D,
    LE_Shell = 0x0E,
    LE_OmniBumpMap = 0x0F,
    LE_Interference = 0x10,
    LE_Cylinder = 0x11,
    LE_Rotor = 0x12,
    LE_Sunlight = 0x13,
    LE_QuadraticNonIncidence = 0x14
}

export enum LightType_T {
    LT_None = 0x0,
    LT_Steady = 0x1,
    LT_Pulse = 0x2,
    LT_Blink = 0x3,
    LT_Flicker = 0x4,
    LT_Strobe = 0x5,
    LT_BackdropLight = 0x6,
    LT_SubtlePulse = 0x7,
    LT_TexturePaletteOnce = 0x8,
    LT_TexturePaletteLoop = 0x9,
    LT_FadeOut = 0xA,
    LT_Fade = 0xB
};

export default ULight;

// function LODWORD(x: number) { return x & 0xFFFFFFFF };

// function __CFADD__(x: number, y: number) {
    // return Number(x > (x + y));
// }

// function f2i(v: number) { return new Uint32Array(new Float32Array([v]).buffer)[0]; }
// function i2f(v: number) { return new Float32Array(new Uint32Array([v]).buffer)[0]; }

// function ftol2(a1: number) {
    // // let b = Math.ceil(a);

    // // if (isFinite(b) && b !== 0) {
    // //     let c = a - b;

    // //     if (c >= 0) {
    // //         debugger;
    // //     } else {
    // //         let d = f2i(c);
    // //         let e = (d + 0x7FFFFFFF)/* - 1*/;
    // //         let carry = Number(new Uint32Array([e])[0] < e);

    // //         if (!carry)
    // //             debugger;

    // //         return b - carry;
    // //     }
    // // } else {
    // //     debugger;
    // // }


    // let a = Math.trunc(a1);
    // let v1 = a;
    // let result = Math.trunc(a1);
    // if (result || (v1 = Math.trunc(a1) >> 32, (v1 & 0x7FFFFFFF) != 0)) {
        // if (v1 >= 0) {
            // // debugger;
            // let c = a1 - Math.trunc(a1);
            // let dwc = f2i(c);
            // let carry = __CFADD__(LODWORD(dwc), 0x7FFFFFFF);

            // if (carry > 0)
                // debugger;

            // result = result - carry;
        // } else {
            // debugger;
            // // return (__PAIR64__(result, -(float)(a1 - (double)(__int64)a1)) + 0x7FFFFFFF) >> 32;
        // }
    // }
    // return result;
// }

// function toSin(v: number) { return Math.sin((v + v) * 0.0001917475984857051); }
// function toSqrt(v: number) { return Math.sqrt(v * 6.103516e-05); }

// const LUT_SIN = new Array(0x4000).fill(1).map((_, i) => toSin(i));
// const LUT_SQRT = new Array(0x4000).fill(1).map((_, i) => toSqrt(i));

// const LUT_SIN_RAD = new Array(0x4000).fill(1).map((_, i) => toSin(i) * RAD2DEG)

// debugger;

// (function unkFunc() {
//     let a = 0x20;

//     if (a < 1) a = 1;

//     let x = 6.49065196514129638671875e-1;//5.4150390625e-1;
//     let y = 0;

//     // first branch without carry -> 1.28317940235137939453125
//     // with carry -> 6.49065196514129638671875e-1

//     // 5.8258211612701416015625e-1  -> 0.5825821161270142
//     // 5.4150390625e-1              -> 0.54150390625
//     // 6.4640057086944580078125e-1  -> 0.6464005708694458
//     let z = x * 2293760.0; // = 1192957.7734375
//     y = y << 8; // = 0

//     z = z / 32; // = 37279.930419921875

//     z = z + y; // = 37279.930419921875

//     // let [eax, edx] = ftol2_ghidra(z);

//     // let w = eax;

//     // let b = (Math.floor(w) >> 2) & 0x3FFF;
//     let c = (Math.floor(ftol2(z)) >> 2) & 0x3FFF;

//     let sin = LUT_SIN[c];
//     let out = sin * 0.090000004 + 0.89999998;

//     // debugger;

//     // const aa = i2f(-1099808769);
//     // let z = ftol2(x);

//     // 

//     debugger;

//     return out;
// })();
