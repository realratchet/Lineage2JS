import { SpriteBuffers } from "three-wasm/Particles";
import { isOrderIndependentAdditive } from "../../materials/particle-blending";
import { AddEquation, Camera, CustomBlending, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix3, Matrix4, Mesh, MeshBasicMaterial, Object3D, OneFactor, PlaneGeometry, ShaderMaterial, StreamDrawUsage, UnsignedByteType, Vector3, WebGLRenderer, ZeroFactor } from "three";
import type { RenderItem } from "three/src/renderers/webgl/WebGLRenderLists.js";
import { copyShaderMaterial } from "../../materials/global-uniforms";
import { EParticleFlags_T } from "./base-emitter";

const rotationUnit = Math.PI * 2 / 65536;

const baseGeometry = new PlaneGeometry(2, 2);
const DEPTH_BUCKET_SIZE = 2048;
const BATCH_IDLE_MS = 5000;
const arrSpriteAttributes: [string, number][] = [["instancePosition", 3], ["instanceRight", 3], ["instanceUp", 3], ["instanceColor", 4], ["instanceUV", 4], ["instanceRangeFade", 1], ["instanceUVBlend", 3]];

type BatchGroup_T = { material: ShaderMaterial; renderOrder: number; actor: Object3D; emitters: any[]; lastUsed: number };
type BatchMaterial_T = { refs: number, material: ShaderMaterial, disposed: boolean, dispose: () => void };
type GeometryUploadRenderer_T = WebGLRenderer & { uploadGeometry(object: THREE.Mesh): void };

const tmpAnchor = new Vector3();
const tmpViewPosition = new Vector3();
const tmpSubdivBlend = new Vector3();
const tmpMatrix = new Matrix3();
const tmpRotation = new Matrix4();
const tmpProjUp = new Vector3();
const tmpProjFront = new Vector3();
const tmpProjRight = new Vector3();
const cacheMaterialKey = new WeakMap<ShaderMaterial, { textureUuid: string; key: string }>();

function materialKey(material: ShaderMaterial): string {
    const map = material.uniforms?.map?.value;
    const textureUuid = map?.uuid ?? "none";
    const cached = cacheMaterialKey.get(material);
    if (cached?.textureUuid === textureUuid) return cached.key;

    const defines = Object.keys(material.defines ?? {})
        .sort()
        .map(key => `${key}:${String(material.defines[key])}`)
        .join(",");

    const key = [
        textureUuid,
        material.blending,
        material.blendSrc,
        material.blendDst,
        material.blendEquation,
        material.blendSrcAlpha,
        material.blendDstAlpha,
        material.blendEquationAlpha,
        material.side,
        material.depthTest,
        material.depthFunc,
        material.depthWrite,
        material.alphaTest,
        material.uniforms.alphaTest.value,
        material.premultipliedAlpha,
        material.forceSinglePass,
        defines
    ].join("|");

    cacheMaterialKey.set(material, { textureUuid, key });
    return key;
}

class SpriteParticleBatchMesh extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
    public emitterActor: Object3D;
    public isRendered = false;
    public needsUpload = false;

    public constructor(geometry: InstancedBufferGeometry, material: ShaderMaterial) {
        super(geometry, material);
        (this as any).isSpriteParticleBatchMesh = true;
    }

    public onAfterRender() { this.isRendered = true; }

    public prepareUpload(): boolean {
        if (!this.visible || !this.needsUpload) return false;

        const geometry = this.geometry, count = geometry.instanceCount;
        const rangeFade = geometry.getAttribute("instanceRangeFade").array as Float32Array;
        rangeFade.fill(this.material.uniforms.rangeFade.value, 0, count);
        for (const [name, size] of arrSpriteAttributes) {
            const attribute = geometry.getAttribute(name) as InstancedBufferAttribute;
            if (!attribute) continue;

            attribute.clearUpdateRanges();
            attribute.addUpdateRange(0, count * size);
            attribute.needsUpdate = true;
        }
        this.needsUpload = false;
        return true;
    }
}

