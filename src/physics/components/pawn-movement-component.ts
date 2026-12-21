import { NativeFunctionIndex_T } from "../../ue-script/native-function-index";
import { ENetMode_T, EPhysics_T } from "@l2js/engine/contracts/actor";
import RAPIER from "@dimforge/rapier3d";
import { Box3, Euler, LoopOnce, Object3D, Quaternion, Vector3 } from "three";
import { COMPONENT_EVENT_NOT_HANDLED, ComponentEventResult_T } from "../../game/components";
import { SCRIPT_NATIVE_EVENT, type ScriptComponent } from "../../game/script-component";
import { PhysicsComponent } from "./physics-component";
import { findVolumeTransition } from "../volume-bsp";
import L2NMover from "../l2-nmover";
import { PMoveType_T, RideType_T } from "@l2js/engine/contracts/pawn";
import { sinRotator } from "@l2js/engine/utils/rotator";
import type PhysicsVolume from "../../objects/physics-volume";
import type BaseActor from "../../base-actor";
import type Vehicle from "../../objects/vehicle";
import type RenderManager from "../../rendering/render-manager";
import { getScriptActor, type ActorCollisionProfile_T, type CollisionPrimitive_T, type ICollidable } from "../../objects/objects";
import type { CheckResult_T, CollisionQuery_T, CollisionOverlapQuery_T } from "../collision-world";
import { getLatentAction, getProperty, setProperty, type ScriptHost_T, type ScriptNativeCall_T, type ScriptValue_T } from "../../ue-script/vm";
import type TransformComponent from "../../objects/components/transform-component";
import type AnimationComponent from "../../objects/components/animation-component";
import type LitSkinnedMesh from "../../objects/lit-skinned-mesh";
import type PawnAttackComponent from "../../objects/components/pawn-attack-component";
import type PlayerController from "../../objects/player-controller";
import type LandmarkComponent from "../../rendering/components/landmark-component";
import type { Vector3Arr } from "@l2js/engine";
import type { IWaterVolumeDecodeInfo } from "@l2js/engine/contracts/volume";
import { isInShadowRange } from "../../objects/shadow-projector";
import { minChronicle } from "../../chronicle-range";

const tmpPosition = new Vector3();
const tmpStopLocation = new Vector3(); // tickPhysics holds tmpPosition when a wall stops the player
const tmpStopVelocity = new Vector3();
const tmpFloorPosition = new Vector3();
const tmpWaterPosition = new Vector3();
const tmpWaterEnd = new Vector3();
const tmpSwimStart = new Vector3();
const tmpSwimOrigin = new Vector3();
const tmpSwimDelta = new Vector3();
const tmpWaterLine = new Vector3();
const tmpWaterDelta = new Vector3();
const tmpOldHitNormal = new Vector3();
const tmpBodyPosition = new Vector3();
const tmpMovement = new Vector3();
const tmpRemaining = new Vector3();
const tmpStepRemaining = new Vector3();
const tmpStepPosition = new Vector3();
const tmpStepUp = new Vector3();
const tmpDown = new Vector3();
const tmpJumpDirection = new Vector3();
const tmpAccelDir = new Vector3();
const tmpOldVelocity = new Vector3();
const tmpVelocityDelta = new Vector3();
const tmpNormal = new Vector3();
const tmpStepNormal = new Vector3();
const tmpDesiredDirection = new Vector3();
const tmpLedgeDelta = new Vector3();
const tmpLedgeEnd = new Vector3();
const tmpLedgeSide = new Vector3();
const tmpLedgeDir = new Vector3();
const tmpLedgeDrop = new Vector3();
const tmpTraceExtent = new Vector3();
const tmpGravityDirection = new Vector3();
const tmpVelocityDirection = new Vector3();
const tmpUp = new Vector3(0, 0, 1);
const tmpBasePosition = new Vector3();
const tmpBaseQuaternion = new Quaternion();
const tmpBaseInverseQuaternion = new Quaternion();
const tmpBaseDeltaQuaternion = new Quaternion();
const tmpBaseOffset = new Vector3();
const tmpWalkingStart = new Vector3();
const tmpWalkingSubStart = new Vector3();
const tmpDesiredMove = new Vector3();
const tmpCrouchStart = new Vector3();
const tmpCrouchEnd = new Vector3();
const tmpCrouchLocation = new Vector3();
const tmpCrouchDelta = new Vector3();
const tmpCrouchExtent = new Vector3();
const tmpVehicleDestination = new Vector3();
const tmpSpawnStart = new Vector3();
const tmpSpawnLocation = new Vector3();
const tmpSpawnDelta = new Vector3();
const tmpSpawnExtent = new Vector3();
const colliderRotation = new Quaternion(Math.SQRT1_2, 0, 0, Math.SQRT1_2);
const arrMoveTemps = [tmpPosition, tmpBodyPosition, tmpStepPosition, tmpStepNormal, tmpRemaining, tmpNormal, tmpStepUp];
let moveActorDepth = 0;
let swimHit: CheckResult_T = null;

const COLLISION_RADIUS = 7.5; // Live retail pawn APawn+752.
const COLLISION_HEIGHT = 23; // Live retail pawn APawn+756.
const NAVIGATION_POINT_RADIUS = 80; // Live retail ANavigationPoint default object +752.
const WYVERN_COLLISION_RADIUS = 60; // Live retail wyvern; l2j-lisvus npc.sql agrees.
const WYVERN_COLLISION_HEIGHT = 80; // Live retail wyvern; l2j-lisvus npc.sql instead has 58.
const MAX_STEP_HEIGHT = 10; // EngineClasses.h UCONST_MAXSTEPHEIGHT; retail APawn::stepUp 0x8cf65f.
const FLOOR_CHECK_DISTANCE = MAX_STEP_HEIGHT + 2; // Retail APawn::physWalking 0x8d4b6f.
const MIN_FLOOR_DISTANCE = 1.9; // Engine/Inc/UnPhysic.h; retail APawn::physWalking 0x8d5482.
const MAX_FLOOR_DISTANCE = 2.4; // Engine/Inc/UnPhysic.h; retail APawn::physWalking 0x8d53d2.
const FLOOR_DISTANCE = 0.5 * (MIN_FLOOR_DISTANCE + MAX_FLOOR_DISTANCE);
const MIN_FLOOR_DISTANCE_FLOAT = Math.fround(MIN_FLOOR_DISTANCE);
const MAX_FLOOR_DISTANCE_FLOAT = Math.fround(MAX_FLOOR_DISTANCE);
const GROUND_MIN_SPEED_SCALE = Math.fround(2 / 3);
const WALK_ANIMATION_FRAME_TIME = Math.fround(1 / 30);
const HALF_PI = Math.PI / 2;
const MIN_FLOOR_Z = 0.7; // EngineClasses.h UCONST_MINFLOORZ; retail APawn::physWalking 0x8d4df4.
const MAX_STEP_SIDE_Z = MIN_FLOOR_Z; // Retail APawn::stepUp 0x8cf6c1; leaked UnPhysic.h instead has 0.08.
const STEP_RECURSE_DIST_SQ = FLOOR_CHECK_DISTANCE * FLOOR_CHECK_DISTANCE; // Retail APawn::stepUp 0x8cfd2d.
const CORNER_SLIDE = Math.fround(0.1); // APawn::stepUp C4 0x105ffc81.
const LEDGE_PROBE = 4; // Retail APawn::CheckForLedges 0x8ca895.
const LEDGE_DROP = MAX_STEP_HEIGHT + LEDGE_PROBE; // Retail APawn::CheckForLedges 0x8cac56.
const GROUND_SPEED = 120; // l2j-lisvus classTemplates.xml Archmage baseRunSpd; retail APawn+5224 is the packet base times its movement multiplier.
const WALK_SPEED = GROUND_SPEED * 78 / 120; // l2j-lisvus classTemplates.xml Archmage baseWalkSpd/run ratio.
const WATER_SPEED = GROUND_SPEED * 50 / 120; // l2j-lisvus PcStat unmounted swimming base/run ratio.
const AIR_SPEED = 118.09999084472656; // Live retail wyvern APawn+5232.
const ACCEL_RATE = 2048; // Live retail player APawn+5240; Engine.u Pawn default.
const SPAWN_FLOOR_PROBE = 1000;
const WATERLINE_DEPTH = 13; // Retail APawn::findWaterLine 0x8d2959.
const BUBBLE_INTERVAL = Math.fround(0.9); // Retail APawn::UpdateBubbles 0x8c2a4f.
// APawn::SpawnEnterEvent (0x8b47e0): rise moves 5/9 of its full offset per second.
const ENTER_RISE_RATE = 5 / 9;
export const PAWN_TELEPORTED_EVENT = "pawnTeleported";
export const PAWN_COLLISION_SIZE_CHANGED_EVENT = "pawnCollisionSizeChanged";

export class PawnMovementComponent extends PhysicsComponent<BaseActor> {
    public readonly componentName = "pawnMovement";
    protected readonly renderManager: RenderManager;
    protected collider: RAPIER.Collider = null;
    protected rigidbody: RAPIER.RigidBody = null;
    protected readonly velocity = new Vector3();
    protected readonly acceleration = new Vector3();
    protected readonly floor = new Vector3(0, 0, 1);
    protected collisionRadius = COLLISION_RADIUS;
    protected collisionHeight = COLLISION_HEIGHT;
    protected collideActors = true;
    protected readonly analyticalCenter = new Vector3();
    protected readonly analyticalBounds = new Box3();
    protected readonly analyticalOrigin = new Vector3(NaN, NaN, NaN);
    protected readonly collisionProfile: ActorCollisionProfile_T = {
        collideActors: true,
        collideWorld: true,
        blockActors: true,
        blockPlayers: true,
        blockZeroExtent: true,
        blockNonZeroExtent: true,
        worldGeometry: false,
        useCylinderCollision: true,
        collisionRadius: COLLISION_RADIUS,
        collisionHeight: COLLISION_HEIGHT,
        isPawn: true
    };
    protected readonly analyticalPrimitive: CollisionPrimitive_T<"cylinder"> = { kind: "cylinder", center: this.analyticalCenter, radius: this.collisionRadius, halfHeight: this.collisionHeight, bounds: this.analyticalBounds, supportsZeroExtent: true, supportsNonZeroExtent: true, supportsPointCheck: true };
    protected rotationYaw = 0;
    protected desiredRotationYaw = 0;
    protected hasDesiredRotation = false;
    protected keyboardRotationDirection: number = null;
    protected keyboardRotationYaw: number = null;
    protected keyboardRotationSpeed = 0;
    protected isGrounded = false;
    protected hasStartedPhysics = false;
    protected adjustToFloor = false;
    protected teleportLanding = false;
    protected isPhysicInit = false;
    protected hasJumpedOffPawn = false;
    protected moveTimer = Infinity;
    protected validateLocationPending = false;
    protected validateLocationWalkTime = 0;
    protected readonly validatePosition = new Vector3();
    protected physicsMode: PhysicsMode_T = "falling";
    protected nMover: L2NMover = null;
    protected flyDestination: Vector3 = null;
    protected vehicleId = 0;
    protected readonly vehicleMovePoint = new Vector3();
    protected isWalking = false;
    protected groundSpeed = GROUND_SPEED;
    protected walkSpeed = WALK_SPEED;
    protected waterSpeed = WATER_SPEED;
    protected airSpeed = AIR_SPEED;
    protected readonly ignoredActors = new Set<ICollidable>();
    protected readonly collisionQuery: CollisionQuery_T = { location: null, delta: null, extent: null, sourceIsPlayer: false };
    protected readonly adjustmentQuery: CollisionQuery_T = { location: tmpBodyPosition, delta: tmpMovement, extent: tmpStepPosition, sourceIsPlayer: false, traceWorld: true, ignorePawns: false, ignoreBases: false };
    protected readonly crouchQuery: CollisionQuery_T = { location: tmpCrouchLocation, delta: tmpCrouchDelta, extent: tmpCrouchExtent, sourceIsPlayer: false, traceWorld: true, ignorePawns: false, ignoreBases: false };
    protected readonly actorState = new ActorState();
    protected oldRotationYaw = 0;
    protected enterRiseTargetZ: number = null;
    protected enterRiseVelocity = 0;

    public constructor(renderManager: RenderManager) {
        super();

        this.renderManager = renderManager;
    }

    protected getPosition(): Vector3 { return this.getParent().position; }
    protected getRotation(): Euler { return this.getParent().rotation; }
    protected getTransformComponent(): TransformComponent { return this.getComponent("transform"); }

    public onPhysicsTick(currentTime: number, deltaTime: number, _actors: BaseActor[]): boolean {
        if (this.vehicleId) this.tickMoveInVehicle();
        this.updatePhysics(currentTime, deltaTime * 0.001);

        return true;
    }

    public onEvent(type: string, data: unknown): ComponentEventResult_T<ScriptValue_T | void> {
        if (type !== SCRIPT_NATIVE_EVENT) return COMPONENT_EVENT_NOT_HANDLED;

        const call = data as ScriptNativeCall_T;
        const name = call.name.toLowerCase();
        const context = call.context as any;

        if (call.index !== 3970 && name !== "setphysics") return COMPONENT_EVENT_NOT_HANDLED;

        if (typeof context.setUnrealScriptProperty === "function") context.setUnrealScriptProperty("Physics", call.args[0]);
        else if (context.scriptProperties instanceof Map) context.scriptProperties.set("Physics", call.args[0]);
        else throw new Error(`'${context.scriptClassId}' has no physics mode.`);
    }

    public getFloorNormal() { return this.floor; }
    public getCollisionRadius() { return this.collisionRadius; }
    public getCollisionHeight() { return this.collisionHeight; }
    public getDesiredRotationYaw(): number { return this.desiredRotationYaw; }
    public getCollider(): RAPIER.Collider { return this.collider; }
    public getRigidbody(): RAPIER.RigidBody { return this.rigidbody; }
    public getBaseActor(): ICollidable | null { return this.getTransformComponent().getBase(); }
    public getBasedActors(): ReadonlySet<ICollidable> { return this.getTransformComponent().getBasedActors(); }
    public addBasedActor(actor: ICollidable) { this.getTransformComponent().addBasedActor(actor); }
    public removeBasedActor(actor: ICollidable) { this.getTransformComponent().removeBasedActor(actor); }
    public isInteractive(): boolean {
        const owner = this.getParent();

        if (owner.scriptBase) return owner.scriptBase.isInteractive();
        if (!this.renderManager.isSectorCollisionReady(this.getPosition())) return false;
        if (!owner.scriptClassId) return false;

        const level = owner.getUnrealScriptProperty("Level"), main = this.renderManager.getLevel();

        return !!level && (!!main && main.levelInfoActor === level || this.renderManager.getLoadedSectors().some(sector => sector.levelInfoActor === level));
    }
    public getCollisionProfile(): ActorCollisionProfile_T {
        this.collisionProfile.collideActors = this.collideActors && this.isInteractive();
        this.collisionProfile.collisionRadius = this.collisionRadius;
        this.collisionProfile.collisionHeight = this.collisionHeight;

        return this.collisionProfile;
    }

    public setCollideActors(value: boolean): void {
        this.collideActors = value;
        this.collisionProfile.collideActors = value && this.isInteractive();
    }

    public getCollisionPrimitive(): CollisionPrimitive_T<"cylinder"> {
        // Caching avoids an n^2 getWorldPosition chain walk across pawn traces.
        if (this.analyticalOrigin.equals(this.getPosition())) return this.analyticalPrimitive;

        this.analyticalOrigin.copy(this.getPosition());
        this.getParent().getWorldPosition(this.analyticalCenter);
        this.analyticalCenter.z += this.collisionHeight;
        this.analyticalBounds.min.set(this.analyticalCenter.x - this.collisionRadius, this.analyticalCenter.y - this.collisionRadius, this.analyticalCenter.z - this.collisionHeight);
        this.analyticalBounds.max.set(this.analyticalCenter.x + this.collisionRadius, this.analyticalCenter.y + this.collisionRadius, this.analyticalCenter.z + this.collisionHeight);
        this.analyticalPrimitive.radius = this.collisionRadius;
        this.analyticalPrimitive.halfHeight = this.collisionHeight;

        return this.analyticalPrimitive;
    }

