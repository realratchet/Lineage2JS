import { Color, CustomBlending, Data3DTexture, Frustum, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, MathUtils, Mesh, OneFactor, PlaneGeometry, RedFormat, RepeatWrapping, Scene, ShaderMaterial, Sphere, UnsignedByteType, WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer } from "three";
import { interpolateFogInfoColor, interpolateFogInfoSkyColor } from "./l2-env";
import { ColorByte } from "../utils/color-byte";
import GLOBAL_UNIFORMS from "../materials/global-uniforms";
import type { SectorObject } from "../objects/zone-object";
import VERTEX_SHADER from "./shader/fog-info.vs";
import FRAGMENT_SHADER from "./shader/fog-info.fs";

const tmpColorByte = new ColorByte();
const tmpColor = new Color();
const tmpSphere = new Sphere();
const tmpFogFrustum = new Frustum();

function createNoise() {
    const data = new Uint8Array(32 * 32 * 32);
    let seed = 1;
    for (let i = 0; i < data.length; i++) {
        seed = Math.imul(seed, 1664525) + 1013904223;
        data[i] = seed >>> 24;
    }

    const texture = new Data3DTexture(data, 32, 32, 32);
    texture.format = RedFormat;
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
    texture.needsUpdate = true;

    return texture;
}

export class FogInfoVolumes {
    protected readonly noise = createNoise();
    protected readonly scene = new Scene();
    protected readonly skyScene = new Scene();
    protected readonly geometry = new InstancedBufferGeometry();
    protected readonly plane = new PlaneGeometry(2, 2);
    protected readonly spheres = new InstancedBufferAttribute(new Float32Array(2048 * 4), 4, false, 16);
    protected readonly colors = new InstancedBufferAttribute(new Float32Array(2048 * 4), 4, false, 16);
    protected readonly skyColors = new InstancedBufferAttribute(new Float32Array(2048 * 4), 4, false, 16);
    protected readonly target: WebGLRenderTarget;
    protected readonly material = new ShaderMaterial({
        depthTest: false, depthWrite: false,
        blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor,
        uniforms: { fogFar: GLOBAL_UNIFORMS.fogFar, fogNoise: { value: this.noise }, globalTimeSeconds: GLOBAL_UNIFORMS.globalTimeSeconds },
        vertexShader: VERTEX_SHADER, fragmentShader: FRAGMENT_SHADER
    });
    protected readonly skyMaterial = new ShaderMaterial({
        transparent: true, depthTest: false, depthWrite: false,
        uniforms: { fogInfoMap: GLOBAL_UNIFORMS.fogInfoMap, fogInfoTexel: GLOBAL_UNIFORMS.fogInfoTexel },
        vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: `
            #define USE_ENHANCED_FOG
            #include <fog_info>
            void main() {
                vec2 uv = getFogInfoUV();
                vec4 sky = sampleFogInfo(uv, 0.0);
                gl_FragColor = resolveFogInfo(sampleFogInfo(uv, 15.0) + sky / (1.0 + 4.0 * sky.a));
            }
        `
    });

    public constructor(renderer: WebGLRenderer) {
        const type = renderer.extensions.has("EXT_color_buffer_float") ? HalfFloatType : UnsignedByteType;
        this.target = new WebGLRenderTarget(1, 1, { type, depthBuffer: false });
        this.geometry.index = this.plane.index;
        this.geometry.setAttribute("position", this.plane.getAttribute("position"));
        this.geometry.setAttribute("volumeSphere", this.spheres);
        this.geometry.setAttribute("volumeColor", this.colors);
        this.geometry.setAttribute("volumeSky", this.skyColors);

        const volumes = new Mesh(this.geometry, this.material), sky = new Mesh(this.plane, this.skyMaterial);
        volumes.frustumCulled = sky.frustumCulled = false;
        this.scene.add(volumes);
        this.skyScene.add(sky);
    }