class SpriteParticleBatch {
    public readonly mesh: SpriteParticleBatchMesh;
    public readonly sourceMaterial: ShaderMaterial;
    protected capacity = 0;
    protected spriteBuffers: SpriteBuffers | null = null;
    protected readonly fixedNormal: boolean;
    protected positionAttr: InstancedBufferAttribute;
    protected rightAttr: InstancedBufferAttribute;
    protected upAttr: InstancedBufferAttribute;
    protected colorAttr: InstancedBufferAttribute;
    protected uvAttr: InstancedBufferAttribute;
    protected uvBlendAttr: InstancedBufferAttribute;
    protected readonly anchor = new Vector3();
    protected readonly baseRight = new Vector3();
    protected readonly baseUp = new Vector3();
    protected readonly right = new Vector3();
    protected readonly up = new Vector3();
    protected readonly spinTemp = new Vector3();
    protected readonly direction = new Vector3();
    protected readonly nonParallel = new Vector3();
    protected readonly localUp = new Vector3();
    protected readonly localRight = new Vector3();
    protected readonly sortCenter = new Vector3();

    public constructor(sourceMaterial: ShaderMaterial, renderOrder: number, protected readonly useWasm = false) {
        this.sourceMaterial = sourceMaterial;
        const fixedNormal = sourceMaterial.defines?.USE_FIXED_NORMAL !== undefined;
        const geometry = new InstancedBufferGeometry();
        geometry.setIndex(baseGeometry.index);
        geometry.setAttribute("position", baseGeometry.attributes.position);
        geometry.setAttribute("uv", baseGeometry.attributes.uv);
        geometry.instanceCount = 0;

        const material = new ShaderMaterial();
        copyShaderMaterial(sourceMaterial, material);
        material.defines = { ...(sourceMaterial.defines ?? {}), USE_WORLD_PARTICLE_BATCH: "" };
        material.visible = true;
        material.needsUpdate = true;
        material.name = `${sourceMaterial.name}_world_batch`;

        this.mesh = new SpriteParticleBatchMesh(geometry, material);
        this.mesh.name = `ParticleBatch_${sourceMaterial.name}`;
        this.mesh.frustumCulled = false;
        this.mesh.visible = false;
        this.mesh.matrixAutoUpdate = true;
        this.mesh.renderOrder = renderOrder;
        this.fixedNormal = fixedNormal;

        if (!this.useWasm) this.ensureCapacity(1);
    }

    public reset() {
        this.mesh.visible = false;
        this.mesh.geometry.instanceCount = 0;
    }

    protected disposeGeometry(): void {
        const geometry = this.mesh.geometry;

        // Drop shared attributes before dispose so other batches keep their buffers.
        geometry.deleteAttribute("position");
        geometry.deleteAttribute("uv");
        geometry.setIndex(null);
        geometry.dispose();
    }

    public resetGeometry(): void {
        this.disposeGeometry();
        const geometry = this.mesh.geometry;
        geometry.setIndex(baseGeometry.index);
        geometry.setAttribute("position", baseGeometry.attributes.position);
        geometry.setAttribute("uv", baseGeometry.attributes.uv);
    }

    public dispose(keepMaterial = false) {
        this.disposeGeometry();
        if (this.spriteBuffers) this.spriteBuffers.dispose();
        if (!keepMaterial) this.mesh.material.dispose();
    }

