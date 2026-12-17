import EnvColor from "./env-color"
import type { EnvWind_T, PostProcessPreset_T } from "@l2js/engine/contracts/config";
import ColorByte from "../utils/color-byte";
import { Vector2 } from "three";
import type { EEnvCycle } from "@l2js/engine/contracts/env-time";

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
    skyMaterials: { skybox: string, hazering: string, clouds: string[] };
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
    public readonly wind: EnvWind_T | null;

    public constructor(setup: EnvSetup, fog: EnvFog, waterVolume: EnvWaterVolume, postProcess: PostProcessPreset_T[], wind: EnvWind_T | null = null) {
        this.setup = setup;
        this.fog = fog;
        this.waterVolume = waterVolume;
        this.postProcess = postProcess;
        this.wind = wind;
    }
}

export default EnvInfo;
