varying vec2 vUv;
uniform highp sampler2D tDepth;
uniform bool reversedDepth;

float sky(float depth) {
    return reversedDepth ? float(depth == 0.0) : float(depth == 1.0);
}
