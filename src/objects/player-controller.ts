import { NativeFunctionIndex_T } from "../ue-script/native-function-index";
import UnScriptVM, { getProperty, setProperty, getLatentAction, resetLatentAction, ScriptHost_T, ScriptNativeCall_T, ScriptValue_T } from "../ue-script/vm";
import type { DecodeLibrary, Vector3Arr } from "@l2js/engine";
import type BaseActor from "../base-actor";
import type NpcLifecycleComponent from "./components/npc-lifecycle-component";
import { EPhysics_T } from "@l2js/engine/contracts/actor";
import UNativeRegistry from "../ue-script/native-registry";
import type PawnMovementComponent from "../physics/components/pawn-movement-component";
import { GameObject, COMPONENT_EVENT_NOT_HANDLED } from "../game/components";
import { ScriptComponent } from "../game/script-component";
import ActorOwnershipComponent, { setActorOwner, type OwnedActor_T } from "./components/actor-ownership-component";
import { setScriptObjectProperty } from "./actor-properties";
import { findScriptPropertyKey, getScriptPropertyName } from "../ue-script/script-properties";

const f = Math.fround;
const KEYBOARD_TURNING_INTERVAL = f(0.1);

export enum KeyboardMoveDirection_T { Forward = 1, Right = 2, Backward = 4, Left = 8, Up = 16, Down = 32 }
const sideDirections = KeyboardMoveDirection_T.Left | KeyboardMoveDirection_T.Right;
const verticalDirections = KeyboardMoveDirection_T.Up | KeyboardMoveDirection_T.Down;

function getKeyboardMovingYaw(flags: number): number {
    switch (flags & ~sideDirections) {
        case KeyboardMoveDirection_T.Forward: return 0;
        case KeyboardMoveDirection_T.Backward: return 32768;
        default: return null;
    }
}

function getKeyboardMovingDirection(flags: number, rotation: Vector3Arr): Vector3Arr {
    const vector = UNativeRegistry.getNativeFunc("Rotator2Vector"), normal = UNativeRegistry.getNativeFunc(226);
    let direction: Vector3Arr = [0, 0, 0];

    if (flags & KeyboardMoveDirection_T.Forward) direction = vector([rotation[0], rotation[1], 0]) as Vector3Arr;
    else if (flags & KeyboardMoveDirection_T.Backward) direction = vector([-rotation[0] | 0, rotation[1] + 32768 | 0, 0]) as Vector3Arr;

    if (flags & sideDirections) {
        const side = vector([0, rotation[1] + (flags & KeyboardMoveDirection_T.Right ? 16384 : -16384) | 0, 0]) as Vector3Arr;

        direction = normal(direction) as Vector3Arr;
        direction = [f(direction[0] + side[0]), f(direction[1] + side[1]), f(direction[2] + side[2])];
    }

    if (flags & verticalDirections) {
        direction = normal(direction) as Vector3Arr;
        direction[2] = f(direction[2] + (flags & KeyboardMoveDirection_T.Up ? 1 : -1));
    }

    return normal(direction) as Vector3Arr;
}

export class PlayerController extends GameObject implements ScriptHost_T {
    public readonly scriptClassId: string;
    public readonly scriptProperties = new Map<string, ScriptValue_T>();
    public isEnterChatting = false;
    protected joypadAxes = [0, 0];
    protected readonly joypadInterval: number = 2;
    protected readonly scriptVM: UnScriptVM;

    public constructor(library: DecodeLibrary, vm: UnScriptVM = new UnScriptVM(library)) {
        super();

        (this as any).isPlayerController = true;
        this.scriptClassId = Object.keys(library.scriptClasses).find(id => id.toLowerCase() === "engine.lineageplayercontroller");

        if (!this.scriptClassId) throw new Error("UnrealScript class 'Engine.LineagePlayerController' is missing.");

        this.scriptVM = vm.registerLibrary(library);
        vm.initializeHost(this, library);

        const script = this.addComponent(new ScriptComponent(this.scriptVM, classId => {
            debugger;
            throw new Error(`Player controller object construction for '${classId}' is not implemented.`);
        }, this.scriptClassId, false));

        this.addComponent(new ActorOwnershipComponent());
        script.beginPlay();
    }

