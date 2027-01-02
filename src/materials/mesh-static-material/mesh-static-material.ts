import VERTEX_SHADER from "@chronicle/materials/mesh-static-material/shader/shader-mesh-static.vs";
import FRAGMENT_SHADER from "@chronicle/materials/mesh-static-material/shader/shader-mesh-static.fs";
import HIGHLIGHT_SHADER from "./shader/highlight.fs";
import { appendGlobalUniforms, getLocalUniforms } from "../global-uniforms";
import { MAX_TRANSFORM_STAGES, padTransformStages } from "./transform-stage";
import { Material, ShaderMaterial, Uniform, Matrix3, Color, CustomBlending, Vector2, Vector3, UniformsUtils, NormalBlending, NoBlending, AddEquation, OneFactor, OneMinusSrcColorFactor, OneMinusSrcAlphaFactor, ZeroFactor, DstColorFactor, SrcColorFactor, SrcAlphaFactor, FrontSide, DoubleSide, Texture } from "three";
import type { SupportedBlendingTypes_T, IDecodedParameter, IDecodedSpriteParameter } from "@l2js/engine/contracts/material";
import type { MapData_T } from "@l2js/engine/contracts/texture";
import type DynamicLight from "../../objects/dynamic-light";
import type ColorByte from "../../utils/color-byte";
import type { PawnLight_T } from "../../rendering/components/pawn-light-component";

const LIGHTMAP_HOUR_SCALE = Math.fround(1 / 24);

export const TRANSFORM_CHAIN_SLOTS = new Set(["shDiffuse", "shOpacity", "shSpecular", "shSpecularMask", "shDetail"]);

// Actor.MaxLights - retail enables at most four per actor draw (L2.heine_fountain.trace call 192833)
export const NUM_ACTOR_LIGHTS = 4;
export const MAX_HARDWARE_LIGHTS = 8; // D3DDrv SetPawnLight RVA 0x1c7b2.
const arrEmptyPawnLights: PawnLight_T[] = [];

type SupportedShaderParams_T = "shDiffuse" | "shOpacity" | "shSpecular" | "shSpecularMask" | "shDetail" | "shMaterial2";
type ApplyParams_T = {
    name: SupportedShaderParams_T,
    sprites: Record<string, SpriteParam_T>,
    parameters: IDecodedParameter,
    uniforms: Record<string, THREE.IUniform>,
    defines: Record<string, any>
}

type SpriteParam_T = {
    framerate: number,
    sprites: any[]
}

function getProceduralMaps(uniforms: Record<string, THREE.IUniform>): any[] {
    const maps = new Set<any>();

    for (const uniform of Object.values(uniforms)) {
        const value = (uniform as any)?.value;
        const map = value?.isTexture ? value : value?.map?.texture;
        if (map?.isTexture && map.isUpdatable) maps.add(map);
    }

    return [...maps];
}

function getTriggeredTransforms(uniforms: Record<string, THREE.IUniform>): any[] {
    const transforms: any[] = [];
    for (const name of TRANSFORM_CHAIN_SLOTS) {
        const uniform = uniforms[name];
        if (!uniform || !uniform.value) continue;
        const value = uniform.value;
        if (value.transform?.triggered) transforms.push(value.transform);
        for (const transform of value.innerTransforms || []) if (transform.triggered) transforms.push(transform);
    }
    return transforms;
}

