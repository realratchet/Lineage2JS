import { Vector3 } from "three";
import { EInputAction_T } from "@l2js/engine/contracts/input";
import type { Vector3Arr } from "@l2js/engine";
import type BaseActor from "../base-actor";
import type { CollisionQuery_T } from "../physics/collision-world";
import type ConfigCache from "../ue-script/config-cache";
import type InputBindings from "./input-bindings";
import type { InputCommandExecutor_T } from "./input-bindings";
import type InputManager from "./input-manager";
import { parseInputCommand, parseInputNumber, parseInputToken } from "./input-bindings";

type HeldButton_T = { key: number, time: number };

const BUTTON_COUNT = 12;
const MOVE_THRESHOLD = 0.1;
const arrHatButtons = [12, 15, 13, 14]; // up, right, down, left as Joy13 to Joy16, one direction at a time, WinDrv 0x11105500
const arrStandardAxes = ["JoyX", "JoyY", "JoyZ", "JoyV"];
const arrRawAxes = ["JoyX", "JoyY", "JoyZ", "JoyR", "JoyU", "JoyV", "JoySlider1", "JoySlider2"];
const arrCommands = ["Move", "Ctrl", "Extend1", "Extend2", "Extend3", "InventoryOpen", "StatusOpen", "ShortcutUse", "ShortcutUp", "ShortcutDown", "PartyTargetNext", "PartyTargetPrev", "TargetCancel", "NPCTargetNext", "NPCTargetPrev", "CameraYaw", "CameraPitch", "FixedDefaultCamera"];
const tmpRight = new Vector3();
const tmpOrigin = new Vector3();
const arrCorners = [new Vector3(), new Vector3()];
const arrProjected = [new Vector3(), new Vector3()];
const sightQuery: CollisionQuery_T = { location: new Vector3(), delta: new Vector3(), extent: new Vector3(), sourceIsPlayer: false, onlyWorldGeometry: true, traceMovers: false, ignorePawns: true };

export class JoypadInput {
    public onActive: (isActive: boolean) => void = null;
    public onExtend: (index: number, isPressed: boolean) => void = null;
    protected bindings: InputBindings = null;
    protected hasDriver = false;
    protected isUsed = true;
    protected isActive = false;
    protected padIndex = -1;
    protected baseX = 0;
    protected partyIndex = 0;
    protected readonly held = new Map<number, HeldButton_T>();
    protected readonly extended = [false, false, false];
    protected readonly executeAxis: InputCommandExecutor_T;
    protected axisValue = 0;

    public constructor(protected readonly input: InputManager) {
        this.executeAxis = (command, action, amount, viewport) => this.input.executeCommand(`${command} Speed=${this.axisValue.toFixed(6)}`, action, amount, viewport);
    }

    public init(config: ConfigCache, bindings: InputBindings): void {
        this.bindings = bindings;
        this.hasDriver = config.getString("WinDrv.WindowsClient", "UseJoystick", "l2.ini")?.toLowerCase() === "true";
        if (!this.hasDriver) return;

        window.addEventListener("gamepadconnected", () => this.findPad());
        window.addEventListener("gamepaddisconnected", () => this.findPad());
        window.addEventListener("blur", () => this.release());
        this.findPad();
    }

    public getActive(): boolean { return this.isActive; }
    public isConnected(): boolean { return this.padIndex >= 0; }

    public setUsed(isUsed: boolean): void {
        this.isUsed = isUsed;
        this.updateActive();
    }

    protected findPad(): void {
        this.padIndex = Array.from(navigator.getGamepads()).findIndex(pad => pad && pad.connected);
        this.updateActive();
    }

    protected updateActive(): void {
        const wasActive = this.isActive;

        this.isActive = this.isUsed && this.isConnected();
        if (wasActive && !this.isActive) this.release();
        if (wasActive !== this.isActive) this.onActive?.(this.isActive);
    }

    protected release(): void {
        const manager = this.input.getParent();

        this.held.clear();
        this.extended.forEach((isPressed, index) => { if (isPressed) this.setExtended(index, false); });
        manager.getComponent("network").ui.setJoypadForceAttack(false);
        if (manager.getComponent("asset").playerController?.scriptProperties.get("bDesiredJoypadMoving")) this.move(0, 0);
    }

    protected setExtended(index: number, isPressed: boolean): void {
        this.extended[index] = isPressed;
        this.onExtend?.(index, isPressed);
    }

