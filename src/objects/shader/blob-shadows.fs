#include <fog_pars_fragment>
#include <fog_info>
#include <logdepthbuf_pars_fragment>
varying vec3 shadow;
varying float vRangeAlpha;

void main() {
    if (vRangeAlpha <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
    #include <logdepthbuf_fragment>
    float falloff = max(0.0, 1.0 - dot(shadow.xy, shadow.xy));
    gl_FragColor = vec4(0.0, 0.0, 0.0, 0.42 * shadow.z * falloff * falloff * getShadowVisibility());
}
