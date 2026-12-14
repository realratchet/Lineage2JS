#if defined(USE_WORLD_SKILL_LIGHTS) && !defined(USE_ACTOR_LIGHTS) && !defined(USE_PROJECTOR_RECEIVER) && (defined(USE_LIGHTMAP) || defined(USE_LIT_ATTRIBUTES) || defined(USE_INSTANCED_ATTRIBUTES) || defined(USE_AMBIENT))
#define USE_SKILL_LIGHTS
#endif
uniform vec3 diffuse;
#ifdef USE_TEX_MODIFIER
uniform vec3 texModifierColor;
#else
const vec3 texModifierColor = vec3(1.0);
#endif
#if defined(USE_TEX_MODIFIER) || (defined(USE_ACTOR_VIEW_FADE) && !defined(USE_ACTOR_VIEW_ATTRIBUTE))
uniform float texModifierAlpha;
#else
const float texModifierAlpha = -1.0;
#endif
#ifdef USE_ACTOR_VIEW_ATTRIBUTE
flat varying float vActorViewAlpha;
#endif
uniform float opacity;
#ifdef USE_PAWN_MATERIALS
    #ifdef USE_PAWN_CROWD
        flat varying vec4 vPawnColor;
        flat varying vec4 vPawnMaps;
        flat varying vec4 vPawnParameters;
        flat varying vec4 vPawnFlags;
        flat varying vec3 vPawnTexModifierColor;
    #else
        flat varying int vPawnPart;
    #endif
    varying vec2 vPawnSpecularUv;
    varying vec2 vPawnWorldSpecularUv;
    struct PawnMaterialData {
        vec4 color;
        vec4 maps;
        vec4 parameters;
        int operation;
        int envMode;
        bool visible;
    };
    #ifndef USE_PAWN_CROWD
        uniform vec4 pawnMaterialData[NUM_PAWN_PARTS * 4];
    #endif
    uniform bool pawnSilhouette;
#endif
#ifdef USE_TERRAIN_DECORATION_FADE
    varying float vTerrainDecorationDistance;
    uniform vec2 terrainDecorationDistanceRange;
    varying float vTerrainDecorationFade;
#endif
#ifndef FLAT_SHADED
    varying vec3 vNormal;
#endif
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#ifdef USE_UV
    varying vec2 vUv;
#endif

// Three reserves USE_UV2 for its third UV set.
#if defined(USE_LIGHTMAP) || defined(USE_AOMAP) || defined(USE_UV1)
    varying vec2 vUv2;
#endif

// #include <map_pars_fragment>
// #include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#ifdef USE_ALPHATEST
    uniform float alphaCeil;
#endif
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <cube_uv_reflection_fragment>
#include <fog_pars_fragment>
#include <fog_info>
// #include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>

#if defined(USE_FADE) || defined(USE_FADE_MATERIAL2) || defined(USE_FADE_DIFFUSE)
    struct FadeData {
        vec3 color1;
        vec3 color2;
        float period;
        float phase;
        int fadeType;
    };
#endif

#ifdef USE_CUBE_MAP_DIFFUSE
    uniform samplerCube shDiffuseCube;
    uniform mat3 shDiffuseCubeTransform;
#endif

#ifdef USE_CUBE_MAP_SPECULAR
    uniform samplerCube shSpecularCube;
    uniform mat3 shSpecularCubeTransform;
#endif

#ifdef USE_CUBE_MAP_MATERIAL2
    uniform samplerCube shMaterial2Cube;
    uniform mat3 shMaterial2CubeTransform;
#endif

#if defined(USE_UV) && (defined(USE_MAP_DIFFUSE) || defined(USE_MAP_OPACITY) || defined(USE_MAP_SPECULAR) || defined(USE_MAP_SPECULAR_MASK) || defined(USE_MAP_MATERIAL2) || defined(USE_MAP_DETAIL))
    uniform sampler2D shDiffuseMap;
    uniform sampler2D shOpacityMap;
    uniform sampler2D shSpecularMap;
    uniform sampler2D shSpecularMaskMap;
    uniform sampler2D shDetailMap;
    uniform sampler2D shMaterial2Map;


    struct TransformStage {
        int type; // PAN/ROTATE/OSCILLATE
        mat3 matrix;
        vec2 rate; // pan
        vec3 rotation; // rotate
        int rotationType; // rotate - TR_Fixed/Rotating/Oscillating (0/1/2)
        vec3 oscillationRate; // rotate
        vec3 oscillationAmplitude; // rotate
        vec3 oscillationPhase; // rotate
        float rateU, rateV; // oscillate
        float phaseU, phaseV; // oscillate
        float amplitudeU, amplitudeV; // oscillate
        int typeU, typeV; // oscillate
        bool useLocalTime;
        float timeSeconds;
        float offsetU, offsetV; // rotate + oscillate
    };
#endif

