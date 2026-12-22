import waitForAreaLoad from "./world-loading";
import type NetworkManager from "./network-manager";
import type PawnMovementComponent from "../physics/components/pawn-movement-component";
import type NProjectileComponent from "../physics/components/projectile-component";
import { Vector3 } from "three";
import BaseActor from "@chronicle/base-actor";
import Player from "../player";
import PawnAttackComponent from "@chronicle/objects/components/pawn-attack-component";
import type PawnAppendixComponent from "@chronicle/objects/components/pawn-appendix-component";
import Vehicle from "@chronicle/objects/vehicle";
import { sinRotator } from "@l2js/engine/utils/rotator";
import { EL2ObjectType_T } from "@l2js/engine/contracts/actor";
import { PawnMeshType_T } from "@l2js/engine/contracts/pawn";
import type { CollisionQuery_T } from "../physics/collision-world";
import * as GamePackets from "@chronicle/network/game-packets";
import { PStopType_T, type NpcLifecycleComponent } from "../objects/components/npc-lifecycle-component";
import { getProperty, type ScriptHost_T } from "../ue-script/vm";
import PacketReader from "@chronicle/network/packet-reader";
import type { NetObject_T } from "./network-actors";
import { setVector } from "./network-location";
import { setLoadingProgress, loadingTexts } from "../loading-progress";
import type { Vector3Arr } from "@l2js/engine";
import { minChronicle } from "../chronicle-range";

type NetVehicle_T = { actor: Vehicle, actorReady: Promise<void>, objectId: number, position: Vector3, heading: number, destination: Vector3, moveSpeed: number, rotationSpeed: number, isStarted: boolean, riders: Map<number, Vector3> };

const VALIDATE_POSITION_INTERVAL = 1000;
const STUCK_INTERVAL = 600;
const STUCK_DISTANCE = 2;
const USE_VERY_NARROW_FOG_FOR_TELEPORT = true;

const tmpLocation: GamePackets.Location_T = { x: 0, y: 0, z: 0 };

const tmpTeleportPosition = new Vector3();

const tmpVehicleLocation = new Vector3();
const tmpChairPosition = new Vector3();
const tmpChairDirection = new Vector3();
const tmpChairQuery: CollisionQuery_T = { location: new Vector3(), delta: new Vector3(), extent: new Vector3(), sourceIsPlayer: false, traceWorld: true, ignorePawns: true };

const tmpVehicleOrigin = new Vector3();

export class NetworkMovement {
    public isMounted = false;
    public isRunning = true;
    protected lastValidateAt = 0;
    protected wasMoving = false;
    protected readonly stuckPosition = new Vector3();
    public readonly vehicles = new Map<number, NetVehicle_T>();
    protected isVehicleStarted = false;
    public readonly mounts = new Map<number, GamePackets.Ride_T>();
    protected readonly pendingMounts = new WeakSet<GamePackets.Ride_T>();
    public readonly riders = new Map<number, BaseActor>();
    public observation: GamePackets.Location_T = null;
    public specialCamera: GamePackets.SpecialCamera_T = null;
    public cameraMode = 0;
    protected stuckCheckAt = 0;
    protected readonly teleportPosition = new Vector3();
    protected teleportPending = false;
    protected teleportLoading = false;

    public constructor(protected readonly network: NetworkManager) {}

    public tick(currentTime: number): void {
        if (this.network.actors.missingSector) return;

        const player = this.network.getParent().getComponent("render").player;
        const isMoving = player.isLocomoting();

        if ((isMoving || this.wasMoving) && currentTime - this.lastValidateAt >= VALIDATE_POSITION_INTERVAL) {
            this.lastValidateAt = currentTime;
            this.wasMoving = isMoving;
            const base = player.getBaseActor() as Vehicle;

            if (base && base.isVehicle) {
                tmpVehicleOrigin.fromArray(player.getUnrealScriptProperty("Location") as number[]);
                base.getLocalLocation(tmpVehicleOrigin, tmpVehicleOrigin);
                this.network.session.game.validatePosition(tmpVehicleOrigin, player.getRotationYaw(), base.getUnrealScriptProperty("L2ServerObjectID") as number);
            } else this.network.session.game.validatePosition(this.network.getPlayerLocation(), player.getRotationYaw()); // Engine 0x8673dc: pawn Location.
        }

        if (!isMoving || !player.isInteractive()) this.stuckCheckAt = 0;
        else if (this.stuckCheckAt === 0) {
            this.stuckCheckAt = currentTime;
            this.stuckPosition.copy(player.position);
        } else if (currentTime - this.stuckCheckAt >= STUCK_INTERVAL) { // Server walks straight through whatever blocked us; CannotMoveAnymore makes it adopt our stop point.
            if (player.position.distanceTo(this.stuckPosition) < STUCK_DISTANCE) this.cannotMoveAnymore();
            else {
                this.stuckCheckAt = currentTime;
                this.stuckPosition.copy(player.position);
            }
        }
    }

    public cannotMoveAnymore(isHitWall = false) {
        if (this.network.actors.missingSector) return;

        const player = this.network.getParent().getComponent("render").player, base = player.getBaseActor() as Vehicle;

        if (!isHitWall) player.stopMoving();
        if (base && base.isVehicle) this.cannotMoveInVehicle(base, tmpVehicleOrigin.fromArray(player.getUnrealScriptProperty("Location") as number[]));
        else if (!isHitWall) this.network.session.game.cannotMoveAnymore(this.network.getPlayerLocation(), player.getRotationYaw()); // Engine 0x8cfcd4: pawn Location.
        if (!isHitWall) this.stuckCheckAt = 0;
    }

    public getPendingTeleportPosition(): Vector3 { return this.teleportPending ? this.teleportPosition : null; }

    public readLocation(packet: PacketReader): GamePackets.Location_T {
        tmpLocation.x = packet.d();
        tmpLocation.y = packet.d();
        tmpLocation.z = packet.d();

        return tmpLocation;
    }

    public adjustPawnLocation(object: NetObject_T, position: GamePackets.Location_T) {
        setVector(object.position, position);
        object.moveTime = this.network.getParent().getCurrentTime();

        const actor = object.actor;

        if (!actor || object.kind === "user" || object.isDead) return;

        const base = actor.getBaseActor() as Vehicle;

        if (base && base.isVehicle) return;

        const controller = actor.getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (!controller || getProperty(controller, "bDead")) return;

        const arrReservedMovePoint = getProperty(controller, "ReservedMovePoint") as unknown[];

        if (arrReservedMovePoint && arrReservedMovePoint.length) return;

        // AdjustPawnLocation 0x7425a0: remote living pawns, more than 200 units from the server feet position.
        if (actor.position.distanceTo(object.position) > 200) actor.adjustLocation(object.position);
    }

