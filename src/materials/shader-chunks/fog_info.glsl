#ifdef USE_ENHANCED_FOG
uniform sampler2D fogInfoMap;
uniform vec4 fogInfoTexel;

vec4 sampleFogInfo(vec2 uv, float slice) {
    vec2 tile = vec2(mod(slice, 4.0), floor(slice * 0.25));
    return texture2D(fogInfoMap, (tile + uv) * 0.25);
}

vec4 getFogInfo(float distanceFraction) {
    vec2 uv = clamp(gl_FragCoord.xy * fogInfoTexel.xy, fogInfoTexel.zw, 1.0 - fogInfoTexel.zw);
    float slice = 15.0 * clamp(distanceFraction, 0.0, 1.0);
    vec4 fog = mix(sampleFogInfo(uv, floor(slice)), sampleFogInfo(uv, ceil(slice)), fract(slice));

    return vec4(fog.rgb / max(fog.a, 0.0001), 1.0 - exp(-fog.a * 4.0));
}
#endif
