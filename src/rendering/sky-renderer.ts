import { Scene, PerspectiveCamera, Vector3, WebGLRenderer, Mesh, MeshBasicMaterial, DoubleSide, CustomBlending, OneFactor, SrcAlphaFactor, PlaneGeometry, Group, BufferAttribute, Fog, Color, MathUtils, type Vector2 } from "three";
import type { WebGLRenderList } from "three/src/renderers/webgl/WebGLRenderLists.js";
import L2Environment from "./l2-env";
import { ColorByte } from "../utils/color-byte";
import type { SectorObject, ZoneObject } from "../objects/zone-object";
import EnvInfo from "./env-info";
import { EEnvCycle } from "@l2js/engine/contracts/env-time";
import SunFlare from "./sun-flare";
import type PhysicsManager from "../physics/physics-manager";
import GLOBAL_UNIFORMS from "../materials/global-uniforms";
import SkyDrawList from "./sky-draw-list";

const DEG2RAD = Math.PI / 180;
const HALF_PI = Math.PI / 2;
const NEG_PI = -Math.PI;
const X_ROTATION_ANGLE = 30 * DEG2RAD;
const PI = Math.PI;

const MATERIAL_U_SIZE = 32;
const DEFAULT_CELESTIAL_RADIUS = 15000;
const PF_TwoSided = 0x100;

const TMP_VEC3 = new Vector3();
const tmpSunFlareDelta = new Vector3();
const CELESTIAL_TILT_AXIS = new Vector3(1, 0, 0);
const tmpColorByte = new ColorByte();
const tmpModifierColorByte = new ColorByte();
const tmpFogColor = new Color();


type SkyLayers_T = { skybox: Mesh[], haze: Mesh[], clouds: { mesh: Mesh, index: number }[] };

function applyModifierColor(material: any, colorByte: ColorByte) {
    const r = colorByte.r / 255;
    const g = colorByte.g / 255;
    const b = colorByte.b / 255;
    const a = colorByte.a / 255;

    if (material.uniforms?.diffuse?.value) {
        material.uniforms.diffuse.value.setRGB(r, g, b);
    }
    if (material.uniforms?.opacity) {
        material.uniforms.opacity.value = a;
    }
}

class CelestialMaterial extends MeshBasicMaterial {
    public constructor() {
        super({
            transparent: true,
            blending: CustomBlending,
            blendSrc: SrcAlphaFactor, // Trace: D3DBLEND_SRCALPHA (5)
            blendDst: OneFactor,      // Trace: D3DBLEND_ONE (2) -> Additive Alpha
            depthWrite: false,
            depthTest: false,
            side: DoubleSide,
            forceSinglePass: true
        });
    }
}



class Celestial extends Mesh {
    public static readonly planeGeometry =new PlaneGeometry(-1, -1);

    public constructor() {
        super(Celestial.planeGeometry, new CelestialMaterial());

        this.frustumCulled = false;
        this.visible = false;
    }
}

export class SkyRenderer {
    protected envInfo: EnvInfo;

    public readonly globalSky = new Group();
    protected celestialScene = new Scene();
    protected readonly sunFlare = new SunFlare();
    protected readonly sunFlareDirection = new Vector3();
    public sun: Celestial = new Celestial();
    protected readonly lobbySun = new Celestial();
    protected camera: PerspectiveCamera | null = null;
    protected skyZone: ZoneObject = null;
    public readonly hasLobbyClouds: boolean = true; // L2.cruma.trace 88216.
    protected skyZoneCloudsVisible = false;
    protected skyVisibility = 0;
    protected sunFlareVisible = false;
    protected readonly skyCamera = new PerspectiveCamera();
    protected skyDrawList: SkyDrawList = null;
    protected skyRenderList: WebGLRenderList = null;
    protected sortSkyRenderList: WebGLRenderList["sort"] = null;
    protected readonly sortSky: WebGLRenderList["sort"] = (opaque, transparent, reversedDepth) => {
        const list = this.skyRenderList;

        this.sortSkyRenderList.call(list, opaque, transparent, reversedDepth);
        if (this.lobbySun.visible) {
            const index = list.transparent.findIndex(item => item.object === this.lobbySun);

            if (index >= 0) {
                let offset = 0;
                for (let i = 0; i < list.opaque.length; i++)
                    if (this.skyZoneLayers.skybox.includes(list.opaque[i].object as Mesh)) offset = i + 1;

                list.opaque.splice(offset, 0, list.transparent[index]); // L2.cruma.trace 88089, 88110, 88126.
                list.transparent.splice(index, 1);
            }
        }
        this.skyDrawList.sort(list.transparent, this.skyCamera);
    };

