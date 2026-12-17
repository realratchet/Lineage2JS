import { ByteType, Color, DataTexture, DoubleSide, LinearFilter, MirroredRepeatWrapping, PerspectiveCamera, Plane, RepeatWrapping, RGFormat, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type Frustum, type Mesh, type Object3D, type Scene, type WebGLRenderer } from "three";
import { WaterEffect_T } from "../game/game-options";
import type { SectorObject } from "../objects/zone-object";
import { appendGlobalUniforms } from "../materials/global-uniforms";
import type SkyRenderer from "@chronicle/rendering/sky-renderer";
import fetchAsset, { hasAssetPath } from "../assets/asset-source";
import { setReversedDepth } from "./components/sector-warmup-component";
import VERTEX_SHADER from "./shader/water-reflection.vs";
import FRAGMENT_SHADER from "./shader/water-reflection.fs";

type WaterSheet_T = { mesh: Mesh, plane: Plane, material: ShaderMaterial };
type ReflectionPass_T = { plane: Plane, target: WebGLRenderTarget, material: ShaderMaterial };

const WATER_FORM = "assets/system/wform.bm";

export class WaterReflection {
    public readonly camera = new PerspectiveCamera();
    protected readonly sheets = new WeakMap<SectorObject, WaterSheet_T[]>();
    protected readonly water = new WeakMap<Object3D, WaterSheet_T>();
    protected readonly passes: ReflectionPass_T[] = [];
    protected readonly clearColor = new Color();
    protected readonly rotation = new Vector2();
    protected readonly direction = new Vector3();
    protected readonly plane = new Plane();
    protected readonly clip = new Vector4();
    protected readonly corner = new Vector4();
    protected readonly color = new Vector4(64, 64, 192, 128).divideScalar(255);
    protected resolution = 256;
    protected passCount = 0;
    protected disposed = false;
    protected bump: DataTexture;
    protected loading: Promise<void>;
    protected mode = WaterEffect_T.None;
    public available = false;
    public get active() { return this.passCount > 0; }

    public async init(settings: [string, string][] = []) {
        this.available = await hasAssetPath(WATER_FORM);
        if (!this.available) return;

        for (const [key, value] of settings) {
            switch (key.toLowerCase()) {
                case "effectresolution":
                    if (Number.isInteger(+value) && +value > 0) this.resolution = +value;
                    break;
                case "colorreference":
                    for (const [, component, byte] of value.matchAll(/\b([RGBA])\s*=\s*(\d+)/gi))
                        this.color.setComponent("RGBA".indexOf(component.toUpperCase()), +byte / 255);
                    break;
            }
        }
        this.setMode(this.mode);
    }

    public setMode(mode: WaterEffect_T) {
        this.mode = mode;
        if (!mode || !this.available || this.loading || this.disposed) return;

        this.loading = this.load().catch(error => {
            this.loading = null;
            console.error(`[Water] Unable to read ${WATER_FORM}`, error);
        });
    }

    protected async load() {
        const response = await fetchAsset(WATER_FORM);
        if (!response.ok) throw new Error(`Failed to load ${WATER_FORM}: ${response.status}`);

        const data = await response.arrayBuffer();
        if (this.disposed) return;

        // C2 D3DDrv 0x10020302 reads two DWORDs followed by D3DFMT_V8U8 signed displacements.
        if (data.byteLength < 8) throw new Error(`Invalid ${WATER_FORM} header`);
        const header = new DataView(data);
        const width = header.getUint32(0, true), height = header.getUint32(4, true);
        if (!width || !height || width * height * 2 > data.byteLength - 8) throw new Error(`Invalid ${WATER_FORM} dimensions ${width}x${height}`);

        const bump = this.bump = new DataTexture(new Int8Array(data, 8, width * height * 2), width, height, RGFormat, ByteType);
        bump.internalFormat = "RG8_SNORM";
        bump.minFilter = bump.magFilter = LinearFilter;
        bump.wrapS = bump.wrapT = RepeatWrapping;
        bump.needsUpdate = true;
    }

    protected createPass(): ReflectionPass_T {
        const target = new WebGLRenderTarget(this.resolution, this.resolution);
        target.texture.wrapS = target.texture.wrapT = MirroredRepeatWrapping;
        const material = new ShaderMaterial({
            name: "WaterMaterial", side: DoubleSide, transparent: true, depthWrite: false,
            defines: { USE_FOG: "" },
            vertexShader: VERTEX_SHADER, fragmentShader: FRAGMENT_SHADER,
            uniforms: appendGlobalUniforms({
                waterColor: { value: this.color },
                bumpMap: { value: this.bump },
                bumpRotation: { value: this.rotation },
                waterAspect: { value: 1 },
                reflectionMap: { value: target.texture }
            })
        });
        return { plane: new Plane(), target, material };
    }

    public getSheet(object: Object3D) { return this.water.get(object); }