#ifdef USE_DETAIL
    #if defined(USE_UV) && defined(USE_MAP_DETAIL)
        #ifdef USE_MAP_DETAIL_TRANSFORM
            varying vec2 vUvTransformedDetail;

            struct TransformDetailData {
                mat3 matrix;
                #if USE_MAP_DETAIL_TRANSFORM == PAN
                    vec2 rate;
                #elif USE_MAP_DETAIL_TRANSFORM == ROTATE
                    vec3 rotation;
                    float offsetU;
                    float offsetV;
                    int type;
                    vec3 oscillationRate;
                    vec3 oscillationAmplitude;
                    vec3 oscillationPhase;
                #elif USE_MAP_DETAIL_TRANSFORM == OSCILLATE
                    float rateU;
                    float rateV;
                    float phaseU;
                    float phaseV;
                    float amplitudeU;
                    float amplitudeV;
                    int typeU;
                    int typeV;
                    bool useLocalTime;
                    float timeSeconds;
                    float offsetU;
                    float offsetV;
                #endif
            };
        #endif

        struct DetailData {
            vec2 mapSize;
            float scale;
            #ifdef USE_MAP_DETAIL_TRANSFORM
                #if USE_MAP_DETAIL_TRANSFORM != ENVMAP && USE_MAP_DETAIL_TRANSFORM != ENVMAPWORLD
                    TransformDetailData transform;
                    #ifdef USE_MAP_DETAIL_TRANSFORM_CHAIN
                        TransformStage innerTransforms[MAX_TRANSFORM_STAGES];
                        int numInnerTransforms;
                    #endif
                #endif
            #endif
        };

        uniform DetailData shDetail;

        #ifdef USE_MAP_DETAIL_TRANSFORM
            #if defined(USE_MAP_DETAIL_TRANSFORM)
                #define UV_DETAIL vUvTransformedDetail
            #endif
        #elif defined(USE_MAP_DETAIL_UV1)
            #define UV_DETAIL vUv2
        #else
            #define UV_DETAIL vUv
        #endif
    #endif
#endif

#ifdef USE_DIFFUSE
    #if (defined(USE_UV) && defined(USE_MAP_DIFFUSE)) || defined(USE_FADE_DIFFUSE)
        #ifdef USE_MAP_DIFFUSE_TRANSFORM
            varying vec2 vUvTransformedDiffuse;
            
            struct TransformDiffuseData {
                mat3 matrix;
                #if USE_MAP_DIFFUSE_TRANSFORM == PAN
                    vec2 rate;
                #elif USE_MAP_DIFFUSE_TRANSFORM == ROTATE
                    vec3 rotation;
                    float offsetU;
                    float offsetV;
                    int type;
                    vec3 oscillationRate;
                    vec3 oscillationAmplitude;
                    vec3 oscillationPhase;
                #elif USE_MAP_DIFFUSE_TRANSFORM == OSCILLATE
                    float rateU;
                    float rateV;
                    float phaseU;
                    float phaseV;
                    float amplitudeU;
                    float amplitudeV;
                    int typeU;
                    int typeV;
                    bool useLocalTime;
                    float timeSeconds;
                    float offsetU;
                    float offsetV;
                #endif
            };
        #endif

        struct DiffuseData {
            #ifdef USE_FADE_DIFFUSE
                FadeData fadeColors;
            #endif
            #ifdef USE_MAP_DIFFUSE
                vec2 mapSize;

                #if defined(USE_MAP_DIFFUSE_TRANSFORM) && USE_MAP_DIFFUSE_TRANSFORM != ENVMAP && USE_MAP_DIFFUSE_TRANSFORM != ENVMAPWORLD
                TransformDiffuseData transform;

                #ifdef USE_MAP_DIFFUSE_TRANSFORM_CHAIN
                    TransformStage innerTransforms[MAX_TRANSFORM_STAGES];
                    int numInnerTransforms;
                #endif
                #endif
            #endif
        };

        uniform DiffuseData shDiffuse;
    #endif

    #ifdef USE_UV
        #if defined(USE_MAP_DIFFUSE) && defined(USE_MAP_DIFFUSE_TRANSFORM)
            #define UV_DIFFUSE vUvTransformedDiffuse
        #elif defined(USE_MAP_DIFFUSE_UV1)
            #define UV_DIFFUSE vUv2
        #else
            #define UV_DIFFUSE vUv
        #endif
    #endif
#endif