    public update(emitters: any[], cameraRight: Vector3, cameraUp: Vector3) {
        let required = 0;
        for (const emitter of emitters)
            required += Math.min(emitter.maxActiveParticles, emitter.activeParticles);

        this.ensureCapacity(Math.max(required, 1));

        const positions = this.positionAttr.array as Float32Array;
        const rights = this.rightAttr.array as Float32Array;
        const ups = this.upAttr.array as Float32Array;
        const colors = this.colorAttr.array as Float32Array;
        const uvs = this.uvAttr.array as Float32Array;
        const uvBlends = this.uvBlendAttr ? this.uvBlendAttr.array as Float32Array : null;

        const anchor = this.anchor;
        const baseRight = this.baseRight;
        const baseUp = this.baseUp;
        const right = this.right;
        const up = this.up;
        const spinTemp = this.spinTemp;
        const direction = this.direction;
        const nonParallel = this.nonParallel;
        const localUp = this.localUp;
        const localRight = this.localRight;
        const sortCenter = this.sortCenter.set(0, 0, 0);
        let count = 0;

        for (const emitter of emitters) {
            const mesh = emitter.instancedMesh;
            const material = mesh.material;
            material.visible = false;

            if (this.fixedNormal) {
                direction.copy(emitter.projectionNormal).normalize();
                nonParallel.set(1, 0, 0);
                if (Math.abs(direction.x) >= 0.5) nonParallel.set(0, 1, 0);
                localUp.crossVectors(nonParallel, direction).normalize();
                localRight.crossVectors(localUp, direction).normalize();
                baseRight.copy(localRight).negate();
                baseUp.copy(localUp).negate();
            } else {
                tmpRotation.extractRotation(mesh.matrixWorld).invert();
                baseRight.copy(cameraRight).transformDirection(tmpRotation).negate();
                baseUp.copy(cameraUp).transformDirection(tmpRotation).negate();
            }
            const particleLimit = Math.min(emitter.maxActiveParticles, emitter.activeParticles);
            if (this.spriteBuffers && emitter.spriteParticles) {
                count = emitter.spriteParticles.writeWorld(this.spriteBuffers, particleLimit, count, mesh.matrixWorld, baseRight, baseUp, sortCenter,
                    emitter.isSpinning || emitter.spinParticles, emitter.texSubdivU, emitter.texSubdivV, emitter.subdivStart, emitter.subdivEnd);
                continue;
            }

            tmpMatrix.setFromMatrix4(mesh.matrixWorld);
            for (let i = 0; i < particleLimit; i++) {
                const settings = emitter.particles[i];
                if (!(settings.flags & EParticleFlags_T.PTF_Active)) continue;

                const scaleX = settings.scale.x;
                const scaleY = settings.scale.y;
                if (scaleX === 0 && scaleY === 0) continue;

                anchor.copy(settings.position).applyMatrix4(mesh.matrixWorld);

                let angle = 0;
                if (emitter.isSpinning || emitter.spinParticles)
                    angle = (settings.startSpin.z + settings.time * settings.spinsPerSecond.z) * (rotationUnit);
                const sin = Math.sin(angle);
                const cos = Math.cos(angle);
                right.copy(baseRight).multiplyScalar(cos).add(spinTemp.copy(baseUp).multiplyScalar(sin)).multiplyScalar(scaleX).applyMatrix3(tmpMatrix);
                up.copy(baseUp).multiplyScalar(cos).sub(spinTemp.copy(baseRight).multiplyScalar(sin)).multiplyScalar(scaleY).applyMatrix3(tmpMatrix);

                const subdivision = emitter.resolveSubdivision(settings);
                const subdivUV = emitter.computeSubdivUV(subdivision, emitter.worldBatchSubdivUV);

                const p3 = count * 3;
                const p4 = count * 4;
                positions[p3] = anchor.x;
                positions[p3 + 1] = anchor.y;
                positions[p3 + 2] = anchor.z;
                rights[p3] = right.x;
                rights[p3 + 1] = right.y;
                rights[p3 + 2] = right.z;
                ups[p3] = up.x;
                ups[p3 + 1] = up.y;
                ups[p3 + 2] = up.z;
                colors[p4] = settings.color.x;
                colors[p4 + 1] = settings.color.y;
                colors[p4 + 2] = settings.color.z;
                colors[p4 + 3] = settings.color.w;
                uvs[p4] = subdivUV[0];
                uvs[p4 + 1] = subdivUV[1];
                uvs[p4 + 2] = subdivUV[2];
                uvs[p4 + 3] = subdivUV[3];
                if (uvBlends) {
                    emitter.computeSubdivBlend(settings, subdivision, tmpSubdivBlend);
                    uvBlends[p3] = tmpSubdivBlend.x;
                    uvBlends[p3 + 1] = tmpSubdivBlend.y;
                    uvBlends[p3 + 2] = tmpSubdivBlend.z;
                }
                sortCenter.add(anchor);
                count++;
            }
        }

        this.mesh.geometry.instanceCount = count;
        this.mesh.visible = count > 0;

        if (count > 0) {
            this.mesh.position.copy(sortCenter.multiplyScalar(1 / count));
            this.mesh.updateMatrix();
            this.mesh.updateMatrixWorld(true);
        }

        if (count > 0) this.mesh.needsUpload = true;
    }

    protected makeAttribute(size: number, index: number): InstancedBufferAttribute {
        return new InstancedBufferAttribute(this.spriteBuffers ? this.spriteBuffers.attributes[index] : new Float32Array(this.capacity * size), size).setUsage(StreamDrawUsage);
    }

