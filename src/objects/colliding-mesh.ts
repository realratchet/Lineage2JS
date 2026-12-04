import { NativeFunctionIndex_T } from "../ue-script/native-function-index";
import { World, Collider, RigidBody, ColliderDesc, RigidBodyDesc } from "@dimforge/rapier3d";
import type { ActorCollisionProfile_T, CollisionPrimitive_T, CollisionTriangleIndex_T, ICollidable } from "./objects";
import LitActorMesh, { MeshLight_T } from "./lit-actor";
import { Box3, BufferGeometry, Mesh, Object3D, Quaternion, ShaderMaterial, Vector3 } from "three";
import { CollisionActorBounds } from "three-wasm/StaticMeshCollision";
import { usePawnWasm } from "../physics/pawn-wasm";
import { sweptIntersectsBox } from "../physics/collision-primitive";
import { releaseStaticMeshCollision } from "../physics/static-mesh-collision-wasm";
import { WorldCollisionBounds } from "../physics/world-collision-bounds";
import MeshStaticMaterial from "../materials/mesh-static-material/mesh-static-material";
import { EActorViewType_T } from "../assets/unreal/un-aactor";
import buildTriangleIndex, { prepareTriangleIndex } from "../physics/triangle-index";
import { ColliderComponent } from "../physics/components/physics-component";
import type { IStaticMeshActorDecodeInfo, IStaticMeshCollisionDecodeInfo, StaticMeshBatchInfo_T } from "@l2js/engine/contracts/mesh";
import { releaseBspCollision } from "../physics/bsp-collision-wasm";
import buildCollisionModel from "../physics/collision-model";
import StaticMeshActor from "./static-mesh-actor";
import Actor, { type StepSoundData_T } from "./actor";
import type BaseActor from "../base-actor";
import type { default as UnScriptVM, ScriptNativeCall_T, ScriptValue_T } from "../ue-script/vm";
import { ScriptComponent, type ScriptObjectFactory_T } from "../game/script-component";
import { setScriptObjectProperty } from "./actor-properties";
import { releaseTouching, type TouchActor_T, type TransformComponent } from "./components/transform-component";

const tmpPosition = new Vector3();
const tmpQuaternion = new Quaternion();
const tmpScale = new Vector3();

const COLLISION_ACTOR_CELL_SIZE = 512;

function getCollisionActorCell(x: number, y: number) { return (x + 32768) * 65536 + (y + 32768); }

export type CollidingMeshProps_T = { geometry: THREE.BufferGeometry, materials: THREE.Material | THREE.Material[], lightInfo: MeshLight_T, colliderIndices: Uint32Array, scaledGlow: number, isSunAffected?: boolean, isSpecialLit?: boolean, forcedRegionTag?: string, forcedRegion?: number, permeatingLights?: string[], ambient?: { glow: number, vector: number[], isUnlit: boolean }, collision?: ActorCollisionProfile_T, staticMeshCollision?: IStaticMeshCollisionDecodeInfo, collisionIndex?: CollisionTriangleIndex_T };

export class CollidingMesh extends LitActorMesh implements ICollidable {
    public readonly isCollidable: boolean = true;
    declare public readonly isStaticMeshActor: boolean;
    public actorUuid: string;
    public readonly collisionActors: { actor: IStaticMeshActorDecodeInfo; object: StaticMeshActor; primitive: CollisionPrimitive_T<"staticMesh">; firstTriangle: number; triangleCount: number }[] = [];
    public hasChangedCollisionActors = false;
    protected collisionActorCells: Map<number, number[]> = null;
    protected collisionActorMarks: Uint32Array = null;
    protected collisionActorBounds: CollisionActorBounds | number = undefined;
    protected collisionActorTag = 0;
    protected readonly collisionActorCandidates: number[] = [];
    declare public scriptProperties: Map<string, ScriptValue_T>;
    declare public scriptClassId: string;
    public scriptBase: BaseActor = null;

