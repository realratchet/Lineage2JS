#if defined(USE_WORLD_SKILL_LIGHTS) && !defined(USE_ACTOR_LIGHTS) && !defined(USE_PROJECTOR_RECEIVER) && (defined(USE_LIGHTMAP) || defined(USE_LIT_ATTRIBUTES) || defined(USE_INSTANCED_ATTRIBUTES) || defined(USE_AMBIENT))
#define USE_SKILL_LIGHTS
#endif
#ifdef USE_SKILL_LIGHTS
varying vec3 vSkillLightPosition;
varying vec3 vSkillLightNormal;
#endif
#include <common>
#ifdef USE_PROJECTOR_RECEIVER
    varying vec3 vProjectorNormal;
#endif
#ifdef USE_PAWN_MATERIALS
    varying vec2 vPawnSpecularUv;
    varying vec2 vPawnWorldSpecularUv;
    #ifdef USE_PAWN_CROWD
        #undef USE_BATCHING
        #if ! defined( GL_ANGLE_multi_draw )
            #define gl_DrawID _gl_DrawID
            uniform int _gl_DrawID;
        #endif
        uniform highp sampler2D pawnCrowdStatic;
        uniform highp sampler2D pawnCrowdDynamic;
        uniform int pawnCrowdDrawBase;
        flat varying vec4 vPawnColor;
        flat varying vec4 vPawnMaps;
        flat varying vec4 vPawnParameters;
        flat varying vec4 vPawnFlags;
        flat varying vec3 vPawnTexModifierColor;
        mat4 pawnCrowdWorld;
        mat4 pawnCrowdView;
        mat3 pawnCrowdNormal;
        int pawnCrowdBoneOffset;
        int pawnCrowdLight;
        vec4 fetchPawnCrowd(highp sampler2D map, int index) {
            int size = textureSize(map, 0).x;
            return texelFetch(map, ivec2(index % size, index / size), 0);
        }
        mat4 fetchPawnCrowdMatrix(highp sampler2D map, int index) {
            vec4 a = fetchPawnCrowd(map, index), b = fetchPawnCrowd(map, index + 1), c = fetchPawnCrowd(map, index + 2);
            return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
        }
        #define modelMatrix pawnCrowdWorld
        #define modelViewMatrix pawnCrowdView
        #define normalMatrix pawnCrowdNormal
    #else
        attribute float pawnPart;
        flat varying int vPawnPart;
        uniform mat4 pawnWorldMatrices[NUM_PAWN_PARTS];
        uniform mat4 pawnViewMatrices[NUM_PAWN_PARTS];
        uniform mat3 pawnNormalMatrices[NUM_PAWN_PARTS];
        #define modelMatrix pawnWorldMatrices[int(pawnPart)]
        #define modelViewMatrix pawnViewMatrices[int(pawnPart)]
        #define normalMatrix pawnNormalMatrices[int(pawnPart)]
    #endif
#endif
#ifdef USE_UV
    varying vec2 vUv;
#endif

// Three reserves USE_UV2 for its third UV set.
#if defined(USE_LIGHTMAP) || defined(USE_AOMAP) || defined(USE_UV1)
    #ifndef USE_UV1
        attribute vec2 uv1;
    #endif
    varying vec2 vUv2;
    uniform mat3 uv1Transform;
#endif

#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#if defined(USE_SKINNING) && defined(USE_PAWN_SKIN_ATLAS)
    uniform mat4 bindMatrix;
    uniform mat4 bindMatrixInverse;
    uniform highp sampler2D boneTexture;
    uniform int pawnSkinAtlasOffset;

    mat4 getBoneMatrix(float index) {
        int size = textureSize(boneTexture, 0).x;
        int offset = (int(index) + max(pawnSkinAtlasOffset, 0)) * 4;
        int x = offset % size;
        int y = offset / size;
        return mat4(texelFetch(boneTexture, ivec2(x, y), 0), texelFetch(boneTexture, ivec2(x + 1, y), 0),
                    texelFetch(boneTexture, ivec2(x + 2, y), 0), texelFetch(boneTexture, ivec2(x + 3, y), 0));
    }
#else
    #include <skinning_pars_vertex>
#endif
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>

#if defined(USE_SKINNING) && defined(USE_EXTENDED_BONE_INFLUENCES)
    attribute vec4 skinIndex2;
    attribute vec4 skinWeight2;
#endif

#ifdef USE_TERRAIN_DECORATION_FADE
    uniform vec2 terrainDecorationFadeRange;
    varying float vTerrainDecorationFade;
    varying float vTerrainDecorationDistance;
    #ifdef USE_INSTANCING
        attribute vec4 decorationWind;
        uniform sampler2D decorationWindState;
        uniform bool decorationWindOnGpu;
    #endif
#endif

#if defined(USE_GLOBAL_TIME_SECONDS) || defined(USE_SWAY)
    uniform float globalTimeSeconds;
#endif

#ifdef USE_SWAY
    attribute vec4 sway;
#endif

