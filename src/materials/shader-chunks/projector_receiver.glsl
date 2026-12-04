uniform samplerCube shadowAttenuation;
uniform mat3 shadowNormalMatrix;
uniform vec2 shadowDepthRange;
uniform vec4 shadowTile;
varying vec3 vProjectorNormal;
#ifdef NUM_PROJECTOR_INSTANCES
uniform mat3 shadowNormalMatrices[NUM_PROJECTOR_INSTANCES];
uniform vec2 shadowDepthRanges[NUM_PROJECTOR_INSTANCES];
uniform vec4 shadowTiles[NUM_PROJECTOR_INSTANCES];
#define shadowTile shadowTiles[vShadowInstance]
#define shadowNormalMatrix shadowNormalMatrices[vShadowInstance]
#define shadowDepthRange shadowDepthRanges[vShadowInstance]
#ifndef USE_SHADOW_ATLAS
float getShadowAlpha(vec2 uv) {
    if (vShadowInstance == 0) return texture2D(shadowMaps[0], uv).a;
    if (vShadowInstance == 1) return texture2D(shadowMaps[1], uv).a;
    if (vShadowInstance == 2) return texture2D(shadowMaps[2], uv).a;
    return texture2D(shadowMaps[3], uv).a;
}
#endif
#endif

vec2 getShadowUV(vec2 uv) {
    uv.y = 1.0 - uv.y;
    if (shadowTile.z == 1.0 && shadowTile.w == 1.0) return uv;
    return shadowTile.xy + clamp(uv, vec2(0.5 / 256.0), vec2(1.0 - 0.5 / 256.0)) * shadowTile.zw;
}

vec4 getProjectorShadow() {
    float depth = vShadowCoord.z;
    if (depth < shadowDepthRange.x || depth > shadowDepthRange.y) discard;
    vec2 uv = vShadowCoord.xy / depth;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) discard;
    #if defined(NUM_PROJECTOR_INSTANCES) && !defined(USE_SHADOW_ATLAS)
    float alpha = getShadowAlpha(getShadowUV(uv));
    #else
    float alpha = texture2D(shadowMap, getShadowUV(uv)).a;
    #endif
    alpha *= textureCube(shadowAttenuation, shadowNormalMatrix * normalize(vProjectorNormal)).a;
    alpha *= min(1.0, (shadowDepthRange.y - depth) * 8.0 / shadowDepthRange.y); // retail bGradient is off: hard cut at the far plane
    return vec4(0.0, 0.0, 0.0, alpha * shadowDarkness);
}
