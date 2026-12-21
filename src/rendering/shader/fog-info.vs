attribute vec4 volumeSphere;
attribute vec4 volumeColor;
attribute vec4 volumeSky;
uniform float fogFar;

varying vec3 vRay;
flat varying vec4 vSphere;
flat varying vec4 vColor;
flat varying float vDepth;
flat varying int vSky;

void main() {
    float slice = mod(float(gl_InstanceID), 16.0);
    vec2 tile = vec2(mod(slice, 4.0), floor(slice * 0.25));
    bool sky = slice == 0.0;
    vec3 positionWorld = volumeSphere.xyz;
    if (!sky) positionWorld.z -= volumeSphere.w * 0.45;
    vec3 center = (viewMatrix * vec4(positionWorld, 1.0)).xyz;
    float radius = volumeSphere.w;
    vSky = sky ? 1 : 0;
    float depth = slice <= 12.0 ? slice / 12.0 : 1.0 + (slice - 12.0) / 3.0;
    vDepth = fogFar * (sky ? 2.0 : depth);
    vSphere = vec4(center, radius);
    vColor = sky ? volumeSky : volumeColor;

    vec2 scale = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
    vec2 corner = position.xy * sign(scale);
    vec2 edge = center.xy + corner * radius;
    vec2 slope = edge / max(vec2(1.0), -center.z - sign(corner * edge) * radius);
    vec2 ndc = clamp(slope * scale - projectionMatrix[2].xy, -1.0, 1.0);
    vRay = vec3((ndc + projectionMatrix[2].xy) / scale, -1.0);
    gl_Position = vec4((ndc + 1.0 + 2.0 * tile) * 0.25 - 1.0, 0.0, 1.0);
    if (vColor.a == 0.0 || -center.z - radius >= vDepth || center.z >= radius) gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
}
