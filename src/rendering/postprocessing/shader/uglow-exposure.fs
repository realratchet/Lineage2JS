uniform sampler2D tLuminance;
uniform sampler2D tPrevious;
uniform float elapsed;
uniform float expBase;
uniform float expCoef;
uniform bool hasPrevious;
out vec4 outputColor;

void main() {
    float sum = 0.0;
    for (int y = 0; y < 16; y++) for (int x = 0; x < 16; x++)
        sum += unpackValue(texelFetch(tLuminance, ivec2(x, y), 0).rg);
    float currentLum = exp(sum * (22.0 / 256.0) - 10.0);
    float previous = hasPrevious ? exp(unpackValue(texelFetch(tPrevious, ivec2(0), 0).rg) * 12.0) - 1.0 : 0.0;
    float adapted = mix(previous, currentLum, 1.0 - pow(expBase, elapsed * expCoef));
    outputColor = vec4(packValue(log(1.0 + adapted) / 12.0), packValue(log(1.0 + currentLum) / 12.0));
}
