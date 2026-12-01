uniform sampler2D tShafts;
uniform vec3 tint;
uniform vec3 depthParams;

void main() {
    float depth = texture2D(tDepth, vUv).r;
    float amount = 1.0;
    if (sky(depth) == 0.0) {
        float distance = reversedDepth ? depthParams.y / (depth + depthParams.x) : exp2(depth * depthParams.z) - 1.0;
        amount = smoothstep(128.0, 1800.0, distance);
    }
    gl_FragColor = vec4(tint * (amount * texture2D(tShafts, vUv).r), 0.0);
}
