import getNativeEffect, { type NativeSkillEffect_T } from "@chronicle/assets/unreal/skills/native-effects";
import { call, if_, while_, return_, compile } from "./skill-program";
import type { NativeEffectBinding_T } from "./native-effect-bindings";
import type { NpcSkillAttack_T, NpcSkillEffectAction_T, NpcSkillEffectPhase_T } from "../un-pawn";
import type { IScriptFunctionDecodeInfo } from "../script-dump-loader";

export type SoulShotEffects_T = { sticks: string, books: string, hands: number[][], velocityScale?: number };

export type SkillVisualDefinition_T = {
    actions: NpcSkillEffectAction_T[] | null;
    effects: NativeSkillEffect_T[];
    soundPhases: NpcSkillEffectPhase_T[];
    cubicId?: number;
    finalShotOnly: boolean;
    transientRejected: boolean;
    transientSound?: boolean;
    soulshot?: SoulShotEffects_T;
    associatedActors: boolean;
    firecracker?: 1 | 2 | 3;
    echoCrystal?: boolean;
    programs: Record<NpcSkillEffectPhase_T, IScriptFunctionDecodeInfo>;
};

const programs = Object.fromEntries((["casting", "preshot", "shot", "explosion"] as NpcSkillEffectPhase_T[]).map(phase => [phase, {
    id: `SkillVisualEffect.${phase}`, owner: "SkillVisualEffect", name: phase, nativeIndex: 0, operatorPrecedence: 0, flags: 0, replicationOffset: 0, fields: [] as IScriptFunctionDecodeInfo["fields"],
    program: compile([
        if_(call("BeginPhase", phase), [
            while_(call("NextAction"), [
                if_(call("NotifyAction"), [], [return_(call("PhaseResult"))])
            ]),
            call("EndPhase")
        ]),
        return_(call("PhaseResult"))
    ])
}])) as Record<NpcSkillEffectPhase_T, IScriptFunctionDecodeInfo>;

export function createSkillVisualDefinition(actions: NpcSkillEffectAction_T[] | null, native: NativeEffectBinding_T = null): SkillVisualDefinition_T {
    return {
        actions,
        effects: native ? native.effects.flatMap(name => getNativeEffect(name, native.effectGroup)) : [],
        soundPhases: native ? native.soundPhases : [],
        cubicId: native?.cubicId,
        finalShotOnly: !!native?.finalShotOnly,
        transientRejected: !!native?.rejectTransient,
        transientSound: native?.transientSound,
        associatedActors: !!native?.associatedActors,
        firecracker: native?.firecracker,
        echoCrystal: native?.echoCrystal,
        programs
    };
}

export function getSkillHitTimeOffset(skill: NpcSkillAttack_T): number {
    const hasVisual = skill.visual ? skill.visual.actions !== null : skill.visualEffect.toLowerCase() !== "none";

    return hasVisual && skill.flyingTime >= 0.15 ? skill.flyingTime : skill.castStyle === 3 ? 0 : !hasVisual && [2, 5, 8, 10].includes(skill.castStyle) ? 0.4 : 0.15;
}

export function hasSkillEffectPhase(skill: NpcSkillAttack_T, phase: NpcSkillEffectPhase_T): boolean {
    if (!skill.visual) return false;

    return (skill.visual.actions || skill.visual.effects).some(effect => effect.phase === phase);
}

export function getSkillPreviewListTarget(skill: NpcSkillAttack_T): "selected" | "primary" | null {
    if (!skill.visual) return null;

    if (skill.previewTarget === "self" && skill.visual.actions?.some(action => action.onMultiTarget)) return "selected";
    if (skill.visual.associatedActors || skill.visual.effects.some(effect => effect.phase === "shot" && effect.pawnLightOnly && effect.associatedActors)) return "primary";
    return null;
}

export default createSkillVisualDefinition;