    public createCollider(physicsWorld: RAPIER.World): RAPIER.Collider {
        if (this.collider) return this.collider;

        const rigidbodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.getPosition().x, this.getPosition().y, this.getPosition().z + this.collisionHeight);
        const colliderDesc = RAPIER.ColliderDesc.cylinder(this.collisionHeight, this.collisionRadius).setRotation(colliderRotation);

        this.rigidbody = physicsWorld.createRigidBody(rigidbodyDesc);
        this.collider = physicsWorld.createCollider(colliderDesc, this.rigidbody);

        return this.collider;
    }

    protected updatePhysics(currentTime: number, deltaTime: number) {
        this.updateSpeedCorrection(deltaTime);
        this.updateTurning(deltaTime);
        this.updateValidateLocation(deltaTime);

        if (this.flyDestination && this.isInteractive() && this.renderManager.isSectorCollisionReady(this.flyDestination)) this.startNMover();

        if (this.physicsMode === "none" || !this.isInteractive()) return;
        if (this.getParent().getUnrealScriptProperty("bIgnorePhysics") || !this.getParent().getUnrealScriptProperty("PhysicsVolume")) return; // APawn::performPhysics 0x10607517..0x10607549.
        if (this.getParent() === this.renderManager.player && this.renderManager.getParent().getComponent("network").isObserving()) return; // AController::IsObserverMode, APawn::performPhysics 0x10607524.

        if (this.enterRiseTargetZ !== null) {
            this.updateEnterRise(deltaTime);
            return;
        }

        this.collisionProfile.collideActors = this.collideActors;

        if (!this.rigidbody) {
            this.checkAnimationState(deltaTime);
            return;
        }

        this.physicsManager.updateDynamicEntries(currentTime);

        let remainingTime = Math.min(deltaTime, 0.4);
        let iteration = 0;

        while (remainingTime > 0 && iteration++ < 8) {
            const tick = this.hasStartedPhysics && this.physicsMode === "walking" ? remainingTime : remainingTime <= 0.05 ? remainingTime : Math.min(0.05, remainingTime * 0.5);

            remainingTime -= tick;
            this.tickPhysics(tick);
        }

        this.rigidbody.setNextKinematicTranslation(tmpBodyPosition.set(this.getPosition().x, this.getPosition().y, this.getPosition().z + this.collisionHeight));
        this.checkAnimationState(deltaTime);
    }

    protected updateEnterRise(deltaTime: number): void {
        const targetZ = this.enterRiseTargetZ;
        const nextZ = this.getPosition().z + this.enterRiseVelocity * deltaTime;

        if ((this.enterRiseVelocity >= 0 && nextZ >= targetZ) || (this.enterRiseVelocity < 0 && nextZ <= targetZ)) {
            this.getPosition().z = targetZ;
            this.enterRiseTargetZ = null;
            this.enterRiseVelocity = 0;
        } else this.getPosition().z = nextZ;

        this.renderManager.getPhysicsManager().updatePawnCollision(this.getParent());
        if (this.rigidbody) this.rigidbody.setNextKinematicTranslation(tmpBodyPosition.set(this.getPosition().x, this.getPosition().y, this.getPosition().z + this.collisionHeight));
    }

    // UE ignores a blocking actor you spawned inside of until you are no longer intersecting it
    protected updateIgnoredActors(position: Vector3) {
        if (this.ignoredActors.size === 0) return;

        for (const actor of this.ignoredActors)
            if (!this.isOverlapping(actor, position)) this.ignoredActors.delete(actor);
    }

    protected isOverlapping(actor: ICollidable, position: Vector3): boolean {
        const primitive = actor.getCollisionPrimitive ? actor.getCollisionPrimitive() : null;

        if (!primitive || primitive.kind !== "cylinder") return false;

        const dx = primitive.center.x - position.x;
        const dy = primitive.center.y - position.y;
        const dz = primitive.center.z - (position.z + this.collisionHeight);
        const radius = primitive.radius + this.collisionRadius;

        return dx * dx + dy * dy < radius * radius && Math.abs(dz) < primitive.halfHeight + this.collisionHeight;
    }

    public ignoreOverlappingActors(actors: Iterable<ICollidable>) {
        for (const actor of actors)
            if (actor !== this.getParent() && this.isOverlapping(actor, this.getPosition())) this.ignoredActors.add(actor);
    }

    public removeIgnoredActor(actor: ICollidable): void { this.ignoredActors.delete(actor); }
    public isEnterRising(): boolean { return this.enterRiseTargetZ !== null; }

    public moveSmooth(movement: Vector3) {
        if (!this.isInteractive()) return;

        const arrSaved = moveActorDepth ? arrMoveTemps.map(value => value.clone()) : null;
        try {
            const position = tmpPosition.copy(this.getPosition());
            this.moveWithWallResponse(position, movement);
            this.getPosition().copy(position);
            this.renderManager.getPhysicsManager().updatePawnCollision(this.getParent());
        } finally {
            if (arrSaved) arrMoveTemps.forEach((value, index) => value.copy(arrSaved[index]));
        }
    }

    protected tickPhysics(deltaTime: number) {
        const desired = this.actorState.desired;
        const position = tmpPosition.copy(this.getPosition());

        this.updateBaseMovement(position);
        this.updateIgnoredActors(position);
        if (this.adjustToFloor) {
            this.adjustToFloor = false;
            const teleport = this.teleportLanding;
            this.teleportLanding = false;

            this.physicsManager.farMoveActor(this.getParent(), this.findAdjustmentLocation(position, teleport), false, false, !!this.getBaseActor());
            if (this.getBaseActor()) {
                this.getTransformComponent().updateBaseRelativePosition();
                this.getTransformComponent().updateRelativeLocation();
            }
            position.copy(this.getPosition());
        }

        if (!this.hasStartedPhysics) {
            if (this.getWaterVolume(position)) {
                this.hasStartedPhysics = true;
                this.physicsMode = "swimming";
            } else {
                const floorMovement = tmpMovement.set(0, 0, -SPAWN_FLOOR_PROBE);
                const floorHit = this.findFloor(position, floorMovement, true);

                this.hasStartedPhysics = true;
                this.isGrounded = false;
                this.physicsMode = "falling";

                if (floorHit) {
                    this.getHitNormal(floorHit, tmpNormal);

                    if (tmpNormal.z >= MIN_FLOOR_Z && !this.getWaterVolume(tmpWaterEnd.copy(position).addScaledVector(floorMovement, floorHit.time))) {
                        position.addScaledVector(floorMovement, floorHit.time).addScaledVector(tmpUp, FLOOR_DISTANCE);
                        this.isGrounded = true;
                        this.physicsMode = "walking";
                        this.setBase(floorHit.actor, tmpNormal);
                    }
                }
            }
        }

        if (desired.actor) {
            desired.actor.getWorldPosition(desired.position);
            const controller = this.getParent().getUnrealScriptProperty("Controller") as ScriptHost_T;

            if (controller) {
                const destination = getProperty(controller, "Destination") as Vector3Arr, height = (desired.actor as BaseActor).getCollisionHeight();

                // AController::execPollMoveToward 0x1053522f..0x10535280.
                destination[0] = Math.fround(desired.position.x);
                destination[1] = Math.fround(desired.position.y);
                destination[2] = Math.fround(Math.fround(desired.position.z + height) + (this.physicsMode === "flying" ? height * 0.7 : 0));
                setProperty(controller, "Destination", destination);
                desired.position.set(destination[0], destination[1], destination[2] - this.collisionHeight);
            }
        }

        const distanceX = desired.position.x - position.x;
        const distanceY = desired.position.y - position.y;
        const isThreeDimensional = this.physicsMode === "flying" || this.physicsMode === "swimming";
        const distanceZ = isThreeDimensional ? desired.position.z - position.z : 0;

        if (this.actorState.locomotion && isThreeDimensional && !desired.actor && this.reachedDestination(position, distanceX, distanceY, distanceZ)) { // APawn::moveToward 0x8b80b2
            this.actorState.locomotion = false;
            this.vehicleId = 0;
        }

        this.moveTimer -= deltaTime;
        if (this.hasJumpedOffPawn && this.moveTimer < 0 && this.physicsMode === "walking" && !desired.actor) this.actorState.locomotion = false; // APawn::moveToward C4 0x105e8601, a point below a pawn is never reached

        const maxSpeed = this.getMovementSpeed();
        let willReachDestination = false;

        if (this.actorState.locomotion) {
            const distance = this.acceleration.set(distanceX, distanceY, distanceZ).length();
            willReachDestination = Math.max(0, distance - desired.offset) <= maxSpeed * deltaTime;
            this.acceleration.divideScalar(distance || 1).multiplyScalar(ACCEL_RATE);
        } else {
            this.acceleration.set(0, 0, 0);
        }

        if (desired.faceTarget) {
            desired.faceTarget.getWorldPosition(tmpMovement);
            this.setDesiredHeading(tmpMovement.x - position.x, tmpMovement.y - position.y);
        } else if (this.actorState.locomotion && desired.faceMovement) this.setDesiredHeading(distanceX, distanceY);

        switch (this.physicsMode) {
            case "none": this.velocity.set(0, 0, 0); break;
            case "walking": this.physWalking(position, deltaTime, 0, maxSpeed); break;
            case "falling": this.physFalling(position, deltaTime); break;
            case "swimming": this.physSwimming(position, deltaTime); break;
            case "flying": this.physFlying(position, deltaTime); break;
            case "nMover": this.physNMover(position, deltaTime); break;
            default: throw new Error(`Unknown player physics mode '${this.physicsMode}'.`);
        }

        if (willReachDestination) {
            const dx = desired.position.x - position.x;
            const dy = desired.position.y - position.y;
            const dz = isThreeDimensional ? desired.position.z - position.z : 0;

            if (Math.sqrt(dx * dx + dy * dy + dz * dz) <= desired.offset + 0.01) {
                this.actorState.locomotion = false;
                this.vehicleId = 0;
            }
        }

        this.physicsRotation(deltaTime);

        if (!this.collideActors || this.getParent().isPendingKill() || !position.equals(this.getPosition()) || !position.equals(this.analyticalOrigin)) {
            this.getPosition().copy(position);
            this.renderManager.getPhysicsManager().updatePawnCollision(this.getParent());
        }
        this.updateBaseRelativePosition();
    }

    protected reachedDestination(position: Vector3, x: number, y: number, z: number): boolean { // APawn::ReachedDestination 0x8b08f0, no goal actor
        const parent = this.getParent();

        if (!parent.scriptClassId) return false;

        const vm = this.getComponent<ScriptComponent>("script").getVM(), fullHeight = getProperty(vm.getDefaultObject(parent.scriptClassId), "CollisionHeight") as number;
        const threshold = Math.min(this.collisionRadius, 30), limit = z > 0 ? fullHeight + fullHeight - this.collisionHeight : this.collisionHeight;

        if (x * x + y * y > threshold * threshold) return false;
        if (Math.abs(z) <= limit) return true;
        if (Math.abs(z) > limit + limit) return false;

        const hit = this.castShape(position, tmpDown.set(0, 0, -6), true);

        if (!hit || hit.normal.z >= 0.95 || hit.normal.z < MIN_FLOOR_Z) return false;

        const slope = Math.sqrt(1 / (hit.normal.z * hit.normal.z) - 1);

        if (z < 0 && -z < fullHeight + this.collisionRadius * slope) return true;

        return this.collisionRadius < NAVIGATION_POINT_RADIUS && z < fullHeight + (NAVIGATION_POINT_RADIUS + 15 - this.collisionRadius) * slope;
    }

    protected calcVelocity(position: Vector3, accelDir: Vector3, deltaTime: number, maxSpeed: number) {
        const parent = this.getParent(), controller = parent.getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (controller && (controller as any).isPlayerController && getProperty(controller, "bCameraWalking")) {
            this.calcCameraWalkingVelocity(controller, accelDir, deltaTime, maxSpeed);
            return;
        }

        if (this.acceleration.lengthSq() === 0) {
            this.velocity.set(0, 0, 0);
            return;
        }

        const dx = this.actorState.desired.position.x - position.x;
        const dy = this.actorState.desired.position.y - position.y;
        const dz = this.physicsMode === "flying" || this.physicsMode === "swimming" ? this.actorState.desired.position.z - position.z : 0;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz) - this.actorState.desired.offset;
        const speed = Math.min(maxSpeed, Math.max(0, distance / deltaTime));

        this.velocity.copy(accelDir).multiplyScalar(speed);
    }

    protected calcCameraWalkingVelocity(controller: ScriptHost_T, direction: Vector3, deltaTime: number, speed: number) { // APawn::calcVelocity 0x105ff0e9..0x105ff390.
        const parent = this.getParent();
        const target = getProperty(controller, "MoveTarget") as ScriptHost_T;
        const destination = getProperty(target || controller, target ? "Location" : "Destination") as Vector3Arr;
        const location = parent.getUnrealScriptProperty("Location") as Vector3Arr;
        const dx = Math.fround(destination[0] - location[0]);
        const dy = Math.fround(destination[1] - location[1]);
        const dz = Math.fround(destination[2] - location[2]);
        const distance = Math.fround(Math.sqrt(dx * dx + dy * dy + dz * dz));
        const minimum = parent.getUnrealScriptProperty("fMinAirSpeed") as number;
        const acceleration = parent.getUnrealScriptProperty("fAirSpeedAccel") as number;

        deltaTime = Math.fround(deltaTime);

        const nextMaximum = Math.fround((parent.getUnrealScriptProperty("fMaxAirSpeed") as number) + deltaTime * (parent.getUnrealScriptProperty("fMaxAirSpeedIncRate") as number));
        const maximum = nextMaximum < minimum ? minimum : Math.min(1000, nextMaximum);
        const mode = parent.getUnrealScriptProperty("CameraWalkingAccelMode") as number;
        const braking = mode !== 2 && speed / acceleration * speed * 0.5 >= distance;

        parent.setUnrealScriptProperty("fMaxAirSpeed", maximum);
        if (mode === 2) speed = maximum;
        else {
            speed = Math.fround((parent.getUnrealScriptProperty("AirSpeed") as number) + deltaTime * acceleration * (braking ? -1 : 1));
            speed = braking ? Math.max(0, speed) : Math.min(maximum, speed);
        }
        parent.setUnrealScriptProperty("AirSpeed", speed);
        this.velocity.set(Math.fround(direction.x * speed), Math.fround(direction.y * speed), Math.fround(direction.z * speed));
        if ((mode === 2 || braking) && deltaTime > 0 && Math.fround(this.velocity.length()) * deltaTime > distance)
            this.velocity.set(Math.fround(dx / deltaTime), Math.fround(dy / deltaTime), Math.fround(dz / deltaTime));
    }

    protected updateBaseMovement(position: Vector3) {
        const transform = this.getTransformComponent();
        const base = transform.getBase() as ICollidable & Object3D;

        if (!base) return;

        base.getWorldPosition(tmpBasePosition);
        base.getWorldQuaternion(tmpBaseQuaternion);

        if (tmpBasePosition.equals(transform.getBasePosition()) && tmpBaseQuaternion.equals(transform.getBaseQuaternion())) return;

        tmpBaseInverseQuaternion.copy(transform.getBaseQuaternion()).invert();
        tmpBaseOffset.copy(position).sub(transform.getBasePosition()).applyQuaternion(tmpBaseInverseQuaternion).applyQuaternion(tmpBaseQuaternion).add(tmpBasePosition);
        tmpMovement.copy(tmpBaseOffset).sub(position);

        const wasIgnored = this.ignoredActors.has(base);

        this.ignoredActors.add(base);
        let hit: CheckResult_T;
        try { hit = this.moveActor(position, tmpMovement, !!(base as Vehicle).isVehicle && !!this.getParent().getUnrealScriptProperty("bGetOnVehicle")); }
        finally { if (!wasIgnored) this.ignoredActors.delete(base); }

        if (hit) {
            this.setBase(null);
            return;
        }

        tmpBaseDeltaQuaternion.copy(tmpBaseQuaternion).multiply(tmpBaseInverseQuaternion);

        const yaw = Math.atan2(
            2 * (tmpBaseDeltaQuaternion.w * tmpBaseDeltaQuaternion.z + tmpBaseDeltaQuaternion.x * tmpBaseDeltaQuaternion.y),
            1 - 2 * (tmpBaseDeltaQuaternion.y * tmpBaseDeltaQuaternion.y + tmpBaseDeltaQuaternion.z * tmpBaseDeltaQuaternion.z)
        );

        this.rotationYaw = (this.rotationYaw + Math.round(yaw * 32768 / Math.PI)) & 65535;
        this.getRotation().set(0, 0, this.rotationYaw * Math.PI / 32768 - HALF_PI);
        transform.updateBaseTransform(tmpBasePosition, tmpBaseQuaternion);
    }

    public setBase(actor: ICollidable | null, floor?: Vector3): void {
        if (floor) this.floor.copy(floor);

        const transform = this.getTransformComponent(), previous = transform.getBase();

        if (previous === actor || !transform.setBase(actor)) return;
        if (actor && actor.getCollisionProfile?.()?.isPawn && !(actor as BaseActor).getUnrealScriptProperty("bCanBeBaseForPawns")) { // Engine.u Pawn.BaseChange
            this.jumpOffPawn();
            return;
        }
        if (this.getParent() !== this.renderManager.player) return;

        const oldVehicle = previous as Vehicle, vehicle = actor as Vehicle;

        if ((!oldVehicle || !oldVehicle.isVehicle) && (!vehicle || !vehicle.isVehicle)) return;

        const network = this.renderManager.getParent().getComponent("network");

        // APawn::SetBase 0x10500b20 sends world center on exit, yaw-relative center on entry.
        tmpVehicleDestination.fromArray(this.getParent().getUnrealScriptProperty("Location") as Vector3Arr);
        if (oldVehicle && oldVehicle.isVehicle) network.requestGetOffVehicle(oldVehicle.getUnrealScriptProperty("L2ServerObjectID") as number, tmpVehicleDestination);
        if (vehicle && vehicle.isVehicle) {
            vehicle.getLocalLocation(tmpVehicleDestination, tmpVehicleDestination);
            network.requestGetOnVehicle(vehicle.getUnrealScriptProperty("L2ServerObjectID") as number, tmpVehicleDestination);
        }
    }

    protected jumpOffPawn(): void { // Engine.u Pawn.JumpOffPawn
        this.velocity.addScaledVector(tmpJumpDirection.randomDirection(), 100 + this.collisionRadius);
        this.velocity.z = 200 + this.collisionHeight;
        this.physicsMode = "falling";
        this.isGrounded = false;
        this.hasJumpedOffPawn = true;
        this.setBase(null);
    }

    protected updateBaseRelativePosition(): void { this.getTransformComponent().updateBaseRelativePosition(); }

    protected physWalking(position: Vector3, deltaTime: number, iterations: number = 0, maxSpeed = this.getMovementSpeed()) {
        this.velocity.z = 0;
        this.acceleration.z = 0;

        tmpAccelDir.copy(this.acceleration);

        if (tmpAccelDir.lengthSq() > 0) tmpAccelDir.normalize();

        this.calcVelocity(position, tmpAccelDir, deltaTime, maxSpeed);
        if (this.isPhysicInit && this.velocity.x === 0 && this.velocity.y === 0 && this.velocity.z === 0) return; // bPhysicInit, APawn::physWalking 0x8d49eb

        tmpDesiredMove.copy(this.velocity);
        tmpDesiredMove.z = 0;
        tmpWalkingStart.copy(position);

        let remainingTime = deltaTime;

        while (remainingTime > 0 && iterations++ < 8) {
            const timeTick = (this.getParent() as any).isPlayer && remainingTime > 0.05 ? Math.min(0.05, remainingTime * 0.5) : remainingTime;

            remainingTime -= timeTick;
            tmpMovement.copy(tmpDesiredMove).multiplyScalar(timeTick);
            tmpWalkingSubStart.copy(position);

            const deltaX = tmpMovement.x;
            const deltaY = tmpMovement.y;
            const desiredDistance = tmpMovement.length();

            if (desiredDistance > 0) {
                if (!this.moveWalking(position, tmpMovement)) return;

                if ((this.physicsMode as PhysicsMode_T) !== "falling" && this.isWaterVolume("HeadVolume")) { // APawn::physWalking 0x8d5305
                    this.physicsMode = "swimming";
                    this.startSwimming(position, tmpWalkingSubStart, tmpOldVelocity.copy(this.velocity), timeTick, remainingTime, iterations);
                    return;
                }
            } else remainingTime = 0;

            const floorMovement = tmpMovement.set(0, 0, -FLOOR_CHECK_DISTANCE);
            let floorHit = this.castShape(position, floorMovement), slide = false;

            if (floorHit && floorHit.normal.z < MIN_FLOOR_Z) {
                const dot = deltaX * floorHit.normal.x + deltaY * floorHit.normal.y;
                const support = this.getStepSupport(position, floorMovement, floorHit, dot);
                slide = dot < 0;

                if (support) {
                    const distance = support.time * FLOOR_CHECK_DISTANCE, onBase = support.actor === this.getBaseActor();

                    if (onBase && distance <= MAX_FLOOR_DISTANCE)
                        floorHit = support;
                    else if (onBase && !slide && floorHit.normal.z > 0 && distance <= MAX_STEP_HEIGHT && distance - (position.z - tmpWalkingSubStart.z) <= MAX_FLOOR_DISTANCE)
                        slide = true; // A glancing step lifted the cylinder off its floor onto a second steep face.
                    else if (dot !== 0 && this.hasStepFloor(position, floorHit, distance, tmpDesiredMove, slide ? null : support.actor))
                        floorHit = support;
                }
            }

            if (floorHit) {
                this.getHitNormal(floorHit, tmpNormal);

                if (tmpNormal.z >= MIN_FLOOR_Z) {
                    const floorDistance = floorHit.time * FLOOR_CHECK_DISTANCE;

                    if (floorDistance > MAX_FLOOR_DISTANCE)
                        this.moveSwept(position, tmpDown.set(0, 0, -(floorDistance - FLOOR_DISTANCE)));
                    else if (floorDistance < MIN_FLOOR_DISTANCE)
                        this.moveSwept(position, tmpStepUp.set(0, 0, FLOOR_DISTANCE - floorDistance)); // APawn::physWalking 0x8d5482 has no lower bound
                    else if (floorDistance >= MIN_FLOOR_DISTANCE && floorHit.actor === this.getBaseActor())
                        this.isPhysicInit = true; // APawn::physWalking 0x8d554d

                    if ((this.physicsMode as PhysicsMode_T) !== "falling") this.setBase(floorHit.actor, tmpNormal);

                    if ((this.physicsMode as PhysicsMode_T) === "swimming") { // APawn::physWalking 0x8d5554, 0x8d570b
                        this.startSwimming(position, tmpWalkingSubStart, tmpOldVelocity.copy(this.velocity), timeTick, remainingTime, iterations);
                        return;
                    }

                    continue;
                }

                const steepDistance = floorHit.time * FLOOR_CHECK_DISTANCE;

                if (!slide && floorHit.actor === this.getBaseActor()) { // C4 0x1060547f: lift and rest flag come before the slope test 0x10605583, in a fold the pawn settles
                    if (steepDistance < MIN_FLOOR_DISTANCE)
                        this.moveSwept(position, tmpStepUp.set(0, 0, FLOOR_DISTANCE - steepDistance));
                    else if (steepDistance <= MAX_FLOOR_DISTANCE)
                        this.isPhysicInit = true;
                }

                if (slide) {
                    tmpStepUp.copy(tmpUp).multiplyScalar(MAX_STEP_HEIGHT).addScaledVector(tmpNormal, -MAX_STEP_HEIGHT * tmpNormal.z).multiplyScalar(-1);

                    const slopeHit = this.moveSwept(position, tmpStepUp);

                    if (slopeHit) {
                        this.getHitNormal(slopeHit, tmpNormal);

                        if (tmpNormal.z >= MIN_FLOOR_Z) {
                            this.setBase(slopeHit.actor, tmpNormal);
                            continue;
                        }
                    }
                }
            }

            const actualX = position.x - tmpWalkingSubStart.x;
            const actualY = position.y - tmpWalkingSubStart.y;
            const actualDistance = Math.sqrt(actualX * actualX + actualY * actualY);

            if (desiredDistance > 0) remainingTime += timeTick * (1 - Math.min(1, actualDistance / desiredDistance));

            if (!(this.getBaseActor() as Vehicle)?.isVehicle || !this.getParent().getUnrealScriptProperty("bGetOnVehicle"))
                this.setBase(null);
            this.isGrounded = false;
            this.physicsMode = "falling";
            this.velocity.z = 0;
            this.physFalling(position, remainingTime, iterations);
            return;
        }

        position.set(Math.fround(position.x), Math.fround(position.y), Math.fround(position.z)); // AActor.Location is a float vector, smaller pushes against a wall are lost
        this.velocity.copy(position).sub(tmpWalkingStart).multiplyScalar(1 / deltaTime);
        this.velocity.z = 0;
    }

    protected getStepSupport(position: Vector3, movement: Vector3, hit: CheckResult_T, dot: number): CheckResult_T | null {
        const base = this.getBaseActor();

        if (!base || (hit.actor === base && (dot <= 0 || hit.normal.z <= 0))) return null;

        const support = this.traceExtent(position, movement, 0, this.collisionHeight);

        if (!support || support.normal.z < MIN_FLOOR_Z || support.actor === hit.actor) return null;

        return support.actor === base || hit.actor === base ? support : null;
    }

    protected hasStepFloor(position: Vector3, hit: CheckResult_T, distance: number, direction: Vector3, stepDown: ICollidable = null): boolean {
        if (hit.normal.z <= 0 || distance > MAX_STEP_HEIGHT) return false;

        // A probe across the face normal can find a tread off to the side of the actual path.
        tmpLedgeDir.copy(direction).normalize().multiplyScalar(LEDGE_PROBE);
        tmpLedgeEnd.copy(position);
        if (!stepDown) tmpLedgeEnd.z += MAX_STEP_HEIGHT - distance;

        if (this.castShape(tmpLedgeEnd, tmpLedgeDir)) return false;

        const floor = this.castShape(tmpLedgeEnd.add(tmpLedgeDir), tmpLedgeDrop.set(0, 0, -MAX_STEP_HEIGHT));

        return !!floor && floor.actor === (stepDown || hit.actor) && floor.time > 0 && floor.normal.z >= MIN_FLOOR_Z;
    }

    protected moveWalking(position: Vector3, movement: Vector3): boolean {
        const hit = this.moveActor(position, movement);

        if (!hit) return true;
        if (hit.actor?.bImmediatelyStop && this.getParent() === this.renderManager.player) { // APawn::physWalking C4 0x106050c5
            this.stopBlockedPlayer();
            return false;
        }

        tmpDesiredDirection.copy(movement);

        if (tmpDesiredDirection.lengthSq() > 0) tmpDesiredDirection.normalize();

        tmpRemaining.copy(movement).multiplyScalar(1 - hit.time);
        this.stepUp(position, tmpDesiredDirection, tmpRemaining, hit);
        return true;
    }

    protected stopBlockedPlayer(): void {
        this.renderManager.getParent().getComponent("network").cannotMoveAnymore();
        this.stopPlayerMove();
    }

    protected moveSwept(position: Vector3, movement: Vector3): CheckResult_T | null {
        return this.moveActor(position, movement);
    }

    protected traceExtent(start: Vector3, movement: Vector3, radius: number, height: number): CheckResult_T | null {
        const query = this.collisionQuery;

        query.location = tmpBodyPosition.copy(start).addScaledVector(tmpUp, this.collisionHeight);
        query.delta = movement;
        query.extent = tmpTraceExtent.set(radius, radius, height);
        query.sourceCollider = this.collider;
        query.sourceBody = this.rigidbody;
        query.sourceActor = this.getParent();
        query.sourceIsPlayer = !!(this.getParent() as any).isPlayer;
        query.sourceProfile = this.collisionProfile;
        query.ignoredActors = this.ignoredActors;
        query.ignoreBases = false;
        query.ignorePawns = !query.sourceIsPlayer;
        query.zeroExtent = false;

        return this.physicsManager.singleLineCheck(query);
    }

    // APawn::CheckForLedges 0x8ca7f0; StopAtLedge is false and WantsLedgeCheck had zero hits over 5111 ticks.
    protected checkForLedges(position: Vector3, accelDir: Vector3, movement: Vector3) {
        const radius = this.collisionRadius;
        const height = this.collisionHeight;

        if (!this.traceExtent(position, tmpLedgeDelta.set(0, 0, -LEDGE_PROBE), radius, height)) return;

        const distance = movement.length();

        tmpLedgeEnd.copy(position).add(movement).addScaledVector(accelDir, radius);

        if (this.traceExtent(position, tmpLedgeDelta.copy(tmpLedgeEnd).sub(position), 0, 0)) return;

        const dropDistance = Math.max(MAX_STEP_HEIGHT, distance + radius) + height + LEDGE_PROBE;
        const dropHit = this.traceExtent(tmpLedgeEnd, tmpLedgeDelta.set(0, 0, -dropDistance), 0, 0);

        tmpLedgeEnd.copy(position).add(movement);

        if (dropHit && dropHit.normal.z >= MIN_FLOOR_Z) {
            const slope = Math.min(MAX_STEP_HEIGHT, (distance + radius) * Math.sqrt(1 - dropHit.normal.z * dropHit.normal.z) / dropHit.normal.z);

            if (height + LEDGE_PROBE + slope >= dropDistance * dropHit.time) return;
        }

        if (this.traceExtent(position, tmpLedgeDelta.copy(tmpLedgeEnd).sub(position), radius, height)) return;

        const floorHit = this.traceExtent(tmpLedgeEnd, tmpLedgeDelta.set(0, 0, -LEDGE_DROP), radius, height);

        if (floorHit && floorHit.normal.z >= MIN_FLOOR_Z) return;

        tmpLedgeDir.copy(tmpLedgeEnd).sub(position);

        if (tmpLedgeDir.lengthSq() > 0) tmpLedgeDir.normalize();

        tmpLedgeSide.set(tmpLedgeDir.y, -tmpLedgeDir.x, 0).multiplyScalar(distance);

        if (this.findLedgeDetour(position, tmpLedgeEnd, tmpLedgeSide, movement, distance)) return;

        tmpLedgeSide.multiplyScalar(-1);
        this.findLedgeDetour(position, tmpLedgeEnd, tmpLedgeSide, movement, distance);
    }

    protected findLedgeDetour(position: Vector3, ledgeEnd: Vector3, side: Vector3, movement: Vector3, distance: number): boolean {
        const radius = this.collisionRadius;
        const height = this.collisionHeight;

        if (this.traceExtent(ledgeEnd, side, radius, height)) return false;

        tmpLedgeDelta.copy(ledgeEnd).add(side);

        const floorHit = this.traceExtent(tmpLedgeDelta, tmpLedgeDrop.set(0, 0, -LEDGE_DROP), radius, height);

        if (!floorHit || floorHit.normal.z < MIN_FLOOR_Z) return false;

        movement.copy(tmpLedgeDelta).sub(position);

        if (movement.lengthSq() > 0) movement.normalize();

        movement.multiplyScalar(distance);

        return true;
    }

    // APawn::stepUp (0x8cf640) is void; the step only counts when the lifted move is clear (0x8cf859)
    protected stepUp(position: Vector3, desiredDir: Vector3, movement: Vector3, hit: CheckResult_T | null) {
        if (hit) this.getHitNormal(hit, tmpStepNormal);
        else tmpStepNormal.set(0, 0, 0);

        let current: CheckResult_T | null = hit, isSteppedUp = false;

        if (Math.abs(tmpStepNormal.z) < MAX_STEP_SIDE_Z || tmpStepNormal.z >= MIN_FLOOR_Z) {
            this.moveActor(position, tmpStepUp.set(0, 0, MAX_STEP_HEIGHT));

            current = this.moveActor(position, movement);
            isSteppedUp = true;
        } else if (this.physicsMode !== "walking") {
            tmpStepRemaining.set(movement.x, movement.y, movement.z + movement.length() * tmpStepNormal.z);
            current = this.moveActor(position, tmpStepRemaining);
        }

        if (!current) {
            this.moveActor(position, tmpDown.set(0, 0, -MAX_STEP_HEIGHT));
            return;
        }

        if (isSteppedUp) this.hitWallNotify(current.actor); // APawn::stepUp 0x8cf894

        this.getHitNormal(current, tmpNormal);

        if (Math.abs(tmpNormal.z) < MAX_STEP_SIDE_Z && movement.lengthSq() * current.time > STEP_RECURSE_DIST_SQ) {
            current = this.moveActor(position, tmpDown.set(0, 0, -MAX_STEP_HEIGHT));
            tmpStepRemaining.copy(movement).multiplyScalar(1 - (current ? current.time : 1));
            this.stepUp(position, desiredDir, tmpStepRemaining, current);
            return;
        }

        this.processHitWall(current.normal, current.actor);
        position.copy(this.getPosition());
        if (this.physicsMode === "falling") return;

        this.getHitNormal(current, tmpNormal);
        tmpStepNormal.copy(tmpNormal);
        tmpStepNormal.z = 0;

        if (tmpStepNormal.lengthSq() > 0) tmpStepNormal.normalize();

        tmpStepRemaining.copy(movement).addScaledVector(tmpStepNormal, -movement.dot(tmpStepNormal)).multiplyScalar(1 - current.time);

        if (tmpStepRemaining.dot(desiredDir) >= 0) {
            const slideHit = this.moveActor(position, tmpStepRemaining);

            if (slideHit) {
                this.processHitWall(slideHit.normal, slideHit.actor);
                position.copy(this.getPosition());
                if ((this.physicsMode as PhysicsMode_T) === "falling") return;

                this.getHitNormal(slideHit, tmpNormal);
                twoWallAdjust(desiredDir, tmpStepRemaining, tmpNormal, tmpStepNormal, slideHit.time);
                const isCornered = isSteppedUp && tmpStepRemaining.length() < CORNER_SLIDE && this.getParent() === this.renderManager.player;

                this.moveActor(position, tmpStepRemaining);
                if (isCornered) { // APawn::stepUp C4 0x105ffc5d, no step down: the pawn drops back from the step height
                    tmpStopVelocity.copy(this.velocity);
                    this.stopBlockedPlayer();
                    this.velocity.copy(tmpStopVelocity); // AController::StopMove C4 0x1053b4a0 clears the acceleration only
                    return;
                }
            }
        }

        this.moveActor(position, tmpDown.set(0, 0, -MAX_STEP_HEIGHT));
    }

    protected hitWallNotify(actor: ICollidable) { // ALineagePlayerController::HitWallNotify 0x8049d0
        const network = this.renderManager.getParent().getComponent("network");

        if (this.getParent() !== this.renderManager.player || !network.isInWorld() || !this.actorState.locomotion || actor === this.actorState.desired.actor) return;

        network.cannotMoveAnymore(true);
    }

    protected processHitWall(normal: Vector3, actor: ICollidable): void {
        if (!actor) return;

        const parent = this.getParent(), script = this.getComponent<ScriptComponent>("script"), vm = script.getVM();
        const target = getScriptActor(actor);
        if (target.scriptClassId && vm.invokeNative(parent, target, NativeFunctionIndex_T.IsA, "IsA", ["Pawn"])) return;

        let controller = parent.getUnrealScriptProperty("Controller") as ScriptHost_T;
        const hitNormal = normal.toArray() as Vector3Arr;

        // APawn::processHitWall 0x8d01b0..0x8d04de.
        moveActorDepth++;
        try {
            if (!parent.getUnrealScriptProperty("bDirectHitWall") && controller) {
                if (this.acceleration.lengthSq() === 0) return;

                const destination = getProperty(controller, "Destination") as Vector3Arr, location = parent.getUnrealScriptProperty("Location") as Vector3Arr;
                let x = destination[0] - location[0], y = destination[1] - location[1], z = destination[2] - location[2];
                let square = x * x + y * y + z * z;
                let length = Math.sqrt(square);
                if (square >= 1e-8) {
                    x /= length;
                    y /= length;
                    z /= length;
                }
                else x = y = z = 0;

                if (this.physicsMode === "walking") {
                    hitNormal[2] = z = 0;
                    square = hitNormal[0] * hitNormal[0] + hitNormal[1] * hitNormal[1];
                    length = Math.sqrt(square);
                    if (square >= 1e-8) {
                        hitNormal[0] /= length;
                        hitNormal[1] /= length;
                    }
                    else hitNormal[0] = hitNormal[1] = 0;
                    square = x * x + y * y;
                    length = Math.sqrt(square);
                    if (square >= 1e-8) {
                        x /= length;
                        y /= length;
                    }
                    else x = y = 0;
                }

                if (x * hitNormal[0] + y * hitNormal[1] + z * hitNormal[2] > (getProperty(controller, "MinHitWall") as number)) return;
                if (vm.call(controller, "NotifyHitWall", [hitNormal.slice(), target])) return;

                if (this.physicsMode !== "falling") {
                    controller = parent.getUnrealScriptProperty("Controller") as ScriptHost_T;
                    const tryCrouch = this.physicsMode === "walking" &&
                        parent.getUnrealScriptProperty("bCanCrouch") &&
                        !parent.getUnrealScriptProperty("bIsCrouched") &&
                        !(controller && vm.invokeNative(parent, controller, NativeFunctionIndex_T.IsA, "IsA", ["PlayerController"]));
                    if (tryCrouch) {
                        tmpCrouchStart.fromArray(parent.getUnrealScriptProperty("Location") as Vector3Arr);
                        tmpCrouchEnd.set(tmpCrouchStart.x + this.collisionRadius * x, tmpCrouchStart.y + this.collisionRadius * y, tmpCrouchStart.z + this.collisionRadius * z);
                        if (this.canCrouchWalk(tmpCrouchStart, tmpCrouchEnd)) return;
                    }

                    this.moveActor(this.getPosition(), tmpDown.set(0, 0, -MAX_STEP_HEIGHT));
                    if (tryCrouch) {
                        tmpCrouchStart.fromArray(parent.getUnrealScriptProperty("Location") as Vector3Arr);
                        tmpCrouchEnd.set(tmpCrouchStart.x + this.collisionRadius * x, tmpCrouchStart.y + this.collisionRadius * y, tmpCrouchStart.z + this.collisionRadius * z);
                        if (this.canCrouchWalk(tmpCrouchStart, tmpCrouchEnd)) return;
                    }

                    controller = parent.getUnrealScriptProperty("Controller") as ScriptHost_T;
                    if (controller && vm.invokeNative(parent, controller, NativeFunctionIndex_T.IsA, "IsA", ["AIController"])) {
                        debugger;
                        throw new Error(`AI controller wall adjustment is not implemented for '${parent.name}'.`);
                    }
                }
            }

            script.call("HitWall", [hitNormal, target]);
        } finally { moveActorDepth--; }
    }

    protected canCrouchWalk(start: Vector3, end: Vector3): boolean {
        const parent = this.getParent();
        if (!parent.getUnrealScriptProperty("bCanCrouch")) return false;

        const height = parent.getUnrealScriptProperty("CrouchHeight") as number, radius = parent.getUnrealScriptProperty("CrouchRadius") as number;
        const query = this.crouchQuery;
        tmpCrouchLocation.copy(start).setZ(start.z + height - this.collisionHeight);
        tmpCrouchDelta.subVectors(end, start);
        tmpCrouchExtent.set(0, 0, 0);
        query.sourceActor = parent;
        query.sourceProfile = this.collisionProfile;
        query.sourceCollider = this.collider;
        query.sourceBody = this.rigidbody;
        query.sourceIsPlayer = !!(parent as any).isPlayer;
        query.zeroExtent = true;

        // APawn::CanCrouchWalk 0x8cbca0..0x8cbeb1.
        const pointHit = this.physicsManager.singleLineCheck(query);
        if (pointHit && pointHit.actor) return false;

        tmpCrouchExtent.set(radius, radius, height);
        query.zeroExtent = false;
        const hit = this.physicsManager.singleLineCheck(query);
        if (hit && hit.time !== 1) return false;

        parent.setUnrealScriptProperty("bWantsToCrouch", true);
        parent.setUnrealScriptProperty("bTryToUncrouch", true);
        parent.setUnrealScriptProperty("UncrouchTime", 0.5);
        return true;
    }

    protected physFalling(position: Vector3, deltaTime: number, iterations: number = 0) {
        if (deltaTime < 0.0003 || iterations > 7) return;

        if (!(this.getBaseActor() as Vehicle)?.isVehicle || !this.getParent().getUnrealScriptProperty("bGetOnVehicle"))
            this.setBase(null);
        const volume = this.getParent().getUnrealScriptProperty("PhysicsVolume") as unknown as PhysicsVolume;
        const gravityZ = (volume.getUnrealScriptProperty("Gravity") as Vector3Arr)[2];
        const terminalVelocity = volume.getUnrealScriptProperty("TerminalVelocity") as number;

        tmpOldVelocity.copy(this.velocity);
        this.velocity.z = Math.max(-terminalVelocity, this.velocity.z + gravityZ * deltaTime);
        tmpMovement.addVectors(tmpOldVelocity, this.velocity).multiplyScalar(0.5 * deltaTime);

        if (tmpMovement.z < 0 && this.isWaterVolume("PhysicsVolume") && !this.isWaterVolume("HeadVolume")) {
            tmpWaterPosition.copy(position).addScaledVector(tmpUp, this.collisionHeight + WATERLINE_DEPTH);
            tmpWaterEnd.addVectors(tmpWaterPosition, tmpMovement);

            const time = findVolumeTransition(tmpWaterPosition, tmpWaterEnd, volume.bsp, false);

            if (time < 1) {
                const fraction = Math.min(1, time + 0.01 / -tmpMovement.z);
                tmpMovement.multiplyScalar(fraction);
                deltaTime *= fraction;
            }
        }

        const start = tmpSwimStart.copy(position);
        const hit = this.moveActor(position, tmpMovement);

        // APawn::physFalling 0x8d91ec tests the body, but startSwimming 0x8d7b44 sends a dry head back to walking.
        if (this.checkStartSwimming(position, start, deltaTime, hit ? deltaTime * (1 - hit.time) : 0, iterations + 1)) return;
        if (!hit) return;

        this.getHitNormal(hit, tmpNormal);

        if (tmpNormal.z >= MIN_FLOOR_Z) {
            this.processLanded(position, hit, deltaTime * (1 - hit.time), iterations);
            return;
        }

        tmpStepNormal.copy(tmpNormal);
        tmpRemaining.copy(tmpMovement).multiplyScalar(1 - hit.time).addScaledVector(tmpNormal, -tmpRemaining.dot(tmpNormal));

        const secondHit = this.moveSwept(position, tmpRemaining);

        if (secondHit) {
            this.getHitNormal(secondHit, tmpNormal);
            if (tmpNormal.z >= MIN_FLOOR_Z) { // APawn::physFalling 0x106095a1 -> 0x106096ed
                this.processLanded(position, secondHit, 0, iterations);
                return;
            }

            twoWallAdjust(tmpMovement, tmpRemaining, tmpNormal, tmpStepNormal, secondHit.time);
            const thirdHit = this.moveSwept(position, tmpRemaining);

            if (thirdHit && thirdHit.normal.z >= MIN_FLOOR_Z) {
                this.processLanded(position, thirdHit, 0, iterations);
                return;
            }
        }

        if (this.checkStartSwimming(position, start, deltaTime, 0, iterations + 1)) return;

        this.velocity.copy(position).sub(start).multiplyScalar(1 / deltaTime);

        if (this.velocity.z < tmpOldVelocity.z || tmpOldVelocity.z >= 0) this.velocity.z = Math.max(-terminalVelocity, 2 * this.velocity.z - tmpOldVelocity.z); // APawn::physFalling 0x106098f0: the average becomes the end speed
    }

    protected processLanded(position: Vector3, hit: CheckResult_T, remainingTime: number, iterations: number) {
        this.velocity.z = 0;
        this.isGrounded = true;
        this.physicsMode = "walking";
        this.setBase(hit.actor, hit.normal);

        this.startNewPhysics(position, remainingTime, iterations);
    }

    protected physSwimming(position: Vector3, deltaTime: number, iterations: number = 0) { // APawn::physSwimming 0x8d6a20
        if (deltaTime < 0.0003 || iterations > 7) return;

        const parent = this.getParent(), body = parent.getUnrealScriptProperty("PhysicsVolume") as unknown as PhysicsVolume;

        iterations++;
        this.setBase(null);
        this.isGrounded = false;
        tmpSwimStart.copy(position);
        tmpAccelDir.copy(this.acceleration);

        if (tmpAccelDir.lengthSq() > 0) tmpAccelDir.normalize();

        this.calcVelocity(position, tmpAccelDir, deltaTime, this.getMovementSpeed());
        tmpVelocityDelta.fromArray(body.getUnrealScriptProperty("ZoneVelocity") as Vector3Arr);

        if (!(parent as any).isPlayer && tmpVelocityDelta.lengthSq() <= 90000) tmpVelocityDelta.set(0, 0, 0);
        else tmpVelocityDelta.multiplyScalar(25 * deltaTime);

        tmpMovement.copy(this.velocity).add(tmpVelocityDelta).multiplyScalar(deltaTime);
        tmpSwimDelta.copy(tmpMovement);

        let remainingTime = deltaTime * this.swim(position, tmpMovement);

        if (!tmpMovement.equals(tmpSwimDelta)) this.velocity.copy(tmpMovement).multiplyScalar(1 / deltaTime).sub(tmpVelocityDelta);

        if (swimHit) {
            const hit = swimHit;

            this.getHitNormal(hit, tmpOldHitNormal);
            this.floor.copy(tmpOldHitNormal);
            tmpGravityDirection.set(0, 0, (body.getUnrealScriptProperty("Gravity") as Vector3Arr)[2] > 0 ? 1 : -1);
            tmpDesiredDirection.copy(tmpMovement);
            tmpVelocityDirection.copy(this.velocity);

            if (tmpDesiredDirection.lengthSq() > 0) tmpDesiredDirection.normalize();
            if (tmpVelocityDirection.lengthSq() > 0) tmpVelocityDirection.normalize();

            const gravityVelocityDot = tmpGravityDirection.dot(tmpVelocityDirection);

            if (Math.abs(tmpOldHitNormal.z) < 0.2 && gravityVelocityDot < 0.5 && gravityVelocityDot > -0.2) {
                const stepZ = position.z;

                this.stepUp(position, tmpDesiredDirection, tmpRemaining.copy(tmpMovement).multiplyScalar(1 - hit.time), hit);
                tmpSwimStart.z += position.z - stepZ;
            } else {
                this.processHitWall(hit.normal, hit.actor);
                position.copy(this.getPosition());
                tmpRemaining.copy(tmpMovement).addScaledVector(tmpOldHitNormal, -tmpMovement.dot(tmpOldHitNormal)).multiplyScalar(1 - hit.time);

                if (tmpRemaining.dot(tmpMovement) >= 0) {
                    remainingTime *= this.swim(position, tmpRemaining) * (1 - (swimHit ? swimHit.time : 1));

                    if (swimHit) {
                        this.processHitWall(swimHit.normal, swimHit.actor);
                        position.copy(this.getPosition());
                        this.getHitNormal(swimHit, tmpNormal);
                        twoWallAdjust(tmpDesiredDirection, tmpRemaining, tmpNormal, tmpOldHitNormal, swimHit.time);
                        remainingTime *= this.swim(position, tmpRemaining) * (1 - (swimHit ? swimHit.time : 1));
                    }
                }
            }
        } else this.floor.set(0, 0, 1);

        this.updateBubbles(deltaTime);

        if (remainingTime < deltaTime) {
            const velocityZ = this.velocity.z;

            this.velocity.copy(position).sub(tmpSwimStart).multiplyScalar(1 / (deltaTime - remainingTime));

            if (!(parent.getUnrealScriptProperty("PhysicsVolume") as unknown as PhysicsVolume).getUnrealScriptProperty("bWaterVolume")) this.velocity.z = velocityZ;
        }

        if (!this.isWaterVolume("HeadVolume")) {
            if ((this.physicsMode as PhysicsMode_T) === "swimming") {
                this.physicsMode = "walking";
                this.floor.set(0, 0, 1);
            }

            if (this.velocity.z < 160 && this.velocity.z > 0)
                this.velocity.z = 40 + Math.sqrt(this.velocity.x * this.velocity.x + this.velocity.y * this.velocity.y) * 0.4;
        }

        if ((this.physicsMode as PhysicsMode_T) !== "swimming") this.startNewPhysics(position, remainingTime, iterations);
    }

    @minChronicle("C2")
    protected updateBubbles(deltaTime: number) { // APawn::UpdateBubbles 0x8c2a00
        const parent = this.getParent(), mesh = this.getComponent<AnimationComponent>("animation").getMeshes().find(mesh => (mesh as any).isLitSkinnedMesh) as LitSkinnedMesh;

        if (!mesh || parent.getUnrealScriptProperty("bSwimAfloat") || !isInShadowRange(parent.position, this.renderManager.player.position) || deltaTime / (deltaTime + BUBBLE_INTERVAL) <= Math.random()) return;

        const asset = this.renderManager.getParent().getComponent("asset"), bone = Math.trunc(Math.random() * (mesh.skeleton.bones.length - 1)), bubble = asset.createEffect("LineageEffect.e_u061_bubble");

        this.renderManager.addTransientEffect(bubble, parent);
        parent.attachObjectToBone(bubble, bone);

        const controller = parent.getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (bone % 3 || parent.getUnrealScriptProperty("bNpc") || !controller || getProperty(controller, "bDead")) return;

        const alias = mesh.tagAliases.findIndex(name => name.toLowerCase() === "e_bone");

        if (alias < 0 || mesh.tagNames[alias].toLowerCase() === "none") return;

        const breath = asset.createEffect("LineageEffect.e_u061_breath");

        this.renderManager.addTransientEffect(breath, parent);
        parent.attachObjectToBone(breath, mesh.tagNames[alias]);
    }

    protected swim(position: Vector3, delta: Vector3): number { // APawn::Swim 0x8d5fd0
        tmpSwimOrigin.copy(position);
        swimHit = this.moveActor(position, delta);

        const ground = this.castShape(position, tmpDown.set(0, 0, -this.collisionHeight / 3), true);

        this.getParent().setUnrealScriptProperty("bHitGroundInWater", !!ground && ground.normal.z >= MIN_FLOOR_Z);

        if (this.isWaterVolume("HeadVolume")) return 0;

        const end = this.findWaterLine(tmpSwimOrigin, position, tmpWaterLine);

        if (end.equals(position)) return 0;

        tmpWaterDelta.subVectors(end, position);

        const airTime = tmpWaterDelta.dot(tmpWaterEnd.subVectors(position, tmpSwimOrigin)) > 0 ? 0 : tmpWaterDelta.length() / delta.length();

        swimHit = this.moveActor(position, tmpWaterDelta);
        delta.subVectors(end, tmpSwimOrigin);

        return airTime;
    }

    protected findWaterLine(inWater: Vector3, outOfWater: Vector3, target: Vector3): Vector3 { // APawn::findWaterLine 0x8d2920
        target.copy(outOfWater);
        tmpWaterPosition.copy(outOfWater).setZ(outOfWater.z + this.collisionHeight + WATERLINE_DEPTH);
        tmpWaterEnd.copy(inWater).setZ(inWater.z + this.collisionHeight);

        const water = this.physicsManager.physicsVolumeLineCheck(tmpWaterPosition, tmpWaterEnd, this.getParent(), true);

        if (!water || !water.actor.getUnrealScriptProperty("bL2WaterVolume")) return target;

        const waterTime = water.time;
        const query: CollisionQuery_T = { location: tmpWaterPosition, delta: tmpWaterEnd.sub(tmpWaterPosition), extent: tmpTraceExtent.set(0, 0, 0), sourceActor: this.getParent(), sourceProfile: this.collisionProfile, sourceCollider: this.collider, sourceBody: this.rigidbody, sourceIsPlayer: true, onlyWorldGeometry: true, ignorePawns: true };
        const world = this.physicsManager.singleLineCheck(query);

        if (world && world.time < waterTime) return target;

        target.z = Math.min(inWater.z, outOfWater.z);

        return target;
    }

    protected startSwimming(position: Vector3, oldLocation: Vector3, oldVelocity: Vector3, timeTick: number, remainingTime: number, iterations: number) { // APawn::startSwimming 0x8d78b0
        const parent = this.getParent(), terminalVelocity = (parent.getUnrealScriptProperty("PhysicsVolume") as unknown as PhysicsVolume).getUnrealScriptProperty("TerminalVelocity") as number;

        if (timeTick > 0) this.velocity.copy(position).sub(oldLocation).multiplyScalar(1 / timeTick);

        this.velocity.multiplyScalar(2).sub(oldVelocity);

        if (this.velocity.lengthSq() > terminalVelocity * terminalVelocity) this.velocity.normalize().multiplyScalar(terminalVelocity);

        const end = this.findWaterLine(position, oldLocation, tmpWaterLine);

        if (!end.equals(position)) {
            tmpWaterDelta.subVectors(end, position);
            remainingTime += timeTick * tmpWaterDelta.length() / position.distanceTo(oldLocation);
            this.moveActor(position, tmpWaterDelta);
        }

        if (!this.isWaterVolume("HeadVolume")) {
            this.physicsMode = "walking";
            this.floor.set(0, 0, 1);
            return;
        }

        parent.setUnrealScriptProperty("bHitGroundInWater", false);
        parent.setUnrealScriptProperty("bSwimAfloat", false);

        if (this.velocity.z > -160 && this.velocity.z < 0)
            this.velocity.z = -80 - Math.sqrt(this.velocity.x * this.velocity.x + this.velocity.y * this.velocity.y) * 0.7;

        if (remainingTime > 0.01 && iterations < 8) this.physSwimming(position, remainingTime, iterations);
    }

    protected checkStartSwimming(position: Vector3, oldLocation: Vector3, timeTick: number, remainingTime: number, iterations: number): boolean {
        const parent = this.getParent(), ridePawn = parent.getUnrealScriptProperty("RidePawn") as ScriptHost_T;

        if (!this.isWaterVolume("HeadVolume") || parent.getUnrealScriptProperty("bRide")) return false;
        if (parent.ridePawn && parent.rideType === RideType_T.RD_WYVERN) return false;
        if (ridePawn && getProperty(ridePawn, "bRide") && getProperty(ridePawn, "CurRideType") === RideType_T.RD_WYVERN) return false;

        this.physicsMode = "swimming";
        this.startSwimming(position, oldLocation, tmpOldVelocity, timeTick, remainingTime, iterations);

        return true;
    }

    protected startNewPhysics(position: Vector3, deltaTime: number, iterations: number) { // APawn::startNewPhysics 0x8d63e0
        if (deltaTime < 0.0003 || iterations > 7) return;

        switch (this.physicsMode) {
            case "walking": this.physWalking(position, deltaTime, iterations); break;
            case "falling": this.physFalling(position, deltaTime, iterations); break;
            case "swimming": this.physSwimming(position, deltaTime, iterations); break;
            case "flying": this.physFlying(position, deltaTime); break;
        }
    }

    protected physFlying(position: Vector3, deltaTime: number) {
        this.setBase(null);
        this.isGrounded = false;
        tmpAccelDir.copy(this.acceleration);

        if (tmpAccelDir.lengthSq() > 0) tmpAccelDir.normalize();

        this.calcVelocity(position, tmpAccelDir, deltaTime, this.getMovementSpeed(2));
        tmpSwimStart.copy(position);

        const volume = this.getParent().getUnrealScriptProperty("PhysicsVolume") as unknown as PhysicsVolume;
        const gravityZ = (volume.getUnrealScriptProperty("Gravity") as Vector3Arr)[2];

        tmpVelocityDelta.fromArray(volume.getUnrealScriptProperty("ZoneVelocity") as Vector3Arr);

        if (!(this.getParent() as any).isPlayer && tmpVelocityDelta.lengthSq() <= 90000)
            tmpVelocityDelta.set(0, 0, 0);

        tmpMovement.copy(this.velocity).add(tmpVelocityDelta).multiplyScalar(deltaTime);
        tmpDesiredDirection.copy(tmpMovement);

        if (tmpDesiredDirection.lengthSq() > 0) tmpDesiredDirection.normalize();

        const hit = this.moveSwept(position, tmpMovement);

        if (hit) this.resolveFlyingHit(position, tmpMovement, hit, gravityZ);
        else this.floor.set(0, 0, 1);

        this.velocity.copy(position).sub(tmpSwimStart).multiplyScalar(1 / deltaTime);
    }

    protected resolveFlyingHit(position: Vector3, movement: Vector3, hit: CheckResult_T, gravityZ: number) {
        this.getHitNormal(hit, tmpStepNormal);
        this.floor.copy(tmpStepNormal);
        tmpGravityDirection.set(0, 0, gravityZ > 0 ? 1 : -1);
        tmpVelocityDirection.copy(this.velocity);

        if (tmpVelocityDirection.lengthSq() > 0) tmpVelocityDirection.normalize();

        const gravityVelocityDot = tmpGravityDirection.dot(tmpVelocityDirection);

        if (Math.abs(tmpStepNormal.z) < 0.2 && gravityVelocityDot > -0.2 && gravityVelocityDot < 0.5) {
            tmpRemaining.copy(movement).multiplyScalar(1 - hit.time);
            this.stepUpFlying(position, tmpRemaining, tmpGravityDirection, tmpDesiredDirection);
            return;
        }

        tmpRemaining.copy(movement).addScaledVector(tmpStepNormal, -movement.dot(tmpStepNormal)).multiplyScalar(1 - hit.time);

        if (movement.dot(tmpRemaining) < 0) return;

        const secondHit = this.moveSwept(position, tmpRemaining);

        if (!secondHit) return;

        this.getHitNormal(secondHit, tmpNormal);
        twoWallAdjust(tmpDesiredDirection, tmpRemaining, tmpNormal, tmpStepNormal, secondHit.time);
        this.moveSwept(position, tmpRemaining);
    }

    protected stepUpFlying(position: Vector3, movement: Vector3, gravityDirection: Vector3, desiredDirection: Vector3) {
        this.moveSwept(position, tmpStepUp.copy(gravityDirection).multiplyScalar(-MAX_STEP_HEIGHT));

        const hit = this.moveSwept(position, movement);

        if (hit) {
            this.getHitNormal(hit, tmpStepNormal);
            tmpStepNormal.z = 0;

            if (tmpStepNormal.lengthSq() > 0) {
                tmpStepNormal.normalize();
                tmpStepRemaining.copy(movement).multiplyScalar(1 - hit.time).addScaledVector(tmpStepNormal, -tmpStepRemaining.dot(tmpStepNormal));

                const secondHit = this.moveSwept(position, tmpStepRemaining);

                if (secondHit) {
                    this.getHitNormal(secondHit, tmpNormal);
                    twoWallAdjust(desiredDirection, tmpStepRemaining, tmpNormal, tmpStepNormal, secondHit.time);
                    this.moveSwept(position, tmpStepRemaining);
                }
            }
        }

        this.moveSwept(position, tmpDown.copy(gravityDirection).multiplyScalar(MAX_STEP_HEIGHT));
    }

    protected moveWithWallResponse(position: Vector3, movement: Vector3) {
        const hit = this.moveSwept(position, movement);

        if (!hit) return null;

        this.getHitNormal(hit, tmpStepNormal);
        tmpRemaining.copy(movement).multiplyScalar(1 - hit.time).addScaledVector(tmpStepNormal, -tmpRemaining.dot(tmpStepNormal));

        const secondHit = this.moveSwept(position, tmpRemaining);

        if (!secondHit) return hit;

        this.getHitNormal(secondHit, tmpNormal);
        twoWallAdjust(movement, tmpRemaining, tmpNormal, tmpStepNormal, secondHit.time);
        this.moveSwept(position, tmpRemaining);

        return hit;
    }


    protected getWaterVolume(position: Vector3): IWaterVolumeDecodeInfo | null {
        if (this.hasStartedPhysics && position.equals(this.getPosition()))
            return this.getWaterVolumeData(this.getParent().getUnrealScriptProperty("PhysicsVolume") as unknown as PhysicsVolume);

        tmpWaterPosition.copy(position).addScaledVector(tmpUp, this.collisionHeight);

        return this.getWaterVolumeAt(tmpWaterPosition);
    }

    protected isWaterVolume(name: string): boolean {
        const volume = this.getParent().getUnrealScriptProperty(name) as unknown as PhysicsVolume;

        return !!volume && !!volume.getUnrealScriptProperty("bL2WaterVolume");
    }

    protected getWaterVolumeAt(position: Vector3): IWaterVolumeDecodeInfo | null {
        const owner = this.getParent(), sectors = this.renderManager.getLoadedSectors();
        const main = this.renderManager.getLevel(), ownerLevel = owner.getUnrealScriptProperty("Level");
        const level = main && main.levelInfoActor === ownerLevel ? main : sectors.find(sector => sector.levelInfoActor === ownerLevel);

        if (!level) throw new Error(`Pawn '${owner.name}' has no registered level for water selection.`);

        const selected = this.renderManager.getPhysicsManager().getPhysicsVolume(level, position, owner);

        return this.getWaterVolumeData(selected);
    }

    protected getWaterVolumeData(selected: PhysicsVolume): IWaterVolumeDecodeInfo | null {
        if (!selected || !selected.getUnrealScriptProperty("bL2WaterVolume")) return null;

        const sectors = this.renderManager.getLoadedSectors(), main = this.renderManager.getLevel();
        const info = main && main.waterVolumes.find(volume => volume.uuid === selected.actorUuid);

        if (info) return info;

        for (const sector of sectors) {
            const volume = sector.waterVolumes.find(volume => volume.uuid === selected.actorUuid);

            if (volume) return volume;
        }

        throw new Error(`Water volume '${selected.name}' has no decoded water data.`);
    }

    public moveActor(position: Vector3, movement: Vector3, ignoreCollision: boolean = false): CheckResult_T | null {
        const bodyPosition = tmpBodyPosition.copy(position).addScaledVector(tmpUp, this.collisionHeight);
        const query = this.collisionQuery;

        query.location = bodyPosition;
        query.delta = movement;
        query.extent = tmpStepPosition.set(this.collisionRadius, this.collisionRadius, this.collisionHeight);
        query.sourceCollider = this.collider;
        query.sourceBody = this.rigidbody;
        query.sourceActor = this.getParent();
        query.sourceIsPlayer = !!(this.getParent() as any).isPlayer;
        query.sourceProfile = this.collisionProfile;
        query.ignoredActors = this.ignoredActors;
        query.ignoreBases = false;
        query.ignorePawns = !query.sourceIsPlayer;
        query.zeroExtent = false;
        query.ignoreCollision = ignoreCollision;

        let hit: CheckResult_T;
        moveActorDepth++;
        try {
            this.physicsManager.moveActor(query, this.getParent());
            hit = query.hit;
        }
        finally {
            moveActorDepth--;
            query.ignoreCollision = false;
            query.hit = null;
        }

        position.copy(this.getPosition());

        return hit;
    }

    protected castShape(position: Vector3, movement: Vector3, ignorePawns: boolean = false): CheckResult_T | null {
        const bodyPosition = tmpBodyPosition.copy(position).addScaledVector(tmpUp, this.collisionHeight);
        const query = this.collisionQuery;

        query.location = bodyPosition;
        query.delta = movement;
        query.extent = tmpStepPosition.set(this.collisionRadius, this.collisionRadius, this.collisionHeight);
        query.sourceCollider = this.collider;
        query.sourceBody = this.rigidbody;
        query.sourceActor = this.getParent();
        query.sourceIsPlayer = !!(this.getParent() as any).isPlayer;
        query.sourceProfile = this.collisionProfile;
        query.ignoredActors = this.ignoredActors;
        query.ignoreBases = false;
        query.ignorePawns = !query.sourceIsPlayer || ignorePawns;
        query.zeroExtent = false;

        return this.physicsManager.singleLineCheck(query);
    }

    protected findFloor(position: Vector3, movement: Vector3, ignorePawns: boolean = false): CheckResult_T | null {
        let hit = this.castShape(position, movement, ignorePawns);

        if (hit && hit.normal.z >= MIN_FLOOR_Z) return hit;

        const query = this.collisionQuery;

        query.location = tmpBodyPosition.copy(position).addScaledVector(tmpUp, this.collisionHeight);
        query.delta = movement;
        query.extent = tmpStepPosition.set(0, 0, this.collisionHeight);
        query.sourceCollider = this.collider;
        query.sourceBody = this.rigidbody;
        query.sourceActor = this.getParent();
        query.sourceIsPlayer = !!(this.getParent() as any).isPlayer;
        query.sourceProfile = this.collisionProfile;
        query.ignoredActors = this.ignoredActors;
        query.ignoreBases = false;
        query.ignorePawns = !query.sourceIsPlayer || ignorePawns;
        query.zeroExtent = false;

        hit = this.physicsManager.singleLineCheck(query);

        return hit && hit.normal.z >= MIN_FLOOR_Z ? hit : null;
    }

    protected getHitNormal(hit: CheckResult_T, target: Vector3): Vector3 {
        return target.copy(hit.normal);
    }

    protected setDesiredHeading(x: number, y: number) {
        if (x === 0 && y === 0) return;

        this.desiredRotationYaw = Math.round(Math.atan2(y, x) * 32768 / Math.PI) & 65535;
        this.hasDesiredRotation = true;
    }

    protected updateTurning(deltaTime: number) {
        const parent = this.getParent(), controller = parent.getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (!controller || !parent.getUnrealScriptProperty("bTurning") || getLatentAction(controller) || this.actorState.locomotion || this.findComponent<PawnAttackComponent>("pawnAttack")?.isAttacking()) return;
        const rotation = parent.getUnrealScriptProperty("Rotation") as Vector3Arr;
        const rate = (parent.getUnrealScriptProperty("KayboardRotationRate") as Vector3Arr)[1];
        const direction = parent.getUnrealScriptProperty("TurningDir") as number;
        const delta = direction * rate * Math.fround(deltaTime);
        const desired: Vector3Arr = [rotation[0], Math.trunc(rotation[1] + delta) | 0, rotation[2]];

        // APawn::Tick 0x10595fdc..0x1059606d.
        parent.setUnrealScriptProperty("DesiredRotation", desired);
        this.desiredRotationYaw = desired[1] & 65535;
        this.hasDesiredRotation = true;
        if ((controller as any).isPlayerController) setProperty(controller, "ManuallyCameraYaw", Math.fround((getProperty(controller, "ManuallyCameraYaw") as number) + delta));
    }

    protected physicsRotation(deltaTime: number) {
        if (this.keyboardRotationDirection !== null || this.keyboardRotationYaw !== null) this.updateKeyboardRotation(deltaTime);

        const parent = this.getParent();
        const controller = parent.getUnrealScriptProperty("Controller") as ScriptHost_T;
        if (controller && parent.getUnrealScriptProperty("bTurning") && (getProperty(controller, "bKeyboardMoving") || getProperty(controller, "bKeyboardMovingPermanently"))) {
            this.desiredRotationYaw = (parent.getUnrealScriptProperty("DesiredRotation") as Vector3Arr)[1] & 65535;
            this.hasDesiredRotation = true;
        }
        if (!this.hasDesiredRotation) return;

        this.rotationYaw = fixedTurn(this.rotationYaw, this.desiredRotationYaw, this.getDeltaRate(deltaTime));
        this.getRotation().set(0, 0, this.rotationYaw * Math.PI / 32768 - HALF_PI);

        if (this.rotationYaw === this.desiredRotationYaw) this.hasDesiredRotation = false;
    }

    protected getDeltaRate(deltaTime: number): number {
        const parent = this.getParent();

        return (parent as any).isPlayer ? Math.round((getProperty(parent.getUnrealScriptProperty("Controller") as ScriptHost_T, "EnemyTurnSpeed") as number) * 2 * deltaTime) : Math.trunc((parent.getUnrealScriptProperty("RotationRate") as Vector3Arr)[1] * deltaTime);
    }

    protected updateKeyboardRotation(deltaTime: number) {
        if (this.getParent().getUnrealScriptProperty("bTurning") && this.getParent().getUnrealScriptProperty("Controller")) return;
        if (this.actorState.locomotion || this.findComponent<PawnAttackComponent>("pawnAttack")?.isAttacking()) return;

        const rate = (this.getParent().getUnrealScriptProperty("KayboardRotationRate") as Vector3Arr)[1];
        let yaw = this.keyboardRotationDirection !== null ? this.rotationYaw : signedYaw(this.rotationYaw);

        // APawn::Tick 0x865fc2..0x8661f6: keyboard direction, then server stop-heading correction.
        if (this.keyboardRotationDirection !== null) yaw = Math.trunc(yaw + this.keyboardRotationDirection * rate * deltaTime);
        else if (Math.abs(this.keyboardRotationYaw - yaw) < rate * deltaTime) {
            yaw = this.keyboardRotationYaw;
            this.keyboardRotationYaw = null;
            this.keyboardRotationSpeed = 0;
        } else {
            const difference = this.keyboardRotationYaw - yaw;

            // Bluff's server rate exceeds the keyboard rate; clamp the step to avoid overshooting.
            yaw = Math.trunc(yaw + Math.sign(difference) * Math.min(Math.abs(difference), (this.keyboardRotationSpeed || rate) * deltaTime));
        }

        this.desiredRotationYaw = yaw & 65535;
        this.hasDesiredRotation = true;
    }

    public checkAnimationState(deltaTime: number) {
        // APawn::UpdateMovementAnimation 0x8bbfdf..0x8bc0f2; OldRotYaw writer 0x8bc5ed.
        const yawChange = this.rotationYaw - this.oldRotationYaw;
        const isTurning = Math.abs(deltaTime === 0 ? yawChange : yawChange / (deltaTime * 1000)) > 1;

        this.oldRotationYaw = this.rotationYaw;

        if (this.actorState.state === "dying") return;

        const parent = this.getParent(), level = parent.getUnrealScriptProperty("Level") as ScriptHost_T, isMoving = this.velocity.lengthSq() > 0;

        let isStanding = false;

        if (parent.scriptClassId && (!level || getProperty(level, "NetMode") !== ENetMode_T.NM_DedicatedServer)) {
            const controller = parent.getUnrealScriptProperty("Controller") as ScriptHost_T;
            const arrReservedMovePoint = controller && getProperty(controller, "ReservedMovePoint") as ScriptValue_T[];

            isStanding = !!controller && !(arrReservedMovePoint && arrReservedMovePoint.length) && !getProperty(controller, "ReservedMoveActor") && !isMoving;
            if (isStanding)
                parent.setUnrealScriptProperty("MoveTimer", 0);
            else if (this.physicsMode !== "falling" && this.physicsMode !== "nMover" && (this.physicsMode !== "swimming" || parent.getUnrealScriptProperty("bHitGroundInWater")))
                parent.setUnrealScriptProperty("MoveTimer", Math.fround((parent.getUnrealScriptProperty("MoveTimer") as number) + Math.fround(deltaTime)));
        }

        if (this.getParent().scriptClassId && this.getParent().getUnrealScriptProperty("bUpdateMovementAnim")) return;

        const action = this.getParent().getAnimationAction();

        if (!this.actorState.locomotion && (action && action.loop === LoopOnce || this.findComponent<PawnAttackComponent>("pawnAttack")?.isAttacking())) return;

        const useSwimmingAnimation = this.physicsMode === "swimming" && !parent.getUnrealScriptProperty("bHitGroundInWater");

        const state: PawnMovementState_T = !this.hasStartedPhysics ?
            "idle" :
            this.physicsMode === "falling" && !isStanding || this.physicsMode === "nMover" ? // a fall without speed shows the wait clip, C4 0x105ebddf
                "falling" :
                useSwimmingAnimation ? isMoving ? "swimming" : "swimmingIdle" : isMoving ? this.isRunMovement() ? "running" : "walking" : isTurning && this.getParent().scriptClassId ? "turning" : "idle";

        if (state === this.actorState.state && this.getComponent<AnimationComponent>("animation").isPlayingMovement(state)) return;

        this.actorState.state = state;
        this.getParent().playMovementAnimation(state);
    }

    public goTo(position: Vector3, offset: number = 0) {
        // console.log(`[actor] goTo from=(${this.getPosition().x}, ${this.getPosition().y}, ${this.getPosition().z}) to=(${position.x}, ${position.y}, ${position.z})`);
        this.vehicleId = 0;
        this.stopNMover();
        this.validateLocationPending = false;
        this.actorState.locomotion = true;
        this.actorState.desired.position.copy(position);
        this.actorState.desired.actor = null;
        this.actorState.desired.offset = offset;
        this.actorState.desired.faceMovement = true;
        this.actorState.desired.faceTarget = null;
        const controller = this.getParent().getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (controller) {
            setProperty(controller, "Destination", position.toArray().map(Math.fround));
            // AController::MoveTo 0x1053425e keeps Destination in center space.
            this.actorState.desired.position.z -= this.collisionHeight;
        }
        this.hasJumpedOffPawn = false;
        this.moveTimer = 2 * this.getPosition().distanceTo(this.actorState.desired.position) / (this.getMovementSpeed() * 0.6) + 0.5; // APawn::setMoveTimer C4 0x105dfda0
    }

    public goToActor(actor: Object3D, offset: number = 0) {
        this.vehicleId = 0;
        this.stopNMover();
        this.validateLocationPending = false;
        this.actorState.locomotion = true;
        actor.getWorldPosition(this.actorState.desired.position);
        this.actorState.desired.actor = actor;
        this.actorState.desired.offset = offset;
        this.actorState.desired.faceMovement = true;
        this.actorState.desired.faceTarget = null;
        const controller = this.getParent().getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (controller) setProperty(controller, "Destination", (getProperty(actor as unknown as ScriptHost_T, "Location") as Vector3Arr).map(Math.fround));
    }

    public copyMovement(component: PawnMovementComponent): void {
        const desired = this.actorState.desired, source = component.actorState.desired;

        this.validateLocationPending = false;
        this.stopNMover();
        this.nMover = component.nMover;
        this.flyDestination = component.flyDestination;
        for (const field of ["ValidateLocationMoveTime", "ValidateLocationSpeed"])
            this.getParent().setUnrealScriptProperty(field, component.getParent().getUnrealScriptProperty(field));
        if (this.nMover) {
            this.physicsMode = "nMover";
            this.hasStartedPhysics = true;
            this.adjustToFloor = this.teleportLanding = false;
        }
        this.actorState.locomotion = component.actorState.locomotion;
        this.hasJumpedOffPawn = component.hasJumpedOffPawn;
        this.moveTimer = component.moveTimer;
        this.vehicleId = component.vehicleId;
        this.vehicleMovePoint.copy(component.vehicleMovePoint);
        desired.position.copy(source.position);
        desired.actor = source.actor;
        desired.offset = source.offset;
        desired.faceMovement = source.faceMovement;
        desired.faceTarget = source.faceTarget;
        const controller = this.getParent().getUnrealScriptProperty("Controller") as ScriptHost_T,
            sourceController = component.getParent().getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (controller && sourceController) setProperty(controller, "Destination", (getProperty(sourceController, "Destination") as Vector3Arr).slice());
    }

    public moveInDirection(direction: Vector3, faceMovement: boolean = true) {
        if (!this.isInteractive()) return;

        this.vehicleId = 0;
        this.stopNMover();
        this.validateLocationPending = false;
        this.actorState.locomotion = true;
        this.moveTimer = Infinity;
        this.actorState.desired.position.copy(direction).normalize().multiplyScalar(1e5).add(this.getPosition());
        this.actorState.desired.actor = null;
        this.actorState.desired.offset = 0;
        this.actorState.desired.faceMovement = faceMovement;
    }

    public replaceTarget(actor: Object3D, replacement: Object3D): void {
        const desired = this.actorState.desired;

        if (desired.actor === actor) desired.actor = replacement;
        if (desired.faceTarget === actor) desired.faceTarget = replacement;
    }

    public faceActor(actor: Object3D | null) {
        if (!this.isInteractive()) return;

        this.actorState.desired.faceTarget = actor;
    }

    public turnToActor(actor: Object3D) {
        if (!this.isInteractive()) return;

        const position = this.getPosition();

        this.actorState.desired.faceTarget = null;
        actor.getWorldPosition(tmpMovement);
        this.setDesiredHeading(tmpMovement.x - position.x, tmpMovement.y - position.y);
    }

    public stopMove() {
        this.vehicleId = 0;
        this.stopNMover();
        this.actorState.locomotion = false;
        this.actorState.desired.actor = null;
        this.actorState.desired.faceTarget = null;
        this.acceleration.set(0, 0, 0);
        this.desiredRotationYaw = this.rotationYaw;
        this.hasDesiredRotation = false;
        this.adjustToFloor = this.teleportLanding = false;
        this.validateLocationPending = false;
        const controller = this.getParent().getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (controller && (controller as any).isPlayerController) (controller as PlayerController).stopMove();
    }

    public stopPlayerMove() {
        this.stopMove();
        const controller = this.getParent().getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (controller && (controller as any).isPlayerController) {
            if (getProperty(controller, "Pawn") && getProperty(controller, "Level")) {
                const parent = this.getParent(), game = this.renderManager.getParent().getComponent("network").getGameClient();

                if (game.isConnected() && !game.isPlayingReplay()) {
                    const base = parent.getBaseActor() as Vehicle;

                    tmpStopLocation.fromArray(parent.getUnrealScriptProperty("Location") as Vector3Arr);
                    if (parent.getUnrealScriptProperty("bGetOnVehicle")) {
                        if (base && base.isVehicle) {
                            base.getLocalLocation(tmpStopLocation, tmpStopLocation);
                            game.validatePosition(tmpStopLocation, parent.getRotationYaw(), base.getUnrealScriptProperty("L2ServerObjectID") as number);
                        }
                    } else game.validatePosition(tmpStopLocation, parent.getRotationYaw());
                }
            }
            this.clearLandmark();
            // ALineagePlayerController::StopMove 0x1053b8f2..0x1053b91e follows validation and landmark deletion.
            setProperty(controller, "bKeyboardMovingPermanently", false);
            setProperty(controller, "bDesiredKeyboardMovingPermanently", false);
            const pawn = getProperty(controller, "Pawn") as BaseActor;

            if (getProperty(controller, "bCameraWalking") && pawn) pawn.setUnrealScriptProperty("AirSpeed", 0);
        }
    }

    @minChronicle("C3")
    protected clearLandmark() {
        if ((this.getParent() as any).isPlayer) this.getParent().getComponent<LandmarkComponent>("landmark").deleteLandmark(false);
    }

    public stopMoving(position?: THREE.Vector3Like) {
        const validate = position && this.validateLocationPending && this.validateLocationWalkTime > 0;

        this.vehicleId = 0;
        this.stopNMover();
        this.validateLocationPending = false;
        this.actorState.locomotion = false;
        this.actorState.desired.actor = null;
        this.acceleration.set(0, 0, 0);
        this.velocity.set(0, 0, 0);
        if (validate) this.adjustPawnLocation(this.validatePosition.copy(position));
    }

    public moveInVehicle(vehicleId: number, position: Vector3): void {
        this.vehicleId = vehicleId;
        this.vehicleMovePoint.copy(position);
    }

    public getMoveDestination() {
        if (this.vehicleId) return { vehicleId: this.vehicleId, position: this.vehicleMovePoint.clone(), actor: null, offset: 0 };
        if (!this.actorState.locomotion || this.validateLocationPending) return null;

        const { position, actor, offset } = this.actorState.desired;
        const destination = position.clone();

        if (actor) destination.fromArray(getProperty(actor as unknown as ScriptHost_T, "Location") as Vector3Arr);
        else if (this.getParent().getUnrealScriptProperty("Controller")) destination.z += this.collisionHeight;

        return { vehicleId: 0, position: destination, actor, offset };
    }

    protected tickMoveInVehicle(): void {
        const vehicleId = this.vehicleId;
        const vehicle = this.renderManager.getParent().getComponent("network").getVehicleActor(vehicleId);
        const controller = this.getParent().getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (!vehicle || !controller || getProperty(controller, "bDead")) return;

        // APawn::TickMoveInVehicle 0x10593bc0 rotates the queued center by current vehicle yaw.
        const yaw = (vehicle.getUnrealScriptProperty("Rotation") as Vector3Arr)[1];
        const sine = sinRotator(yaw), cosine = sinRotator(yaw + 16384);
        const point = this.vehicleMovePoint;

        tmpVehicleDestination.set(
            Math.fround(Math.fround(point.x * cosine - point.y * sine) + vehicle.position.x),
            Math.fround(Math.fround(point.x * sine + point.y * cosine) + vehicle.position.y),
            Math.fround(point.z + vehicle.position.z) - this.collisionHeight
        );
        this.goTo(tmpVehicleDestination);
        this.vehicleId = vehicleId;
    }

    public setWalking(isWalking: boolean) {
        this.isWalking = isWalking;
        const controller = this.getParent().getUnrealScriptProperty("Controller") as ScriptHost_T;
        if (controller) setProperty(controller, "MoveType", isWalking ? PMoveType_T.PMT_SLOW : PMoveType_T.PMT_FAST); // UGameEngine::OnChangeMoveType 0x1046dd6a: MoveType only, Pawn.bIsWalking stays with the scripts.
    }

    public isIdle(): boolean { return this.actorState.state === "idle"; }
    public isDying(): boolean { return this.actorState.state === "dying"; }
    public isRunning(): boolean { return this.actorState.state === "running"; }
    public isLocomoting(): boolean { return this.actorState.locomotion; }
    public isWalkingMovement(): boolean { return this.isWalking; }
    public isSwimmingMovement(): boolean { return this.physicsMode === "swimming"; }
    public isFlyingMovement(): boolean { return this.physicsMode === "flying"; }
    public getSpeed(): number { return this.velocity.length(); }
    public setFlying(isFlying: boolean) {
        this.setBase(null);
        if (!this.nMover) this.physicsMode = isFlying ? "flying" : "falling";
        this.isGrounded = false;

        if (isFlying) {
            this.hasStartedPhysics = true;
            this.setCollisionSize(WYVERN_COLLISION_RADIUS, WYVERN_COLLISION_HEIGHT);
        }
    }

    public setMovementSpeeds(groundSpeed: number, walkSpeed: number, waterSpeed: number) {
        if (![groundSpeed, walkSpeed, waterSpeed].every(speed => Number.isFinite(speed) && speed >= 0)) throw new Error(`Invalid pawn speeds '${groundSpeed}/${walkSpeed}/${waterSpeed}'.`);

        this.groundSpeed = groundSpeed;
        this.walkSpeed = walkSpeed;
        this.waterSpeed = waterSpeed;

        const parent = this.getParent();

        if (parent.scriptClassId) {
            parent.setUnrealScriptProperty("GroundSpeed", Math.fround(this.isWalking ? walkSpeed : groundSpeed));
            parent.setUnrealScriptProperty("WaterSpeed", Math.fround(waterSpeed));
        }
    }

    public setRotationYaw(yaw: number) {
        this.rotationYaw = this.desiredRotationYaw = yaw & 65535;
        this.hasDesiredRotation = false;
        this.keyboardRotationDirection = this.keyboardRotationYaw = null;
        this.getRotation().set(0, 0, this.rotationYaw * Math.PI / 32768 - HALF_PI);
    }

    public copyRotation(component: PawnMovementComponent): void {
        const parent = this.getParent(), source = component.getParent();

        this.setRotationYaw(component.rotationYaw);
        this.keyboardRotationDirection = component.keyboardRotationDirection;
        this.keyboardRotationYaw = component.keyboardRotationYaw;
        this.keyboardRotationSpeed = component.keyboardRotationSpeed;
        for (const field of ["bTurning", "TurningDir"]) parent.setUnrealScriptProperty(field, source.getUnrealScriptProperty(field));

        component.stopRotating(); // The key release 0x105ab6c3 only reaches Controller.Pawn.
    }

    public startRotating(direction: number, speed: number) {
        const parent = this.getParent(), controller = parent.scriptClassId ? parent.getUnrealScriptProperty("Controller") as ScriptHost_T : null;
        const isPlayerTurn = !!controller && !!(controller as any).isPlayerController;

        this.keyboardRotationDirection = isPlayerTurn ? null : direction;
        this.keyboardRotationSpeed = speed;
        if (isPlayerTurn) {
            parent.setUnrealScriptProperty("bTurning", true);
            parent.setUnrealScriptProperty("TurningDir", direction);
        }
    }

    public finishRotating(yaw: number, speed: number) {
        this.stopRotating();
        this.keyboardRotationSpeed = speed;

        // OnFinishRotating 0x73caee..0x73cb09 only starts correcting errors greater than 5000.
        if (this.keyboardRotationYaw !== null || Math.abs(signedYaw(yaw) - signedYaw(this.rotationYaw)) > 5000) this.keyboardRotationYaw = signedYaw(yaw);
    }

    public clearRotationCorrection(): void { this.keyboardRotationYaw = null; } // C4 0x10478926/0x10472d68.

    public stopRotating() {
        this.keyboardRotationDirection = null;
        this.desiredRotationYaw = this.rotationYaw;
        this.hasDesiredRotation = false;
        if (this.getParent().scriptClassId && this.getParent().getUnrealScriptProperty("bTurning")) this.getParent().setUnrealScriptProperty("bTurning", false);
    }

    public resetRotationYaw(yaw: number) { // ResetDefaultCharacterYaw 0x1042d920 queues keyboard yaw correction, retaining the held direction.
        while (yaw > 65536) yaw -= 65536;
        while (yaw < 0) yaw += 65536;

        if (this.rotationYaw !== yaw) this.keyboardRotationYaw = signedYaw(Math.trunc(yaw));
    }

    public getRotationYaw(): number { return this.rotationYaw; }
    public syncRotationYaw(yaw: number): void { this.rotationYaw = yaw | 0; }
    public addBaseRotation(yaw: number): void {
        this.desiredRotationYaw = (this.desiredRotationYaw + yaw) & 65535;
        this.oldRotationYaw += yaw;
        if (this.keyboardRotationYaw !== null) this.keyboardRotationYaw = signedYaw(this.keyboardRotationYaw + yaw);
    }

    public setAirSpeed(airSpeed: number) {
        if (!Number.isFinite(airSpeed) || airSpeed < 0) throw new Error(`Invalid pawn AirSpeed '${airSpeed}'.`);

        this.airSpeed = airSpeed;
        if (this.getParent().scriptClassId) this.getParent().setUnrealScriptProperty("AirSpeed", Math.fround(airSpeed));
    }

    public setCollisionSize(collisionRadius: number, collisionHeight: number) {
        if (!Number.isFinite(collisionRadius) || collisionRadius < 0) throw new Error(`Invalid pawn CollisionRadius '${collisionRadius}'.`);
        if (!Number.isFinite(collisionHeight) || collisionHeight < 0) throw new Error(`Invalid pawn CollisionHeight '${collisionHeight}'.`);

        this.collisionRadius = collisionRadius;
        this.collisionHeight = collisionHeight;

        if (this.collider) this.collider.setShape(new RAPIER.Cylinder(collisionHeight, collisionRadius));
        this.syncCollisionLocation();

        this.dispatchEvent(PAWN_COLLISION_SIZE_CHANGED_EVENT);
    }

    public syncCollisionLocation(): void {
        this.analyticalOrigin.set(NaN, NaN, NaN);
        const primitive = this.getCollisionPrimitive();
        this.renderManager.getPhysicsManager().updatePawnCollision(this.getParent());

        if (!this.rigidbody) return;

        this.rigidbody.setTranslation(primitive.center, true);
        this.rigidbody.setNextKinematicTranslation(primitive.center);
        this.collider.setTranslation(primitive.center);
    }

    public l2Teleport(position: Vector3, base: ICollidable = null, stop: boolean = true) {
        if (stop) this.teleportTo(position, true, base);
        else if (this.physicsMode !== "flying") this.adjustLocation(position, true, base);
        else if (this.isInteractive() && this.physicsManager.farMoveActor(this.getParent(), position)) this.adjustLocation(this.getPosition(), false, base); // L2_Teleport 0x1056bcca, but a flier keeps its height: no floor trace 0x1056bb87.
        else return;

        this.teleportLanding = this.adjustToFloor;
    }

    public walkToValidatedLocation(position: Vector3): boolean {
        const parent = this.getParent(), base = this.getBaseActor() as Vehicle;
        const walking = this.validateLocationPending && this.validateLocationWalkTime > 0;

        if (walking && (this.physicsMode === "walking" || this.physicsMode === "falling") && this.validatePosition.x === position.x && this.validatePosition.y === position.y) {
            this.validatePosition.z = position.z;
            return true;
        }

        if (this.actorState.locomotion && !walking || this.physicsMode !== "walking" || !this.isGrounded || !this.isInteractive() || base && base.isVehicle) return false;
        if (parent.getUnrealScriptProperty("Environment") !== 0 || parent.getUnrealScriptProperty("bIgnorePhysics") || !parent.getUnrealScriptProperty("PhysicsVolume")) return false;
        if ((parent.getUnrealScriptProperty("NPrimeAction") as any).ActionID || this.getComponent<PawnAttackComponent>("pawnAttack").hasAction()) return false;

        const current = this.getPosition(), distance = getDistance2D(current, position);
        const speed = this.getCurSpeed() * (parent.getUnrealScriptProperty("NonAttackSpeedRate") as number);

        if (!(speed > 0) || distance <= 2 || distance > 400 || !this.renderManager.isSectorCollisionReady(position)) return false;

        this.addMoveTo(current, position);
        this.validatePosition.copy(position);
        this.validateLocationPending = true;
        this.validateLocationWalkTime = distance / speed + 0.75;
        return true;
    }

    public validateLocation(position: Vector3) {
        if (this.validateLocationPending && this.validateLocationWalkTime > 0) this.stopMoving();
        this.validateLocationPending = false;
        this.validateLocationWalkTime = 0;

        const parent = this.getParent();
        const action = parent.getUnrealScriptProperty("NPrimeAction") as any;

        if (this.actorState.locomotion) {
            const speed = Math.fround(this.getCurSpeed()), rate = parent.getUnrealScriptProperty("NonAttackSpeedRate") as number;
            const desired = this.actorState.desired;

            if (desired.actor) desired.actor.getWorldPosition(tmpPosition);
            else tmpPosition.copy(desired.position);

            const x = Math.fround(position.x) - Math.fround(tmpPosition.x), y = Math.fround(position.y) - Math.fround(tmpPosition.y);
            const delta = (getDistance2D(this.getPosition(), tmpPosition) - Math.sqrt(x * x + y * y)) / 3;
            const environment = parent.getUnrealScriptProperty("Environment");

            parent.setUnrealScriptProperty("ValidateLocationMoveTime", 3);
            parent.setUnrealScriptProperty(environment === 1 ? "WaterSpeed" : environment === 2 ? "AirSpeed" : "GroundSpeed", Math.fround(speed * rate + delta));
            return;
        }

        if (action.ActionID || this.getComponent<PawnAttackComponent>("pawnAttack").hasAction()) return;

        const distance = Math.hypot(position.x - this.getPosition().x, position.y - this.getPosition().y);

        if (distance <= 2) return;
        if (distance < 200) {
            parent.setUnrealScriptProperty("ValidateLocationMoveTime", 0);
            parent.setUnrealScriptProperty("ValidateLocationSpeed", 0);
            this.goTo(position);
            return;
        }

        this.validatePosition.copy(position);
        this.validateLocationPending = true;
        this.updateValidateLocation();
    }

    protected updateValidateLocation(deltaTime: number = 0) {
        if (!this.validateLocationPending) return;

        if (this.validateLocationWalkTime > 0) {
            const controller = this.getParent().getUnrealScriptProperty("Controller") as ScriptHost_T;

            if (!controller || getProperty(controller, "bAutoAttacking") || this.physicsMode !== "walking" && this.physicsMode !== "falling") {
                this.stopMoving();
                this.validateLocationWalkTime = 0;
                return;
            }

            this.validateLocationWalkTime -= Math.min(deltaTime, 0.4);
            if (this.validateLocationWalkTime > 0 && (this.actorState.locomotion || this.physicsMode === "falling")) return;

            this.stopMoving();
            this.validateLocationWalkTime = 0;
            const current = this.getPosition();
            if (this.physicsMode === "walking" && getDistance2D(current, this.validatePosition) <= 2 && Math.abs(current.z - this.validatePosition.z) <= 200) return;
            this.validateLocationPending = true;
        }

        if (!this.renderManager.isSectorCollisionReady(this.validatePosition)) return;

        this.validateLocationPending = false;
        this.physicsManager.farMoveActor(this.getParent(), this.findAdjustmentLocation(this.validatePosition, false, true));
    }

    protected findAdjustmentLocation(position: Vector3, teleport: boolean, validate: boolean = false): Vector3 {
        // AdjustPawnLocation 0x7426ac / L2_Teleport 0x83bb90 / OnValidateLocation 0x743434.
        let hit: CheckResult_T = null;
        let i = 0;
        const query = this.adjustmentQuery;

        query.sourceActor = this.getParent();
        query.sourceIsPlayer = !!(this.getParent() as any).isPlayer;
        query.sourceProfile = this.collisionProfile;
        query.sourceCollider = this.collider;
        query.sourceBody = this.rigidbody;
        query.extent.set(this.collisionRadius, this.collisionRadius, this.collisionHeight);

        for (; i < 30; i++) {
            query.location.copy(position).addScaledVector(tmpUp, teleport ? (i + 1) * 30 : this.collisionHeight + 20 + i * 30);
            query.delta.set(0, 0, teleport ? -(i + 1) * 60 : -(validate ? 30 : 50) - this.collisionHeight - i * 60);
            hit = this.physicsManager.singleLineCheck(query);

            if (hit && hit.time === 0) hit = null; // started inside the floor
            if (hit && hit.location.z !== 0) break;
        }

        if (i === 30) tmpFloorPosition.copy(position);
        else tmpFloorPosition.copy(hit.location);
        if (hit && (!(teleport || validate) || i < 30)) {
            const distance = (teleport || validate ? Math.fround(hit.time) : hit.time) * 12;
            const minimum = teleport || validate ? MIN_FLOOR_DISTANCE_FLOAT : 1.9;

            if (distance < minimum) tmpFloorPosition.z += (teleport || validate ? (MAX_FLOOR_DISTANCE_FLOAT + minimum) * 0.5 : FLOOR_DISTANCE) - distance;
        }

        return tmpFloorPosition;
    }

    public resetPhysicInit() { this.isPhysicInit = false; }

    public adjustSpawnLocation(position: Vector3): boolean {
        if ((this.getBaseActor() as Vehicle)?.isVehicle || this.getParent().getUnrealScriptProperty("bPlayedDeath")) return false;
        if (this.physicsMode !== "walking" && this.physicsMode !== "falling" || this.getWaterVolume(position)) return false;

        const world = this.physicsManager;
        tmpSpawnStart.copy(position).setZ(position.z + this.collisionHeight);
        tmpSpawnExtent.set(this.collisionRadius, this.collisionRadius, this.collisionHeight);
        const overlap: CollisionOverlapQuery_T = { location: tmpSpawnStart, extent: tmpSpawnExtent, sourceCollider: this.collider, sourceBody: this.rigidbody, sourceIsPlayer: true, onlyWorldGeometry: true };
        const blocker = world.overlapCheck(overlap);
        if (!blocker) return false;

        const query: CollisionQuery_T = { location: tmpSpawnLocation, delta: tmpSpawnDelta, extent: tmpSpawnExtent, sourceActor: this.getParent(), sourceProfile: this.collisionProfile, sourceCollider: this.collider, sourceBody: this.rigidbody, sourceIsPlayer: true, onlyWorldGeometry: true, ignorePawns: true };
        const step = Math.max(16, this.collisionRadius * 2);

        for (let radius = 0; radius <= 128; radius += step) {
            const count = radius ? Math.ceil(2 * Math.PI * radius / step) : 1;

            for (let i = 0; i < count; i++) {
                const angle = i * 2 * Math.PI / count;
                tmpSpawnLocation.set(tmpSpawnStart.x + radius * Math.cos(angle), tmpSpawnStart.y + radius * Math.sin(angle), tmpSpawnStart.z + MAX_STEP_HEIGHT);
                tmpSpawnDelta.set(0, 0, -(MAX_STEP_HEIGHT + 64));
                const floor = world.singleLineCheck(query);
                if (!floor || floor.normal.z < MIN_FLOOR_Z) continue;

                tmpSpawnLocation.copy(floor.location).setZ(floor.location.z + FLOOR_DISTANCE);
                const height = tmpSpawnLocation.z - tmpSpawnStart.z;
                if (height > MAX_STEP_HEIGHT || height < -64) continue;

                overlap.location = tmpSpawnLocation;
                if (world.overlapCheck(overlap)) continue;

                tmpSpawnDelta.subVectors(tmpSpawnStart, tmpSpawnLocation);
                const obstruction = world.singleLineCheck(query);
                if (obstruction && obstruction.actor !== blocker) continue;
                if (!this.physicsManager.farMoveActor(this.getParent(), tmpSpawnLocation)) continue;

                this.adjustLocation(this.getPosition(), false);
                return true;
            }
        }

        return false;
    }

    public teleportTo(position: Vector3, adjustToFloor: boolean = false, base: ICollidable = null) {
        this.vehicleId = 0;
        this.velocity.set(0, 0, 0);
        this.hasDesiredRotation = false;
        this.keyboardRotationDirection = this.keyboardRotationYaw = null;

        this.actorState.locomotion = false;
        this.actorState.desired.position.copy(position);
        this.actorState.desired.actor = null;
        this.adjustLocation(position, adjustToFloor, base);
    }

    public adjustPawnLocation(position: Vector3) {
        const environment = this.getParent().getUnrealScriptProperty("Environment"), isLocation = environment === 1 || environment === 2; // AdjustPawnLocation 0x742682: no floor trace, the server position is the Location

        if (!this.isInteractive() || !this.renderManager.isSectorCollisionReady(position)) return this.adjustLocation(isLocation ? tmpFloorPosition.copy(position).setZ(position.z - this.collisionHeight) : position, !isLocation);
        if (!this.physicsManager.farMoveActor(this.getParent(), isLocation ? position : this.findAdjustmentLocation(position, false))) return; // AdjustPawnLocation 0x7427c7: a rejected FarMoveActor moves nothing

        this.adjustLocation(this.getPosition(), false);
    }

    public adjustLocation(position: Vector3, adjustToFloor: boolean = true, base: ICollidable = null) {
        if (this.validateLocationPending && this.validateLocationWalkTime > 0) this.stopMoving();
        this.stopNMover();
        this.enterRiseTargetZ = null;
        this.enterRiseVelocity = 0;
        const isFlying = this.physicsMode === "flying";

        this.adjustToFloor = adjustToFloor && !isFlying;
        this.teleportLanding = false;
        this.isPhysicInit = false;
        this.validateLocationPending = false;
        this.getPosition().copy(position);
        this.setBase(base);
        this.getTransformComponent().updateBaseRelativePosition();
        this.getTransformComponent().updateRelativeLocation();
        this.isGrounded = false;
        if (!isFlying) {
            this.physicsMode = "falling";
            this.hasStartedPhysics = false;
        }
        this.dispatchEvent(PAWN_TELEPORTED_EVENT);

        this.syncCollisionLocation();
    }
    public getVelocity(): Vector3 { return this.velocity; }
    public getGroundSpeed(): number { return this.getParent().scriptClassId ? this.getMovementSpeed(0) : this.groundSpeed; }
    public getAcceleration(): Vector3 { return this.acceleration; }
    public getPhysicsMode(): PhysicsMode_T { return this.physicsMode; }
    public setVelocity(value: Vector3Arr): void { this.velocity.fromArray(value); }
    public setAcceleration(value: Vector3Arr): void { this.acceleration.fromArray(value); }
    public setPhysicsMode(value: number): void {
        const modes: PhysicsMode_T[] = ["none", "walking", "falling", "swimming", "flying"];
        const mode = value === EPhysics_T.PHYS_NMover ? "nMover" : modes[value];

        if (!mode) throw new Error(`Unsupported UnrealScript physics mode '${value}'.`);
        if (mode === "nMover" && !this.nMover) throw new Error(`Pawn '${this.getParent().name}' has no NMover.`);

        if (mode !== "nMover") this.stopNMover();
        this.physicsMode = mode;
        this.hasStartedPhysics = true;
    }

    public flyTo(destination: Vector3): void {
        this.stopMoving();
        this.flyDestination = destination.clone();
        if (this.isInteractive() && this.renderManager.isSectorCollisionReady(destination)) this.startNMover();
    }

    protected isMovingFast(controller = this.getParent().getUnrealScriptProperty("Controller") as ScriptHost_T): boolean {
        return !!controller && getProperty(controller, "MoveType") === PMoveType_T.PMT_FAST;
    }

    protected hasWalkedIn(): boolean { // APawn::UpdateMovementAnimation 0x105ec445, a run starts with WalkAnimFrameInMove frames of the walk.
        const parent = this.getParent();
        if (parent.getUnrealScriptProperty("bNpc")) return true;

        const name = (parent.getUnrealScriptProperty("WalkAnimName") as string[])[parent.getUnrealScriptProperty("CurWeaponType") as number];
        const clip = this.getComponent<AnimationComponent>("animation").getAnimationClip(name);

        return !clip || (parent.getUnrealScriptProperty("MoveTimer") as number) > (parent.getUnrealScriptProperty("WalkAnimFrameInMove") as number) * WALK_ANIMATION_FRAME_TIME;
    }

    protected isRunMovement(): boolean {
        const parent = this.getParent();
        return !this.isWalking && (!parent.scriptClassId || !parent.getUnrealScriptProperty("Controller") || this.hasWalkedIn());
    }

    public getCurSpeed(environment = -1, notRotationMoving = !!this.getParent().getUnrealScriptProperty("bNotRotationMoving"), isFast = !notRotationMoving && this.isMovingFast()): number {
        const parent = this.getParent();
        if (notRotationMoving) return (parent.getUnrealScriptProperty("GroundMinSpeed") as number) * GROUND_MIN_SPEED_SCALE;
        if (environment === -1) environment = parent.getUnrealScriptProperty("Environment") as number;

        if (isFast && environment !== 1 && environment !== 2) isFast = this.hasWalkedIn();

        return parent.getUnrealScriptProperty(environment === 2 ? isFast ? "AirMaxSpeed" : "AirMinSpeed" : environment === 1 ? isFast ? "WaterMaxSpeed" : "WaterMinSpeed" : isFast ? "GroundMaxSpeed" : "GroundMinSpeed") as number;
    }

    public addMoveTo(origin: Vector3, destination: Vector3): void {
        const parent = this.getParent();
        const speed = Math.fround(this.getCurSpeed());
        const rate = parent.getUnrealScriptProperty("NonAttackSpeedRate") as number;
        let time = 0, delta = 0;

        if (speed > 0) {
            const distance = getDistance2D(origin, destination);

            if (distance > 0 && rate > 0) {
                time = Math.fround(rate / speed * distance);
                delta = Math.fround((getDistance2D(this.getPosition(), destination) - distance) / time);
            }
        }

        parent.setUnrealScriptProperty("ValidateLocationMoveTime", time);
        parent.setUnrealScriptProperty("ValidateLocationSpeed", delta);
        if (speed > 0) this.goTo(destination);
    }

    public addMoveToward(origin: Vector3, actor: BaseActor, offset: number): void {
        const parent = this.getParent(), speed = Math.fround(this.getCurSpeed());
        let time = 0, delta = 0;

        if (speed > 0) {
            const distance = getDistance2D(origin, actor.position);

            if (distance > 0 && this.getMovementSpeed(0) > 0) {
                time = Math.fround(distance / speed);
                delta = Math.fround((getDistance2D(this.getPosition(), actor.position) - distance) / time);
            }
        }

        parent.setUnrealScriptProperty("ValidateLocationMoveTime", time);
        parent.setUnrealScriptProperty("ValidateLocationSpeed", delta);
        if (speed > 0) this.goToActor(actor, offset);
    }

    public addFlyTo(origin: Vector3, destination: Vector3): void {
        const parent = this.getParent(), speed = Math.fround(this.getCurSpeed());
        let time = 0, delta = 0;
        if (speed > 0) {
            const distance = getDistance(origin, destination);
            if (distance > 0 && this.getMovementSpeed(0) > 0) {
                time = Math.fround(distance / speed);
                tmpPosition.copy(this.getPosition());
                tmpPosition.z += this.collisionHeight;
                delta = Math.fround((getDistance(tmpPosition, destination) - distance) / time);
            }
        }
        parent.setUnrealScriptProperty("ValidateLocationMoveTime", time);
        parent.setUnrealScriptProperty("ValidateLocationSpeed", delta);
        if (speed > 0) this.flyTo(destination);
    }

    protected updateSpeedCorrection(deltaTime: number): void {
        const parent = this.getParent();
        if (!parent.scriptClassId) return;

        const time = parent.getUnrealScriptProperty("ValidateLocationMoveTime") as number, controller = parent.getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (time && controller && this.renderManager.getParent().getComponent("network").isInWorld()) {
            const remaining = Math.fround(time - Math.fround(deltaTime));
            parent.setUnrealScriptProperty("ValidateLocationMoveTime", remaining > 0 ? remaining : 0);
            if (remaining <= 0) parent.setUnrealScriptProperty("ValidateLocationSpeed", 0);
        }

        const rate = parent.getUnrealScriptProperty("NonAttackSpeedRate") as number, delta = parent.getUnrealScriptProperty("ValidateLocationSpeed") as number;
        const notRotationMoving = !!parent.getUnrealScriptProperty("bNotRotationMoving"), isFast = !notRotationMoving && this.isMovingFast(controller);

        for (let environment = 0; environment < 3; environment++) {
            const name = environment === 0 ? "GroundSpeed" : environment === 1 ? "WaterSpeed" : "AirSpeed";
            const speed = Math.fround(this.getCurSpeed(environment, notRotationMoving, isFast) * rate + delta);

            if (parent.getUnrealScriptProperty(name) !== speed) parent.setUnrealScriptProperty(name, speed);
        }
    }

    protected getMovementSpeed(environment = -1): number {
        if (environment === -1) environment = this.physicsMode === "flying" ? 2 : !this.getParent().scriptClassId ? this.physicsMode === "swimming" ? 1 : 0 : this.getParent().getUnrealScriptProperty("Environment") === 1 ? 1 : 0; // APawn::physWalking 0x8d4997 and physSwimming 0x8d6b38 pick by Environment.
        if (this.getParent().scriptClassId) return this.getParent().getUnrealScriptProperty(environment === 1 ? "WaterSpeed" : environment === 2 ? "AirSpeed" : "GroundSpeed") as number;

        const speed = environment === 1 ? this.waterSpeed : environment === 2 ? this.airSpeed : this.isWalking ? this.walkSpeed : this.groundSpeed;
        const delta = Number(this.getParent().getUnrealScriptProperty("ValidateLocationSpeed"));
        return delta === 0 ? speed : Math.fround(speed + delta);
    }

    protected startNMover(): void {
        const destination = this.flyDestination, query = this.adjustmentQuery;
        this.flyDestination = null;
        query.sourceActor = this.getParent();
        query.sourceIsPlayer = !!(this.getParent() as any).isPlayer;
        query.sourceProfile = this.collisionProfile;
        query.sourceCollider = this.collider;
        query.sourceBody = this.rigidbody;
        query.extent.set(this.collisionRadius, this.collisionRadius, this.collisionHeight);

        let radius = 10;
        tmpFloorPosition.copy(destination);
        tmpBodyPosition.copy(destination);
        tmpBodyPosition.z += 40;

        // AController::FlyTo 0x10533b90..0x10533ffa.
        for (let i = 0; i < 100; i++) {
            for (let j = 0; j < 5; j++) {
                tmpFloorPosition.z -= 50;
                query.delta.subVectors(tmpFloorPosition, tmpBodyPosition);
                const hit = this.physicsManager.singleLineCheck(query);
                if (!hit || hit.location.z === 0) continue;

                const landing = hit.location.clone();
                const time = Math.fround(hit.time) * 12, clearance = MIN_FLOOR_DISTANCE_FLOAT;
                if (time < clearance) landing.z += clearance - time;
                landing.z -= this.collisionHeight;
                const target = landing.clone();
                target.z += this.getPosition().distanceTo(landing);
                const mover = new L2NMover(target, landing, 300, 100);
                this.nMover = new L2NMover(this.getPosition(), mover.position, 300, 100, mover);
                this.physicsMode = "nMover";
                this.hasStartedPhysics = true;
                this.adjustToFloor = this.teleportLanding = false;
                this.setBase(null);
                return;
            }
            if (i % 4 === 0) radius += 10;
            tmpFloorPosition.copy(destination);
            if (i % 4 === 1) tmpFloorPosition.x += radius;
            else if (i % 4 === 2) tmpFloorPosition.x -= radius;
            else if (i % 4 === 3) tmpFloorPosition.y += radius;
            else tmpFloorPosition.y -= radius;
            tmpBodyPosition.copy(tmpFloorPosition);
        }
    }

    protected physNMover(position: Vector3, deltaTime: number): void {
        const mover = this.nMover;
        mover.tick(deltaTime);
        tmpMovement.subVectors(mover.position, position);
        this.moveActor(position, tmpMovement);
        if (!mover.isEnded()) return;

        this.nMover = null;
        this.physicsMode = "walking";
        this.isPhysicInit = false;
    }

    protected stopNMover(): void {
        this.nMover = null;
        this.flyDestination = null;
        if (this.physicsMode === "nMover") {
            this.physicsMode = "falling";
            this.isPhysicInit = false;
        }
    }

    public onDetach(): void {
        this.stopNMover();
        super.onDetach();
    }
    public setDying(): void {
        this.actorState.state = "dying";
        this.keyboardRotationDirection = this.keyboardRotationYaw = null;
        this.collisionProfile.blockPlayers = false;
        this.stopMoving();
    }
    public setRevived(): void {
        this.actorState.reset();
        this.collisionProfile.blockPlayers = true;
    }
    public resetAnimationState(): void { if (!this.isDying()) this.actorState.state = "idle"; }
    public startEnterRise(mode: number): void {
        if (!mode) return;

        const targetZ = this.getPosition().z;

        if (mode === 1) this.getPosition().z -= this.collisionHeight * 2;
        else if (mode === 2) this.getPosition().z += this.collisionHeight * 2;

        this.enterRiseTargetZ = targetZ;
        this.enterRiseVelocity = (targetZ - this.getPosition().z) * ENTER_RISE_RATE;
    }
    public releaseCollider(): void {
        this.collider = null;
        this.rigidbody = null;
    }
}

