#ifdef USE_ENHANCED_FOG
uniform sampler2D fogInfoMap;
uniform vec4 fogInfoTexel;
#ifdef USE_LIT_ATTRIBUTES
uniform float terrainHaze;
varying float vHazeDensity;
#endif

float getHazeDepth(float distanceToCamera, float start, float end) {
    float depth = max(distanceToCamera - start, 0.0) / (end - start);
    return mix(depth, min(depth, sqrt(depth)), smoothstep(0.0, 2048.0, start));
}

vec4 sampleFogInfo(vec2 uv, float slice) {
    vec2 tile = vec2(mod(slice, 4.0), floor(slice * 0.25));
    return texture2D(fogInfoMap, (tile + uv) * 0.25);
}

vec2 getFogInfoUV() {
    return clamp(gl_FragCoord.xy * fogInfoTexel.xy, fogInfoTexel.zw, 1.0 - fogInfoTexel.zw);
}

vec4 resolveFogInfo(vec4 fog) {
    return vec4(fog.rgb / max(fog.a, 0.0001), 1.0 - exp(-fog.a * 4.0));
}

vec4 getFogInfo(float distanceFraction) {
    vec2 uv = getFogInfoUV();
    // Reserve the last three slices for geometry visible beyond fogFar.
    float depth = clamp(distanceFraction, 0.0, 2.0);
    float slice = depth <= 1.0 ? depth * 12.0 : 12.0 + (depth - 1.0) * 3.0;
    // Tile zero holds the sky. Optical depth at the camera is always zero.
    if (slice < 1.0) return resolveFogInfo(sampleFogInfo(uv, 1.0) * slice);
    return resolveFogInfo(mix(sampleFogInfo(uv, floor(slice)), sampleFogInfo(uv, ceil(slice)), fract(slice)));
}
#endif

#ifdef USE_FOG
float getShadowVisibility() {
    #ifdef FOG_EXP2
        return exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
        float visibility = clamp((fogFar - vFogDepth) / (fogFar - fogNear), 0.0, 1.0);
        #ifdef USE_ENHANCED_FOG
            if (fogInfoTexel.x > 0.0) visibility *= 1.0 - getFogInfo(vFogDepth / fogFar).a;
        #endif
        return visibility;
    #endif
}
#endif
