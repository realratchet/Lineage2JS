#if defined(USE_WORLD_SKILL_LIGHTS) && !defined(USE_PROJECTOR_RECEIVER)
#define USE_SKILL_LIGHTS
#endif
uniform vec3 diffuse;
uniform float opacity;
#ifndef FLAT_SHADED
    varying vec3 vNormal;
#endif
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
// #include <uv_pars_fragment>
// #include <uv2_pars_fragment>
// #include <map_pars_fragment>
// #include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <cube_uv_reflection_fragment>
#include <fog_pars_fragment>
#include <fog_info>
varying float vRangeAlpha;
#ifdef USE_ENHANCED_FOG
varying float vElevation;
uniform float terrainHaze;
#endif
varying float vSectorFade;
// #include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>

#ifdef USE_PROJECTOR_RECEIVER
uniform sampler2D shadowMap;
#ifdef NUM_PROJECTOR_INSTANCES
uniform sampler2D shadowMaps[NUM_PROJECTOR_INSTANCES];
flat varying int vShadowInstance;
#endif
uniform float shadowDarkness;
uniform float shadowActive;
varying vec4 vShadowCoord;
#endif

#ifdef USE_UV_TEXTURE
    #pragma params_include_layers

    vec4 addLayer(vec4 foreground, vec4 background) {
        return foreground * foreground.a + background * (1.0 - foreground.a);
    }

    varying vec2 vUv[UV_COUNT];
#endif

#ifdef USE_PROJECTOR_RECEIVER
    #include <projector_receiver>
#endif

#include <skill_light>

void main() {
    #include <clipping_planes_fragment>
    float ditherNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (vSectorFade <= ditherNoise) discard;
    vec4 diffuseColor = vec4( diffuse, opacity );
    #include <logdepthbuf_fragment>

    #ifdef USE_UV_TEXTURE
        vec4 layer, layerMask;
        vec4 texelDiffuse = vec4(1.0);
        #pragma include_layers
    #else
        vec4 texelDiffuse = vec4(1.0);
    #endif

    diffuseColor.rgb *= texelDiffuse.rgb;

    #ifdef TERRAIN_OVERLAY
        diffuseColor.a *= texelDiffuse.a;
    #endif

    #ifdef USE_SKILL_LIGHTS
        vec3 skillLightDiffuse = diffuseColor.rgb;
    #endif
    #include <color_fragment>

    // D3DTOP_MODULATE2X: ATerrainInfo::Render (0x9bdfb8) passes EnableLighting Modulate2X=1
    diffuseColor.rgb *= 2.0;

    #include <alphatest_fragment>
    #ifdef USE_PROJECTOR_RECEIVER
        if (vRangeAlpha <= ditherNoise) discard;
        gl_FragColor = getProjectorShadow();
        return;
    #endif
    ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
    #ifdef USE_LIGHTMAP
        vec4 lightMapTexel= texture2D( lightMap, vUv2 );
        reflectedLight.indirectDiffuse += lightMapTexelToLinear( lightMapTexel ).rgb * lightMapIntensity;
    #else
        reflectedLight.indirectDiffuse += vec3( 1.0 );
    #endif
    #include <aomap_fragment>
    reflectedLight.indirectDiffuse *= diffuseColor.rgb;
    vec3 outgoingLight = reflectedLight.indirectDiffuse;

    #ifdef USE_SKILL_LIGHTS
        outgoingLight += getSkillLight() * skillLightDiffuse;
    #endif

    #include <envmap_fragment>
    #include <opaque_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef USE_ENHANCED_FOG
        float fog = smoothstep(fogNear, fogFar, vFogDepth);
        float rangeFog = vRangeAlpha <= ditherNoise ? 1.0 : fog; // stays opaque so it still occludes bIgnoredRange meshes
        if (terrainHaze > 0.0) {
            float density = mix(1.7, 1.05, smoothstep(-750.0, 2700.0, vElevation));
            float distanceFog = 1.0 - exp(-density * getHazeDepth(vFogDepth, fogNear, fogFar));
            rangeFog = mix(rangeFog, distanceFog, terrainHaze * smoothstep(0.2, 0.8, fog));
        }
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, rangeFog);
        if (fogInfoTexel.x > 0.0) {
            vec4 mist = getFogInfo(vFogDepth / fogFar);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, mist.rgb, mist.a);
        }
    #else
        #include <fog_fragment>
        if (vRangeAlpha <= ditherNoise) gl_FragColor.rgb = fogColor;
    #endif
    #include <premultiplied_alpha_fragment>
    #include <dithering_fragment>
}
