varying vec2 texCoord;

void main() {
    texCoord = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