class ActorState {
    public state: PawnMovementState_T = "idle";
    public locomotion = false;
    public readonly desired: DesiredState_T = {
        position: new Vector3(),
        actor: null,
        offset: 0,
        faceMovement: true,
        faceTarget: null
    };

    public reset(): void {
        this.state = "idle";
        this.locomotion = false;
    }
}

export type DesiredState_T = {
    position: Vector3;
    actor: Object3D | null;
    offset: number;
    faceMovement: boolean;
    faceTarget: Object3D | null;
};

export type PhysicsMode_T = "none" | "walking" | "falling" | "swimming" | "flying" | "nMover";
export type PawnMovementState_T = "idle" | "turning" | "walking" | "running" | "dying" | "falling" | "swimming" | "swimmingIdle";

function signedYaw(yaw: number): number { return ((yaw + 32767) & 65535) - 32767; }

function getDistance2D(a: Vector3, b: Vector3): number {
    const x = Math.fround(a.x) - Math.fround(b.x), y = Math.fround(a.y) - Math.fround(b.y);
    return Math.fround(Math.sqrt(x * x + y * y));
}

function getDistance(a: Vector3, b: Vector3): number {
    const x = Math.fround(Math.fround(a.x) - Math.fround(b.x)),
        y = Math.fround(Math.fround(a.y) - Math.fround(b.y)),
        z = Math.fround(Math.fround(a.z) - Math.fround(b.z));
    return Math.fround(Math.sqrt(x * x + y * y + z * z));
}

