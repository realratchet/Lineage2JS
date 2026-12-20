attribute vec4 volumeSphere;
attribute vec4 volumeColor;
uniform float fogFar;

varying vec3 vRay;
flat varying vec4 vSphere;
flat varying vec4 vColor;
flat varying float vDepth;

void main() {
    float slice = mod(float(gl_InstanceID), 16.0);
    vec2 tile = vec2(mod(slice, 4.0), floor(slice * 0.25));
    vec3 center = (viewMatrix * vec4(volumeSphere.xyz, 1.0)).xyz;
    float radius = volumeSphere.w;
    vDepth = fogFar * slice / 15.0;
    vSphere = vec4(center, radius);
    vColor = volumeColor;

    vec2 scale = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
    vec2 corner = position.xy * sign(scale);
    vec2 edge = center.xy + corner * radius;
    vec2 slope = edge / max(vec2(1.0), -center.z - sign(corner * edge) * radius);
    vec2 ndc = clamp(slope * scale - projectionMatrix[2].xy, -1.0, 1.0);
    vRay = vec3((ndc + projectionMatrix[2].xy) / scale, -1.0);
    gl_Position = vec4((ndc + 1.0 + 2.0 * tile) * 0.25 - 1.0, 0.0, 1.0);
    if (slice == 0.0 || -center.z - radius >= vDepth || center.z >= radius) gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
}