    protected sunData: any = null;
    public config = {
        celestials: true,
        haze1: true,
        starsClouds: true,
        haze2: true,
    };
    protected skyLayerGroup: Group = new Group();

    public skyLayers: SkyLayers_T = { skybox: [], haze: [], clouds: [] };
    protected skyZoneLayers: SkyLayers_T = { skybox: [], haze: [], clouds: [] };

    protected moonTint: Color = null;
    protected moonActors: { mesh: Mesh; data: any; envType: EEnvCycle }[] = [];

    public constructor() {
        this.celestialScene.add(this.skyLayerGroup);
        this.celestialScene.add(this.sun);

        this.sun.renderOrder = -9000;

        this.lobbySun.name = "Sun";
        this.lobbySun.layers.set(1);
        (this.lobbySun.material as MeshBasicMaterial).depthTest = true; // L2.cruma.trace 122, 182, 88110.
    }

    public initSkyLevel(envInfo: EnvInfo, skyLevel: SectorObject) {
        this.envInfo = envInfo;

        const skyZoneInfos: any[] = [];
        skyLevel.traverse(obj => {
            if (obj.constructor.name === "USkyZoneInfo" || (obj as any).isSkyZoneInfo) {
                skyZoneInfos.push(obj);
            }
        });

        const celestials = skyLevel.celestials;
        // const setup = envInfo.setup;

        this.moonActors.forEach(actor => this.celestialScene.remove(actor.mesh));
        this.moonActors = [];

        celestials.forEach(celestial => {
            if (celestial.type === "Sun") {
                this.sunData = celestial.data;
                if (celestial.sprite) {
                    (this.sun.material as MeshBasicMaterial).map = celestial.sprite;
                    (this.sun.material as MeshBasicMaterial).needsUpdate = true;
                }
            } else if (celestial.type === "Moon") {
                if (Array.isArray(celestial.material) || !("defines" in celestial.material))
                    throw new Error(`NMoon '${celestial.data.objectName}' decoded to an unsupported material shape`);

                const material = celestial.material as any;

                // DrawMoon (0x8EA8A0) hardcodes SRCALPHA/ONE + ZWRITE=0, ignoring the Shader's OutputBlending
                material.side = DoubleSide;
                material.transparent = true;
                material.depthWrite = false;
                material.depthTest = false;
                material.blending = CustomBlending;
                material.blendSrc = SrcAlphaFactor;
                material.blendDst = OneFactor;

                // l2_fog_fragment.glsl mixes toward the real fog color by default; additive needs USE_ADDITIVE_FOG to fade to black instead
                delete material.defines.USE_MODULATED_FOG;
                material.defines.USE_ADDITIVE_FOG = "";

                // that blend weights each layer by its own texture alpha, otherwise the quad adds at alpha 1
                material.defines.USE_MASKING = "";
                material.needsUpdate = true;

                const mesh = new Mesh(Celestial.planeGeometry, material);
                mesh.frustumCulled = false;
                mesh.visible = false;
                const previousDiffuse = new Color();
                let tinted = false;
                mesh.onBeforeRender = () => {
                    if (!this.moonTint) return;
                    const diffuse = material.uniforms.diffuse.value as Color;
                    previousDiffuse.copy(diffuse);
                    diffuse.multiply(this.moonTint);
                    material.uniformsNeedUpdate = true;
                    tinted = true;
                };
                mesh.onAfterRender = () => {
                    if (!tinted) return;
                    material.uniforms.diffuse.value.copy(previousDiffuse);
                    material.uniformsNeedUpdate = true;
                    tinted = false;
                };
                this.celestialScene.add(mesh);

                this.moonActors.push({ mesh, data: celestial.data, envType: celestial.data.envType ?? EEnvCycle.Normal });
            }
        });

        this.moonActors.sort((a, b) => (a.data.objectName || "").localeCompare(b.data.objectName || ""));
        this.moonActors.forEach((actor, i) => actor.mesh.renderOrder = -8999 + i);

        const { skybox, hazering, clouds } = envInfo.setup;
        const bspSections = skyLevel.getObjectByName("BSP_Sections");
        if (!bspSections) throw new Error(`Sky level has no BSP sections.`);

        let meshCount = 0;
        const children = bspSections.children as Mesh[];

        const skyOrigin = new Vector3();
        const skyZoneInfo = skyZoneInfos[0];

        if (skyZoneInfo) {
            if ((skyZoneInfo as any).skyOrigin) {
                skyOrigin.copy((skyZoneInfo as any).skyOrigin);
            } else {
                skyOrigin.copy(skyZoneInfo.position);
            }
            // console.log(`[SkyRenderer] Using USkyZoneInfo as canonical origin: ${skyOrigin.toArray().map(v => v.toFixed(1))}`);
        } else {
            const skyboxPattern = envInfo.setup.skybox;
            let skyboxMesh = skyboxPattern ? children.find(m => m.name.startsWith(`BSPSection_${skyboxPattern}/`)) : null;

            if (!skyboxMesh && children.length > 0) skyboxMesh = children[0];

            if (skyboxMesh) {
                if (!skyboxMesh.geometry.boundingBox) skyboxMesh.geometry.computeBoundingBox();
                skyboxMesh.geometry.boundingBox!.getCenter(skyOrigin);

                skyOrigin.y -= 250;
                console.warn(`[SkyRenderer] USkyZoneInfo NOT FOUND. Falling back to mesh center (${skyboxMesh.name}): ${skyOrigin.toArray().map(v => v.toFixed(1))}`);
            }
        }

        const processMesh = (mesh: Mesh, type: "skybox" | "haze" | "cloud" | "star", index: number = 0) => {
            if (!mesh) return;

            // sky fog comes from decodeBSPSection via sectionInfo.fog, set for isSky in un-model.ts (trace: D3DRS_FOGENABLE=TRUE)

            mesh.frustumCulled = false; // Always render sky components

            mesh.geometry.translate(-skyOrigin.x, -skyOrigin.y, -skyOrigin.z);
            mesh.geometry.computeBoundingBox();

            this.skyLayerGroup.add(mesh);
            mesh.position.set(0, 0, 0);
            mesh.rotation.set(0, 0, 0);
            mesh.scale.set(1, 1, 1);
            mesh.updateMatrix();

            meshCount++;
            if (type === "skybox") {
                mesh.renderOrder = -9500 + meshCount;
                this.skyLayers.skybox.push(mesh);
            } else if (type === "haze") {
                const nameParts = mesh.name.split("/");
                const flags = nameParts.length > 1 ? parseInt(nameParts[1]) || 0 : 0;

                mesh.renderOrder = flags & PF_TwoSided ? -7000 + meshCount : -8500 + meshCount;

                mesh.visible = true;

                if (!mesh.geometry.attributes.color) {
                    const count = mesh.geometry.attributes.position.count;
                    mesh.geometry.setAttribute("color", new BufferAttribute(new Float32Array(count * 3), 3));
                }

                this.skyLayers.haze.push(mesh);
            } else if (type === "cloud") {
                mesh.renderOrder = -8000 + (index * 100) + meshCount;
                this.skyLayers.clouds.push({ mesh, index });


            }
        }

        children.filter(o => skybox && o.name.startsWith(`BSPSection_${skybox}/`)).forEach(m => processMesh(m, "skybox"));
        children.filter(o => hazering && o.name.startsWith(`BSPSection_${hazering}/`)).forEach(m => processMesh(m, "haze"));

        clouds.forEach((pattern, i) => {
            if (pattern) {
                children.filter(o => o.name.startsWith(`BSPSection_${pattern}/`)).forEach(m => processMesh(m, "cloud", i));
                if (!this.skyLayers.clouds.some(layer => layer.index === i)) throw new Error(`Sky material '${pattern}' has no BSP sections.`);
            }
        });

        if (skybox && !this.skyLayers.skybox.length) throw new Error(`Sky material '${skybox}' has no BSP sections.`);
        if (hazering && !this.skyLayers.haze.length) throw new Error(`Sky material '${hazering}' has no BSP sections.`);

        // console.log(`[SkyRenderer] layers: skybox=${this.skyLayers.skybox.length}, haze=${this.skyLayers.haze.length}, clouds=${this.skyLayers.clouds.length} (of ${children.length} bsp meshes; patterns: skybox='${skybox}', haze='${hazering}', clouds=[${clouds.join(", ")}])`);
    }

