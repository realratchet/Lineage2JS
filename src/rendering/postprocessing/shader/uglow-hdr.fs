// D3DDrv.dll UHDREffect final pixel shader.
in vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tExposure;
uniform vec4 hdrParams;
out vec4 outputColor;

void main() {
    vec4 color = texture(tScene, vUv);
    vec4 packedLum = texelFetch(tExposure, ivec2(0), 0);
    float lum = clamp(exp(unpackValue(packedLum.rg) * 12.0) - 1.0, hdrParams.z, hdrParams.w);
    float currentLum = exp(unpackValue(packedLum.ba) * 12.0) - 1.0;
    color.rgb *= 0.166 * (2.0 * hdrParams.x + 3.0 * lum + currentLum) / (lum + 0.001);
    color.rgb /= 1.0 + color.rgb;
    outputColor = vec4(hdrParams.y * color.rgb * color.rgb, color.a);
}