    public update(deltaTime: number): void {
        if (!this.isActive) return;

        const network = this.input.getParent().getComponent("network");

        if (!network.isInWorld() || network.getGameClient().isPlayingReplay() || !document.hasFocus()) return;

        const pad = navigator.getGamepads()[this.padIndex];

        if (!pad) return;

        const isStandard = pad.mapping === "standard", axes = isStandard ? arrStandardAxes : arrRawAxes;

        for (let i = 0; i < BUTTON_COUNT; i++) this.updateButton(i, !!pad.buttons[i]?.pressed);

        const hat = isStandard ? arrHatButtons.findIndex(index => pad.buttons[index]?.pressed) : -1;

        for (let i = 0; i < arrHatButtons.length; i++) if (i !== hat) this.updateButton(BUTTON_COUNT + i, false);
        if (hat >= 0) this.updateButton(BUTTON_COUNT + hat, true);

        for (let i = 0; i < axes.length && i < pad.axes.length; i++) {
            this.axisValue = pad.axes[i] / 2; // DirectAxis gets -0.5 to 0.5
            this.bindings.process(this.bindings.getKey(axes[i]), EInputAction_T.IST_Hold, deltaTime / 1000, this.executeAxis);
        }
    }

    protected updateButton(index: number, isPressed: boolean): void {
        const held = this.held.get(index);

        if (isPressed === !!held) return;

        const time = performance.now(), key = held ? held.key : this.bindings.getKey(`Joy${index + 1}`);

        if (isPressed) this.held.set(index, { key, time });
        else this.held.delete(index);
        this.bindings.process(key, isPressed ? EInputAction_T.IST_Press : EInputAction_T.IST_Release, held ? (time - held.time) / 1000 : 0, this.input.executeCommand);
    }

    public execute(command: string, action: EInputAction_T, amount: number): boolean {
        const rest = parseInputCommand(command, "Joypad");

        if (rest === null) return false;
        if (this.isUsed && this.input.getParent().getComponent("network").isInWorld()) this.executeJoypad(rest, action, amount);
        return true;
    }

    protected executeJoypad(command: string, action: EInputAction_T, amount: number): void { // UInput::ExecJoyPad 0x10574590
        for (const name of arrCommands) {
            let rest = parseInputCommand(command, name);

            if (rest === null) continue;

            const isRelease = action === EInputAction_T.IST_Release, released = parseInputCommand(rest, "OnRelease");
            const isTriggered = action === EInputAction_T.IST_None || action === (released === null ? EInputAction_T.IST_Press : EInputAction_T.IST_Release);

            if (released !== null) rest = released;
            switch (name) {
                case "Move": this.setBase(parseInputToken(rest).token, parseInputNumber(rest, "Speed=", true, 0)); return;
                case "CameraYaw": case "CameraPitch": this.rotateCamera(name, rest, action, amount); return;
                case "Ctrl":
                    if (action === EInputAction_T.IST_Press || isRelease) this.input.getParent().getComponent("network").ui.setJoypadForceAttack(!isRelease);
                    return;
                case "Extend1": case "Extend2": case "Extend3":
                    if (action === EInputAction_T.IST_Press || isRelease) this.setExtended(Number(name[6]) - 1, !isRelease);
                    return;
                case "FixedDefaultCamera":
                    if (!isTriggered || isRelease && amount > parseInputNumber(rest, "MaxPressedTime=", true, Infinity)) return;
                    this.input.setFixedDefaultCamera(parseInputCommand(rest, "Up") !== null ? -1 : parseInputCommand(rest, "Down") !== null ? 1 : 0); // 0x10575781, 0x105757a0
                    return;
                default: if (isTriggered) this.runCommand(name, rest); return;
            }
        }
    }

    protected runCommand(name: string, rest: string): void {
        const network = this.input.getParent().getComponent("network"), ui = network.ui, [isExtend1, isExtend2] = this.extended;

        switch (name) {
            case "InventoryOpen": ui.toggleInventory(); break;
            case "StatusOpen": ui.toggleSkillTab("status"); break;
            case "ShortcutUp": ui.turnShortcutPage(1); break;
            case "ShortcutDown": ui.turnShortcutPage(-1); break;
            case "ShortcutUse": {
                const token = parseInputToken(rest).token.toLowerCase();

                if (token === "extend1" ? isExtend1 : token === "extend2" ? isExtend2 : !isExtend1 && !isExtend2) ui.useShortcutSlot(parseInputNumber(rest, "num=", false) - 1);
                break;
            }
            case "PartyTargetNext": case "PartyTargetPrev":
                if (isExtend1) this.selectTarget(this.getPartyTarget(parseInputNumber(rest, "range=", false, 200), name === "PartyTargetNext"));
                break;
            case "TargetCancel": if (isExtend2 && network.getTargetId() > 0) network.cancelTarget(); break;
            case "NPCTargetNext": case "NPCTargetPrev":
                if (!isExtend1 && !isExtend2) this.selectTarget(this.getScreenTarget(rest, name === "NPCTargetNext"));
                break;
            default: throw new Error(`Unknown joypad command '${name}'.`);
        }
    }

    protected setBase(name: string, value: number): void {
        if (name.toLowerCase() === "abasex") this.baseX = value;
        else if (name.toLowerCase() === "abasey") this.move(this.baseX, value);
    }

