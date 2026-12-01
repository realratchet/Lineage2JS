// L2.shaders.trace draw 13322069, four bilinear taps on the half-size point copy.
uniform sampler2D tScene;
uniform vec2 halfSize;
out vec4 outputColor;

void main() {
    vec2 sourceSize = vec2(textureSize(tScene, 0));
    vec2 center = gl_FragCoord.xy;
    vec3 color = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 uv = clamp(center + vec2(float(x), float(y)), vec2(0.5), halfSize - 0.5) / halfSize;
        float weight = (2.0 - float(abs(x))) * (2.0 - float(abs(y)));
        color += texelFetch(tScene, ivec2(uv * sourceSize), 0).rgb * weight;
    }
    outputColor = vec4(color / 16.0, 1.0);
}
