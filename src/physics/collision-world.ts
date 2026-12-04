import { NativeFunctionIndex_T } from "../ue-script/native-function-index";
import type RAPIER from "@dimforge/rapier3d";
import { Box3, Vector3 } from "three";
import { WorldCollisionCell, type WorldCollisionBox } from "three-wasm/StaticMeshCollision";
import type { ActorCollisionProfile_T, CollisionPrimitive_T, ICollidable } from "../objects/objects";
import { pointPrimitive, queryPrimitive, sweptBounds, sweptIntersectsBox, type PrimitiveHit_T } from "./collision-primitive";
import buildCollisionModel, { findCoplanarSurface } from "./collision-model";
import CollisionOctree from "./collision-octree";
import type { DecodeLibrary } from "@l2js/engine";
import type PhysicsVolume from "../objects/physics-volume";
import type MusicVolume from "../objects/music-volume";
import type Projector from "../objects/projector";
import { getProperty, getScriptVM, type ScriptHost_T, type ScriptValue_T, type UnScriptVM } from "../ue-script/vm";
import { EPhysics_T } from "../assets/unreal/un-aactor";
import type BaseActor from "../base-actor";
import type CollidingMesh from "../objects/colliding-mesh";
import type StaticMeshActor from "../objects/static-mesh-actor";
import type Volume from "../objects/volume";
import type Terrain from "../objects/terrain";
import type { ScriptComponent } from "../game/script-component";
import { beginTouch, endTouch, releaseTouching, type TouchActor_T } from "../objects/components/transform-component";
import VolumeCollisionComponent from "./components/volume-collision-component";
import { WorldCollisionBounds } from "./world-collision-bounds";
import { usePawnWasm } from "./pawn-wasm";

const tmpVolumeBounds = new Box3();
const tmpMaterialLocation = new Vector3();
const tmpBodyPosition = new Vector3();
const tmpTestDelta = new Vector3();
const tmpRayDelta = new Vector3();
const tmpEnd = new Vector3();
const tmpSweepBounds = new Box3();
const tmpRecordBounds = new Box3();
const zeroExtentVector = new Vector3();
const tmpPlacementStart = new Vector3();
const tmpPlacementDelta = new Vector3();
const tmpSliceExtent = new Vector3();
const tmpSliceNormal = new Vector3();
const tmpSliceLocation = new Vector3();
const tmpEncroachmentExtent = new Vector3();
const tmpEncroachmentCenter = new Vector3();
const tmpEncroachmentBounds = new Box3();
const tmpOverlapCenter = new Vector3();
const tmpOverlapExtent = new Vector3();
const tmpOverlapOffset = new Vector3();
const CELL_SIZE = 1024;
const PAWN_CELL_SIZE = 64;
const MAX_QUERY_CELLS = 4096;
const MAX_ENTRY_CELLS = 16384;
// const ACTORBOX_EPSILON = Math.fround(4.2);
const DYNAMIC_CELL_MARGIN = 256; // Non-pawn movers retain a margin between dynamic re-grids.
// ULevel::MoveActor (0x85b3b0) extends the test by 2 units and subtracts them back off the result
const MOVE_ACTOR_EXTENSION = 2;
const CHECK_RESULT_POOL_SIZE = 128;
const RAY_RESULT_POOL_SIZE = 2;

export type CollisionActor_T = BaseActor | CollidingMesh | StaticMeshActor | Volume;
type CollisionSource_T = CollisionActor_T | PhysicsVolume | MusicVolume | Projector;

export type CollisionQuery_T = {
    hit?: CheckResult_T | null;
    location: Vector3;
    delta: Vector3;
    extent: Vector3;
    sourceCollider?: RAPIER.Collider;
    sourceBody?: RAPIER.RigidBody;
    sourceActor?: ICollidable | ScriptHost_T;
    sourceIsPlayer: boolean;
    sourceProfile?: ActorCollisionProfile_T;
    ignoredActors?: Set<ICollidable>;
    ignoreBases?: boolean;
    ignoreCollision?: boolean;
    ignorePawns?: boolean;
    includeDeadPawns?: boolean;
    onlyWorldGeometry?: boolean;
    zeroExtent?: boolean;
    traceWorld?: boolean;
    traceActors?: boolean;
    traceMovers?: boolean;
    traceShadowCast?: boolean;
    traceMaterial?: boolean;
};

export type CollisionOverlapQuery_T = {
    onlyWorldGeometry?: boolean;
    traceWorld?: boolean;
    location: Vector3;
    extent: Vector3;
    sourceCollider?: RAPIER.Collider;
    sourceBody?: RAPIER.RigidBody;
    sourceIsPlayer: boolean;
};

export type CheckResult_T = {
    item: number;
    time: number;
    location: Vector3;
    normal: Vector3;
    collider: RAPIER.Collider;
    actor: ICollidable | null;
    material?: ScriptValue_T;
};

export type RayCheckResult_T = {
    item: number;
    distance: number;
    location: Vector3;
    normal: Vector3;
    collider: RAPIER.Collider;
    actor: ICollidable | null;
};

export type PhysicsVolumeHit_T = { time: number, location: Vector3, normal: Vector3, actor: PhysicsVolume };
export type ActorLineHit_T = { time: number, actor: ScriptHost_T };
type PhysicsVolumeEntry_T = VolumeCollisionComponent & { readonly actor: PhysicsVolume };
type VolumeEntry_T = VolumeCollisionComponent;
type PhysicsVolumeTree_T = { tree: CollisionOctree, entries: Map<string, PhysicsVolumeEntry_T>, pawnMark: number, dirtyPawns: Set<CollisionActor_T> };

export type CollisionStats_T = {
    queries: number;
    analyticalQueries: number;
    analyticalCandidates: number;
    analyticalPrimitiveTests: number;
    unsupportedQueries: number;
    unsupportedCandidates: number;
    analyticalTime: number;
    registeredAnalytical: number;
    registeredUnsupported: number;
    registeredUnsupportedZeroExtent: number;
    registeredUnsupportedNonZeroExtent: number;
    registeredUnsupportedPointCheck: number;
};

type CollisionCells_T = Map<number, Map<number, Map<number, AnalyticalEntry_T[]>>>;

type AnalyticalEntry_T = {
    actor: ICollidable;
    primitive: CollisionPrimitive_T;
    bounds: Box3;
    collisionBox: WorldCollisionBox;
    order: number;
    queryMark: number;
    dynamic: boolean;
    active: boolean;
    cells: { x: number, y: number, z: number, entries: AnalyticalEntry_T[] }[];
    cellRange: number[];
    grid: CollisionCells_T;
    cellSize: number;
    margin: number;
};

const defaultProfile: ActorCollisionProfile_T = {
    collideActors: true,
    collideWorld: true,
    blockActors: true,
    blockPlayers: true,
    blockZeroExtent: true,
    blockNonZeroExtent: true,
    worldGeometry: true,
    useCylinderCollision: false,
    collisionRadius: 0,
    collisionHeight: 0
};

export class CollisionWorld {
    protected readonly colliderOwners = new Map<number, ICollidable>();
    protected readonly physicsVolumes = new Map<PhysicsVolume[], PhysicsVolumeEntry_T[]>();
    protected readonly volumeActors = new Map<PhysicsVolume[], VolumeEntry_T[]>();
    protected readonly physicsVolumeTrees = new Map<PhysicsVolume[], PhysicsVolumeTree_T>();
    protected readonly pawnLevels = new Map<CollisionActor_T, PhysicsVolumeTree_T>();
    protected readonly volumeHit: PhysicsVolumeHit_T = { time: 1, location: new Vector3(), normal: new Vector3(), actor: null };
    protected readonly entriesByActor = new Map<ICollidable, AnalyticalEntry_T>();
    protected readonly unsupportedActors = new Set<ICollidable>();
    protected readonly analyticalEntries: AnalyticalEntry_T[] = [];
    protected readonly collisionCells = new WeakMap<AnalyticalEntry_T[], WorldCollisionCell | number>();
    protected readonly dynamicEntries: AnalyticalEntry_T[] = [];
    protected readonly largeEntries: AnalyticalEntry_T[] = [];
    protected readonly cells: CollisionCells_T = new Map();
    protected readonly pawnCells: CollisionCells_T = new Map();
    protected readonly arrCheckResults: CheckResult_T[] = [];
    protected readonly arrRayResults: RayCheckResult_T[] = [];
    protected readonly analyticalBestNormal = new Vector3();
    protected readonly rayQuery: CollisionQuery_T = { location: zeroExtentVector, delta: zeroExtentVector, extent: zeroExtentVector, sourceIsPlayer: true, zeroExtent: true };
    protected readonly overlapQuery: CollisionQuery_T = { location: zeroExtentVector, delta: zeroExtentVector, extent: zeroExtentVector, sourceIsPlayer: true };
    protected readonly placementQuery: CollisionQuery_T = { location: zeroExtentVector, delta: tmpPlacementDelta, extent: zeroExtentVector, sourceIsPlayer: false, traceWorld: true };
    protected keepTryingPlacement = false;
    protected queryMark = 0;
    protected dynamicMark = -1;
    protected nextOrder = 0;
    protected analyticalBestTime = Infinity;
    protected analyticalBestOrder = Infinity;
    protected analyticalBestItem = -1;
    protected analyticalBestMaterial: ScriptValue_T = undefined;
    protected analyticalBestActor: ICollidable = null;
    protected analyticalBestCollider: RAPIER.Collider = null;
    protected analyticalQuery: CollisionQuery_T = null;
    protected analyticalStart: Vector3 = null;
    protected analyticalEnd: Vector3 = null;
    protected analyticalExtent: Vector3 = null;
    protected analyticalTestDistance = 0;
    protected analyticalZeroExtent = false;
    protected analyticalUnsupported = false;
    protected analyticalMoveHits: ActorLineHit_T[] = null;
    protected checkResultIndex = 0;
    protected rayResultIndex = 0;
    protected readonly stats: CollisionStats_T = {
        queries: 0,
        analyticalQueries: 0,
        analyticalCandidates: 0,
        analyticalPrimitiveTests: 0,
        unsupportedQueries: 0,
        unsupportedCandidates: 0,
        analyticalTime: 0,
        registeredAnalytical: 0,
        registeredUnsupported: 0,
        registeredUnsupportedZeroExtent: 0,
        registeredUnsupportedNonZeroExtent: 0,
        registeredUnsupportedPointCheck: 0
    };
    public constructor() {

        for (let i = 0; i < CHECK_RESULT_POOL_SIZE; i++)
            this.arrCheckResults.push({ item: -1, time: 0, location: new Vector3(), normal: new Vector3(), collider: null, actor: null });

        for (let i = 0; i < RAY_RESULT_POOL_SIZE; i++)
            this.arrRayResults.push({ item: -1, distance: 0, location: new Vector3(), normal: new Vector3(), collider: null, actor: null });
    }

    public getStats(): CollisionStats_T {
        return { ...this.stats, registeredAnalytical: this.entriesByActor.size };
    }

    public resetStats() {
        for (const key in this.stats)
            if (!key.startsWith("registered")) (this.stats as any)[key] = 0;
    }