#ifdef USE_OPACITY
    #if defined(USE_MAP_OPACITY)
        #ifdef USE_MAP_OPACITY_TRANSFORM
            varying vec2 vUvTransformedOpacity;
            
            struct TransformOpacityData {
                mat3 matrix;
                #if USE_MAP_OPACITY_TRANSFORM == PAN
                    vec2 rate;
                #elif USE_MAP_OPACITY_TRANSFORM == ROTATE
                    vec3 rotation;
                    float offsetU;
                    float offsetV;
                    int type;
                    vec3 oscillationRate;
                    vec3 oscillationAmplitude;
                    vec3 oscillationPhase;
                #elif USE_MAP_OPACITY_TRANSFORM == OSCILLATE
                    float rateU;
                    float rateV;
                    float phaseU;
                    float phaseV;
                    float amplitudeU;
                    float amplitudeV;
                    int typeU;
                    int typeV;
                    bool useLocalTime;
                    float timeSeconds;
                    float offsetU;
                    float offsetV;
                #endif
            };
        #endif


        struct OpacityData {
            #ifdef USE_MAP_OPACITY
                vec2 mapSize;
            #endif
            #if defined(USE_MAP_OPACITY_TRANSFORM) && USE_MAP_OPACITY_TRANSFORM != ENVMAP && USE_MAP_OPACITY_TRANSFORM != ENVMAPWORLD
                TransformOpacityData transform;

                #ifdef USE_MAP_OPACITY_TRANSFORM_CHAIN
                    TransformStage innerTransforms[MAX_TRANSFORM_STAGES];
                    int numInnerTransforms;
                #endif
            #endif
        };

        uniform OpacityData shOpacity;
    #endif

    #ifdef USE_UV
        #if defined(USE_MAP_OPACITY) && defined(USE_MAP_OPACITY_TRANSFORM)
            #define UV_OPACITY vUvTransformedOpacity
        #elif defined(USE_MAP_OPACITY_UV1)
            #define UV_OPACITY vUv2
        #else
            #define UV_OPACITY vUv
        #endif
    #endif
#endif

#ifdef USE_SPECULAR
    #if defined(USE_MAP_SPECULAR) || defined(USE_FADE)

        #ifdef USE_MAP_SPECULAR_TRANSFORM
            varying vec2 vUvTransformedSpecular;
            
            struct TransformSpecularData {
                mat3 matrix;
                #if USE_MAP_SPECULAR_TRANSFORM == PAN
                    vec2 rate;
                #elif USE_MAP_SPECULAR_TRANSFORM == ROTATE
                    vec3 rotation;
                    float offsetU;
                    float offsetV;
                    int type;
                    vec3 oscillationRate;
                    vec3 oscillationAmplitude;
                    vec3 oscillationPhase;
                #elif USE_MAP_SPECULAR_TRANSFORM == OSCILLATE
                    float rateU;
                    float rateV;
                    float phaseU;
                    float phaseV;
                    float amplitudeU;
                    float amplitudeV;
                    int typeU;
                    int typeV;
                    bool useLocalTime;
                    float timeSeconds;
                    float offsetU;
                    float offsetV;
                #endif
            };
        #endif

        struct SpecularData {
            #ifdef USE_FADE
                FadeData fadeColors;
            #endif

            #ifdef USE_MAP_SPECULAR
                vec2 mapSize;
            #endif

            #if defined(USE_MAP_SPECULAR_TRANSFORM) && USE_MAP_SPECULAR_TRANSFORM != ENVMAP && USE_MAP_SPECULAR_TRANSFORM != ENVMAPWORLD
                TransformSpecularData transform;

                #ifdef USE_MAP_SPECULAR_TRANSFORM_CHAIN
                    TransformStage innerTransforms[MAX_TRANSFORM_STAGES];
                    int numInnerTransforms;
                #endif
            #endif
        };

        uniform SpecularData shSpecular;
    #endif

    #ifdef USE_UV
        #if defined(USE_MAP_SPECULAR) && defined(USE_MAP_SPECULAR_TRANSFORM)
            #define UV_SPECULAR vUvTransformedSpecular
        #elif defined(USE_MAP_SPECULAR_UV1)
            #define UV_SPECULAR vUv2
        #else
            #define UV_SPECULAR vUv
        #endif
    #endif
#endif

#ifdef USE_SPECULAR_MASK
    #if defined(USE_MAP_SPECULAR_MASK)

        #ifdef USE_MAP_SPECULAR_MASK_TRANSFORM
            varying vec2 vUvTransformedSpecularMask;
            
            struct TransformSpecularMaskData {
                mat3 matrix;
                #if USE_MAP_SPECULAR_MASK_TRANSFORM == PAN
                    vec2 rate;
                #elif USE_MAP_SPECULAR_MASK_TRANSFORM == ROTATE
                    vec3 rotation;
                    float offsetU;
                    float offsetV;
                    int type;
                    vec3 oscillationRate;
                    vec3 oscillationAmplitude;
                    vec3 oscillationPhase;
                #elif USE_MAP_SPECULAR_MASK_TRANSFORM == OSCILLATE
                    float rateU;
                    float rateV;
                    float phaseU;
                    float phaseV;
                    float amplitudeU;
                    float amplitudeV;
                    int typeU;
                    int typeV;
                    bool useLocalTime;
                    float timeSeconds;
                    float offsetU;
                    float offsetV;
                #endif
            };
        #endif

        struct SpecularMaskData {
            #ifdef USE_MAP_SPECULAR_MASK
                vec2 mapSize;
            #endif
            #if defined(USE_MAP_SPECULAR_MASK_TRANSFORM) && USE_MAP_SPECULAR_MASK_TRANSFORM != ENVMAP && USE_MAP_SPECULAR_MASK_TRANSFORM != ENVMAPWORLD
                TransformSpecularMaskData transform;

                #ifdef USE_MAP_SPECULAR_MASK_TRANSFORM_CHAIN
                    TransformStage innerTransforms[MAX_TRANSFORM_STAGES];
                    int numInnerTransforms;
                #endif
            #endif
        };

        uniform SpecularMaskData shSpecularMask;
    #endif

    #ifdef USE_UV
        #if defined(USE_MAP_SPECULAR_MASK) && defined(USE_MAP_SPECULAR_MASK_TRANSFORM)
            #define UV_SPECULAR_MASK vUvTransformedSpecularMask
        #elif defined(USE_MAP_SPECULAR_MASK_UV1)
            #define UV_SPECULAR_MASK vUv2
        #else
            #define UV_SPECULAR_MASK vUv
        #endif
    #endif
