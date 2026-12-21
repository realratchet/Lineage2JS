uniform vec2 texel;

void main() {
    float visible = 0.0;
    for (int y = 0; y < 4; y++) {
        for (int x = 0; x < 4; x++)
            visible += sky(texture2D(tDepth, vUv + (vec2(float(x), float(y)) - 1.5) * texel).r);
    }
    gl_FragColor = vec4(visible / 16.0);
}