    public register(object: ICollidable, colliders: RAPIER.Collider[]) {
        for (const collider of colliders)
            this.colliderOwners.set(collider.handle, object);

        if (this.entriesByActor.has(object)) return;

        const primitive = object.getCollisionPrimitive ? object.getCollisionPrimitive() : null;

        if (!primitive) {
            this.unsupportedActors.add(object);
            this.stats.registeredUnsupported++;
            return;
        }

        const dynamic = primitive.kind === "cylinder" || !!(object as any).isMovableObject || !!(object as any).isRotatingObject || !!(object as any).isVehicle;
        let bounds = primitive.bounds;

        if (primitive.kind === "bsp" && !(object as any).isVolume) {
            const sector = object.parent as any;

            if (sector?.gridBounds && sector?.worldBounds) {
                bounds = new WorldCollisionBounds();
                bounds.min.set(sector.gridBounds.min.x, sector.gridBounds.min.z, sector.worldBounds.min.z);
                bounds.max.set(sector.gridBounds.max.x, sector.gridBounds.max.z, sector.worldBounds.max.z);
            }
        }

        const pawn = primitive.kind === "cylinder" && object.getCollisionProfile().isPawn;
        const entry: AnalyticalEntry_T = {
            actor: object,
            primitive,
            bounds,
            collisionBox: null,
            order: this.nextOrder++,
            queryMark: 0,
            dynamic,
            active: !(object as Volume).isVolume || object.getCollisionProfile().collideActors,
            cells: [],
            cellRange: [],
            grid: pawn ? this.pawnCells : this.cells,
            cellSize: pawn ? PAWN_CELL_SIZE : CELL_SIZE,
            margin: pawn ? 0 : dynamic ? DYNAMIC_CELL_MARGIN : 0
        };

        this.entriesByActor.set(object, entry);
        this.analyticalEntries.push(entry);
        for (const record of (object as CollidingMesh).collisionActors || [])
            if (record.object) record.object.isCollisionIndexed = (record.object.isCollisionIndexed || record.object.getCollisionProfile().collideActors) && !record.object.isPendingKill();

        if (!primitive.supportsZeroExtent) this.stats.registeredUnsupportedZeroExtent++;
        if (!primitive.supportsNonZeroExtent) this.stats.registeredUnsupportedNonZeroExtent++;
        if (!primitive.supportsPointCheck) this.stats.registeredUnsupportedPointCheck++;

        if (dynamic) this.dynamicEntries.push(entry);

        if (entry.active) this.insertEntry(entry, entry.margin);
    }

    public unregister(actor: ICollidable, colliders: RAPIER.Collider[]) {
        const entry = this.entriesByActor.get(actor);
        for (const record of (actor as CollidingMesh).collisionActors || [])
            if (record.object) record.object.isCollisionIndexed = false;

        if (entry) {
            entry.active = false;
            this.entriesByActor.delete(actor);

            if (!entry.primitive.supportsZeroExtent) this.stats.registeredUnsupportedZeroExtent--;
            if (!entry.primitive.supportsNonZeroExtent) this.stats.registeredUnsupportedNonZeroExtent--;
            if (!entry.primitive.supportsPointCheck) this.stats.registeredUnsupportedPointCheck--;

            this.removeFromCells(entry);
            this.removeFromLargeEntries(entry);
            this.releaseEntryCollisionBox(entry);
            removeEntry(this.analyticalEntries, entry);
            removeEntry(this.dynamicEntries, entry);
        } else if (actor && this.unsupportedActors.delete(actor)) this.stats.registeredUnsupported = Math.max(0, this.stats.registeredUnsupported - 1);

        for (const collider of colliders)
            if (collider) this.colliderOwners.delete(collider.handle);
    }

    // One dynamic re-grid per frame replaces roughly 180 full actor scans.
    public updateDynamicEntries(mark: number) {
        if (mark === this.dynamicMark) return;

        this.dynamicMark = mark;

        for (const entry of this.dynamicEntries) {
            if (!entry.active) continue;

            entry.primitive = entry.actor.getCollisionPrimitive();
            entry.bounds = entry.primitive.bounds;

            if (this.isInCellRange(entry, entry.margin)) continue;

            this.removeFromCells(entry);
            this.removeFromLargeEntries(entry);
            this.insertEntry(entry, entry.margin);
        }
    }

    public removeActor(actor: ICollidable): void {
        const owner = (actor as StaticMeshActor).collisionOwner;
        if (owner && (actor as StaticMeshActor).isStaticMeshActor) {
            if (!this.entriesByActor.has(owner)) throw new Error(`Collision actor '${actor.name}' has no registered owner.`);

            (actor as StaticMeshActor).isCollisionIndexed = false;
            owner.hasChangedCollisionActors = true;
            return;
        }
        if ((actor as Volume).isVolume && owner) actor = owner;
        const entry = this.entriesByActor.get(actor);
        if (!entry) throw new Error(`Collision actor '${actor.name}' is not registered.`);
        entry.active = false;
        this.removeFromCells(entry);
        this.removeFromLargeEntries(entry);
        this.releaseEntryCollisionBox(entry);
    }

    public addActor(actor: ICollidable): void {
        const owner = (actor as StaticMeshActor).collisionOwner;
        if (owner && (actor as StaticMeshActor).isStaticMeshActor) {
            if (!this.entriesByActor.has(owner)) throw new Error(`Collision actor '${actor.name}' has no registered owner.`);

            (actor as StaticMeshActor).isCollisionIndexed = true;
            owner.hasChangedCollisionActors = true;
            return;
        }
        if ((actor as Volume).isVolume && owner) actor = owner;
        const entry = this.entriesByActor.get(actor);
        if (!entry) throw new Error(`Collision actor '${actor.name}' is not registered.`);
        this.removeActor(actor);
        entry.primitive = actor.getCollisionPrimitive();
        if (!entry.primitive) throw new Error(`Collision actor '${actor.name}' has no analytical primitive.`);
        entry.bounds = entry.primitive.bounds;
        entry.active = true;
        this.insertEntry(entry, entry.margin);
    }

    public moveActor(query: CollisionQuery_T, contacts: ActorLineHit_T[] = null): CheckResult_T | null {
        const delta = query.delta;
        // ULevel::MoveActor 0x85b6d3: FVector::IsNearlyZero skips the sweep, retaining Delta.
        const nearlyZero = Math.abs(Math.fround(delta.x)) < 0.0001 && Math.abs(Math.fround(delta.y)) < 0.0001 && Math.abs(Math.fround(delta.z)) < 0.0001;
        let hit: CheckResult_T = null;
        this.analyticalMoveHits = contacts;
        try {
            if (!query.ignoreCollision && !nearlyZero && (!query.sourceProfile || query.sourceProfile.collideActors || query.sourceProfile.collideWorld)) {
                hit = this.sweepQuery(query, MOVE_ACTOR_EXTENSION);
            }
        } finally { this.analyticalMoveHits = null; }
        if (contacts) contacts.sort((a, b) => a.time - b.time);

        if (hit) query.location.copy(hit.location);
        else query.location.add(query.delta);

        return hit;
    }

    // ULevel::SingleLineCheck is a plain trace; only MoveActor extends and backs the result off
    public singleLineCheck(query: CollisionQuery_T): CheckResult_T | null {
        return this.sweepQuery(query, 0);
    }

    public notifyMove(pawn: BaseActor | CollidingMesh, contacts: ActorLineHit_T[], hit: CheckResult_T, ignoreBases: boolean): void {
        const vm = pawn.getComponent<ScriptComponent>("script").getVM();
        const target = hit && hit.actor;
        if (target && !(target.getCollisionProfile ? target.getCollisionProfile() || defaultProfile : defaultProfile).worldGeometry && !isBasedOn(pawn, target)) {
            notifyBump(target as ScriptHost_T, pawn, vm);
            notifyBump(pawn, target as ScriptHost_T, vm);
        }
        const time = hit ? hit.time : 1;
        for (const contact of contacts) {
            if (contact.time >= time) break;
            if (ignoreBases && isJoinedTo(pawn, contact.actor) || this.isBlockedBy(pawn, contact.actor, vm)) continue;
            if (contact.actor !== pawn) beginTouch(pawn, contact.actor as BaseActor);
        }
        let touching = pawn.getUnrealScriptProperty("Touching") as BaseActor[];
        for (let index = 0; index < touching.length; touching = pawn.getUnrealScriptProperty("Touching") as BaseActor[]) {
            const actor = touching[index];
            if (actor && !this.isOverlapping(pawn, actor, vm)) endTouch(pawn, actor);
            else index++;
        }
    }

    public findSpot(extent: Vector3, location: Vector3): boolean {
        const query = this.placementQuery;

        query.location = location;
        query.extent = extent;
        if (!this.overlapCheck(query)) return true;
        if (extent.x === 0 && extent.y === 0 && extent.z === 0) return false;

        tmpPlacementStart.copy(location);
        if (this.checkSlice(extent, location)) return true;
        if (!this.keepTryingPlacement) return false;

        tmpSliceExtent.copy(extent).multiplyScalar(0.5).setZ(1);
        let numFit = 0;

        for (let i = -1; i < 2; i += 2)
            for (let j = -1; j < 2; j += 2) {
                if (numFit >= 2) continue;

                const x = 0.55 * extent.x * i, y = 0.55 * extent.y * j;

                tmpSliceLocation.copy(tmpPlacementStart).add(tmpPlacementDelta.set(x, y, 0));
                query.location = tmpSliceLocation;
                query.extent = tmpSliceExtent;
                if (this.overlapCheck(query)) continue;

                numFit++;
                location.x += 1.1 * x;
                location.y += 1.1 * y;
            }

        if (!numFit) return false;
        if (numFit === 1) location.multiplyScalar(2).sub(tmpPlacementStart);

        query.location = location;
        query.extent = extent;
        if (this.overlapCheck(query)) return false;

        tmpPlacementDelta.copy(tmpPlacementStart).sub(location).multiplyScalar(0.2).add(tmpPlacementStart).sub(location);
        const hit = this.singleLineCheck(query);

        if (hit) location.copy(hit.location);
        return true;
    }

    protected checkSlice(extent: Vector3, location: Vector3): boolean {
        const query = this.placementQuery;

        this.keepTryingPlacement = false;
        tmpSliceExtent.copy(extent).setZ(1);
        query.location = location;
        query.extent = tmpSliceExtent;
        if (this.overlapCheck(query)) {
            this.keepTryingPlacement = true;
            return false;
        }

        tmpPlacementDelta.set(0, 0, -2 * extent.z);
        const floor = this.singleLineCheck(query);

        tmpSliceNormal.set(0, 0, 0);
        if (floor) tmpSliceNormal.copy(floor.normal).setZ(0);
        query.extent = extent;

        if (!floor || floor.time > 0.5) {
            location.z += floor ? -(2 * floor.time - 1) * extent.z + 1 : -extent.z;
            if (!this.overlapCheck(query)) {
                tmpPlacementDelta.set(0, 0, extent.z);
                const ceiling = this.singleLineCheck(query);

                if (ceiling) location.copy(ceiling.location);
                else location.z += extent.z;
                return true;
            }
        } else {
            location.z += (0.5 - floor.time) * 2 * extent.z + 1;
            if (!this.overlapCheck(query)) return true;
        }

        location.addScaledVector(tmpSliceNormal, extent.x);
        return !this.overlapCheck(query);
    }

