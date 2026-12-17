import type { ANativePackage, APackage, EnginePackage_T } from "@l2js/core";
import { EEnvCycle } from "../env-consts";
import BaseConfigFile from "./un-base-config";
import UConfigTimeEnv from "./un-conf-timeenv";
import { consumeNextValue, consumeTuple, findSection, parseConfigFile, skipToNextToken } from "./conf-parser";
import type { UMaterial } from "../un-material";
import type { Vector2Arr, ColorArr } from "../library-types";
import type { IL2NEnvLightDecodeInfo } from "../un-l2env";

export type ILNEnvSetupDecodeInfo = {
    isClock: boolean,
    startTime: number,
    timeRatio: number,
    shadowTick: number,
    staticLightingAdjust: number,
    slopeSunAngle: number,
    subLightNum: number
    timeEnv: { [key in EEnvCycle]: IL2NEnvLightDecodeInfo }
    skybox: string,
    hazering: string,
    clouds: string[],
    skyMaterials: { skybox: string, hazering: string, clouds: string[] }
};

export type IL2NEnvDecodeInfo = {
    envSetup: ILNEnvSetupDecodeInfo,
    postProcess: PostProcessPreset_T[],
    wind: EnvWind_T | null,
    fog: {
        ranges: Vector2Arr[];
        fogSpeed: number;
    },
    waterVolume: {
        fogColor: ColorArr;
        fogStart: number;
        fogEnd: number;
        cellophaneColor: ColorArr;
    }
};

export type EnvWind_T = { direction: Vector2Arr; speed: number; accel: number };

class EnvSetup {
    public isClock: boolean;
    public startTime: number;
    public timeRatio: number;

    public skyboxName: string;
    public hazeringName: string;
    public cloudNames: string[];

    public skybox: UMaterial;
    public hazering: UMaterial;
    public clouds: UMaterial[];

    public shadowTick: number;
    public staticLightingAdjust: number;
    public slopeSunAngle: number;
    public subLightNum: number;

    public timeEnv: { [key in EEnvCycle]: UConfigTimeEnv };

    public getDecodeInfo(): ILNEnvSetupDecodeInfo {
        return {
            isClock: this.isClock,
            startTime: this.startTime,
            timeRatio: this.timeRatio,
            shadowTick: this.shadowTick,
            staticLightingAdjust: this.staticLightingAdjust,
            slopeSunAngle: this.slopeSunAngle,
            subLightNum: this.subLightNum,
            timeEnv: Object.fromEntries(Object.entries(this.timeEnv).map(([k, v]) => [k, v.getDecodeInfo()])) as any,
            skybox: this.skybox?.name,
            hazering: this.hazering?.name,
            clouds: this.clouds.map(c => c.name),
            skyMaterials: { skybox: this.skybox?.uuid, hazering: this.hazering?.uuid, clouds: this.clouds.map(c => c.uuid) }
        };
    }
};

type EnvFog = {
    ranges: Vector2Arr[];
    fogSpeed: number;
};

type EnvWaterVolume = {
    fogColor: ColorArr;
    fogStart: number;
    fogEnd: number;
    cellophaneColor: ColorArr;
};

type GlowPreset_T = { rgbCutoff: number; bloomScale: number; finalBlendOpacity: number };
type HDRPreset_T = { gray: number; finalCoef: number; expBase: number; expCoef: number; clampMin: number; clampMax: number };
export type PostProcessPreset_T = { glow: GlowPreset_T | null; hdr: HDRPreset_T | null };

export class UConfigEnv extends BaseConfigFile {
    declare protected envSetup: EnvSetup;
    declare protected fog: EnvFog;
    declare protected waterVolume: EnvWaterVolume;
    declare protected postProcess: PostProcessPreset_T[];
    declare protected wind: EnvWind_T | null;