export function fixedTurn(current: number, desired: number, deltaRate: number): number {
    current &= 65535;
    desired &= 65535;

    if (deltaRate === 0) return current;

    let result = current;

    if (current > desired) {
        if (current - desired < 32768) result -= Math.min(current - desired, Math.abs(deltaRate));
        else result += Math.min(desired + 65536 - current, Math.abs(deltaRate));
    } else {
        if (desired - current < 32768) result += Math.min(desired - current, Math.abs(deltaRate));
        else result -= Math.min(current + 65536 - desired, Math.abs(deltaRate));
    }

    return result & 65535;
}

function twoWallAdjust(desiredDir: Vector3, delta: Vector3, hitNormal: Vector3, oldHitNormal: Vector3, hitTime: number) {
    if (oldHitNormal.dot(hitNormal) <= 0) {
        tmpStepUp.crossVectors(hitNormal, oldHitNormal).normalize();
        const distance = delta.dot(tmpStepUp) * (1 - hitTime);
        delta.copy(tmpStepUp).multiplyScalar(distance);

        if (desiredDir.dot(delta) < 0) delta.multiplyScalar(-1);
    } else {
        delta.addScaledVector(hitNormal, -delta.dot(hitNormal)).multiplyScalar(1 - hitTime);

        if (delta.dot(desiredDir) <= 0) delta.set(0, 0, 0);
    }
}

export default PawnMovementComponent;