#endif

#ifdef USE_MATERIAL2
    #if (defined(USE_UV) && defined(USE_MAP_MATERIAL2)) || defined(USE_FADE_MATERIAL2)
        #ifdef USE_MAP_MATERIAL2_TRANSFORM
            varying vec2 vUvTransformedMaterial2;
            
            struct TransformMaterial2Data {
                mat3 matrix;
                #if USE_MAP_MATERIAL2_TRANSFORM == PAN
                    float rate;
                #elif USE_MAP_MATERIAL2_TRANSFORM == ROTATE
                    vec3 rotation;
                    float offsetU;
                    float offsetV;
                    int type;
                    vec3 oscillationRate;
                    vec3 oscillationAmplitude;
                    vec3 oscillationPhase;
                #elif USE_MAP_MATERIAL2_TRANSFORM == OSCILLATE
                    float rateU;
                    float rateV;
                    float phaseU;
                    float phaseV;
                    float amplitudeU;
                    float amplitudeV;
                    int typeU;
                    int typeV;
                    bool useLocalTime;
                    float timeSeconds;
                    float offsetU;
                    float offsetV;
                #endif
            };
        #endif

        struct Material2Data {
            #ifdef USE_FADE_MATERIAL2
                FadeData fadeColors;
            #endif
            #ifdef USE_MAP_MATERIAL2
                vec2 mapSize;

                #ifdef USE_MAP_MATERIAL2_TRANSFORM
                TransformMaterial2Data transform;
                #endif
            #endif
        };

        uniform Material2Data shMaterial2;
    #endif

    #ifdef USE_UV
        #if defined(USE_MAP_MATERIAL2) && defined(USE_MAP_MATERIAL2_TRANSFORM)
            #define UV_MATERIAL2 vUvTransformedMaterial2
        #elif defined(USE_MAP_MATERIAL2_UV1)
            #define UV_MATERIAL2 vUv2
        #else
            #define UV_MATERIAL2 vUv
        #endif
    #endif
#endif

#ifdef USE_COMBINER
    struct CombinerData {
        int combineMode;
        bool invertMask;
        bool alphaFrom1;
        bool alphaFrom2;
    };
    uniform CombinerData combiner;
#endif

#ifdef USE_GLOBAL_TIME_SECONDS
    uniform float globalTimeSeconds;
#endif

#ifdef USE_AMBIENT
    struct AmbientLighting {
        vec3 color;
        float brightness;
    };

    uniform AmbientLighting ambient;
#endif

#include <bsdfs>

#if NUM_SPOT_LIGHTS > 0 || NUM_DIR_LIGHTS > 0 || NUM_HEMI_LIGHTS > 0
    #define HAS_LIGHTS

    varying vec3 vLightFront;
    varying vec3 vIndirectFront;
    #ifdef DOUBLE_SIDED
        varying vec3 vLightBack;
        varying vec3 vIndirectBack;
    #endif

#endif

// #ifdef USE_DIRECTIONAL_AMBIENT

//     varying vec3 vLightFront;
//     varying vec3 vIndirectFront;
//     #ifdef DOUBLE_SIDED
//         varying vec3 vLightBack;
//         varying vec3 vIndirectBack;
//     #endif

// #endif

#ifdef USE_INSTANCED_ATTRIBUTES
    varying vec3 vColorInstance;
#endif

#ifdef USE_RANGE_FADE
    varying float vRangeAlpha;
    #ifdef USE_RANGE_FADE_FRAGMENT
        varying vec2 vRangeOffset;
        uniform vec4 clippingSphere;
        uniform float clippingFade;
        uniform float indoorRangeIgnored;
    #endif
#endif
#if defined(USE_LIT_ATTRIBUTES) || defined(USE_ACTOR_LIGHTS)
    varying vec3 vLitColor;
#endif

#if defined(USE_PROJECTOR_RECEIVER) && !defined(USE_ACTOR_LIGHTS) && !defined(NO_SHADOW_RECEIVE)
    uniform sampler2D shadowMap;