    protected colliderDesc: ColliderDesc;
    protected rigidbodyDesc: RigidBodyDesc;
    protected rigidbody: RigidBody;
    protected collider: Collider;
    protected colliderIndices: Uint32Array;
    protected colliderVertices: Float32Array;
    protected collisionNodes: Int32Array;
    protected collisionBounds: Float32Array;
    protected collisionProfile: ActorCollisionProfile_T;
    protected staticMeshCollision: IStaticMeshCollisionDecodeInfo;
    protected collisionIndex: CollisionTriangleIndex_T;
    protected readonly analyticalBounds = new WorldCollisionBounds();
    protected readonly analyticalCenter = new Vector3();
    protected readonly simpleCollisionBounds = new Box3();
    protected readonly localColliderBounds = new Box3();
    protected analyticalPrimitive: CollisionPrimitive_T = null;
    protected readonly basedActors = new Set<ICollidable>();
    protected scriptVM: UnScriptVM = null;
    protected scriptObjectFactory: ScriptObjectFactory_T = null;
    protected scriptComponent: ScriptComponent = null;
    protected highlightMesh: Mesh<BufferGeometry, ShaderMaterial[]> = null;

    public constructor(props: CollidingMeshProps_T) {
        super(props);

        (this as any).isStaticMeshActor = true;

        this.collisionProfile = props.collision && { ...props.collision };
        this.staticMeshCollision = props.staticMeshCollision;
        this.collisionIndex = prepareTriangleIndex(props.collisionIndex);

        if (props.colliderIndices && props.geometry.hasAttribute("position") && props.colliderIndices.length > 0)
            this.makeCollider(props.colliderIndices, props.geometry.getAttribute("position").array as Float32Array);
        else this.isCollidable = false;

        this.addComponent(new ColliderComponent());
    }

    public *setCollisionActors(actors: StaticMeshBatchInfo_T["actorColliders"], source: Uint32Array): Generator<void, void> {
        const vertices = this.geometry.getAttribute("position").array as Float32Array;
        const triangleBounds = this.colliderIndices === source ? this.collisionIndex?.triangleBounds : null;
        let indexOffset = 0, yieldOffset = 0;

        for (const record of this.collisionActors) if (record.object) record.object.release();
        this.releaseCollisionActorBounds();
        for (const record of this.collisionActors) releaseStaticMeshCollision(record.primitive);
        this.collisionActors.length = 0;
        this.hasChangedCollisionActors = false;
        for (const { actor, indexCount, collisionIndex, staticMeshCollision } of actors) {
            if (!Number.isSafeInteger(indexCount) || indexCount <= 0 || indexCount % 3 || !source || indexOffset + indexCount > source.length) throw new Error(`Actor '${actor.name}' has invalid collision triangles.`);
            if (indexCount >= 384 && !collisionIndex) throw new Error(`Actor '${actor.name}' has no collision triangle index.`);
            prepareTriangleIndex(collisionIndex);
            const indices = source.subarray(indexOffset, indexOffset + indexCount);
            if (collisionIndex && triangleBounds) collisionIndex.triangleBounds = triangleBounds.subarray(indexOffset * 2, (indexOffset + indexCount) * 2);

            const bounds = new Box3();
            let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
            for (let i = 0; i < indices.length; i++) {
                const offset = indices[i] * 3, x = vertices[offset], y = vertices[offset + 1], z = vertices[offset + 2];
                minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
                maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); maxZ = Math.max(maxZ, z);
            }
            bounds.min.set(minX, minY, minZ);
            bounds.max.set(maxX, maxY, maxZ);

            this.collisionActors.push({ actor, object: null, firstTriangle: indexOffset / 3, triangleCount: indices.length / 3, primitive: { kind: "staticMesh", vertices, indices, materialIndices: staticMeshCollision?.materialIndices, materials: staticMeshCollision?.materials, defaultMaterial: staticMeshCollision?.defaultMaterial, collisionNodes: null, collisionBounds: null, index: collisionIndex, matrixWorld: this.matrixWorld, bounds, supportsZeroExtent: true, supportsNonZeroExtent: true, supportsPointCheck: true } });
            indexOffset += indices.length;
            if (indexOffset - yieldOffset < 32768) continue;

            yieldOffset = indexOffset;
            yield;
        }