export function applyParameters({ name, parameters, uniforms, defines, sprites }: ApplyParams_T): void {

    let defName;

    switch (name) {
        case "shDiffuse": defName = "DIFFUSE"; break;
        case "shOpacity": defName = "OPACITY"; break;
        case "shSpecular": defName = "SPECULAR"; break;
        case "shSpecularMask": defName = "SPECULAR_MASK"; break;
        case "shDetail": defName = "DETAIL"; break;
        case "shMaterial2": defName = "MATERIAL2"; break;
    }

    defines[`USE_${defName}`] = "";

    const { diffuse, opacity, ...restUniforms } = parameters.uniforms;

    if (diffuse !== undefined) uniforms.diffuse.value.copy(diffuse);
    if (opacity !== undefined) uniforms.opacity.value = opacity;

    Object.assign(uniforms[name].value = {}, restUniforms);
    Object.assign(defines, parameters.defines);
    if (parameters.uniforms.fadeColors) defines[name === "shSpecular" ? "USE_FADE" : `USE_FADE_${defName}`] = "";

    if (parameters.isUsingMap) {
        if ((parameters as IDecodedSpriteParameter).isSprite) {
            sprites[name] = {
                framerate: (parameters as IDecodedSpriteParameter).framerate,
                sprites: (parameters as IDecodedSpriteParameter).sprites,
            } as SpriteParam_T;
        }

        if (parameters.isCubeMap) {
            if (name !== "shDiffuse" && name !== "shSpecular" && name !== "shMaterial2") throw new Error(`Cubemap is unsupported in ${name}.`);

            defines[`USE_CUBE_MAP_${defName}`] = "";
            uniforms[`${name}Cube`] = new Uniform(parameters.uniforms.map.texture);
            uniforms[`${name}CubeTransform`] = new Uniform(parameters.uniforms.cubeTransform || new Matrix3());
            return;
        }

        defines["USE_UV"] = "";
        defines[`USE_MAP_${defName}`] = "";
        uniforms[`${name}Map`] = new Uniform(parameters.uniforms.map.texture);
        uniforms[name].value.mapSize = parameters.uniforms.map.size;

        if (parameters.uvIndex === 1) {
            defines["USE_UV1"] = "";
            defines[`USE_MAP_${defName}_UV1`] = "";
        }

        if (parameters.transformType !== "none") {
            defines["PAN"] = 0;
            defines["ROTATE"] = 1;
            defines["OSCILLATE"] = 2;
            defines["ENVMAP"] = 3;
            defines["ENVMAPWORLD"] = 4;
            defines[`USE_MAP_${defName}_TRANSFORM`] = parameters.transformType.toUpperCase();

            // nested UV transforms for NMoon1
            const innerTransforms = (parameters.uniforms as any).innerTransforms;
            if (innerTransforms?.length > 0 && TRANSFORM_CHAIN_SLOTS.has(name)) {
                defines[`USE_MAP_${defName}_TRANSFORM_CHAIN`] = "";
                uniforms[name].value.innerTransforms = padTransformStages(innerTransforms);
            }
        }
    }
}

export const ALPHA_CORE_REF = new Uniform(0.75);

export function usesAlphaCore(material: THREE.Material) {
    return ALPHA_CORE_REF.value > 0 && material.transparent && material.blending === NormalBlending && material.depthWrite && (material as ShaderMaterial).defines?.USE_ACTOR_VIEW_FADE === undefined;
}

export default class MeshStaticMaterial extends ShaderMaterial {
    public readonly isStaticMeshMaterial = true;
    public sprites: Record<string, SpriteParam_T> = {};
    public arrLightmaps: Texture[] = [];
    protected spriteEntries: [string, SpriteParam_T][] = [];
    protected proceduralMaps: any[] = [];
    protected triggeredTransforms: any[] = [];

    public isUpdatable = false;
    public requiresSorting = false;
    public shadowOpacity: IDecodedParameter = null;
    protected shadowMaterial: MeshStaticMaterial = null;
    protected alphaCore: ShaderMaterial = null;
    protected alphaFringe: ShaderMaterial = null;
    protected alphaVersion = -1;