    public advancePendingMovement(object: NetObject_T): void {
        const time = this.network.getParent().getCurrentTime(), elapsed = (time - object.moveTime) / 1000;

        object.moveTime = time;
        if (!object.destination || object.kind === "user" || object.isDead || elapsed <= 0) return;

        const speeds = object.speeds, environment = object.environment;
        const speed = (environment === 1 ? object.isRunning ? speeds.swimRunSpd : speeds.swimWalkSpd : environment === 2 && speeds.airRunSpd !== undefined ? object.isRunning ? speeds.airRunSpd : speeds.airWalkSpd : object.isRunning ? speeds.runSpd : speeds.walkSpd) * speeds.moveMultiplier;
        const dx = object.destination.x - object.position.x, dy = object.destination.y - object.position.y, dz = environment === 1 || environment === 2 ? object.destination.z - object.position.z : 0;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (speed > 0 && distance > object.moveOffset)
            object.position.lerp(object.destination, Math.min(distance - object.moveOffset, speed * elapsed) / distance);
    }

    public onMoveToLocation(packet: PacketReader) {
        const object = this.network.actors.objects.get(packet.d());

        if (!object) return;
        if (object.kind === "user") this.network.plugins.publishEvent("playerMove");

        const destination = setVector(new Vector3(), this.readLocation(packet));
        object.pendingFly = null;
        object.pendingVehicleMove = null;

        setVector(object.position, this.readLocation(packet));
        object.moveTime = this.network.getParent().getCurrentTime();
        object.moveOffset = 0;

        if (object.isDead) return;

        object.destination = destination;
        object.pendingAttack = null;
        this.network.combat.stopSkill(object.objectId);

        if (object.waitType === GamePackets.WaitType_T.WT_SITTING || object.waitType === GamePackets.WaitType_T.WT_START_FAKEDEATH || object.chairStaticObjectId) {
            object.waitType = GamePackets.WaitType_T.WT_STANDING;
            object.chairStaticObjectId = 0;
            this.network.combat.setIdleAnimation(object, false);
        }

        if (!object.actor) return;

        object.actor.getComponent<PawnMovementComponent>("pawnMovement").clearRotationCorrection();
        this.adjustPawnLocation(object, object.position);

        if (object.kind === "user") {
            const properties = this.network.getParent().getComponent("asset").playerController.scriptProperties;

            // UGameEngine::OnMoveToLocation 0x1047898c..0x104789a0.
            if (properties.get("bDesiredKeyboardMoving")) properties.set("bKeyboardMoving", true);
            if (properties.get("bDesiredJoypadMoving")) properties.set("bJoypadMoving", true);
            object.actor.goTo(destination);
        } else object.actor.getComponent<PawnMovementComponent>("pawnMovement").addMoveTo(object.position, destination);
    }

    protected readPawnDestination(packet: PacketReader, targetId: number): Vector3 {
        if (packet.getRemaining()) return setVector(new Vector3(), this.readLocation(packet));

        const target = this.network.actors.objects.get(targetId)?.position || this.network.actors.getActionTarget(targetId)?.getWorldPosition(new Vector3()); // C4 Engine 0x104135e0 reads dddddd, without the target location.

        return target ? new Vector3().copy(target) : null;
    }

    public async onMoveToPawn(packet: PacketReader) {
        const objectId = packet.d(), targetId = packet.d();
        const distance = packet.d();
        const current = this.readLocation(packet), position = { x: current.x, y: current.y, z: current.z }, destination = this.readPawnDestination(packet, targetId);
        const object = this.network.actors.objects.get(objectId);
        const target = this.network.actors.objects.get(targetId);

        if (!object || !destination) return;
        if (object.kind === "user") this.network.plugins.publishEvent("playerMove");
        this.network.combat.onPawnActionTarget(objectId, targetId);

        setVector(object.position, position);
        object.moveTime = this.network.getParent().getCurrentTime();
        object.moveOffset = Math.fround(distance);

        if (object.isDead) return;

        object.pendingAttack = null;
        this.network.combat.stopSkill(object.objectId);

        if (object.waitType === GamePackets.WaitType_T.WT_SITTING || object.waitType === GamePackets.WaitType_T.WT_START_FAKEDEATH || object.chairStaticObjectId) {
            object.waitType = GamePackets.WaitType_T.WT_STANDING;
            object.chairStaticObjectId = 0;
            this.network.combat.setIdleAnimation(object, false);
        }

        object.pendingFly = null;
        object.pendingVehicleMove = null;

        let origin = object.position;

        if (!target || !target.actor || !object.actor) {
            object.destination = destination;
            if (object.actor) object.actor.goTo(destination);
            if (!target) return;

            await Promise.all([object.actorReady, target.actorReady]);

            if (object.destination !== destination || object.isRemoved || target.isRemoved || object.isDead || !object.actor || !target.actor) return;
            origin = object.actor.position;
        } else {
            object.actor.getComponent<PawnMovementComponent>("pawnMovement").clearRotationCorrection();
            this.adjustPawnLocation(object, origin);
        }

        object.destination = null;
        object.pendingFly = null;
        object.pendingVehicleMove = null;
        const offset = Math.fround(distance);

        if (object.kind === "user") object.actor.goToActor(target.actor, offset);
        else object.actor.getComponent<PawnMovementComponent>("pawnMovement").addMoveToward(origin, target.actor, offset);
    }

    public onStopMove(packet: PacketReader) {
        const object = this.network.actors.objects.get(packet.d());

        if (!object) return;

        setVector(object.position, this.readLocation(packet));
        object.heading = packet.d() & 0xffff;
        object.pendingRotation = null;
        object.destination = null;
        object.pendingFly = null;
        object.pendingVehicleMove = null;

        if (!object.actor || object.isDead) return;

        this.adjustPawnLocation(object, object.position);
        object.actor.stopMove();
        this.stopActor(object.actor);
    }

    @minChronicle("C2")
    protected stopTeleportedActor(actor: BaseActor) { this.stopActor(actor); }

    public stopActor(actor: BaseActor, position?: GamePackets.Location_T) {
        if (actor === this.network.getParent().getComponent("render").player) actor.stopPlayerMove(); // AController::StopMove sends ValidatePosition at once
        actor.stopMoving(position);
    }