#ifdef NUM_PROJECTOR_INSTANCES
uniform sampler2D shadowMaps[NUM_PROJECTOR_INSTANCES];
flat varying int vShadowInstance;
#endif
    uniform float shadowDarkness;
    uniform float shadowActive;
    varying vec4 vShadowCoord;
#endif

#if defined(USE_FADE) || defined(USE_FADE_MATERIAL2) || defined(USE_FADE_DIFFUSE)
vec3 getFadeColor(FadeData fade) {
    // UFadeColor::GetColor 0x87b690: phase/period precede linear or sinusoidal interpolation.
    float fadeTime = (globalTimeSeconds + fade.phase) / fade.period;
    float fadePercent;

    if (fade.fadeType == 1) {
        fadePercent = 0.5 + cos(fadeTime * PI * 0.5) * 0.5;
    } else {
        float fadeCycle = floor(fadeTime);
        float fadeFrac = fadeTime - fadeCycle;
        fadePercent = (mod(fadeCycle, 2.0) != 0.0) ? fadeFrac : 1.0 - fadeFrac;
    }

    float mixValue = 1.0 - fadePercent;
    return mix(fade.color1, fade.color2, mixValue);
}
#endif

#ifdef USE_PROJECTOR_RECEIVER
    #include <projector_receiver>
#endif

#ifdef USE_AUTHORED_PROJECTOR
    #include <projector_fragment>
    uniform samplerCube projectorAttenuation;
    uniform vec4 projectorPlanes[6];
    uniform bool projectOnBackfaces;
    varying vec4 vAuthoredProjection;
    varying vec3 vAuthoredProjectorWorld;
    varying vec3 vAuthoredProjectorNormal;

    vec4 getAuthoredProjection(vec3 baseColor) {
        for (int i = 0; i < 6; i++) {
            if (dot(projectorPlanes[i], vec4(vAuthoredProjectorWorld, 1.0)) > 0.0) discard;
        }
        float facing = projectOnBackfaces ? 1.0 : textureCube(projectorAttenuation, vAuthoredProjectorNormal).a;
        return getProjectorColor(vAuthoredProjection, baseColor, facing);
    }
#endif

#ifdef USE_VERTEX_ALPHA_MASK
    varying float vVertexAlpha;
#endif

#include <skill_light>

#ifdef USE_STATIC_MESH_LOD
    #include <static_mesh_lod_fragment>
#endif

