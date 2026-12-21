varying vec2 vUv;
uniform sampler2D tSky;
uniform vec2 source;
uniform float aspect;
uniform float hazeFalloff;

void main() {
    vec2 delta = source - vUv;
    vec2 screen = delta * vec2(aspect, 1.0);
    float radiusSquared = dot(screen, screen);
    float haze = exp2(-radiusSquared * hazeFalloff);
    if (haze < 0.004) {
        gl_FragColor = vec4(0.0);
        return;
    }

    float openSky = 0.0;
    for (int i = 0; i < 48; i++) {
        float t = (float(i) + 0.5) / 48.0;
        openSky += texture2D(tSky, source - delta * t).r;
    }

    float halo = exp2(-radiusSquared * 100.0) * texture2D(tSky, source).r;
    gl_FragColor = vec4(0.65 * haze * openSky / 48.0 + 0.35 * halo);
}
