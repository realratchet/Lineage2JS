import { Frustum, Matrix4, WebGLCoordinateSystem } from "three";
import type { PerspectiveCamera, Scene, Vector2, Vector3 } from "three";
import type AudioManager from "../../audio/audio-manager";
import type { SoundZone_T } from "../../audio/reverb-environment";
import type { SectorObject } from "../../objects/zone-object";
import { ColorByte } from "../../utils/color-byte";
import { interpolateFogInfoColor, interpolateFogInfoSkyColor, interpolateFogInfoCloudColor, interpolateFogInfoHazeColor } from "../l2-env";
import type L2Environment from "../l2-env";
import Visualizer, { VisualizerMode, type EmitterDebugInfo_T, type FogSourceColors_T, type GlobalEnvColors_T, type ZoneFogData_T } from "../visualizer";

type RenderDebugHandlers_T = {
    setEmitterVisible(uuid: string, visible: boolean): void;
    setAllEmittersVisible(visible: boolean): void;
    setAmbientSoundMuted(id: string, muted: boolean): void;
    setAllAmbientSoundsMuted(muted: boolean): void;
    attach(visualizer: Visualizer): void;
    getSoundZone(): SoundZone_T;
    collectEmitters(): EmitterDebugInfo_T[];
};

const tmpFrustum = new Frustum();
const tmpViewProjection = new Matrix4();

export class RenderDebugComponent {
    protected visualizer: Visualizer;
    protected currentSectorIndex: Vector2 = null;
    protected readonly sectors = new Map<number, Map<number, SectorObject>>();
    protected readonly sectorColumn = new Map<number, SectorObject>();

    public constructor(protected readonly scene: Scene, protected readonly handlers: RenderDebugHandlers_T) {

        this.visualizer = this.createVisualizer();
    }

    public getVisualizer() { return this.visualizer; }

    protected createVisualizer(): Visualizer {
        const visualizer = new Visualizer(this.scene);
        visualizer.setEmitterVisibilityHandlers(this.handlers.setEmitterVisible, this.handlers.setAllEmittersVisible);
        visualizer.setAudioMuteHandlers(this.handlers.setAmbientSoundMuted, this.handlers.setAllAmbientSoundsMuted);
        return visualizer;
    }

    public refresh(sector: SectorObject, camera: PerspectiveCamera, frustum: Frustum, helperCamera: PerspectiveCamera, frustumCullingEnabled: boolean, leavesOnly: boolean, activeFogId: string): void {
        this.updateWorldOverlays(sector, camera, frustum, helperCamera, frustumCullingEnabled, true, activeFogId, leavesOnly, !leavesOnly);
    }

    public updateWorldOverlays(sector: SectorObject, camera: PerspectiveCamera, frustum: Frustum, helperCamera: PerspectiveCamera, frustumCullingEnabled: boolean, fog = false, activeFogId: string = null, leavesOnly = false, refreshFog = false): void {
        if (!sector || !this.visualizer.isEnabled()) return;
        const mode = this.visualizer.getMode();
        if (leavesOnly && mode !== VisualizerMode.Leaves) return;
        if (!refreshFog && mode !== VisualizerMode.Portals && mode !== VisualizerMode.Zones && mode !== VisualizerMode.Leaves && !(fog && mode === VisualizerMode.Fogs)) return;

        const cameraPos = (helperCamera || camera).position;
        const sectors = this.sectors;
        sectors.clear();
        this.sectorColumn.clear();
        if (sector.index) {
            this.sectorColumn.set(sector.index.y, sector);
            sectors.set(sector.index.x, this.sectorColumn);
        }

        switch (mode) {
            case VisualizerMode.Portals: this.visualizer.updatePortals(sectors, cameraPos); break;
            case VisualizerMode.Zones: this.visualizer.updateZones(sectors, cameraPos); break;
            case VisualizerMode.Leaves: {
                const cameraFrustum = helperCamera
                    ? tmpFrustum.setFromProjectionMatrix(tmpViewProjection.multiplyMatrices(helperCamera.projectionMatrix, helperCamera.matrixWorldInverse), WebGLCoordinateSystem, helperCamera.reversedDepth)
                    : frustum;
                this.visualizer.updateLeaves(sectors, cameraPos, cameraFrustum, frustumCullingEnabled);
                break;
            }
            case VisualizerMode.Fogs:
                if (fog) this.visualizer.updateFogs(sectors, activeFogId || undefined);
                break;
        }
        if (refreshFog && mode !== VisualizerMode.Fogs) this.visualizer.updateFogs(sectors, activeFogId || undefined);
    }

