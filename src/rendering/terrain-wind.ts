import { BufferAttribute, Camera, DataTexture, DynamicDrawUsage, FloatType, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NearestFilter, RawShaderMaterial, RGBAFormat, Scene, Vector2, Vector4, WebGLRenderTarget } from "three";
import type { Frustum, Vector3, WebGLRenderer } from "three";
import type { EnvWind_T } from "@l2js/engine/contracts/config";
import type TerrainDecoration from "../objects/terrain-decoration";
import vertexShader from "./shader/terrain-wind.vs";
import fragmentShader from "./shader/terrain-wind.fs";

const WIND_WIDTH = 64;
const WIND_ROWS = 512;

function makeTarget() {
    return new WebGLRenderTarget(WIND_WIDTH, WIND_ROWS, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
}

export class TerrainWindAllocation {
    public readonly offset: number;
    public initialized = false;
    protected pixels?: Float32Array;
    protected readFrame = -1;

    public constructor(public readonly page: TerrainWindPage, public readonly row: number, public readonly rows: number) {
        this.offset = row * WIND_WIDTH;
    }

    public read() {
        if (!this.initialized) return null;
        if (!this.pixels) this.pixels = new Float32Array(this.rows * WIND_WIDTH * 4);
        if (this.readFrame !== this.page.frame) {
            this.page.read(this.row, this.rows, this.pixels);
            this.readFrame = this.page.frame;
        }
        return this.pixels;
    }

    public dispose() {
        this.page.release(this);
    }
}

export class TerrainWindPage {
    public frame = 0;

    protected readonly state = makeTarget();
    protected readonly scratch = makeTarget();
    protected readonly placements = new DataTexture(new Float32Array(WIND_WIDTH * WIND_ROWS * 4), WIND_WIDTH, WIND_ROWS, RGBAFormat, FloatType);
    protected readonly usedRows = new Uint8Array(WIND_ROWS);
    protected readonly allocations = new Set<TerrainWindAllocation>();
    protected readonly active: TerrainWindAllocation[] = [];
    protected readonly windRows = new InstancedBufferAttribute(new Float32Array(WIND_ROWS * 4), 4).setUsage(DynamicDrawUsage);
    protected readonly windInstances = new InstancedBufferAttribute(new Float32Array(WIND_ROWS * 2), 2).setUsage(DynamicDrawUsage);
    protected readonly geometry = new InstancedBufferGeometry();
    protected readonly mesh: Mesh;
    protected rowsDirty = false;
    protected instancesDirty = false;

    public constructor(protected readonly renderer: WebGLRenderer, protected readonly material: RawShaderMaterial, protected readonly onEmpty: (page: TerrainWindPage) => void) {
        this.geometry.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
        this.geometry.setAttribute("windRows", this.windRows);
        this.geometry.setAttribute("windInstances", this.windInstances);
        this.mesh = new Mesh(this.geometry, material);
        this.mesh.frustumCulled = false;
    }

    public getTexture() { return this.state.texture; }
    public get hasActive() { return this.active.length > 0; }

    public allocate(count: number) {
        const rows = Math.ceil(count / WIND_WIDTH);
        let free = 0;
        for (let i = 0; i < WIND_ROWS; i++) {
            free = this.usedRows[i] ? 0 : free + 1;
            if (free < rows) continue;

            const row = i + 1 - rows;
            this.usedRows.fill(1, row, i + 1);
            const allocation = new TerrainWindAllocation(this, row, rows);
            this.allocations.add(allocation);
            this.placements.needsUpdate = true;

            return allocation;
        }

        return null;
    }

    public setPlacement(index: number, x: number, y: number, z: number, pitch: number) {
        const data = this.placements.image.data as Float32Array, offset = index * 4;
        data[offset] = x;
        data[offset + 1] = y;
        data[offset + 2] = z;
        data[offset + 3] = pitch;
    }

    public enqueue(allocation: TerrainWindAllocation, count: number, radiusSq: number, windRadius: number) {
        const index = this.active.length;
        this.active.push(allocation);
        const rows = this.windRows.array, offset = index * 4;
        if (rows[offset] !== allocation.row || rows[offset + 1] !== allocation.rows || rows[offset + 2] !== Math.fround(radiusSq) || rows[offset + 3] !== Math.fround(windRadius)) {
            this.windRows.setXYZW(index, allocation.row, allocation.rows, radiusSq, windRadius);
            this.rowsDirty = true;
        }

        const instances = this.windInstances.array, reset = allocation.initialized ? 0 : 1;
        if (instances[index * 2] !== count || instances[index * 2 + 1] !== reset) {
            this.windInstances.setXY(index, count, reset);
            this.instancesDirty = true;
        }
    }

    public render(scene: Scene, camera: Camera) {
        const count = this.active.length;
        if (!count) return;

        const renderer = this.renderer, uniforms = this.material.uniforms;
        this.geometry.instanceCount = count;
        if (this.rowsDirty) {
            this.windRows.clearUpdateRanges();
            this.windRows.addUpdateRange(0, count * 4);
            this.windRows.needsUpdate = true;
            this.rowsDirty = false;
        }
        if (this.instancesDirty) {
            this.windInstances.clearUpdateRanges();
            this.windInstances.addUpdateRange(0, count * 2);
            this.windInstances.needsUpdate = true;
            this.instancesDirty = false;
        }

        renderer.initRenderTarget(this.state);
        uniforms.placements.value = this.placements;
        uniforms.stateTexture.value = this.state.texture;
        uniforms.copyState.value = false;
        this.material.uniformsNeedUpdate = true;
        scene.add(this.mesh);

        try {
            renderer.setRenderTarget(this.scratch);
            renderer.render(scene, camera);
            const program = (renderer.properties.get(this.material) as { currentProgram?: { isReady(): boolean } }).currentProgram;
            if (!program?.isReady()) return;

            uniforms.stateTexture.value = this.scratch.texture;
            uniforms.copyState.value = true;
            this.material.uniformsNeedUpdate = true;
            renderer.setRenderTarget(this.state);
            renderer.render(scene, camera);

            for (const allocation of this.active) allocation.initialized = true;
            this.frame++;
        } finally {
            scene.remove(this.mesh);
            this.active.length = 0;
        }
    }

    public read(row: number, rows: number, pixels: Float32Array) {
        this.renderer.readRenderTargetPixels(this.state, 0, row, WIND_WIDTH, rows, pixels);
    }

    public reset() {
        this.frame++;
        for (const allocation of this.allocations) allocation.initialized = false;
    }

    public release(allocation: TerrainWindAllocation) {
        if (!this.allocations.delete(allocation)) return;
        this.usedRows.fill(0, allocation.row, allocation.row + allocation.rows);
        if (!this.allocations.size) this.onEmpty(this);
    }

    public dispose() {
        this.reset();
        this.allocations.clear();
        this.geometry.dispose();
        this.placements.dispose();
        this.state.dispose();
        this.scratch.dispose();
    }
}

export default class TerrainWind {
    protected readonly pages: TerrainWindPage[] = [];
    protected readonly scene = new Scene();
    protected readonly camera = new Camera();
    protected seed = 0;

    protected readonly material = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
        uniforms: {
            stateTexture: { value: null },
            placements: { value: null },
            stateSize: { value: new Vector2(WIND_WIDTH, WIND_ROWS) },
            viewOrigin: { value: null },
            viewPlanes: { value: Array.from({ length: 6 }, () => new Vector4()) },
            direction: { value: new Vector2() },
            windSpeed: { value: 0 },
            windAccel: { value: 0 },
            stepSize: { value: 0 },
            seed: { value: 0 },
            copyState: { value: false }
        }
    });

    public constructor(protected readonly renderer: WebGLRenderer) {}

    public allocate(decoration: TerrainDecoration) {
        const count = decoration.count;
        if (!count || count > WIND_WIDTH * WIND_ROWS || !this.renderer.extensions.has("EXT_color_buffer_float")) return null;

        for (const page of this.pages) {
            const allocation = page.allocate(count);
            if (allocation) return allocation;
        }

        const page = new TerrainWindPage(this.renderer, this.material, page => {
            this.pages.splice(this.pages.indexOf(page), 1);
            page.dispose();
        });
        this.pages.push(page);

        return page.allocate(count);
    }

    public update(wind: EnvWind_T, deltaTime: number, cameraPosition: Vector3, frustum: Frustum) {
        if (!this.pages.some(page => page.hasActive)) return;

        const renderer = this.renderer, uniforms = this.material.uniforms;
        const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(), clear = renderer.autoClear;
        uniforms.viewOrigin.value = cameraPosition;
        frustum.planes.forEach((plane, i) => uniforms.viewPlanes.value[i].set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant));
        uniforms.direction.value.fromArray(wind.direction);
        uniforms.windSpeed.value = wind.speed;
        uniforms.windAccel.value = wind.accel;
        uniforms.stepSize.value = deltaTime * 20;

        renderer.autoClear = false;
        try {
            for (const page of this.pages) {
                this.seed = (this.seed + 0x9e3779b9) >>> 0;
                uniforms.seed.value = this.seed;
                page.render(this.scene, this.camera);
            }
        } finally {
            renderer.setRenderTarget(target, face, mip);
            renderer.autoClear = clear;
        }
    }

    public reset() { for (const page of this.pages) page.reset(); }

    public dispose() {
        for (const page of this.pages) page.dispose();
        this.pages.length = 0;
        this.material.dispose();
    }
}
