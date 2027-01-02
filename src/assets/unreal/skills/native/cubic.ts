import type { NativeSkillEffect_T } from "../native-effects";
import type { NativeEffectBinding_T } from "../native-effect-bindings";
import { explosionEffects } from "./m-u000";

// ANCubics::NCubicSkillProcess C4 0x104bb3a0
const cubicCasting: NativeSkillEffect_T = { phase: "casting", effectClass: "LineageEffect.s_u013_x", host: "source", owner: "source", attach: "trail", position: "location", particleLife: 1.8 };
const cubicProjectile: NativeSkillEffect_T = { phase: "shot", effectClass: "LineageEffect.m_u000_c", host: "source", owner: "source", position: "location", rotation: "source", scale: 0.6, projectile: { target: "target" } };
const cubicDrain: NativeSkillEffect_T[] = [
    { phase: "shot", effectClass: "LineageEffect.m_u003_c", host: "target", owner: "target", location: [0, 0, 0], rotation: "zero", trailerPrePivot: { meshOriginScale: 1, meshOriginHost: "target" } },
    ...[30, -30].map((y): NativeSkillEffect_T => ({ phase: "shot", effectClass: "LineageEffect.m_u003_b", host: "target", owner: "source", position: "center", rotation: "source", projectile: { target: "caster", speed: 0.1, acceleration: 450, path: [[-0.5, y, 30], [1, 0, 0]] } }))
];
const cubicHeal: NativeSkillEffect_T = { phase: "shot", effectClass: "LineageEffect.m_u001_b", host: "target", owner: "target", location: [0, 0, 0], rotation: "zero", trailerPrePivot: { meshOriginScale: -1, meshOriginHost: "target" } };
const cubicPoison: NativeSkillEffect_T = { phase: "shot", effectClass: "LineageEffect.m_u007_b", host: "target", owner: "target", location: [0, 0, 0], rotation: "zero", bone: 0, isAbsolute: true };
const cubicPoltergeist: NativeSkillEffect_T = { phase: "shot", effectClass: "LineageEffect.m_u018_b", host: "target", owner: "target", attach: "trail", position: "center", speedRate: 1 };
const cubicSpark: NativeSkillEffect_T = { phase: "shot", effectClass: "LineageEffect.s_u011_a", host: "target", owner: "target", attach: "trail", templatePivot: true };

// Explosion C4 0x104c0a10/0x104c005b
const cubicSkills: [number[], NativeSkillEffect_T[], number][] = [
    [[4049], [{ ...cubicCasting, particleLife: 2 }, cubicProjectile, ...explosionEffects], 1],
    [[4050], [cubicCasting, ...cubicDrain], 2],
    [[4051], [cubicCasting, cubicHeal], 3],
    [[4052], [cubicCasting, cubicPoison], 4],
    [[4053, 4054, 4055], [cubicCasting, cubicPoltergeist], 5],
    [[4164], [cubicCasting, cubicPoison], 6],
    [[4165], [cubicCasting, { ...cubicProjectile, effectClass: "LineageEffect.m_u037_d" }, ...explosionEffects.map((effect): NativeSkillEffect_T => ({ ...effect, effectClass: "LineageEffect.m_u037_e", soundOwner: undefined }))], 7],
    [[4166], [cubicCasting, cubicSpark], 8]
];

export const cubicBindings = new Map<number, NativeEffectBinding_T>();
export const cubicEffectGroups: Record<string, Record<string, NativeSkillEffect_T[]>> = {};

for (const [ids, effects, cubicId] of cubicSkills) {
    const effectGroup = `cubic${cubicId}`, group: Record<string, NativeSkillEffect_T[]> = {};
    const binding: NativeEffectBinding_T = { effects: [], effectGroup, cubicId, soundPhases: ["casting", "shot"] };

    for (const effect of effects) {
        const name = effect.effectClass.toLowerCase();

        if (!group[name]) {
            group[name] = [];
            binding.effects.push(effect.effectClass);
        }
        group[name].push(effect);
    }

    if (effects.some(effect => effect.phase === "explosion")) binding.soundPhases.push("explosion");
    cubicEffectGroups[effectGroup] = group;
    for (const id of ids) cubicBindings.set(id, binding);
}
