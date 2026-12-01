vec2 packValue(float value) {
    float scaled = clamp(value, 0.0, 1.0) * 255.0;
    return vec2(floor(scaled) / 255.0, fract(scaled));
}

float unpackValue(vec2 value) {
    return value.x + value.y / 255.0;
}
