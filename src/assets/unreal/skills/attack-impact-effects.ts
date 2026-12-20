import type { SkillActor_T } from "./skill-effect-host";

const soulshotAttackImpacts = Array.from({ length: 6 }, (_, index) =>
    ["c", "d", "e"].map(suffix => `LineageEffect.e_u${505 + index}_${suffix}`)
);

export const criticalAttackImpact = "LineageEffect.p_u004_a";
export const attackImpactEffects = [criticalAttackImpact, ...soulshotAttackImpacts.flat()];

export const SHOT_ATTACK_EFFECT = "LineageEffect.e_u020_c"; // ShotAttackProcess 0x105f5ef2
export const MOVER_IMPACT_EFFECTS = getMoverImpactEffects(false, true, true);

export function getMoverImpactEffects(lowDetail: boolean, critical: boolean, soulshot: boolean): string[] {
    return [lowDetail ? null : "LineageEffect.p_u002_a", critical ? criticalAttackImpact : null, soulshot ? "LineageEffect.e_u028_c" : null];
}

export function getSoulshotAttackImpact(caster: SkillActor_T, critical: boolean, grade: number): string {
    if (grade >= soulshotAttackImpacts.length) return null;

    // APawn::AssociateAttackedNotify 0x8bf605..0x8bf638: bUseDarkEffect (+0x1708, bit 0).
    const index = critical ? caster.getUnrealScriptProperty("bUseDarkEffect") ? 1 : 2 : 0;

    return soulshotAttackImpacts[grade][index];
}