    public call(name: string, args: ScriptValue_T[] = []): ScriptValue_T { return this.scriptVM.call(this, name, args); }
    public initInputSystem(): void {
        this.call("InitInputSystem");
    }
    public processState(deltaTime: number): void { this.scriptVM.processState(this, deltaTime); }
    public updateTimers(deltaTime: number): void { this.getComponent<ScriptComponent>("script").updateTimers(deltaTime); }

    public getUnrealScriptProperty(id: string): ScriptValue_T {
        if (this.scriptProperties.has(id)) return this.scriptProperties.get(id);

        const key = findScriptPropertyKey(this.scriptProperties, getScriptPropertyName(id));

        return key === undefined ? null : this.scriptProperties.get(key);
    }

    public setUnrealScriptProperty(id: string, value: ScriptValue_T): void { setScriptObjectProperty(this, id, value); }

    public setLevel(level: ScriptHost_T): void {
        const previous = this.getUnrealScriptProperty("Level") as ScriptHost_T;
        if (previous === level) return;

        if (previous) this.removeController(previous);
        this.setUnrealScriptProperty("Level", level);

        if (!level) return;
        const script = this.getComponent<ScriptComponent>("script");

        if (script.getHasBegunPlay()) this.addController(level);
        else script.beginPlay();
    }

    protected addController(level: ScriptHost_T): void {
        const first = getProperty(level, "ControllerList");

        if (first === this) return;
        this.setUnrealScriptProperty("NextController", first);
        setProperty(level, "ControllerList", this);
    }

    protected removeController(level: ScriptHost_T): void {
        let next = getProperty(level, "ControllerList") as ScriptHost_T;

        if (next === this) setProperty(level, "ControllerList", this.getUnrealScriptProperty("NextController"));
        else while (next) {
            const controller = getProperty(next, "NextController") as ScriptHost_T;

            if (controller === this) {
                setProperty(next, "NextController", this.getUnrealScriptProperty("NextController"));
                break;
            }
            next = controller;
        }
        this.setUnrealScriptProperty("NextController", null);
    }

    public setPawn(pawn: BaseActor): void {
        const previous = this.scriptProperties.get("Pawn") as BaseActor, target = this.scriptProperties.get("ViewTarget");

        if (!pawn && previous) {
            this.setCameraMode(0);
            this.scriptVM.gotoState(this, "None");
            this.scriptVM.invokeNative(this, this, NativeFunctionIndex_T.SetTimer, "SetTimer", [0, false]);
            if (this.scriptOwner) setActorOwner(this, null);

            const ownership = this.getComponent<ActorOwnershipComponent>("actorOwnership"),
                arrChildren = this.scriptProperties.get("Child") as OwnedActor_T[];

            for (let index = arrChildren.length - 1; index >= 0; index--)
                if (arrChildren[index]) ownership.loseScriptChild(arrChildren[index]);

            arrChildren.length = 0;
            previous.getComponent<NpcLifecycleComponent>("npcLifecycle").setController(null);
        }

        this.scriptProperties.set("Pawn", pawn);
        this.setLevel(pawn ? pawn.getUnrealScriptProperty("Level") as ScriptHost_T : null);
        if (pawn) pawn.getComponent<NpcLifecycleComponent>("npcLifecycle").setController(this);
        if (!pawn || !target || target === previous || target === this) this.scriptProperties.set("ViewTarget", pawn || this);
    }

