import { GLSL3, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget } from "three";
import type { Texture, WebGLRenderer } from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass";
import type { PostProcessPreset_T } from "../../assets/unreal/conf-files/un-conf-env";
import VERTEX_SHADER from "./shader/uglow.vs";
import LUMINANCE_PACKING from "./shader/uglow-luminance-packing.glsl";
import LUMINANCE_SHADER from "./shader/uglow-luminance.fs";
import EXPOSURE_SHADER from "./shader/uglow-exposure.fs";
import HDR_SHADER from "./shader/uglow-hdr.fs";
import BRIGHT_SHADER from "./shader/uglow-bright.fs";
import BLUR_SHADER from "./shader/uglow-blur.fs";
import SOFT_FOCUS_SHADER from "./shader/uglow-soft-focus.fs";
import COMBINE_SHADER from "./shader/uglow-combine.fs";

export class UGlowPass {
    protected readonly bloom = [new WebGLRenderTarget(1, 1, { depthBuffer: false }), new WebGLRenderTarget(1, 1, { depthBuffer: false })];
    protected readonly blurred = new WebGLRenderTarget(1, 1, { depthBuffer: false });
    protected readonly toneMapped = new WebGLRenderTarget(1, 1, { depthBuffer: false });
    protected readonly luminance = new WebGLRenderTarget(16, 16, { depthBuffer: false });
    protected readonly exposure = [new WebGLRenderTarget(1, 1, { depthBuffer: false }), new WebGLRenderTarget(1, 1, { depthBuffer: false })];
    protected readonly sceneUniform = { value: null as Texture };
    protected readonly glowUniform = { value: null as Texture };
    protected readonly luminanceMaterial = new ShaderMaterial({
        glslVersion: GLSL3, vertexShader: VERTEX_SHADER, fragmentShader: LUMINANCE_PACKING + LUMINANCE_SHADER, depthTest: false, depthWrite: false,
        uniforms: { tScene: this.sceneUniform }
    });
    protected readonly exposureMaterial = new ShaderMaterial({
        glslVersion: GLSL3, vertexShader: VERTEX_SHADER, fragmentShader: LUMINANCE_PACKING + EXPOSURE_SHADER, depthTest: false, depthWrite: false,
        uniforms: { tLuminance: { value: this.luminance.texture }, tPrevious: { value: null as Texture }, elapsed: { value: 0 }, expBase: { value: 0 }, expCoef: { value: 0 }, hasPrevious: { value: false } }
    });
    protected readonly hdrMaterial = new ShaderMaterial({
        glslVersion: GLSL3, vertexShader: VERTEX_SHADER, fragmentShader: LUMINANCE_PACKING + HDR_SHADER, depthTest: false, depthWrite: false,
        uniforms: { tScene: this.sceneUniform, tExposure: { value: null as Texture }, hdrParams: { value: new Vector4() } }
    });
    protected readonly brightMaterial = new ShaderMaterial({
        glslVersion: GLSL3, vertexShader: VERTEX_SHADER, fragmentShader: BRIGHT_SHADER, depthTest: false, depthWrite: false,
        uniforms: { tScene: this.glowUniform, cutoff: { value: 0 } }
    });
    protected readonly blurMaterial = new ShaderMaterial({
        glslVersion: GLSL3, vertexShader: VERTEX_SHADER, fragmentShader: BLUR_SHADER, depthTest: false, depthWrite: false,
        uniforms: { tBright: { value: null as Texture }, stepUV: { value: new Vector2() }, bloomScale: { value: 0 } }
    });
    protected readonly softFocusMaterial = new ShaderMaterial({
        glslVersion: GLSL3, vertexShader: VERTEX_SHADER, fragmentShader: SOFT_FOCUS_SHADER, depthTest: false, depthWrite: false,
        uniforms: { tScene: this.glowUniform, halfSize: { value: new Vector2() } }
    });
    protected readonly combineMaterial = new ShaderMaterial({
        glslVersion: GLSL3, vertexShader: VERTEX_SHADER, fragmentShader: COMBINE_SHADER, depthTest: false, depthWrite: false,
        uniforms: {
            tScene: this.glowUniform, tBloom: { value: this.bloom[1].texture }, tBlurred: { value: this.blurred.texture },
            tDepth: { value: null as Texture }, testDepth: { value: false }, farDepth: { value: 1 }, opacity: { value: 0 }
        }
    });
    protected readonly fsQuad = new FullScreenQuad(null);
    protected exposureIndex = 0;
    protected hasExposure = false;

