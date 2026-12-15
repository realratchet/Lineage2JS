import { Fog, MeshBasicMaterial, Scene } from "three";
import type { Material, Object3D, PerspectiveCamera, WebGLRenderer } from "three";
import type InstancedSpriteBatcher from "../../objects/emitters/instanced-sprite-batcher";
import type { SectorObject } from "../../objects/zone-object";
import { getLocalUniforms } from "../../materials/global-uniforms";
import type L2Environment from "../l2-env";
import ProgramVariants from "../program-variants";
import type ProjectorComponent from "./projector-component";
import { pollStaticLighting } from "../static-lighting";

type SectorWarmupHandlers_T = {
    applyShaderSwitches(material: Material | Material[]): void;
    getBudget(): number;
    releaseEmitters(sector: SectorObject): void;
    onSectorReady(sector: SectorObject): void;
};

const tmpShaderCompileGroup = new Scene();
const tmpShaderCompileFog = new Fog(0);

type SectorMaterialBinding_T = { object: THREE.Mesh, material: THREE.Material, materialIndex: number, textureQueue: THREE.Texture[], program?: { isReady(): boolean }, shadowPrograms?: { isReady(): boolean }[] };
type SectorWarmup_T = {
    sector: SectorObject,
    root: THREE.Object3D,
    materialQueue: SectorMaterialBinding_T[],
    warmedTextures: Set<THREE.Texture>,
    lightingQueue: any[],
    fallbackMaterials: Set<THREE.Material>,
    releaseEmitters: boolean
};

function findVisibleMaterialBinding(bindings: SectorMaterialBinding_T[], cacheVisibleMaterials: WeakMap<THREE.Mesh, Set<number>>, visibleOnly = true): number {
    for (let i = bindings.length - 1; i >= 0; i--) {
        const binding = bindings[i];
        if (binding.program && !binding.program.isReady()) continue;
        if (!visibleOnly) return i;
        if (!binding.object.visible) continue;
        if (binding.materialIndex < 0) return i;

        let visibleMaterials = cacheVisibleMaterials.get(binding.object);

        if (!visibleMaterials) {
            visibleMaterials = new Set(binding.object.geometry.groups.map(group => group.materialIndex));
            cacheVisibleMaterials.set(binding.object, visibleMaterials);
        }

        if (visibleMaterials.has(binding.materialIndex)) return i;
    }

    return -1;
}

export function setReversedDepth(renderer: WebGLRenderer, reversedDepth: boolean) {
    const state = renderer.state, depth = state.buffers.depth;
    depth.setReversed(reversedDepth);
    depth.setClear(1);
    state.setPolygonOffset(true, 0, 0); // three keeps the factor from before the sign change, WebGLState.js:866
    state.setPolygonOffset(false, 0, 0);
}