    protected move(x: number, y: number): void {
        const manager = this.input.getParent(), controller = manager.getComponent("asset").playerController;
        const destination = controller.resetJoypadMoving(x, y, MOVE_THRESHOLD);

        if (destination === undefined) return;
        if (destination) manager.getComponent("network").plugins.publishEvent("playerMove");
        this.input.sendKeyboardDirection(controller.scriptProperties.get("Pawn") as BaseActor, destination);
    }

    protected rotateCamera(name: string, rest: string, action: EInputAction_T, amount: number): void {
        const properties = this.input.getParent().getComponent("asset").playerController.scriptProperties;
        const speed = parseInputNumber(rest, "Speed=", true, 0), factor = parseInputNumber(rest, "Factor=", true, 1);

        if (Math.abs(speed) < parseInputNumber(rest, "DeadZone=", true, 0.1) || action !== EInputAction_T.IST_Hold) return;

        const field = name === "CameraYaw" ? "ManuallyCameraYaw" : "ManuallyCameraPitch", delta = amount * speed * factor;
        const value = Math.fround((properties.get(field) as number) + (parseInputNumber(rest, "Direction=", false, 1) === 1 ? delta : -delta));

        properties.set(field, name === "CameraPitch" ? Math.max(-15000, Math.min(15000, value)) : value);
    }

    protected selectTarget(objectId: number): void {
        const network = this.input.getParent().getComponent("network");

        if (objectId > 0 && objectId !== network.getTargetId()) network.requestPartyMemberAction(objectId, network.ui.getInputModifiers()[1], false);
    }

    protected getPartyTarget(range: number, isNext: boolean): number { // GetNextPartyUsingJoyPad 0x10421600: own pawn, pet, then the members
        const { actors, community } = this.input.getParent().getComponent("network"), origin = actors.objects.get(actors.userId).actor.position;
        const members = [actors.userId, ...(actors.petInfo.objectId > 0 ? [actors.petInfo.objectId] : []), ...community.partyMembers.keys()].filter(id => actors.objects.get(id)?.actor);

        if (this.partyIndex >= members.length) this.partyIndex = 0;
        for (let i = 0; i < members.length; i++) {
            const index = (this.partyIndex + (isNext ? i : members.length - i)) % members.length;

            if (actors.objects.get(members[index]).actor.position.distanceTo(origin) >= range) continue;
            this.partyIndex = (index + (isNext ? 1 : members.length - 1)) % members.length;
            return members[index];
        }
        return 0;
    }

    protected getScreenTarget(rest: string, isNext: boolean): number { // ULevel::GetPawnListExtent 0x105874f0, NConsoleWnd 0x10074ac0
        const manager = this.input.getParent(), network = manager.getComponent("network"), { camera } = manager.getComponent("render"), { actors } = network;
        const [range, left, top, right, bottom] = [["range=", 200], ["ptx1=", 40], ["pty1=", 40], ["ptx2=", 60], ["pty2=", 60]].map(([marker, value]: [string, number]) => parseInputNumber(rest, marker, false, value));
        const found: { id: number, distance: number }[] = [], targetId = network.getTargetId();

        tmpOrigin.fromArray(actors.objects.get(actors.userId).actor.getUnrealScriptProperty("Location") as Vector3Arr);
        for (const [id, object] of actors.objects) {
            const actor = object.actor;

            if (!actor || !actor.visible || id === actors.userId) continue;

            const height = actor.getUnrealScriptProperty("CollisionHeight") as number;

            tmpRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize().multiplyScalar(actor.getUnrealScriptProperty("CollisionRadius") as number);
            arrCorners[0].fromArray(actor.getUnrealScriptProperty("Location") as Vector3Arr);

            const distance = arrCorners[0].distanceTo(tmpOrigin);

            arrCorners[1].copy(arrCorners[0]).sub(tmpRight).z += height;
            arrCorners[0].add(tmpRight).z -= height;
            arrCorners.forEach((corner, i) => arrProjected[i].copy(corner).applyMatrix4(camera.matrixWorldInverse));
            if (distance >= range || arrProjected.some(point => point.z >= -camera.near)) continue;

            const [first, second] = arrProjected.map(point => point.applyMatrix4(camera.projectionMatrix)).map(({ x, y }) => [(x + 1) * 50, (1 - y) * 50]);

            if (Math.max(first[0], second[0]) < left || Math.min(first[0], second[0]) > right || Math.max(first[1], second[1]) < top || Math.min(first[1], second[1]) > bottom || !arrCorners.some(corner => this.isInSight(corner))) continue;
            found.push({ id, distance });
        }
        if (!found.length) return 0;

        found.sort((a, b) => a.distance - b.distance);
        const index = found.findIndex(({ id }) => id === targetId);

        return found[index < 0 ? 0 : (index + (isNext ? 1 : found.length - 1)) % found.length].id;
    }

    protected isInSight(point: Vector3): boolean {
        sightQuery.location.copy(tmpOrigin);
        sightQuery.delta.subVectors(point, tmpOrigin);
        return !this.input.getParent().getComponent("physics").singleLineCheck(sightQuery);
    }
}

export default JoypadInput;
