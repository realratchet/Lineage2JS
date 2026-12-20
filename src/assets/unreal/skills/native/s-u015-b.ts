import type { NativeSkillEffect_T } from "../native-effects";

const effects: NativeSkillEffect_T[] = [
    // C4 Engine.dll Shot 0x104d5a9d..0x104d5acd: only the FinalShot notify spawns and sounds; 0x7a5ad3 splits bTargetExcepted list/primary.
    // 0x7a5d9c divides target radius by 2; class 0x7a5c9d/0x7a5e3d, target Owner and null host at 0x7a5e48..0x7a5e53.
    { phase: "shot", finalShot: true, effectClass: "LineageEffect.s_u015_b", host: "target", owner: "target", position: "center", rotation: "targetDisplacement", radiusOffset: -1 / 2, speedRate: 1, associatedActors: "targetExcepted" }
];

export default effects;