    public registerPhysicsVolumes(volumes: PhysicsVolume[], library: DecodeLibrary, musicVolumes: MusicVolume[] = [], defaultVolume: PhysicsVolume = null): void {
        if (this.physicsVolumes.has(volumes)) return;

        const entries: VolumeEntry_T[] = [], tree = new CollisionOctree();
        const arrPhysicsVolumes = defaultVolume && !volumes.includes(defaultVolume) ? [...volumes, defaultVolume] : volumes;

        for (const actor of [...arrPhysicsVolumes, ...musicVolumes]) {
            let primitive: CollisionPrimitive_T;

            if (actor.bsp) {
                const nodes = actor.bsp.nodes.map(node => ({ plane: node.plane, children: [node.iFront, node.iBack], isCsg: node.isCsg, collision: node.collision, surface: node.surface }));
                const model = buildCollisionModel(nodes as any, actor.bsp.isRootOutside);
                const bounds = new Box3(new Vector3().fromArray(actor.bsp.bounds.min), new Vector3().fromArray(actor.bsp.bounds.max));
                primitive = { kind: "bsp", model, bounds, supportsZeroExtent: true, supportsNonZeroExtent: true, supportsPointCheck: true };
            } else {
                primitive = {
                    kind: "cylinder",
                    center: new Vector3().fromArray(getTraceProperty(actor, "Location") as number[]),
                    radius: getTraceProperty(actor, "CollisionRadius") as number,
                    halfHeight: getTraceProperty(actor, "CollisionHeight") as number,
                    bounds: new Box3(),
                    supportsZeroExtent: true,
                    supportsNonZeroExtent: false,
                    supportsPointCheck: false
                };
            }

            const entry = actor.addComponent(new VolumeCollisionComponent(this, tree, actor, primitive));
            entry.active = !!getTraceProperty(actor, "bCollideActors");
            entries.push(entry);
        }

        const records = new Map([...library.staticMeshCollisionActors, ...library.volumeCollisionActors].map(record => [record.uuid, record]));
        for (const uuid of library.levelActorUuids) {
            const record = records.get(uuid);
            if (!record || !record.collision.collideActors) continue;
            tmpVolumeBounds.min.fromArray(record.collisionBounds.min);
            tmpVolumeBounds.max.fromArray(record.collisionBounds.max);
            tree.addActor(uuid, tmpVolumeBounds);
        }
        for (const entry of entries)
            if (!entry.active) entry.removeCollision();
        if (arrPhysicsVolumes !== volumes) entries[volumes.length].updateCollision();
        const physicsEntries = entries.slice(0, arrPhysicsVolumes.length) as PhysicsVolumeEntry_T[];
        this.physicsVolumeTrees.set(volumes, { tree, entries: new Map(physicsEntries.map(entry => [entry.actor.actorUuid, entry])), pawnMark: -2, dirtyPawns: new Set() });
        this.physicsVolumes.set(volumes, physicsEntries);
        this.volumeActors.set(volumes, entries);
    }

    public unregisterPhysicsVolumes(volumes: PhysicsVolume[]): void {
        const level = this.physicsVolumeTrees.get(volumes);
        for (const entry of this.volumeActors.get(volumes) || []) {
            releaseTouching(entry.actor);
            entry.actor.removeComponent(entry);
        }
        for (const [pawn, owner] of this.pawnLevels)
            if (owner === level) this.setPawnLevel(pawn, null);
        this.physicsVolumes.delete(volumes);
        this.volumeActors.delete(volumes);
        this.physicsVolumeTrees.delete(volumes);
    }

    public setPawnLevel(pawn: CollisionActor_T, volumes: PhysicsVolume[] | null): void {
        const previous = this.pawnLevels.get(pawn), level = volumes ? this.physicsVolumeTrees.get(volumes) : null;
        if (volumes && !level) throw new Error(`Pawn '${pawn.name}' has no registered owning level.`);
        if (previous && previous !== level) {
            previous.tree.removeActor(pawn.uuid);
            previous.dirtyPawns.delete(pawn);
        }
        if (!level) {
            this.pawnLevels.delete(pawn);
            return;
        }
        this.pawnLevels.set(pawn, level);
        this.updateLevelPawn(pawn, level);
    }

    protected updateLevelPawn(pawn: CollisionActor_T, level: PhysicsVolumeTree_T): void {
        const entry = this.entriesByActor.get(pawn);

        if (entry && !entry.active || !pawn.getUnrealScriptProperty("bCollideActors") || pawn.isPendingKill()) {
            level.tree.removeActor(pawn.uuid);
            return;
        }
        const primitive = pawn.getCollisionPrimitive();
        if (primitive.kind !== "cylinder") {
            tmpVolumeBounds.copy(primitive.bounds).expandByScalar(1);
            level.tree.updateActor(pawn.uuid, tmpVolumeBounds);
            return;
        }
        pawn.getWorldPosition(tmpBodyPosition);
        const radius = Math.fround(Math.fround(pawn.getCollisionRadius()) + 1), height = Math.fround(pawn.getCollisionHeight());
        const x = Math.fround(tmpBodyPosition.x), y = Math.fround(tmpBodyPosition.y), z = Math.fround(tmpBodyPosition.z + height);
        tmpVolumeBounds.min.set(Math.fround(x - radius), Math.fround(y - radius), Math.fround(z - height - 1));
        tmpVolumeBounds.max.set(Math.fround(x + radius), Math.fround(y + radius), Math.fround(z + height + 1));
        level.tree.updateActor(pawn.uuid, tmpVolumeBounds);
    }

    public updatePawnCollision(pawn: CollisionActor_T): void {
        const entry = this.entriesByActor.get((pawn as Volume).isVolume && (pawn as Volume).collisionOwner || pawn);
        const active = !!pawn.getUnrealScriptProperty("bCollideActors") && !pawn.isPendingKill();
        if ((pawn as StaticMeshActor).collisionOwner && (pawn as StaticMeshActor).isStaticMeshActor) {
            if (active) this.addActor(pawn);
            else this.removeActor(pawn);
            return;
        }

        if (entry && entry.active !== active) {
            if (active) this.addActor(pawn);
            else this.removeActor(pawn);
        }
        const level = this.pawnLevels.get(pawn);
        if (level) level.dirtyPawns.add(pawn); // the level octree is only read by physicsVolumePointCheck

        if (!entry || !entry.active || entry.grid !== this.pawnCells) return;

        entry.primitive = pawn.getCollisionPrimitive();
        entry.bounds = entry.primitive.bounds;
        if (this.isInCellRange(entry, entry.margin)) return;

        this.removeFromCells(entry);
        this.removeFromLargeEntries(entry);
        this.insertEntry(entry, entry.margin);
    }

    public removePawnCollision(pawn: CollisionActor_T): void {
        const entry = this.entriesByActor.get(pawn);
        if (entry || (pawn as StaticMeshActor).collisionOwner) this.removeActor(pawn);
        const level = this.pawnLevels.get(pawn);
        if (level) {
            level.tree.removeActor(pawn.uuid);
            level.dirtyPawns.delete(pawn);
        }
    }

    public setCollision(pawn: CollisionSource_T, collideActors: boolean = pawn.getUnrealScriptProperty("bCollideActors") as boolean, blockActors: boolean = pawn.getUnrealScriptProperty("bBlockActors") as boolean, blockPlayers: boolean = pawn.getUnrealScriptProperty("bBlockPlayers") as boolean): void {
        const previous = pawn.getUnrealScriptProperty("bCollideActors");
        const level = this.pawnLevels.get(pawn as CollisionActor_T);
        const volume = pawn.findComponent<VolumeCollisionComponent>("volumeCollision");
        const registered = !!volume || this.entriesByActor.has((pawn as StaticMeshActor).collisionOwner || pawn as CollisionActor_T) && !getActorCollisionProfile(pawn).isPawn;

        if (!previous && collideActors && (level || registered)) {
            const physics = pawn.getUnrealScriptProperty("Physics");

            if (physics === EPhysics_T.PHYS_Karma || physics === EPhysics_T.PHYS_KarmaRagDoll)
                throw new Error(`SetCollision with an encroachment source '${pawn.name}' is not implemented.`);
        }

        if (previous) {
            if (volume) volume.removeCollision();
            else this.removePawnCollision(pawn as CollisionActor_T);
        }
        if (previous && !collideActors) {
            const touching = pawn.getUnrealScriptProperty("Touching") as BaseActor[];

            for (let i = 0; i < touching.length;)
                if (touching[i]) endTouch(touching[i], pawn);
                else i++;
        }

        pawn.setUnrealScriptProperty("bCollideActors", collideActors);
        pawn.setUnrealScriptProperty("bBlockActors", blockActors);
        pawn.setUnrealScriptProperty("bBlockPlayers", blockPlayers);
        if (collideActors) {
            if (volume) volume.updateCollision();
            else this.updatePawnCollision(pawn as CollisionActor_T);
        }

        if (collideActors && !previous && (level || registered))
            this.findTouchingActors(pawn, tmpBodyPosition.fromArray(pawn.getUnrealScriptProperty("Location") as number[]));

        pawn.setUnrealScriptProperty("bNetDirty", true);
    }

    public findTouchingActors(source: CollisionSource_T, location: Vector3): void {
        const actors = this.actorEncroachmentCheck(source, location);
        const vm = source.getComponent<ScriptComponent>("script").getVM();

        for (const actor of actors)
            if (actor !== source && actor !== source.getUnrealScriptProperty("Level") && !isJoinedTo(actor, source) && !this.isBlockedBy(source, actor, vm))
                beginTouch(source, actor as TouchActor_T);
    }

    public physicsVolumePointCheck(location: Vector3, volumes: PhysicsVolume[]): PhysicsVolume[] {
        const actors: PhysicsVolume[] = [], group = this.physicsVolumeTrees.get(volumes);
        if (!group) throw new Error(`Physics volume point query has no registered level.`);

        if (group.pawnMark !== this.dynamicMark) { // a full pass per query is quadratic in pawns
            group.pawnMark = this.dynamicMark;
            for (const [pawn, level] of this.pawnLevels)
                if (level === group) this.updateLevelPawn(pawn, level);
        } else {
            for (const pawn of group.dirtyPawns)
                if (this.pawnLevels.get(pawn) === group) this.updateLevelPawn(pawn, group);
        }
        group.dirtyPawns.clear();

        for (const entry of this.physicsVolumes.get(volumes)) {
            const actor = entry.actor, primitive = entry.primitive;
            if (getTraceProperty(actor, "bDeleteMe")) {
                group.tree.removeActor(actor.actorUuid);
                continue;
            }
            if (primitive.kind !== "cylinder") continue;
            primitive.center.fromArray(getTraceProperty(actor, "Location") as number[]);
            primitive.radius = getTraceProperty(actor, "CollisionRadius") as number;
            primitive.halfHeight = getTraceProperty(actor, "CollisionHeight") as number;
            if (!entry.active || !getTraceProperty(actor, "bCollideActors")) {
                group.tree.removeActor(actor.actorUuid);
                continue;
            }
            const radius = Math.fround(primitive.radius + 1), height = primitive.halfHeight + 1, center = primitive.center;
            tmpVolumeBounds.min.set(Math.fround(center.x - radius), Math.fround(center.y - radius), Math.fround(center.z - height));
            tmpVolumeBounds.max.set(Math.fround(center.x + radius), Math.fround(center.y + radius), Math.fround(center.z + height));
            group.tree.updateActor(actor.actorUuid, tmpVolumeBounds);
        }
        // shortcut: unhooked attachment/raw position writes refresh at dynamic updates/queries; native substep ordering and mesh/brush movers remain unwired.
        for (const uuid of group.tree.pointCheck(location)) {
            const entry = group.entries.get(uuid);
            if (!entry) continue;
            const actor = entry.actor;
            if (!entry.active || !getTraceProperty(actor, "bCollideActors") || !getTraceProperty(actor, "bBlockNonZeroExtentTraces")) continue;
            if (pointPrimitive(entry.primitive, location, zeroExtentVector)) actors.push(actor);
        }
        return actors.reverse();
    }