void main() {
    #ifdef USE_TERRAIN_DECORATION_FADE
        if (vTerrainDecorationDistance < terrainDecorationDistanceRange.x || vTerrainDecorationDistance >= terrainDecorationDistanceRange.y) discard;
    #endif
    #ifdef USE_STATIC_MESH_LOD
        discardStaticMeshLod();
    #endif
    #include <clipping_planes_fragment>
    #ifdef USE_RANGE_FADE
        float rangeAlpha = vRangeAlpha;
        #ifdef USE_RANGE_FADE_FRAGMENT
            rangeAlpha = (clippingSphere.w - length(vRangeOffset)) / clippingFade;
            #ifdef USE_INDOOR_RANGE_IGNORED
                rangeAlpha = max(indoorRangeIgnored, rangeAlpha);
            #endif
            rangeAlpha = min(rangeAlpha, vRangeAlpha);
        #endif
        if (rangeAlpha < 1.0 && rangeAlpha <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
    #endif
    vec4 diffuseColor = vec4( diffuse, opacity );
    #include <logdepthbuf_fragment>

    #ifdef USE_PAWN_MATERIALS
        #ifdef USE_PAWN_CROWD
            PawnMaterialData part = PawnMaterialData(vPawnColor, vPawnMaps, vPawnParameters, int(vPawnFlags.x), int(vPawnFlags.y), vPawnFlags.z > 0.5);
        #else
        int partRow = vPawnPart * 4;
        PawnMaterialData part = PawnMaterialData(
            pawnMaterialData[partRow],
            pawnMaterialData[partRow + 1],
            pawnMaterialData[partRow + 2],
            int(pawnMaterialData[partRow + 3].x),
            int(pawnMaterialData[partRow + 3].y),
            pawnMaterialData[partRow + 3].z > 0.5
        );
        #endif
        if (pawnSilhouette) { // same coverage as the per-part black FrontSide silhouette the shadow pass draws for unbatched meshes
            if (!part.visible || !gl_FrontFacing) discard;
            gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
            return;
        }
        if (!part.visible || part.parameters.w == 0.0 && !gl_FrontFacing || part.parameters.w == 1.0 && gl_FrontFacing) discard;
        vec4 texelDiffuse = samplePawnTexture(int(part.maps.x), vUv);
        diffuseColor = part.color;
        diffuseColor.rgb *= texelDiffuse.rgb;
        if (part.parameters.y > 0.0) diffuseColor.a *= texelDiffuse.a;
        if (part.maps.w >= 0.0) diffuseColor.a *= samplePawnTexture(int(part.maps.w), vUv).a;
        if (diffuseColor.a < part.parameters.x) discard;
        vec3 outgoingLight = vLitColor * 2.0 * diffuseColor.rgb;
        if (part.parameters.z > 0.0) {
            vec2 uvSpecular = part.envMode == 1 ? vPawnWorldSpecularUv : vPawnSpecularUv;
            vec3 specularColor = samplePawnTexture(int(part.maps.y), uvSpecular).rgb;
            float mask = part.maps.z < 0.0 ? 1.0 : samplePawnTexture(int(part.maps.z), vUv).a;
            if (part.operation == 2) { outgoingLight = mix(outgoingLight, specularColor, mask); diffuseColor.a = mask; }
            else if (part.operation == 1) outgoingLight *= specularColor * 2.0;
            else outgoingLight += mask * specularColor;
        }
    #else
    ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
    
    // #include <map_fragment>
    // boomer tech
    #ifdef USE_DIFFUSE
        #ifdef USE_FADE_DIFFUSE
            diffuseColor.rgb *= getFadeColor(shDiffuse.fadeColors);
        #endif
        #ifdef USE_CUBE_MAP_DIFFUSE
            vec3 diffuseMapDirection = vReflect;
            #ifdef USE_ENVMAP_CAMERA
                diffuseMapDirection = (viewMatrix * vec4(diffuseMapDirection, 0.0)).xyz * vec3(-1.0, 1.0, -1.0);
            #endif
            vec4 texelDiffuse = textureCube(shDiffuseCube, shDiffuseCubeTransform * diffuseMapDirection);
            diffuseColor.rgb *= texelDiffuse.rgb;
            #ifdef USE_MASKING
                diffuseColor.a *= texelDiffuse.a;
            #endif
        #elif defined(USE_MAP_DIFFUSE)
            vec4 texelDiffuse = texture2D(shDiffuseMap, UV_DIFFUSE);
            // texelDiffuse = mapTexelToLinear(texelDiffuse);
            diffuseColor.rgb *= texelDiffuse.rgb;

            #ifdef USE_MASKING
                diffuseColor.a *= texelDiffuse.a;
            #endif
        #endif
    #endif

    #ifdef USE_DETAIL
        #ifdef USE_MAP_DETAIL_TRANSFORM
            diffuseColor.rgb *= texture2D(shDetailMap, UV_DETAIL).rgb * 2.0;
        #else
            diffuseColor.rgb *= texture2D(shDetailMap, UV_DETAIL * shDetail.scale).rgb * 2.0;
        #endif
    #endif

    #ifdef USE_COMBINER
        vec3 color1 = diffuseColor.rgb;
        float alpha1 = diffuseColor.a;
        
        vec4 color2 = vec4(1.0);
        #ifdef USE_MATERIAL2
            #ifdef USE_FADE_MATERIAL2
                color2.rgb = getFadeColor(shMaterial2.fadeColors);
            #endif
            #ifdef USE_CUBE_MAP_MATERIAL2
                vec3 envMapDirection = vReflect;
                #ifdef USE_ENVMAP_CAMERA
                    envMapDirection = (viewMatrix * vec4(envMapDirection, 0.0)).xyz * vec3(-1.0, 1.0, -1.0); // D3D camera space: X flipped in clip (ue2-conventions.ts), +Z forward
                #endif
                color2 = textureCube(shMaterial2Cube, shMaterial2CubeTransform * envMapDirection);
            #endif
            #ifdef USE_MAP_MATERIAL2
                color2 = texture2D(shMaterial2Map, UV_MATERIAL2);
            #endif
        #endif
        
        float maskVal = 1.0;
        #ifdef USE_VERTEX_ALPHA_MASK
            maskVal = vVertexAlpha;
        #endif
        #ifdef USE_SPECULAR
            #ifdef USE_MAP_SPECULAR
                 maskVal = texture2D(shSpecularMap, UV_SPECULAR).g;
            #endif
        #endif
        
        if (combiner.invertMask) maskVal = 1.0 - maskVal;
        
        if (combiner.combineMode == 1) { // Modulate
            diffuseColor.rgb = color1 * color2.rgb;
        } else if (combiner.combineMode == 2) { // Modulate2X
            diffuseColor.rgb = color1 * color2.rgb * 2.0;
        } else if (combiner.combineMode == 3) { // Modulate4X
            diffuseColor.rgb = color1 * color2.rgb * 4.0;
        } else if (combiner.combineMode == 4) { // Add
            diffuseColor.rgb = color1 + color2.rgb;
        } else if (combiner.combineMode == 5) { // Subtract
            diffuseColor.rgb = color1 - color2.rgb;
        } else if (combiner.combineMode == 6) { // AlphaBlend
            diffuseColor.rgb = mix(color1, color2.rgb, maskVal);
        } else if (combiner.combineMode == 7) { // Use Color From Material2
            diffuseColor.rgb = color2.rgb;
        }
        
        if (combiner.alphaFrom1) diffuseColor.a = alpha1;
        else if (combiner.alphaFrom2) diffuseColor.a = color2.a;
    #endif


    #ifdef USE_OPACITY
        #ifdef USE_MAP_OPACITY
            vec4 texelOpacity = texture2D(shOpacityMap, UV_OPACITY);
            
            diffuseColor.a *= texelOpacity.a;
        #endif
    #endif


    #include <color_fragment>

    
    // #ifdef USE_LIT_ATTRIBUTES
    //     diffuseColor.rgb += vLitColor;
    // #endif

    // #include <alphamap_fragment>


    #ifdef USE_SHADOW_SILHOUETTE
        if (diffuseColor.a <= 0.0) discard;
        gl_FragColor = vec4(0.0, 0.0, 0.0, diffuseColor.a);
        return;
    #endif
    #ifdef USE_TERRAIN_DECORATION_FADE
        if (texModifierAlpha < 0.0) diffuseColor.a *= vTerrainDecorationFade;
    #endif
    #if !defined(USE_SPECULAR_PASS) || defined(USE_PROJECTOR_RECEIVER) || defined(USE_AUTHORED_PROJECTOR)
        #include <alphatest_fragment>
    #endif
    #ifdef USE_ALPHATEST
        if (alphaCeil > 0.0 && diffuseColor.a >= alphaCeil) discard;
    #endif
    #ifdef USE_PROJECTOR_RECEIVER
        gl_FragColor = getProjectorShadow();
        return;
    #endif
    #ifdef USE_AUTHORED_PROJECTOR
        gl_FragColor = getAuthoredProjection(diffuseColor.rgb);
        return;
    #endif
    // #include <specularmap_fragment>
    
    // accumulation (baked indirect lighting only)
    #ifdef USE_LIGHTMAP
        vec4 lightMapTexel = texture2D( lightMap, vUv2 );
        // reflectedLight.indirectDiffuse += lightMapTexelToLinear( lightMapTexel ).rgb * lightMapIntensity;
        reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity;
    #else
        #if !defined(USE_AMBIENT) && !defined(USE_INSTANCED_ATTRIBUTES) && !defined(USE_LIT_ATTRIBUTES) && !defined(USE_ACTOR_LIGHTS)
            reflectedLight.indirectDiffuse += vec3( 1.0 );
        #endif

        // D3DTOP_MODULATE2X: static mesh relight dispatcher (0x90d33d) passes EnableLighting Modulate2X=1
        #if defined(USE_LIT_ATTRIBUTES) || defined(USE_ACTOR_LIGHTS)
            reflectedLight.indirectDiffuse += vLitColor * 2.0;
        #endif

        #ifdef USE_INSTANCED_ATTRIBUTES
            reflectedLight.indirectDiffuse += vColorInstance * 2.0;
        #endif
    #endif

    #if defined(USE_AMBIENT) && !defined(USE_BSP_AMBIENT)
        reflectedLight.indirectDiffuse += ambient.brightness * ambient.color * 2.0;
    #endif

    #ifdef HAS_LIGHTS
        #ifdef DOUBLE_SIDED
            reflectedLight.indirectDiffuse += ( gl_FrontFacing ) ? vIndirectFront : vIndirectBack;
        #else
            reflectedLight.indirectDiffuse += vIndirectFront;
        #endif
        #ifdef USE_LIGHTMAP
            vec4 lightMapTexel = texture2D( lightMap, vUv2 );
            reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity;
        #endif
        reflectedLight.indirectDiffuse *= BRDF_Lambert( diffuseColor.rgb );
        #ifdef DOUBLE_SIDED
            reflectedLight.directDiffuse = ( gl_FrontFacing ) ? vLightFront : vLightBack;
        #else
            reflectedLight.directDiffuse = vLightFront;
        #endif
        reflectedLight.directDiffuse *= BRDF_Lambert( diffuseColor.rgb ) ;//c6c* getShadowMask();
    #endif
    
    // modulation
    #include <aomap_fragment>
    
    reflectedLight.indirectDiffuse *= diffuseColor.rgb;
    
    #ifdef USE_SPECULAR
        vec3 specularColor = vec3(1.0);
        float specularMaskValue = 1.0;

        #ifdef USE_FADE
            specularColor = getFadeColor(shSpecular.fadeColors) * 2.0;
        #else
            #ifdef USE_CUBE_MAP_SPECULAR
                vec3 envMapDirection = vReflect;
                #ifdef USE_ENVMAP_CAMERA
                    envMapDirection = (viewMatrix * vec4(envMapDirection, 0.0)).xyz * vec3(-1.0, 1.0, -1.0); // D3D camera space: X flipped in clip (ue2-conventions.ts), +Z forward
                #endif
                specularColor = textureCube(shSpecularCube, shSpecularCubeTransform * envMapDirection).rgb;
            #elif defined(USE_MAP_SPECULAR)
                vec4 texelSpecular = texture2D(shSpecularMap, UV_SPECULAR);
                specularColor = texelSpecular.rgb;
            #endif
        #endif

        
        #ifdef USE_MAP_SPECULAR_MASK
            vec4 texelSpecularMask = texture2D(shSpecularMaskMap, UV_SPECULAR_MASK);
            #ifdef USE_SELF_ILLUMINATION
                // D3DTOP_BLENDCURRENTALPHA over CURRENT, which is indirectDiffuse here - directDiffuse is 0 unlit
                reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, specularColor, texelSpecularMask.a);
                // that op's alpha comes from D3DTOP_SELECTARG1, D3DTA_TEXTURE on the mask stage
                diffuseColor.a = texelSpecularMask.a;
            #else
                specularMaskValue = texelSpecularMask.a;
            #endif
        #endif
    #endif

    vec3 outgoingLight = reflectedLight.indirectDiffuse + reflectedLight.directDiffuse;

    #ifdef USE_BSP_AMBIENT
        outgoingLight = clamp(outgoingLight, 0.0, 1.0) * ambient.color * 2.0;
    #endif

    #ifdef USE_SKILL_LIGHTS
        outgoingLight += getSkillLight() * diffuseColor.rgb;
    #endif

    #if defined(USE_SPECULAR) && !defined(USE_SELF_ILLUMINATION)
        #ifdef USE_MODULATE_SPECULAR_2X
            outgoingLight *= specularColor * 2.0;
        #else
            #ifdef USE_SPECULAR_PASS
                vec3 specularPass = specularMaskValue * specularColor * texModifierColor;
                if (diffuseColor.a < alphaTest) {
                    #if !defined(USE_ALPHA_CORE) && !defined(USE_PAWN_SKIN_ATLAS)
                        if (max(specularPass.r, max(specularPass.g, specularPass.b)) < 1.0 / 255.0)
                    #endif
                    discard;
                    diffuseColor.a = 0.0;
                }
            #else
                outgoingLight += specularMaskValue * specularColor;
            #endif
        #endif
    #endif

    #endif
    
    #include <envmap_fragment>
    #ifdef USE_PAWN_CROWD
        outgoingLight *= vPawnTexModifierColor;
    #else
        outgoingLight *= texModifierColor;
    #endif

    #include <opaque_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>

    #include <l2_fog_fragment>

    #ifdef USE_ACTOR_VIEW_FADE
        #ifdef USE_ACTOR_VIEW_ATTRIBUTE
            float actorAlpha = vActorViewAlpha;
        #else
            float actorAlpha = texModifierAlpha < 0.0 ? 1.0 : texModifierAlpha;
        #endif
        if (actorAlpha == 0.0) discard;
        #ifdef USE_ACTOR_VIEW_OPAQUE
            gl_FragColor.a = actorAlpha;
        #else
            gl_FragColor.a *= actorAlpha;
        #endif
    #else
    if (texModifierAlpha >= 0.0) {
        if (texModifierAlpha == 0.0) discard;
        #ifdef PAWN_FADE_NEUTRAL
            gl_FragColor = mix(vec4(PAWN_FADE_NEUTRAL), gl_FragColor, texModifierAlpha);
        #elif defined(USE_PAWN_ALPHA_BLEND)
            gl_FragColor.a *= texModifierAlpha;
        #else
            gl_FragColor.a = texModifierAlpha;
        #endif
        #ifdef USE_TERRAIN_DECORATION_FADE
            gl_FragColor.a *= vTerrainDecorationFade;
        #endif
    }
    #endif

    #ifdef USE_SPECULAR_PASS
        #ifdef USE_FOG
            specularPass *= 1.0 - fogFactor;
        #endif
        #ifdef USE_ACTOR_VIEW_FADE
            specularPass *= actorAlpha;
        #else
            if (texModifierAlpha >= 0.0) specularPass *= texModifierAlpha;
        #endif
        #ifndef USE_ALPHA_CORE
            gl_FragColor.rgb = min(gl_FragColor.rgb, 1.0) * gl_FragColor.a;
        #endif
        gl_FragColor.rgb += specularPass;
    #else
        #include <premultiplied_alpha_fragment>
    #endif
    #include <dithering_fragment>

    // #ifdef USE_MAP_SPECULAR
    // // gl_FragColor = vec4(vUvSpecular.x, vUvSpecular.y, 0.0, 1.0);
    // // vec4 texelSpecular = texture2D(mapSpecular, vUv).aaaa;
    // // gl_FragColor = vec4(specularColor.rgb, 1.0);
    // #endif

    // gl_FragColor = vec4(texture2D(shDiffuse.map.texture, vUv).rgb, 1.0);

    // #ifdef USE_LIGHTMAP
    //     // gl_FragColor = vec4(vUv2, 0.0, 1.0);
    //     // gl_FragColor = texture2D( lightMap, vUv2 );
    // #endif

    // gl_FragColor = vec4((directLight.color * (saturate( dot( geometry.normal, directLight.direction ) ))) * BRDF_Lambert( material.diffuseColor ) * 10.0, 1.0);

    // gl_FragColor.a = texture2D(shDiffuse.map.texture, UV_DIFFUSE).a;

}