    // @ts-ignore
    public constructor(info: MeshStaticMaterialParameters_T = { diffuse: null, opacity: null, specular: null, specularMask: null, side: FrontSide, blendingMode: "normal", transparent: false, depthWrite: true, depthTest: true, visible: true }) {
        // const hasMapDiffuse = "mapDiffuse" in parameters && parameters.mapDiffuse !== null && parameters.mapDiffuse !== undefined;
        // const hasMapSpecularMask = "mapSpecularMask" in parameters && parameters.mapSpecularMask !== null && parameters.mapSpecularMask !== undefined;
        // const hasMapOpacity = "mapOpacity" in parameters && parameters.mapOpacity !== null && parameters.mapOpacity !== undefined;
        // const hasAlphaTest = "alphaTest" in parameters && parameters.alphaTest !== null && parameters.alphaTest !== undefined;
        // const hasSide = "side" in parameters && parameters.side !== null && parameters.side !== undefined;
        // const hasDepthWrite = "depthWrite" in parameters && parameters.depthWrite !== null && parameters.depthWrite !== undefined;
        // const hasTransparent = "transparent" in parameters && parameters.transparent !== null && parameters.transparent !== undefined;
        // const hasFadeColors = "fadeColors" in parameters && parameters.fadeColors !== null && parameters.fadeColors !== undefined;
        // const hasVisible = "visible" in parameters && parameters.visible !== null && parameters.visible !== undefined;
        // const hasTransformedTexture = "transformedTexture" in parameters && parameters.transformedTexture !== null && parameters.transformedTexture !== undefined;

        // debugger;

        const sprites = {};

        const defines: Record<string, any> = { USE_FOG: "", MAX_TRANSFORM_STAGES };

        if (info.modulateStaticLighting2X !== false) defines["USE_STATIC_LIGHTING_2X"] = "";
        if (info.modulateSpecular2X === true) defines["USE_MODULATE_SPECULAR_2X"] = "";
        // UniformsLib.lights dropped - NUM_DIR_LIGHTS/NUM_SPOT_LIGHTS/NUM_HEMI_LIGHTS are always
        // 0 here (DynamicLight isn't a THREE.Light), so those ~19 uniforms never compiled in
        const uniforms: Record<string, THREE.IUniform> = appendGlobalUniforms(UniformsUtils.merge([
            {
                alphaTest: new Uniform(1e-3),
                alphaCeil: new Uniform(0),
                diffuse: new Uniform(new Color(0xffffff)),
                // diffuse: new Uniform(new Color(0x787878)),
                opacity: new Uniform(1),
                texModifierColor: new Uniform(new Vector3(1, 1, 1)),
                texModifierAlpha: new Uniform(-1),
                terrainDecorationFadeRange: new Uniform(new Vector2()),
                uv1Transform: new Uniform(new Matrix3()),
                transformSpecular: new Uniform(null),

                lightMap: new Uniform(null),
                lightMapIntensity: new Uniform(info.modulateStaticLighting2X !== false ? 2 : 1),

                shDiffuse: new Uniform(null),
                shOpacity: new Uniform(null),
                shSpecular: new Uniform(null),
                shSpecularCube: new Uniform(null),
                shSpecularMask: new Uniform(null),
                shDetail: new Uniform(null),
                shMaterial2: new Uniform(null),

                ambient: new Uniform({
                    color: new Color(1, 1, 1),
                    brightness: 1
                }),

                directionalAmbient: new Uniform({
                    direction: new Vector3(),
                    color: new Color(1, 1, 1),
                    brightness: 1
                })
            }
        ]));

        function apply(name: SupportedShaderParams_T, parameters: IDecodedParameter) {
            if (!parameters || (name === "shDetail" && !parameters.isUsingMap)) return;

            applyParameters({
                name,
                sprites,
                defines,
                uniforms,
                parameters
            });
        }

        apply("shDiffuse", info.diffuse);
        apply("shOpacity", info.opacity);
        apply("shSpecular", info.specular);
        apply("shSpecularMask", info.specularMask);
        apply("shDetail", info.detail);

        if (info.selfIllumination) defines["USE_SELF_ILLUMINATION"] = "";

        switch (info.blendingMode) {
            case "modulate": defines["USE_MODULATED_FOG"] = ""; break;
            case "alphaModulate":
            case "translucent":
            case "additive":
            case "brighten":
            case "darken":
            case "invisible": defines["USE_ADDITIVE_FOG"] = ""; break;
        }

        if (info.alphaTest !== undefined) uniforms.alphaTest.value = info.alphaTest;

        if (info.opacity || info.alphaTest !== undefined) defines["USE_ALPHATEST"] = "";
        if (info.blendingMode === "masked") {
            if (info.combiner || !info.opacity?.isUsingMap) defines["USE_MASKING"] = ""; // SetShaderMaterial C4 D3DDrv 0x10008cc6: an opacity texture replaces the diffuse alpha
            defines["USE_ALPHATEST"] = "";
        }

        if (info.transparent && !info.opacity) {
            defines["USE_MASKING"] = "";
            defines["USE_ALPHATEST"] = "";
        }

        if (info.combiner) {
            defines["USE_COMBINER"] = "";
            if (info.combiner.maskIsVertexColor) defines["USE_VERTEX_ALPHA_MASK"] = "";
            apply("shMaterial2", info.combiner.material2);
            uniforms["combiner"] = new Uniform({
                combineMode: info.combiner.combineMode,
                invertMask: info.combiner.invertMask,
                alphaFrom1: info.combiner.alphaFrom1 ?? true,
                alphaFrom2: info.combiner.alphaFrom2 ?? true
            });
        }

        // defines["USE_DIRECTIONAL_AMBIENT"] = "";

        // debugger;

        // debugger;

        // if (hasTransformedTexture) {
        //     defines["USE_GLOBAL_TIME"] = "";
        //     defines["USE_MAP_SPECULAR"] = "";
        //     defines["USE_TRANSFORMED_SPECULAR"] = "";

        //     if (parameters.transformedTexture.transformPan)
        //         defines["USE_SPECULAR_PAN"] = "";

        //     if (parameters.transformedTexture.transformRotate)
        //         defines["USE_SPECULAR_ROTATE"] = "";
        // }

        // if (hasMapDiffuse || hasMapSpecularMask || hasMapOpacity) {
        //     if (hasMapDiffuse) defines["USE_MAP_DIFFUSE"] = "";
        //     if (hasMapSpecularMask) {
        //         defines["USE_MAP_SPECULAR_MASK"] = "";

        //         if (hasFadeColors) {
        //             defines["USE_FADE"] = "";
        //             defines["USE_GLOBAL_TIME"] = "";
        //         }
        //     }

        //     if (hasMapOpacity) {
        //         // uniforms.diffuse.value.setHex(0xff00ff);
        //         defines["USE_MAP_OPACITY"] = "";
        //         defines["USE_ALPHATEST"] = "";
        //     }

        //     defines["USE_UV"] = "";
        // }

        // debugger

        // console.log(info);


        super({
            vertexShader: VERTEX_SHADER,
            fragmentShader: FRAGMENT_SHADER,
            defines,
            uniforms,
            side: info.side,
            transparent: info.transparent,
            depthWrite: true,
            depthTest: true,
            visible: info.visible,
            // lights:true would write into uniforms.ambientLightColor/directionalLights/etc,
            // which no longer exist now that UniformsLib.lights isn't merged in above
            lights: false,
            wireframe: false
        });

        (this.defaultAttributeValues as any).vertexAlpha = [1];
        (this.defaultAttributeValues as any).sectorFade = [1];
        this.sprites = sprites;
        this.shadowOpacity = info.shadowOpacity || null;
        this.spriteEntries = Object.entries(sprites);

        // procedural maps (water) drive their own animation through update()
        this.proceduralMaps = getProceduralMaps(uniforms);
        this.triggeredTransforms = getTriggeredTransforms(uniforms);

        this.isUpdatable = this.spriteEntries.length > 0 || this.proceduralMaps.length > 0 || this.triggeredTransforms.length > 0;

        if (info.opacity) this.transparent = true;

        switch (info.blendingMode) {
            case "normal":
                this.blending = NormalBlending;
                if (info.opacity) this.depthWrite = info.depthWrite;
                break;
            case "masked":
                // UE2 OB_Masked: opaque rendering (ONE,ZERO) + alpha test, no blending - AlphaRef=127 (~0.498), ZWrite=1
                this.blending = NormalBlending;
                this.transparent = false;
                uniforms.alphaTest.value = 127 / 255;
                break;
            case "brighten":
                // UE2 FB_Brighten: SRC_ALPHA, ONE (alpha-weighted additive)
                this.blending = CustomBlending;
                this.blendSrc = SrcAlphaFactor;
                this.blendDst = OneFactor;
                this.transparent = true;
                this.depthWrite = false;
                break;
            case "translucent":
                // UE2 FB_Translucent: ONE, INVSRCCOLOR (screen blend)
                this.blending = CustomBlending;
                this.blendSrc = OneFactor;
                this.blendDst = OneMinusSrcColorFactor;
                this.transparent = true;
                this.depthWrite = false;
                break;
            case "additive":
                this.blending = CustomBlending;
                this.blendSrc = OneFactor;
                this.blendDst = OneFactor;
                this.transparent = true;
                this.depthWrite = false;
                break;
            case "modulate":
                this.blending = CustomBlending;
                this.blendSrc = DstColorFactor;
                this.blendDst = SrcColorFactor;
                this.transparent = true;
                this.depthWrite = false;
                break;
            case "alphaModulate":
                // UE2 FB_AlphaModulate_MightNotFogCorrectly: ONE, INVSRCALPHA (D3DMaterialState.cpp line 310-316)
                this.blending = CustomBlending;
                this.blendSrc = OneFactor;
                this.blendDst = OneMinusSrcAlphaFactor;
                this.transparent = true;
                this.depthWrite = false;
                break;
            case "invisible":
                // UE2 FB_Invisible: ZERO, ONE (D3DMaterialState.cpp line 345-350)
                this.blending = CustomBlending;
                this.blendSrc = ZeroFactor;
                this.blendDst = OneFactor;
                this.transparent = true;
                this.depthWrite = false;
                break;
            case "darken":
                this.blending = CustomBlending;
                this.blendSrc = ZeroFactor;
                this.blendDst = OneMinusSrcColorFactor;
                this.blendSrcAlpha = ZeroFactor;
                this.blendDstAlpha = OneFactor;
                this.transparent = true;
                this.depthWrite = false;
                break;
            default: console.warn("Unknown blending mode:", info.blendingMode); break;
        }

        // ApplyFinalBlend runs for ZWrite per D3DMaterialState
        if (info.modifyFramebufferBlending) this.depthWrite = info.depthWrite;

        // Projector leaves bProjectOnAlpha False, so alpha-blended surfaces - ocean, glass - take no decal
        if (this.transparent) this.defines["NO_SHADOW_RECEIVE"] = "";
    }