    public isBlockedBy(source: ScriptHost_T, target: ScriptHost_T, vm: UnScriptVM): boolean {
        // AActor::IsBlockedBy (0x7cd650).
        if (getTraceProperty(target, "bWorldGeometry")) return !!getTraceProperty(source, "bCollideWorld");

        const sourceEncroacher = isEncroacher(source, vm);
        if (sourceEncroacher && getTraceProperty(target, "bIgnoreEncroachers")) return false;
        const targetEncroacher = isEncroacher(target, vm);
        if (targetEncroacher && getTraceProperty(source, "bIgnoreEncroachers")) return false;

        if (getTraceProperty(target, "Brush") && isActorClass(target, "Brush", vm) || targetEncroacher)
            return !!getTraceProperty(source, "bCollideWorld") && !!getTraceProperty(target, isPlayerPawn(source, vm) ? "bBlockPlayers" : "bBlockActors");

        if (getTraceProperty(source, "Brush") && isActorClass(source, "Brush", vm) || sourceEncroacher)
            return !!getTraceProperty(target, "bCollideWorld") && !!getTraceProperty(source, isPlayerPawn(target, vm) ? "bBlockPlayers" : "bBlockActors");

        if (!getTraceProperty(target, isPlayerPawn(source, vm) || isActorClass(source, "Projectile", vm) ? "bBlockPlayers" : "bBlockActors")) return false;

        return !!getTraceProperty(source, isPlayerPawn(target, vm) || isActorClass(target, "Projectile", vm) ? "bBlockPlayers" : "bBlockActors");
    }

    public isOverlapping(source: CollisionSource_T, target: ScriptHost_T, vm: UnScriptVM, position: Vector3 = null): boolean {
        const profile = getActorCollisionProfile(source), physics = getTraceProperty(source, "Physics");
        if (profile.collideActors && (physics === EPhysics_T.PHYS_Karma || physics === EPhysics_T.PHYS_KarmaRagDoll))
            throw new Error(`Unsupported overlap source '${source.name}'.`);

        if (source === target || getTraceProperty(source, "Level") === target) return false;
        if (isJoinedTo(source, target) || isJoinedTo(target, source)) return false;
        if (getTraceProperty(source, "bOnlyAffectPawns") && !isActorClass(target, "Pawn", vm)) return false;
        if (getTraceProperty(target, "bOnlyAffectPawns") && !isActorClass(source, "Pawn", vm)) return false;
        if (!getTraceProperty(source, "bBlockNonZeroExtentTraces") || !getTraceProperty(target, "bBlockNonZeroExtentTraces")) return false;

        const actualLocation = getTraceProperty(source, "Location") as number[],
            location = position || tmpOverlapOffset.fromArray(actualLocation),
            otherLocation = getTraceProperty(target, "Location") as number[];
        const radius = getTraceProperty(source, "CollisionRadius") as number, height = getTraceProperty(source, "CollisionHeight") as number;
        let primitiveActor: ScriptHost_T = null;

        // AActor::IsOverlapping 0x104fd281..0x104fd30f selects the primitive in this order.
        if (!profile.isPawn && isActorClass(source, "Projector", vm)) primitiveActor = source;
        else if (isActorClass(target, "Projector", vm)) primitiveActor = target;
        else if (isEncroacher(source, vm) || !profile.isPawn && (getTraceProperty(source, "Brush") && isActorClass(source, "Volume", vm) || isActorClass(source, "FluidSurfaceInfo", vm))) primitiveActor = source;
        else if (isEncroacher(target, vm) || getTraceProperty(target, "Brush") && isActorClass(target, "Volume", vm) || isActorClass(target, "FluidSurfaceInfo", vm)) primitiveActor = target;

        if (primitiveActor) {
            const other = primitiveActor === source ? target : source;
            const primitive = (primitiveActor as any).getCollisionPrimitive ? (primitiveActor as any).getCollisionPrimitive() as CollisionPrimitive_T : this.getPhysicsVolumePrimitive(primitiveActor);
            const otherPrimitive = (other as any).getCollisionPrimitive ? (other as any).getCollisionPrimitive() as CollisionPrimitive_T : this.getPhysicsVolumePrimitive(other);
            if (!primitive || !otherPrimitive) throw new Error(`Overlap pair '${source.scriptClassId}'/'${target.scriptClassId}' has no analytical primitive.`);

            otherPrimitive.bounds.getCenter(tmpOverlapCenter);
            otherPrimitive.bounds.getSize(tmpOverlapExtent).multiplyScalar(0.5);
            if (position) {
                tmpOverlapOffset.fromArray(actualLocation).sub(position);
                if (primitiveActor === source) tmpOverlapCenter.add(tmpOverlapOffset);
                else tmpOverlapCenter.sub(tmpOverlapOffset);
            }
            return !!pointPrimitive(primitive, tmpOverlapCenter, tmpOverlapExtent);
        }

        const dz = location.z - otherLocation[2], totalHeight = height + (getTraceProperty(target, "CollisionHeight") as number);
        if (dz * dz >= totalHeight * totalHeight) return false;
        const dx = location.x - otherLocation[0], dy = location.y - otherLocation[1], totalRadius = radius + (getTraceProperty(target, "CollisionRadius") as number);
        return dx * dx + dy * dy < totalRadius * totalRadius;
    }

    public checkEncroachment(source: BaseActor | CollidingMesh, location: Vector3, touchNotify: boolean, vm: UnScriptVM): boolean {
        if (!getTraceProperty(source, "bCollideActors") && !getTraceProperty(source, "bBlockActors") && !getTraceProperty(source, "bBlockPlayers")) return false;
        const actors = this.actorEncroachmentCheck(source, location);
        const level = getTraceProperty(source, "Level");

        // ULevel::CheckEncroachment (0x85d2a2..0x85d40f), ordinary-pawn branch.
        for (const actor of actors) {
            if (actor === source || actor === level || isJoinedTo(actor, source) || !this.isBlockedBy(source, actor, vm)) continue;
            if (!source.isPendingKill() && source.getComponent<ScriptComponent>("script").call("EncroachingOn", [actor])) return true;
        }

        if (touchNotify) {
            let touching = getTraceProperty(source, "Touching") as BaseActor[];
            for (let index = 0; index < touching.length; touching = getTraceProperty(source, "Touching") as BaseActor[]) {
                const actor = touching[index];
                if (actor && !this.isOverlapping(source, actor, vm)) endTouch(source, actor);
                else index++;
            }
        }

        for (const actor of actors) {
            if (actor === source || actor === level || isJoinedTo(actor, source)) continue;
            if (this.isBlockedBy(source, actor, vm)) {
                const target = actor as BaseActor;
                // shortcut: runtime script hosts have no state probe masks; honor IsProbing when state execution is added.
                if (!target.isPendingKill()) target.getComponent<ScriptComponent>("script").call("EncroachedBy", [source]);
            } else if (touchNotify) beginTouch(source, actor as BaseActor);
        }

        return false;
    }

    public actorEncroachmentCheck(source: CollisionSource_T, location: Vector3): ScriptHost_T[] {
        const volume = (source as ICollidable).isCollidable ? null : source.getComponent<VolumeCollisionComponent>("volumeCollision");
        const profile = getActorCollisionProfile(source), primitive = volume ? volume.getCollisionPrimitive() : (source as CollisionActor_T).getCollisionPrimitive();
        const physics = getTraceProperty(source, "Physics");

        if (profile.collideActors && (physics === EPhysics_T.PHYS_Karma || physics === EPhysics_T.PHYS_KarmaRagDoll))
            throw new Error(`Unsupported encroachment source '${source.name}'.`);
        if (this.unsupportedActors.size) throw new Error(`Encroachment query contains actors without analytical primitives.`);

        const actors: ScriptHost_T[] = [];
        const vm = !profile.isPawn ? (source as CollidingMesh).getComponent<ScriptComponent>("script").getVM() : null;
        if (!profile.blockNonZeroExtent) return actors;

        tmpEncroachmentExtent.set(profile.collisionRadius, profile.collisionRadius, profile.collisionHeight);
        if (primitive.kind === "cylinder") {
            tmpEncroachmentBounds.min.copy(location).sub(tmpEncroachmentExtent);
            tmpEncroachmentBounds.max.copy(location).add(tmpEncroachmentExtent);
        } else {
            tmpEncroachmentCenter.fromArray(getTraceProperty(source, "Location") as number[]).negate().add(location);
            tmpEncroachmentBounds.copy(primitive.bounds).translate(tmpEncroachmentCenter);
        }

        for (const entry of this.getOverlapEntries(tmpEncroachmentBounds)) {
            if (!entry.active || entry.primitive.kind === "terrain") continue;
            if (!entry.dynamic && !tmpEncroachmentBounds.intersectsBox(entry.bounds)) continue;
            const actor = ((entry.actor as any).scriptActor || entry.actor) as ICollidable & ScriptHost_T;
            if (entry.primitive.kind === "bsp" && !(actor as any).isVolume) continue;

            const records = (actor as any).collisionActors;
            if (records && records.length) {
                const candidates = (actor as CollidingMesh).getCollisionActorCandidates(tmpEncroachmentBounds);
                for (let i = 0; i < candidates.length; i++) {
                    const record = records[candidates[i]];
                    if (!tmpEncroachmentBounds.intersectsBox(record.primitive.bounds)) continue;

                    const target = record.object || (vm ? (actor as CollidingMesh).getCollisionActor(record.firstTriangle) : record.actor),
                        targetProfile = record.object ? record.object.getCollisionProfile() : record.actor.collision;
                    const targetPhysics = getTraceProperty(target, "Physics");
                    if (record.object) record.object.getWorldPosition(tmpEncroachmentCenter);
                    else tmpEncroachmentCenter.fromArray(record.actor.position);
                    const usePrimitive = targetProfile.collideActors && (targetPhysics === EPhysics_T.PHYS_Karma || targetPhysics === EPhysics_T.PHYS_KarmaRagDoll);
                    if (encroachmentOverlap(source, profile, location, target, targetProfile, record.primitive, tmpEncroachmentCenter, usePrimitive, this, vm)) actors.push((actor as any).getCollisionActor(record.firstTriangle));
                }
                continue;
            }

            const targetPrimitive = actor.getCollisionPrimitive();
            if (!tmpEncroachmentBounds.intersectsBox(targetPrimitive.bounds)) continue;

            const targetProfile = actor.getCollisionProfile();
            if (targetPrimitive.kind === "cylinder") tmpEncroachmentCenter.copy(targetPrimitive.center);
            else actor.getWorldPosition(tmpEncroachmentCenter);

            const targetPhysics = getTraceProperty(actor, "Physics");
            const usePrimitive = targetPrimitive.kind === "projector" || !!(actor as any).isVolume || !!(actor as any).isMovableObject || targetProfile.collideActors && (targetPhysics === EPhysics_T.PHYS_Karma || targetPhysics === EPhysics_T.PHYS_KarmaRagDoll);
            if (encroachmentOverlap(source, profile, location, actor, targetProfile, targetPrimitive, tmpEncroachmentCenter, usePrimitive, this, vm)) actors.push(actor);
        }

        for (const entries of this.volumeActors.values()) {
            for (const entry of entries) {
                const actor = entry.actor, primitive = entry.primitive;
                if (primitive.kind === "bsp" && primitive.model.rootOutside && !tmpEncroachmentBounds.intersectsBox(primitive.bounds)) continue;
                if (getTraceProperty(source, "bOnlyAffectPawns")) continue;
                if (!entry.active || getTraceProperty(actor, "bDeleteMe") || !getTraceProperty(actor, "bCollideActors") || !getTraceProperty(actor, "bBlockNonZeroExtentTraces")) continue;
                if (isJoinedTo(actor, source) || isJoinedTo(source, actor)) continue;
                if (getTraceProperty(actor, "bOnlyAffectPawns") && !profile.isPawn) continue;
                if (primitive.kind === "cylinder") {
                    primitive.center.fromArray(getTraceProperty(actor, "Location") as number[]);
                    primitive.radius = getTraceProperty(actor, "CollisionRadius") as number;
                    primitive.halfHeight = getTraceProperty(actor, "CollisionHeight") as number;
                }
                if (vm ? this.isOverlapping(source, actor, vm, location) : pointPrimitive(primitive, location, tmpEncroachmentExtent)) actors.push(actor);
            }
        }

        return actors.reverse();
    }

