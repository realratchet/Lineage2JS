import { Quaternion, Vector3 } from "three";
import type { PerspectiveCamera } from "three";
import type BaseActor from "../../base-actor";
import type { IAnimationViewShakeNotifyDecodeInfo } from "@l2js/engine/contracts/anim-notify";

const tmpViewShakePosition = new Vector3();
const tmpViewShakeQuaternion = new Quaternion();
const tmpViewShakeDirection = new Vector3();

type ViewShakeState_T = {
    type: IAnimationViewShakeNotifyDecodeInfo["shakeType"];
    direction: Vector3;
    remainingTime: number;
    target: number;
    savedTarget: number;
    phase: number;
    rate: number;
    repeats: number;
    countLimit: number;
    requiresRotationFrequency: boolean;
    requiresPositionFrequency: boolean;
    requiresRotationScale: boolean;
};

function checkViewShake(state: ViewShakeState_T): void {
    const crossed = state.target > 0 ? state.phase >= state.target : state.phase <= state.target;

    if (!crossed) return;

    state.phase = state.target;

    if (state.repeats <= 1) {
        state.target = 0;
        state.phase = 0;
        state.rate = 0;
        return;
    }

    if (state.target <= 0) state.target *= -1;
    else switch (state.type) {
        case "damage": state.target *= 1 / (state.countLimit - state.repeats) - 1; break;
        case "down": state.target *= 1 / state.repeats - 1; break;
        case "up":
        case "upDown": state.target *= -1.1; break;
    }

    state.repeats -= 1;
    state.rate *= -1;
}

function updateViewShake(state: ViewShakeState_T, deltaTime: number): boolean {
    if (deltaTime === 0 || state.remainingTime === 0) return false;

    state.remainingTime -= deltaTime;

    if (state.remainingTime <= 0.0001) return false;

    // FNViewShake::Update (0x7bf7e9..0x7bf893) rejects zero vector channels with zero scalar rates.
    if ((state.requiresRotationFrequency && state.rate === 0) || (state.requiresPositionFrequency && state.repeats === 0) || (state.requiresRotationScale && state.target === 0)) return false;

    if (state.rate !== 0) {
        state.phase = (Math.trunc(state.phase) + Math.trunc(deltaTime * state.rate)) & 0xffff;
        // FNViewShake::Update 0x7bf8d4..0x7bf8ed retains exactly 32768; only greater values wrap.
        if (state.phase > 0x8000) state.phase -= 0x10000;

        if (state.type === "upDown" && state.target > state.savedTarget) {
            // FNViewShake::Update 0x7bf922..0x7bf956: VST_UPDOWN becomes VST_DOWN at the saved threshold.
            state.type = "down";
            state.target = state.savedTarget;
            state.countLimit = Math.trunc(state.repeats + 2);
        }

        if (state.type === "damage" || state.type === "up" || state.type === "down" || state.type === "upDown") checkViewShake(state);
    }

    return true;
}

export class ViewShakeComponent {
    protected readonly viewShakeStates: ViewShakeState_T[] = [];
    public viewShakeDelta = 1 / 60;

    public constructor(protected readonly camera: PerspectiveCamera) {}

    public isActive() { return this.viewShakeStates.length > 0; }

    public clear(): void { this.viewShakeStates.length = 0; }

    public addViewShake(actor: BaseActor, playerPosition: Vector3, info: IAnimationViewShakeNotifyDecodeInfo): void {
        const direction = new Vector3().fromArray(info.shakeVector);

        if (direction.lengthSq() === 0) direction.set(Math.random(), Math.random(), 0);
        direction.normalize();
        direction.z = 0;
        direction.normalize();

        const sourcePosition = actor.getWorldPosition(new Vector3());
        const distance = playerPosition.distanceTo(sourcePosition);
        const intensity = sourcePosition.lengthSq() !== 0 && info.shakeRange !== 0 ? info.shakeIntensity / Math.cosh(distance / info.shakeRange) : info.shakeIntensity;
        const frameRate = 1 / this.viewShakeDelta;
        const frameScale = frameRate < 30 ? frameRate / 30 : 1;
        const repeats = info.shakeCount * frameScale;
        const target = info.shakeType === "upDown" ? 1 : intensity;

        this.viewShakeStates.push({
            type: info.shakeType,
            direction,
            remainingTime: 5 + info.shakeCount * this.viewShakeDelta,
            target,
            savedTarget: intensity,
            phase: 0,
            rate: info.shakeIntensity * 50,
            repeats,
            countLimit: Math.trunc(Math.max(direction.x * frameScale, direction.y * frameScale, direction.z * frameScale, repeats) + 2),
            requiresRotationFrequency: false,
            requiresPositionFrequency: false,
            requiresRotationScale: false
        });
    }

