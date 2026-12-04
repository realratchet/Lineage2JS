import RAPIER, { ColliderDesc, RigidBodyDesc } from "@dimforge/rapier3d";
import { Quaternion, Vector3 } from "three";
import type { ActorCollisionProfile_T, CollisionHull_T, CollisionPrimitive_T, ICollidable } from "./objects";
import { GameObject } from "../game/components";
import { ColliderComponent } from "../physics/components/physics-component";
import type { Vector3Arr } from "@l2js/engine";
import type { IBSPCollisionNodeDecodeInfo_T } from "@l2js/engine/contracts/mesh";
import { releaseBspCollision } from "../physics/bsp-collision-wasm";
import buildCollisionModel from "../physics/collision-model";
import type { ScriptHost_T, ScriptValue_T, default as UnScriptVM } from "../ue-script/vm";
import type { ScriptObjectFactory_T } from "../game/script-component";
import Volume from "./volume";
import { releaseTouching } from "./components/transform-component";

const tmpPosition = new Vector3();
const tmpQuaternion = new Quaternion();
const tmpCapA = new Vector3();
const tmpCapB = new Vector3();
const CLIP_EPSILON = 0.01;

type HullPlane_T = { normal: Vector3, constant: number };
type BSPColliderDesc_T = { desc: ColliderDesc, nodeIndex: number };
type HullGeometry_T = { vertices: Float32Array, indices: Uint32Array };

export class BSPCollider extends GameObject implements ICollidable {
    declare public readonly isCollidable: boolean;
    public scriptClassId: string = null;
    public scriptProperties: Map<string, ScriptValue_T> = null;
    public actorUuid: string = null;
    public scriptActor: Volume = null;
    public levelInfoActor: ScriptHost_T = null;

    protected readonly colliderDescs: BSPColliderDesc_T[] = [];
    protected readonly analyticalPrimitive: CollisionPrimitive_T<"bsp">;
    protected readonly colliders: RAPIER.Collider[] = [];
    protected rigidbody: RAPIER.RigidBody = null;
    protected readonly collisionRadius: number;
    protected readonly collisionProfile: ActorCollisionProfile_T;
    protected scriptVM: UnScriptVM = null;
    protected scriptObjectFactory: ScriptObjectFactory_T = null;

    public constructor(nodes: IBSPCollisionNodeDecodeInfo_T[], rootOutside: boolean, collisionRadius: number, collisionProfile: ActorCollisionProfile_T = null) {
        super();

        if (!Number.isFinite(collisionRadius)) throw new Error(`BSP collision has invalid LevelInfo radius '${collisionRadius}'.`);
        this.collisionRadius = collisionRadius;
        this.collisionProfile = collisionProfile;

        (this as any).isCollidable = true;
        (this as any).isBSPCollider = true;

        this.name = "BSPCollision";

        const model = buildCollisionModel(nodes, rootOutside);

        for (let i = 0, len = model.hulls.length; i < len; i++) {
            const hull = model.hulls[i];
            const center = hull.bounds.getCenter(new Vector3());
            const geometry = buildHullGeometry(hull, center);

            if (geometry.indices.length < 3) throw new Error(`BSP collision hull ${i} has no faces.`);

            const colliderDesc = ColliderDesc.trimesh(geometry.vertices, geometry.indices);

            colliderDesc.setTranslation(center.x, center.y, center.z);
            this.colliderDescs.push({ desc: colliderDesc, nodeIndex: i });
        }

        this.analyticalPrimitive = { kind: "bsp", model, bounds: model.bounds, supportsZeroExtent: true, supportsNonZeroExtent: true, supportsPointCheck: true };
        this.addComponent(new ColliderComponent());
    }

    public createCollider(physicsWorld: RAPIER.World): RAPIER.Collider {
        if (this.scriptVM && !this.scriptActor) this.setScriptRuntime(this.scriptVM, this.scriptObjectFactory);
        if (this.colliders.length > 0) return this.colliders[0];
        if (this.colliderDescs.length === 0) throw new Error("BSP collision has no hulls.");

        this.rigidbody = physicsWorld.createRigidBody(RigidBodyDesc.fixed());

        for (const info of this.colliderDescs) {
            try {
                this.colliders.push(physicsWorld.createCollider(info.desc, this.rigidbody));
            } catch (e) {
                throw new Error(`Failed to create BSP collision hull ${info.nodeIndex}: ${e}`);
            }
        }

        this.rigidbody.setTranslation(this.getWorldPosition(tmpPosition), false);
        this.rigidbody.setRotation(this.getWorldQuaternion(tmpQuaternion), false);

        return this.colliders[0];
    }

    public releaseCollider() {
        releaseBspCollision(this.analyticalPrimitive.model);
        if (this.scriptActor) releaseTouching(this.scriptActor);
        this.colliders.length = 0;
        this.rigidbody = null;
    }

    public getCollider(): RAPIER.Collider { return this.colliders[0]; }
    public getCollisionRadius(): number { return this.collisionRadius; }
    public getCollisionProfile(): ActorCollisionProfile_T { return this.scriptActor ? this.scriptActor.getCollisionProfile() : this.collisionProfile; }
    public getColliders(): RAPIER.Collider[] { return this.colliders; }
    public getRigidbody(): RAPIER.RigidBody { return this.rigidbody; }
    public getCollisionPrimitive(): CollisionPrimitive_T { return this.analyticalPrimitive; }

    public setScriptRuntime(vm: UnScriptVM, objectFactory: ScriptObjectFactory_T): void {
        this.scriptVM = vm;
        this.scriptObjectFactory = objectFactory;
        if (!this.scriptActor) this.scriptActor = new Volume(this);
        vm.setHostLibrary(this.scriptActor, vm.getHostLibrary(this as any));
        this.scriptActor.setScriptRuntime(vm, objectFactory, false);
    }
}