    public getPhysicsVolumePrimitive(actor: ScriptHost_T): CollisionPrimitive_T {
        for (const entries of this.volumeActors.values()) {
            const entry = entries.find(entry => entry.actor === actor);
            if (entry) return entry.getCollisionPrimitive();
        }

        return null;
    }

    public physicsVolumeLineCheck(start: Vector3, end: Vector3, source: ScriptHost_T = null, sourceIsPawn: boolean = false): PhysicsVolumeHit_T | null {
        const distance = start.distanceTo(end);
        if (distance === 0 || source && getTraceProperty(source, "bOnlyAffectPawns")) return null;

        const result = this.volumeHit;
        result.time = Infinity;
        result.actor = null;

        for (const entries of this.physicsVolumes.values()) {
            for (const entry of entries) {
                const actor = entry.actor, primitive = entry.primitive;
                if (!entry.active || !getTraceProperty(actor, "bCollideActors") || !getTraceProperty(actor, "bBlockZeroExtentTraces") || getTraceProperty(actor, "bDeleteMe") || getTraceProperty(actor, "bPendingDelete"))
                    continue;
                if (getTraceProperty(actor, "bOnlyAffectPawns") && source && !sourceIsPawn) continue;

                if (isOwnedBy(source, actor)) continue;

                if (primitive.kind === "bsp" && primitive.model.planes.length === 0) continue;
                if (primitive.kind === "cylinder") {
                    primitive.center.fromArray(getTraceProperty(actor, "Location") as number[]);
                    primitive.radius = getTraceProperty(actor, "CollisionRadius") as number;
                    primitive.halfHeight = getTraceProperty(actor, "CollisionHeight") as number;
                }

                const hit = queryPrimitive(primitive, start, end, zeroExtentVector);
                if (!hit) continue;

                const time = Math.min(1, Math.max(0, hit.time - getTraceBackoff(primitive, distance, true) / distance));
                if (time < result.time) {
                    result.time = time;
                    result.actor = actor;
                    result.normal.copy(hit.normal);
                }
            }
        }

        if (!result.actor) return null;
        result.location.copy(end).sub(start).multiplyScalar(result.time).add(start);
        return result;
    }

    protected sweepQuery(query: CollisionQuery_T, extension: number): CheckResult_T | null {
        const distance = query.delta.length();

        if (distance === 0) return null;

        this.stats.queries++;

        const testDistance = distance + extension;

        tmpTestDelta.copy(query.delta).multiplyScalar(testDistance / distance);

        const zeroExtent = query.zeroExtent || query.extent.lengthSq() === 0;

        return this.timedAnalyticalLineCheck(query, tmpTestDelta, testDistance, distance, zeroExtent);
    }

    public rayCheck(origin: Vector3, direction: Vector3, maxDistance: number, sourceCollider?: RAPIER.Collider, sourceBody?: RAPIER.RigidBody, sourceIsPlayer: boolean = true, sourceActor?: CollisionQuery_T["sourceActor"], includeDeadPawns = false): RayCheckResult_T | null {
        this.stats.queries++;
        this.rayQuery.location = origin;
        this.rayQuery.delta = tmpRayDelta.copy(direction).multiplyScalar(maxDistance);
        this.rayQuery.sourceCollider = sourceCollider;
        this.rayQuery.sourceBody = sourceBody;
        this.rayQuery.sourceActor = sourceActor || (sourceCollider ? this.colliderOwners.get(sourceCollider.handle) : null);
        this.rayQuery.sourceIsPlayer = sourceIsPlayer;
        this.rayQuery.ignoredActors = null;
        this.rayQuery.ignoreBases = false;
        this.rayQuery.includeDeadPawns = includeDeadPawns;

        return this.analyticalRayCheck(this.rayQuery, maxDistance);
    }

    public overlapCheck(query: CollisionOverlapQuery_T): ICollidable | null {
        this.stats.queries++;

        this.overlapQuery.location = query.location;
        this.overlapQuery.extent = query.extent;
        this.overlapQuery.sourceCollider = query.sourceCollider;
        this.overlapQuery.sourceBody = query.sourceBody;
        this.overlapQuery.sourceIsPlayer = query.sourceIsPlayer;
        this.overlapQuery.onlyWorldGeometry = query.onlyWorldGeometry;
        this.overlapQuery.traceWorld = query.traceWorld;

        return this.timedAnalyticalOverlapCheck(this.overlapQuery);
    }

    protected analyticalRayCheck(query: CollisionQuery_T, maxDistance: number): RayCheckResult_T | null {
        const start = performance.now();
        const hit = this.analyticalLineCheck(query, query.delta, maxDistance, maxDistance, true);

        this.stats.analyticalQueries++;
        this.stats.analyticalTime += performance.now() - start;

        if (!hit) return null;

        return this.makeRayResult(hit.time * maxDistance, hit.location, hit.normal, hit.collider, hit.actor, hit.item);
    }

    protected timedAnalyticalLineCheck(query: CollisionQuery_T, testDelta: Vector3, testDistance: number, requestedDistance: number, zeroExtent: boolean): CheckResult_T | null {
        const start = performance.now();
        const result = this.analyticalLineCheck(query, testDelta, testDistance, requestedDistance, zeroExtent);

        this.stats.analyticalQueries++;
        this.stats.analyticalTime += performance.now() - start;

        return result;
    }

    protected timedAnalyticalOverlapCheck(query: CollisionQuery_T): ICollidable | null {
        const start = performance.now();
        const result = this.analyticalOverlapCheck(query);

        this.stats.analyticalQueries++;
        this.stats.analyticalTime += performance.now() - start;

        return result;
    }

    protected analyticalOverlapCheck(query: CollisionQuery_T): ICollidable | null {
        const bounds = tmpSweepBounds;
        let unsupported = false;

        bounds.min.copy(query.location).sub(query.extent);
        bounds.max.copy(query.location).add(query.extent);

        for (const entry of this.getOverlapEntries(bounds)) {
            if (!entry.active || !entry.dynamic && !bounds.intersectsBox(entry.bounds)) continue;
            if (this.shouldIgnoreActor(entry.actor, query)) continue;
            const records = (entry.actor as any).collisionActors;
            const individual = records && records.length && this.hasIgnoredCollisionActors(entry.actor, query);

            if (!individual && !this.shouldBlockActor(entry.actor, query, false)) continue;
            if (entry.dynamic) {
                entry.primitive = entry.actor.getCollisionPrimitive();
                entry.bounds = entry.primitive.bounds;
            }
            if (!bounds.intersectsBox(entry.bounds)) continue;

            this.stats.analyticalCandidates++;

            if (!entry.primitive.supportsPointCheck) {
                this.stats.unsupportedCandidates++;
                unsupported = true;
                continue;
            }

            if (individual) {
                for (const record of records) {
                    const actor = record.object || entry.actor;

                    if (this.shouldIgnoreActor(actor, query) || !this.shouldBlockActor(actor, query, false)) continue;
                    if (!bounds.intersectsBox(record.primitive.bounds)) continue;

                    this.stats.analyticalPrimitiveTests++;
                    if (!pointPrimitive(record.primitive, query.location, query.extent)) continue;
                    if (unsupported) this.stats.unsupportedQueries++;
                    return record.object || (entry.actor as any).getCollisionActor(record.firstTriangle);
                }
                continue;
            }

            this.stats.analyticalPrimitiveTests++;

            const hit = pointPrimitive(entry.primitive, query.location, query.extent);
            if (hit) {
                if (unsupported) this.stats.unsupportedQueries++;
                if (records && records.length) return (entry.actor as CollidingMesh).getCollisionActor(hit.item);
                return (entry.actor as any).scriptActor || entry.actor;
            }
        }

        if (unsupported) this.stats.unsupportedQueries++;

        return null;
    }

    protected getOverlapEntries(bounds: Box3): AnalyticalEntry_T[] {
        const minX = Math.floor(bounds.min.x / CELL_SIZE), minY = Math.floor(bounds.min.y / CELL_SIZE), minZ = Math.floor(bounds.min.z / CELL_SIZE);
        const maxX = Math.floor(bounds.max.x / CELL_SIZE), maxY = Math.floor(bounds.max.y / CELL_SIZE), maxZ = Math.floor(bounds.max.z / CELL_SIZE);
        const cellCount = (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1);
        if (!Number.isFinite(cellCount) || cellCount > MAX_QUERY_CELLS) return this.analyticalEntries;

        const entries = new Set<AnalyticalEntry_T>(this.dynamicEntries);

        for (let x = minX; x <= maxX; x++) {
            const cellsY = this.cells.get(x);
            if (!cellsY) continue;

            for (let y = minY; y <= maxY; y++) {
                const cellsZ = cellsY.get(y);
                if (!cellsZ) continue;

                for (let z = minZ; z <= maxZ; z++) {
                    const cell = cellsZ.get(z);
                    if (!cell) continue;

                    for (const entry of cell) if (!entry.dynamic) entries.add(entry);
                }
            }
        }
        for (const entry of this.largeEntries) if (!entry.dynamic) entries.add(entry);

        return [...entries].sort((a, b) => a.order - b.order);
    }

