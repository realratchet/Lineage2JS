import { MathUtils, NormalBlending, Vector2 } from "three";
import type { Fog, PerspectiveCamera, Scene, Texture, WebGLRenderer, WebGLRenderTarget } from "three";
import type { RenderItem } from "three/src/renderers/webgl/WebGLRenderLists.js";
import type { DisplayConfig_T, AmbientOcclusionMode_T, PostProcessPreset_T } from "@l2js/engine/contracts/config";
import type LitSkinnedMesh from "../../objects/lit-skinned-mesh";
import DisplayGammaPass from "../display-gamma";
import type L2Environment from "../l2-env";
import type NameplateDepth from "../nameplate-depth";
import type SkyRenderer from "../sky-renderer";
import AmbientOcclusion from "../postprocessing/ambient-occlusion";
import LightShafts from "../postprocessing/light-shafts";
import UGlowPass from "@chronicle/rendering/postprocessing/uglow-pass";

type WorldRenderItem_T = RenderItem | AmbientOcclusion["item"] | LightShafts["item"];

const tmpLightShaftSource = new Vector2();

function isAmbientOcclusionStatic(object: any): boolean {
    return (object.isBSPSection || object.isTerrain || object.isTerrainBatch || object.isTerrainDecoration || object.isStaticMeshActor)
        && !object.actorRenderable && !object.isSkinnedMesh && !object.isMovableObject && !object.isRotatingObject && !object.isVehicleMesh && !object.isAgitStaticMeshActor;
}

export class PostProcessingComponent {
    protected uGlowPass: UGlowPass = null;
    public postProcessType = 0;
    protected ambientOcclusion: AmbientOcclusion = null;
    public ambientOcclusionMode: AmbientOcclusionMode_T = "off";
    protected ambientOcclusionCanReuseDepth = false;
    protected lightShafts: LightShafts = null;
    protected lightShaftsShareAmbientOcclusionDepth = false;
    protected lightShaftsCanReuseDepth = false;
    public lightShaftsEnabled = false;
    protected lightShaftStrength = 0;
    protected worldPassPending = false;
    protected preset: PostProcessPreset_T = null;
    protected displayGamma = 0;
    protected readonly displayGammaPass: DisplayGammaPass;
    protected readonly worldTarget: WebGLRenderTarget;
    protected readonly arrDeferredOpaque: WorldRenderItem_T[] = [];

    public constructor(protected readonly nameplateDepth: NameplateDepth, samples: number, reversedDepth: boolean) {

        this.displayGammaPass = new DisplayGammaPass(256, 256, samples, reversedDepth);
        this.worldTarget = this.displayGammaPass.getTarget();
    }

    public getWorldTarget() { return this.worldTarget; }

    public getDisplayGamma() { return this.displayGamma; }

    public setDisplayGamma(display: DisplayConfig_T, value: unknown): void {
        this.displayGamma = display.gamma = parseFloat(value as any);
        if (this.displayGamma !== 0) this.displayGammaPass.setRamp(display);
    }

    public prepareFrame(renderer: WebGLRenderer, environment: L2Environment, skyRenderer: SkyRenderer, camera: PerspectiveCamera, fog: Fog): boolean {
        this.worldPassPending = false;
        const postProcess = this.postProcessType ? environment.getEnv().postProcess[this.postProcessType] : null;
        this.preset = postProcess;
        this.displayGammaPass.setPostProcess(renderer, !!postProcess?.hdr, !!postProcess?.glow);
        if (!postProcess?.hdr) this.uGlowPass?.resetExposure();
        this.lightShaftStrength = this.lightShaftsEnabled ? skyRenderer.getLightShaftSource(environment.getTimeOfDay(), camera, tmpLightShaftSource) : 0;
        if (this.lightShaftStrength) {
            if (!this.lightShafts) this.lightShafts = this.createLightShafts();
            this.lightShafts.source.copy(tmpLightShaftSource);
            const fogAmount = fog ? MathUtils.clamp((5000 - fog.near) / Math.max(1, fog.far - fog.near), 0, 1) : 0;
            this.lightShafts.setFogAmount(fogAmount, this.lightShaftStrength > 0);
            this.lightShaftStrength *= 1 + 2 * fogAmount;
        }
        return !!postProcess || this.displayGamma !== 0 || this.hasWorldPasses();
    }

    public hasWorldPasses() { return this.ambientOcclusionMode !== "off" || this.lightShaftStrength !== 0; }

    public hasPendingWorldPasses() { return this.worldPassPending; }

