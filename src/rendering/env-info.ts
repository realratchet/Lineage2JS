import EnvColor from "./env-color"
import type { PostProcessPreset_T } from "../assets/unreal/conf-files/un-conf-env";
import ColorByte from "../utils/color-byte";
import { Vector2 } from "three";
import type { EEnvCycle } from "@l2js/engine/env-consts";

type EnvSetup = {
    isClock: boolean;
    startTime: number;
    timeRatio: number;
    shadowTick: number;
    staticLightingAdjust: number;
    slopeSunAngle: number;
    subLightNum: number;
    timeEnv: { [key in EEnvCycle]: EnvColor };
    skybox: string;
    hazering: string;
    clouds: string[];
}

type EnvFog = Readonly<{
    ranges: Vector2[],
    fogSpeed: number;
}>;

type EnvWaterVolume = Readonly<{
    fogColor: ColorByte;
    fogStart: number;
    fogEnd: number;
    cellophaneColor: ColorByte;
}>;

export class EnvInfo {
    public readonly setup: EnvSetup;
    public readonly fog: EnvFog;
    public readonly waterVolume: EnvWaterVolume;
    public readonly postProcess: PostProcessPreset_T[];

    public constructor(setup: EnvSetup, fog: EnvFog, waterVolume: EnvWaterVolume, postProcess: PostProcessPreset_T[]) {
        this.setup = setup;
        this.fog = fog;
        this.waterVolume = waterVolume;
        this.postProcess = postProcess;
    }
}

export default EnvInfo;