    public setCameraMode(mode: number): boolean { // UGameEngine::OnCameraMode 0x10477410..0x104776f5.
        const properties = this.scriptProperties, pawn = properties.get("Pawn") as BaseActor;

        if (!pawn || !properties.get("Level")) return false;

        const walking = mode === 1;

        if (!walking && !properties.get("bCameraWalking")) return false;

        properties.set("bCameraWalking", walking);
        properties.set("bUseAutoTrackingPawn", false);
        if (walking) properties.set("CameraModeTarget", null);

        pawn.setUnrealScriptProperty("Physics", walking ? EPhysics_T.PHYS_Flying : EPhysics_T.PHYS_Walking);
        pawn.setUnrealScriptProperty("Environment", walking ? 2 : 0);
        pawn.setUnrealScriptProperty("fMaxAirSpeed", walking ? 800 : 120);
        pawn.setUnrealScriptProperty("AirSpeed", walking ? 0 : 120);

        const index = walking ? 1 : 0;
        const disableZoom = !!((properties.get("FixedDefaultCameraDisableZoom") as number[])[index] & 1);

        for (const field of ["Yaw", "Pitch", "Dist"]) {
            properties.set(`DefaultCamera${field}`, (properties.get(`FixedDefaultCamera${field}`) as number[])[index]);
            properties.set(`bUseDefaultCamera${field}`, true);
        }

        properties.set("CameraViewHeightAdjust", (properties.get("FixedDefaultCameraViewHeight") as number[])[index]);
        properties.set("bDisableZoom", disableZoom);
        properties.set("bCameraMovingToDefault", true);
        pawn.setUnrealScriptProperty("bHidden", walking || disableZoom);
        if (!walking) {
            const rotation = pawn.getUnrealScriptProperty("Rotation") as number[];

            properties.set("SavedViewTargetYaw", rotation[1]);
            properties.set("SavedViewTargetPitch", rotation[0]);
        }

        this.isEnterChatting = walking;
        return true;
    }

    public resetKeyboardMoving(direction: number, pressed: boolean, quickRelease = false): Vector3Arr | null | undefined { // ALineagePlayerController::ResetKeyboardMoving 0x10538ea0..0x10539470, network/replay paths.
        const properties = this.scriptProperties, pawn = properties.get("Pawn") as BaseActor;

        if (!pawn) throw new Error(`Keyboard movement requires a pawn.`);

        const previous = properties.get("KeyboardMovingDirFlg") as number,
            flags = pressed ? previous | direction : previous & (direction ^ 255);

        properties.set("KeyboardMovingDirFlg", flags);
        properties.set("KeyboardMovingPendingTime", 0);
        properties.set("ShouldTurnToMovingDir", false);

        const rotation = properties.get("Rotation") as Vector3Arr, origin = pawn.getUnrealScriptProperty("Location") as Vector3Arr;

        if (properties.get("bCameraWalking")) {
            properties.set("bUseAutoTrackingPawn", false);

            let velocity = getKeyboardMovingDirection(flags, rotation), distance = pawn.getUnrealScriptProperty("fMaxAirSpeed") as number;

            if (Math.hypot(...velocity) === 0) {
                velocity = getKeyboardMovingDirection(previous, rotation);
                if (pawn.getUnrealScriptProperty("CameraWalkingAccelMode") === 2) return null;

                const speed = pawn.getUnrealScriptProperty("AirSpeed") as number,
                    acceleration = pawn.getUnrealScriptProperty("fAirSpeedAccel") as number;

                distance = (speed / acceleration + 0.5) * speed * 0.5;
            }

            return [f(origin[0] + velocity[0] * distance), f(origin[1] + f(velocity[1] * distance)), f(origin[2] + f(velocity[2] * distance))];
        }

        const relativeYaw = getKeyboardMovingYaw(flags);
        let yaw = rotation[1], distance: number;

        if (relativeYaw === null) {
            const moving = properties.get("bKeyboardMoving") || properties.get("bDesiredKeyboardMoving");

            if (moving) {
                properties.set("bKeyboardMoving", false);
                properties.set("bDesiredKeyboardMoving", false);
                distance = pawn.getComponent<PawnMovementComponent>("pawnMovement").getCurSpeed() * 0.2;
            }

            properties.set("TurningPendingTime", 0);
            properties.set("KeyboardMovingDirFlg", 0);
            properties.set("bDesiredKeyboardMovingPermanently", quickRelease);
            pawn.setUnrealScriptProperty("bTurning", false);
            if (!moving) return undefined; // 0x10539121 sends nothing
        } else {
            yaw = rotation[1] + relativeYaw | 0;
            properties.set("KeyboardMovingDir", yaw);
            properties.set("bDesiredKeyboardMovingPermanently", false);
            properties.set("bDesiredKeyboardMoving", true);
            distance = (pawn.getUnrealScriptProperty("GroundSpeed") as number) * 5;

            const side = flags & sideDirections;

            if (side === KeyboardMoveDirection_T.Right || side === KeyboardMoveDirection_T.Left) {
                const desired = (pawn.getUnrealScriptProperty("DesiredRotation") as Vector3Arr).slice() as Vector3Arr;

                properties.set("ShouldTurnToMovingDir", true);
                properties.set("TurningPendingTime", 0);
                desired[1] = yaw;
                pawn.setUnrealScriptProperty("DesiredRotation", desired);
                pawn.setUnrealScriptProperty("bTurning", true);
                pawn.setUnrealScriptProperty("TurningDir", relativeYaw === 0 ? side === KeyboardMoveDirection_T.Right ? 1 : -1 : side === KeyboardMoveDirection_T.Right ? -1 : 1);
            } else pawn.setUnrealScriptProperty("bTurning", false);
        }

        const velocity = UNativeRegistry.getNativeFunc("Rotator2Vector")([0, yaw, 0]) as Vector3Arr;

        return [f(origin[0] + velocity[0] * distance), f(origin[1] + f(velocity[1] * distance)), f(origin[2] + f(velocity[2] * distance))];
    }

