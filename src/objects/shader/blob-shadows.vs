#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
uniform vec4 clippingSphere;
uniform float clippingFade;
attribute vec4 centerRadius;
attribute vec3 slopeAlpha;
varying vec3 shadow;
varying float vRangeAlpha;

void main() {
    vec2 offset = position.xy * centerRadius.w;
    vec3 world = centerRadius.xyz + vec3(offset, dot(offset, slopeAlpha.xy));
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    #include <logdepthbuf_vertex>
    vRangeAlpha = (clippingSphere.w - distance(world.xy, clippingSphere.xy)) / clippingFade;
    shadow = vec3(position.xy, slopeAlpha.z);
}