    public onValidateLocation(packet: PacketReader) {
        const object = this.network.actors.objects.get(packet.d());

        if (!object) return;

        setVector(object.position, this.readLocation(packet));
        object.moveTime = this.network.getParent().getCurrentTime();
        object.heading = packet.d() & 0xffff;

        const actor = object.actor;

        if (!actor) return;

        const controller = actor.getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (!controller || getProperty(controller, "bDead")) return;
        if (getProperty(controller, "WaitType") !== PStopType_T.STP_STAND) return;

        if (actor === this.network.getParent().getComponent("render").player) {
            actor.l2Teleport(object.position, null, false); // OnValidateLocation 0x1047359c: L2_Teleport and Rotation.Yaw only, MoveTo goes on.
            actor.setRotationYaw(object.heading);
            return;
        }

        // sync differs from retail but it makes the desync from server less jarring
        if (object.kind === "npc" && !object.isDead && !object.isSummon && !object.isInCombat && !object.pendingAttack && !object.pendingSkill && !object.skill && this.network.getTargetId() === object.objectId &&
            actor.getComponent<PawnMovementComponent>("pawnMovement").walkToValidatedLocation(object.position)) return;

        this.adjustPawnLocation(object, object.position);
        actor.validateLocation(object.position);
    }

    public onTeleport(packet: PacketReader) {
        const object = this.network.actors.objects.get(packet.d());

        if (!object) return;
        if (object.kind === "user") this.network.plugins.publishEvent("playerTeleported", undefined, false);

        setVector(object.position, this.readLocation(packet));
        const fast = packet.d() !== 0;
        object.destination = null;
        object.pendingFly = null;
        object.pendingVehicleMove = null;
        object.pendingRotation = null;
        this.network.combat.stopSkill(object.objectId);
        object.pendingAttack = null;
        object.pendingTransientSkills.length = 0;

        if (object.kind === "user") {
            this.network.actors.teleportGeneration++;
            this.network.actors.clearKnownObjects();
        }

        if (object.kind === "user" && this.network.actors.missingSector) {
            const render = this.network.getParent().getComponent("render");

            tmpTeleportPosition.copy(object.position);
            tmpTeleportPosition.z = Math.fround(tmpTeleportPosition.z + Math.fround(object.speeds.collisionHeight) + 10);
            render.player.l2Teleport(tmpTeleportPosition);
            void this.finishTeleport();
            return;
        }

        if (object.actor) {
            if (object.actor.getUnrealScriptProperty("Controller")) {
                object.actor.stopMove();
                this.stopTeleportedActor(object.actor);
            }
            tmpTeleportPosition.copy(object.position);
            tmpTeleportPosition.z = Math.fround(tmpTeleportPosition.z + Math.fround(object.speeds.collisionHeight) + 10);
            if (object.actor === this.network.getParent().getComponent("render").player) {
                this.teleportPosition.copy(tmpTeleportPosition);
                if (object.kind === "user") {
                    const render = this.network.getParent().getComponent("render"), game = this.network.session.game;

                    if (!fast && this.teleportPending) return;
                    if (!fast && render.screenFadeOut(1000, [0, 0, 0, 255], () => {
                        this.teleportPending = false;
                        render.resetScreenFade();
                        if (!this.network.actors.inWorld || this.network.session.game !== game || this.network.actors.objects.get(object.objectId) !== object) return;

                        render.player.l2Teleport(this.teleportPosition);
                        void this.finishTeleport();
                    })) {
                        this.teleportPending = true;
                        return;
                    }

                    if (this.teleportPending) {
                        this.teleportPending = false;
                        render.resetScreenFade();
                    }
                }
                object.actor.l2Teleport(tmpTeleportPosition);
            } else this.network.getParent().getComponent("physics").farMoveActor(object.actor, tmpTeleportPosition);
        }
        if (object.kind === "user") void this.finishTeleport();
    }

    public cancelTeleport(): void {
        this.teleportLoading = false;
        if (!this.teleportPending) return;

        this.teleportPending = false;
        this.network.getParent().getComponent("render").resetScreenFade();
    }

    protected async finishTeleport() {
        const render = this.network.getParent().getComponent("render");
        const asset = this.network.getParent().getComponent("asset");
        const generation = this.network.actors.teleportGeneration;
        const isRecovering = !!this.network.actors.missingSector;
        const [x, y] = render.getSectorId(render.player.position);
        const sectorName = `${x}_${y}`;

        if (this.network.isWorldLoading() && !this.teleportLoading && !this.network.session.replayLoading) {
            this.teleportLoading = true; // finishLoading gave up on this teleport and left its loading screen open.
            this.network.items.requestManorList();
        }

        if (!asset.hasSector(sectorName)) {
            this.teleportLoading = false;
            this.network.actors.missingSector = sectorName;
            this.network.actors.worldLevel = null;
            asset.playerController.setPawn(null);
            render.player.setUnrealScriptProperty("Level", null);
            if (render.player.ridePawn) render.player.ridePawn.setUnrealScriptProperty("Level", null);
            render.player.visible = false;
            render.setLevel(null);
            render.setZoneMusicEnabled(false);
            asset.setStreaming(render, false);
            this.network.session.game.appearing();
            this.network.actors.showMissingSector();
            return;
        }

        if (isRecovering) asset.setStreaming(render, true);

        const sector = render.getSector(render.player.position);
        const isLoading = isRecovering || !sector || !sector.staticMeshGroup || !render.isSectorWarm(sector); // LoadTeleportMap 0x10567fa0 only loads, with progress, a destination sector that is not resident

        render.cutCamera();

        if (isLoading) {
            this.teleportLoading = true;
            render.setZoneMusicEnabled(false);
            this.network.ui.showLoading(true);

            await waitForAreaLoad(asset, render, () => this.network.actors.inWorld && generation === this.network.actors.teleportGeneration, USE_VERY_NARROW_FOG_FOR_TELEPORT ? 1 : undefined);

            if (!this.network.actors.inWorld || generation !== this.network.actors.teleportGeneration) return;
            if (isRecovering) this.network.actors.resumeWorld(render.getSector(render.player.position));
        } else if ((sector.getMusicIdAt(render.player.position).musicId ?? -1) !== render.getActiveMusicId()) render.cancelMusic();

        this.network.actors.teleportInfoPending = true;
        this.network.session.game.appearing();

        // Lisvus Appearing sends the destination known list before UserInfo.
        while (this.network.actors.inWorld && generation === this.network.actors.teleportGeneration && (
            this.network.actors.teleportInfoPending || !render.areProgramsReady() || this.network.actors.npcSpawnCount > 0 || this.network.actors.npcSpawnWaiters.length > 0)) {
            if (this.teleportLoading) {
                setLoadingProgress(0.9, this.network.actors.teleportInfoPending ? loadingTexts.destinationResponse() : loadingTexts.nearbyCharacters(this.network.actors.npcSpawnCount + this.network.actors.npcSpawnWaiters.length));
            }
            await new Promise(resolve => setTimeout(resolve, 100));
        }

        if (!this.network.actors.inWorld || generation !== this.network.actors.teleportGeneration || !this.teleportLoading) return;

        this.teleportLoading = false;
        render.setZoneMusicEnabled(true);
        this.network.ui.showWorld();
    }

