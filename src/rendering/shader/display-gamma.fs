uniform sampler2D tDiffuse;
uniform bool applyGamma;
uniform float exponent;
uniform float scale;
uniform float offset;
varying vec2 vUv;
void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    gl_FragColor = applyGamma ? vec4(clamp(scale * pow(texel.rgb, vec3(exponent)) + offset, 0.0, 1.0), texel.a) : texel;
}