    public update(currentSector: SectorObject, camera: PerspectiveCamera, frustum: Frustum, helperCamera: PerspectiveCamera, frustumCullingEnabled: boolean, environment: L2Environment, activeFogId: string, audioManager: AudioManager, lastListenerPos: Vector3, currentTime: number): void {
        if (currentSector) {
            const sectorIndex = currentSector.index;
            if (this.currentSectorIndex === null || !sectorIndex.equals(this.currentSectorIndex)) {
                const wasEnabled = this.visualizer.isEnabled();
                const currentMode = this.visualizer.getMode();

                this.visualizer.destroy();
                this.scene.remove(this.visualizer.getGroup());
                this.scene.remove(this.visualizer.getFogGroup());
                this.scene.remove(this.visualizer.getEmitterLabelGroup());

                this.visualizer = this.createVisualizer();
                this.handlers.attach(this.visualizer);

                this.visualizer.setMode(currentMode);
                if (wasEnabled !== this.visualizer.isEnabled()) this.visualizer.toggle();

                this.currentSectorIndex = sectorIndex.clone();
            }
        } else if (this.currentSectorIndex !== null) this.currentSectorIndex = null;

        if (!this.visualizer.isEnabled()) return;

        this.updateWorldOverlays(currentSector, camera, frustum, helperCamera, frustumCullingEnabled, true, activeFogId);

        const mode = this.visualizer.getMode();
        // Always update HUD in Fogs/Audio mode to prevent stale data when transitioning between sectors or leaving them
        if (mode === VisualizerMode.Fogs) {
            // Capture raw source colors from the active fog if available
            let activeFogColors: FogSourceColors_T | undefined;
            if (activeFogId) {
                const fogInfo = currentSector?.fogInfos?.find(fi => fi.uuid === activeFogId);
                if (fogInfo) {
                    const timeOfDay = environment.getTimeOfDay();
                    activeFogColors = {
                        fog: interpolateFogInfoColor(timeOfDay, fogInfo.colors, new ColorByte()),
                        sky: interpolateFogInfoSkyColor(timeOfDay, fogInfo.colors, new ColorByte()),
                        cloud: interpolateFogInfoCloudColor(timeOfDay, fogInfo.colors, new ColorByte(), 0),
                        haze: interpolateFogInfoHazeColor(timeOfDay, fogInfo.colors, new ColorByte())
                    };
                }
            }
            // Capture global environment colors
            const globalEnvColors: GlobalEnvColors_T = {
                fog: environment.getFogColor(new ColorByte()),
                sky: environment.getSkyColor(new ColorByte()),
                cloud1: environment.getCloudColor(0, new ColorByte()),
                cloud2: environment.getCloudColor(1, new ColorByte()),
                cloud3: environment.getCloudColor(2, new ColorByte()),
                sun: environment.getSunColor(new ColorByte()),
                haze: environment.getHazeColor(new ColorByte())
            };

            // Capture active zone fog data
            let zoneFogData: ZoneFogData_T | undefined;
            const sector = currentSector;
            if (sector) {
                const zoneIndex = sector.findPositionZone(camera.position);
                if (zoneIndex !== null && sector.bspZones && sector.bspZones[zoneIndex]) {
                    const zoneData = sector.bspZones[zoneIndex];
                    const zi = zoneData.zoneInfo;
                    if (zi) {
                        zoneFogData = {
                            isFogZone: !!zi.isFogZone,
                            color: zi.fog ? new ColorByte().set(zi.fog.color[0] * 255, zi.fog.color[1] * 255, zi.fog.color[2] * 255, 255) : new ColorByte().set(0, 0, 0, 0),
                            start: zi.fog ? zi.fog.start : 0,
                            end: zi.fog ? zi.fog.end : 0
                        };
                    }
                }
            }

            this.visualizer.updateHUD(activeFogColors, globalEnvColors, zoneFogData);
        } else if (mode === VisualizerMode.Audio) {
            const musicState = audioManager.getMusicState();
            const ambientSounds = audioManager.getAmbientSounds();
            this.visualizer.updateAudioHUD(musicState, ambientSounds, currentTime, lastListenerPos, this.handlers.getSoundZone());
        } else if (mode === VisualizerMode.Emitters) {
            this.visualizer.updateEmitters(this.handlers.collectEmitters());
        }
    }
}

export default RenderDebugComponent;