    public onBeginRotation(packet: PacketReader) {
        const objectId = packet.d();

        packet.d(); // OnStartRotating 0x73c9c0 ignores the initial heading.

        const direction = packet.d(), speed = packet.d();

        const object = this.network.actors.objects.get(objectId);

        if (!object) return;

        if (object.actor) object.actor.startRotating(direction, speed);
        else object.pendingRotation = { direction, speed };
    }

    public onStopRotation(packet: PacketReader) {
        const objectId = packet.d(), heading = packet.d();
        const speed = packet.getRemaining() === 0 ? 0 : packet.d();

        if (packet.getRemaining() > 0) packet.c();

        const object = this.network.actors.objects.get(objectId);

        if (!object) return;

        object.heading = heading & 65535;
        object.pendingRotation = null;
        if (object.actor) object.actor.finishRotating(heading, speed);
    }

    public onChangeMoveType(objectId: number, isRunning: boolean, environment: number) {
        const object = this.network.actors.objects.get(objectId);

        if (!object || object.isRunning === isRunning && object.environment === environment) return;
        if (!object.actor) this.advancePendingMovement(object);
        object.isRunning = isRunning;
        object.environment = environment;
        if (object.kind === "user") {
            this.isRunning = isRunning;
            this.network.ui.setRunning(isRunning, environment);
        }
        if (object.actor) {
            object.actor.setUnrealScriptProperty("Environment", environment);
            this.network.community.applySpeeds(object.actor, object.speeds, isRunning);
        }
    }

    public onChairSit(packet: PacketReader) {
        const objectId = packet.d(), staticObjectId = packet.d();

        if (objectId <= 0 || staticObjectId <= 0 || packet.getRemaining()) throw new Error("Invalid ChairSit payload.");

        const object = this.network.actors.objects.get(objectId);

        if (!object) return;

        const actor = object.actor;
        const chair = actor && this.network.getParent().getComponent("render").findLevelActorByRealId(staticObjectId);
        const isChair = chair && getProperty(chair, "L2ServerObjectType") === EL2ObjectType_T.EL2_CHAIR;

        object.destination = null;
        object.pendingFly = null;
        object.pendingVehicleMove = null;
        object.pendingAttack = null;
        this.network.combat.stopSkill(object.objectId);
        object.chairStaticObjectId = staticObjectId;
        object.waitType = GamePackets.WaitType_T.WT_SITTING;
        this.network.combat.setIdleAnimation(object, false);

        if (!actor) return;

        actor.stopMoving();
        if (isChair) this.placeInChair(object, chair);
        const animation = (actor.getUnrealScriptProperty("ChairSitAnimName") as string[])[actor.getUnrealScriptProperty("CurWeaponType") as number];

        if (animation.toLowerCase() !== "none") actor.playAnimation(animation, 0.1, actor.getUnrealScriptProperty("NonAttackSpeedRate") as number, false, true); // OnChairSitPacket 0x10481e38..0x10481e8e.
    }

    protected placeInChair(object: NetObject_T, chair: ScriptHost_T): void {
        const render = this.network.getParent().getComponent("render");
        const actor = object.actor, rotation = getProperty(chair, "Rotation") as Vector3Arr;
        const heading = (rotation[1] - 0x4000) & 65535;
        let distance = 17, adjustment = 0;

        // UGameEngine::OnChairSitPacket 0x751a95..0x751e2f.
        switch (actor.charClassId) {
            case PawnMeshType_T.MFighter: case PawnMeshType_T.MDwarf: break;
            case PawnMeshType_T.FFighter: adjustment = 1.5; break;
            case PawnMeshType_T.FDwarf: distance = 13; break;
            case PawnMeshType_T.FMagic: distance = 14; break;
            case PawnMeshType_T.MOrc: distance = 20; adjustment = 1.5; break;
            case PawnMeshType_T.MDarkElf: case PawnMeshType_T.FDarkElf: case PawnMeshType_T.MElf: case PawnMeshType_T.FElf: case PawnMeshType_T.MMagic: case PawnMeshType_T.FOrc: case PawnMeshType_T.MShaman: distance = 15; break;
            case PawnMeshType_T.FShaman: distance = 16; break;
        }

        tmpChairDirection.set(sinRotator(rotation[0] + 0x4000) * sinRotator(heading + 0x4000), sinRotator(rotation[0] + 0x4000) * sinRotator(heading), sinRotator(rotation[0]));
        tmpChairPosition.fromArray(getProperty(chair, "Location") as Vector3Arr).addScaledVector(tmpChairDirection, distance);
        const height = actor.getCollisionHeight(), centerZ = actor.position.z + height, query = tmpChairQuery;
        tmpChairPosition.z = actor.position.z;
        query.sourceActor = actor;
        query.extent.set(actor.getCollisionRadius(), actor.getCollisionRadius(), height);

        for (let i = 1; i <= 30; i++) {
            query.location.set(tmpChairPosition.x, tmpChairPosition.y, centerZ + i * 30);
            query.delta.set(0, 0, -i * 60);
            const hit = render.getPhysicsManager().singleLineCheck(query);

            if (!hit || hit.location.z === 0) continue;

            tmpChairPosition.copy(hit.location);
            tmpChairPosition.z -= height;
            const floorDistance = hit.time * 12;
            if (floorDistance < 1.9) tmpChairPosition.z += (2.4 + 1.9) * 0.5 - floorDistance;
            break;
        }

        tmpChairPosition.addScaledVector(tmpChairDirection, -adjustment);
        actor.teleportTo(tmpChairPosition);
        actor.setRotationYaw(heading);
        object.position.copy(tmpChairPosition);
        object.heading = heading;
        object.pendingRotation = null;
    }

    public onStaticObject(packet: PacketReader) {
        const staticObjectId = packet.d(), objectId = packet.d();

        if (staticObjectId <= 0 || objectId <= 0 || packet.getRemaining()) throw new Error("Invalid StaticObject payload.");

        this.network.actors.staticObjects.set(staticObjectId, objectId);
    }