    protected ensureCapacity(required: number) {
        if (required <= this.capacity) return;

        const geometry = this.mesh.geometry;
        if (this.capacity) {
            this.resetGeometry();
            if (this.spriteBuffers) this.spriteBuffers.dispose();
        }

        this.capacity = Math.pow(2, Math.ceil(Math.log2(required)));
        const blend = this.mesh.material.defines.USE_SUBDIVISION_BLEND !== undefined;
        if (this.useWasm) this.spriteBuffers = SpriteBuffers.create(this.capacity, true, blend);
        this.positionAttr = this.makeAttribute(3, 0);
        this.rightAttr = this.makeAttribute(3, 1);
        this.upAttr = this.makeAttribute(3, 2);
        this.colorAttr = this.makeAttribute(4, 3);
        this.uvAttr = this.makeAttribute(4, 4);
        if (blend) this.uvBlendAttr = this.makeAttribute(3, 5);

        // WebGLBindingStates only computes _maxInstanceCount while it is undefined - a stale one clamps every later draw to the original capacity
        (geometry as any)._maxInstanceCount = undefined;

        geometry.setAttribute("instancePosition", this.positionAttr);
        geometry.setAttribute("instanceRight", this.rightAttr);
        geometry.setAttribute("instanceUp", this.upAttr);
        geometry.setAttribute("instanceColor", this.colorAttr);
        geometry.setAttribute("instanceUV", this.uvAttr);
        geometry.setAttribute("instanceRangeFade", new InstancedBufferAttribute(new Float32Array(this.capacity), 1).setUsage(StreamDrawUsage));
        if (this.uvBlendAttr) geometry.setAttribute("instanceUVBlend", this.uvBlendAttr);
    }
}

function mergeKey(item: RenderItem): string {
    if (!(item.object as any).isSpriteParticleBatchMesh || item.group) return null;

    const material = item.material as ShaderMaterial;
    if (material.blending !== CustomBlending || material.blendEquation !== AddEquation ||
        material.blendSrc !== OneFactor || material.blendDst !== OneFactor ||
        material.blendSrcAlpha !== ZeroFactor || material.blendDstAlpha !== OneFactor ||
        material.blendEquationAlpha !== null && material.blendEquationAlpha !== AddEquation ||
        material.depthWrite || material.stencilWrite || material.polygonOffset || material.clippingPlanes?.length ||
        material.alphaToCoverage || material.dithering || !material.colorWrite) return null;

    return materialKey(material);
}

class MergedSpriteBatch extends Mesh<InstancedBufferGeometry, MeshBasicMaterial> {
    public source: SpriteParticleBatchMesh = null;
    public lastUsed = 0;
    protected capacity = 0;

    public constructor(material: MeshBasicMaterial) {
        super(new InstancedBufferGeometry(), material);
        this.frustumCulled = false;
        this.matrixAutoUpdate = false;
    }

    public dispose() {
        this.geometry.deleteAttribute("position");
        this.geometry.deleteAttribute("uv");
        this.geometry.setIndex(null);
        this.geometry.dispose();
    }

    public onAfterRender() {
        if (this.source) this.source.isRendered = true;
        this.source = null;
    }

    public update(items: RenderItem[]) {
        let count = 0;
        for (const item of items) count += (item.geometry as InstancedBufferGeometry).instanceCount;

        const geometry = this.geometry;
        if (count > this.capacity) {
            if (this.capacity) this.dispose();
            this.capacity = Math.pow(2, Math.ceil(Math.log2(count)));
            geometry.setIndex(baseGeometry.index);
            geometry.setAttribute("position", baseGeometry.attributes.position);
            geometry.setAttribute("uv", baseGeometry.attributes.uv);
            for (const [name, size] of arrSpriteAttributes)
                geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(this.capacity * size), size).setUsage(StreamDrawUsage));
            (geometry as any)._maxInstanceCount = undefined;
        }

        const first = items[0].geometry as InstancedBufferGeometry;
        for (const [name] of arrSpriteAttributes) {
            if (!first.hasAttribute(name)) continue;

            const attr = geometry.getAttribute(name) as InstancedBufferAttribute, dest = attr.array as Float32Array;
            const rangeFade = name === "instanceRangeFade";
            let offset = 0;
            for (const item of items) {
                const source = item.geometry as InstancedBufferGeometry;
                const length = source.instanceCount * attr.itemSize;
                if (rangeFade) dest.fill((item.material as ShaderMaterial).uniforms.rangeFade.value, offset, offset + length);
                else {
                    const data = source.getAttribute(name).array as Float32Array;
                    if (length === data.length) dest.set(data, offset);
                    else for (let i = 0; i < length; i++) dest[offset + i] = data[i];
                }
                offset += length;
            }
            attr.clearUpdateRanges();
            attr.addUpdateRange(0, offset);
            attr.needsUpdate = true;
        }
        geometry.instanceCount = count;
    }
}