function collectTexturesDeep(value: any, textures: Set<THREE.Texture>, seen: WeakSet<object>): void {
    if (!value || typeof value !== "object" || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return;
    if (value.isTexture) {
        textures.add(value);
        return;
    }
    if (seen.has(value)) return;

    seen.add(value);

    for (const nested of Object.values(value)) collectTexturesDeep(nested, textures, seen);
}

export function collectMaterialTextures(material: THREE.Material, textures: Set<THREE.Texture>, seen: WeakSet<object>): void {
    for (const value of Object.values(material)) {
        if ((value as THREE.Texture)?.isTexture) textures.add(value as THREE.Texture);
    }

    if ((material as any).uniforms) collectTexturesDeep(getLocalUniforms((material as any).uniforms), textures, seen);
    if ((material as any).sprites) collectTexturesDeep((material as any).sprites, textures, seen);
    if ((material as any).arrLightmaps) collectTexturesDeep((material as any).arrLightmaps, textures, seen);
}

function stageSectorWarmup(sector: SectorObject, root: THREE.Object3D, releaseEmitters: boolean): SectorWarmup_T {
    const materialQueue: SectorMaterialBinding_T[] = [];
    const lightingQueue: any[] = [];
    const fallbackCache = new Map<string, MeshBasicMaterial>();
    const cacheMaterialTextures = new Map<THREE.Material, THREE.Texture[]>();

    root.traverse(child => {
        if ("computeLighting" in child) lightingQueue.push(child);

        if ((child as any).isTerrainBatch) {
            for (const terrainSector of (child as any).sectors ?? [])
                lightingQueue.push(terrainSector);
        }

        const mesh = child as THREE.Mesh;

        if (!(mesh as any).isMesh) return;

        for (let parent = child.parent; parent && parent !== root.parent; parent = parent.parent)
            if ((parent as any).particlePool) return;

        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const materialTextures = new Array<THREE.Texture[]>(materials.length);

        for (let i = 0; i < materials.length; i++) {
            const material = materials[i];
            if (!material) continue;

            let textures = cacheMaterialTextures.get(material);

            if (!textures) {
                const collected = new Set<THREE.Texture>();
                collectMaterialTextures(material, collected, new WeakSet());
                cacheMaterialTextures.set(material, textures = Array.from(collected));
            }
            if (textures.length === 0) continue;

            materialTextures[i] = textures.slice();
        }

        if (!materialTextures.some(Boolean)) return;

        const vertexColors = !!mesh.geometry?.getAttribute("color");
        const fallback = materials.map((material, materialIndex) => {
            if (!material || !materialTextures[materialIndex]) return material;

            const key = [material.visible, material.side, material.transparent, material.depthTest, material.depthWrite, material.blending, vertexColors].join(":");
            let fallbackMaterial = fallbackCache.get(key);

            if (!fallbackMaterial) {
                fallbackMaterial = new MeshBasicMaterial({ color: 0x777777, side: material.side, transparent: material.transparent, alphaHash: !material.transparent, opacity: material.transparent ? 0.5 : 1, depthTest: material.depthTest, depthWrite: material.depthWrite, vertexColors });
                fallbackMaterial.visible = material.visible;
                fallbackMaterial.blending = material.blending;
                (fallbackMaterial as any).isSectorFallbackMaterial = true;
                fallbackCache.set(key, fallbackMaterial);
            }

            return fallbackMaterial;
        });

        if (Array.isArray(mesh.material)) {
            for (let i = 0; i < materials.length; i++)
                if (fallback[i] !== materials[i])
                    materialQueue.push({ object: mesh, material: materials[i], materialIndex: i, textureQueue: materialTextures[i] });
        } else if (fallback[0] !== materials[0]) {
            materialQueue.push({ object: mesh, material: materials[0], materialIndex: -1, textureQueue: materialTextures[0] });
        }

        mesh.material = Array.isArray(mesh.material) ? fallback : fallback[0];
    });

    return { sector, root, materialQueue, warmedTextures: new Set(), lightingQueue, fallbackMaterials: new Set(fallbackCache.values()), releaseEmitters };
}

function restoreSectorMaterials(job: SectorWarmup_T): void {
    for (const binding of job.materialQueue) {
        if (binding.materialIndex < 0) binding.object.material = binding.material;
        else (binding.object.material as THREE.Material[])[binding.materialIndex] = binding.material;
    }

    job.materialQueue.length = 0;
    job.fallbackMaterials.forEach(material => material.dispose());
}

// merged Terrain sectors aren't in the scene graph anymore, so isTerrainBatch's .sectors needs gating directly
export function setLightingGate(root: THREE.Object3D, allowed: boolean) {
    root.traverse(child => {
        if ("computeLighting" in child) (child as any).lightingGate = allowed;

        if ((child as any).isTerrainBatch) {
            for (const terrainSector of (child as any).sectors ?? [])
                terrainSector.lightingGate = allowed;
        }
    });
}

// mirrors the check three's WebGLProgram itself does behind renderer.debug.checkShaderErrors
function reportShaderErrors(gl: WebGL2RenderingContext, program: any) {
    if (gl.getProgramParameter(program.program, gl.LINK_STATUS)) return;

    console.error(
        `[shader] link error in '${program.name}' (cacheKey=${program.cacheKey}):\n` +
        `Program Info Log: ${gl.getProgramInfoLog(program.program)}\n` +
        `Vertex Shader Log: ${gl.getShaderInfoLog(program.vertexShader)}\n` +
        `Fragment Shader Log: ${gl.getShaderInfoLog(program.fragmentShader)}`
    );
}

export class SectorWarmupComponent {
    protected readonly programVariants: ProgramVariants;
    protected readonly pendingSectorWarmups: SectorWarmup_T[] = [];
    protected readonly pendingShaderCompiles = new Set<THREE.Object3D>();

    // deferred shader link/compile error reporting, see processShaderDiagnostics
    protected readonly pendingShaderChecks: any[] = [];
    protected readonly seenPrograms = new WeakSet<object>();
    protected parallelShaderCompileExt: any = undefined; // resolved lazily, null if unsupported

    public constructor(protected readonly renderer: WebGLRenderer, protected readonly scene: Scene, protected readonly camera: PerspectiveCamera, protected readonly particleBatcher: InstancedSpriteBatcher, protected readonly projectors: ProjectorComponent, protected readonly handlers: SectorWarmupHandlers_T) {

        this.programVariants = new ProgramVariants(renderer);
    }

    public areProgramsReady(): boolean { return this.programVariants.isReady(); }
    public isSectorWarm(sector: SectorObject): boolean { return !this.pendingSectorWarmups.some(job => job.sector === sector); }
    public queueShaderCompile(root: Object3D): void { this.pendingShaderCompiles.add(root); }

    public onContextRestored(): void {
        this.pendingShaderChecks.length = 0;
        this.parallelShaderCompileExt = undefined;
        for (const job of this.pendingSectorWarmups)
            for (const binding of job.materialQueue) binding.program = null;
    }

    public updateSectorFade(sector: SectorObject): void {
        for (const job of this.pendingSectorWarmups)
            if (job.sector === sector) job.fallbackMaterials.forEach(material => { if (!material.transparent) material.opacity = job.root === sector ? sector.fade : sector.meshFade; });
    }

    public removeSector(sector: SectorObject): void {
        for (let i = this.pendingSectorWarmups.length - 1; i >= 0; i--) {
            const job = this.pendingSectorWarmups[i];
            if (job.sector !== sector) continue;

            restoreSectorMaterials(job);
            this.pendingSectorWarmups.splice(i, 1);
        }
    }

    public update(environment: L2Environment, worldLoading: boolean, enhancedFog: boolean): void {
        this.programVariants.update(worldLoading, enhancedFog);
        this.processSectorWarmups(environment);
        for (const root of this.pendingShaderCompiles) {
            if (!root.parent) continue;
            root.traverse(object => { // compile() rebuilds the cache key of every material it is handed, 25 ms for a warmed sector
                const material = (object as THREE.Mesh).material;

                if (material && (Array.isArray(material) ? material : [material]).some(value => !(this.renderer.properties.get(value) as { currentProgram: unknown }).currentProgram))
                    tmpShaderCompileGroup.children.push(object);
            });
            this.particleBatcher.prepare(root, tmpShaderCompileGroup);
        }

        tmpShaderCompileGroup.fog = this.scene.fog || tmpShaderCompileFog;
        for (const object of tmpShaderCompileGroup.children)
            if ((object as THREE.Mesh).material) this.handlers.applyShaderSwitches((object as THREE.Mesh).material);
        if (tmpShaderCompileGroup.children.length) {
            const reversed = this.renderer.state.buffers.depth.getReversed();
            setReversedDepth(this.renderer, this.camera.reversedDepth);
            try {
                this.renderer.compileAsync(tmpShaderCompileGroup, this.camera); // the world has no three lights, so only fog has to match the real scene; roots stay parented where they are
            } finally {
                this.particleBatcher.finishPrepare();
                setReversedDepth(this.renderer, reversed);
            }
        }
        tmpShaderCompileGroup.children.length = 0;
        this.pendingShaderCompiles.clear();
        this.processShaderDiagnostics();
    }

    protected processSectorWarmups(environment: L2Environment) {
        pollStaticLighting();
        let jobIndex = -1;
        let jobDistance = Infinity;
        const cacheVisibleMaterials = new WeakMap<THREE.Mesh, Set<number>>();

        for (let i = 0; i < this.pendingSectorWarmups.length; i++) {
            if (this.pendingSectorWarmups[i].sector.isRetired) continue;
            if (findVisibleMaterialBinding(this.pendingSectorWarmups[i].materialQueue, cacheVisibleMaterials) < 0) continue;

            const distance = this.pendingSectorWarmups[i].sector.worldBounds.distanceToPoint(this.camera.position);

            if (distance >= jobDistance) continue;

            jobIndex = i;
            jobDistance = distance;
        }

        const visibleOnly = jobIndex >= 0;

        if (!visibleOnly) {
            for (let i = 0; i < this.pendingSectorWarmups.length; i++) {
                if (this.pendingSectorWarmups[i].sector.isRetired) continue;
                const distance = this.pendingSectorWarmups[i].sector.worldBounds.distanceToPoint(this.camera.position);

                if (distance >= jobDistance) continue;

                jobIndex = i;
                jobDistance = distance;
            }
        }

        const job = jobIndex < 0 ? null : this.pendingSectorWarmups[jobIndex];
        if (!job) return;

        const deadline = performance.now() + this.handlers.getBudget();
        while (job.materialQueue.length > 0) {
            const bindingIndex = findVisibleMaterialBinding(job.materialQueue, cacheVisibleMaterials, visibleOnly);
            if (bindingIndex < 0) return;

            const binding = job.materialQueue[bindingIndex];

            while (binding.textureQueue.length > 0) {
                const texture = binding.textureQueue.pop();

                if (job.warmedTextures.has(texture)) continue;

                this.renderer.initTexture(texture);
                job.warmedTextures.add(texture);

                if (binding.textureQueue.length > 0 && performance.now() >= deadline) return;
            }

            if (!binding.program) this.compileSectorMaterial(binding);
            if (!binding.program.isReady() || binding.shadowPrograms.some(program => !program.isReady())) {
                if (performance.now() >= deadline) return;
                continue;
            }

            job.materialQueue.splice(bindingIndex, 1);
            if (binding.materialIndex < 0) binding.object.material = binding.material;
            else (binding.object.material as THREE.Material[])[binding.materialIndex] = binding.material;

            if (performance.now() >= deadline) return;
        }

        if (job.materialQueue.length > 0) return;

        job.sector.prepareLights(environment); // a sector outside the view has not updated its lights yet

        for (let i = job.lightingQueue.length - 1; i >= 0; i--) {
            const object = job.lightingQueue[i];

            object.lightingGate = true;
            if (object.needsInitialLighting()) object.update(job.sector, environment, this.renderer);
            if (!object.needsInitialLighting()) job.lightingQueue.splice(i, 1);
            if (performance.now() >= deadline) return;
        }

        if (job.lightingQueue.length > 0) return;

        this.pendingSectorWarmups.splice(jobIndex, 1);
        job.fallbackMaterials.forEach(material => material.dispose());

        this.queueShaderCompile(job.sector);

        if (job.releaseEmitters)
            this.handlers.releaseEmitters(job.sector);

        job.sector.invalidateDoorPortals();
        this.handlers.onSectorReady(job.sector);
    }

    protected compileSectorMaterial(binding: SectorMaterialBinding_T): void {
        const object = binding.object, material = object.material;
        object.material = binding.material;
        this.handlers.applyShaderSwitches(binding.material);

        const reversed = this.renderer.state.buffers.depth.getReversed();
        tmpShaderCompileGroup.fog = this.scene.fog || tmpShaderCompileFog;
        tmpShaderCompileGroup.children.push(object);
        setReversedDepth(this.renderer, this.camera.reversedDepth);
        try {
            this.renderer.compile(tmpShaderCompileGroup, this.camera);
            binding.program = (this.renderer.properties.get(binding.material) as { currentProgram: SectorMaterialBinding_T["program"] }).currentProgram;
            if (!binding.program) throw new Error(`Missing warmed shader program for '${object.name}'.`);
            binding.shadowPrograms = this.projectors.compileShadowReceiver(this.renderer, tmpShaderCompileGroup, this.camera, object);
        } finally {
            tmpShaderCompileGroup.children.length = 0;
            setReversedDepth(this.renderer, reversed);
            object.material = material;
        }
    }

    public queueSectorWarmup(sector: SectorObject, root: THREE.Object3D, releaseEmitters: boolean) {
        const job = stageSectorWarmup(sector, root, releaseEmitters);

        if (job.materialQueue.length > 0 || job.lightingQueue.length > 0) {
            this.pendingSectorWarmups.push(job);
            return;
        }

        setLightingGate(root, true);
        if (releaseEmitters) this.handlers.releaseEmitters(sector);

        this.queueShaderCompile(root);
    }

    protected queueShaderCheck(gl: WebGL2RenderingContext, program: any) {
        this.seenPrograms.add(program);
        this.pendingShaderChecks.push(program);

        const destroy = program.destroy;

        program.destroy = () => {
            const index = this.pendingShaderChecks.indexOf(program);

            // Three's WebGLProgram.destroy deletes the handle needed by deferred diagnostics.
            if (index >= 0) {
                this.pendingShaderChecks.splice(index, 1);
                reportShaderErrors(gl, program);
            }
            destroy.call(program);
        };
    }

    // polls COMPLETION_STATUS_KHR instead of gl.getProgramInfoLog directly - see checkShaderErrors above
    public processShaderDiagnostics() {
        const gl = this.renderer.getContext() as WebGL2RenderingContext;

        if (this.parallelShaderCompileExt === undefined)
            this.parallelShaderCompileExt = this.renderer.extensions.get("KHR_parallel_shader_compile") ?? null;

        const programs = this.renderer.info.programs ?? [];
        for (let i = 0; i < programs.length; i++) {
            const program = programs[i];

            if (!this.seenPrograms.has(program)) this.queueShaderCheck(gl, program);
        }

        if (this.pendingShaderChecks.length === 0) return;

        const ext = this.parallelShaderCompileExt;
        if (!ext) return; // no non-blocking way to know when it's safe to check - leave queued

        const deadline = performance.now() + 1;
        for (let i = this.pendingShaderChecks.length - 1; i >= 0; i--) {
            const program = this.pendingShaderChecks[i];

            if (!gl.getProgramParameter(program.program, ext.COMPLETION_STATUS_KHR)) continue; // still compiling, retry next frame

            this.pendingShaderChecks.splice(i, 1);
            reportShaderErrors(gl, program);
            program.getUniforms();
            if (performance.now() >= deadline) return;
        }
    }
}

export default SectorWarmupComponent;