    protected getSheets(sector: SectorObject) {
        let sheets = this.sheets.get(sector);
        if (sheets) return sheets;

        sheets = [];
        for (const object of sector.bspGroup.children) {
            const section = sector.bspSections[(object as any).sectionIndex];
            if (!section?.isWaterSheet) continue;

            const { x, y, z, w } = sector.bspNodes[section.nodeIndices[0]].plane;
            const plane = new Plane().setComponents(x, y, z, -w).normalize();
            if (w > -3870 && w < -3670) plane.constant = 3780; // C2 0x105b1f99..0x105b208e reuses one sea reflection.
            const sheet: WaterSheet_T = { mesh: object as Mesh, plane, material: null };
            sheets.push(sheet);
            this.water.set(object, sheet);
        }
        this.sheets.set(sector, sheets);
        return sheets;
    }

    protected getPass(plane: Plane) {
        for (let i = 0; i < this.passCount; i++) {
            const pass = this.passes[i];
            if (pass.plane.equals(plane) || this.mode === WaterEffect_T.Sky && pass.plane.normal.equals(plane.normal)) return pass;
        }

        if (this.passCount === this.passes.length) this.passes.push(this.createPass());
        const pass = this.passes[this.passCount++];
        pass.plane.copy(plane);
        return pass;
    }

    protected collect(view: PerspectiveCamera, frustum: Frustum, sectors: SectorObject[]) {
        for (const sector of sectors) {
            if (!sector.visible || !sector.bspGroup?.visible) continue;
            for (const sheet of this.getSheets(sector)) {
                const mesh = sheet.mesh;
                sheet.material = null;
                if (!mesh.visible || !frustum.intersectsObject(mesh)) continue;

                this.plane.copy(sheet.plane).applyMatrix4(mesh.matrixWorld);
                if (this.plane.distanceToPoint(view.position) <= 0) continue;
                sheet.material = this.getPass(this.plane).material;
            }
        }
    }

    protected reflect(view: PerspectiveCamera, normal: Vector3) {
        const camera = this.camera;
        camera.position.copy(view.position);
        camera.up.set(0, -1, 0).applyQuaternion(view.quaternion).reflect(normal);
        camera.lookAt(view.getWorldDirection(this.direction).reflect(normal).add(camera.position));
        camera.near = view.near;
        camera.far = view.far;
        camera.fov = view.fov;
        camera.aspect = view.aspect;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
    }

    protected clipBelowWater(sheet: Plane) {
        const camera = this.camera;
        camera.position.addScaledVector(sheet.normal, -2 * sheet.distanceToPoint(camera.position));
        camera.updateMatrixWorld();

        // FWaterSheetSceneNode 0x105a92e5 clips four units below the sheet. The UE2 projection reverses clip X.
        const plane = this.plane.setComponents(0, 0, 1, 4 + sheet.normal.z * sheet.constant).applyMatrix4(camera.matrixWorldInverse);
        const clip = this.clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
        const corner = this.corner.set(-Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(camera.projectionMatrixInverse);
        clip.multiplyScalar(2 / clip.dot(corner));
        const projection = camera.projectionMatrix.elements;
        projection[2] = clip.x;
        projection[6] = clip.y;
        projection[10] = clip.z + 1;
        projection[14] = clip.w;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }

    public render(renderer: WebGLRenderer, scene: Scene, sky: SkyRenderer, view: PerspectiveCamera, frustum: Frustum, sectors: SectorObject[], minimumDetail: boolean, seconds: number) {
        this.passCount = 0;
        if (!this.mode || minimumDetail || !this.bump) return;
        this.collect(view, frustum, sectors);
        if (!this.active) return;

        const angle = 0.9 * seconds;
        this.rotation.set(Math.cos(angle) * 0.2, Math.sin(angle) * 0.2);
        const target = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
        renderer.getClearColor(this.clearColor);
        try {
            renderer.setClearColor(0, 1); // C2 0x105b27f4..0x105b2816
            setReversedDepth(renderer, this.camera.reversedDepth);
            for (let i = 0; i < this.passCount; i++) {
                const pass = this.passes[i];
                pass.material.uniforms.waterAspect.value = view.aspect;
                this.reflect(view, pass.plane.normal);

                renderer.setRenderTarget(pass.target);
                renderer.clear();
                sky.render(renderer, this.camera);
                if (this.mode === WaterEffect_T.All) {
                    this.clipBelowWater(pass.plane);
                    renderer.clearDepth();
                    renderer.render(scene, this.camera);
                }
            }
        } finally {
            renderer.setClearColor(this.clearColor, alpha);
            setReversedDepth(renderer, view.reversedDepth);
            renderer.setRenderTarget(target);
        }
    }

    public dispose() {
        this.disposed = true;
        for (const pass of this.passes) {
            pass.material.dispose();
            pass.target.dispose();
        }
        this.passes.length = this.passCount = 0;
        this.bump?.dispose();
    }
}

export default WaterReflection;