export class InstancedSpriteBatcher {
    public readonly root = new Group();
    protected readonly batches = new Map<string, SpriteParticleBatch>();
    protected readonly groups = new Map<string, BatchGroup_T>();
    protected readonly preparedBatches: SpriteParticleBatch[] = [];
    protected readonly cacheMaterials = new Map<ShaderMaterial, BatchMaterial_T>();
    protected readonly mergeGroups = new Map<string, RenderItem[]>();
    protected readonly arrMergeGroups: RenderItem[][] = [];
    protected readonly arrMergedBatches: MergedSpriteBatch[] = [];
    protected readonly arrUploads: THREE.Mesh[] = [];
    protected readonly mergedMaterial = new MeshBasicMaterial({ visible: false });

    public constructor(protected readonly deferUploads = false) {
        this.root.name = "InstancedSpriteBatches";
    }

    protected retainMaterial(source: ShaderMaterial) {
        let entry = this.cacheMaterials.get(source);
        if (!entry) {
            entry = { refs: 0, material: null, disposed: false, dispose: null };
            entry.dispose = () => {
                entry.disposed = true;
                source.removeEventListener("dispose", entry.dispose);
                if (entry.material) entry.material.dispose();
                entry.material = null;
                if (!entry.refs) this.cacheMaterials.delete(source);
            };
            source.addEventListener("dispose", entry.dispose);
            this.cacheMaterials.set(source, entry);
        }
        entry.refs++;
    }

    protected releaseBatch(batch: SpriteParticleBatch) {
        const source = batch.sourceMaterial, entry = this.cacheMaterials.get(source)!;
        entry.refs--;
        // Keep one program reference while its source material is alive.
        const keepMaterial = batch.mesh.isRendered && !entry.disposed && !entry.material;
        if (keepMaterial) entry.material = batch.mesh.material;
        batch.dispose(keepMaterial);
        if (!entry.refs && !entry.material) {
            source.removeEventListener("dispose", entry.dispose);
            this.cacheMaterials.delete(source);
        }
    }

    public prepare(root: Object3D, scene: Object3D) {
        root.traverse(object => {
            const mesh = object as any, source = mesh.material as ShaderMaterial;
            if (!mesh.isWorldBatchCandidate || !isOrderIndependentAdditive(source) || this.cacheMaterials.has(source)) return;

            const batch = new SpriteParticleBatch(source, mesh.renderOrder);
            this.retainMaterial(source);
            const entry = this.cacheMaterials.get(source)!;
            entry.refs--;
            entry.material = batch.mesh.material;
            this.preparedBatches.push(batch);
            scene.children.push(batch.mesh);
        });
    }

    public finishPrepare() {
        for (const batch of this.preparedBatches) batch.dispose(true);
        this.preparedBatches.length = 0;
    }

    public onContextLost(): void {
        for (const batch of this.batches.values()) batch.resetGeometry();
        this.clearMergedBatches();
    }

    protected clearMergedBatches(): void {
        for (const batch of this.arrMergedBatches) batch.dispose();
        this.arrMergedBatches.length = 0;
        this.arrUploads.length = 0;
    }

    public dispose() {
        this.finishPrepare();
        for (const batch of this.batches.values()) this.releaseBatch(batch);
        for (const [source, entry] of this.cacheMaterials) {
            source.removeEventListener("dispose", entry.dispose);
            if (entry.material) entry.material.dispose();
        }
        this.cacheMaterials.clear();
        this.batches.clear();
        this.groups.clear();
        this.root.clear();
        this.clearMergedBatches();
        this.mergedMaterial.dispose();
    }

    protected canMerge(renderer: WebGLRenderer): boolean {
        const target = renderer.getRenderTarget();
        return renderer.sortObjects && (!target || target.texture.type === UnsignedByteType);
    }

    public prepareRender(renderer: WebGLRenderer, sortTransparent: boolean) {
        if (!this.deferUploads || sortTransparent && this.canMerge(renderer)) return;

        for (const batch of this.batches.values()) batch.mesh.prepareUpload();
    }