    public async load(pkgNative: ANativePackage, pkgEngine: EnginePackage_T, pkgL2Skies: APackage): Promise<this> {
        const fileContents = this.decodeConfig();

        // Parse [EnvSetup]
        this.loadEnvSetup(fileContents);

        // Parse [FOG]
        this.loadFog(fileContents);

        // Parse [WaterVolume]
        this.loadWaterVolume(fileContents);

        const sections = parseConfigFile(fileContents);
        this.loadPostProcessPresets(sections);
        this.loadWind(sections.get("wind") ?? []);

        // Parse TimeEnvFileName and load them
        await this.loadTimeEnvs(fileContents, pkgNative, pkgEngine);

        this.envSetup.clouds = new Array(this.envSetup.cloudNames.length);

        for (const exp of pkgL2Skies.exports) {
            let cloudIndex = -1;

            if (exp.objectName === this.envSetup.skyboxName)
                this.envSetup.skybox = pkgL2Skies.fetchObject(exp.index + 1);
            else if (exp.objectName === this.envSetup.hazeringName)
                this.envSetup.hazering = pkgL2Skies.fetchObject(exp.index + 1);
            else if ((cloudIndex = this.envSetup.cloudNames.indexOf(exp.objectName)) >= 0)
                this.envSetup.clouds[cloudIndex] = pkgL2Skies.fetchObject(exp.index + 1);
        }

        return this;
    }

    public getDecodeInfo(): IL2NEnvDecodeInfo {
        return {
            envSetup: this.envSetup.getDecodeInfo(),
            fog: this.fog,
            waterVolume: this.waterVolume,
            postProcess: this.postProcess,
            wind: this.wind
        };
    }

    protected loadWind(entries: [string, string][]): void {
        const values = new Map(entries.map(([key, value]) => [key.toLowerCase(), value]));
        if (values.get("defaultwind")?.toLowerCase() === "false") {
            this.wind = null;
            return;
        }

        const direction = consumeTuple(values.get("direction") ?? "");
        this.wind = { direction: [Number(direction.x ?? 0), Number(direction.y ?? 1)], speed: Number(values.get("speed") ?? 48), accel: Number(values.get("accel") ?? 4) };
    }

    private loadEnvSetup(fileContents: string): void {
        let readOffset = findSection(fileContents, "EnvSetup");

        const setup = this.envSetup = new EnvSetup();

        setup.cloudNames = [];

        while (true) {
            readOffset = skipToNextToken(fileContents, readOffset);
            if (readOffset >= fileContents.length || fileContents[readOffset] === "[") break;

            let nameMax: string, nameVal: string, readContent: number;

            try {
                [nameMax, nameVal, readContent] = consumeNextValue(fileContents, readOffset);
            } catch { break; }

            readOffset += readContent;

            switch (nameMax.toLowerCase()) {
                case "isclock": setup.isClock = nameVal.toLowerCase() === "true" ? true : false; break;
                case "starttime": setup.startTime = parseInt(nameVal); break;
                case "timeratio": setup.timeRatio = parseInt(nameVal); break;
                case "skybox": setup.skyboxName = nameVal; break;
                case "hazering": setup.hazeringName = nameVal; break;
                case "shadowtick": setup.shadowTick = parseFloat(nameVal); break;
                case "staticlightingadjust": setup.staticLightingAdjust = parseFloat(nameVal); break;
                case "slopesunangle": setup.slopeSunAngle = parseFloat(nameVal); break;
                case "sublightnum": setup.subLightNum = parseInt(nameVal); break;
                case "numcloudcolor": /* handled implicitly by accumulation */ break;
                default:
                    if (nameMax.toLowerCase().startsWith("cloud")) {
                        setup.cloudNames.push(nameVal);
                    }
                    break;
            }
        }
    }

    private loadFog(fileContents: string): void {
        let readOffset = findSection(fileContents, "FOG");
        const fog: Partial<EnvFog> = {
            ranges: []
        };

        const starts: number[] = [];
        const ends: number[] = [];

        while (true) {
            readOffset = skipToNextToken(fileContents, readOffset);
            if (readOffset >= fileContents.length || fileContents[readOffset] === "[") break;

            let nameMax: string, nameVal: string, readContent: number;

            try {
                [nameMax, nameVal, readContent] = consumeNextValue(fileContents, readOffset);
            } catch { break; }

            readOffset += readContent;

            const lowerName = nameMax.toLowerCase();

            if (lowerName === "fogspeed") {
                fog.fogSpeed = parseFloat(nameVal);
            } else {
                const startMatch = lowerName.match(/^startrange(\d+)$/);
                if (startMatch) {
                    starts[parseInt(startMatch[1]) - 1] = parseFloat(nameVal);
                } else {
                    const endMatch = lowerName.match(/^endrange(\d+)$/);
                    if (endMatch) {
                        ends[parseInt(endMatch[1]) - 1] = parseFloat(nameVal);
                    }
                }
            }
        }

        for (let i = 0; i < Math.max(starts.length, ends.length); i++) {
            fog.ranges[i] = [starts[i] ?? 0, ends[i] ?? 0];
        }

        this.fog = fog as EnvFog;
    }

