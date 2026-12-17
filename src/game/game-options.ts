import type { GameConfig_T } from "@l2js/engine/contracts/config";
import type { WindowKeyBindings_T } from "./window-key-bindings";

export enum WaterEffect_T { None, All, Sky }

export type ModifierKey_T = "ctrl" | "alt" | "shift";
export type GameOptions_T = GameConfig_T & {
    extendedShadows: boolean;
    extendedGroundDetail: boolean;
    enhancedFog: boolean;
    invertMouseWheel: boolean;
    forceAttackKey: ModifierKey_T;
    fixedAttackKey: ModifierKey_T;
    corpseSelectKey: ModifierKey_T;
    windowKeyBindings: WindowKeyBindings_T;
    titleStatus: boolean;
    titleStatusCp: boolean;
    titleStatusHp: boolean;
    titleStatusMp: boolean;
};