    // ALineagePlayerController::AddViewShakeState (0x809d10), VST_DAMAGE/VST_UPDOWN.
    public addViewShakeState(duration: number, rotationScale: number, rotationFrequency: number, positionFrequency: number, rotationAmplitude: Vector3, rotationVelocity: Vector3, positionAmplitude: Vector3, position: Vector3, strength: number, range: number, type: "damage" | "upDown" = "damage"): void {
        // PlayerCalcView (0x80cedb..0x80ceee) stores the prior camera location at controller+0x1bc.
        const intensity = position.lengthSq() !== 0 && range !== 0 ? strength / Math.cosh(this.camera.position.distanceTo(position) / range) : strength;
        const frameRate = 1 / this.viewShakeDelta;
        const frameScale = frameRate < 30 ? frameRate / 30 : 1;
        const repeats = positionFrequency * frameScale;

        // FVector::SafeNormal (Core.dll 0x1014fc40) zeros squared lengths below 1e-8.
        this.viewShakeStates.unshift({
            type,
            direction: rotationAmplitude.lengthSq() < 1e-8 ? new Vector3() : rotationAmplitude.clone().normalize(),
            remainingTime: duration,
            // Engine.dll 0x809f4d..0x809f5c: VST_UPDOWN saves the attenuated threshold and starts at 1.
            target: type === "upDown" ? 1 : rotationScale * intensity,
            savedTarget: rotationScale * intensity,
            phase: 0,
            rate: rotationFrequency,
            repeats,
            countLimit: Math.trunc(Math.max(positionAmplitude.x * frameScale, positionAmplitude.y * frameScale, positionAmplitude.z * frameScale, repeats) + 2),
            requiresRotationFrequency: rotationVelocity.x === 0 && rotationVelocity.y === 0 && rotationVelocity.z === 0,
            requiresPositionFrequency: positionAmplitude.x * frameScale === 0 && positionAmplitude.y * frameScale === 0 && positionAmplitude.z * frameScale === 0,
            requiresRotationScale: rotationAmplitude.x * intensity === 0 && rotationAmplitude.y * intensity === 0 && rotationAmplitude.z * intensity === 0
        });
    }

    public apply(): boolean {
        if (this.viewShakeStates.length === 0) return false;

        tmpViewShakePosition.copy(this.camera.position);
        tmpViewShakeQuaternion.copy(this.camera.quaternion);

        let pitch = 0, yaw = 0;

        for (let i = this.viewShakeStates.length - 1; i >= 0; i--) {
            const state = this.viewShakeStates[i];

            if (!updateViewShake(state, this.viewShakeDelta)) {
                this.viewShakeStates.splice(i, 1);
                continue;
            }

            // FNViewShake::Update 0x7bf8a4 bypasses rotation output when its frequency is zero.
            if (state.rate === 0) continue;

            pitch += Math.trunc(Math.abs(state.direction.y) * state.phase);
            yaw += Math.trunc(Math.abs(state.direction.x) * state.phase);
        }

        tmpViewShakeDirection.set(0, 0, -1).applyQuaternion(this.camera.quaternion);

        const currentYaw = Math.atan2(tmpViewShakeDirection.y, tmpViewShakeDirection.x);
        const currentPitch = Math.atan2(tmpViewShakeDirection.z, Math.hypot(tmpViewShakeDirection.x, tmpViewShakeDirection.y));
        const nextYaw = currentYaw + yaw / 32768 * Math.PI;
        const nextPitch = currentPitch + pitch / 32768 * Math.PI;
        const cosPitch = Math.cos(nextPitch);

        tmpViewShakeDirection.set(Math.cos(nextYaw) * cosPitch, Math.sin(nextYaw) * cosPitch, Math.sin(nextPitch)).add(this.camera.position);
        this.camera.lookAt(tmpViewShakeDirection);

        this.camera.updateMatrixWorld();

        return true;
    }

    public restore(): void {
        this.camera.position.copy(tmpViewShakePosition);
        this.camera.quaternion.copy(tmpViewShakeQuaternion);
        this.camera.updateMatrixWorld();
    }
}

export default ViewShakeComponent;
