// L2.shaders.trace draw 13321990, RGB cutoff after the quarter-size point copy.
in vec2 vUv;
uniform sampler2D tScene;
uniform float cutoff;
out vec4 outputColor;

void main() {
    ivec2 pixel = ivec2(vUv * vec2(textureSize(tScene, 0)));
    vec3 color = texelFetch(tScene, pixel, 0).rgb;
    outputColor = vec4(floor(max(color - cutoff, 0.0) * 255.0) / 255.0, 1.0);
}
