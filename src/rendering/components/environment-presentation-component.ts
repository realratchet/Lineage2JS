import { Color, Fog, MathUtils } from "three";
import type { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import type { FogInfoObject, SectorObject, ZoneObject } from "../../objects/zone-object";
import { ColorByte } from "../../utils/color-byte";
import GLOBAL_UNIFORMS from "../../materials/global-uniforms";
import { FogBlendState, interpolateFogInfoColor, interpolateFogInfoSkyColor, interpolateFogInfoHazeColor, interpolateFogInfoCloudColor, interpolateFogInfoHazeColors, type default as L2Environment } from "../l2-env";
import type SkyRenderer from "../sky-renderer";

type EnvironmentPresentationHandlers_T = {
    getPawnFogPosition(): Vector3;
    getFogPreset(): string;
    isEnhancedFog(): boolean;
    getSector(position: Vector3): SectorObject;
    getSectorByCoords(x: number, y: number): SectorObject;
    isStreaming(): boolean;
    isAreaLoaded(position: Vector3): boolean;
    setUnderwater(volume: ReturnType<SectorObject["getWaterVolumeAt"]>, cellophane: ColorByte): void;
};

const tmpColorByte = new ColorByte();
const tmpColorByte_2 = new ColorByte();
const tmpColorByte_3 = new ColorByte();
const tmpColorByte_4 = new ColorByte();
const tmpColorByte_5 = new ColorByte();
const tmpFogColor = new ColorByte();

function blendFogColor(color: ColorByte, r: number, g: number, b: number, weight: number) {
    if (weight <= 0) return;

    color.set(
        Math.round(color.r * (1 - weight) + r),
        Math.round(color.g * (1 - weight) + g),
        Math.round(color.b * (1 - weight) + b)
    );
}

function isDungeonZone(source: L2Environment | ZoneObject | FogInfoObject) {
    return (source as ZoneObject).isZoneObject && !(source as ZoneObject).isSunAffected;
}

export class EnvironmentPresentationComponent {
    protected readonly fogBlend = new FogBlendState();
    protected fogSource: L2Environment | ZoneObject | FogInfoObject | null = null;
    protected readonly skyColors: ColorByte[] = [];
    protected readonly prevSkyColors: ColorByte[] = [];
    public isCameraCut = false;
    public outdoorFog = false;
    public activeFogId: string | null = null;

    public constructor(protected readonly renderer: WebGLRenderer, protected readonly scene: Scene, protected readonly camera: PerspectiveCamera, protected readonly skyRenderer: SkyRenderer, protected readonly farClip: number, protected readonly handlers: EnvironmentPresentationHandlers_T) {}

    public resetFogSource(): void { this.fogSource = null; }

    protected blendSkyColor(color: ColorByte, index: number, update: boolean) {
        let current = this.skyColors[index];

        if (!current) {
            current = this.skyColors[index] = color.clone();
            this.prevSkyColors[index] = color.clone();
        } else if (update) {
            current.copy(this.prevSkyColors[index]).lerp(color, 1 - this.fogBlend.remainingTime / this.fogBlend.totalTime);
        }

        color.copy(current);
    }

    public update(env: L2Environment, camera: PerspectiveCamera, helperCamera: PerspectiveCamera, deltaTime: number, updateAudio: boolean): void {
        if (!env) return;

        const mainView = camera === this.camera;
        const fogCamera = mainView && helperCamera ? helperCamera : camera;
        const fogPosition = mainView && this.handlers.getPawnFogPosition() || fogCamera.position;

        const targetSkyColor = env.getSkyColor(tmpColorByte);

        const presetIndex = parseInt(String(this.handlers.getFogPreset()).split(" ")[0]);
        const range = env.getEnv().fog.ranges[presetIndex - 1]; // 0-based array

        let targetFogStart = 2000;
        let targetFogEnd = 8000;

        if (range) {
            targetFogStart = range.x * 2048;
            targetFogEnd = range.y * 2048;
        } else {
            const defRange = env.getEnv().fog.ranges[0];
            if (defRange) {
                targetFogStart = defRange.x * 2048;
                targetFogEnd = defRange.y * 2048;
            }
        }

        let targetFogColor = env.getHazeColor(tmpColorByte_2);
        let fogSource: L2Environment | ZoneObject | FogInfoObject = env;

        // targetFogStart = 1;
        // targetFogEnd = 10

        const worldFogStart = targetFogStart, worldFogEnd = targetFogEnd;
        const sector = this.handlers.getSector(fogPosition);
        const blendedHazeColors: ColorByte[] = env.getHazeGradient();
        let skyVisibility = 1.0;
        let isIndoor = false;
        let blendByDistance = false;

        const targetCloudColors: ColorByte[] = [
            env.getCloudColor(0, new ColorByte()),
            env.getCloudColor(1, new ColorByte()),
            env.getCloudColor(2, new ColorByte())
        ];

        if (sector) {
            const zoneIndex = sector.findPositionZone(fogPosition);
            const zone = sector.zones.children[zoneIndex] as ZoneObject;

            isIndoor = zoneIndex !== 0 && !!zone && !zone.isSunAffected;

            // FLevelSceneNode::Render: direct zone fog (0x8f327c); outdoor world fog (0x8f3077-0x8f31b2).
            if (zone && zone.fog && (!zone.isSunAffected || !this.handlers.isStreaming())) {
                fogSource = zone;
                targetFogStart = zone.fog.near;
                targetFogEnd = zone.fog.far;
                targetFogColor.set(zone.fog.color.r * 255, zone.fog.color.g * 255, zone.fog.color.b * 255);
            } else if (zone && !zone.isSunAffected) {
                fogSource = zone;
                targetFogStart = this.farClip;
                targetFogEnd = this.farClip + 1;
            }

            let accSkyR = 0, accSkyG = 0, accSkyB = 0, totalSkyWeight = 0;
            let accHazeR = 0, accHazeG = 0, accHazeB = 0, totalHazeWeight = 0;
            let accCloudR = [0, 0, 0], accCloudG = [0, 0, 0], accCloudB = [0, 0, 0], totalCloudWeight = [0, 0, 0];

            let accStart = 0, accEnd = 0, accR = 0, accG = 0, accB = 0, totalFogWeight = 0;

            let accHArrR: number[] = [], accHArrG: number[] = [], accHArrB: number[] = [];

            let totalHArrWeight = 0;

            const presetIndex = this.handlers.getFogPreset();
            const timeOfDay = env.getTimeOfDay();

            const fogInfosAll: FogInfoObject[] = [];
            const sectorSize = 256 * 128;
            const currentX = Math.floor(fogPosition.x / sectorSize) + 20;
            const currentY = Math.floor(fogPosition.y / sectorSize) + 18;

            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    const s = this.handlers.getSectorByCoords(currentX + dx, currentY + dy);
                    if (s && s.fogInfos) {
                        for (const fi of s.fogInfos) {
                            if (!fogInfosAll.includes(fi)) {
                                fogInfosAll.push(fi);
                            }
                        }
                    }
                }
            }

            blendByDistance = this.handlers.isEnhancedFog() && !env.isEntryMap() && (fogSource === env || zone.isSunAffected);
            let nearest: FogInfoObject = null, minFogDist = Infinity;
            let maxHArrLen = 0, outsideWeight = 1, totalWeight = 0;
            const activeInfos: { fogInfo: FogInfoObject, weight: number, hArr: ColorByte[] }[] = [];

            for (const fogInfo of fogInfosAll) {
                const affectRange = fogInfo.affectRange;
                if (!affectRange) continue;

                const outer = Math.max(affectRange.A, affectRange.B);
                const dist = fogPosition.distanceTo(fogInfo.position);
                if (dist > outer) continue;

                if (dist < minFogDist) {
                    minFogDist = dist;
                    nearest = fogInfo;
                }

                if (dist === outer) continue;

                const inner = Math.min(affectRange.A, affectRange.B);
                const weight = blendByDistance ? MathUtils.smoothstep(outer - dist, 0, inner === outer ? outer * 0.5 : outer - inner)
                    : dist < inner ? 1 : (outer - dist) / (outer - inner); // C4 0x104307c0
                const hArr = interpolateFogInfoHazeColors(timeOfDay, fogInfo.colors);
                activeInfos.push({ fogInfo, weight, hArr });
                maxHArrLen = Math.max(maxHArrLen, hArr.length);
                outsideWeight *= 1 - weight;
                totalWeight += weight;
            }

            this.activeFogId = nearest ? nearest.uuid : null;
            if (blendByDistance) {
                // Keep the environment as the source so crossing a radius doesn't restart the timed fade.
                for (const info of activeInfos) info.weight *= (1 - outsideWeight) / totalWeight;
            } else if (nearest) {
                let covered = 1;

                targetFogStart = worldFogStart;
                targetFogEnd = worldFogEnd;
                targetFogColor = env.getHazeColor(tmpColorByte_2);
                fogSource = (this.fogSource as FogInfoObject)?.isFogInfo ? this.fogSource : nearest; // C4 0x10622d75 fades only between fog areas and the open world.
                for (let i = activeInfos.length - 1; i >= 0; i--) {
                    const info = activeInfos[i], weight = info.weight;

                    info.weight *= covered;
                    covered *= 1 - weight;
                }
            }

            activeInfos.forEach(({ fogInfo, weight, hArr }) => {
                const range = fogInfo.getFogRange(presetIndex);
                if (!range) return;

                const fogColor = interpolateFogInfoColor(timeOfDay, fogInfo.colors, tmpFogColor);
                const skyColor = interpolateFogInfoSkyColor(timeOfDay, fogInfo.colors, tmpColorByte_3);
                const hazeColor = interpolateFogInfoHazeColor(timeOfDay, fogInfo.colors, tmpColorByte_4);
                const cloudColors = [
                    interpolateFogInfoCloudColor(timeOfDay, fogInfo.colors, tmpColorByte_5, 0),
                    interpolateFogInfoCloudColor(timeOfDay, fogInfo.colors, new ColorByte(), 1),
                    interpolateFogInfoCloudColor(timeOfDay, fogInfo.colors, new ColorByte(), 2)
                ];

                accStart += range.A * weight;
                accEnd += range.B * weight;
                accR += fogColor.r * weight;
                accG += fogColor.g * weight;
                accB += fogColor.b * weight;
                totalFogWeight += weight;

                const skyAlpha = skyColor.a === 0 ? 255 : skyColor.a;
                const skyWeight = weight * (skyAlpha / 255);
                accSkyR += skyColor.r * skyWeight;
                accSkyG += skyColor.g * skyWeight;
                accSkyB += skyColor.b * skyWeight;
                totalSkyWeight += skyWeight;

                const hAlpha = hazeColor.a === 0 ? 255 : hazeColor.a;
                const hazeWeight = weight * (hAlpha / 255);
                accHazeR += hazeColor.r * hazeWeight;
                accHazeG += hazeColor.g * hazeWeight;
                accHazeB += hazeColor.b * hazeWeight;
                totalHazeWeight += hazeWeight;

                cloudColors.forEach((c, idx) => {
                    if (!c) return;
                    const cAlpha = c.a === 0 ? 255 : c.a;
                    const weightC = weight * (cAlpha / 255);
                    accCloudR[idx] += c.r * weightC;
                    accCloudG[idx] += c.g * weightC;
                    accCloudB[idx] += c.b * weightC;
                    totalCloudWeight[idx] += weightC;
                });

                if (hArr.length > 0) {
                    for (let i = 0; i < maxHArrLen; i++) {
                        const color = hArr[i] || hArr[hArr.length - 1];
                        accHArrR[i] = (accHArrR[i] || 0) + color.r * weight;
                        accHArrG[i] = (accHArrG[i] || 0) + color.g * weight;
                        accHArrB[i] = (accHArrB[i] || 0) + color.b * weight;
                    }
                    totalHArrWeight += weight;
                }
            });

            skyVisibility = 1.0;
            activeInfos.forEach(({ fogInfo, weight }) => {
                if ((fogInfo as any).useFogColorClear) {
                    skyVisibility = Math.max(0, skyVisibility - weight);
                }
            });

            targetFogStart = targetFogStart * (1 - totalFogWeight) + accStart;
            targetFogEnd = targetFogEnd * (1 - totalFogWeight) + accEnd;
            blendFogColor(targetFogColor, accR, accG, accB, totalFogWeight);
            blendFogColor(targetSkyColor, accSkyR, accSkyG, accSkyB, totalSkyWeight);

            targetCloudColors.forEach((tc, idx) => {
                blendFogColor(tc, accCloudR[idx], accCloudG[idx], accCloudB[idx], totalCloudWeight[idx]);
            });

            for (let i = 0; i < Math.min(maxHArrLen, blendedHazeColors.length); i++)
                blendFogColor(blendedHazeColors[i], accHArrR[i], accHArrG[i], accHArrB[i], totalHArrWeight);

            tmpColorByte_4.set(255, 255, 255, 255);
            blendFogColor(tmpColorByte_4, accHazeR, accHazeG, accHazeB, totalHazeWeight);
        }

        if (mainView) {
            if (updateAudio) {
                if (!this.fogSource || this.isCameraCut) {
                    this.fogBlend.snapToTarget(targetFogColor, targetFogStart, targetFogEnd);
                    this.skyColors.length = this.prevSkyColors.length = 0;
                    this.isCameraCut = this.isCameraCut && !this.handlers.isAreaLoaded(fogCamera.position);
                } else if (fogSource !== this.fogSource && !(isDungeonZone(fogSource) && isDungeonZone(this.fogSource))) { // C4 0x10623106 starts the fade only on the way in from an outdoor zone
                    this.prevSkyColors.forEach((color, index) => color.copy(this.skyColors[index]));
                    this.fogBlend.setTarget(targetFogColor, targetFogStart, targetFogEnd);
                } else {
                    this.fogBlend.targetColor.copy(targetFogColor);
                    this.fogBlend.targetStart = targetFogStart;
                    this.fogBlend.targetEnd = targetFogEnd;
                }
                this.fogSource = fogSource;
                this.fogBlend.update(deltaTime);
            }
            if (this.fogSource) {
                targetFogColor.copy(this.fogBlend.currentColor);
                targetFogStart = this.fogBlend.currentStart;
                targetFogEnd = this.fogBlend.currentEnd;
                this.blendSkyColor(targetSkyColor, 0, updateAudio);
                this.blendSkyColor(tmpColorByte_4, 1, updateAudio);
                for (let i = 0; i < targetCloudColors.length; i++) this.blendSkyColor(targetCloudColors[i], i + 2, updateAudio);
                for (let i = 0; i < blendedHazeColors.length; i++) this.blendSkyColor(blendedHazeColors[i], i + 5, updateAudio);
            }
        }

        const waterSector = this.handlers.getSector(fogCamera.position);
        const waterVolume = waterSector ? waterSector.getWaterVolumeAt(fogCamera.position) : null;

        const waterEnv = env.getEnv().waterVolume;

        if (updateAudio) this.handlers.setUnderwater(waterVolume, waterEnv.cellophaneColor);

        if (waterVolume) {
            if (waterVolume.fog) {
                targetFogColor.set(waterVolume.fog.color[0], waterVolume.fog.color[1], waterVolume.fog.color[2], 255);
                targetFogStart = waterVolume.fog.start;
                targetFogEnd = waterVolume.fog.end;
            } else {
                targetFogColor.copy(waterEnv.fogColor);
                targetFogStart = waterEnv.fogStart;
                targetFogEnd = waterEnv.fogEnd;
            }

            skyVisibility = 0;
        }

        const targetClearColor = targetSkyColor.clone();

        if (skyVisibility < 1.0)
            targetClearColor.lerp(targetFogColor, 1.0 - skyVisibility);

        this.skyRenderer.update(camera, env, targetSkyColor, tmpColorByte_4, blendedHazeColors, targetCloudColors, targetFogColor, targetFogStart, targetFogEnd, sector, targetClearColor, skyVisibility);

        const clearColorThree = new Color().setRGB(targetClearColor.r / 255, targetClearColor.g / 255, targetClearColor.b / 255);
        this.renderer.setClearColor(clearColorThree);

        const fogColorThree = new Color().setRGB(targetFogColor.r / 255, targetFogColor.g / 255, targetFogColor.b / 255);
        if (!this.scene.fog || !(this.scene.fog as any).isFog) {
            this.scene.fog = new Fog(fogColorThree, targetFogStart, targetFogEnd);
        } else {
            const sceneFog = this.scene.fog as Fog;
            sceneFog.color.copy(fogColorThree);
            sceneFog.near = targetFogStart;
            sceneFog.far = targetFogEnd;
        }

        GLOBAL_UNIFORMS.fogColor.value.copy(fogColorThree);
        if (GLOBAL_UNIFORMS.fogNear) GLOBAL_UNIFORMS.fogNear.value = targetFogStart;
        if (GLOBAL_UNIFORMS.fogFar) GLOBAL_UNIFORMS.fogFar.value = targetFogEnd;
        GLOBAL_UNIFORMS.clippingSphere.value.set(fogPosition.x, fogPosition.y, fogPosition.z, isIndoor && env.isEntryMap() ? Infinity : targetFogEnd - fogCamera.position.distanceTo(fogPosition)); // stays inside the culling camera's range
        GLOBAL_UNIFORMS.indoorRangeIgnored.value = isIndoor ? 1 : 0;
        this.outdoorFog = !!sector && !isIndoor && !waterVolume && (blendByDistance || fogSource === env || !!this.activeFogId);
    }
}

export default EnvironmentPresentationComponent;