    public setLightmap(lightmaps: MapData_T[]) {
        this.arrLightmaps = lightmaps.map(lightmap => lightmap.texture);
        const lightmap = lightmaps[0];
        this.uniforms.lightMap.value = lightmap.texture;

        if (lightmap.texture) this.defines.USE_LIGHTMAP = "";
        else delete this.defines.USE_LIGHTMAP;

        this.needsUpdate = true;

        return this;
    }

    public updateLightmap(time: number) {
        if (!this.arrLightmaps.length) return;

        // BSP draw 0x8fb824..0x8fb840 truncates hour * count * float(1/24), then takes the remainder.
        const index = Math.trunc(time * this.arrLightmaps.length * LIGHTMAP_HOUR_SCALE) % this.arrLightmaps.length;
        this.uniforms.lightMap.value = this.arrLightmaps[index];
    }

    public disableDirectionalAmbient() {
        delete this.defines.USE_DIRECTIONAL_AMBIENT;

        this.needsUpdate = true;

        return this;
    }

    public enableAmbient({ vector, brightness }: AmbientLighting_T) {
        const u = this.uniforms.ambient.value;

        u.color.copy(vector);
        u.brightness = brightness / 5;

        this.defines["USE_AMBIENT"] = "";

        this.needsUpdate = true;

        return this;
    }

