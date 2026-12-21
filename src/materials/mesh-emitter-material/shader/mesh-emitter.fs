uniform vec3 diffuse;
uniform float opacity;
uniform sampler2D map;
uniform float rangeFade;

varying vec2 vUv;
#ifdef USE_PARTICLE_INSTANCING
varying vec4 vInstanceTint;
#endif

#include <common>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <fog_pars_fragment>
#include <fog_info>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>

void main() {
    #include <clipping_planes_fragment>
    if (rangeFade < 1.0 && rangeFade <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
    
    vec4 texelColor = texture2D( map, vUv );
    vec4 diffuseColor = vec4( diffuse, opacity );
    
    diffuseColor *= texelColor;
    #ifdef USE_PARTICLE_INSTANCING
        diffuseColor *= vInstanceTint;
    #endif
    
    #include <logdepthbuf_fragment>
    #include <color_fragment>
    
    gl_FragColor = diffuseColor;
    
    #include <l2_fog_fragment>
    
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