function buildHullGeometry(hull: CollisionHull_T, center: Vector3): HullGeometry_T {
    let faces = makeBoxFaces(hull.bounds.min.toArray() as Vector3Arr, hull.bounds.max.toArray() as Vector3Arr);

    for (const plane of hull.planes) {
        faces = clipFaces(faces, { normal: new Vector3(plane[0], plane[1], plane[2]), constant: plane[3] });

        if (faces.length === 0) break;
    }

    const vertices: number[] = [];
    const indices: number[] = [];
    const cacheVertices = new Map<string, number>();

    for (const face of faces) {
        const faceIndices: number[] = [];

        for (const vertex of face) {
            const key = `${Math.round(vertex.x * 1000)},${Math.round(vertex.y * 1000)},${Math.round(vertex.z * 1000)}`;
            let index = cacheVertices.get(key);

            if (index === undefined) {
                index = vertices.length / 3;
                cacheVertices.set(key, index);
                vertices.push(vertex.x - center.x, vertex.y - center.y, vertex.z - center.z);
            }

            if (faceIndices[faceIndices.length - 1] !== index) faceIndices.push(index);
        }

        if (faceIndices[0] === faceIndices[faceIndices.length - 1]) faceIndices.pop();

        for (let i = 1; i < faceIndices.length - 1; i++)
            if (!isDegenerateTriangle(vertices, faceIndices[0], faceIndices[i], faceIndices[i + 1]))
                indices.push(faceIndices[0], faceIndices[i], faceIndices[i + 1]);
    }

    return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

function isDegenerateTriangle(vertices: number[], ia: number, ib: number, ic: number): boolean {
    const ax = vertices[ib * 3] - vertices[ia * 3];
    const ay = vertices[ib * 3 + 1] - vertices[ia * 3 + 1];
    const az = vertices[ib * 3 + 2] - vertices[ia * 3 + 2];
    const bx = vertices[ic * 3] - vertices[ia * 3];
    const by = vertices[ic * 3 + 1] - vertices[ia * 3 + 1];
    const bz = vertices[ic * 3 + 2] - vertices[ia * 3 + 2];
    const cx = ay * bz - az * by;
    const cy = az * bx - ax * bz;
    const cz = ax * by - ay * bx;

    return cx * cx + cy * cy + cz * cz < 1e-8;
}

function makeBoxFaces(min: Vector3Arr, max: Vector3Arr): Vector3[][] {
    const v000 = new Vector3(min[0], min[1], min[2]);
    const v001 = new Vector3(min[0], min[1], max[2]);
    const v010 = new Vector3(min[0], max[1], min[2]);
    const v011 = new Vector3(min[0], max[1], max[2]);
    const v100 = new Vector3(max[0], min[1], min[2]);
    const v101 = new Vector3(max[0], min[1], max[2]);
    const v110 = new Vector3(max[0], max[1], min[2]);
    const v111 = new Vector3(max[0], max[1], max[2]);

    return [
        [v000, v001, v011, v010],
        [v100, v110, v111, v101],
        [v000, v100, v101, v001],
        [v010, v011, v111, v110],
        [v000, v010, v110, v100],
        [v001, v101, v111, v011]
    ];
}

function clipFaces(faces: Vector3[][], plane: HullPlane_T): Vector3[][] {
    const clippedFaces: Vector3[][] = [];
    const cap: Vector3[] = [];

    for (const face of faces) {
        const clipped: Vector3[] = [];
        let previous = face[face.length - 1];
        let previousDistance = plane.normal.dot(previous) - plane.constant;
        let previousInside = previousDistance <= CLIP_EPSILON;

        for (const current of face) {
            const currentDistance = plane.normal.dot(current) - plane.constant;
            const currentInside = currentDistance <= CLIP_EPSILON;

            if (previousInside !== currentInside) {
                const vertex = previous.clone().lerp(current, previousDistance / (previousDistance - currentDistance));

                clipped.push(vertex);
                cap.push(vertex);
            }

            if (currentInside) clipped.push(current);

            previous = current;
            previousDistance = currentDistance;
            previousInside = currentInside;
        }

        if (clipped.length >= 3) clippedFaces.push(clipped);
    }

    const capFace = sortCap(cap, plane.normal);

    if (capFace.length >= 3) clippedFaces.push(capFace);

    return clippedFaces;
}

function sortCap(vertices: Vector3[], normal: Vector3): Vector3[] {
    const cacheVertices = new Map<string, Vector3>();

    for (const vertex of vertices) {
        const key = `${Math.round(vertex.x * 1000)},${Math.round(vertex.y * 1000)},${Math.round(vertex.z * 1000)}`;

        if (!cacheVertices.has(key)) cacheVertices.set(key, vertex);
    }

    const result = [...cacheVertices.values()];

    if (result.length < 3) return result;

    const center = new Vector3();
    const axisX = new Vector3();
    const axisY = new Vector3();

    for (const vertex of result) center.add(vertex);

    center.multiplyScalar(1 / result.length);

    if (Math.abs(normal.x) > Math.abs(normal.z)) axisX.set(-normal.y, normal.x, 0).normalize();
    else axisX.set(0, -normal.z, normal.y).normalize();

    axisY.crossVectors(normal, axisX).normalize();
    result.sort((a, b) => {
        tmpCapA.copy(a).sub(center);
        tmpCapB.copy(b).sub(center);

        return Math.atan2(axisY.dot(tmpCapA), axisX.dot(tmpCapA)) - Math.atan2(axisY.dot(tmpCapB), axisX.dot(tmpCapB));
    });

    return result;
}

export default BSPCollider;