    protected analyticalLineCheck(query: CollisionQuery_T, testDelta: Vector3, testDistance: number, requestedDistance: number, zeroExtent: boolean): CheckResult_T | null {
        const end = tmpEnd.copy(query.location).add(testDelta);
        const extent = zeroExtent ? zeroExtentVector : query.extent;
        const bounds = sweptBounds(query.location, end, extent, tmpSweepBounds);
        this.beginAnalyticalQuery(query, query.location, end, extent, testDistance, zeroExtent);

        for (let i = 0; i < (query.ignorePawns ? 1 : 2); i++) {
            const grid = i === 0 ? this.cells : this.pawnCells, cellSize = i === 0 ? CELL_SIZE : PAWN_CELL_SIZE;
            const minX = Math.floor(bounds.min.x / cellSize), minY = Math.floor(bounds.min.y / cellSize), minZ = Math.floor(bounds.min.z / cellSize);
            const maxX = Math.floor(bounds.max.x / cellSize), maxY = Math.floor(bounds.max.y / cellSize), maxZ = Math.floor(bounds.max.z / cellSize);
            const cellCount = (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1);

            if (cellCount > MAX_QUERY_CELLS) {
                for (const entry of this.analyticalEntries)
                    if (entry.grid === grid) this.testAnalyticalEntry(entry);
            } else {
                for (let x = minX; x <= maxX; x++) {
                    const cellsY = grid.get(x);
                    if (!cellsY) continue;

                    for (let y = minY; y <= maxY; y++) {
                        const cellsZ = cellsY.get(y);
                        if (!cellsZ) continue;

                        for (let z = minZ; z <= maxZ; z++) {
                            const cell = cellsZ.get(z);
                            if (!cell) continue;

                            if (i === 0) this.testAnalyticalCell(cell);
                            else for (const entry of cell) this.testAnalyticalEntry(entry);
                        }
                    }
                }
            }
        }
        this.testAnalyticalCell(this.largeEntries);

        if (query.traceActors !== undefined) {
            for (const entries of this.volumeActors.values()) {
                for (const entry of entries) {
                    if (!this.shouldTraceVolume(entry, query, zeroExtent)) continue;
                    const primitive = entry.getCollisionPrimitive();

                    if (primitive.kind === "bsp" && primitive.model.planes.length === 0) continue;
                    if (!sweptIntersectsBox(query.location, end, extent, primitive.bounds)) continue;
                    this.stats.analyticalCandidates++;
                    this.stats.analyticalPrimitiveTests++;
                    const hit = queryPrimitive(primitive, query.location, end, extent);

                    if (!hit) continue;
                    const time = Math.max(0, hit.time - getTraceBackoff(primitive, testDistance, zeroExtent) / testDistance);

                    if (time >= this.analyticalBestTime) continue;
                    this.analyticalBestTime = time;
                    this.analyticalBestOrder = Infinity;
                    this.analyticalBestItem = hit.item;
                    this.setAnalyticalMaterial(primitive, hit, entry.actor, time);
                    this.analyticalBestNormal.copy(hit.normal);
                    this.analyticalBestActor = entry.actor as unknown as ICollidable;
                    this.analyticalBestCollider = null;
                }
            }
        }

        if (this.analyticalMoveHits && (query.sourceProfile || defaultProfile).collideActors) {
            for (const entries of this.volumeActors.values()) {
                for (const entry of entries) {
                    const actor = entry.actor, primitive = entry.primitive;
                    if (!primitive.supportsNonZeroExtent || !sweptIntersectsBox(query.location, end, extent, primitive.bounds)) continue;
                    if (!getTraceProperty(actor, "bCollideActors") || !getTraceProperty(actor, "bBlockNonZeroExtentTraces") || getTraceProperty(actor, "bDeleteMe") || getTraceProperty(actor, "bPendingDelete")) continue;
                    if (getTraceProperty(query.sourceActor as ScriptHost_T, "bOnlyAffectPawns") || getTraceProperty(actor, "bOnlyAffectPawns") && !(query.sourceProfile || defaultProfile).isPawn) continue;
                    if (isOwnedBy(query.sourceActor as ScriptHost_T, actor)) continue;
                    const hit = queryPrimitive(primitive, query.location, end, extent);
                    if (hit) this.analyticalMoveHits.push({ actor, time: Math.max(0, hit.time - getTraceBackoff(primitive, testDistance, false) / testDistance) });
                }
            }
        }

        if (this.analyticalUnsupported) this.stats.unsupportedQueries++;
        if (!this.analyticalBestActor) return null;

        const travelled = this.analyticalBestTime * testDistance;
        const extension = testDistance - requestedDistance;
        const requestedTime = travelled > extension ? (travelled - extension) / requestedDistance : 0;

        if (requestedTime > 1) return null;

        return this.makeCheckResult(
            requestedTime,
            tmpBodyPosition.copy(query.location).addScaledVector(query.delta, requestedTime),
            this.analyticalBestNormal,
            this.analyticalBestCollider,
            this.analyticalBestActor,
            this.analyticalBestItem,
            this.analyticalBestMaterial
        );
    }

    protected beginAnalyticalQuery(query: CollisionQuery_T, start: Vector3, end: Vector3, extent: Vector3, testDistance: number, zeroExtent: boolean) {
        this.queryMark++;

        if (this.queryMark === 0x7fffffff) {
            this.queryMark = 1;

            for (const entry of this.analyticalEntries) {
                entry.queryMark = 0;
                if (entry.collisionBox) entry.collisionBox.queryMark = 0;
            }
        }

        this.analyticalQuery = query;
        this.analyticalStart = start;
        this.analyticalEnd = end;
        this.analyticalExtent = extent;
        this.analyticalTestDistance = testDistance;
        this.analyticalZeroExtent = zeroExtent;
        this.analyticalBestTime = Infinity;
        this.analyticalBestOrder = Infinity;
        this.analyticalBestItem = -1;
        this.analyticalBestMaterial = undefined;
        this.analyticalBestActor = null;
        this.analyticalBestCollider = null;
        this.analyticalUnsupported = false;
    }

    protected testAnalyticalCell(entries: AnalyticalEntry_T[]): void {
        let next = 0;

        if (usePawnWasm && entries.length >= 8) {
            let cell = this.collisionCells.get(entries);

            if (cell === undefined || typeof cell === "number" && cell !== WorldCollisionCell.generation) {
                cell = WorldCollisionCell.create(entries.map(entry => entry.collisionBox)) ?? WorldCollisionCell.generation;
                this.collisionCells.set(entries, cell);
            }

            if (typeof cell === "object") {
                while (next < entries.length) {
                    const candidate = cell.next(next, this.queryMark, this.analyticalStart, this.analyticalEnd, this.analyticalExtent);
                    if (candidate === entries.length) return;
                    const index = candidate >= 0 ? candidate : ~candidate;
                    next = index + 1;
                    this.testAnalyticalEntry(entries[index], candidate >= 0);

                    if (cell.isDisposed) break;
                }
            }
        }

        for (; next < entries.length; next++) this.testAnalyticalEntry(entries[next]);
    }

    protected testAnalyticalEntry(entry: AnalyticalEntry_T, boundsChecked: boolean = false) {
        if (!entry.active || (entry.collisionBox ? entry.collisionBox.queryMark : entry.queryMark) === this.queryMark) return;

        if (entry.collisionBox) entry.collisionBox.queryMark = this.queryMark;
        else entry.queryMark = this.queryMark;

        if (entry.dynamic) {
            entry.primitive = entry.actor.getCollisionPrimitive();
            entry.bounds = entry.primitive.bounds;
        }

        if (!boundsChecked && !sweptIntersectsBox(this.analyticalStart, this.analyticalEnd, this.analyticalExtent, entry.bounds)) return;
        if (this.shouldIgnoreActor(entry.actor, this.analyticalQuery)) return;
        const records = (entry.actor as any).collisionActors;
        const individual = records && records.length && (this.analyticalMoveHits || this.analyticalQuery.traceShadowCast || this.hasIgnoredCollisionActors(entry.actor));

        if (!individual &&
            !(this.analyticalMoveHits ? this.shouldTraceActor(entry.actor, this.analyticalQuery, this.analyticalZeroExtent) : this.shouldBlockActor(entry.actor, this.analyticalQuery, this.analyticalZeroExtent))) return;

        this.stats.analyticalCandidates++;

        if (this.analyticalZeroExtent ? !entry.primitive.supportsZeroExtent : !entry.primitive.supportsNonZeroExtent) {
            this.stats.unsupportedCandidates++;
            this.analyticalUnsupported = true;
            return;
        }

        if (individual) {
            const start = this.analyticalStart, end = this.analyticalEnd, extent = this.analyticalExtent;
            const candidates = (entry.actor as CollidingMesh).getSweptCollisionActorCandidates(sweptBounds(start, end, extent, tmpRecordBounds), start, end, extent);

            for (let i = 0, len = candidates.length; i < len; i++) {
                const record = records[candidates[i]];
                const actor = record.object || entry.actor;

                if (this.shouldIgnoreActor(actor, this.analyticalQuery) ||
                    !(this.analyticalMoveHits ? this.shouldTraceActor(actor, this.analyticalQuery, this.analyticalZeroExtent) : this.shouldBlockActor(actor, this.analyticalQuery, this.analyticalZeroExtent))) continue;

                this.stats.analyticalPrimitiveTests++;
                const hit = queryPrimitive(record.primitive, this.analyticalStart, this.analyticalEnd, this.analyticalExtent);
                if (hit) {
                    const primitive = record.primitive;
                    const isModel = primitive.collisionModel && (this.analyticalZeroExtent ? primitive.useSimpleLineCollision : primitive.useSimpleBoxCollision);

                    this.setAnalyticalHit(entry, primitive, hit, isModel ? hit.item : record.firstTriangle + hit.item, record.firstTriangle);
                }
            }
            return;
        }

        this.stats.analyticalPrimitiveTests++;
        const hit = queryPrimitive(entry.primitive, this.analyticalStart, this.analyticalEnd, this.analyticalExtent);

        if (hit) this.setAnalyticalHit(entry, entry.primitive, hit, hit.item);
    }

    protected hasIgnoredCollisionActors(actor: ICollidable, query = this.analyticalQuery): boolean {
        if ((actor as any).hasChangedCollisionActors) return true;

        const sourceObject = query.sourceActor || (query.sourceCollider ? this.colliderOwners.get(query.sourceCollider.handle) : null);
        const source = (sourceObject as any)?.scriptActor || sourceObject;

        for (let owner: any = source; owner; owner = owner.scriptOwner || getTraceProperty(owner, "Owner"))
            if (owner.collisionOwner === actor) return true;
        if (query.ignoreBases && !actor.getCollisionProfile().worldGeometry) return true;
        if (query.ignoredActors)
            for (const ignored of query.ignoredActors)
                if ((ignored as any).collisionOwner === actor) return true;

        return false;
    }

    protected setAnalyticalHit(entry: AnalyticalEntry_T, primitive: CollisionPrimitive_T, hit: PrimitiveHit_T, item: number, actorItem = item): void {
        const time = Math.max(0, hit.time - getTraceBackoff(primitive, this.analyticalTestDistance, this.analyticalZeroExtent) / this.analyticalTestDistance);
        if (!this.analyticalMoveHits && (time > this.analyticalBestTime || time === this.analyticalBestTime && entry.order >= this.analyticalBestOrder)) return;
        const records = (entry.actor as any).collisionActors;
        const actor = records && records.length ? (entry.actor as any).getCollisionActor(actorItem) : (entry.actor as any).scriptActor || entry.actor;
        if (this.analyticalQuery.traceShadowCast && !getTraceProperty(actor, "bShadowCast")) return;
        if (this.analyticalMoveHits) {
            if (!(actor.getCollisionProfile ? actor.getCollisionProfile() || defaultProfile : defaultProfile).worldGeometry) this.analyticalMoveHits.push({ actor, time });
            if (!this.shouldBlockActor(actor, this.analyticalQuery, this.analyticalZeroExtent)) return;
        }

        if (time > this.analyticalBestTime || time === this.analyticalBestTime && entry.order >= this.analyticalBestOrder) return;

        this.analyticalBestTime = time;
        this.analyticalBestOrder = entry.order;
        this.analyticalBestItem = item;
        this.setAnalyticalMaterial(primitive, hit, actor as ScriptHost_T, time);
        this.analyticalBestNormal.copy(hit.normal);
        this.analyticalBestActor = actor;
        this.analyticalBestCollider = entry.actor.getCollider();
    }