    public update(camera: PerspectiveCamera, env: L2Environment, skyColor: ColorByte, _hazeColor: ColorByte, hazeColors: ColorByte[], cloudColors: ColorByte[], _fogColor: ColorByte, fogStart: number, fogEnd: number, _sector: SectorObject | null, clearColor: ColorByte, skyVisibility: number) {
        if (!this.envInfo) return;

        this.camera = camera;

        this.skyLayerGroup.position.copy(camera.position);

        this.skyLayerGroup.visible = true;

        // retail keeps drawing the dome underwater, just fogged to solid water color - which is the clear color
        this.celestialScene.visible = skyVisibility > 0;
        this.skyVisibility = skyVisibility;

        const fogColorThree = tmpFogColor.setRGB(_fogColor.r / 255, _fogColor.g / 255, _fogColor.b / 255);
        if (!this.celestialScene.fog) {
            this.celestialScene.fog = new Fog(fogColorThree, fogStart, fogEnd);
        } else {
            const f = this.celestialScene.fog as Fog;
            f.color.copy(fogColorThree);
            f.near = fogStart;
            f.far = fogEnd;
        }

        this.moonTint = env.getMoonTint();
        this.updateSun(env.getTimeOfDay(), camera, env, _fogColor, fogStart, fogEnd);
        this.updateMoon(env.getTimeOfDay(), camera, env, _fogColor, fogStart, fogEnd);

        this.updateSkyLayers(env, skyColor, _hazeColor, hazeColors, cloudColors, _fogColor, skyVisibility, clearColor);
    }