    public stopMove(): void { // AController::StopMove 0x1053b4a0..0x1053b7ea.
        const properties = this.scriptProperties, pawn = properties.get("Pawn") as BaseActor;

        properties.set("ReservedMovePoint", []);
        properties.set("ReservedMoveActor", null);
        if (pawn) {
            const origin = pawn.getUnrealScriptProperty("Location") as Vector3Arr,
                rotation = pawn.getUnrealScriptProperty("Rotation") as Vector3Arr;

            properties.set("MoveTarget", null);
            properties.set("Focus", null);
            properties.set("FocalPoint", origin.slice());
            properties.set("DesiredRotation", (properties.get("Rotation") as Vector3Arr).slice());
            properties.set("bRotateToDesired", false);
            pawn.setUnrealScriptProperty("DesiredRotation", rotation.slice());
            pawn.setUnrealScriptProperty("bNotRotationMoving", false);
            pawn.setUnrealScriptProperty("bRotateToDesired", false);
            pawn.setUnrealScriptProperty("bVehicleTargetMove", false);
            pawn.setUnrealScriptProperty("Acceleration", [0, 0, 0]);
            if (properties.get("bCameraWalking")) {
                const velocity = UNativeRegistry.getNativeFunc("Rotator2Vector")(rotation) as Vector3Arr,
                    speed = pawn.getUnrealScriptProperty("AirSpeed") as number;

                properties.set("Destination", [f(origin[0] + f(f(velocity[0] * speed * 10) * 0.5)), f(origin[1] + f(velocity[1] * speed * 5)), f(origin[2] + f(velocity[2] * speed) * 5)]);
            }

            resetLatentAction(this);
            properties.set("bKeyboardMoving", false);
            properties.set("bDesiredKeyboardMoving", false);
            properties.set("bJoypadMoving", false);
            properties.set("bDesiredJoypadMoving", false);
        }
    }