    protected setAnalyticalMaterial(primitive: CollisionPrimitive_T, hit: PrimitiveHit_T, actor: ScriptHost_T, time: number): void {
        this.analyticalBestMaterial = undefined;
        if (!this.analyticalQuery.traceMaterial) return;
        const model = primitive.kind === "bsp" ? primitive.model : primitive.kind === "staticMesh" && primitive.useSimpleLineCollision ? primitive.collisionModel : null;

        if (model && this.analyticalZeroExtent) { // UModel::LineCheck 0x9cea49..0x9ceab4: owned models test the world location too
            this.analyticalBestMaterial = null;
            if (!model.surfaces) return; // decoded only for models with a surface material
            const location = tmpMaterialLocation.copy(this.analyticalStart).lerp(this.analyticalEnd, time);
            location.x = Math.fround(location.x);
            location.y = Math.fround(location.y);
            location.z = Math.fround(location.z);
            const index = findCoplanarSurface(model.surfaces, hit.item, location);

            this.analyticalBestItem = index;
            if (index !== -1) this.analyticalBestMaterial = model.surfaces[index].material;
            return;
        }

        this.analyticalBestMaterial = getTraceMaterial(primitive, hit, actor, this.analyticalZeroExtent);
    }

    protected removeFromCells(entry: AnalyticalEntry_T) {
        for (const info of entry.cells) {
            const index = info.entries.indexOf(entry);

            if (index >= 0) {
                this.invalidateCollisionCell(info.entries);
                info.entries.splice(index, 1);
            }
            if (info.entries.length > 0) continue;

            const cellsY = entry.grid.get(info.x);
            const cellsZ = cellsY.get(info.y);

            cellsZ.delete(info.z);
            if (cellsZ.size === 0) cellsY.delete(info.y);
            if (cellsY.size === 0) entry.grid.delete(info.x);
        }

        entry.cells.length = 0;
    }

    protected removeFromLargeEntries(entry: AnalyticalEntry_T): void {
        const index = this.largeEntries.indexOf(entry);

        if (index < 0) return;

        this.invalidateCollisionCell(this.largeEntries);
        this.largeEntries.splice(index, 1);
    }

    protected invalidateCollisionCell(entries: AnalyticalEntry_T[]): void {
        const cell = this.collisionCells.get(entries);

        if (typeof cell === "object") cell.dispose();
        if (cell !== undefined) this.collisionCells.delete(entries);
    }

    protected releaseEntryCollisionBox(entry: AnalyticalEntry_T): void {
        if (!entry.collisionBox) return;

        entry.queryMark = entry.collisionBox.queryMark;
        (entry.bounds as WorldCollisionBounds).releaseCollisionBox(entry.collisionBox);
        entry.collisionBox = null;
    }

    protected isInCellRange(entry: AnalyticalEntry_T, margin: number): boolean {
        const bounds = entry.bounds, range = entry.cellRange, cellSize = entry.cellSize;

        return range.length === 6
            && range[0] === Math.floor((bounds.min.x - margin) / cellSize) && range[1] === Math.floor((bounds.min.y - margin) / cellSize) && range[2] === Math.floor((bounds.min.z - margin) / cellSize)
            && range[3] === Math.floor((bounds.max.x + margin) / cellSize) && range[4] === Math.floor((bounds.max.y + margin) / cellSize) && range[5] === Math.floor((bounds.max.z + margin) / cellSize);
    }

    protected insertEntry(entry: AnalyticalEntry_T, margin: number) {
        const bounds = entry.bounds, cellSize = entry.cellSize, grid = entry.grid;
        const minX = Math.floor((bounds.min.x - margin) / cellSize),
            minY = Math.floor((bounds.min.y - margin) / cellSize),
            minZ = Math.floor((bounds.min.z - margin) / cellSize);
        const maxX = Math.floor((bounds.max.x + margin) / cellSize),
            maxY = Math.floor((bounds.max.y + margin) / cellSize),
            maxZ = Math.floor((bounds.max.z + margin) / cellSize);

        entry.cellRange.length = 0;
        entry.cellRange.push(minX, minY, minZ, maxX, maxY, maxZ);

        const cellCount = (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1);

        if (usePawnWasm && !entry.dynamic && (bounds as WorldCollisionBounds).isWorldCollisionBounds) {
            entry.collisionBox = (bounds as WorldCollisionBounds).acquireCollisionBox();
            if (entry.collisionBox) entry.collisionBox.queryMark = entry.queryMark;
        }

        if (!Number.isFinite(cellCount) || cellCount <= 0 || cellCount > MAX_ENTRY_CELLS) {
            this.invalidateCollisionCell(this.largeEntries);
            this.largeEntries.push(entry);
            return;
        }

        for (let x = minX; x <= maxX; x++) {
            let cellsY = grid.get(x);

            if (!cellsY) {
                cellsY = new Map();
                grid.set(x, cellsY);
            }

            for (let y = minY; y <= maxY; y++) {
                let cellsZ = cellsY.get(y);

                if (!cellsZ) {
                    cellsZ = new Map();
                    cellsY.set(y, cellsZ);
                }

                for (let z = minZ; z <= maxZ; z++) {
                    let cell = cellsZ.get(z);

                    if (!cell) {
                        cell = [];
                        cellsZ.set(z, cell);
                    }

                    this.invalidateCollisionCell(cell);
                    cell.push(entry);
                    entry.cells.push({ x, y, z, entries: cell });
                }
            }
        }
    }

    protected makeCheckResult(time: number, location: Vector3, normal: Vector3, collider: RAPIER.Collider, actor: ICollidable | null, item = -1, material?: ScriptValue_T): CheckResult_T {
        const result = this.arrCheckResults[this.checkResultIndex++];

        if (this.checkResultIndex === this.arrCheckResults.length) this.checkResultIndex = 0;

        result.time = time;
        result.item = item;
        result.location.copy(location);
        result.normal.copy(normal);
        result.collider = collider;
        result.actor = actor;
        result.material = material;

        return result;
    }

    protected makeRayResult(distance: number, location: Vector3, normal: Vector3, collider: RAPIER.Collider, actor: ICollidable | null, item = -1): RayCheckResult_T {
        const result = this.arrRayResults[this.rayResultIndex++];

        if (this.rayResultIndex === this.arrRayResults.length) this.rayResultIndex = 0;

        result.distance = distance;
        result.item = item;
        result.location.copy(location);
        result.normal.copy(normal);
        result.collider = collider;
        result.actor = actor;

        return result;
    }

    protected shouldTraceVolume(entry: VolumeEntry_T, query: CollisionQuery_T, zeroExtent: boolean): boolean {
        const actor = entry.actor, profile = entry.getCollisionProfile();

        if (!entry.active || !profile.collideActors || getTraceProperty(actor, "bDeleteMe") || getTraceProperty(actor, "bPendingDelete")) return false;
        if (zeroExtent ? !profile.blockZeroExtent : !profile.blockNonZeroExtent) return false;
        if (query.ignoredActors && query.ignoredActors.has(actor as unknown as ICollidable)) return false;
        const source = query.sourceActor;

        if (isOwnedBy(source, actor) || source && getTraceProperty(source as ScriptHost_T, "bOnlyAffectPawns")) return false;
        if (source && getTraceProperty(actor, "bOnlyAffectPawns") && !(query.sourceProfile || defaultProfile).isPawn) return false;

        // AVolume::ShouldTrace 0x7cdc80..0x7cdce7; both Actor.Trace flag combinations include TRACE_LevelGeometry.
        return profile.worldGeometry || !!query.traceActors && (!!getTraceProperty(actor, "bProjTarget") || profile.blockActors && profile.blockPlayers);
    }

    protected shouldTraceActor(actor: ICollidable, query: CollisionQuery_T, zeroExtent: boolean): boolean {
        const target = actor.getCollisionProfile ? actor.getCollisionProfile() || defaultProfile : defaultProfile, source = query.sourceProfile || defaultProfile;
        if (zeroExtent ? !target.blockZeroExtent : !target.blockNonZeroExtent) return false;
        return target.worldGeometry ? source.collideWorld : source.collideActors && target.collideActors;
    }

    // AActor::IsBlockedBy 0x7cd650: actor blocking is mutual; world geometry uses bCollideWorld.
    protected shouldBlockActor(actor: ICollidable, query: CollisionQuery_T, zeroExtent: boolean): boolean {
        const target = actor.getCollisionProfile ? actor.getCollisionProfile() || defaultProfile : defaultProfile;

        if ((actor as any).isStaticMeshActor && !target.collideActors) return false;
        if (zeroExtent ? !target.blockZeroExtent : !target.blockNonZeroExtent) return false;

        if (query.traceActors !== undefined) {
            // AActor 0x7cf0f1..0x7cf139, APawn 0x8afb34..0x8afb47, AMover 0x60ddc0.
            if (target.isPawn) return query.traceActors || !!getTraceProperty(actor as ScriptHost_T, "bAsTreatWorld");
            if ((actor as any).isMovableObject) return true;
            if (target.worldGeometry) return true;
            return query.traceActors && (!!getTraceProperty(actor as ScriptHost_T, "bProjTarget") || target.blockActors && target.blockPlayers);
        }

        if (query.traceWorld) {
            // TRACE_World: AActor 0x7cf0f1, APawn 0x8afb34, AMover 0x60ddc0.
            if (target.isPawn) return !!getTraceProperty(actor as ScriptHost_T, "bAsTreatWorld");
            if ((actor as any).isMovableObject) return true;
            return target.worldGeometry;
        }

        if (query.onlyWorldGeometry) return target.worldGeometry;

        const source = query.sourceProfile || defaultProfile;

        if (source.isPawn && target.isPawn && actor.isEnterRising?.()) return false;
        if (target.worldGeometry) return source.collideWorld;
        if (!target.collideActors || !source.collideActors) return false;
        if (!(source.isPawn ? target.blockPlayers : target.blockActors)) return false;

        return target.isPawn ? source.blockPlayers : source.blockActors;
    }

