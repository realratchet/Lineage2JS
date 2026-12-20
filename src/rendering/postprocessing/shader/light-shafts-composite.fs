uniform sampler2D tShafts;
uniform vec3 tint;
uniform vec3 depthParams;
uniform vec2 source;
uniform float aspect;
uniform bool sunlight;

void main() {
    float depth = texture2D(tDepth, vUv).r;
    float amount = 1.0;
    if (sky(depth) == 0.0) {
        float distance = reversedDepth ? depthParams.y / (depth + depthParams.x) : exp2(depth * depthParams.z) - 1.0;
        amount = smoothstep(128.0, 1800.0, distance);
    }

    float light = texture2D(tShafts, vUv).r;
    if (sunlight && light > 0.0 && amount > 0.0) {
        vec2 delta = source - vUv;
        vec2 side = vec2(-delta.y / aspect, delta.x * aspect);
        float surrounding = 0.0;
        for (int i = 1; i <= 3; i++) {
            vec2 offset = side * (0.055 * float(i));
            surrounding += texture2D(tShafts, vUv + offset).r + texture2D(tShafts, vUv - offset).r;
        }

        float beam = max(0.0, light * 0.42 + 2.45 * (light - surrounding / 6.0));
        vec2 screen = delta * vec2(aspect, 1.0);
        light = mix(beam, light, exp2(-dot(screen, screen) * 80.0));
    }
    gl_FragColor = vec4(tint * (amount * light), 0.0);
}