    public resetJoypadMoving(x: number, y: number, threshold: number): Vector3Arr | null | undefined { // ALineagePlayerController::ResetJoypadMoving 0x10539600
        const properties = this.scriptProperties, pawn = properties.get("Pawn") as BaseActor;

        if (!pawn) return undefined;
        if (Math.abs(x) < threshold && Math.abs(y) < threshold) {
            if (!properties.get("bJoypadMoving") && !properties.get("bDesiredJoypadMoving")) return undefined;
            if (properties.get("bJoypadMoving")) pawn.stopPlayerMove();
            properties.set("bJoypadMoving", false);
            properties.set("bDesiredJoypadMoving", false);
            properties.set("TurningPendingTime", 0);
            pawn.setUnrealScriptProperty("bTurning", false);
            this.joypadAxes = [x, y];
            return null;
        }
        if (Math.abs(x - this.joypadAxes[0]) <= threshold && Math.abs(y - this.joypadAxes[1]) <= threshold) return undefined;

        properties.set("JoypadMovingPendingTime", 0);
        properties.set("ShouldTurnToMovingDir", false);
        properties.set("JoypadMovingDir", Math.trunc(Math.atan2(y, x) * 32768 / Math.PI + 16384 + (properties.get("Rotation") as Vector3Arr)[1]) | 0);
        properties.set("bDesiredJoypadMoving", true);
        properties.set("TurningPendingTime", 0);
        this.joypadAxes = [x, y];
        return this.getJoypadDestination(pawn);
    }

    protected getJoypadDestination(pawn: BaseActor): Vector3Arr {
        const velocity = UNativeRegistry.getNativeFunc("Rotator2Vector")([0, this.scriptProperties.get("JoypadMovingDir") as number, 0]) as Vector3Arr, distance = (pawn.getUnrealScriptProperty("GroundSpeed") as number) * 5;

        return (pawn.getUnrealScriptProperty("Location") as Vector3Arr).map((value, index) => f(value + f(velocity[index] * distance))) as Vector3Arr;
    }

    public tickJoypadMoving(deltaTime: number): Vector3Arr | null { // ALineagePlayerController::Tick 0x10597404
        const properties = this.scriptProperties, pawn = properties.get("Pawn") as BaseActor;

        if (!pawn || !properties.get("bJoypadMoving")) return null;

        if (getLatentAction(this) || pawn.isLocomoting()) {
            const pending = (properties.get("JoypadMovingPendingTime") as number) + deltaTime;

            properties.set("JoypadMovingPendingTime", f(pending > this.joypadInterval ? pending - this.joypadInterval : pending));
            if (pending <= this.joypadInterval) return null;
        }
        return this.getJoypadDestination(pawn);
    }

    public tickKeyboardMoving(deltaTime: number, network: boolean): Vector3Arr {
        const properties = this.scriptProperties, pawn = properties.get("Pawn") as BaseActor;

        if (!pawn || !properties.get("bKeyboardMoving") && !properties.get("bKeyboardMovingPermanently")) return null;

        const turning = pawn.getUnrealScriptProperty("bTurning"), rotation = pawn.getUnrealScriptProperty("Rotation") as Vector3Arr;
        let yaw = properties.get("KeyboardMovingDir") as number;

        // ALineagePlayerController::Tick 0x10597673..0x105979e2.
        if (turning) {
            const delta = (pawn.getUnrealScriptProperty("TurningDir") as number) * (pawn.getUnrealScriptProperty("KayboardRotationRate") as Vector3Arr)[1] * f(deltaTime);

            properties.set("ManuallyCameraYaw", f((properties.get("ManuallyCameraYaw") as number) + delta));
            if (properties.get("ShouldTurnToMovingDir")) {
                while ((yaw - rotation[1] | 0) < -32767) yaw = yaw + 65536 | 0;
                while ((yaw - rotation[1] | 0) > 32768) yaw = yaw - 65536 | 0;
                if ((yaw - 100 | 0) < rotation[1] && rotation[1] < (yaw + 100 | 0)) properties.set("ShouldTurnToMovingDir", false);
            } else yaw = Math.trunc(rotation[1] + delta) | 0;

            properties.set("KeyboardMovingDir", yaw);
            pawn.setUnrealScriptProperty("DesiredRotation", [rotation[0], yaw, rotation[2]]);
        }
        // AController::MoveTo holds a latent action; actor locomotion is owned by PawnMovementComponent here.
        if (network && (getLatentAction(this) || pawn.isLocomoting())) {
            const pending = (properties.get("KeyboardMovingPendingTime") as number) + f(deltaTime), interval = turning ? KEYBOARD_TURNING_INTERVAL : 3;

            properties.set("KeyboardMovingPendingTime", f(pending));
            if (pending <= interval) return null;

            properties.set("KeyboardMovingPendingTime", f(pending - interval));
        }

        const velocity = UNativeRegistry.getNativeFunc("Rotator2Vector")([0, yaw, 0]) as Vector3Arr,
            distance = (pawn.getUnrealScriptProperty("GroundSpeed") as number) * 5,
            origin = pawn.getUnrealScriptProperty("Location") as Vector3Arr;

        return [f(origin[0] + f(velocity[0] * distance)), f(origin[1] + f(velocity[1] * distance)), f(origin[2] + f(velocity[2] * distance))];
    }