    public getLightShaftItem(): WorldRenderItem_T {
        if (!this.lightShaftStrength) return null;
        return this.lightShaftsShareAmbientOcclusionDepth ? this.ambientOcclusion.item : this.lightShafts.item;
    }

    public hasPreset() { return !!this.preset; }

    public insertWorldPasses(items: WorldRenderItem_T[], camera: PerspectiveCamera): void {
        const arrDeferredOpaque = this.arrDeferredOpaque;
        let ambientOcclusionIndex = -1;
        this.lightShaftsShareAmbientOcclusionDepth = false;
        if (this.ambientOcclusionMode !== "off") {
            let index = 0;
            for (const item of items) {
                if (isAmbientOcclusionStatic(item.object)) items[index++] = item;
                else arrDeferredOpaque.push(item);
            }
            if (index > 0) {
                if (!this.ambientOcclusion) this.ambientOcclusion = this.createAmbientOcclusion();
                ambientOcclusionIndex = index;
                this.ambientOcclusionCanReuseDepth = arrDeferredOpaque.length === 0;
                this.ambientOcclusion.item.object.layers.mask = camera.layers.mask;
                items[index++] = this.ambientOcclusion.item;
            }
            for (const item of arrDeferredOpaque) items[index++] = item;
            arrDeferredOpaque.length = 0;
        }
        if (!this.lightShaftStrength) return;

        let index = items.length;
        while (index > 0) {
            const { material, object } = items[index - 1];
            if (!material.transparent || !material.depthWrite || material.blending !== NormalBlending || !(object as LitSkinnedMesh).actorRenderable) break;
            index--;
        }

        if (ambientOcclusionIndex >= 0 && index === ambientOcclusionIndex + 1) {
            this.lightShaftsShareAmbientOcclusionDepth = true;
            return;
        }

        this.lightShaftsCanReuseDepth = index === items.length;
        this.lightShafts.item.object.layers.mask = camera.layers.mask;
        for (let i = items.length; i > index; i--) items[i] = items[i - 1];
        items[index] = this.lightShafts.item;
    }

    public render(renderer: WebGLRenderer, target: WebGLRenderTarget, elapsed: number, reversedDepth: boolean): boolean {
        const source = this.worldTarget;
        if (!this.uGlowPass) this.uGlowPass = this.createUGlowPass(source.width, source.height);
        return this.uGlowPass.render(renderer, source, target, this.preset, elapsed, reversedDepth);
    }

    public setSize(width: number, height: number): void {
        this.uGlowPass?.setSize(width, height);
        this.displayGammaPass.setSize(width, height);
    }

    public present(renderer: WebGLRenderer, texture: Texture): void {
        this.displayGammaPass.render(renderer, texture, this.displayGamma !== 0);
    }

    public onContextRestored(): void {
        this.uGlowPass?.resetExposure();
        this.displayGammaPass.resetHDRSamples();
    }

    public dispose(): void {
        this.ambientOcclusion?.dispose();
        this.lightShafts?.dispose();
        this.uGlowPass?.dispose();
        this.displayGammaPass.dispose();
    }

    protected createAmbientOcclusion(): AmbientOcclusion {
        const ambientOcclusion = new AmbientOcclusion();
        ambientOcclusion.item.object.onBeforeRender = (renderer, scene, camera) => {
            if (renderer.getRenderTarget() !== this.worldTarget) return;

            const depth = this.nameplateDepth.captureWorldDepth(this.ambientOcclusionCanReuseDepth);
            if (this.ambientOcclusionMode !== "off" && !ambientOcclusion.render(renderer, scene as Scene, camera as PerspectiveCamera, depth, this.ambientOcclusionMode))
                this.worldPassPending = true;
            if (this.lightShaftsShareAmbientOcclusionDepth && !this.lightShafts.render(renderer, scene as Scene, camera as PerspectiveCamera, depth, this.lightShaftStrength))
                this.worldPassPending = true;
        };
        return ambientOcclusion;
    }

    protected createLightShafts(): LightShafts {
        const lightShafts = new LightShafts();
        lightShafts.item.object.onBeforeRender = (renderer, scene, camera) => {
            if (renderer.getRenderTarget() !== this.worldTarget) return;

            const depth = this.nameplateDepth.captureWorldDepth(this.lightShaftsCanReuseDepth);
            if (!lightShafts.render(renderer, scene as Scene, camera as PerspectiveCamera, depth, this.lightShaftStrength))
                this.worldPassPending = true;
        };
        return lightShafts;
    }

    protected createUGlowPass(width: number, height: number): UGlowPass {
        const pass = new UGlowPass();
        pass.setSize(width, height);
        return pass;
    }
}

export default PostProcessingComponent;