    public enableDirectionalAmbient({ vector, direction, brightness }: DirectionalAmbientLighting_T) {
        const u = this.uniforms.directionalAmbient.value;

        u.color.copy(vector);
        u.direction.copy(direction);
        u.brightness = brightness;

        this.defines["USE_DIRECTIONAL_AMBIENT"] = "";

        this.needsUpdate = true;

        return this;
    }

    public setInstanced() {
        this.defines["USE_INSTANCED_ATTRIBUTES"] = "";

        this.needsUpdate = true;

        return this;
    }

    public setTerrainDecoration() {
        this.defines["USE_TERRAIN_DECORATION_FADE"] = "";
        (this.defaultAttributeValues as any).decorationWind = [0, 0, 0, 0];
        this.uniforms.terrainDecorationDistanceRange = new Uniform(new Vector2(0, Infinity));
        this.uniforms.decorationWindState = new Uniform(null);
        this.uniforms.decorationWindOnGpu = new Uniform(false);
        this.transparent = true;
        this.depthWrite = false;

        this.needsUpdate = true;

        return this;
    }

    public setSway() {
        this.defines["USE_SWAY"] = "";

        if (this.transparent && this.blending === NormalBlending) this.depthWrite = true;

        this.needsUpdate = true;

        return this;
    }

    public setLit() {
        this.defines["USE_LIT_ATTRIBUTES"] = "";
        this.defines["USE_RANGE_FADE"] = "";
        (this.defaultAttributeValues as any).hardwareSun = [0];
        (this.defaultAttributeValues as any).actorRangeIgnored = [1];

        this.needsUpdate = true;

        return this;
    }

    public createHighlightMaterial(): ShaderMaterial {
        // Engine.dll 0x1063b330: lit solid(200,200,200,64), FB_AlphaBlend, ZTest, no ZWrite, two-sided.
        const defines = { ...this.defines };
        delete defines.USE_ADDITIVE_FOG;
        delete defines.USE_MODULATED_FOG;

        const material = new ShaderMaterial({ vertexShader: this.vertexShader, fragmentShader: HIGHLIGHT_SHADER, defines, uniforms: this.uniforms, transparent: true, depthTest: true, depthWrite: false, side: DoubleSide });
        material.defaultAttributeValues = this.defaultAttributeValues;
        material.forceSinglePass = true;
        return material;
    }

    public setExtendedBoneInfluences() {
        this.defines["USE_EXTENDED_BONE_INFLUENCES"] = "";

        this.needsUpdate = true;

        return this;
    }

