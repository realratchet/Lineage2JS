import { CustomBlending, StreamDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, PlaneGeometry, Vector3, ZeroFactor, type Vector4, type Event, type Camera, type Scene, type WebGLRenderer } from "three";
import { SpriteBuffers, type SpriteParticles } from "three-wasm/Particles";
import InstancedParticleMaterial from "../../materials/particle-material/instanced-particle-material";

// shared per-vertex quad data - only instance attributes differ per emitter
const baseGeometry = new PlaneGeometry(2, 2);

const tmpDirection = new Vector3();
const emptyAttribute = new Float32Array(0);

export class InstancedSpriteMesh extends Mesh<InstancedBufferGeometry, InstancedParticleMaterial> {
    public readonly isWorldBatchCandidate: boolean;
    protected readonly positionAttr: InstancedBufferAttribute;
    protected readonly scaleAttr: InstancedBufferAttribute;
    protected readonly spinAttr: InstancedBufferAttribute;
    protected readonly colorAttr: InstancedBufferAttribute;
    protected readonly uvAttr: InstancedBufferAttribute;
    protected readonly uvBlendAttr: InstancedBufferAttribute;
    protected readonly directionAttr: InstancedBufferAttribute;
    protected renderCount = 0;
    protected spriteBuffers: SpriteBuffers | null;

    public constructor(material: InstancedParticleMaterial, capacity: number) {
        const geometry = new InstancedBufferGeometry();
        geometry.setIndex(baseGeometry.index);
        geometry.setAttribute("position", baseGeometry.attributes.position);
        geometry.setAttribute("uv", baseGeometry.attributes.uv);
        geometry.instanceCount = 0;
        geometry.addEventListener("dispose", onGeometryDispose);

        super(geometry, material);

        this.positionAttr = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(StreamDrawUsage);
        this.scaleAttr = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(StreamDrawUsage);
        this.spinAttr = new InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(StreamDrawUsage);
        this.colorAttr = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(StreamDrawUsage);

        // default to the identity cell - an all-zero buffer would collapse every UV sample onto one texel
        const uvData = new Float32Array(capacity * 4);
        for (let i = 0; i < capacity; i++) { uvData[i * 4 + 2] = 1; uvData[i * 4 + 3] = 1; }
        this.uvAttr = new InstancedBufferAttribute(uvData, 4).setUsage(StreamDrawUsage);

        geometry.setAttribute("instancePosition", this.positionAttr);
        geometry.setAttribute("instanceScale", this.scaleAttr);
        geometry.setAttribute("instanceSpin", this.spinAttr);
        geometry.setAttribute("instanceColor", this.colorAttr);
        geometry.setAttribute("instanceUV", this.uvAttr);
        if (material.defines.USE_SUBDIVISION_BLEND !== undefined) {
            this.uvBlendAttr = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(StreamDrawUsage);
            geometry.setAttribute("instanceUVBlend", this.uvBlendAttr);
        }
        if (material.defines.USE_VELOCITY_UP !== undefined) {
            this.directionAttr = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(StreamDrawUsage);
            geometry.setAttribute("instanceDirection", this.directionAttr);
        }

        // vertex shader computes world offsets from a camera-facing basis, invisible to three's bounding-sphere culling
        this.frustumCulled = false;

        (this as any).isInstancedSpriteMesh = true;

        // One/One RGB addition is order-independent.
        this.isWorldBatchCandidate = material.blending === CustomBlending
            && material.blendSrc === OneFactor
            && material.blendDst === OneFactor
            && material.blendSrcAlpha === ZeroFactor
            && material.blendDstAlpha === OneFactor
            && material.defines.USE_VELOCITY_UP === undefined;
    }

    public withCapacity(capacity: number): InstancedSpriteMesh { return new InstancedSpriteMesh(this.material, capacity); }

