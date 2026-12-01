import { BufferGeometry, CustomBlending, Mesh, OneFactor, RedFormat, ShaderMaterial, SrcColorFactor, Vector2, Vector3, Vector4, WebGLRenderTarget, ZeroFactor } from "three";
import type { DepthTexture, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import type { AmbientOcclusionMode_T } from "../../assets/unreal/conf-files/un-conf-system";
import VERTEX_SHADER from "./shader/fullscreen-triangle.vs";
import DEPTH_SHADER from "./shader/ambient-occlusion-depth.glsl";
import FRAGMENT_SHADER from "./shader/ambient-occlusion.fs";
import COMPOSITE_SHADER from "./shader/ambient-occlusion-composite.fs";

export class AmbientOcclusion {
    protected readonly target = new WebGLRenderTarget(1, 1, { format: RedFormat, depthBuffer: false });
    protected readonly geometry = new BufferGeometry();
    protected readonly depthUniforms = {
        tDepth: { value: null as DepthTexture },
        depthParams: { value: new Vector3() },
        depthSize: { value: new Vector2() },
        reversedDepth: { value: false },
        aoSize: { value: new Vector2() },
        gtao: { value: false }
    };
    protected readonly material = new ShaderMaterial({
        depthTest: false, depthWrite: false,
        uniforms: {
            ...this.depthUniforms,
            projection: { value: new Vector4() }
        },
        vertexShader: VERTEX_SHADER,
        fragmentShader: DEPTH_SHADER + FRAGMENT_SHADER
    });
    protected readonly composite = new ShaderMaterial({
        depthTest: false, depthWrite: false,
        blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor,
        blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
        uniforms: { ...this.depthUniforms, tAO: { value: this.target.texture } },
        vertexShader: VERTEX_SHADER,
        fragmentShader: DEPTH_SHADER + COMPOSITE_SHADER
    });
    protected readonly mesh = new Mesh(this.geometry, this.material);
    public readonly item = { object: this.mesh, geometry: this.geometry, material: this.material, group: { count: 0 } };

    public constructor() {
        this.geometry.setDrawRange(0, 3);
    }

    public render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, depth: DepthTexture, mode: Exclude<AmbientOcclusionMode_T, "off">): boolean {
        const worldTarget = renderer.getRenderTarget();
        const width = worldTarget.width, height = worldTarget.height;
        const aoWidth = mode === "half" ? Math.ceil(width / 2) : width, aoHeight = mode === "half" ? Math.ceil(height / 2) : height;
        const projection = camera.projectionMatrix.elements;

        this.target.setSize(aoWidth, aoHeight);
        this.depthUniforms.tDepth.value = depth;
        this.depthUniforms.depthSize.value.set(width, height);
        this.depthUniforms.reversedDepth.value = camera.reversedDepth;
        this.depthUniforms.gtao.value = mode === "gtao";
        this.depthUniforms.depthParams.value.set(projection[10], projection[14], Math.log2(camera.far + 1));
        this.depthUniforms.aoSize.value.set(aoWidth, aoHeight);
        this.material.uniforms.projection.value.set(projection[0], projection[5], projection[8], projection[9]);

        const calls = renderer.info.render.calls;
        try {
            renderer.setRenderTarget(this.target);
            renderer.renderBufferDirect(camera, scene, this.geometry, this.material, this.mesh, null);
        } finally {
            renderer.setRenderTarget(worldTarget);
        }
        const compositeCalls = renderer.info.render.calls;
        if (compositeCalls === calls) return false;

        renderer.renderBufferDirect(camera, scene, this.geometry, this.composite, this.mesh, null);
        return renderer.info.render.calls !== compositeCalls;
    }

    public dispose() {
        this.target.dispose();
        this.geometry.dispose();
        this.material.dispose();
        this.composite.dispose();
    }
}

export default AmbientOcclusion;