    public merge(items: RenderItem[], renderer: WebGLRenderer, camera: Camera) {
        if (!this.canMerge(renderer)) return;

        const currentTime = performance.now();
        const groups = this.mergeGroups, uploads = this.arrUploads;
        uploads.length = 0;
        let read = 0, write = 0, merged = 0;
        while (read < items.length) {
            let key = mergeKey(items[read]);
            if (key === null) {
                items[write++] = items[read++];
                continue;
            }

            do {
                let group = groups.get(key);
                if (!group) {
                    const index = groups.size;
                    group = this.arrMergeGroups[index] || (this.arrMergeGroups[index] = []);
                    groups.set(key, group);
                }
                group.push(items[read++]);
                key = read < items.length ? mergeKey(items[read]) : null;
            } while (key !== null);

            for (const group of groups.values()) {
                const first = group[0];
                if (group.length > 1) {
                    const batch = this.arrMergedBatches[merged] || (this.arrMergedBatches[merged] = new MergedSpriteBatch(this.mergedMaterial));
                    batch.update(group);
                    batch.lastUsed = currentTime;
                    batch.source = first.object as SpriteParticleBatchMesh;
                    batch.layers.mask = camera.layers.mask;
                    uploads.push(batch);
                    merged++;
                    first.object = batch;
                    first.geometry = batch.geometry;
                }
                items[write++] = first;
                group.length = 0;
            }
            groups.clear();
        }
        items.length = write;

        for (const item of items) {
            const mesh = item.object as SpriteParticleBatchMesh;
            if (!(mesh as any).isSpriteParticleBatchMesh || !mesh.prepareUpload()) continue;
            uploads.push(mesh);
        }

        const uploader = renderer as GeometryUploadRenderer_T;
        try {
            for (const object of uploads) uploader.uploadGeometry(object);
        } finally {
            uploads.length = 0;
        }
    }

    public update(emitters: any[], camera: Camera) {
        const currentTime = performance.now();

        while (this.arrMergedBatches.length) {
            const batch = this.arrMergedBatches[this.arrMergedBatches.length - 1];
            if (currentTime - batch.lastUsed < BATCH_IDLE_MS) break;

            batch.dispose();
            this.arrMergedBatches.pop();
        }

        for (const group of this.groups.values()) group.emitters.length = 0;

        camera.updateMatrixWorld();
        const projUp = tmpProjUp.copy(camera.up).normalize();
        const projFront = tmpProjFront.set(0, 0, 1).applyQuaternion(camera.quaternion).normalize();
        const projRight = tmpProjRight.crossVectors(projFront, projUp).normalize();
        projUp.crossVectors(projRight, projFront).normalize();

        for (const emitter of emitters) {
            const mesh = emitter.instancedMesh;
            const material = mesh?.material;

            // a batch takes this back below - whatever the grouping rejects has to draw itself again
            if (material) material.visible = true;

            if (!mesh?.visible || !mesh.isWorldBatchCandidate || !emitter.activeCount || !isOrderIndependentAdditive(material)) continue;

            if (!emitter.worldBatchSubdivUV) emitter.worldBatchSubdivUV = [0, 0, 1, 1];

            mesh.updateWorldMatrix(true, false);
            tmpAnchor.setFromMatrixPosition(mesh.matrixWorld);
            tmpViewPosition.copy(tmpAnchor).applyMatrix4(camera.matrixWorldInverse);
            const depthBucket = Math.max(0, Math.floor(-tmpViewPosition.z / DEPTH_BUCKET_SIZE));
            const actor = emitter.parent;
            const key = `${materialKey(material)}|actor:${actor.uuid}|order:${mesh.renderOrder}|depth:${depthBucket}`;
            let group = this.groups.get(key);
            if (!group) {
                group = { material, renderOrder: mesh.renderOrder, actor, emitters: [], lastUsed: currentTime };
                this.groups.set(key, group);
            }
            group.material = material;
            group.emitters.push(emitter);
        }

        for (const batch of this.batches.values()) batch.reset();

        for (const [key, group] of this.groups) {
            if (group.emitters.length === 0) {
                // Texture/depth keys churn, so retire idle batches instead of retaining every material.
                if (currentTime - group.lastUsed < BATCH_IDLE_MS) continue;

                const idle = this.batches.get(key);

                if (idle) {
                    this.root.remove(idle.mesh);
                    this.releaseBatch(idle);
                    this.batches.delete(key);
                }

                this.groups.delete(key);
                continue;
            }

            group.lastUsed = currentTime;

            let batch = this.batches.get(key);
            if (!batch) {
                batch = new SpriteParticleBatch(group.material, group.renderOrder, group.emitters.some(emitter => emitter.spriteParticles));
                this.retainMaterial(group.material);
                batch.mesh.emitterActor = group.actor;
                this.batches.set(key, batch);
                this.root.add(batch.mesh);
            }
            batch.update(group.emitters, projRight, projUp);
            if (!this.deferUploads) batch.mesh.prepareUpload();
        }
    }
}

export default InstancedSpriteBatcher;