    // per-vertex hardware lighting instead of a baked stream: EnableLighting(1,0,1) (UnSkeletalMesh.cpp line 4908)
    public setActorLit() {
        this.uniforms.actorAmbient = new Uniform(new Color(0, 0, 0));
        this.uniforms.actorScaledGlow = new Uniform(1);
        this.uniforms.numActorLights = new Uniform(0);
        this.uniforms.actorLights = new Uniform(Array.from({ length: MAX_HARDWARE_LIGHTS }, () => ({
            position: new Vector3(),
            direction: new Vector3(),
            color: new Color(0, 0, 0),
            radius: 0,
            cone: 0,
            effect: 0,
            isHardwareLight: false,
            attenuation: new Vector2()
        })));
        this.uniforms.actorLightPositions = new Uniform(new Float32Array(MAX_HARDWARE_LIGHTS * 3));
        this.uniforms.actorLightDirections = new Uniform(new Float32Array(MAX_HARDWARE_LIGHTS * 3));
        this.uniforms.actorLightColors = new Uniform(new Float32Array(MAX_HARDWARE_LIGHTS * 3));
        this.uniforms.actorLightParameters = new Uniform(new Float32Array(MAX_HARDWARE_LIGHTS * 4));
        this.uniforms.actorLightAttenuations = new Uniform(new Float32Array(MAX_HARDWARE_LIGHTS * 2));

        this.defines["USE_ACTOR_LIGHTS"] = "";
        this.defines["NUM_ACTOR_LIGHTS"] = MAX_HARDWARE_LIGHTS;

        this.needsUpdate = true;

        return this;
    }

    public setUnlit() {
        delete this.defines["USE_AMBIENT"];
        delete this.defines["USE_LIGHTMAP"];
        this.needsUpdate = true;
        return this;
    }

    public updateActorLighting(ambient: ColorByte, scaledGlow: number, lights: readonly DynamicLight[], pawnLights: readonly PawnLight_T[] = arrEmptyPawnLights, center: Vector3 = null, radius: number = 0) {
        const uniforms = this.uniforms;
        const entries = uniforms.actorLights.value;
        const count = Math.min(lights.length, entries.length);
        const pawnCount = Math.min(pawnLights.length, entries.length - count);

        ambient.toFloats(uniforms.actorAmbient.value);
        uniforms.actorScaledGlow.value = scaledGlow;
        uniforms.numActorLights.value = count + pawnCount;

        for (let i = 0; i < count; i++) {
            const light = lights[i];
            const entry = entries[i];

            entry.position.copy(light.lightPosition);
            entry.direction.copy(light.lightDirection);
            light.color.toFloats(entry.color);
            entry.radius = light.lightRadius;
            entry.cone = light.cone;
            entry.effect = light.lightEffect;
            entry.isHardwareLight = !!center;

            if (center) light.getHardwareLight(center, radius, entry, false);
        }

        for (let i = 0; i < pawnCount; i++) {
            const light = pawnLights[i];
            const entry = entries[count + i];

            entry.position.copy(light.position);
            entry.direction.copy(light.direction);
            entry.cone = light.cone;
            entry.color.copy(light.color);
            entry.radius = light.radius;
            entry.effect = 0;
            entry.isHardwareLight = true;
            entry.attenuation.copy(light.attenuation);
        }

        this.packActorLights();
    }

    protected packActorLights(): void { // flat arrays upload in five calls, a struct array costs a setter per field per light
        const uniforms = this.uniforms, entries = uniforms.actorLights.value;
        const positions = uniforms.actorLightPositions.value, directions = uniforms.actorLightDirections.value, colors = uniforms.actorLightColors.value;
        const parameters = uniforms.actorLightParameters.value, attenuations = uniforms.actorLightAttenuations.value;

        for (let i = 0, count = uniforms.numActorLights.value; i < count; i++) {
            const entry = entries[i];

            positions[i * 3] = entry.position.x; positions[i * 3 + 1] = entry.position.y; positions[i * 3 + 2] = entry.position.z;
            directions[i * 3] = entry.direction.x; directions[i * 3 + 1] = entry.direction.y; directions[i * 3 + 2] = entry.direction.z;
            colors[i * 3] = entry.color.r; colors[i * 3 + 1] = entry.color.g; colors[i * 3 + 2] = entry.color.b;
            parameters[i * 4] = entry.radius;
            parameters[i * 4 + 1] = entry.cone;
            parameters[i * 4 + 2] = entry.effect;
            parameters[i * 4 + 3] = entry.isHardwareLight ? 1 : 0;
            attenuations[i * 2] = entry.attenuation.x; attenuations[i * 2 + 1] = entry.attenuation.y;
        }
    }

