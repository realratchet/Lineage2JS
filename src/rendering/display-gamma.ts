import { WebGLRenderTarget, WebGLRenderer, ShaderMaterial, LinearFilter, RGBAFormat, DepthTexture, FloatType, HalfFloatType, UnsignedByteType } from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass";
import type { DisplayConfig_T } from "@l2js/engine/contracts/config";
import VERTEX_SHADER from "./shader/display-gamma.vs";
import FRAGMENT_SHADER from "./shader/display-gamma.fs";

export const GAMMA_STEPS = [1.2, 1.0, 0.8, 0.6, 0.4];

function getMultisampleCount(samples: Int32Array, requested: number): number {
    for (let i = samples.length - 1; i >= 0; i--)
        if (samples[i] >= requested) return samples[i];
    return 0;
}

// C4 D3DDrv.dll UpdateGamma RVA 0x12190: (Contrast+.5)*pow(i/255,1/Gamma)*65535 + (Brightness-.5)*32768 - Contrast*32768 + 16384
export class DisplayGammaPass {
    protected readonly target: WebGLRenderTarget;
    protected readonly material: ShaderMaterial;
    protected readonly fsQuad: FullScreenQuad;
    protected hdrSamples: boolean[] = null;

    public constructor(width: number, height: number, samples: number, protected readonly reversedDepth = false) {

        this.target = new WebGLRenderTarget(width, height, { minFilter: LinearFilter, magFilter: LinearFilter, format: RGBAFormat, samples });
        if (reversedDepth) this.target.depthTexture = new DepthTexture(width, height, FloatType);
        this.target.texture.name = "DisplayGammaPass.target";

        // the world render leaves autoClear off, so the blit must not depth-test against a stale buffer
        this.material = new ShaderMaterial({
            depthTest: false,
            depthWrite: false,
            uniforms: {
                tDiffuse: { value: null },
                applyGamma: { value: true },
                exponent: { value: 1.25 },
                scale: { value: 1.2 },
                offset: { value: (0.8 - 0.7) * 32768 / 65535 }
            },
            vertexShader: VERTEX_SHADER,
            fragmentShader: FRAGMENT_SHADER
        });

        this.fsQuad = new FullScreenQuad(this.material);
    }

    public setRamp({ brightness, contrast, gamma }: DisplayConfig_T) {
        this.material.uniforms.exponent.value = 1 / gamma;
        this.material.uniforms.scale.value = contrast + 0.5;
        this.material.uniforms.offset.value = (brightness - contrast) * 32768 / 65535;
    }

    public getTarget() { return this.target; }

    public resetHDRSamples(): void { this.hdrSamples = null; }

    public setPostProcess(renderer: WebGLRenderer, hdr: boolean, glow: boolean) {
        const target = this.target;
        let type: THREE.TextureDataType = UnsignedByteType;
        if (hdr && renderer.extensions.has("EXT_color_buffer_float")) {
            const samples = Math.min(renderer.capabilities.maxSamples, target.samples);
            if (!samples || this.supportsHDRSamples(renderer, samples)) type = HalfFloatType;
        }
        const depthTexture = this.reversedDepth || glow && !hdr;
        if (target.texture.type === type && !!target.depthTexture === depthTexture) return;

        target.dispose();
        target.texture.type = type;
        if (depthTexture && !target.depthTexture) target.depthTexture = new DepthTexture(target.width, target.height);
        else if (!depthTexture) target.depthTexture = null;
    }

    protected supportsHDRSamples(renderer: WebGLRenderer, samples: number): boolean {
        if (!this.hdrSamples) {
            const gl = renderer.getContext() as WebGL2RenderingContext;
            const colorSamples: Int32Array = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
            const depthSamples: Int32Array = gl.getInternalformatParameter(gl.RENDERBUFFER, this.reversedDepth ? gl.DEPTH_COMPONENT32F : gl.DEPTH_COMPONENT24, gl.SAMPLES);
            this.hdrSamples = [];
            for (let i = 1; i <= renderer.capabilities.maxSamples; i++) {
                const colorCount = getMultisampleCount(colorSamples, i);
                this.hdrSamples[i] = colorCount > 0 && colorCount === getMultisampleCount(depthSamples, i);
            }
        }
        return this.hdrSamples[samples];
    }

    public setSize(width: number, height: number) { this.target.setSize(width, height); }

    public render(renderer: WebGLRenderer, texture: THREE.Texture = this.target.texture, applyGamma = true) {
        this.material.uniforms.tDiffuse.value = texture;
        this.material.uniforms.applyGamma.value = applyGamma;

        renderer.setRenderTarget(null);
        this.fsQuad.render(renderer);
    }

    public dispose(): void {
        this.material.dispose();
        this.target.dispose();
    }
}

export default DisplayGammaPass;