#if defined(USE_UV) && (defined(USE_MAP_DIFFUSE) || defined(USE_MAP_OPACITY) || defined(USE_MAP_SPECULAR) || defined(USE_MAP_SPECULAR_MASK) || defined(USE_MAP_DETAIL))
    #if defined(USE_MAP_DIFFUSE_TRANSFORM) || defined(USE_MAP_OPACITY_TRANSFORM) || defined(USE_MAP_SPECULAR_TRANSFORM) || defined(USE_MAP_SPECULAR_MASK_TRANSFORM) || defined(USE_MAP_DETAIL_TRANSFORM)

        // nested UV transforms, flattened innermost-first by material-decoder.ts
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

        struct DiffuseData {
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
            #ifdef USE_COLOR_MODIFIER
                vec4 modifierColor;
            #endif
        };

        uniform DiffuseData shDiffuse;
    #endif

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

        struct OpacityData {
            #ifdef USE_MAP_OPACITY
                vec2 mapSize;

                #if defined(USE_MAP_OPACITY_TRANSFORM) && USE_MAP_OPACITY_TRANSFORM != ENVMAP && USE_MAP_OPACITY_TRANSFORM != ENVMAPWORLD
                TransformOpacityData transform;

                #ifdef USE_MAP_OPACITY_TRANSFORM_CHAIN
                    TransformStage innerTransforms[MAX_TRANSFORM_STAGES];
                    int numInnerTransforms;
                #endif
                #endif
            #endif
            #ifdef USE_COLOR_MODIFIER
                vec4 modifierColor;
            #endif
        };

        uniform OpacityData shOpacity;
    #endif

    #ifdef USE_MAP_SPECULAR_TRANSFORM
        varying vec2 vUvTransformedSpecular;

        #ifdef USE_FADE
            struct FadeData {
                vec3 color1;
                vec3 color2;
                float period;
                float phase;
                int fadeType;
            };
        #endif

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

        struct SpecularData {
            #ifdef USE_MAP_SPECULAR
                vec2 mapSize;

                #ifdef USE_FADE
                    FadeData fadeColors;
                #endif

                #if defined(USE_MAP_SPECULAR_TRANSFORM) && USE_MAP_SPECULAR_TRANSFORM != ENVMAP && USE_MAP_SPECULAR_TRANSFORM != ENVMAPWORLD
                    TransformSpecularData transform;

                    #ifdef USE_MAP_SPECULAR_TRANSFORM_CHAIN
                        TransformStage innerTransforms[MAX_TRANSFORM_STAGES];
                        int numInnerTransforms;
                    #endif
                #endif
            #endif
            #ifdef USE_COLOR_MODIFIER
                vec4 modifierColor;
            #endif
        };

        uniform SpecularData shSpecular;
    #endif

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

        struct SpecularMaskData {
            #ifdef USE_MAP_SPECULAR_MASK
                vec2 mapSize;

                #if defined(USE_MAP_SPECULAR_MASK_TRANSFORM) && USE_MAP_SPECULAR_MASK_TRANSFORM != ENVMAP && USE_MAP_SPECULAR_MASK_TRANSFORM != ENVMAPWORLD
                TransformSpecularMaskData transform;

                #ifdef USE_MAP_SPECULAR_MASK_TRANSFORM_CHAIN
                    TransformStage innerTransforms[MAX_TRANSFORM_STAGES];
                    int numInnerTransforms;
                #endif
                #endif
            #endif
            #ifdef USE_COLOR_MODIFIER
                vec4 modifierColor;
            #endif
        };

        uniform SpecularMaskData shSpecularMask;
    #endif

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

        struct DetailData {
            vec2 mapSize;
            float scale;
            #if USE_MAP_DETAIL_TRANSFORM != ENVMAP && USE_MAP_DETAIL_TRANSFORM != ENVMAPWORLD
                TransformDetailData transform;
                #ifdef USE_MAP_DETAIL_TRANSFORM_CHAIN
                    TransformStage innerTransforms[MAX_TRANSFORM_STAGES];
                    int numInnerTransforms;
                #endif
            #endif
        };

        uniform DetailData shDetail;
    #endif
#endif


#if NUM_SPOT_LIGHTS > 0 || NUM_DIR_LIGHTS > 0 || NUM_HEMI_LIGHTS > 0
    #define HAS_LIGHTS
    #include <lights_pars_begin>
#endif

#ifdef USE_INSTANCED_ATTRIBUTES
    attribute vec3 colorInstance;
    varying vec3 vColorInstance;
#endif

#ifdef USE_RANGE_FADE
    varying float vRangeAlpha;
    #ifdef USE_RANGE_FADE_FRAGMENT
        varying vec2 vRangeOffset;
    #endif
    uniform vec4 clippingSphere;
    uniform float clippingFade;
    uniform float indoorRangeIgnored;
    attribute float sectorFade;
#endif
#ifdef USE_LIT_ATTRIBUTES
    attribute vec3 lighting;
    attribute float sunAffected;
    attribute float hardwareSun;
    attribute float actorRangeIgnored;
    #ifdef USE_ENHANCED_FOG
        varying float vHazeDensity;
    #endif
    uniform vec3 staticMeshSunAmbient;
    uniform vec3 staticMeshHardwareSunColor;
    uniform vec3 staticMeshHardwareSunDirection;
#endif

#ifdef USE_ACTOR_LIGHTS
    #include <actor_light>
    uniform vec3 actorLightPositions[NUM_ACTOR_LIGHTS];
    uniform vec3 actorLightDirections[NUM_ACTOR_LIGHTS];
    uniform vec3 actorLightColors[NUM_ACTOR_LIGHTS];
    uniform vec4 actorLightParameters[NUM_ACTOR_LIGHTS];
    uniform vec2 actorLightAttenuations[NUM_ACTOR_LIGHTS];
    uniform int numActorLights;
    uniform vec3 actorAmbient;
    uniform float actorScaledGlow;

#endif

#if defined(USE_LIT_ATTRIBUTES) || defined(USE_ACTOR_LIGHTS)
    varying vec3 vLitColor;
#endif

#if defined(USE_PROJECTOR_RECEIVER) && !defined(USE_ACTOR_LIGHTS) && !defined(NO_SHADOW_RECEIVE)
    uniform mat4 shadowMatrix;
#ifdef NUM_PROJECTOR_INSTANCES
uniform mat4 shadowMatrices[NUM_PROJECTOR_INSTANCES];
flat varying int vShadowInstance;
#define shadowMatrix shadowMatrices[gl_InstanceID]
#endif
    varying vec4 vShadowCoord;
#endif

// #ifdef USE_DIRECTIONAL_AMBIENT
//     // varying vec3 vViewPosition;
//     // varying vec3 vNormal;

//     varying vec3 vLightFront;
//     varying vec3 vIndirectFront;

//     #ifdef DOUBLE_SIDED
//         varying vec3 vLightBack;
//         varying vec3 vIndirectBack;
//     #endif

//      struct DirectionalAmbientLight {
//         vec3 direction;
//         vec3 color;
//         float brightness;
//     };

//     void getDirectionalAmbientLightInfo( const in DirectionalAmbientLight directionalLight, const in GeometricContext geometry, out IncidentLight light ) {
//         light.color = directionalLight.color;
//         light.direction = directionalLight.direction;
//         light.visible = true;
//     }

//     IncidentLight directLight;
//     uniform DirectionalAmbientLight directionalAmbient;
// #endif

vec2 rotateUV(vec2 uv, vec3 rotation, vec3 oscillationRate, vec3 oscillationAmplitude, vec3 oscillationPhase, float offsetU, float offsetV, float timeSeconds, int type, vec2 size) {
    float angle = 0.0;
    // UTexRotator::GetMatrix uses rotation units per second (UnMaterial.cpp line 537).
    float rotationAngle = (rotation.x + rotation.y + rotation.z) * PI / 32768.0;

    if (type == 1) { // Rotating
        angle = rotationAngle * timeSeconds;
    } else if (type == 2) { // Oscillating - UTexRotator::GetMatrix TR_OscillatingRotation (UnMaterial.cpp line 550-558)
        vec3 s = timeSeconds * oscillationRate / 65535.0;
        vec3 d = oscillationAmplitude * sin(PI2 * (fract(s) + oscillationPhase));
        angle = rotationAngle + (d.x + d.y + d.z) * PI / 32768.0;
    } else { // Fixed
        angle = rotationAngle;
    }

    vec2 center = vec2(offsetU, offsetV) / size;
    float s = sin(angle);
    float c = cos(angle);
    uv -= center;
    vec2 rotated = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);
    return rotated + center;
}

