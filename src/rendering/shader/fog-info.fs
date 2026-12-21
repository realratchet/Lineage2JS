uniform mediump sampler3D fogNoise;
uniform float globalTimeSeconds;

varying vec3 vRay;
flat varying vec4 vSphere;
flat varying vec4 vColor;
flat varying float vDepth;
flat varying int vSky;

float noiseAt(vec3 p) {
    vec3 t = fract(p);
    return texture(fogNoise, (floor(p) + t * t * (3.0 - 2.0 * t) + 0.5) / 32.0).r;
}

void main() {
    float rayLength = length(vRay);
    vec3 direction = vRay / rayLength;
    float along = dot(vSphere.xyz, direction);
    vec3 offset = vSphere.xyz - along * direction;
    float radiusSq = vSphere.w * vSphere.w;
    float chordSq = max(radiusSq - dot(offset, offset), 0.0);
    float halfChord = sqrt(chordSq);
    float a = clamp(-along, -halfChord, halfChord);
    float b = clamp(vDepth * rayLength - along, -halfChord, halfChord);

    // Integral of 1 - r²/R² along the visible part of the chord.
    float depth = (b - a) * (chordSq - (a * a + a * b + b * b) / 3.0) / radiusSq;
    if (depth <= 0.0) discard;

    if (vSky != 0) {
        float elevation = dot(direction, viewMatrix[2].xyz);
        float haze = smoothstep(-0.02, 0.20, elevation) * (1.0 - smoothstep(0.25, 0.85, elevation));
        depth *= haze * smoothstep(0.0, vSphere.w * 0.6, along);
        if (depth <= 0.0) discard;
    }

    vec3 p = cameraPosition + (direction * along) * mat3(viewMatrix);
    p.xy -= vec2(16.0, 7.0) * globalTimeSeconds;
    p.z *= 2.0;
    float noise = 0.7 * noiseAt(p / 1500.0) + 0.3 * noiseAt(p / 530.0);
    float density = 0.35 + 0.8 * smoothstep(0.2, 0.8, noise);
    gl_FragColor = vec4(vColor.rgb * (0.9 + 0.2 * noise), 1.0) * (depth * density * vColor.a);
}