    protected updateSkyLayers(_env: L2Environment, _skyColor: ColorByte, _hazeColor: ColorByte, hazeColors: ColorByte[], cloudColors: ColorByte[], _fogColor: ColorByte, _skyVisibility: number, _clearColor: ColorByte) {
        if (!this.envInfo) return;

        const skyLayers = this.skyZone ? this.skyZoneLayers : this.skyLayers;

        // const modulatedHazeBase = _hazeColor.clone();

        skyLayers.skybox.forEach(mesh => {
            mesh.visible = !!this.skyZone;
        });


        skyLayers.haze.forEach((mesh) => {

            const material = mesh.material as any;
            const nameParts = mesh.name.split("/");
            const flags = nameParts.length > 1 ? parseInt(nameParts[1]) || 0 : 0;
            const isLayer2 = !!(flags & PF_TwoSided);

            if (isLayer2) {
                mesh.visible = this.config.haze1 && this.config.haze2;
            } else {
                mesh.visible = this.config.haze1;
            }

            if (material.fog !== false) {
                material.fog = false;
                material.needsUpdate = true;
            }

            if (!mesh.visible) return;



            const targetColor = hazeColors[0];
            const modulator = tmpModifierColorByte.set(targetColor.r, targetColor.g, targetColor.b, 255);

            if (!this.skyZone) applyModifierColor(material, modulator);
        });

        skyLayers.clouds.forEach(({ mesh, index }) => {

            mesh.visible = this.config.starsClouds && (!this.skyZone || this.skyZoneCloudsVisible);
            if (!mesh.visible) return;

            const modulated = cloudColors[index] || cloudColors[0];

            if (!this.skyZone) applyModifierColor(mesh.material, modulated);

        });


    }