    public onVehicleLocation(packet: PacketReader, isStopped: boolean) {
        if (!isStopped && packet.getRemaining() === 16) {
            packet.skip(16); // Engine 0x10403fc0 only logs dddd.
            return;
        }
        if (this.network.actors.missingSector) return;

        const info = GamePackets.readVehicleLocation(packet);

        if (isStopped && this.vehicles.get(info.objectId)?.actor) return; // UGameEngine::OnVehicleInfo 0x10475daa.

        let vehicle = this.vehicles.get(info.objectId);

        if (!vehicle) {
            vehicle = { actor: null, actorReady: null, objectId: info.objectId, position: new Vector3(), heading: 0, destination: null, moveSpeed: 0, rotationSpeed: 0, isStarted: false, riders: new Map() };
            this.vehicles.set(info.objectId, vehicle);
            vehicle.actorReady = this.enterVehicle(vehicle);
        }

        setVector(vehicle.position, info);
        vehicle.heading = info.heading;
        if (vehicle.actor) {
            const actor = vehicle.actor, physics = this.network.getParent().getComponent("physics");
            const rotation = (actor.getUnrealScriptProperty("Rotation") as Vector3Arr).slice() as Vector3Arr;

            if (!actor.position.equals(vehicle.position)) physics.farMoveActor(actor, vehicle.position);
            if (rotation[1] !== vehicle.heading + 16384) {
                rotation[1] = vehicle.heading + 16384;
                physics.rotateActor(actor, rotation);
            }
        }

        if (isStopped) vehicle.destination = null; // L2BoatInstance.sendInfo follows VehicleInfo with VehicleDeparture while moving.
    }

    protected async enterVehicle(vehicle: NetVehicle_T): Promise<void> {
        const asset = this.network.getParent().getComponent("asset"), render = this.network.getParent().getComponent("render");
        const library = await asset.loadVehicle();

        while (!this.network.actors.worldLevel && this.vehicles.get(vehicle.objectId) === vehicle) await new Promise(resolve => setTimeout(resolve, 50));
        if (this.vehicles.get(vehicle.objectId) !== vehicle) return;

        const actor = new Vehicle(library, vehicle.objectId, render);
        actor.setLocation(vehicle.position, vehicle.heading);
        render.scene.add(actor);
        const physics = this.network.getParent().getComponent("physics");
        physics.registerSimulationObjects(actor);
        if (render.getLevel()) {
            const level = render.getLevel().levelInfoActor;
            actor.setUnrealScriptProperty("Level", level as any);
            physics.setPawnLevel(actor, level as any);
            physics.setPawnZone(actor, false, true);
            physics.setPawnVolumes(actor);
        }
        actor.beginPlay();
        if (vehicle.destination) actor.startTrip(vehicle.destination, vehicle.moveSpeed, vehicle.rotationSpeed);
        render.queueShaderCompile(actor);
        render.needsUpdate = true;
        vehicle.actor = actor;
        for (const objectId of vehicle.riders.keys()) {
            this.placeVehicleRider(vehicle, objectId);
            const object = this.network.actors.objects.get(objectId), move = object?.pendingVehicleMove;

            if (move && move.vehicleId === vehicle.objectId) this.moveInVehicle(object, move.vehicleId, move.position);
        }
    }

    public leaveDestroyedVehicle(objectId: number): void {
        const vehicle = this.getVehicleActor(objectId), player = this.network.getParent().getComponent("render").player;

        if (vehicle && player && player.getBaseActor() === vehicle) player.setBase(null); // ULevel::DestroyActor unbases riders through APawn::SetBase, which reports getting off.
    }

    public removeVehicle(objectId: number): void {
        const vehicle = this.vehicles.get(objectId);

        if (!vehicle) return;

        this.vehicles.delete(objectId);
        for (const object of this.network.actors.objects.values())
            if (object.pendingVehicleMove && object.pendingVehicleMove.vehicleId === objectId) object.pendingVehicleMove = null;
        if (!vehicle.actor) return;

        this.network.getParent().getComponent("physics").unregisterSimulationObjects(vehicle.actor);
        vehicle.actor.removeFromParent();
        vehicle.actor.release();
        this.network.getParent().getComponent("render").needsUpdate = true;
    }

    public onVehicleDeparture(packet: PacketReader) {
        const departure = GamePackets.readVehicleDeparture(packet);
        const vehicle = this.vehicles.get(departure.objectId);

        if (!vehicle) return;

        vehicle.moveSpeed = departure.moveSpeed;
        vehicle.rotationSpeed = departure.rotationSpeed;
        vehicle.destination = setVector(vehicle.destination || new Vector3(), departure);
        if (vehicle.actor) vehicle.actor.startTrip(vehicle.destination, vehicle.moveSpeed, vehicle.rotationSpeed);
    }

    public onVehicleStarted(packet: PacketReader) {
        const objectId = packet.d(), state = packet.d();

        if (state !== 0 && state !== 1) throw new Error(`Invalid VehicleStarted state '${state}'.`);

        const vehicle = this.vehicles.get(objectId);

        if (vehicle) vehicle.isStarted = state === 1;
        this.isVehicleStarted = state === 1;
        this.network.getParent().getComponent("render").audioManager.endTrack(); // OnVehicleStartPacket 0x10477210
    }

    public resetVehicleStatus(): void {
        this.isVehicleStarted = false;
        this.network.getParent().getComponent("render").setVehicleMusicEnabled(false);
    }

    public updateVehicles(deltaTime: number) {
        for (const vehicle of this.vehicles.values()) {
            if (!vehicle.actor) continue;

            vehicle.actor.tick(deltaTime / 1000);
            vehicle.position.copy(vehicle.actor.position);
            vehicle.heading = (vehicle.actor.getUnrealScriptProperty("Rotation") as number[])[1] - 16384;
            if (!vehicle.actor.getUnrealScriptProperty("bTrip")) vehicle.destination = null;
        }

        const render = this.network.getParent().getComponent("render");

        render.setVehicleMusicEnabled(this.isVehicleStarted && !!render.player.getUnrealScriptProperty("bGetOnVehicle")); // Tick 0x10597ae0
    }

    protected setVehicleRider(vehicle: NetVehicle_T, objectId: number, local: GamePackets.Location_T) {
        for (const other of this.vehicles.values()) if (other !== vehicle) other.riders.delete(objectId);

        setVector(vehicle.riders.get(objectId) || vehicle.riders.set(objectId, new Vector3()).get(objectId), local);
    }