    public getUnderWaterLoopSound(): string {
        const value = this.scriptProperties.get("UnderWaterLoopSound");

        if (typeof value !== "string") throw new Error(`'${this.scriptClassId}.PostBeginPlay' did not load UnderWaterLoopSound.`);

        return value;
    }

    public resolveUnrealObject(id: string): string { return id; }

    public callUnrealNative(call: ScriptNativeCall_T): ScriptValue_T {
        if (call.index === NativeFunctionIndex_T.AddController || call.index === NativeFunctionIndex_T.RemoveController) {
            const level = this.getUnrealScriptProperty("Level") as ScriptHost_T;

            // The persistent client controller is constructed before its first level is available.
            if (!level) return undefined;
            if (call.index === NativeFunctionIndex_T.AddController) this.addController(level);
            else this.removeController(level);
            return undefined;
        }
        if (call.index === NativeFunctionIndex_T.SetRotation || call.name.toLowerCase() === "setrotation") {
            if (call.context !== this) throw new Error(`'${this.scriptClassId}' cannot rotate '${call.context.scriptClassId}'.`);
            if (this.scriptProperties.get("bStatic") || !this.scriptProperties.get("bMovable")) return false;

            const rotation = (call.args[0] as Vector3Arr).map(value => value | 0) as Vector3Arr,
                previous = this.scriptProperties.get("Rotation") as Vector3Arr;

            if (rotation.every((value, index) => value === previous[index])) return true;

            if (this.scriptProperties.get("Base") || (this.scriptProperties.get("Attached") as ScriptValue_T[]).length ||
                this.scriptProperties.get("Mesh") || this.scriptProperties.get("StaticMesh") || this.scriptProperties.get("AntiPortal"))
                throw new Error(`SetRotation with a base, attachments or custom primitive is not implemented for '${this.scriptClassId}'.`);

            if (!this.scriptProperties.get("Level")) throw new Error(`SetRotation requires a level for '${this.scriptClassId}'.`);

            // ULevel::MoveActor 0x1058b4f4..0x1058b584; UPrimitive::UseCylinderCollision returns true.
            this.scriptProperties.set("Rotation", rotation);
            return true;
        }

        switch (call.name.toLowerCase()) {
            case "setviewtarget":
                this.scriptProperties.set("ViewTarget", call.args[0] as ScriptValue_T);
                return undefined;
            default: {
                const result = this.getComponent<ScriptComponent>("script").dispatchNative(call);

                if (result !== COMPONENT_EVENT_NOT_HANDLED) return result;

                throw new Error(`UnrealScript native '${call.name}' (${call.index}) is not implemented for '${this.scriptClassId}'.`);
            }
        }
    }
}

export default PlayerController;
