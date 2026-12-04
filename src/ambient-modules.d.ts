declare module "*.wasm" {
    const value: string;
    export default value;
}

declare module "@generated/classes" {
    export default function getPrebuiltClass(struct: any, pkg: any): any;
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

declare module "three-wasm/TerrainCollision" {
    import type { Vector3 } from "three";
    type CollisionTriangleIndex_T = import("./objects/objects").CollisionTriangleIndex_T;

    export class TerrainCollision {
        public static readonly generation: number;
        public readonly result: Float64Array;
        public static create(vertices: Float32Array, indices: Uint32Array, grid: CollisionTriangleIndex_T): TerrainCollision | null;
        public sweep(start: Vector3, end: Vector3, extent: Vector3, maxTime: number): number;
        public dispose(): void;
    }
}

declare module "three-wasm/BspCollision" {
    import type { Vector3 } from "three";
    type CollisionModel_T = import("./objects/objects").CollisionModel_T;

    export class BspCollision {
        public static readonly generation: number;
        public readonly result: Float64Array;
        public static create(model: CollisionModel_T): BspCollision | null;
        public query(matrix: ArrayLike<number>, normalMatrix: ArrayLike<number>, point: boolean, start: Vector3, end: Vector3, extent: Vector3): boolean;
        public dispose(): void;
    }
}

declare module "three-wasm/PawnPose" {
    import type { Bone, Box3, Interpolant, KeyframeTrack, LinearInterpolant, Matrix4, Mesh, QuaternionLinearInterpolant, Sphere } from "three";

    export class PawnPoseTracks {
        public readonly indices: Uint32Array;
        public readonly values: Float64Array;

        public static create(tracks: KeyframeTrack[], interpolants: Interpolant[], constructors?: { LinearInterpolant?: typeof LinearInterpolant, QuaternionLinearInterpolant?: typeof QuaternionLinearInterpolant }): PawnPoseTracks | null;
        public sample(count: number, time: number): void;
        public dispose(): void;
    }

    export class PawnPoseSkeleton {
        public static create(bones: Bone[], parents: Int32Array, locals: Matrix4[], active: number[]): PawnPoseSkeleton | null;
        public update(inverses: Matrix4[], target: Float32Array, readyRoot: boolean): boolean;
        public dispose(): void;
    }

    export class PawnRenderBounds {
        public static create(meshes: Mesh[]): PawnRenderBounds | null;
        public static primitiveSphere(matrix: Matrix4, source: Sphere, target: Sphere): boolean;
        public update(matrix: Matrix4, box: Box3, sphere: Sphere): boolean;
        public dispose(): void;
    }
}

declare module "three-wasm/StaticMeshCollision" {
    import type { Matrix4, Vector3 } from "three";
    type CollisionTriangleIndex_T = import("./objects/objects").CollisionTriangleIndex_T;

    export class StaticMeshCollision {
        public readonly result: Float64Array;
        public static readonly generation: number;
        public static create(vertices: Float32Array, indices: Uint32Array, nodes: Int32Array, nodeBounds: Float32Array, grid: CollisionTriangleIndex_T): StaticMeshCollision | null;
        public query(matrix: Matrix4, start: Vector3, end: Vector3, extent: Vector3, localStart: Vector3, localEnd: Vector3, localExtent: Vector3, point: boolean, maxTime: number): number;
        public dispose(): void;
    }

    export class CollisionActorBounds {
        public readonly result: Int32Array;
        public static readonly generation: number;
        public static create(records: readonly { primitive: { bounds: import("three").Box3 } }[], cells: Map<number, number[]>): CollisionActorBounds | null;
        public sweep(start: Vector3, end: Vector3, extent: Vector3, minX: number, minY: number, maxX: number, maxY: number): number;
        public dispose(): void;
    }

    export class WorldCollisionBox {
        public queryMark: number;
        public static create(bounds: import("three").Box3): WorldCollisionBox | null;
        public update(bounds: import("three").Box3): void;
        public dispose(): void;
    }

    export class WorldCollisionCell {
        public readonly isDisposed: boolean;
        public static readonly generation: number;
        public static create(boxes: WorldCollisionBox[]): WorldCollisionCell | null;
        public next(first: number, mark: number, start: Vector3, end: Vector3, extent: Vector3): number;
        public dispose(): void;
    }
}

declare module "three-wasm/PawnMatrices" {
    import type { Matrix4, Object3D } from "three";

    export class PawnMatrices {
        public readonly world: Float32Array;
        public readonly view: Float32Array;
        public readonly normal: Float32Array;
        public static create(sources: Object3D[], maxParts: number): PawnMatrices | null;
        public update(camera: Matrix4, pack?: boolean): boolean;
        public dispose(): void;
    }
}