    protected getCelestialLatitude(timeOfDay: number, celestialType: "sun" | "moon"): number {
        let latitude: number;
        if (celestialType === "sun") {
            if (timeOfDay >= 1 && timeOfDay < 5) return NEG_PI; // UL2NEnvManager::GetSunModifierInfo C4 0x104e74bc..0x104e7537.
            latitude = (timeOfDay < 1 ? timeOfDay + 18 : timeOfDay - 6) * (10 * DEG2RAD) - HALF_PI;
        } else {
            if (timeOfDay < 7.0 || timeOfDay >= 23.0) {
                let moonTime = timeOfDay >= 23.0 ? timeOfDay - 24.0 : timeOfDay;
                latitude = moonTime * (PI / 6) - HALF_PI;
            } else latitude = NEG_PI;
        }
        return latitude;
    }

    protected calculateCelestialOffset(timeOfDay: number, celestialType: "sun" | "moon", radius: number): Vector3 {
        const lat = this.getCelestialLatitude(timeOfDay, celestialType);
        if (lat === NEG_PI) return TMP_VEC3.set(0, 0, 0);
        return TMP_VEC3.set(radius * Math.sin(lat) * Math.cos(PI), radius * Math.sin(lat) * Math.sin(PI), radius * Math.cos(lat));
    }

    protected calculateCelestialScale(celestialType: "sun" | "moon", baseScale: number, actorDrawScale: number, env: L2Environment): number {
        const envScale = celestialType === "sun" ? env.getSunScale() : env.getMoonScale();
        const multiplier = celestialType === "sun" ? 8.0 : 1.0;
        return (envScale * baseScale * multiplier * actorDrawScale * MATERIAL_U_SIZE);
    }

    protected updateSun(timeOfDay: number, camera: PerspectiveCamera, env: L2Environment, fogColor: ColorByte, fogStart: number, fogEnd: number) {
        this.sunFlareVisible = timeOfDay >= 6; // RenderSunFlare 0x8EBF11 excludes the midnight-to-dawn phase (0x7B868F..0x7B8726).
        if (!this.sunData || !this.config.celestials) {
            this.sun.visible = false;
            return;
        }
        const lat = this.getCelestialLatitude(timeOfDay, "sun");
        if (lat !== NEG_PI) {
            this.sun.visible = true;
            const radius = this.sunData.radius || DEFAULT_CELESTIAL_RADIUS;
            const offset = this.calculateCelestialOffset(timeOfDay, "sun", radius);
            this.sunFlareDirection.copy(offset).divideScalar(radius); // ANSun::Tick 0x869150..0x869219 builds the trace endpoint from the untilted angles.
            this.sun.position.copy(camera.position).add(offset.applyAxisAngle(CELESTIAL_TILT_AXIS, X_ROTATION_ANGLE));
            const scale = this.calculateCelestialScale("sun", this.sunData.celestialScale ?? 1.0, this.sunData.drawScale ?? 1.0, env);
            this.sun.scale.setScalar(scale);
            this.sun.lookAt(camera.position);

            env.getSunColor(tmpColorByte);

            if (fogEnd > 0 && fogEnd > fogStart) {
                const dist = radius;
                let visibility = (fogEnd - dist) / (fogEnd - fogStart);
                visibility = Math.max(0, Math.min(1, visibility));

                const fogFactor = 1.0 - visibility;
                if (fogFactor > 0) {
                    tmpColorByte.lerp(fogColor, fogFactor);
                }
            }

            (this.sun.material as MeshBasicMaterial).color.setRGB(
                tmpColorByte.r / 255,
                tmpColorByte.g / 255,
                tmpColorByte.b / 255
            );
        } else this.sun.visible = false;
    }