    public updateHardwareLighting(ambient: ColorByte, lights: readonly DynamicLight[], center: Vector3, radius: number) {
        const uniforms = this.uniforms;
        const entries = uniforms.actorLights.value;
        const count = Math.min(lights.length, entries.length);

        ambient.toFloats(uniforms.actorAmbient.value);
        uniforms.actorScaledGlow.value = 1;
        uniforms.numActorLights.value = count;

        for (let i = 0; i < count; i++) {
            const light = lights[i];
            const entry = entries[i];

            entry.position.copy(light.lightPosition);
            entry.direction.copy(light.lightDirection);
            entry.radius = light.lightRadius;
            entry.effect = light.lightEffect;
            light.getHardwareLight(center, radius, entry);
            entry.isHardwareLight = true;
        }

        this.packActorLights();
    }

    public getShadowMaterial(): MeshStaticMaterial {
        if (!this.shadowOpacity) return null;
        if (this.shadowMaterial) {
            this.shadowMaterial.update(this.uniforms.globalTimeSeconds.value);
            return this.shadowMaterial;
        }

        const material = this.shadowMaterial = new MeshStaticMaterial({ diffuse: null, opacity: this.shadowOpacity, specular: null, specularMask: null, side: FrontSide, blendingMode: "normal", transparent: true, depthWrite: false, depthTest: true, visible: true });

        // FShadowBitmapRenderInterface::SetMaterial 0x93df70; trace7333994 uses SRCALPHA for color and alpha.
        material.defines.USE_SHADOW_SILHOUETTE = "";
        material.blending = CustomBlending;
        material.blendSrc = material.blendSrcAlpha = SrcAlphaFactor;
        material.blendDst = material.blendDstAlpha = OneMinusSrcAlphaFactor;
        material.update(this.uniforms.globalTimeSeconds.value);
        return material;
    }

    public createActorViewMaterial(batched: boolean): MeshStaticMaterial {
        const material = this.clone();
        const opaque = this.blending === NoBlending || this.blending === NormalBlending && !this.transparent ||
            this.blending === CustomBlending && this.blendSrc === OneFactor && this.blendDst === ZeroFactor;

        material.uniforms = { ...this.uniforms, texModifierAlpha: new Uniform(-1) };
        material.proceduralMaps = this.proceduralMaps;
        material.triggeredTransforms = this.triggeredTransforms;
        material.defaultAttributeValues = { ...this.defaultAttributeValues };
        material.onBeforeCompile = this.onBeforeCompile;
        material.customProgramCacheKey = this.customProgramCacheKey;
        material.defines.USE_ACTOR_VIEW_FADE = "";

        if (batched) {
            material.defines.USE_ACTOR_VIEW_ATTRIBUTE = "";
            (material.defaultAttributeValues as any).actorViewAlpha = [1];
        }

        if (opaque) { // C3 D3DDrv.dll 0x1000a380..0x1000a3e9
            material.defines.USE_ACTOR_VIEW_OPAQUE = "";
            material.transparent = true;
            material.blending = CustomBlending;
            material.blendEquation = material.blendEquationAlpha = AddEquation;
            material.blendSrc = material.premultipliedAlpha ? OneFactor : SrcAlphaFactor;
            material.blendDst = material.blendDstAlpha = OneMinusSrcAlphaFactor;
            material.blendSrcAlpha = OneFactor;
        }

        return material;
    }

    protected createAlphaPass(uniforms: Record<string, THREE.IUniform>): ShaderMaterial {
        const material = new ShaderMaterial({ vertexShader: this.vertexShader, fragmentShader: this.fragmentShader, defines: this.defines, uniforms: Object.assign(Object.create(this.uniforms), uniforms) });

        Material.prototype.copy.call(material, this);
        material.defaultAttributeValues = this.defaultAttributeValues;
        (material as any).isStaticMeshMaterial = true;

        return material;
    }

    public setSpecularPass() { // D3DDrv.dll SetShaderMaterial 0x1000929d adds the specular in its own ONE/SRCALPHA, ONE pass
        this.defines.USE_SPECULAR_PASS = "";
        this.premultipliedAlpha = true;
    }

    protected updateAlphaPasses() {
        if (this.alphaVersion === this.version) return;
        if (this.alphaCore) {
            this.alphaCore.dispose();
            this.alphaFringe.dispose();
        }

        this.alphaCore = this.createAlphaPass({ alphaTest: new Uniform(0) });
        this.alphaCore.blending = CustomBlending;
        this.alphaCore.blendSrc = this.alphaCore.blendSrcAlpha = OneFactor;
        this.alphaCore.blendDst = ZeroFactor;
        this.alphaCore.blendDstAlpha = OneMinusSrcAlphaFactor;
        this.alphaCore.depthWrite = true;
        if ("USE_SPECULAR_PASS" in this.defines) this.alphaCore.defines = { ...this.alphaCore.defines, USE_ALPHA_CORE: "" };

        this.alphaFringe = this.createAlphaPass({ alphaCeil: ALPHA_CORE_REF });
        this.alphaFringe.depthWrite = false;

        this.alphaVersion = this.version;
    }

