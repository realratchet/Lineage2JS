uniform highp sampler2D tDepth;
uniform vec3 depthParams;
uniform vec2 depthSize;
uniform bool reversedDepth;
uniform bool gtao;
varying vec2 vUv;

ivec2 depthPixel(vec2 uv) {
    return clamp(ivec2(uv * depthSize), ivec2(0), ivec2(depthSize) - 1);
}

float viewDepth(ivec2 pixel) {
    float depth = texelFetch(tDepth, pixel, 0).x;
    if (reversedDepth) return depth <= 0.0 ? 0.0 : depthParams.y / (depth + depthParams.x);
    return depth >= 1.0 ? 0.0 : exp2(depth * depthParams.z) - 1.0;
}
