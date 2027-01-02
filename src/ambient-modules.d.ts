declare module "*.wasm" {
    const value: string;
    export default value;
}

declare module "!!raw-loader!*" {
    const value: string;
    export default value;
}

declare module "@generated/classes" {
    import type { ANativePackage, UStruct } from "@l2js/core";
    import type { makePrebuiltLayout } from "@l2js/core/unreal/un-struct";

    export default function createPrebuiltClasses(makeLayout: typeof makePrebuiltLayout): (struct: UStruct, pkg: ANativePackage) => any;
}

declare module "pako/lib/zlib/constants.js";
declare module "three-wasm/SortedIndexBuffer" {
    class SortedIndexState {
        public indices: Uint32Array;
        public apply(x: number, y: number, z: number, entering: boolean): boolean;
        public dispose(): void;
    }

    export class SortedIndexBuffer {
        public constructor(positions: Float32Array, source: Uint8Array | Uint16Array | Uint32Array, firstVertex?: number);
        public createState(): SortedIndexState;
        public dispose(): void;
    }
}

declare module "three-wasm/Particles" {
    import type { Matrix4, Vector3, Vector4 } from "three";

    export const particleFields: Readonly<Record<string, number>>;

    export class SpriteParticles {
        public readonly values: Float64Array;
        public readonly config: Float64Array;
        public readonly expired: Uint32Array;
        public readonly expiredCount: number;

        public static create(capacity: number, sizeScale: { relTime: number, relSize: number }[], colorScale: { relativeTime: number, color: Vector4 }[]): SpriteParticles | null;
        public age(limit: number, dt: number, respawn: boolean): number;
        public rebase(limit: number, matrix: Matrix4): void;
        public tick(limit: number, dt: number, acceleration: Vector3, ownerOffset: Vector3, relative: boolean, spray: boolean, radius: number, opacity: number,
            emitterFade: number, drawStyle: number, stopColor: boolean, fadeIn: boolean, fadeOut: boolean, fadeStart: number, fadeEnd: number,
            sizeMode: number, sizeRepeats: number, colorRepeats: number): number;
        public writeWorld(buffer: SpriteBuffers, limit: number, count: number, matrix: Matrix4, right: Vector3, up: Vector3, center: Vector3,
            spin: boolean, tilesU: number, tilesV: number, first: number, end: number): number;
        public writeInstances(buffer: SpriteBuffers, spin: boolean, tilesU: number, tilesV: number, first: number, end: number): number;
        public dispose(): void;
    }

    export class SpriteBuffers {
        public readonly attributes: Float32Array[];
        public static create(capacity: number, world: boolean, blend: boolean, direction?: boolean): SpriteBuffers | null;
        public dispose(): void;
    }
}
