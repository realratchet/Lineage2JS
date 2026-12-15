precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D stateTexture;
uniform sampler2D placements;
uniform vec3 viewOrigin;
uniform vec4 viewPlanes[6];
uniform vec2 direction;
uniform float windSpeed;
uniform float windAccel;
uniform float stepSize;
uniform uint seed;
uniform bool copyState;

flat in vec4 rows;
flat in vec2 instances;

out vec4 outWind;

float windRandom(uint key) {
    key ^= key >> 16u;
    key *= 0x7feb352du;
    key ^= key >> 15u;
    key *= 0x846ca68bu;
    key ^= key >> 16u;
    return float(key >> 8u) * (1.0 / 16777216.0);
}

void main() {
    ivec2 pixel = ivec2(gl_FragCoord.xy);
    int index = pixel.x + (pixel.y - int(rows.x)) * textureSize(stateTexture, 0).x;
    if (index >= int(instances.x)) discard;

    vec4 state = texelFetch(stateTexture, pixel, 0);
    if (copyState) {
        outWind = state;
        return;
    }

    bool initialize = instances.y != 0.0;
    vec4 source;
    if (initialize || rows.z >= 0.0) source = texelFetch(placements, pixel, 0);
    if (initialize) state = vec4(0.0, 0.0, source.w, 0.0);
    outWind = state;

    if (rows.z >= 0.0) {
        vec3 delta = source.xyz - viewOrigin;
        if (dot(delta, delta) > rows.z) return;
        for (int i = 0; i < 6; i++)
            if (dot(viewPlanes[i], vec4(source.xyz, 1.0)) < -rows.w) return;
    }

    // Engine.dll 0x824EF0
    float accel = state.y != 0.0 ? state.y : windAccel;
    float amount = state.x + stepSize * accel;
    if (abs(amount) > windSpeed) {
        amount = sign(amount) * windSpeed;
        accel = -accel;
    } else if (abs(amount) > 0.5 * windSpeed) {
        uint key = uint(pixel.x + pixel.y * textureSize(stateTexture, 0).x) ^ seed;
        if (abs(amount + (windRandom(key) - 0.5) * windSpeed) > windSpeed) accel = -accel;
    }

    // ATerrainInfo::RenderDecorations at 0x9B8D9F passes the updated accumulator to 0x8250C0.
    vec2 angles = state.zw + (stepSize * amount) * direction;
    outWind = vec4(amount, accel, abs(angles.x) < 5461.0 ? angles.x : state.z, abs(angles.y) < 5461.0 ? angles.y : state.w);
}