    protected shouldIgnoreActor(actor: ICollidable, query: CollisionQuery_T): boolean {
        if ((actor as StaticMeshActor).isCollisionIndexed === false) return true;
        const entry = this.entriesByActor.get(actor);
        if (entry && !entry.active) return true;
        const colliderOwner = query.sourceCollider ? this.colliderOwners.get(query.sourceCollider.handle) : null;
        if (actor === colliderOwner) return true;
        const sourceObject = query.sourceActor || colliderOwner;
        const source = (sourceObject as any)?.scriptActor || sourceObject;

        if (actor === source) return true;
        if (query.ignoredActors && query.ignoredActors.has(actor)) return true;

        actor = (actor as any).scriptActor || actor;
        if (actor === source) return true;
        if (query.ignoredActors && query.ignoredActors.has(actor)) return true;
        if ((actor as any).isPendingKill && (actor as any).isPendingKill()) return true;

        const profile = actor.getCollisionProfile ? actor.getCollisionProfile() || defaultProfile : defaultProfile;
        const isLevel = (actor as any).isTerrain || entry && entry.primitive.kind === "bsp" && !entry.dynamic && !(actor as any).isVolume;

        if (profile.isPawn && !profile.collideActors) return true;

        // ActorLineCheck 0x7c2d10/0x8996d8 excludes the source Owner chain; level models are traced separately.
        if (source && !isLevel && isOwnedBy(source, actor)) return true;

        if ((actor as any).isMovableObject) {
            const grade = (actor as any).damageGrade;

            // AMover::ShouldTrace 0x60ddc0 rejects DamageGrade6 before inspecting trace flags.
            if (!Number.isInteger(grade)) throw new Error(`Invalid mover DamageGrade '${grade}'.`);
            if (grade === 6 || query.traceMovers === false) return true;
        }

        if (profile.isPawn) {
            const controller = getTraceProperty(actor as ScriptHost_T, "Controller");
            if (typeof controller === "string") throw new Error(`Unresolved pawn Controller '${controller}'.`);

            // APawn::ShouldTrace 0x8afa60..0x8afad1; 0x10000 admits dead pawns.
            if (!query.includeDeadPawns && controller && getTraceProperty(controller, "bDead")) return true;
            if (source && (controller === source || getTraceProperty(source, "CanIngnoreCollision") && getTraceProperty(actor as ScriptHost_T, "CanBeIngnoredCollision"))) return true;
            if ((actor as BaseActor).checkLoadingResource()) return true;
        }

        // AActor 0x7cf067..0x7cf08c, APawn 0x8afae2..0x8afafd; AMover has its own ShouldTrace.
        if (source && !isLevel && !(actor as any).isMovableObject) {
            if (!profile.isPawn && getTraceProperty(source, "bOnlyAffectPawns")) return true;
            if (getTraceProperty(actor as ScriptHost_T, "bOnlyAffectPawns")) {
                const sourceProfile = query.sourceProfile || (source.getCollisionProfile ? source.getCollisionProfile() : null) || defaultProfile;

                if (!sourceProfile.isPawn) return true;
            }
        }

        if (query.ignorePawns && profile.isPawn && !getTraceProperty(actor as ScriptHost_T, "bAsTreatWorld")) return true;
        if (!query.ignoreBases || !source) return false;

        if (profile.worldGeometry) return false;

        return isBasedOn(source, actor) || isBasedOn(actor, source);
    }
}

function getActorCollisionProfile(actor: CollisionSource_T): ActorCollisionProfile_T {
    if ((actor as ICollidable).isCollidable) return (actor as CollisionActor_T).getCollisionProfile();

    return actor.getComponent<VolumeCollisionComponent>("volumeCollision").getCollisionProfile();
}

function notifyBump(actor: ScriptHost_T, other: ScriptHost_T, vm: UnScriptVM): void {
    // APawn::NotifyBump 0x8572a0; AActor::NotifyBump forwards Bump directly.
    if (isActorClass(actor, "Pawn", vm)) {
        const controller = getTraceProperty(actor, "Controller") as ScriptHost_T;
        if (controller && vm.call(controller, "NotifyBump", [other])) return;
    }
    (actor as BaseActor).getComponent<ScriptComponent>("script").call("Bump", [other]);
}

function removeEntry(entries: AnalyticalEntry_T[], entry: AnalyticalEntry_T) {
    const index = entries.indexOf(entry);

    if (index >= 0) entries.splice(index, 1);
}

function isBasedOn(actor: ICollidable, base: ICollidable): boolean {
    let current = actor.getBaseActor ? actor.getBaseActor() : null;

    for (let depth = 0; current; depth++) {
        if (current === base) return true;
        if (depth === 63) throw new Error("Actor base chain is cyclic.");

        current = current.getBaseActor ? current.getBaseActor() : null;
    }

    return false;
}

function isOwnedBy(actor: any, owner: any): boolean {
    for (let depth = 0; actor; depth++) {
        if (actor === owner || actor === owner.objectPath) return true;
        if (typeof actor === "string") throw new Error(`Unresolved trace source Owner '${actor}'.`);
        if (depth === 63) throw new Error(`Trace source Owner chain is cyclic.`);

        actor = actor.scriptOwner || getTraceProperty(actor, "Owner");
    }

    return false;
}

function getTraceMaterial(primitive: CollisionPrimitive_T, hit: PrimitiveHit_T, actor: ScriptHost_T, zeroExtent: boolean): ScriptValue_T {
    if (primitive.kind === "terrain") return (actor as unknown as Terrain).getTraceMaterial(hit.item);
    if (primitive.kind === "bsp") return null;
    if (primitive.kind === "staticMesh") {
        // UStaticMesh triangle material selection 0x98ae75..0x98aee8 and 0x98db27..0x98db9f.
        if (primitive.collisionModel && !zeroExtent && primitive.useSimpleBoxCollision) return null;
        if (!primitive.materialIndices || !primitive.materials || primitive.defaultMaterial === undefined) throw new Error(`Static mesh primitive has no material data.`);
        const index = primitive.materialIndices[hit.item];
        if (!Number.isInteger(index) || index < 0 || index >= primitive.materials.length) throw new Error(`Static mesh hit '${hit.item}' has invalid material index '${index}'.`);
        const skins = getTraceProperty(actor, "Skins") as ScriptValue_T[];
        const modify = getTraceProperty(actor, "TexModifyInfo");

        if (!Array.isArray(skins)) throw new Error(`Actor '${actor.scriptClassId}' has no Skins array.`);
        if (!modify) throw new Error(`Actor '${actor.scriptClassId}' has no TexModifyInfo.`);
        const vm = getScriptVM(actor);
        let material: ScriptValue_T = (index < skins.length ? skins[index] : null) || primitive.materials[index];

        if (!material) material = vm ? getProperty(vm.getDefaultObject("engine.Material"), "DefaultMaterial") : primitive.defaultMaterial;
        if (!material || !modify.bUseModify) return material;
        if (!vm) throw new Error(`Actor '${actor.scriptClassId}' has no script VM.`);

        return vm.getModifiedTextureMaterial(modify, material);
    }
    if (hit.skinIndex !== 0) return null;
    // UPrimitive::LineCheck 0x8db020..0x8db048 reads Skins[0] for inward hits from inside.
    const skins = getTraceProperty(actor, "Skins") as ScriptValue_T[];

    if (!Array.isArray(skins)) throw new Error(`Actor '${actor.scriptClassId}' has no Skins array.`);

    return skins.length ? skins[0] : null;
}

function getTraceProperty(actor: ScriptHost_T, name: string): any {
    if (actor.getUnrealScriptProperty) return actor.getUnrealScriptProperty(name);
    const properties = actor.scriptProperties;
    return properties instanceof Map ? properties.get(name) : properties?.[name];
}

function isActorClass(actor: ScriptHost_T, name: string, vm: UnScriptVM): boolean {
    return vm.invokeNative(actor, actor, NativeFunctionIndex_T.IsA, "IsA", [name]) as boolean;
}

function isPlayerPawn(actor: ScriptHost_T, vm: UnScriptVM): boolean {
    if (!isActorClass(actor, "Pawn", vm)) return false;
    const controller = getTraceProperty(actor, "Controller");
    if (!controller) return false;
    if (typeof controller === "string") throw new Error(`Unresolved pawn Controller '${controller}'.`);
    const script = typeof (actor as any).findComponent === "function" ? (actor as BaseActor).findComponent<ScriptComponent>("script") : null;
    return ((controller as any).isPlayerController || isActorClass(controller, "PlayerController", script ? script.getVM() : vm)) && !!getTraceProperty(controller, "Player");
}

function isEncroacher(actor: ScriptHost_T, vm: UnScriptVM): boolean {
    if (!getTraceProperty(actor, "bCollideActors")) return false;
    if (getTraceProperty(actor, "StaticMesh") && isActorClass(actor, "Mover", vm)) return true;
    const physics = getTraceProperty(actor, "Physics");
    return physics === EPhysics_T.PHYS_KarmaRagDoll || physics === EPhysics_T.PHYS_Karma && !isActorClass(actor, "KConstraint", vm);
}

function isJoinedTo(actor: ScriptHost_T, other: ScriptHost_T): boolean {
    const tag = getTraceProperty(other, "JoinedTag");
    let current: any = actor;

    for (let depth = 0; current; depth++) {
        if (current === other || tag && tag === getTraceProperty(current, "JoinedTag")) return true;
        if (depth === 63) throw new Error(`Actor base chain is cyclic.`);

        current = current.getUnrealScriptProperty ? getTraceProperty(current, "Base") : current.getBaseActor ? current.getBaseActor() : getTraceProperty(current, "Base");
        if (typeof current === "string") throw new Error(`Unresolved encroachment Base '${current}'.`);
    }

    return false;
}

function encroachmentOverlap(source: ScriptHost_T, sourceProfile: ActorCollisionProfile_T, location: Vector3, actor: ScriptHost_T, profile: ActorCollisionProfile_T, primitive: CollisionPrimitive_T, center: Vector3, usePrimitive: boolean, world: CollisionWorld, vm: UnScriptVM): boolean {
    if ((actor as StaticMeshActor).isCollisionIndexed === false) return false;
    if ((actor as any).isPendingKill && (actor as any).isPendingKill()) return false;
    if (!profile.collideActors || !profile.blockNonZeroExtent || !tmpEncroachmentBounds.intersectsBox(primitive.bounds)) return false;
    if (getTraceProperty(source, "bOnlyAffectPawns") && !profile.isPawn) return false;
    if (profile.isPawn) {
        const controller = getTraceProperty(actor, "Controller");
        if (typeof controller === "string") throw new Error(`Unresolved pawn Controller '${controller}'.`);

        // APawn::ShouldTrace 0x8afa60..0x8afabe; encroachment flags 0x9f exclude bDead controllers.
        if (controller === source || controller && getTraceProperty(controller, "bDead")) return false;
        if (getTraceProperty(source, "CanIngnoreCollision") && getTraceProperty(actor, "CanBeIngnoredCollision")) return false;
        if ((actor as BaseActor).checkLoadingResource()) return false;
    }
    if (isJoinedTo(actor, source) || isJoinedTo(source, actor)) return false;
    if (getTraceProperty(actor, "bOnlyAffectPawns") && !sourceProfile.isPawn) return false;

    if (vm) return world.isOverlapping(source as CollisionSource_T, actor, vm, location);
    if (usePrimitive) return !!pointPrimitive(primitive, location, tmpEncroachmentExtent);

    const dz = center.z - location.z, height = profile.collisionHeight + sourceProfile.collisionHeight;
    if (dz * dz >= height * height) return false;

    const dx = center.x - location.x, dy = center.y - location.y, radius = profile.collisionRadius + sourceProfile.collisionRadius;
    return dx * dx + dy * dy < radius * radius;
}

function getTraceBackoff(primitive: CollisionPrimitive_T | null, testDistance: number, zeroExtent: boolean): number {
    if (!primitive) return 0;
    if (primitive.kind === "terrain") return 0.5;
    if (primitive.kind === "bsp") return zeroExtent ? 0.5 : Math.max(0.1, Math.min(4, 0.1 * testDistance));
    if (primitive.kind === "staticMesh" && primitive.collisionModel && (zeroExtent ? primitive.useSimpleLineCollision : primitive.useSimpleBoxCollision))
        return zeroExtent ? 0.5 : Math.max(0.1, Math.min(4, 0.1 * testDistance));
    if (primitive.kind === "staticMesh") return Math.max(0.1, Math.min(1, 0.1 * testDistance));

    return 0;
}

export default CollisionWorld;
