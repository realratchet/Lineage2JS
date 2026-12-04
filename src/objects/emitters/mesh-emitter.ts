import MeshEmitterMaterial from "../../materials/mesh-emitter-material/mesh-emitter-material";
import type { ParticleMaterialInitSettings_T } from "../../materials/particle-material/particle-material";
import { DoubleSide, FrontSide, Mesh, Vector4, type Camera, type Scene, type WebGLRenderer } from "three";
import BaseEmitter from "./base-emitter";
import InstancedMeshParticles from "./instanced-mesh-particles";
import type { EmitterConfig_T } from "@l2js/engine/contracts/emitter";

export class MeshEmitter extends BaseEmitter {
    declare protected materials: (ParticleMaterialInitSettings_T | THREE.Material)[];
    protected geometry: THREE.BufferGeometry;
    declare protected useMeshBlendMode: boolean;
    declare protected renderTwoSided: boolean;
    declare protected useParticleColor: boolean;
    declare protected isDepthTesting: boolean;
    declare protected isDepthWriting: boolean;
    protected shareParticleMaterial: boolean;
    protected sharedMaterials: THREE.Material[] = null;

    public constructor(config: MeshEmitterConfig_T) {
        super(config);
        this.finishConstruction(config);
    }

    protected initSettings(config: MeshEmitterConfig_T): void {
        (this as any).isMeshEmitter = true;
        this.geometry = config.geometry;
        this.materials = Array.isArray(config.materials) ? config.materials : [config.materials];
        this.useMeshBlendMode = config.useMeshBlendMode;
        this.renderTwoSided = config.renderTwoSided;
        this.useParticleColor = config.useParticleColor;
        // Engine.dll 0x880bdf selects the original material even after UseParticleColor's wrapper at 0x880bae.
        this.ignoreParticleColor = config.useMeshBlendMode;

        if (!this.geometry.boundingSphere) this.geometry.computeBoundingSphere();
        this.particleGeometryRadius = this.geometry.boundingSphere.radius;

        const settings = this.materials[0] as ParticleMaterialInitSettings_T;
        this.shareParticleMaterial = this.materials.every(m => !(m as THREE.Material).isMaterial && ((m as ParticleMaterialInitSettings_T).type !== "sprite" || (m as ParticleMaterialInitSettings_T).sprites.length === 1));

        this.isInstancedRendering = this.materials.length === 1 && !(settings as any).isMaterial && settings.blendingMode === "translucent" && !this.isDepthWriting
            && !(settings.type === "sprite" && settings.sprites.length > 1) && Object.keys(this.geometry.morphAttributes).length === 0; // one draw per emitter only where particle order cannot show
    }

    protected createMaterial(settings: ParticleMaterialInitSettings_T, isInstanced: boolean): MeshEmitterMaterial {
        const isSprite = settings.type === "sprite";

        return new MeshEmitterMaterial({
            map: (isSprite ? settings.sprites[0]?.uniforms.map.texture : settings.map?.uniforms.map.texture) ?? null,
            sprites: isSprite ? settings.sprites.map(s => s.uniforms.map.texture) : undefined,
            framerate: settings.framerate,
            blendingMode: settings.blendingMode as any,
            // Engine.dll 0x880929..0x8809d7: ParticleMaterial inherits emitter culling and depth flags.
            side: this.renderTwoSided ? DoubleSide : FrontSide,
            transparent: true,
            depthWrite: this.isDepthWriting,
            depthTest: this.isDepthTesting,
            isInstanced,
            rangeFade: this.rangeFade
        });
    }

    public getLightTexture(): THREE.Texture | null {
        const settings = this.materials[0] as ParticleMaterialInitSettings_T;

        if ((settings as any).isMaterial) return super.getLightTexture();

        return (settings.type === "sprite" ? settings.sprites[0]?.uniforms.map.texture : settings.map?.uniforms.map.texture) ?? null;
    }

    protected createInstancedMesh(capacity: number): any { return new InstancedMeshParticles(this.geometry, this.createMaterial(this.materials[0] as ParticleMaterialInitSettings_T, true), capacity); }

    protected initParticleMesh() {
        if (this.shareParticleMaterial) {
            if (!this.sharedMaterials) this.sharedMaterials = this.materials.map(m => this.createMaterial(m as ParticleMaterialInitSettings_T, false));
            const materials = this.sharedMaterials;
            return new ParticleMesh(this.geometry, materials.length === 1 ? materials[0] : materials, true) as any;
        }

        const materials = this.materials.map(m => {
            if ((m as THREE.Material).isMaterial) {
                if (this.ignoreParticleColor && (m as any).isStaticMeshMaterial && !(m as any).isUpdatable) {
                    (m as any).isSharedMaterial = true;
                    return m as THREE.Material;
                }
                return (m as THREE.Material).clone();
            }

            return this.createMaterial(m as ParticleMaterialInitSettings_T, false);
        });

        return new ParticleMesh(
            this.geometry,
            materials.length === 1 ? materials[0] : materials
        ) as any;
    }
}

export default MeshEmitter;

class ParticleMesh extends Mesh {
    public readonly particleColor: Vector4;

    public constructor(geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], public readonly sharesParticleMaterial: boolean = false) {
        super(geometry, material);
        this.particleColor = sharesParticleMaterial ? new Vector4(1, 1, 1, 1) : null;
    }

    public onBeforeRender(_renderer: WebGLRenderer, _scene: Scene, _camera: Camera, _geometry: THREE.BufferGeometry, material: THREE.Material): void {
        const color = this.particleColor, particle = material as MeshEmitterMaterial;
        if (!color || !particle.isMeshEmitterMaterial) return;

        particle.uniforms.diffuse.value.setRGB(color.x, color.y, color.z);
        particle.uniforms.opacity.value = color.w;
        particle.uniformsNeedUpdate = true;
    }
}

type MeshEmitterConfig_T = EmitterConfig_T & {
    geometry: THREE.BufferGeometry,
    materials: ParticleMaterialInitSettings_T | THREE.Material | (ParticleMaterialInitSettings_T | THREE.Material)[],
    useMeshBlendMode: boolean,
    renderTwoSided: boolean,
    useParticleColor: boolean
};
