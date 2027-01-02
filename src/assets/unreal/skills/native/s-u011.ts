import type { NativeSkillEffect_T } from "../native-effects";

// Engine.dll Shot 0x7a7df6..0x7a7eb4 / 0x7a7fe0..0x7a806a: bTargetExcepted list or primary target, mode-2 trailer, rate1; light type 7 at 0x7a7ef0/0x7a80ab.
const effects: NativeSkillEffect_T[] = [{ phase: "shot", effectClass: "LineageEffect.s_u011_a", host: "target", owner: "target", attach: "trail", position: "center", speedRate: 1, pawnLight: { color: [0.9, 0.9, 0.9], radius: 20, lifeTime: 0.5, heightOffset: 1.5, blink: { period: 0, phase: 0 } }, associatedActors: "targetExcepted" }];

export default effects;