    public getAlphaCore() {
        this.updateAlphaPasses();
        this.alphaCore.uniforms.alphaTest.value = Math.max(this.uniforms.alphaTest.value, ALPHA_CORE_REF.value);

        return this.alphaCore;
    }

    public getAlphaFringe() {
        this.updateAlphaPasses();
        return this.alphaFringe;
    }

    public dispose(): void {
        if (this.shadowMaterial) this.shadowMaterial.dispose();
        if (this.alphaCore) {
            this.alphaCore.dispose();
            this.alphaFringe.dispose();
        }
        super.dispose();
    }

    public copy(source: this): this {
        const copySource = Object.create(source) as this;
        const uniforms = getLocalUniforms(source.uniforms);
        const proceduralUniforms: Record<string, THREE.IUniform> = {};
        const compressedCubeUniforms: Record<string, THREE.IUniform> = {};

        for (const [name, uniform] of Object.entries(uniforms)) {
            const texture = uniform.value as any;
            if (!texture?.isTexture) continue;
            if (texture.isUpdatable) proceduralUniforms[name] = uniform;
            else if (texture.isCompressedCubeTexture) compressedCubeUniforms[name] = { ...uniform };
            else continue;
            delete uniforms[name];
        }

        copySource.uniforms = uniforms;

        super.copy(copySource);
        Object.assign(this.uniforms, proceduralUniforms, compressedCubeUniforms);
        appendGlobalUniforms(this.uniforms);

        for (const [name, uniform] of Object.entries(this.uniforms))
            if (this.uniforms[`${name}Map`] && !proceduralUniforms[`${name}Map`]) this.uniforms[`${name}Map`].value = uniform.value.map.texture;

        this.sprites = source.sprites;
        this.arrLightmaps = source.arrLightmaps;
        this.spriteEntries = source.spriteEntries;
        this.proceduralMaps = getProceduralMaps(this.uniforms);
        this.triggeredTransforms = getTriggeredTransforms(this.uniforms);
        this.isUpdatable = source.isUpdatable;
        this.requiresSorting = source.requiresSorting;
        this.shadowOpacity = source.shadowOpacity;
        if (this.shadowMaterial) this.shadowMaterial.dispose();
        this.shadowMaterial = null;
        this.alphaVersion = -1;

        return this;
    }

    public update(time: number) {
        if (!this.isUpdatable) return;

        for (const map of this.proceduralMaps)
            map.update(time);

        for (const transform of this.triggeredTransforms)
            transform.timeSeconds = transform.triggered.getTimeSeconds(this.uniforms.levelTimeSeconds.value);

        for (let i = 0; i < this.spriteEntries.length; i++) {
            const [k, { sprites, framerate }] = this.spriteEntries[i];
            const frameCount = sprites.length;

            if (frameCount <= 1) continue;

            const uniform = this.uniforms[k];
            const activeFrameIndex = Math.floor(time / framerate) % frameCount;
            const activeFrame = sprites[activeFrameIndex];

            uniform.value.map = activeFrame;
            uniform.value.mapSize = activeFrame.size;
            this.uniforms[`${k}Map`].value = activeFrame.texture;
        }
    }
}

type BaseLighting_T = {
    vector: THREE.Color,
    brightness: number
};

type AmbientLighting_T = BaseLighting_T;
type DirectionalAmbientLighting_T = BaseLighting_T & { direction: THREE.Vector3 };

type MeshStaticMaterialParameters_T = {
    diffuse: IDecodedParameter,
    opacity: IDecodedParameter,
    shadowOpacity?: IDecodedParameter,
    specular: IDecodedParameter,
    specularMask: IDecodedParameter,
    detail?: IDecodedParameter,
    side: THREE.Side,
    blendingMode: SupportedBlendingTypes_T,
    transparent: boolean,
    alphaTest?: number,
    depthWrite: boolean,
    depthTest: boolean,
    modifyFramebufferBlending?: boolean,
    visible: boolean,
    modulateStaticLighting2X?: boolean,
    modulateSpecular2X?: boolean,
    selfIllumination?: boolean,
    combiner?: {
        combineMode: number,
        maskIsVertexColor?: boolean,
        material1: IDecodedParameter,
        material2: IDecodedParameter,
        invertMask: boolean,
        alphaFrom1: boolean,
        alphaFrom2: boolean
    }
};
