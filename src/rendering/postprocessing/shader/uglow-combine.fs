in vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform sampler2D tBlurred;
uniform sampler2D tDepth;
uniform bool testDepth;
uniform float farDepth;
uniform float opacity;
out vec4 outputColor;

void main() {
    vec4 base = texture(tScene, vUv);
    vec3 color = min(base.rgb + texture(tBloom, vUv).rgb, 1.0);
    // L2.shaders.trace draw 9752371 tests the soft-focus quad at the far plane.
    if (!testDepth || texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r == farDepth)
        color = mix(color, texture(tBlurred, vUv).rgb, opacity);
    outputColor = vec4(color, base.a);
}
