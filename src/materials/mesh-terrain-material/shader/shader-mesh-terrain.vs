invariant gl_Position;

#if defined(USE_WORLD_SKILL_LIGHTS) && !defined(USE_PROJECTOR_RECEIVER)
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
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
varying float vRangeAlpha;
#ifdef USE_ENHANCED_FOG
varying float vElevation;
#endif
uniform vec4 clippingSphere;
uniform float clippingFade;
attribute float sectorFade;
varying float vSectorFade;
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>

#ifdef USE_PROJECTOR_RECEIVER
uniform mat4 shadowMatrix;
#ifdef NUM_PROJECTOR_INSTANCES
uniform mat4 shadowMatrices[NUM_PROJECTOR_INSTANCES];
flat varying int vShadowInstance;
#define shadowMatrix shadowMatrices[gl_InstanceID]
#endif
varying vec4 vShadowCoord;
#endif

// gl_VertexID (vertex index)

// varying float vVertexIndex;

// #ifdef USE_UV
//     varying vec2 vUv;
// #endif

// #ifdef USE_UV_2
//     attribute vec2 uv2;
//     varying vec2 vUv2;
// #endif

// #ifdef USE_UV_3
//     attribute vec2 uv3;
//     varying vec2 vUv3;
// #endif

// #ifdef USE_UV_4
//     attribute vec2 uv4;
//     varying vec2 vUv4;
// #endif

// #ifdef USE_UV_5
//     attribute vec2 uv5;
//     varying vec2 vUv5;
// #endif

// #ifdef USE_UV_6
//     attribute vec2 uv6;
//     varying vec2 vUv6;
// #endif

// #ifdef USE_UV_7
//     attribute vec2 uv7;
//     varying vec2 vUv7;
// #endif

// #ifdef USE_UV_8
//     attribute vec2 uv8;
//     varying vec2 vUv8;
// #endif

// #ifdef USE_UV_9
//     attribute vec2 uv9;
//     varying vec2 vUv9;
// #endif

// #if defined(USE_UV) || defined(USE_UV_2) || defined(USE_UV_3) || defined(USE_UV_4) || defined(USE_UV_5) || defined(USE_UV_6) || defined(USE_UV_7) || defined(USE_UV_8) || defined(USE_UV_9)
//     uniform mat3 uvTransform;
// #endif

#ifdef USE_UV_TEXTURE
    uniform vec2 uvsSize;
    #ifdef USE_UV_TEXTURE_ARRAY
        uniform highp sampler2DArray uvsMap;
    #else
        uniform sampler2D uvsMap;
    #endif
    uniform mat3 uvTransform;
    uniform sampler2D tex;
    
    varying vec2 vUv[UV_COUNT];
    attribute float terrainIndex;
#endif

void main() {
    // #ifdef USE_UV
    //     vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
    // #endif

    // #ifdef USE_UV_2
    //     vUv2 = ( uvTransform * vec3( uv2, 1 ) ).xy;
    // #endif

    // #ifdef USE_UV_3
    //     vUv3 = ( uvTransform * vec3( uv3, 1 ) ).xy;
    // #endif

    // #ifdef USE_UV_4
    //     vUv4 = ( uvTransform * vec3( uv4, 1 ) ).xy;
    // #endif

    // #ifdef USE_UV_5
    //     vUv5 = ( uvTransform * vec3( uv5, 1 ) ).xy;
    // #endif

    // #ifdef USE_UV_6
    //     vUv6 = ( uvTransform * vec3( uv6, 1 ) ).xy;
    // #endif

    // #ifdef USE_UV_7
    //     vUv7 = ( uvTransform * vec3( uv7, 1 ) ).xy;
    // #endif

    // #ifdef USE_UV_8
    //     vUv8 = ( uvTransform * vec3( uv8, 1 ) ).xy;
    // #endif

    // #ifdef USE_UV_9
    //     vUv9 = ( uvTransform * vec3( uv9, 1 ) ).xy;
    // #endif

    #include <color_vertex>
    #if defined ( USE_ENVMAP ) || defined ( USE_SKINNING ) || defined(USE_SKILL_LIGHTS)
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
    #endif
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    #ifdef USE_PROJECTOR_RECEIVER
        #ifdef NUM_PROJECTOR_INSTANCES
        vShadowInstance = gl_InstanceID;
        #endif
        vShadowCoord = shadowMatrix * modelMatrix * vec4( transformed, 1.0 );
        vProjectorNormal = normalize(normalMatrix * normal);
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
    #include <project_vertex>
    #include <logdepthbuf_vertex>
    #include <clipping_planes_vertex>
    #include <worldpos_vertex>
    #include <envmap_vertex>
    #include <fog_vertex>
    #ifdef USE_ENHANCED_FOG
        vElevation = dot(viewMatrix[2].xyz, mvPosition.xyz);
    #endif
    vRangeAlpha = (clippingSphere.w - length((vec4(mvPosition.xyz - (viewMatrix * vec4(clippingSphere.xyz, 1.0)).xyz, 0.0) * viewMatrix).xy)) / clippingFade;
    vSectorFade = sectorFade;

    #ifdef USE_UV_TEXTURE
        #ifdef USE_UV_TEXTURE_ARRAY
            float segment = floor((terrainIndex + 0.5) / uvsSize.x);
            float u = (terrainIndex - segment * uvsSize.x + 0.5) / uvsSize.x;
        #else
            float u = (terrainIndex + 0.5) / uvsSize.x;
        #endif

        #pragma unroll_loop_start
        for(int i = 0; i < UV_COUNT; i++) {
            float v = (float(i) + 0.5) / float(uvsSize.y);

            #ifdef USE_UV_TEXTURE_ARRAY
                vUv[i] = (uvTransform * vec3(texture(uvsMap, vec3(u, v, segment)).xy, 1.0)).xy;
            #else
                vUv[i] = (uvTransform * vec3(texture2D(uvsMap, vec2(u, v)).xy, 1.0)).xy;
            #endif
        }
        #pragma unroll_loop_end
    #endif
}