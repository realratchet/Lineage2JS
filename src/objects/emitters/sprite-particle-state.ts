import { Vector3, Vector4 } from "three";
import { particleFields, type SpriteParticles } from "three-wasm/Particles";

type ParticleVector_T = { state: SpriteParticles, offset: number };

function particleVectorPrototype(prototype: object, axes: string) {
    const vector = Object.create(prototype);
    for (let i = 0; i < axes.length; i++) {
        Object.defineProperty(vector, axes[i], {
            get(this: ParticleVector_T) { return this.state.values[this.offset + i]; },
            set(this: ParticleVector_T, value: number) { this.state.values[this.offset + i] = value; }
        });
    }
    return vector;
}

const vector3 = particleVectorPrototype(Vector3.prototype, "xyz");
const vector4 = particleVectorPrototype(Vector4.prototype, "xyzw");
const fields = ["flags", "time", "maxLifetime", "subdivision"] as const;
const vectors = ["position", "velocity", "oldLocation", "scale", "startSize", "velocityMultiplier", "colorMultiplier", "color", "startSpin", "spinsPerSecond", "acceleration", "startLocation", "revolutionCenter"] as const;

export function bindSpriteParticle(particle: any, state: SpriteParticles, index: number) {
    const values = state.values, offset = index * particleFields.stride;
    for (const field of fields) {
        const at = offset + particleFields[field];
        values[at] = particle[field];
        Object.defineProperty(particle, field, {
            get() { return state.values[at]; },
            set(value: number) { state.values[at] = value; }
        });
    }
    for (const field of vectors) {
        const at = offset + particleFields[field];
        particle[field].toArray(values, at);
        particle[field] = Object.assign(Object.create(field === "color" ? vector4 : vector3), { state, offset: at });
    }
}