float oscillateAxis(float val, float rate, float phase, float amplitude, float offset, int type, float timeSeconds, float size) {
    // UTexOscillator::GetMatrix uses TimeSeconds * OscillationRate (UnMaterial.cpp line 637).
    float s = timeSeconds * rate;
    float cycle = type == 2 ? PI_HALF : PI2;
    float osc = amplitude * sin(cycle * fract(s) + PI2 * phase);
    float off = offset / size;
    if (type == 0) { // Pan — UE2: M.M[2][0] = du (direct UV translation, no division by size)
        return val + osc;
    } else if (type == 1 || type == 2) { // Stretch — UE2: M.M[0][0] = 1.0 + du
        return (val - off) * (1.0 + osc) + off;
    } else if (type == 3) { // Jitter — UE2: M.M[2][0] = random * amplitude
        return val + amplitude;
    }
    return val;
}

#if defined(USE_MAP_DIFFUSE_TRANSFORM_CHAIN) || defined(USE_MAP_OPACITY_TRANSFORM_CHAIN) || defined(USE_MAP_SPECULAR_TRANSFORM_CHAIN) || defined(USE_MAP_SPECULAR_MASK_TRANSFORM_CHAIN) || defined(USE_MAP_DETAIL_TRANSFORM_CHAIN)
    vec2 applyTransformStage(vec2 uv, TransformStage stage, float timeSeconds, vec2 size) {
        if (stage.type == PAN) {
            mat3 m = stage.matrix;
            m[2].xy += (stage.rate * timeSeconds);
            return (m * vec3(uv, 1)).xy;
        } else if (stage.type == ROTATE) {
            uv = rotateUV(uv, stage.rotation, stage.oscillationRate, stage.oscillationAmplitude, stage.oscillationPhase, stage.offsetU, stage.offsetV, timeSeconds, stage.rotationType, size);
            return (stage.matrix * vec3(uv, 1)).xy;
        } else if (stage.type == OSCILLATE) {
            timeSeconds = stage.useLocalTime ? stage.timeSeconds : timeSeconds;
            uv.x = oscillateAxis(uv.x, stage.rateU, stage.phaseU, stage.amplitudeU, stage.offsetU, stage.typeU, timeSeconds, size.x);
            uv.y = oscillateAxis(uv.y, stage.rateV, stage.phaseV, stage.amplitudeV, stage.offsetV, stage.typeV, timeSeconds, size.y);
            return (stage.matrix * vec3(uv, 1)).xy;
        }
        return uv;
    }
#endif

#ifdef USE_VERTEX_ALPHA_MASK
    attribute float vertexAlpha;
    varying float vVertexAlpha;
#endif

#ifdef USE_AUTHORED_PROJECTOR
    uniform mat4 projectorMatrix;
    uniform mat3 projectorNormalMatrix;
    varying vec4 vAuthoredProjection;
    varying vec3 vAuthoredProjectorWorld;
    varying vec3 vAuthoredProjectorNormal;
#endif

#ifdef USE_ACTOR_VIEW_ATTRIBUTE
    attribute float actorViewAlpha;
    flat varying float vActorViewAlpha;
#endif

#ifdef USE_STATIC_MESH_LOD
    #include <static_mesh_lod_vertex>
#endif