    public draw(renderer: WebGLRenderer, camera: PerspectiveCamera, frustum: Frustum, sectors: SectorObject[], time: number, preset: string) {
        const near = GLOBAL_UNIFORMS.fogNear.value, far = GLOBAL_UNIFORMS.fogFar.value;
        GLOBAL_UNIFORMS.terrainHaze.value = MathUtils.smoothstep(near + far, 5000, 11000);
        const volumeFar = far * 2;
        tmpFogFrustum.copy(frustum);
        tmpFogFrustum.planes[4].constant += volumeFar - far;
        let count = 0;

        for (const sector of sectors) {
            if (sector.isRetired) continue;

            for (const info of sector.fogInfos) {
                const range = info.getFogRange(preset);
                if (range.B <= 0 || range.B >= far) continue;

                const radius = Math.max(info.affectRange.A, info.affectRange.B);
                const distance = camera.position.distanceTo(info.position) - radius;
                if (distance >= volumeFar || radius <= 0) continue;

                const density = 1 / range.B - 1 / far;
                const distant = density * MathUtils.smoothstep(density * radius, 0.1, 0.25) * (1 - MathUtils.smoothstep(distance, far, volumeFar));
                const groundDensity = MathUtils.lerp(density, distant * 0.35, MathUtils.smoothstep(distance, far * 0.6, far));

                tmpSphere.set(info.position, radius);
                const skyVisible = distant > 0 && tmpFogFrustum.intersectsSphere(tmpSphere);
                tmpSphere.center.z -= radius * 0.45;
                if (!skyVisible && (groundDensity <= 0 || !tmpFogFrustum.intersectsSphere(tmpSphere))) continue;

                const color = interpolateFogInfoColor(time, info.colors, tmpColorByte);

                if (count === this.spheres.count) throw new Error(`Too many visible fog volumes: ${count + 1}`);

                this.spheres.setXYZW(count, info.position.x, info.position.y, info.position.z, radius);
                this.colors.setXYZW(count, color.r / 255, color.g / 255, color.b / 255, groundDensity * 0.25); // leave room for overlapping volumes on RGBA8
                const sky = interpolateFogInfoSkyColor(time, info.colors, tmpColorByte);
                this.skyColors.setXYZW(count, sky.r / 255, sky.g / 255, sky.b / 255, distant * 0.25);
                count++;
            }
        }
        if (!count) return;

        this.geometry.instanceCount = count * 16;
        this.spheres.addUpdateRange(0, count * 4);
        this.colors.addUpdateRange(0, count * 4);
        this.skyColors.addUpdateRange(0, count * 4);
        this.spheres.needsUpdate = this.colors.needsUpdate = this.skyColors.needsUpdate = true;

        const target = renderer.getRenderTarget(), width = target ? target.width : renderer.domElement.width, height = target ? target.height : renderer.domElement.height;
        const tileWidth = Math.ceil(width / 10), tileHeight = Math.ceil(height / 10), alpha = renderer.getClearAlpha();

        this.target.setSize(tileWidth * 4, tileHeight * 4);
        renderer.getClearColor(tmpColor);
        renderer.setRenderTarget(this.target);
        try {
            renderer.setClearColor(0, 0);
            renderer.clear();
            renderer.render(this.scene, camera);
        } finally {
            renderer.setRenderTarget(target);
            renderer.setClearColor(tmpColor, alpha);
        }

        GLOBAL_UNIFORMS.fogInfoMap.value = this.target.texture;
        GLOBAL_UNIFORMS.fogInfoTexel.value.set(1 / width, 1 / height, 0.5 / tileWidth, 0.5 / tileHeight);
        renderer.render(this.skyScene, camera);
    }

    public dispose() {
        GLOBAL_UNIFORMS.fogInfoMap.value = null;
        this.noise.dispose();
        this.target.dispose();
        this.plane.dispose();
        this.geometry.dispose();
        this.material.dispose();
        this.skyMaterial.dispose();
    }
}

export default FogInfoVolumes;
