uniform vec2 source;
uniform float aspect;
uniform vec2 texel;
uniform float hazeFalloff;

float visibility(vec2 uv) {
    return 0.25 * (
        sky(texture2D(tDepth, uv + vec2(-texel.x, -texel.y)).r) +
        sky(texture2D(tDepth, uv + vec2(-texel.x,  texel.y)).r) +
        sky(texture2D(tDepth, uv + vec2( texel.x, -texel.y)).r) +
        sky(texture2D(tDepth, uv + vec2( texel.x,  texel.y)).r));
}

void main() {
    vec2 delta = source - vUv;
    float radiusSquared = dot(delta * vec2(aspect, 1.0), delta * vec2(aspect, 1.0));
    float haze = exp2(-radiusSquared * hazeFalloff);
    if (haze < 0.004) {
        gl_FragColor = vec4(0.0);
        return;
    }

    float shafts = 0.0;
    for (int i = 0; i < 16; i++) {
        float t = (float(i) + 0.5) / 16.0;
        shafts += visibility(vUv + delta * t);
    }
    float halo = exp2(-radiusSquared * 110.0) * visibility(source);
    gl_FragColor = vec4(0.6 * haze * shafts / 16.0 + 0.4 * halo);
}