        this.collisionActorCells = null;

        if (source && indexOffset !== source.length) throw new Error(`Actor collision triangles do not cover '${this.name}'.`);
        if (this.colliderIndices && (this.colliderIndices !== source || indexOffset !== this.colliderIndices.length)) throw new Error(`Actor collision triangles do not cover '${this.name}'.`);
    }

    protected buildCollisionActorCells(): void {
        const cells = new Map<number, number[]>();

        for (let i = 0; i < this.collisionActors.length; i++) {
            const bounds = this.collisionActors[i].primitive.bounds;
            const minX = Math.floor(bounds.min.x / COLLISION_ACTOR_CELL_SIZE), maxX = Math.floor(bounds.max.x / COLLISION_ACTOR_CELL_SIZE);
            const minY = Math.floor(bounds.min.y / COLLISION_ACTOR_CELL_SIZE), maxY = Math.floor(bounds.max.y / COLLISION_ACTOR_CELL_SIZE);

            for (let x = minX; x <= maxX; x++)
                for (let y = minY; y <= maxY; y++) {
                    const key = getCollisionActorCell(x, y);
                    let cell = cells.get(key);

                    if (!cell) cells.set(key, cell = []);
                    cell.push(i);
                }
        }

        this.collisionActorCells = cells;
        this.collisionActorMarks = new Uint32Array(this.collisionActors.length);
    }

    public getCollisionActorCandidates(bounds: Box3): readonly number[] {
        if (!this.collisionActorCells) this.buildCollisionActorCells();

        const candidates = this.collisionActorCandidates, marks = this.collisionActorMarks, tag = ++this.collisionActorTag;
        const minX = Math.floor(bounds.min.x / COLLISION_ACTOR_CELL_SIZE), maxX = Math.floor(bounds.max.x / COLLISION_ACTOR_CELL_SIZE);
        const minY = Math.floor(bounds.min.y / COLLISION_ACTOR_CELL_SIZE), maxY = Math.floor(bounds.max.y / COLLISION_ACTOR_CELL_SIZE);

        candidates.length = 0;

        if ((maxX - minX + 1) * (maxY - minY + 1) > this.collisionActors.length) {
            for (let i = 0; i < this.collisionActors.length; i++) candidates.push(i);
            return candidates;
        }

        for (let x = minX; x <= maxX; x++)
            for (let y = minY; y <= maxY; y++) {
                const cell = this.collisionActorCells.get(getCollisionActorCell(x, y));

                if (!cell) continue;

                for (let i = 0; i < cell.length; i++)
                    if (marks[cell[i]] !== tag) {
                        marks[cell[i]] = tag;
                        candidates.push(cell[i]);
                    }
            }

        if (candidates.length > 1) candidates.sort((a, b) => a - b); // keep record order for hit tie-breaks and touch order

        return candidates;
    }

    public getSweptCollisionActorCandidates(bounds: Box3, start: Vector3, end: Vector3, extent: Vector3): readonly number[] {
        if (usePawnWasm) {
            if (!this.collisionActorCells) this.buildCollisionActorCells();
            if (this.collisionActorBounds === undefined || typeof this.collisionActorBounds === "number" && this.collisionActorBounds !== CollisionActorBounds.generation)
                this.collisionActorBounds = CollisionActorBounds.create(this.collisionActors, this.collisionActorCells) ?? CollisionActorBounds.generation;

            if (typeof this.collisionActorBounds === "object") {
                const minX = Math.floor(bounds.min.x / COLLISION_ACTOR_CELL_SIZE), maxX = Math.floor(bounds.max.x / COLLISION_ACTOR_CELL_SIZE);
                const minY = Math.floor(bounds.min.y / COLLISION_ACTOR_CELL_SIZE), maxY = Math.floor(bounds.max.y / COLLISION_ACTOR_CELL_SIZE);
                const count = this.collisionActorBounds.sweep(start, end, extent, minX, minY, maxX, maxY);
                const candidates = this.collisionActorCandidates, result = this.collisionActorBounds.result;

                candidates.length = count;
                for (let i = 0; i < count; i++) candidates[i] = result[i];
                if (count > 1) candidates.sort((a, b) => a - b);

                return candidates;
            }
        }

        const candidates = this.getCollisionActorCandidates(bounds), output = this.collisionActorCandidates;
        let count = 0;

        for (let i = 0; i < candidates.length; i++) {
            const index = candidates[i];

            if (sweptIntersectsBox(start, end, extent, this.collisionActors[index].primitive.bounds)) output[count++] = index;
        }

        output.length = count;

        return output;
    }

    protected releaseCollisionActorBounds(): void {
        if (typeof this.collisionActorBounds === "object") this.collisionActorBounds.dispose();

        this.collisionActorBounds = undefined;
    }

    public getCollisionActor(item: number): StaticMeshActor {
        if (!this.collisionActors.length) return null;
        if (!Number.isInteger(item) || item < 0) throw new Error(`Invalid collision triangle '${item}' in '${this.name}'.`);

        let first = 0, last = this.collisionActors.length - 1;

        while (first <= last) {
            const index = (first + last) >>> 1, record = this.collisionActors[index];

            if (item < record.firstTriangle) last = index - 1;
            else if (item >= record.firstTriangle + record.triangleCount) first = index + 1;
            else {
                if (!record.object) {
                    record.object = new StaticMeshActor(this, record.actor, record.primitive);
                    if (this.scriptVM) {
                        this.scriptVM.setHostLibrary(record.object, this.scriptVM.getHostLibrary(this));
                        record.object.setScriptRuntime(this.scriptVM, this.scriptObjectFactory);
                    }
                }
                return record.object;
            }
        }

        throw new Error(`Collision triangle '${item}' has no actor in '${this.name}'.`);
    }

    public setScriptRuntime(vm: UnScriptVM, objectFactory: ScriptObjectFactory_T): void {
        this.scriptVM = vm;
        this.scriptObjectFactory = objectFactory;

        if (this.scriptClassId) {
            if (this.scriptComponent) this.scriptComponent.setRuntime(vm, objectFactory);
            else {
                setScriptObjectProperty(this, "Touching", []);
                // shortcut: map actors receive callbacks; defer PostBeginPlay until iterator/state initialization exists.
                this.scriptComponent = this.addComponent(new ScriptComponent(vm, objectFactory, this.scriptClassId));
            }
        }

        for (const record of this.collisionActors)
            if (record.object) {
                vm.setHostLibrary(record.object, vm.getHostLibrary(this));
                record.object.setScriptRuntime(vm, objectFactory);
            }
    }

    public getUnrealScriptProperty(id: string): ScriptValue_T {
        if (!this.scriptProperties) return null;
        if (id.slice(id.lastIndexOf(".") + 1).toLowerCase() === "location") return this.getWorldPosition(tmpPosition).toArray();

        return Actor.prototype.getUnrealScriptProperty.call(this, id);
    }

    public callUnrealNative(call: ScriptNativeCall_T): ScriptValue_T {
        if ((call.index === NativeFunctionIndex_T.SetCollision || call.name.toLowerCase() === "setcollision") && !this.findComponent<TransformComponent>("transform")) {
            if (call.context !== this) throw new Error(`SetCollision context does not match '${this.name}'.`);

            this.getComponent<ColliderComponent>("collider").setCollision(this, call.args[0] as boolean, call.args[1] as boolean, call.args[2] as boolean);
            return undefined;
        }

        return Actor.prototype.callUnrealNative.call(this, call);
    }
    public getBaseActor(): ICollidable | null { return Actor.prototype.getBaseActor.call(this); }
    public getStepSoundData(): StepSoundData_T | null { return Actor.prototype.getStepSoundData.call(this); }
    public setBase(actor: ICollidable | null): void {
        if (this.getComponent<TransformComponent>("transform").setBase(actor)) setScriptObjectProperty(this, "Base", actor as any);
    }
    public isPendingKill(): boolean { return Actor.prototype.isPendingKill.call(this); }
    public beginTouch(other: TouchActor_T): void { Actor.prototype.beginTouch.call(this, other); }
    public endTouch(other: TouchActor_T, noNotifySelf = false): void { Actor.prototype.endTouch.call(this, other, noNotifySelf); }
    public release(notifyDestroyed = true): void { Actor.prototype.release.call(this, notifyDestroyed); }

    public setUnrealScriptProperty(id: string, value: ScriptValue_T): void { this.setActorProperty(this, id, value); }

    public setActorProperty(actor: CollidingMesh | StaticMeshActor, id: string, value: ScriptValue_T): void {
        const field = id.slice(id.lastIndexOf(".") + 1);

        if (!actor.scriptProperties) throw new Error(`Actor '${actor.name}' has no UnrealScript property storage.`);
        setScriptObjectProperty(actor, field, value);

        const profile = actor.getCollisionProfile();

        switch (field.toLowerCase()) {
            case "l2actorviewtype":
                this.setHighlight(actor, value === EActorViewType_T.EAVT_HighLight);
                return;
            case "location":
                if (actor !== this) return;

                tmpPosition.fromArray(value as number[]);
                if (this.parent) this.parent.worldToLocal(tmpPosition);
                this.position.copy(tmpPosition);
                return;
            case "bcollideactors": profile.collideActors = !!value; break;
            case "bcollideworld": profile.collideWorld = !!value; break;
            case "bblockactors": profile.blockActors = !!value; break;
            case "bblockplayers": profile.blockPlayers = !!value; break;
            case "bblockzeroextenttraces": profile.blockZeroExtent = !!value; break;
            case "bblocknonzeroextenttraces": profile.blockNonZeroExtent = !!value; break;
            case "bworldgeometry": profile.worldGeometry = !!value; break;
            case "bonlyaffectpawns": break;
            default: return;
        }

        if (actor !== this) this.hasChangedCollisionActors = true;
    }

    public setHighlight(actor: CollidingMesh | StaticMeshActor, visible: boolean): void {
        if (this.highlightMesh) {
            this.remove(this.highlightMesh);
            // Vertex attributes belong to the source mesh; only the overlay index is owned here.
            this.highlightMesh.geometry.attributes = {};
            this.highlightMesh.geometry.dispose();
            for (const material of this.highlightMesh.material) material.dispose();
            this.highlightMesh = null;
        }
        if (!visible) return;

        const groups = actor === this ? this.geometry.groups.length ? this.geometry.groups : [{ start: 0, count: this.geometry.index ? this.geometry.index.count : this.geometry.attributes.position.count, materialIndex: 0 }] : this.batchElements.find(element => element.uuid === actor.actorUuid)?.groups;
        if (!groups) throw new Error(`Actor '${actor.name}' has no render groups in '${this.name}'.`);

        const source = Array.isArray(this.material) ? this.material : [this.material];
        const geometry = new BufferGeometry();
        geometry.attributes = { ...this.geometry.attributes };
        if (this.geometry.index) geometry.setIndex(this.geometry.index.clone());
        const materials: ShaderMaterial[] = [], indexes = new Map<number, number>();
        for (const group of groups) {
            let index = indexes.get(group.materialIndex);
            if (index !== undefined) {
                geometry.addGroup(group.start, group.count, index);
                continue;
            }
            const material = source[group.materialIndex];
            if (!(material as MeshStaticMaterial).isStaticMeshMaterial) throw new Error(`Actor '${actor.name}' has an unsupported highlight material.`);
            index = materials.length;
            indexes.set(group.materialIndex, index);
            materials.push((material as MeshStaticMaterial).createHighlightMaterial());
            geometry.addGroup(group.start, group.count, index);
        }
        this.highlightMesh = new Mesh(geometry, materials);
        this.highlightMesh.name = `${actor.name}_HighLight`;
        this.highlightMesh.renderOrder = this.renderOrder;
        this.add(this.highlightMesh);
        this.highlightMesh.updateMatrixWorld(true);
    }

    public makeCollider(indices: Uint32Array, vertices: Float32Array) {
        if (this.analyticalPrimitive?.kind === "staticMesh") {
            releaseStaticMeshCollision(this.analyticalPrimitive);
            if (this.analyticalPrimitive.collisionModel) releaseBspCollision(this.analyticalPrimitive.collisionModel);
        }
        this.colliderIndices = indices;
        this.colliderVertices = vertices;
        this.colliderDesc = ColliderDesc.trimesh(vertices, indices);
        this.rigidbodyDesc = RigidBodyDesc.fixed();

        const collisionModelInfo = this.staticMeshCollision?.collisionModel;
        const collisionModel = collisionModelInfo ? buildCollisionModel(collisionModelInfo.nodes, collisionModelInfo.rootOutside) : null;

        this.simpleCollisionBounds.makeEmpty();
        if (collisionModel) this.simpleCollisionBounds.copy(collisionModel.bounds);

        this.localColliderBounds.setFromArray(vertices).union(this.simpleCollisionBounds);

        if (this.staticMeshCollision?.nodes.length) {
            this.collisionNodes = this.staticMeshCollision.nodes;
            this.collisionBounds = this.staticMeshCollision.bounds;
        } else {
            this.collisionNodes = null;
            this.collisionBounds = null;
        }

        if (this.collisionProfile?.useCylinderCollision) {
            this.analyticalPrimitive = { kind: "cylinder", center: this.analyticalCenter, radius: this.collisionProfile.collisionRadius, halfHeight: this.collisionProfile.collisionHeight, bounds: this.analyticalBounds, supportsZeroExtent: true, supportsNonZeroExtent: true, supportsPointCheck: true };
        } else {
            this.analyticalPrimitive = {
                kind: "staticMesh",
                materialIndices: this.staticMeshCollision?.materialIndices,
                materials: this.staticMeshCollision?.materials,
                defaultMaterial: this.staticMeshCollision?.defaultMaterial,
                vertices: this.colliderVertices,
                indices: this.colliderIndices,
                collisionNodes: this.collisionNodes,
                collisionBounds: this.collisionBounds,
                index: this.collisionIndex || (this.colliderIndices.length < 384 ? null : buildTriangleIndex(this.colliderVertices, this.colliderIndices, true)),
                collisionModel,
                useSimpleLineCollision: !!collisionModel && this.staticMeshCollision.useSimpleLineCollision,
                useSimpleBoxCollision: !!collisionModel && this.staticMeshCollision.useSimpleBoxCollision,
                matrixWorld: this.matrixWorld,
                bounds: this.analyticalBounds,
                supportsZeroExtent: true,
                supportsNonZeroExtent: true,
                supportsPointCheck: true
            };
        }
    }

    public createCollider(physicsWorld: World): Collider {
        this.getWorldScale(tmpScale);

        if (tmpScale.x !== 1 || tmpScale.y !== 1 || tmpScale.z !== 1) {
            const vertices = new Float32Array(this.colliderVertices.length);
            const indices = new Uint32Array(this.colliderIndices);

            for (let i = 0, len = vertices.length; i < len; i += 3) {
                vertices[i] = this.colliderVertices[i] * tmpScale.x;
                vertices[i + 1] = this.colliderVertices[i + 1] * tmpScale.y;
                vertices[i + 2] = this.colliderVertices[i + 2] * tmpScale.z;
            }

            if (tmpScale.x * tmpScale.y * tmpScale.z < 0)
                for (let i = 0, len = indices.length; i < len; i += 3)
                    [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];

            this.colliderDesc = ColliderDesc.trimesh(vertices, indices);
        }

        this.rigidbody = physicsWorld.createRigidBody(this.rigidbodyDesc);
        this.rigidbody.setTranslation(this.getWorldPosition(tmpPosition), false);
        this.rigidbody.setRotation(this.getWorldQuaternion(tmpQuaternion), false);
        this.collider = physicsWorld.createCollider(this.colliderDesc, this.rigidbody);

        return this.collider;
    }

    public releaseCollider() {
        if (this.analyticalPrimitive?.kind === "staticMesh" && this.analyticalPrimitive.collisionModel) releaseBspCollision(this.analyticalPrimitive.collisionModel);
        this.setHighlight(this, false);
        if (this.scriptComponent) releaseTouching(this);
        for (const record of this.collisionActors) {
            if (record.object) releaseTouching(record.object);
            releaseStaticMeshCollision(record.primitive);
        }
        if (this.analyticalPrimitive?.kind === "staticMesh") releaseStaticMeshCollision(this.analyticalPrimitive);
        this.releaseCollisionActorBounds();
        this.collider = null;
        this.rigidbody = null;
    }

    public getCollider(): Collider { return this.collider; }
    public getRigidbody(): RigidBody { return this.rigidbody; }
    public getCollisionProfile(): ActorCollisionProfile_T { return this.collisionProfile; }
    public getCollisionRadius(): number { return this.collisionProfile.collisionRadius; }
    public getCollisionHeight(): number { return this.collisionProfile.collisionHeight; }
    public syncCollisionTransform(updateLocation: boolean = true): void {
        if (updateLocation || !this.matrixAutoUpdate) this.updateMatrix();
        if (updateLocation) Object3D.prototype.updateMatrixWorld.call(this, true);
        this.updateWorldMatrix(true, false);
        this.updateCollisionBounds();
        if (!this.rigidbody) return;

        this.matrixWorld.decompose(tmpPosition, tmpQuaternion, tmpScale);
        if (updateLocation) {
            this.rigidbody.setTranslation(tmpPosition, true);
            this.rigidbody.setNextKinematicTranslation(tmpPosition);
            this.collider.setTranslation(tmpPosition);
        }

        this.rigidbody.setRotation(tmpQuaternion, true);
        this.rigidbody.setNextKinematicRotation(tmpQuaternion);
        this.collider.setRotation(tmpQuaternion);
    }
    public getBasedActors(): ReadonlySet<ICollidable> { return this.basedActors; }
    public addBasedActor(actor: ICollidable) { this.basedActors.add(actor); }
    public removeBasedActor(actor: ICollidable) { this.basedActors.delete(actor); }
    public getCollisionPrimitive(): CollisionPrimitive_T | null {
        if (!this.analyticalPrimitive) return null;

        this.updateWorldMatrix(true, false);
        this.updateCollisionBounds();
        return this.analyticalPrimitive;
    }

    protected updateCollisionBounds(): void {
        if (!this.analyticalPrimitive) return;
        if (this.analyticalPrimitive.kind === "cylinder") {
            this.analyticalCenter.setFromMatrixPosition(this.matrixWorld);
            this.analyticalBounds.min.set(this.analyticalCenter.x - this.analyticalPrimitive.radius, this.analyticalCenter.y - this.analyticalPrimitive.radius, this.analyticalCenter.z - this.analyticalPrimitive.halfHeight);
            this.analyticalBounds.max.set(this.analyticalCenter.x + this.analyticalPrimitive.radius, this.analyticalCenter.y + this.analyticalPrimitive.radius, this.analyticalCenter.z + this.analyticalPrimitive.halfHeight);
        } else this.analyticalBounds.copy(this.localColliderBounds).applyMatrix4(this.matrixWorld);
        this.analyticalBounds.updateCollisionBox();
    }
}

export default CollidingMesh;
