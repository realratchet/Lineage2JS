uniform sampler2D tAO;
uniform vec2 aoSize;

float filterGTAO(ivec2 pixel) {
    float depth = viewDepth(pixel);
    if (depth == 0.0 || depth >= 4800.0) return 0.0;
    float occlusion = 2.0 * texelFetch(tAO, pixel, 0).r, weight = 2.0;
    for (int i = 0; i < 4; i++) {
        ivec2 axis = i < 2 ? ivec2(1, 0) : ivec2(0, 1);
        ivec2 neighbor = clamp(pixel + axis * (i % 2 == 0 ? 1 : -1), ivec2(0), ivec2(depthSize) - 1);
        float neighborDepth = viewDepth(neighbor);
        if (neighborDepth == 0.0) continue;
        float w = 1.0 - smoothstep(1.0, 6.0, abs(neighborDepth - depth));
        occlusion += w * texelFetch(tAO, neighbor, 0).r;
        weight += w;
    }
    return occlusion / weight;
}

void main() {
    ivec2 pixel = depthPixel(vUv);
    if (gtao) {
        gl_FragColor = vec4(vec3(1.0 - filterGTAO(pixel)), 1.0);
        return;
    }
    if (all(equal(aoSize, depthSize))) {
        gl_FragColor = vec4(vec3(1.0 - texelFetch(tAO, pixel, 0).r), 1.0);
        return;
    }

    float depth = viewDepth(pixel);
    float occlusion = 0.0, weight = 0.0;
    if (depth > 0.0 && depth < 4800.0) {
        vec2 aoPixel = vUv * aoSize - 0.5;
        vec2 base = floor(aoPixel), fraction = fract(aoPixel);
        for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) {
            vec2 offset = vec2(float(x), float(y));
            vec2 uv = (base + offset + 0.5) / aoSize;
            float sampleDepth = viewDepth(depthPixel(uv));
            if (sampleDepth == 0.0) continue;
            vec2 blend = mix(1.0 - fraction, fraction, offset);
            float edge = 1.0 - smoothstep(2.0, clamp(depth * 0.006, 6.0, 18.0), abs(depth - sampleDepth));
            float w = blend.x * blend.y * edge;
            occlusion += w * texture2D(tAO, uv).r;
            weight += w;
        }
    }
    gl_FragColor = vec4(vec3(1.0 - occlusion / max(weight, 0.3)), 1.0);
}