    public writeParticles(particles: SpriteParticles, spin: boolean, tilesU: number, tilesV: number, first: number, end: number): boolean {
        if (this.spriteBuffers === undefined) {
            const spriteBuffers = this.spriteBuffers = SpriteBuffers.create(this.positionAttr.count, false, !!this.uvBlendAttr, !!this.directionAttr);
            if (spriteBuffers) {
                const attributes = [this.positionAttr, this.scaleAttr, this.spinAttr, this.colorAttr, this.uvAttr];
                if (this.uvBlendAttr) attributes.push(this.uvBlendAttr);
                if (this.directionAttr) attributes.push(this.directionAttr);
                for (let i = 0; i < attributes.length; i++) attributes[i].array = spriteBuffers.attributes[i];

                const dispose = () => {
                    this.geometry.removeEventListener("dispose", dispose);
                    for (const attribute of attributes) attribute.array = emptyAttribute;
                    spriteBuffers.dispose();
                    this.spriteBuffers = null;
                };
                this.geometry.addEventListener("dispose", dispose);
            }
        }
        if (!this.spriteBuffers) return false;

        this.renderCount = particles.writeInstances(this.spriteBuffers, spin, tilesU, tilesV, first, end);
        return true;
    }

    public getUsesDirection(): boolean { return !!this.directionAttr; }

    public setInstanceDirection(index: number, position: Vector3, oldLocation: Vector3) {
        tmpDirection.subVectors(position, oldLocation).normalize(); // Engine.dll FillVertexBuffer 0x97a72d: Location - OldLocation
        this.directionAttr.setXYZ(index, tmpDirection.x, tmpDirection.y, tmpDirection.z);
    }

    public onBeforeRender(_renderer: WebGLRenderer, _scene: Scene, camera: Camera): void {
        if (!this.directionAttr) return;

        this.parent.worldToLocal(camera.getWorldPosition(this.material.uniforms.particleViewLocation.value));
    }

    public setInstance(index: number, position: Vector3, scaleX: number, scaleY: number, spin: number, color: Vector4, uvOffsetX: number, uvOffsetY: number, uvScaleX: number, uvScaleY: number, uvBlend: Vector3) {
        this.positionAttr.setXYZ(index, position.x, position.y, position.z);
        this.scaleAttr.setXY(index, scaleX, scaleY);
        this.spinAttr.setX(index, spin);
        this.colorAttr.setXYZW(index, color.x, color.y, color.z, color.w);
        this.uvAttr.setXYZW(index, uvOffsetX, uvOffsetY, uvScaleX, uvScaleY);
        if (this.uvBlendAttr) this.uvBlendAttr.setXYZ(index, uvBlend.x, uvBlend.y, uvBlend.z);
        this.renderCount = Math.max(this.renderCount, index + 1);
    }

    public setInactive(index: number) {
        this.scaleAttr.setXY(index, 0, 0);
    }

    public commit() {
        this.geometry.instanceCount = this.renderCount;
        const count = this.renderCount;
        this.renderCount = 0;
        if (count === 0) return;

        this.markUpdated(this.positionAttr, count * 3);
        this.markUpdated(this.scaleAttr, count * 2);
        this.markUpdated(this.spinAttr, count);
        this.markUpdated(this.colorAttr, count * 4);
        this.markUpdated(this.uvAttr, count * 4);
        if (this.uvBlendAttr) this.markUpdated(this.uvBlendAttr, count * 3);
        if (this.directionAttr) this.markUpdated(this.directionAttr, count * 3);
    }

    protected markUpdated(attribute: InstancedBufferAttribute, count: number) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, count);
        attribute.needsUpdate = true;
    }

    public clearInstances() {
        this.renderCount = 0;
        this.geometry.instanceCount = 0;
    }

    // Shader billboard offsets have no per-instance raycast geometry.
    public raycast() { }
}

function onGeometryDispose(event: Event): void {
    const geometry = event.target as InstancedBufferGeometry;

    // WebGLGeometries deletes every attached attribute; the shared quad outlives individual emitters.
    geometry.setIndex(null);
    geometry.deleteAttribute("position");
    geometry.deleteAttribute("uv");
}

export default InstancedSpriteMesh;