    protected updateMoon(timeOfDay: number, camera: PerspectiveCamera, env: L2Environment, _fogColor: ColorByte, _fogStart: number, _fogEnd: number) {
        if (this.moonActors.length === 0 || !this.config.celestials) {
            this.moonActors.forEach(actor => actor.mesh.visible = false);
            return;
        }

        const lat = this.getCelestialLatitude(timeOfDay, "moon");
        if (lat === NEG_PI) {
            this.moonActors.forEach(actor => actor.mesh.visible = false);
            return;
        }

        const activeEnv = env.getActiveEnv();

        this.moonActors.forEach(actor => {
            if (actor.envType !== activeEnv) {
                actor.mesh.visible = false;
                return;
            }

            actor.mesh.visible = true;

            const radius = actor.data.radius || DEFAULT_CELESTIAL_RADIUS;
            const offset = this.calculateCelestialOffset(timeOfDay, "moon", radius).applyAxisAngle(CELESTIAL_TILT_AXIS, X_ROTATION_ANGLE);
            actor.mesh.position.copy(camera.position).add(offset);
            const scale = this.calculateCelestialScale("moon", actor.data.celestialScale ?? 1.0, actor.data.drawScale ?? 1.0, env);
            actor.mesh.scale.setScalar(scale);
            actor.mesh.quaternion.copy(camera.quaternion);
        });
    }

    public getLightShaftSource(timeOfDay: number, camera: PerspectiveCamera, target: Vector2): number {
        if (this.camera !== camera || this.skyZone || this.skyVisibility <= 0 || !this.config.celestials) return 0;

        const night = timeOfDay < 7 || timeOfDay >= 23;
        const source = night ? this.moonActors.find(actor => actor.mesh.visible)?.mesh : this.sun;
        if (!source || !source.visible) return 0;

        const offset = TMP_VEC3.subVectors(source.position, camera.position);
        const elevation = offset.z / offset.length();
        if (elevation <= 0) return 0;

        const position = TMP_VEC3.copy(source.position).applyMatrix4(camera.matrixWorldInverse);
        if (position.z >= -camera.near) return 0;

        position.applyMatrix4(camera.projectionMatrix);
        const fade = 1 - MathUtils.smoothstep(Math.max(Math.abs(position.x), Math.abs(position.y)), 0.82, 1);
        if (fade <= 0) return 0;

        const time = night && timeOfDay < 7 ? timeOfDay + 24 : timeOfDay;
        const phase = night ? Math.min(time - 23, 31 - time) : Math.min(time - 7, 23 - time);
        target.set(position.x * 0.5 + 0.5, position.y * 0.5 + 0.5);

        return (night ? -1 : 1) * this.skyVisibility * fade * MathUtils.smoothstep(elevation, 0, 0.12) * MathUtils.smoothstep(phase, 0, 0.5);
    }

    public render(renderer: WebGLRenderer, camera = this.camera) {
        if (!this.camera) return;

        const previous = this.camera;
        this.camera = camera;

        // bProjectActor=False - the sky pass shares the global projector uniforms, mute it for the pass
        const shadowActive = GLOBAL_UNIFORMS.shadowActive.value;
        GLOBAL_UNIFORMS.shadowActive.value = 0;
        try {
            this.drawSky(renderer);
        } finally {
            GLOBAL_UNIFORMS.shadowActive.value = shadowActive;
            this.camera = previous;
        }
    }

    protected drawSky(renderer: WebGLRenderer): void {
        if (this.skyZone) {
            (this.skyCamera as any)._reversedDepth = this.camera.reversedDepth;
            this.skyCamera.copy(this.camera, false);
            this.skyCamera.layers.set(1);
            // FSkySceneNode::FSkySceneNode (Engine.dll 0x8ea050): recenter the view at SkyZoneInfo.
            this.skyCamera.position.copy(this.skyZone.skyOrigin);
            this.skyCamera.updateMatrixWorld(true);
            this.updateLobbySun();
            if (this.skyDrawList) {
                const list = renderer.renderLists.get(this.skyZone as unknown as Scene, 0);

                if (list !== this.skyRenderList) {
                    this.releaseSkyRenderList();
                    this.skyRenderList = list;
                    this.sortSkyRenderList = list.sort;
                    list.sort = this.sortSky;
                }
            }
            renderer.render(this.skyZone, this.skyCamera);
            return;
        }

        renderer.render(this.celestialScene, this.camera);
    }