void main() {
    #ifdef USE_ACTOR_VIEW_ATTRIBUTE
        vActorViewAlpha = actorViewAlpha;
    #endif
    #if defined(USE_TERRAIN_DECORATION_FADE) && defined(USE_INSTANCING)
        mat4 decorationMatrix = instanceMatrix;
        vec4 rotation = decorationWind;
        if (rotation.w < 0.0) {
            rotation.w = 0.0;
            if (decorationWindOnGpu) {
                int width = textureSize(decorationWindState, 0).x, slot = int(decorationWind.x);
                vec2 angles = texelFetch(decorationWindState, ivec2(slot % width, slot / width), 0).zw;
                ivec2 quantized = ivec2(angles) >> 2;
                if (quantized.x != (int(decorationWind.z) >> 2) || quantized.y != 0)
                    rotation = vec4(float(quantized.x), decorationWind.y, float(quantized.y), -decorationWind.w);
            }
        }
        if (rotation.w != 0.0) {
            vec3 angles = rotation.xyz * (PI / 8192.0);
            vec3 s = sin(angles), c = cos(angles);
            float sp = s.x, sy = s.y, sr = s.z;
            float cp = c.x, cy = c.y, cr = c.z;
            int signs = int(rotation.w);
            vec3 scale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
            scale *= vec3((signs & 1) == 0 ? 1.0 : -1.0, (signs & 2) == 0 ? 1.0 : -1.0, (signs & 4) == 0 ? 1.0 : -1.0);

            decorationMatrix[0].xyz = vec3(cp * cy, cp * sy, sp) * scale.x;
            decorationMatrix[1].xyz = vec3(sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp) * scale.y;
            decorationMatrix[2].xyz = vec3(-(cr * sp * cy + sr * sy), -(cr * sp * sy - sr * cy), cr * cp) * scale.z;
        }
        #define instanceMatrix decorationMatrix
    #endif
    #ifdef USE_VERTEX_ALPHA_MASK
        vVertexAlpha = vertexAlpha;
    #endif
    #ifdef USE_PAWN_CROWD
        int pawnCrowdDraw = pawnCrowdDrawBase + gl_DrawID * PAWN_CROWD_DRAW_TEXELS;
        vec4 pawnCrowdRows = fetchPawnCrowd(pawnCrowdDynamic, pawnCrowdDraw + 9);
        int pawnCrowdPart = int(pawnCrowdRows.x);
        bool pawnCrowdExtendedWeights = pawnCrowdRows.w > 0.5;

        pawnCrowdView = fetchPawnCrowdMatrix(pawnCrowdDynamic, pawnCrowdDraw);
        pawnCrowdWorld = fetchPawnCrowdMatrix(pawnCrowdDynamic, pawnCrowdDraw + 3);
        pawnCrowdNormal = mat3(fetchPawnCrowd(pawnCrowdDynamic, pawnCrowdDraw + 6).xyz, fetchPawnCrowd(pawnCrowdDynamic, pawnCrowdDraw + 7).xyz, fetchPawnCrowd(pawnCrowdDynamic, pawnCrowdDraw + 8).xyz);
        pawnCrowdLight = int(pawnCrowdRows.y);
        bindMatrix = fetchPawnCrowdMatrix(pawnCrowdStatic, pawnCrowdPart);
        bindMatrixInverse = fetchPawnCrowdMatrix(pawnCrowdStatic, pawnCrowdPart + 3);
        vPawnColor = fetchPawnCrowd(pawnCrowdStatic, pawnCrowdPart + 6);
        vPawnMaps = fetchPawnCrowd(pawnCrowdStatic, pawnCrowdPart + 7);
        vPawnParameters = fetchPawnCrowd(pawnCrowdStatic, pawnCrowdPart + 8);
        vPawnParameters.w = pawnCrowdRows.z;
        vPawnFlags = fetchPawnCrowd(pawnCrowdStatic, pawnCrowdPart + 9);
        pawnCrowdBoneOffset = int(fetchPawnCrowd(pawnCrowdStatic, pawnCrowdPart + 10).x);
    #elif defined(USE_PAWN_MATERIALS)
        vPawnPart = int(pawnPart);
        bindMatrix = pawnBindMatrices[vPawnPart];
        bindMatrixInverse = pawnBindInverses[vPawnPart];
    #endif
    #ifdef USE_INSTANCED_ATTRIBUTES
        vColorInstance = colorInstance;
    #endif

    #ifdef USE_LIT_ATTRIBUTES
        vec3 hardwareSunLight = vec3(0.0);

        if (hardwareSun > 0.0) hardwareSunLight = staticMeshHardwareSunColor * hardwareSun * max(-dot(staticMeshHardwareSunDirection, normalize(mat3(modelMatrix) * normal)), 0.0); // sun SetLight term of baked hardware-lit actors, LE_Sunlight 0x903da8

        vLitColor = clamp(lighting + staticMeshSunAmbient * sunAffected + hardwareSunLight, 0.0, 1.0);
    #endif

    #ifdef USE_UV
        vUv = uv;
    #endif

    #if defined(USE_LIGHTMAP) || defined(USE_AOMAP) || defined(USE_UV1)
        vUv2 = ( uv1Transform * vec3( uv1, 1 ) ).xy;
    #endif

    #if defined(USE_UV) && defined(USE_MAP_DIFFUSE) && defined(USE_MAP_DIFFUSE_TRANSFORM)
        #ifdef USE_MAP_DIFFUSE_UV1
            vUvTransformedDiffuse = vUv2;
        #else
            vUvTransformedDiffuse = uv;
        #endif
        #if USE_MAP_DIFFUSE_TRANSFORM == PAN
            mat3 transformDiffuseMatrix = shDiffuse.transform.matrix;
            transformDiffuseMatrix[2].xy += (shDiffuse.transform.rate * globalTimeSeconds);
            vUvTransformedDiffuse = (transformDiffuseMatrix * vec3(vUvTransformedDiffuse, 1)).xy;
        #elif USE_MAP_DIFFUSE_TRANSFORM == ROTATE
            vUvTransformedDiffuse = rotateUV(
                vUvTransformedDiffuse,
                shDiffuse.transform.rotation,
                shDiffuse.transform.oscillationRate,
                shDiffuse.transform.oscillationAmplitude,
                shDiffuse.transform.oscillationPhase,
                shDiffuse.transform.offsetU,
                shDiffuse.transform.offsetV,
                globalTimeSeconds,
                shDiffuse.transform.type,
                shDiffuse.mapSize
            );
            vUvTransformedDiffuse = (shDiffuse.transform.matrix * vec3(vUvTransformedDiffuse, 1)).xy;
        #elif USE_MAP_DIFFUSE_TRANSFORM == OSCILLATE
            vUvTransformedDiffuse.x = oscillateAxis(
                vUvTransformedDiffuse.x,
                shDiffuse.transform.rateU,
                shDiffuse.transform.phaseU,
                shDiffuse.transform.amplitudeU,
                shDiffuse.transform.offsetU,
                shDiffuse.transform.typeU,
                shDiffuse.transform.useLocalTime ? shDiffuse.transform.timeSeconds : globalTimeSeconds,
                shDiffuse.mapSize.x
            );
            vUvTransformedDiffuse.y = oscillateAxis(
                vUvTransformedDiffuse.y,
                shDiffuse.transform.rateV,
                shDiffuse.transform.phaseV,
                shDiffuse.transform.amplitudeV,
                shDiffuse.transform.offsetV,
                shDiffuse.transform.typeV,
                shDiffuse.transform.useLocalTime ? shDiffuse.transform.timeSeconds : globalTimeSeconds,
                shDiffuse.mapSize.y
            );
            vUvTransformedDiffuse = (shDiffuse.transform.matrix * vec3(vUvTransformedDiffuse, 1)).xy;
        #endif
        #ifdef USE_MAP_DIFFUSE_TRANSFORM_CHAIN
            // UTexModifier::Matrix accumulates outer-to-inner
            for (int i = MAX_TRANSFORM_STAGES - 1; i >= 0; i--) {
                if (i >= shDiffuse.numInnerTransforms) continue;
                vUvTransformedDiffuse = applyTransformStage(vUvTransformedDiffuse, shDiffuse.innerTransforms[i], globalTimeSeconds, shDiffuse.mapSize);
            }
        #endif
    #endif

    #if defined(USE_UV) && defined(USE_MAP_OPACITY) && defined(USE_MAP_OPACITY_TRANSFORM)
        #ifdef USE_MAP_OPACITY_UV1
            vUvTransformedOpacity = vUv2;
        #else
            vUvTransformedOpacity = uv;
        #endif
        #if USE_MAP_OPACITY_TRANSFORM == PAN
            mat3 transformOpacityMatrix = shOpacity.transform.matrix;
            transformOpacityMatrix[2].xy += (shOpacity.transform.rate * globalTimeSeconds);
            vUvTransformedOpacity = (transformOpacityMatrix * vec3(vUvTransformedOpacity, 1)).xy;
        #elif USE_MAP_OPACITY_TRANSFORM == ROTATE
            vUvTransformedOpacity = rotateUV(
                vUvTransformedOpacity,
                shOpacity.transform.rotation,
                shOpacity.transform.oscillationRate,
                shOpacity.transform.oscillationAmplitude,
                shOpacity.transform.oscillationPhase,
                shOpacity.transform.offsetU,
                shOpacity.transform.offsetV,
                globalTimeSeconds,
                shOpacity.transform.type,
                shOpacity.mapSize
            );
            vUvTransformedOpacity = (shOpacity.transform.matrix * vec3(vUvTransformedOpacity, 1)).xy;
        #elif USE_MAP_OPACITY_TRANSFORM == OSCILLATE
            vUvTransformedOpacity.x = oscillateAxis(
                vUvTransformedOpacity.x,
                shOpacity.transform.rateU,
                shOpacity.transform.phaseU,
                shOpacity.transform.amplitudeU,
                shOpacity.transform.offsetU,
                shOpacity.transform.typeU,
                shOpacity.transform.useLocalTime ? shOpacity.transform.timeSeconds : globalTimeSeconds,
                shOpacity.mapSize.x
            );
            vUvTransformedOpacity.y = oscillateAxis(
                vUvTransformedOpacity.y,
                shOpacity.transform.rateV,
                shOpacity.transform.phaseV,
                shOpacity.transform.amplitudeV,
                shOpacity.transform.offsetV,
                shOpacity.transform.typeV,
                shOpacity.transform.useLocalTime ? shOpacity.transform.timeSeconds : globalTimeSeconds,
                shOpacity.mapSize.y
            );
            vUvTransformedOpacity = (shOpacity.transform.matrix * vec3(vUvTransformedOpacity, 1)).xy;
        #endif
        #ifdef USE_MAP_OPACITY_TRANSFORM_CHAIN
            for (int i = MAX_TRANSFORM_STAGES - 1; i >= 0; i--) {
                if (i >= shOpacity.numInnerTransforms) continue;
                vUvTransformedOpacity = applyTransformStage(vUvTransformedOpacity, shOpacity.innerTransforms[i], globalTimeSeconds, shOpacity.mapSize);
            }
        #endif
    #endif

    #if defined(USE_UV) && defined(USE_MAP_SPECULAR) && defined(USE_MAP_SPECULAR_TRANSFORM)
        #ifdef USE_MAP_SPECULAR_UV1
            vUvTransformedSpecular = vUv2;
        #else
            vUvTransformedSpecular = uv;
        #endif
        #if USE_MAP_SPECULAR_TRANSFORM == PAN
            mat3 transformSpecularMatrix = shSpecular.transform.matrix;
            transformSpecularMatrix[2].xy += (shSpecular.transform.rate * globalTimeSeconds);
            vUvTransformedSpecular = (transformSpecularMatrix * vec3(vUvTransformedSpecular, 1)).xy;
        #elif USE_MAP_SPECULAR_TRANSFORM == ROTATE
            vUvTransformedSpecular = rotateUV(
                vUvTransformedSpecular,
                shSpecular.transform.rotation,
                shSpecular.transform.oscillationRate,
                shSpecular.transform.oscillationAmplitude,
                shSpecular.transform.oscillationPhase,
                shSpecular.transform.offsetU,
                shSpecular.transform.offsetV,
                globalTimeSeconds,
                shSpecular.transform.type,
                shSpecular.mapSize
            );
            vUvTransformedSpecular = (shSpecular.transform.matrix * vec3(vUvTransformedSpecular, 1)).xy;
        #elif USE_MAP_SPECULAR_TRANSFORM == OSCILLATE
            vUvTransformedSpecular.x = oscillateAxis(
                vUvTransformedSpecular.x,
                shSpecular.transform.rateU,
                shSpecular.transform.phaseU,
                shSpecular.transform.amplitudeU,
                shSpecular.transform.offsetU,
                shSpecular.transform.typeU,
                shSpecular.transform.useLocalTime ? shSpecular.transform.timeSeconds : globalTimeSeconds,
                shSpecular.mapSize.x
            );
            vUvTransformedSpecular.y = oscillateAxis(
                vUvTransformedSpecular.y,
                shSpecular.transform.rateV,
                shSpecular.transform.phaseV,
                shSpecular.transform.amplitudeV,
                shSpecular.transform.offsetV,
                shSpecular.transform.typeV,
                shSpecular.transform.useLocalTime ? shSpecular.transform.timeSeconds : globalTimeSeconds,
                shSpecular.mapSize.y
            );
            vUvTransformedSpecular = (shSpecular.transform.matrix * vec3(vUvTransformedSpecular, 1)).xy;
        #endif
        #ifdef USE_MAP_SPECULAR_TRANSFORM_CHAIN
            for (int i = MAX_TRANSFORM_STAGES - 1; i >= 0; i--) {
                if (i >= shSpecular.numInnerTransforms) continue;
                vUvTransformedSpecular = applyTransformStage(vUvTransformedSpecular, shSpecular.innerTransforms[i], globalTimeSeconds, shSpecular.mapSize);
            }
        #endif
    #endif

    #if defined(USE_UV) && defined(USE_MAP_DETAIL) && defined(USE_MAP_DETAIL_TRANSFORM)
        #ifdef USE_MAP_DETAIL_UV1
            vUvTransformedDetail = vUv2;
        #else
            vUvTransformedDetail = uv;
        #endif
        vUvTransformedDetail *= shDetail.scale;
        #if USE_MAP_DETAIL_TRANSFORM == PAN
            mat3 transformDetailMatrix = shDetail.transform.matrix;
            transformDetailMatrix[2].xy += (shDetail.transform.rate * globalTimeSeconds);
            vUvTransformedDetail = (transformDetailMatrix * vec3(vUvTransformedDetail, 1)).xy;
        #elif USE_MAP_DETAIL_TRANSFORM == ROTATE
            vUvTransformedDetail = rotateUV(
                vUvTransformedDetail,
                shDetail.transform.rotation,
                shDetail.transform.oscillationRate,
                shDetail.transform.oscillationAmplitude,
                shDetail.transform.oscillationPhase,
                shDetail.transform.offsetU,
                shDetail.transform.offsetV,
                globalTimeSeconds,
                shDetail.transform.type,
                shDetail.mapSize
            );
            vUvTransformedDetail = (shDetail.transform.matrix * vec3(vUvTransformedDetail, 1)).xy;
        #elif USE_MAP_DETAIL_TRANSFORM == OSCILLATE
            vUvTransformedDetail.x = oscillateAxis(
                vUvTransformedDetail.x,
                shDetail.transform.rateU,
                shDetail.transform.phaseU,
                shDetail.transform.amplitudeU,
                shDetail.transform.offsetU,
                shDetail.transform.typeU,
                shDetail.transform.useLocalTime ? shDetail.transform.timeSeconds : globalTimeSeconds,
                shDetail.mapSize.x
            );
            vUvTransformedDetail.y = oscillateAxis(
                vUvTransformedDetail.y,
                shDetail.transform.rateV,
                shDetail.transform.phaseV,
                shDetail.transform.amplitudeV,
                shDetail.transform.offsetV,
                shDetail.transform.typeV,
                shDetail.transform.useLocalTime ? shDetail.transform.timeSeconds : globalTimeSeconds,
                shDetail.mapSize.y
            );
            vUvTransformedDetail = (shDetail.transform.matrix * vec3(vUvTransformedDetail, 1)).xy;
        #endif
        #ifdef USE_MAP_DETAIL_TRANSFORM_CHAIN
            for (int i = MAX_TRANSFORM_STAGES - 1; i >= 0; i--) {
                if (i >= shDetail.numInnerTransforms) continue;
                vUvTransformedDetail = applyTransformStage(vUvTransformedDetail, shDetail.innerTransforms[i], globalTimeSeconds, shDetail.mapSize);
            }
        #endif
    #endif

    #if defined(USE_UV) && defined(USE_MAP_SPECULAR_MASK) && defined(USE_MAP_SPECULAR_MASK_TRANSFORM)
        #ifdef USE_MAP_SPECULAR_MASK_UV1
            vUvTransformedSpecularMask = vUv2;
        #else
            vUvTransformedSpecularMask = uv;
        #endif
        #if USE_MAP_SPECULAR_MASK_TRANSFORM == PAN
            mat3 transformSpecularMaskMatrix = shSpecularMask.transform.matrix;
            transformSpecularMaskMatrix[2].xy += (shSpecularMask.transform.rate * globalTimeSeconds);
            vUvTransformedSpecularMask = (transformSpecularMaskMatrix * vec3(vUvTransformedSpecularMask, 1)).xy;
        #elif USE_MAP_SPECULAR_MASK_TRANSFORM == ROTATE
            vUvTransformedSpecularMask = rotateUV(
                vUvTransformedSpecularMask,
                shSpecularMask.transform.rotation,
                shSpecularMask.transform.oscillationRate,
                shSpecularMask.transform.oscillationAmplitude,
                shSpecularMask.transform.oscillationPhase,
                shSpecularMask.transform.offsetU,
                shSpecularMask.transform.offsetV,
                globalTimeSeconds,
                shSpecularMask.transform.type,
                shSpecularMask.mapSize
            );
            vUvTransformedSpecularMask = (shSpecularMask.transform.matrix * vec3(vUvTransformedSpecularMask, 1)).xy;
        #elif USE_MAP_SPECULAR_MASK_TRANSFORM == OSCILLATE
            vUvTransformedSpecularMask.x = oscillateAxis(
                vUvTransformedSpecularMask.x,
                shSpecularMask.transform.rateU,
                shSpecularMask.transform.phaseU,
                shSpecularMask.transform.amplitudeU,
                shSpecularMask.transform.offsetU,
                shSpecularMask.transform.typeU,
                shSpecularMask.transform.useLocalTime ? shSpecularMask.transform.timeSeconds : globalTimeSeconds,
                shSpecularMask.mapSize.x
            );
            vUvTransformedSpecularMask.y = oscillateAxis(
                vUvTransformedSpecularMask.y,
                shSpecularMask.transform.rateV,
                shSpecularMask.transform.phaseV,
                shSpecularMask.transform.amplitudeV,
                shSpecularMask.transform.offsetV,
                shSpecularMask.transform.typeV,
                shSpecularMask.transform.useLocalTime ? shSpecularMask.transform.timeSeconds : globalTimeSeconds,
                shSpecularMask.mapSize.y
            );
            vUvTransformedSpecularMask = (shSpecularMask.transform.matrix * vec3(vUvTransformedSpecularMask, 1)).xy;
        #endif
        #ifdef USE_MAP_SPECULAR_MASK_TRANSFORM_CHAIN
            for (int i = MAX_TRANSFORM_STAGES - 1; i >= 0; i--) {
                if (i >= shSpecularMask.numInnerTransforms) continue;
                vUvTransformedSpecularMask = applyTransformStage(vUvTransformedSpecularMask, shSpecularMask.innerTransforms[i], globalTimeSeconds, shSpecularMask.mapSize);
            }
        #endif
    #endif



    // #ifdef USE_TRANSFORMED_SPECULAR
    //     mat3 matrix = transformSpecular.uvSpecularTransform;
    //     vUvSpecular = uv;
    //     #ifdef USE_SPECULAR_PAN
    //         matrix[2].xy *= (transformSpecular.specularTransformRate * globalTime) / transformSpecular.mapSpecularSize;
    //     #endif
    //     #ifdef USE_SPECULAR_ROTATE
    //     // matrix = mat3(
    //     //     1, 1, 0,
    //     //     0, 1, 0,
    //     //     0, 0, 1
    //     // );
    //     // matrix[2].xy *= (10.0 * globalTime) / transformSpecular.mapSpecularSize;
    //     // vUvSpecular = uv * globalTime;
    //     vUvSpecular -= vec2(25) / transformSpecular.mapSpecularSize;

    //     vec2 xy = globalTime / transformSpecular.mapSpecularSize;

    //     matrix[0].xy += vec2(+cos(xy.x), -sin(xy.y));
    //     matrix[1].xy += vec2(+sin(xy.x), +cos(xy.y));

    //     vUvSpecular = (matrix * vec3(vUvSpecular, 1)).xy;
    //     vUvSpecular += vec2(25) / transformSpecular.mapSpecularSize;
    //     #endif
    //     vUvSpecular = (matrix * vec3(vUvSpecular, 1)).xy;
    // #endif

    #include <color_vertex>
    #if defined ( USE_ENVMAP ) || defined ( USE_SKINNING ) || defined( HAS_LIGHTS ) || defined( USE_ACTOR_LIGHTS ) || defined(USE_SKILL_LIGHTS) || defined(USE_AUTHORED_PROJECTOR)
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #if defined(USE_SKINNING) && defined(USE_EXTENDED_BONE_INFLUENCES)
            mat4 skinMatrix = mat4(0.0);
            skinMatrix += skinWeight.x * boneMatX;
            skinMatrix += skinWeight.y * boneMatY;
            skinMatrix += skinWeight.z * boneMatZ;
            skinMatrix += skinWeight.w * boneMatW;
            mat4 boneMat4, boneMat5, boneMat6, boneMat7;
            #ifdef USE_PAWN_CROWD
            if (pawnCrowdExtendedWeights)
            #endif
            {
                boneMat4 = getBoneMatrix(skinIndex2.x);
                boneMat5 = getBoneMatrix(skinIndex2.y);
                boneMat6 = getBoneMatrix(skinIndex2.z);
                boneMat7 = getBoneMatrix(skinIndex2.w);
                skinMatrix += skinWeight2.x * boneMat4;
                skinMatrix += skinWeight2.y * boneMat5;
                skinMatrix += skinWeight2.z * boneMat6;
                skinMatrix += skinWeight2.w * boneMat7;
            }
            skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;

            objectNormal = vec4(skinMatrix * vec4(objectNormal, 0.0)).xyz;

            #ifdef USE_TANGENT
                objectTangent = vec4(skinMatrix * vec4(objectTangent, 0.0)).xyz;
            #endif
        #else
            #include <skinnormal_vertex>
        #endif
        #include <defaultnormal_vertex>
    #endif
    #include <begin_vertex>
    #ifdef USE_STATIC_MESH_LOD
        transformed = applyStaticMeshLod(transformed);
    #endif
    #ifdef USE_SWAY
        float swayPivotZ = sway.x;
        float swayPeriod = sway.y;
        float swayMaxAngle = sway.z;
        float swayPhase = sway.w;

        if (swayPeriod > 0.0 && swayMaxAngle != 0.0) {
            // Engine 0x10554df3 advances 0.05 per draw; use 60 draws/second without FPS dependence.
            float swayAngle = sin(globalTimeSeconds * 3.0 / swayPeriod * PI + swayPhase) * radians(swayMaxAngle);
            float swayHeight = max(transformed.z - swayPivotZ, 0.0);
            transformed.xy += vec2(cos(swayPhase), sin(swayPhase)) * tan(swayAngle) * swayHeight;
        }
    #endif
    #include <morphtarget_vertex>
    #if defined(USE_SKINNING) && defined(USE_EXTENDED_BONE_INFLUENCES)
        vec4 skinVertex = bindMatrix * vec4(transformed, 1.0);

        vec4 skinned = vec4(0.0);
        skinned += boneMatX * skinVertex * skinWeight.x;
        skinned += boneMatY * skinVertex * skinWeight.y;
        skinned += boneMatZ * skinVertex * skinWeight.z;
        skinned += boneMatW * skinVertex * skinWeight.w;
        #ifdef USE_PAWN_CROWD
        if (pawnCrowdExtendedWeights)
        #endif
        {
            skinned += boneMat4 * skinVertex * skinWeight2.x;
            skinned += boneMat5 * skinVertex * skinWeight2.y;
            skinned += boneMat6 * skinVertex * skinWeight2.z;
            skinned += boneMat7 * skinVertex * skinWeight2.w;
        }

        transformed = (bindMatrixInverse * skinned).xyz;
    #else
        #include <skinning_vertex>
    #endif
    #ifdef USE_ACTOR_LIGHTS
        vec3 actorPosition = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        vec3 actorNormal = inverseTransformDirection( normalMatrix * objectNormal, viewMatrix );
        #ifdef USE_PAWN_CROWD
            vec4 pawnCrowdAmbient = fetchPawnCrowd(pawnCrowdDynamic, pawnCrowdLight);
            vec4 pawnCrowdModifier = fetchPawnCrowd(pawnCrowdDynamic, pawnCrowdLight + 1);
            vec3 actorLighting = pawnCrowdAmbient.rgb;

            vPawnTexModifierColor = pawnCrowdModifier.yzw;

            for ( int i = 0; i < NUM_ACTOR_LIGHTS; i++ ) {
                if ( i >= int(pawnCrowdModifier.x) ) break;

                int pawnCrowdRow = pawnCrowdLight + 2 + i * 4;
                vec4 lightPosition = fetchPawnCrowd(pawnCrowdDynamic, pawnCrowdRow), lightDirection = fetchPawnCrowd(pawnCrowdDynamic, pawnCrowdRow + 1);
                vec4 lightColor = fetchPawnCrowd(pawnCrowdDynamic, pawnCrowdRow + 2), lightAttenuation = fetchPawnCrowd(pawnCrowdDynamic, pawnCrowdRow + 3);
                ActorLight actorLight = ActorLight( lightPosition.xyz, lightDirection.xyz, lightColor.rgb, lightPosition.w, lightDirection.w, int( lightColor.w ), lightAttenuation.x > 0.5, lightAttenuation.yz );
                actorLighting += actorLight.color * ( actorLightIntensity( actorLight, actorPosition, actorNormal ) * pawnCrowdAmbient.a * 0.5 );
            }
        #else
        vec3 actorLighting = actorAmbient;

        for ( int i = 0; i < NUM_ACTOR_LIGHTS; i++ ) {
            if ( i >= numActorLights ) break;

            // SampleIntensity carries UE's own x2; D3D hardware lighting has none, it is just
            // Diffuse * atten * N.L - so halve to land on the term the baked static-mesh pass produces
            ActorLight actorLight = ActorLight(
                actorLightPositions[i],
                actorLightDirections[i],
                actorLightColors[i],
                actorLightParameters[i].x,
                actorLightParameters[i].y,
                int( actorLightParameters[i].z ),
                actorLightParameters[i].w > 0.5,
                actorLightAttenuations[i]
            );
            actorLighting += actorLight.color * ( actorLightIntensity( actorLight, actorPosition, actorNormal ) * actorScaledGlow * 0.5 );
        }
        #endif

        vLitColor = clamp( actorLighting, 0.0, 1.0 );
    #endif
    #if defined(USE_PROJECTOR_RECEIVER) && !defined(USE_ACTOR_LIGHTS) && !defined(NO_SHADOW_RECEIVE)
        #ifdef NUM_PROJECTOR_INSTANCES
        vShadowInstance = gl_InstanceID;
        #endif
        vShadowCoord = shadowMatrix * modelMatrix * vec4( transformed, 1.0 );
    #ifdef USE_PROJECTOR_RECEIVER
        vProjectorNormal = normalize(normalMatrix * normal);
    #endif
    #endif
    #ifdef USE_SKILL_LIGHTS
        vec4 skillLightPosition = vec4(transformed, 1.0);
        #ifdef USE_BATCHING
            skillLightPosition = batchingMatrix * skillLightPosition;
        #endif
        #ifdef USE_INSTANCING
            skillLightPosition = instanceMatrix * skillLightPosition;
        #endif
        vSkillLightPosition = (modelMatrix * skillLightPosition).xyz;
        vSkillLightNormal = inverseTransformDirection(transformedNormal, viewMatrix);
    #endif
    #ifdef USE_AUTHORED_PROJECTOR
        vec4 projectorPosition = modelMatrix * vec4(transformed, 1.0);
        vAuthoredProjection = projectorMatrix * projectorPosition;
        vAuthoredProjectorWorld = projectorPosition.xyz;
        vAuthoredProjectorNormal = projectorNormalMatrix * normalize(transformedNormal);
    #endif
    #include <project_vertex>
    #ifdef USE_TERRAIN_DECORATION_FADE
        float terrainDecorationFadeRangeSize = max(terrainDecorationFadeRange.y - terrainDecorationFadeRange.x, 1.0);
        vTerrainDecorationDistance = length(mvPosition.xyz);
        float terrainDecorationFadeDistance = clamp((vTerrainDecorationDistance - terrainDecorationFadeRange.x) / terrainDecorationFadeRangeSize, 0.0, 1.0);
        vTerrainDecorationFade = 1.0 - terrainDecorationFadeDistance * terrainDecorationFadeDistance * (3.0 - 2.0 * terrainDecorationFadeDistance);
    #endif
    #include <logdepthbuf_vertex>
    #include <clipping_planes_vertex>
    #include <worldpos_vertex>
    #include <envmap_vertex>
    #ifdef USE_PAWN_MATERIALS
        vPawnSpecularUv = (viewMatrix * vec4(vReflect, 0.0)).xy * 0.5 + 0.5;
        vPawnWorldSpecularUv = vReflect.xy * 0.5 + 0.5;
    #endif

    // TCS_CameraEnvMapCoords feeds D3D the camera-space reflection vector, TCS_WorldEnvMapCoords
    // transposes WorldToCamera back out of it (D3DMaterialState.cpp line 452). Shine0 is a 64x64
    // clamped sphere map, so the [-1,1] vector is biased to cover it once instead of clamping to its edge
    #ifdef USE_MAP_DIFFUSE_TRANSFORM
        #if USE_MAP_DIFFUSE_TRANSFORM == ENVMAP
            vUvTransformedDiffuse = ( viewMatrix * vec4( vReflect, 0.0 ) ).xy * 0.5 + 0.5;
        #elif USE_MAP_DIFFUSE_TRANSFORM == ENVMAPWORLD
            vUvTransformedDiffuse = vReflect.xy * 0.5 + 0.5;
        #endif
    #endif

    #ifdef USE_MAP_OPACITY_TRANSFORM
        #if USE_MAP_OPACITY_TRANSFORM == ENVMAP
            vUvTransformedOpacity = ( viewMatrix * vec4( vReflect, 0.0 ) ).xy * 0.5 + 0.5;
        #elif USE_MAP_OPACITY_TRANSFORM == ENVMAPWORLD
            vUvTransformedOpacity = vReflect.xy * 0.5 + 0.5;
        #endif
    #endif

    #ifdef USE_MAP_SPECULAR_TRANSFORM
        #if USE_MAP_SPECULAR_TRANSFORM == ENVMAP
            vUvTransformedSpecular = ( viewMatrix * vec4( vReflect, 0.0 ) ).xy * 0.5 + 0.5;
        #elif USE_MAP_SPECULAR_TRANSFORM == ENVMAPWORLD
            vUvTransformedSpecular = vReflect.xy * 0.5 + 0.5;
        #endif
    #endif

    #ifdef USE_MAP_SPECULAR_MASK_TRANSFORM
        #if USE_MAP_SPECULAR_MASK_TRANSFORM == ENVMAP
            vUvTransformedSpecularMask = ( viewMatrix * vec4( vReflect, 0.0 ) ).xy * 0.5 + 0.5;
        #elif USE_MAP_SPECULAR_MASK_TRANSFORM == ENVMAPWORLD
            vUvTransformedSpecularMask = vReflect.xy * 0.5 + 0.5;
        #endif
    #endif

    #ifdef USE_MAP_DETAIL_TRANSFORM
        #if USE_MAP_DETAIL_TRANSFORM == ENVMAP
            vUvTransformedDetail = ( viewMatrix * vec4( vReflect, 0.0 ) ).xy * 0.5 + 0.5;
        #elif USE_MAP_DETAIL_TRANSFORM == ENVMAPWORLD
            vUvTransformedDetail = vReflect.xy * 0.5 + 0.5;
        #endif
        #if USE_MAP_DETAIL_TRANSFORM == ENVMAP || USE_MAP_DETAIL_TRANSFORM == ENVMAPWORLD
            vUvTransformedDetail *= shDetail.scale;
        #endif
    #endif

    // #ifdef USE_DIRECTIONAL_AMBIENT
    ///     #include <lights_lambert_vertex>
    //     // vViewPosition = -mvPosition.xyz;

    //     getDirectionalAmbientLightInfo( directionalAmbient, geometry, directLight );

    //     vec3 lightDir = -normalize(mat3(viewMatrix) * directLight.direction);

    //     dotNL = dot( geometry.normal, lightDir );
    //     directLightColor_Diffuse = directLight.color * directionalAmbient.brightness;
    //     vLightFront += saturate( dotNL ) * directLightColor_Diffuse;
    //     #ifdef DOUBLE_SIDED
    //         vLightBack += saturate( - dotNL ) * directLightColor_Diffuse;
    //     #endif
    // #endif

    #include <fog_vertex>
    #if defined(USE_ENHANCED_FOG) && defined(USE_LIT_ATTRIBUTES)
        vHazeDensity = 0.0;
        if (actorRangeIgnored > 0.0) {
            // Mean density along the sightline through exponentially thinning haze.
            float height = max(dot(viewMatrix[2].xyz, mvPosition.xyz) / 1300.0, 0.001);
            vHazeDensity = 1.6 * (1.0 - exp(-height)) / height;
        }
    #endif
    #ifdef USE_RANGE_FADE
        #ifdef USE_RANGE_FADE_FRAGMENT
            vRangeOffset = (vec4(mvPosition.xyz - (viewMatrix * vec4(clippingSphere.xyz, 1.0)).xyz, 0.0) * viewMatrix).xy;
            vRangeAlpha = sectorFade;
        #else
            vRangeAlpha = (clippingSphere.w - length((vec4(mvPosition.xyz - (viewMatrix * vec4(clippingSphere.xyz, 1.0)).xyz, 0.0) * viewMatrix).xy)) / clippingFade;
            #ifdef USE_LIT_ATTRIBUTES
                vRangeAlpha = max(actorRangeIgnored, vRangeAlpha);
            #endif
            #ifdef USE_INDOOR_RANGE_IGNORED
                vRangeAlpha = max(indoorRangeIgnored, vRangeAlpha);
            #endif
            vRangeAlpha = min(vRangeAlpha, sectorFade);
        #endif
    #endif
}