    private loadWaterVolume(fileContents: string): void {
        let readOffset = findSection(fileContents, "WaterVolume");
        const water: Partial<EnvWaterVolume> = {};

        while (true) {
            readOffset = skipToNextToken(fileContents, readOffset);
            if (readOffset >= fileContents.length || fileContents[readOffset] === "[") break;

            let nameMax: string, nameVal: string, readContent: number;

            try {
                [nameMax, nameVal, readContent] = consumeNextValue(fileContents, readOffset);
            } catch { break; }

            readOffset += readContent;

            switch (nameMax.toLowerCase()) {
                case "watervolumefogcolor": {
                    const rgb = consumeTuple(nameVal);
                    water.fogColor = [parseInt(rgb.r), parseInt(rgb.g), parseInt(rgb.b), 255];
                    break;
                }
                case "watervolumefogstart": water.fogStart = parseFloat(nameVal); break;
                case "watervolumefogend": water.fogEnd = parseFloat(nameVal); break;
                case "watervolumecellophanecolor": {
                    const rgb = consumeTuple(nameVal);
                    water.cellophaneColor = [parseInt(rgb.r), parseInt(rgb.g), parseInt(rgb.b), parseInt(rgb.a)];
                    break;
                }
            }
        }

        this.waterVolume = water as EnvWaterVolume;
    }

    protected loadPostProcessPresets(sections: Map<string, [string, string][]>): void {
        this.postProcess = [null];

        for (let i = 1; i <= 5; i++) {
            const values = new Map((sections.get(`s${i}`) || []).map(([key, value]) => [key.toLowerCase(), value.trim()]));
            // UGlowEffect::UpdateGlowEffectParms 0x7dc6a0 and UHDREffect::UpdateParams 0x7dc430.
            const glow = values.get("glow")?.toLowerCase() === "true" ? {
                rgbCutoff: getPostProcessNumber(values, "rgbcutoff", 0.8),
                bloomScale: getPostProcessNumber(values, "bloomscale", 1.5),
                finalBlendOpacity: getPostProcessNumber(values, "finalblendopacity", 85) / 255
            } : null;
            const hdr = values.get("hdr")?.toLowerCase() === "true" ? {
                gray: getPostProcessNumber(values, "gray", 0.6),
                finalCoef: getPostProcessNumber(values, "finalcoef", 3.5),
                expBase: getPostProcessNumber(values, "expbase", 0.98),
                expCoef: getPostProcessNumber(values, "expcoef", 30),
                clampMin: getPostProcessNumber(values, "clampmin", 0.25),
                clampMax: getPostProcessNumber(values, "clampmax", 0.75)
            } : null;

            this.postProcess.push(glow || hdr ? { glow, hdr } : null);
        }
    }

    private async loadTimeEnvs(fileContents: string, pkgNative: ANativePackage, pkgEngine: EnginePackage_T): Promise<void> {
        let readOffset = findSection(fileContents, "EnvSetup");

        // Skip till TimeEnvFileNum
        while (true) {
            try {
                const [nameMax, _, readContent] = consumeNextValue(fileContents, readOffset);
                if (nameMax.toLowerCase() === "timeenvfilenum") {
                    readOffset += readContent;
                    break;
                }
                readOffset += readContent;
            } catch {
                break;
            }
        }

        this.envSetup.timeEnv = {} as any;
        const cycles = [EEnvCycle.Normal, EEnvCycle.Dusk, EEnvCycle.Dawn];

        for (const cycle of cycles) {
            const [nameMax, nameVal, readContent] = consumeNextValue(fileContents, readOffset);
            if (nameMax.toLowerCase().startsWith("timeenvfilename")) {
                const env = await (new UConfigTimeEnv(`assets/system/${nameVal.toLowerCase()}`).asReadable()).decode();
                this.envSetup.timeEnv[cycle] = env.load(pkgNative, pkgEngine);
                readOffset += readContent;
            }
        }
    }
}

function getPostProcessNumber(values: Map<string, string>, key: string, defaultValue: number): number {
    const value = values.get(key);
    if (value === undefined) return defaultValue;

    const number = parseFloat(value);
    if (!Number.isFinite(number)) throw new Error(`Invalid post-process setting '${key}=${value}'.`);
    return number;
}

export default UConfigEnv;
