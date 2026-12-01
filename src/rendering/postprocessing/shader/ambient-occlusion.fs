uniform vec4 projection;

vec3 viewPosition(ivec2 pixel, float depth) {
    vec2 uv = (vec2(pixel) + 0.5) / depthSize;
    return vec3((uv * 2.0 - 1.0 + projection.zw) / projection.xy, -1.0) * depth;
}

vec3 viewTangent(ivec2 pixel, ivec2 offset, vec3 center, float depth) {
    ivec2 left = pixel - offset, right = pixel + offset;
    float a = any(lessThan(left, ivec2(0))) ? 0.0 : viewDepth(left);
    float b = any(greaterThanEqual(right, ivec2(depthSize))) ? 0.0 : viewDepth(right);
    if (a == 0.0 && b == 0.0) return viewPosition(right, depth) - center;
    if (b == 0.0 || (a != 0.0 && abs(depth - a) < abs(depth - b)))
        return center - viewPosition(left, a);
    return viewPosition(right, b) - center;
}

// Jimenez et al. 2016, GTAO slice integral.
float integrateArc(float h, float n) {
    return (2.0 * h * sin(n) - cos(2.0 * h - n)) * 0.25;
}

float sampleHorizon(vec2 direction, vec3 center, vec3 normal, vec3 view, float openHorizon) {
    float horizon = openHorizon;
    for (int i = 1; i <= 3; i++) {
        vec2 uv = vUv + direction * (float(i * i) / 9.0);
        if (any(lessThan(uv, vec2(0.0))) || any(greaterThanEqual(uv, vec2(1.0)))) continue;
        ivec2 pixel = depthPixel(uv);
        float depth = viewDepth(pixel);
        if (depth == 0.0) continue;

        vec3 delta = viewPosition(pixel, depth) - center;
        if (dot(normal, delta) <= 1.5) continue;
        float front = max(dot(view, delta), 0.0);
        float distanceSquared = dot(delta, delta);
        float weight = 1.0 - smoothstep(12.0, 42.0, sqrt(distanceSquared + 8.0 * front * front));
        float cosine = dot(view, delta) * inversesqrt(max(distanceSquared, 1.0));
        horizon = max(horizon, mix(openHorizon, cosine, weight));
    }
    return acos(clamp(horizon, -1.0, 1.0));
}

float groundTruthAO(vec3 center, vec3 normal, float depth) {
    const float halfPi = 1.57079633;
    vec3 view = normalize(-center);
    float normalView = dot(normal, view);
    if (normalView <= 0.0) return 0.0;
    vec2 scale = sign(projection.xy) * min(abs(projection.xy) * 42.0 / (2.0 * depth), 96.0 / depthSize);
    float occlusion = 0.0, openVisibility = 0.0, angle = 0.261799;
    for (int i = 0; i < 3; i++) {
        vec2 axis = vec2(cos(angle), sin(angle));
        vec3 tangent = vec3(axis, 0.0);
        tangent = normalize(tangent - view * dot(tangent, view));
        float normalTangent = dot(normal, tangent);
        float n = atan(normalTangent, normalView);
        float extent = length(vec2(normalTangent, normalView));
        vec2 direction = axis * scale;
        float lower = n - halfPi, upper = n + halfPi;
        float h0 = max(lower, -sampleHorizon(-direction, center, normal, view, cos(lower)));
        float h1 = min(upper, sampleHorizon(direction, center, normal, view, cos(upper)));
        float openArc = integrateArc(upper, n) + integrateArc(lower, n);
        float visibleArc = integrateArc(h1, n) + integrateArc(h0, n);
        occlusion += extent * max(openArc - visibleArc, 0.0);
        openVisibility += extent * (openArc + 0.5 * cos(n));
        angle += 1.04719755;
    }
    return min(0.75 * occlusion / max(openVisibility, 0.001), 0.28);
}

void main() {
    const float radius = 56.0;
    ivec2 pixel = depthPixel(vUv);
    float depth = viewDepth(pixel);
    if (depth == 0.0 || depth >= 4800.0) {
        gl_FragColor = vec4(0.0);
        return;
    }

    vec3 center = viewPosition(pixel, depth);
    vec3 dx = viewTangent(pixel, ivec2(1, 0), center, depth);
    vec3 dy = viewTangent(pixel, ivec2(0, 1), center, depth);
    vec3 normal = normalize(cross(dx, dy)) * sign(projection.x * projection.y);
    float fade = 1.0 - smoothstep(2200.0, 4800.0, depth);
    if (gtao) {
        gl_FragColor = vec4(groundTruthAO(center, normal, depth) * fade);
        return;
    }
    vec2 stepUv = sign(projection.xy) * min(abs(projection.xy) * radius / (2.0 * depth), 48.0 / ceil(depthSize * 0.5));
    float angle = 0.261799;
    float occlusion = 0.0;

    for (int i = 0; i < 6; i++) {
        vec2 direction = vec2(cos(angle), sin(angle)) * stepUv;
        float horizon = 0.0;
        for (int j = 1; j <= 3; j++) {
            vec2 uv = vUv + direction * (float(j) * float(j) / 9.0);
            if (any(lessThan(uv, vec2(0.0))) || any(greaterThanEqual(uv, vec2(1.0)))) continue;
            ivec2 samplePixel = depthPixel(uv);
            float sampleDepth = viewDepth(samplePixel);
            if (sampleDepth == 0.0) continue;
            vec3 delta = viewPosition(samplePixel, sampleDepth) - center;
            float distanceSquared = dot(delta, delta);
            float facing = (dot(normal, delta) - 1.5) * inversesqrt(max(distanceSquared, 1.0));
            float rangeWeight = 1.0 - smoothstep(0.0, radius * radius, distanceSquared);
            float depthWeight = 1.0 - smoothstep(12.0, 36.0, abs(delta.z));
            horizon = max(horizon, facing * rangeWeight * depthWeight);
        }
        occlusion += horizon;
        angle += 1.04719755;
    }

    gl_FragColor = vec4(min(occlusion * 0.23, 0.32) * fade);
}