    public placeVehicleRider(vehicle: NetVehicle_T, objectId: number) {
        const object = this.network.actors.objects.get(objectId);
        const isLocal = objectId === this.network.actors.userId;

        if (!object || !object.actor || !vehicle.actor || isLocal && !this.network.isPlayingReplay()) return;

        const base = object.actor.getBaseActor();

        if (base && (isLocal ? base === vehicle.actor : (base as any).isVehicle)) return;

        const local = vehicle.riders.get(objectId), rotation = vehicle.actor.getUnrealScriptProperty("Rotation") as number[];
        const sine = sinRotator(rotation[1]), cosine = sinRotator(rotation[1] + 16384);
        const location = new Vector3(Math.fround(local.x * cosine - local.y * sine), Math.fround(local.x * sine + local.y * cosine), local.z).add(vehicle.actor.position);

        // UGameEngine::OnGetOnVehicle 0x1047618d..0x104761e9 passes the center plus10 to FarMoveActor.
        location.z += 10;
        if (isLocal) {
            location.z -= object.actor.getCollisionHeight();
            object.actor.setUnrealScriptProperty("bGetOnVehicle", true);
            object.actor.l2Teleport(location, vehicle.actor);
        } else this.network.getParent().getComponent("physics").farMoveActor(object.actor, location);

        object.position.copy(object.actor.position);
        object.destination = null;
        object.pendingFly = null;
    }

    public getVehicleIdOf(objectId: number): number {
        for (const vehicle of this.vehicles.values())
            if (vehicle.riders.has(objectId)) return vehicle.objectId;

        return 0;
    }

    public getVehicleActor(objectId: number): Vehicle | null { return this.vehicles.get(objectId)?.actor || null; }

    public onGetOnVehicle(packet: PacketReader) {
        const rider = GamePackets.readVehicleRider(packet);
        const vehicle = this.vehicles.get(rider.vehicleId);

        this.network.actors.withActor(rider.objectId, actor => actor.setUnrealScriptProperty("bGetOnVehicle", true)); // UGameEngine::OnGetOnVehicle 0x104760e2.
        if (!vehicle) return;

        this.setVehicleRider(vehicle, rider.objectId, rider);
        this.placeVehicleRider(vehicle, rider.objectId);
    }

    public onGetOffVehicle(packet: PacketReader) {
        const rider = GamePackets.readVehicleRider(packet);
        const vehicle = this.vehicles.get(rider.vehicleId);
        const object = this.network.actors.objects.get(rider.objectId);

        if (vehicle) vehicle.riders.delete(rider.objectId);
        if (!object) return;
        object.pendingVehicleMove = null;

        if (!object.actor) {
            if (!vehicle) return;
            setVector(object.position, rider);
            object.position.z -= object.speeds.collisionHeight;
            object.destination = null;
            object.pendingFly = null;
            return;
        }
        object.actor.setUnrealScriptProperty("bGetOnVehicle", false); // UGameEngine::OnGetOffVehicle 0x10476264.

        if (rider.objectId === this.network.actors.userId) {
            if (!this.network.isPlayingReplay()) return;
            const location = setVector(new Vector3(), rider);

            location.z -= object.actor.getCollisionHeight();
            object.actor.l2Teleport(location);
        } else {
            if (!vehicle || !vehicle.actor) return;

            this.network.getParent().getComponent("physics").farMoveActor(object.actor, setVector(new Vector3(), rider));
        }
        object.position.copy(object.actor.position);
        object.destination = null;
        object.pendingFly = null;
    }

    public onMoveToLocationInVehicle(packet: PacketReader) {
        const move = GamePackets.readVehicleRiderMove(packet);
        const vehicle = this.vehicles.get(move.vehicleId), object = this.network.actors.objects.get(move.objectId);

        if (!vehicle || !object) return;

        const destination = setVector(new Vector3(), move.destination);

        if (object.objectId === this.network.actors.userId && this.network.isPlayingReplay()) {
            if (!vehicle.actor || object.actor.getBaseActor() !== vehicle.actor) {
                this.setVehicleRider(vehicle, object.objectId, move.origin);
                this.placeVehicleRider(vehicle, object.objectId);
            }
            if (!vehicle.actor) {
                object.pendingVehicleMove = { vehicleId: move.vehicleId, position: destination };
                return;
            }
        }
        this.moveInVehicle(object, move.vehicleId, destination);
    }

    public moveInVehicle(object: NetObject_T, vehicleId: number, position: Vector3): void {
        object.destination = null;
        object.pendingFly = null;
        object.pendingVehicleMove = null;

        if (!object.actor) {
            if (!object.isDead) object.pendingVehicleMove = { vehicleId, position };
            return;
        }

        object.actor.getComponent<PawnMovementComponent>("pawnMovement").moveInVehicle(vehicleId, position);
    }

    public onStopMoveInVehicle(packet: PacketReader) {
        const stop = GamePackets.readVehicleRiderStop(packet);
        const vehicle = this.vehicles.get(stop.vehicleId), object = this.network.actors.objects.get(stop.objectId);

        if (!vehicle || !object) return;

        if (!object.actor) {
            this.moveInVehicle(object, stop.vehicleId, setVector(new Vector3(), stop));
            return;
        }

        const controller = object.actor.getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (getProperty(controller, "bDead")) return;
        // UGameEngine::OnStopMoveInVehicle 0x104767c0: local StopMove, no heading assignment.
        if (stop.objectId === this.network.actors.userId) {
            if (this.network.isPlayingReplay() && (!vehicle.actor || object.actor.getBaseActor() !== vehicle.actor)) {
                this.setVehicleRider(vehicle, stop.objectId, stop);
                this.placeVehicleRider(vehicle, stop.objectId);
            }
            object.destination = null;
            object.pendingVehicleMove = null;
            object.actor.stopMoving();
            return;
        }

        this.moveInVehicle(object, stop.vehicleId, setVector(new Vector3(), stop));
    }

    public onValidateLocationInVehicle(packet: PacketReader) {
        const stop = GamePackets.readVehicleRiderStop(packet);
        const vehicle = this.vehicles.get(stop.vehicleId), object = this.network.actors.objects.get(stop.objectId);

        if (!vehicle || !object || !object.actor) return;

        const isLocalReplay = stop.objectId === this.network.actors.userId && this.network.isPlayingReplay();

        if (isLocalReplay) {
            this.setVehicleRider(vehicle, stop.objectId, stop);
            object.actor.setUnrealScriptProperty("bGetOnVehicle", true);
        }
        if (!vehicle.actor) return;

        const actor = object.actor, controller = actor.getUnrealScriptProperty("Controller") as ScriptHost_T;

        if (!controller || getProperty(controller, "bDead")) return;

        if (actor !== this.network.getParent().getComponent("render").player) {
            this.setVehicleRider(vehicle, stop.objectId, stop);
            return;
        }

        const rotation = vehicle.actor.getUnrealScriptProperty("Rotation") as number[];
        const sine = sinRotator(rotation[1]), cosine = sinRotator(rotation[1] + 16384);

        tmpVehicleLocation.set(Math.fround(stop.x * cosine - stop.y * sine), Math.fround(stop.x * sine + stop.y * cosine), stop.z).add(vehicle.actor.position);

        tmpVehicleLocation.z -= actor.getCollisionHeight();
        object.position.copy(tmpVehicleLocation);
        actor.l2Teleport(object.position, vehicle.actor);
        object.heading = stop.heading;
        actor.setRotationYaw(stop.heading);
    }

