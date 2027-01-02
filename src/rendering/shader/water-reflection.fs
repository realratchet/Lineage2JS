#include <logdepthbuf_pars_fragment>
#include <fog_pars_fragment>
#include <fog_info>

uniform sampler2D bumpMap;
uniform sampler2D reflectionMap;
uniform vec2 bumpRotation;
uniform float waterAspect;
uniform vec4 waterColor;

varying vec2 vBumpUv;
varying vec3 vCameraPosition;

void main() {
    #include <logdepthbuf_fragment>
    // SetWaterMaterial (C2 D3DDrv 0x100047b0): BUMPENVMAP, camera-space projected reflection, BLENDTEXTUREALPHA.
    vec2 bump = texture2D(bumpMap, vBumpUv).rg;
    vec2 offset = mat2(bumpRotation, bumpRotation.yx) * bump;
    vec2 projected = vec2(0.5, 0.505) + 1.08 * vec2(1.0, waterAspect) * vCameraPosition.xy / vCameraPosition.z;
    vec3 reflection = texture2D(reflectionMap, projected + offset).rgb;
    gl_FragColor = vec4(mix(reflection, waterColor.rgb, waterColor.a), waterColor.a);
    #include <l2_fog_fragment>
}
