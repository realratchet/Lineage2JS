import type { GameOptions_T } from "./game-options";

export { SHADER_OPTIONS } from "@chronicle/assets/unreal/contracts/config";

export function getShaderOption(options: Partial<GameOptions_T>) { return options.postProcessType; }
export function setShaderOption(options: Partial<GameOptions_T>, type: number) { options.postProcessType = type; }
