// L2.shaders.trace draw 13322101 composites sweep 3; sweep 4 writes the other target.
in vec2 vUv;
uniform sampler2D tBright;
uniform vec2 stepUV;
uniform float bloomScale;
out vec4 outputColor;
const float weights[7] = float[7](0.199471, 0.176033, 0.120985, 0.064759, 0.026995, 0.008764, 0.002216);

void main() {
    vec3 color = weights[0] * texture(tBright, vUv).rgb;
    for (int i = 1; i <= 6; i++) {
        vec2 offset = stepUV * float(i);
        color += weights[i] * (texture(tBright, vUv + offset).rgb + texture(tBright, vUv - offset).rgb);
    }
    outputColor = vec4(color * bloomScale, 1.0);
}
