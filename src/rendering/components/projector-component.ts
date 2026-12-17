import { Vector3, type Camera, type Mesh, type Object3D, type Scene, type ShaderMaterial, type WebGLRenderer } from "three";
import type { RenderItem } from "three/src/renderers/webgl/WebGLRenderLists.js";
import type BaseActor from "../../base-actor";
import type { GameGUI_T } from "../../nwindow/nconsole-wnd";
import type DynamicLight from "../../objects/dynamic-light";
import BlobShadows from "../../objects/blob-shadows";
import ShadowProjector, { isInShadowRange, SHADOW_RANGE } from "../../objects/shadow-projector";
import type { SectorObject } from "../../objects/zone-object";
import MeshBounds from "../mesh-bounds";
import ProjectorRenderer from "../projector-renderer";
import type PawnRenderableComponent from "./pawn-renderable-component";

const tmpPawnPosition = new Vector3();
const tmpFocusPosition = new Vector3();
const tmpShadowDirection = new Vector3(0, 0, -1);
const arrShadowCasters: Object3D[] = [];
const SHADOW_TRANSITION_TIME = 250;

type ShadowTransition_T = { frame: number, time: number, projected: boolean, blend: number };

export class ProjectorComponent {
    protected readonly blobs = new BlobShadows();
    protected readonly shadowProjector = new ShadowProjector();
    protected readonly projectorRenderer = new ProjectorRenderer(this.shadowProjector);
    public readonly meshBounds = new MeshBounds(this.shadowProjector);
    public keepMinFrameRate = false; // GL2KeepMinFrameRate.
    public readonly largeShadowCasters = new Set<BaseActor>();
    protected pawnShadow = true;
    public extendedShadows = false;
    protected pawnShadowLimited = false;
    protected pawnShadowFrameTime = 1000 / 60;
    protected pawnShadowLowFrameRateTime = 0;
    protected pawnShadowRecoveryTime = 0;
    protected pawnShadowLastTickTime = 0;
    protected shadowFrame = 0;
    protected readonly shadowTransitions = new WeakMap<BaseActor, ShadowTransition_T>();
    protected readonly shadowOpacities = new Map<BaseActor, number>();

    public constructor(protected readonly scene: Scene, protected readonly getSector: (position: Vector3) => SectorObject, protected readonly getGui: () => GameGUI_T) {
        scene.add(this.blobs);
    }

    public setPawnShadow(enabled: boolean, extended = false): void {
        this.pawnShadow = enabled;
        this.extendedShadows = extended;
        this.shadowProjector.setExtendedShadows(enabled && extended);
    }

    public getFrameRate(): number { return 1000 / this.pawnShadowFrameTime; }
    public isPawnShadowLimited(): boolean { return this.pawnShadowLimited; }

    public isLargeShadowCaster(radius: number, position: Vector3, playerPosition: Vector3): boolean {
        return this.pawnShadow && radius > SHADOW_RANGE && isInShadowRange(position, playerPosition, this.extendedShadows ? 4 : 1);
    }

    public updateFrameRate(tickTime: number, inWorld: boolean): void {
        const frameTime = this.pawnShadowLastTickTime > 0 ? tickTime - this.pawnShadowLastTickTime : 0;
        this.pawnShadowLastTickTime = tickTime;
        if (inWorld && frameTime > 0) {
            this.pawnShadowFrameTime += (Math.min(frameTime, 100) - this.pawnShadowFrameTime) * Math.min(frameTime / 500, 1);
            this.pawnShadowLowFrameRateTime = !this.pawnShadowLimited && frameTime > 1000 / 30 ? this.pawnShadowLowFrameRateTime + Math.min(frameTime, 100) : 0;
            if (!this.pawnShadowLimited && this.pawnShadowLowFrameRateTime >= 3000) {
                this.pawnShadowLimited = true;
                this.keepMinFrameRate = true;
                this.pawnShadowRecoveryTime = 0;
            } else if (this.pawnShadowLimited && this.pawnShadowFrameTime < 1000 / 45) {
                this.pawnShadowRecoveryTime += frameTime;
                if (this.pawnShadowRecoveryTime >= 5000) {
                    this.pawnShadowLimited = false;
                    this.keepMinFrameRate = false;
                    this.pawnShadowRecoveryTime = 0;
                }
            } else this.pawnShadowRecoveryTime = 0;
        } else {
            this.pawnShadowLimited = false;
            this.keepMinFrameRate = false;
            this.pawnShadowFrameTime = 1000 / 60;
            this.pawnShadowLowFrameRateTime = 0;
            this.pawnShadowRecoveryTime = 0;
        }
    }