    public onRide(packet: PacketReader) { this.setRide(GamePackets.readRide(packet)); }

    public setRide(ride: GamePackets.Ride_T): void {
        if (ride.objectId === this.network.actors.userId) {
            this.isMounted = ride.isMounted;
            this.network.actors.updateMountable();
        }

        if (this.network.actors.missingSector) return;

        const previous = this.mounts.get(ride.objectId);

        if (!ride.isMounted) {
            this.mounts.delete(ride.objectId);
            this.endRide(ride.objectId);
            return;
        }

        if (previous && previous.mountType === ride.mountType) {
            if (previous.npcId <= 0 && ride.npcId > 0) previous.npcId = ride.npcId;
            return;
        }
        if (ride.mountType !== GamePackets.MountType_T.STRIDER && ride.mountType !== GamePackets.MountType_T.WYVERN) throw new Error(`Unsupported mount type '${ride.mountType}'.`);

        this.endRide(ride.objectId);
        this.mounts.set(ride.objectId, ride);
        void this.enterRide(ride);
    }

    public async enterRide(ride: GamePackets.Ride_T): Promise<void> {
        const object = this.network.actors.objects.get(ride.objectId);

        if (!object?.actor || this.mounts.get(ride.objectId) !== ride || this.pendingMounts.has(ride) || this.riders.has(ride.objectId)) return;

        this.pendingMounts.add(ride);
        try { await this.attachMount(ride, object); }
        finally { this.pendingMounts.delete(ride); }
    }

    protected async attachMount(ride: GamePackets.Ride_T, object: NetObject_T): Promise<void> {
        const render = this.network.getParent().getComponent("render"), physics = this.network.getParent().getComponent("physics");
        const rider = object.actor;

        await this.network.actors.appearanceLoads.get(rider);
        if (this.mounts.get(ride.objectId) !== ride || object.isRemoved) return;

        const className = ride.mountType === GamePackets.MountType_T.STRIDER ? "LineageMonster.strider" : "LineageMonster.wyvern"; // RiderEnter 0x105efadd
        const mount = await this.network.getParent().getComponent("asset").spawnPawnClass(render, className, rider.position.clone(), object.kind === "user" ? new Player(render) : new BaseActor(render), ride.npcId);

        if (this.mounts.get(ride.objectId) !== ride || object.isRemoved) {
            render.removePawn(mount);
            return;
        }

        const isFlying = ride.mountType === GamePackets.MountType_T.WYVERN;
        mount.teleportTo(rider.position.clone(), true);

        if (!mount.attachObjectToBone(rider, "Bone15")) {
            render.removePawn(mount);
            throw new Error(`Mount '${ride.npcId}' cannot attach '${rider.name}' to Bone15.`);
        }

        // RiderEnter 0x105efd4d uses mesh Origin.Z; placeMeshes already adds CollisionHeight.
        rider.position.set(0, 0, rider.getComponent<any>("animation").getMeshes()[0].meshOrigin.z - rider.getCollisionHeight());
        rider.rotation.set(0, 0, -Math.PI / 2);

        mount.copyMovement(rider);
        mount.setUnrealScriptProperty("bHidden", rider.getUnrealScriptProperty("bHidden"));
        rider.stopMoving();
        physics.removePawn(rider);
        for (const child of rider.children) physics.registerSimulationObjects(child);
        rider.setUnrealScriptProperty("bRide", true);
        rider.setUnrealScriptProperty("CurRideType", ride.mountType);
        mount.setUnrealScriptProperty("bCanBeBaseForPawns", true); // RiderEnter C4 0x105efc4b
        mount.ridePawn = rider;
        mount.rideType = ride.mountType;
        mount.name = object.name;
        mount.copyRotation(rider);
        mount.setFlying(isFlying);
        this.riders.set(ride.objectId, rider);
        object.actor = mount;
        object.appendixState = 0;
        if (object.pendingTeam !== null) this.network.combat.updateTeam(object, object.pendingTeam);
        for (const movement of physics.getPhysicsComponents<PawnMovementComponent>("pawnMovement")) {
            movement.replaceTarget(rider, mount);
            movement.getParent().findComponent<PawnAttackComponent>("pawnAttack")?.replaceTarget(rider, mount);
        }
        for (const projectile of physics.getPhysicsComponents<NProjectileComponent>("nProjectile")) projectile.replaceTarget(rider, mount);
        render.replaceRetainedSkillTargets(rider, mount);
        this.network.combat.updateAbnormalState(object);
        mount.getComponent<NpcLifecycleComponent>("npcLifecycle").setControllerState(object.waitType, object.isInCombat);
        if (object.environment !== null) mount.setUnrealScriptProperty("Environment", object.environment);
        this.network.community.applySpeeds(mount, object.speeds, object.isRunning);
        if (object.kind === "user") render.setPlayer(mount as Player);
        mount.playMovementAnimation("idle");
        if (object.isDead) mount.playDeathAnimation(() => { });
    }

