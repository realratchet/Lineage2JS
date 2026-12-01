// L2.shaders.trace draw 13321843, five samples per cell on a 64x64 grid.
uniform sampler2D tScene;
out vec4 outputColor;

float logLuminance(vec2 uv) {
    vec3 color = texture(tScene, uv).rgb;
    return log(max(dot(color, vec3(0.27, 0.67, 0.06)), 0.0) + 0.0001);
}

void main() {
    vec2 texel = 1.0 / vec2(textureSize(tScene, 0));
    vec2 cell = floor(gl_FragCoord.xy) * 4.0;
    vec2 dx = vec2(texel.x, 0.0);
    vec2 dy = vec2(0.0, texel.y);
    float sum = 0.0;
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
        vec2 uv = (cell + vec2(float(x), float(y)) + 0.5) / 64.0;
        sum += logLuminance(uv) + logLuminance(uv - dx) + logLuminance(uv + dx)
            + logLuminance(uv - dy) + logLuminance(uv + dy);
    }
    outputColor = vec4(packValue((sum / 80.0 + 10.0) / 22.0), 0.0, 1.0);
}