    // AShadowProjector::UpdateLightInfo 0x9363d0: daylight sun or straight down, never actor lights.
    public updatePawnShadow(renderer: WebGLRenderer, camera: Camera, player: BaseActor, pawnRenderables: Iterable<PawnRenderableComponent>, timeOfDay: number, inWorld: boolean, target: BaseActor): void {
        const focus = inWorld || player.visible ? player : camera; // AShadowProjector::execCheckVisible 0x93dd0f..0x93dd31: the controller's Pawn, else the controller

        focus.getWorldPosition(tmpFocusPosition);

        const sector = this.getSector(tmpFocusPosition);
        let sun: DynamicLight = null;

        if (sector && timeOfDay >= 6) // UL2NEnvManager::IsDay 0x105120c0: 6..24
            for (const light of sector.lightList)
                if (light.isSunlight) {
                    sun = light;
                    break;
                }

        if (sun) tmpShadowDirection.copy(sun.lightDirection).normalize();
        else tmpShadowDirection.set(-0, -0, -1);

        const minVertical = Math.abs(tmpShadowDirection.x) * 0.5;

        if (minVertical >= Math.abs(tmpShadowDirection.z))
            tmpShadowDirection.z = tmpShadowDirection.z < 0 ? -minVertical : minVertical;

        arrShadowCasters.length = 0;
        this.shadowOpacities.clear();
        this.shadowFrame++;
        if (this.pawnShadow) arrShadowCasters.push(player);

        this.blobs.geometry.instanceCount = 0;
        const extended = inWorld && this.extendedShadows;
        if (this.pawnShadow && (!this.pawnShadowLimited || extended)) {
            const gui = this.getGui();
            for (const component of pawnRenderables) {
                const pawn = component.getParent();
                if (pawn === player) continue;

                const projected = !this.pawnShadowLimited && (pawn === target || gui.hasNameplate(pawn) || !extended && (gui.getScreen() !== "world" || this.largeShadowCasters.has(pawn)));
                if (!extended || !pawn.visible || !this.blobs.canAddPawn(component)) {
                    if (projected) arrShadowCasters.push(pawn);
                    continue;
                }

                const alpha = this.updateShadowTransition(pawn, projected);
                if (alpha > 0) {
                    arrShadowCasters.push(pawn);
                    if (alpha < 1) this.shadowOpacities.set(pawn, alpha);
                }
                if (alpha < 1) this.blobs.addPawn(component, pawn.getWorldPosition(tmpPawnPosition), 1 - alpha);
            }
        }

        this.shadowProjector.update(renderer, focus, arrShadowCasters, tmpShadowDirection, this.largeShadowCasters, target, extended, this.shadowOpacities);
        this.blobs.finish();
    }

    protected updateShadowTransition(pawn: BaseActor, projected: boolean): number {
        const frame = this.shadowFrame, time = this.pawnShadowLastTickTime;
        let transition = this.shadowTransitions.get(pawn);
        if (!transition || transition.frame !== frame - 1) {
            transition = { frame, time, projected, blend: projected ? 1 : 0 };
            this.shadowTransitions.set(pawn, transition);
        } else {
            if (projected === transition.projected) {
                const step = (time - transition.time) / SHADOW_TRANSITION_TIME;
                transition.blend = projected ? Math.min(1, transition.blend + step) : Math.max(0, transition.blend - step);
            }
            transition.frame = frame;
            transition.time = time;
            transition.projected = projected;
        }

        const blend = transition.blend;
        return blend * blend * (3 - 2 * blend);
    }

    public attachSector(sector: SectorObject): void {
        this.shadowProjector.attachReceivers(sector);
        this.projectorRenderer.attach(sector, this.scene);
        this.projectorRenderer.attachStaticMeshes(sector, this.scene);
    }

    public attachStaticMeshes(sector: SectorObject): void {
        this.shadowProjector.attachReceivers(sector.staticMeshGroup);
        this.projectorRenderer.attachStaticMeshes(sector, this.scene);
    }

    public compileShadowReceiver(renderer: WebGLRenderer, scene: Scene, camera: Camera, mesh: Mesh) {
        return this.shadowProjector.compileReceiver(renderer, scene, camera, mesh);
    }

    public hasShadowReceiver(item: RenderItem): boolean {
        return this.shadowProjector.hasReceiver(item.object as Mesh, item.material as ShaderMaterial, item.group as unknown as THREE.GeometryGroup);
    }

    public insertBatch(items: (RenderItem | ShadowProjector["batchItem"])[], next: object): void {
        const index = items.indexOf(next as RenderItem);
        items.splice(index < 0 ? items.length : index, 0, this.shadowProjector.batchItem);
    }

    public prepare(sectors: readonly SectorObject[]): void { this.projectorRenderer.prepare(sectors, this.scene); }
    public finish(): void {
        this.projectorRenderer.finish();
        this.shadowProjector.finish();
    }

    public onContextRestored(): void { this.projectorRenderer.resetUploads(); }

    public dispose(): void {
        this.projectorRenderer.dispose();
        this.blobs.dispose();
        this.shadowProjector.dispose();
        this.shadowOpacities.clear();
        this.largeShadowCasters.clear();
        arrShadowCasters.length = 0;
    }
}

export default ProjectorComponent;