    public endRide(objectId: number): void {
        const rider = this.riders.get(objectId), object = this.network.actors.objects.get(objectId);

        if (object) object.pendingTeam = null;
        if (!rider || !object) return;

        const render = this.network.getParent().getComponent("render"), mount = object.actor;
        const position = mount.position.clone();

        mount.getComponent<PawnAttackComponent>("pawnAttack").detachSkillVisuals();
        mount.detachBoneObject(rider);
        mount.ridePawn = null;
        rider.setUnrealScriptProperty("bRide", false);
        rider.setUnrealScriptProperty("CurRideType", 0);
        render.scene.add(rider);
        object.actor = rider;
        object.appendixState = rider.findComponent<PawnAppendixComponent>("pawnAppendix")?.getAppendixState() || 0;
        this.riders.delete(objectId);
        this.network.combat.updateAbnormalState(object);
        this.network.getParent().getComponent("physics").addPawn(rider);
        if (object.kind === "user") render.setPlayer(rider as Player);
        this.network.community.applySpeeds(rider, object.speeds, object.isRunning);
        if (object.environment !== null) rider.setUnrealScriptProperty("Environment", object.environment);
        rider.teleportTo(position, true);
        rider.copyRotation(mount);
        if (!object.isDead) rider.getComponent<NpcLifecycleComponent>("npcLifecycle").resetDeath(); // RiderEnd plays only GetCurWaitAnimName, C4 0x105e44f1
        this.network.combat.setIdleAnimation(object);
        if (object.isDead) rider.playDeathAnimation(() => { });
        if (!object.isDead) rider.copyMovement(mount);
        for (const movement of this.network.getParent().getComponent("physics").getPhysicsComponents<PawnMovementComponent>("pawnMovement")) {
            movement.replaceTarget(mount, rider);
            movement.getParent().findComponent<PawnAttackComponent>("pawnAttack")?.replaceTarget(mount, rider);
        }
        for (const projectile of this.network.getParent().getComponent("physics").getPhysicsComponents<NProjectileComponent>("nProjectile")) projectile.replaceTarget(mount, rider);
        render.replaceRetainedSkillTargets(mount, rider);
        render.removePawn(mount);
    }

    public onFlyToLocation(packet: PacketReader) {
        const fly = GamePackets.readFlyToLocation(packet);
        const object = this.network.actors.objects.get(fly.objectId);

        if (!object) return;

        if (object.waitType === GamePackets.WaitType_T.WT_SITTING || object.waitType === GamePackets.WaitType_T.WT_START_FAKEDEATH || object.chairStaticObjectId) {
            object.waitType = GamePackets.WaitType_T.WT_STANDING;
            object.chairStaticObjectId = 0;
            this.network.combat.setIdleAnimation(object, false);
        }

        object.pendingAttack = null;
        this.network.combat.stopSkill(object.objectId);

        if (object.isDead) return;

        this.adjustPawnLocation(object, fly.origin);
        object.pendingVehicleMove = null;
        object.pendingFly = object.actor ? null : { origin: setVector(new Vector3(), fly.origin), destination: setVector(new Vector3(), fly.destination) };
        setVector(object.position, fly.destination);
        object.destination = null;

        if (object.actor) {
            if (object.kind === "user") object.actor.flyTo(object.position);
            else object.actor.addFlyTo(setVector(tmpTeleportPosition, fly.origin), object.position);
        }
    }

    protected placeObserver(position: GamePackets.Location_T, isObserving: boolean, heading?: number) {
        const player = this.network.getParent().getComponent("render").player;
        const user = this.network.actors.objects.get(this.network.actors.userId);

        this.network.actors.clearKnownObjects(); // L2PcInstance.enterObserverMode/leaveObserverMode drop the known list without DeleteObject.
        setVector(user.position, position);
        user.destination = null;
        user.pendingFly = null;
        user.pendingVehicleMove = null;
        player.visible = !isObserving;
        player.teleportTo(user.position, true);
        this.network.getParent().getComponent("input").resetFollowCamera(heading);
    }

    public onObservationMode(packet: PacketReader) {
        const info = GamePackets.readObservationMode(packet);

        this.observation = { x: info.x, y: info.y, z: info.z };
        this.placeObserver(info, true, info.heading);
        this.network.ui.setObservationMode(true);
    }

    public startReplayObservation(position: GamePackets.Location_T) {
        this.observation = { x: position.x, y: position.y, z: position.z };
        this.network.getParent().getComponent("render").player.visible = false;
    }

    public onObservationReturn(packet: PacketReader) {
        const position = GamePackets.readPoint(packet);

        this.observation = null;
        this.placeObserver(position, false);
        this.network.ui.setObservationMode(false);
    }

    public onCameraMode(packet: PacketReader) {
        this.cameraMode = packet.d();
        const controller = this.network.getParent().getComponent("asset").playerController;

        if (!controller.setCameraMode(this.cameraMode)) return;
        if (this.cameraMode === 1 || !this.network.session.game.isPlayingReplay()) this.network.ui.setHUDVisible(this.cameraMode !== 1);
    }

    public getVehicleId() { return this.getVehicleIdOf(this.network.actors.userId); }

    public getMount(objectId: number) { return this.mounts.get(objectId) || null; }

    public isObserving() { return this.observation !== null; }

    public getSpecialCamera() { return this.specialCamera; }

    public getCameraMode() { return this.cameraMode; }

    public requestGetOnVehicle(vehicleId: number, position: GamePackets.Location_T) { if (this.network.actors.inWorld && this.vehicles.has(vehicleId)) this.network.session.game.requestGetOnVehicle(vehicleId, position); }

    public requestGetOffVehicle(vehicleId: number, position: GamePackets.Location_T) { if (this.network.actors.inWorld) this.network.session.game.requestGetOffVehicle(vehicleId, position); }

    public observerReturn() { if (this.network.actors.inWorld && this.observation) this.network.session.game.observerReturn(); }

    public startRotating(heading: number, side: number) { if (this.network.actors.inWorld) this.network.session.game.startRotating(heading, side); }

    public finishRotating(heading: number, unknown: number) { if (this.network.actors.inWorld) this.network.session.game.finishRotating(heading, unknown); }

    public requestRecordInfo() { if (this.network.actors.inWorld) this.network.session.game.requestRecordInfo(); }

    public requestShowMiniMap() { if (this.network.actors.inWorld) this.network.session.game.requestShowMiniMap(); }

    public requestMoveInVehicle(vehicle: Vehicle, destination: Vector3) {
        if (!this.network.actors.inWorld) return;

        const player = this.network.getParent().getComponent("render").player;

        vehicle.getLocalLocation(destination, tmpVehicleLocation);
        tmpVehicleOrigin.fromArray(player.getUnrealScriptProperty("Location") as number[]);
        vehicle.getLocalLocation(tmpVehicleOrigin, tmpVehicleOrigin);
        this.network.session.game.requestMoveToLocationInVehicle(vehicle.getUnrealScriptProperty("L2ServerObjectID") as number, tmpVehicleLocation, tmpVehicleOrigin);
    }

    public cannotMoveInVehicle(vehicle: Vehicle, position: Vector3) {
        if (!this.network.actors.inWorld) return;

        vehicle.getLocalLocation(position, tmpVehicleLocation);
        this.network.session.game.cannotMoveAnymoreInVehicle(vehicle.getUnrealScriptProperty("L2ServerObjectID") as number, tmpVehicleLocation, this.network.getParent().getComponent("render").player.getRotationYaw());
    }
}

export default NetworkMovement;
