#include <common>
#include <logdepthbuf_pars_vertex>
#include <fog_pars_vertex>

varying vec2 vBumpUv;
varying vec3 vCameraPosition;

void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vBumpUv = uv;
    vCameraPosition = mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
}
