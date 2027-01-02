import type { GameConfig_T } from "@l2js/engine/contracts/config";
import type { WindowKeyBindings_T } from "./window-key-bindings";

export enum WaterEffect_T { None, All, Sky }

export type ModifierKey_T = "ctrl" | "alt" | "shift";
export type GameOptions_T = GameConfig_T & {
    extendedShadows: boolean;
    extendedGroundDetail: boolean;
    waterReflection: WaterEffect_T;
    enhancedFog: boolean;
    invertMouseWheel: boolean;
    useJoystick: boolean;
    forceAttackKey: ModifierKey_T;
    fixedAttackKey: ModifierKey_T;
    corpseSelectKey: ModifierKey_T;
    windowKeyBindings: WindowKeyBindings_T;
    modelDetail?: number;
    skipAnim?: number;
    titleStatus: boolean;
    titleStatusCp: boolean;
    titleStatusHp: boolean;
    titleStatusMp: boolean;
};
