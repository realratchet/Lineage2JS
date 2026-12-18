import { Color, Object3D, Quaternion, Sphere, Vector2, Vector3 } from "three";
import { ObjectComponent } from "../../game/components";
import type BaseActor from "../../base-actor";
import { sinRotator } from "@l2js/engine/utils/rotator";
import { getPawnRotation } from "../../utils/rotator";

const lightCone = Math.cos(Math.fround(Math.PI / 2) / 2);
const pulseBase = Math.fround(0.6);
const pulseAmplitude = Math.fround(0.39);
const tmpOwnerRotation = new Quaternion();
const tmpOwnerOffset = new Vector3();

export type PawnLight_T = {
    owner: Object3D,
    position: Vector3,
    direction: Vector3,
    targetPosition: Vector3,
    cone: number,
    color: Color,
    radius: number,
    lifeTime: number,
    attenuation: Vector2,
    offset: Vector3 | null,
    ownerDirection: Vector3 | null,
    pulse: { color: Color, period: number, phase: number, time: number } | null,
    blink: { color: Color, period: number, phase: number, time: number } | null
};

export class NPawnLightComponent extends ObjectComponent<BaseActor> {
    public readonly componentName = "nPawnLight";
    public version = 0;
    protected readonly lights: PawnLight_T[] = [];

    public add(owner: Object3D, color: readonly number[], radius: number, lifeTime: number, position: Vector3 = null, direction: Vector3 = null, targetPosition: Vector3 = null, offset: Vector3 = null): PawnLight_T {
        // Engine.dll 0x79583f / 0x79ed26: steady, owner-relative pawn lights.
        const light: PawnLight_T = {
            owner,
            position: position ? position.clone() : new Vector3(),
            direction: direction ? direction.clone() : new Vector3(),
            targetPosition: targetPosition ? targetPosition.clone() : null,
            cone: direction ? lightCone : -1,
            color: new Color(color[0], color[1], color[2]),
            radius: (radius + 1) * 25,
            lifeTime,
            attenuation: new Vector2(),
            offset: offset ? offset.clone() : null,
            ownerDirection: null,
            pulse: null,
            blink: null
        };

        this.lights.unshift(light);
        this.version++;
        return light;
    }

    public setPulse(light: PawnLight_T, period: number, phase: number): void {
        light.pulse = { color: light.color.clone(), period, phase, time: 0 };
        light.color.multiplyScalar(pulseBase);
        this.version++;
    }

    public setBlink(light: PawnLight_T, period: number, phase: number): void {
        // FNPawnLight::Init leaves period and phase uninitialized for type 7.
        light.blink = { color: light.color.clone(), period, phase, time: 0 };
        this.version++;
    }

    public setOwnerPlacement(light: PawnLight_T, offset: Vector3, direction: Vector3): void {
        light.offset = offset.clone();
        light.ownerDirection = direction.clone().normalize();
        light.cone = lightCone;
        this.version++;
    }

    public remove(light: PawnLight_T): void {
        const index = this.lights.indexOf(light);

        if (index < 0) return;
        this.lights.splice(index, 1);
        this.version++;
    }

    public getLights(): readonly PawnLight_T[] { return this.lights; }
    public clear(): void {
        this.lights.length = 0;
        this.version++;
    }
    public onDetach(): void { this.clear(); }

    public onUpdate(_currentTime: number, deltaTime: number): void {
        if (!this.lights.length) return;

        this.version++;

        // Engine.dll FNPawnLight::Update 0x7956d0; APawn::Tick 0x866246.
        for (let i = this.lights.length - 1; i >= 0; i--) {
            const light = this.lights[i];

            light.lifeTime -= deltaTime;
            if (deltaTime === 0 || light.lifeTime <= 0.0001) this.lights.splice(i, 1);
            else if (light.pulse) {
                const pulse = light.pulse;

                pulse.time = Math.fround(pulse.time + deltaTime);
                // FNPawnLight::GetIntensity 0x795600..0x795652.
                const angle = Math.trunc(pulse.time * 2293760 / Math.max(1, pulse.period) + (pulse.phase << 8));

                light.color.copy(pulse.color).multiplyScalar(Math.fround(pulseAmplitude * sinRotator(angle) + pulseBase));
            } else if (light.blink) {
                const blink = light.blink;

                blink.time = Math.fround(blink.time + deltaTime);
                // FNPawnLight::GetIntensity C4 0x104c5653.
                const angle = Math.trunc(blink.time * 2293760 / (blink.period + 1) + (blink.phase << 8));

                light.color.copy(blink.color).multiplyScalar(angle & 1 ? 0 : 1);
            }
        }
    }

    protected updatePosition(light: PawnLight_T): void {
        light.owner.getWorldPosition(light.position);
        if (!light.offset) return;

        getPawnRotation(light.owner, tmpOwnerRotation); // FNPawnLight::GetPosition 0x104c52c1, GetDirection 0x104c54cb: mode 1 turns with the owner
        light.position.add(tmpOwnerOffset.copy(light.offset).applyQuaternion(tmpOwnerRotation));
        if (light.ownerDirection) light.direction.copy(light.ownerDirection).applyQuaternion(tmpOwnerRotation);
    }

    public updateLighting(sphere: Sphere): void {
        for (const light of this.lights) {
            if (light.owner) this.updatePosition(light);
            if (light.targetPosition) {
                // Engine.dll GetDirection 0x795431..0x79547e: mode 3 aims at the stored target position.
                light.direction.subVectors(light.targetPosition, light.position).normalize();
                if (light.direction.lengthSq() === 0) light.direction.set(1, 0, 0);
            }

            // D3DDrv SetPawnLight RVA 0x1c9f3..0x1cac4 fits reciprocal attenuation over the lighting sphere.
            const distance = sphere.center.distanceTo(light.position);
            if (distance >= light.radius + sphere.radius) {
                light.attenuation.set(1, 0);
                continue;
            }

            const start = Math.max(0, distance - sphere.radius), end = Math.min(light.radius, distance + sphere.radius);
            const inset = Math.min(1, (end - start) / 2);
            // A one-ULP overlap can round the midpoint onto the zero-falloff radius.
            const near = start + inset < light.radius ? start + inset : start;
            const far = end - start <= 2 ? near : end - inset;
            const nearIntensity = 1 / lightFalloff(near, light.radius);
            const farIntensity = 1 / lightFalloff(far, light.radius);
            const alpha = near / light.radius;
            const slope = far === near ? 12 * alpha * (1 - alpha) * nearIntensity * nearIntensity / light.radius : (farIntensity - nearIntensity) / (far - near);
            const constant = Math.max(0, nearIntensity - slope * near);

            light.attenuation.set(constant, near === 0 ? slope : (nearIntensity - constant) / near);
            if (!Number.isFinite(light.attenuation.x) || !Number.isFinite(light.attenuation.y)) throw new Error(`Invalid pawn light attenuation for '${this.getParent().name}'.`);
        }
    }
}

// D3DDrv RVA 0x18f60, without the cancelling x87 divide/multiply by distance/radius.
function lightFalloff(distance: number, radius: number): number {
    if (distance > radius) return 0;

    const alpha = distance / radius;

    return 2 * (1 - alpha) * (1 - alpha) * (1 + 2 * alpha);
}

export default NPawnLightComponent;
