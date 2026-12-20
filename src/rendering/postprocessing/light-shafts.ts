import { BufferGeometry, CustomBlending, Mesh, OneFactor, RedFormat, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, ZeroFactor } from "three";
import type { DepthTexture, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import VERTEX_SHADER from "./shader/fullscreen-triangle.vs";
import DEPTH_SHADER from "./shader/light-shafts-depth.glsl";
import SKY_SHADER from "./shader/light-shafts-sky.fs";
import FRAGMENT_SHADER from "./shader/light-shafts.fs";
import COMPOSITE_SHADER from "./shader/light-shafts-composite.fs";

export class LightShafts {
    public readonly source = new Vector2();
    protected readonly sky = new WebGLRenderTarget(1, 1, { format: RedFormat, depthBuffer: false });
    protected readonly target = new WebGLRenderTarget(1, 1, { format: RedFormat, depthBuffer: false });
    protected readonly geometry = new BufferGeometry();
    protected readonly depthUniforms = { tDepth: { value: null as DepthTexture }, reversedDepth: { value: false } };
    protected readonly shaftUniforms = { source: { value: this.source }, aspect: { value: 1 } };
    protected readonly skyMaterial = new ShaderMaterial({
        depthTest: false, depthWrite: false,
        uniforms: { ...this.depthUniforms, texel: { value: new Vector2() } },
        vertexShader: VERTEX_SHADER,
        fragmentShader: DEPTH_SHADER + SKY_SHADER
    });
    protected readonly material = new ShaderMaterial({
        depthTest: false, depthWrite: false,
        uniforms: { ...this.shaftUniforms, tSky: { value: this.sky.texture }, hazeFalloff: { value: 13 } },
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER
    });
    protected readonly composite = new ShaderMaterial({
        depthTest: false, depthWrite: false,
        blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor,
        blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
        uniforms: { ...this.depthUniforms, ...this.shaftUniforms, sunlight: { value: false }, tShafts: { value: this.target.texture }, tint: { value: new Vector3() }, depthParams: { value: new Vector3() } },
        vertexShader: VERTEX_SHADER,
        fragmentShader: DEPTH_SHADER + COMPOSITE_SHADER
    });
    protected readonly mesh = new Mesh(this.geometry, this.material);
    public readonly item = { object: this.mesh, geometry: this.geometry, material: this.material, group: { count: 0 } };

    public constructor() {
        this.geometry.setDrawRange(0, 3);
    }

    public setFogAmount(amount: number, sunlight: boolean): void {
        this.material.uniforms.hazeFalloff.value = sunlight ? 5.2 - 3.2 * amount : 13;
        this.composite.uniforms.sunlight.value = sunlight;
    }

    public render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, depth: DepthTexture, strength: number): boolean {
        const worldTarget = renderer.getRenderTarget();
        const width = worldTarget.width, height = worldTarget.height;
        const projection = camera.projectionMatrix.elements;

        this.target.setSize(Math.ceil(width / 4), Math.ceil(height / 4));
        this.sky.setSize(this.target.width, this.target.height);
        this.depthUniforms.tDepth.value = depth;
        this.depthUniforms.reversedDepth.value = camera.reversedDepth;
        this.shaftUniforms.aspect.value = width / height;
        this.skyMaterial.uniforms.texel.value.set(1 / width, 1 / height);
        this.composite.uniforms.depthParams.value.set(projection[10], projection[14], Math.log2(camera.far + 1));
        if (strength > 0) this.composite.uniforms.tint.value.set(0.63, 0.495, 0.33).multiplyScalar(strength);
        else this.composite.uniforms.tint.value.set(0.11, 0.16, 0.27).multiplyScalar(-strength);

        const calls = renderer.info.render.calls;
        try {
            renderer.setRenderTarget(this.sky);
            renderer.renderBufferDirect(camera, scene, this.geometry, this.skyMaterial, this.mesh, null);
            if (renderer.info.render.calls === calls) return false;

            renderer.setRenderTarget(this.target);
            renderer.renderBufferDirect(camera, scene, this.geometry, this.material, this.mesh, null);
        } finally {
            renderer.setRenderTarget(worldTarget);
        }
        const compositeCalls = renderer.info.render.calls;
        if (compositeCalls === calls + 1) return false;

        renderer.renderBufferDirect(camera, scene, this.geometry, this.composite, this.mesh, null);
        return renderer.info.render.calls !== compositeCalls;
    }

    public dispose() {
        this.sky.dispose();
        this.skyMaterial.dispose();
        this.target.dispose();
        this.geometry.dispose();
        this.material.dispose();
        this.composite.dispose();
    }
}

export default LightShafts;