    public resetExposure(): void { this.hasExposure = false; }

    protected draw(renderer: WebGLRenderer, target: WebGLRenderTarget, material: ShaderMaterial): boolean {
        const calls = renderer.info.render.calls;
        renderer.setRenderTarget(target);
        this.fsQuad.material = material;
        this.fsQuad.render(renderer);
        return renderer.info.render.calls !== calls;
    }

    public render(renderer: WebGLRenderer, source: WebGLRenderTarget, target: WebGLRenderTarget, preset: PostProcessPreset_T, elapsed: number, reversedDepth: boolean): boolean {
        if (!preset.glow && !preset.hdr) throw new Error(`Empty shader preset`);

        this.sceneUniform.value = this.glowUniform.value = source.texture;
        const nextExposure = 1 - this.exposureIndex;

        if (preset.hdr) {
            const hdr = preset.hdr, uniforms = this.exposureMaterial.uniforms;
            if (!this.draw(renderer, this.luminance, this.luminanceMaterial)) return false;

            uniforms.tPrevious.value = this.exposure[this.exposureIndex].texture;
            uniforms.hasPrevious.value = this.hasExposure;
            uniforms.elapsed.value = elapsed;
            uniforms.expBase.value = hdr.expBase;
            uniforms.expCoef.value = hdr.expCoef;
            if (!this.draw(renderer, this.exposure[nextExposure], this.exposureMaterial)) return false;

            this.hdrMaterial.uniforms.tExposure.value = this.exposure[nextExposure].texture;
            this.hdrMaterial.uniforms.hdrParams.value.set(hdr.gray, hdr.finalCoef, hdr.clampMin, hdr.clampMax);
            if (!this.draw(renderer, preset.glow ? this.toneMapped : target, this.hdrMaterial)) return false;
            this.glowUniform.value = this.toneMapped.texture;
        }

        if (preset.glow) {
            const glow = preset.glow, bloom = this.bloom, uniforms = this.blurMaterial.uniforms, combine = this.combineMaterial.uniforms;
            this.brightMaterial.uniforms.cutoff.value = glow.rgbCutoff;
            combine.opacity.value = glow.finalBlendOpacity;
            combine.tDepth.value = source.depthTexture;
            combine.testDepth.value = !preset.hdr && !!source.depthTexture;
            combine.farDepth.value = reversedDepth ? 0 : 1;
            uniforms.bloomScale.value = glow.bloomScale;
            if (!this.draw(renderer, bloom[0], this.brightMaterial)) return false;

            for (let i = 0; i < 3; i++) {
                const axis = i % 2;
                uniforms.tBright.value = bloom[axis].texture;
                uniforms.stepUV.value.set(axis ? 0 : 1 / bloom[0].width, axis ? 1 / bloom[0].height : 0);
                if (!this.draw(renderer, bloom[1 - axis], this.blurMaterial)) return false;
            }
            if (!this.draw(renderer, this.blurred, this.softFocusMaterial)) return false;
            if (!this.draw(renderer, target, this.combineMaterial)) return false;
        }

        if (preset.hdr) {
            this.exposureIndex = nextExposure;
            this.hasExposure = true;
        }
        return true;
    }

    public setSize(width: number, height: number): void {
        const resX = Math.max(1, Math.floor(width / 4)), resY = Math.max(1, Math.floor(height / 4));
        for (const target of this.bloom) target.setSize(resX, resY);
        this.blurred.setSize(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2)));
        this.softFocusMaterial.uniforms.halfSize.value.set(this.blurred.width, this.blurred.height);
        this.toneMapped.setSize(width, height);
    }

    public dispose(): void {
        for (const target of this.bloom) target.dispose();
        this.blurred.dispose();
        this.toneMapped.dispose();
        this.luminance.dispose();
        for (const target of this.exposure) target.dispose();
        this.luminanceMaterial.dispose();
        this.exposureMaterial.dispose();
        this.hdrMaterial.dispose();
        this.brightMaterial.dispose();
        this.blurMaterial.dispose();
        this.softFocusMaterial.dispose();
        this.combineMaterial.dispose();
    }
}

export default UGlowPass;