    protected updateLobbySun(): void {
        const source = this.sun.material as MeshBasicMaterial, material = this.lobbySun.material as MeshBasicMaterial;

        this.lobbySun.visible = this.sun.visible && !!source.map;
        if (!this.lobbySun.visible) return;

        if (material.map !== source.map) {
            material.map = source.map;
            material.needsUpdate = true;
        }

        material.color.copy(source.color);
        this.lobbySun.position.copy(this.sun.position).sub(this.camera.position).add(this.skyCamera.position);
        this.lobbySun.quaternion.copy(this.sun.quaternion);
        this.lobbySun.scale.copy(this.sun.scale);
    }

    public renderSunFlare(renderer: WebGLRenderer, sector: SectorObject | null, physics: PhysicsManager, distance: number): boolean {
        if (!sector || !sector.lensFlares.length || !this.camera || this.skyZone || this.skyVisibility <= 0 || !this.sun.visible || !this.sunFlareVisible) return false;

        tmpSunFlareDelta.copy(this.sunFlareDirection).multiplyScalar(distance);
        return this.sunFlare.render(renderer, this.camera, this.sun.position, tmpSunFlareDelta, sector.lensFlares, physics);
    }

    public dispose(): void {
        this.releaseSkyRenderList();
        this.lobbySun.removeFromParent();
        (this.lobbySun.material as MeshBasicMaterial).dispose();
        this.sunFlare.dispose();
        (this.sun.material as MeshBasicMaterial).dispose();
    }

    public setGlobalSkyObject(sky: Group): void {
        this.globalSky.clear();
        this.globalSky.add(sky);
        this.globalSky.updateMatrixWorld(true);
    }

    public setSkyZoneCloudsVisible(visible: boolean) { this.skyZoneCloudsVisible = visible; }

    protected releaseSkyRenderList(): void {
        if (this.skyRenderList) this.skyRenderList.sort = this.sortSkyRenderList;
        this.skyRenderList = null;
        this.sortSkyRenderList = null;
    }

    public setSkyZone(zone: ZoneObject, sector: SectorObject = null) {
        this.releaseSkyRenderList();
        this.lobbySun.removeFromParent();
        this.skyZone = zone;
        this.skyDrawList = null;
        this.skyZoneLayers = { skybox: [], haze: [], clouds: [] };

        if (!zone) return;

        const { skyMaterials } = this.envInfo.setup;

        zone.traverse(object => {
            const mesh = object as Mesh;
            if (!(mesh as any).isBSPSection) return;

            const material = mesh.material as any;
            const flags = parseInt(mesh.name.split("/")[1]);
            const cloudIndex = skyMaterials.clouds.indexOf(material.name);
            const skybox = skyMaterials.skybox === material.name;

            if (skybox) {
                mesh.renderOrder = -9500;
                this.skyZoneLayers.skybox.push(mesh);
            } else if (skyMaterials.hazering === material.name) {
                mesh.renderOrder = flags & PF_TwoSided ? -7000 : -8500;
                this.skyZoneLayers.haze.push(mesh);
            } else if (cloudIndex >= 0) {
                mesh.renderOrder = -8000 + cloudIndex * 100;
                this.skyZoneLayers.clouds.push({ mesh, index: cloudIndex });
            } else return;

            mesh.frustumCulled = false;
            delete material.defines.USE_RANGE_FADE;
            material.side = DoubleSide;
            material.depthWrite = skybox;
            material.needsUpdate = true;
        });

        const owner = sector || zone.parent?.parent as SectorObject;

        if (owner?.isSectorObject && owner.bspNodes.length) {
            this.skyDrawList = new SkyDrawList(zone, owner);
            zone.add(this.lobbySun);
        }
    }
}

export default SkyRenderer;
