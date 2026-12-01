uniform sampler2D map;
varying vec2 texCoord;

void main() {
    gl_FragColor = texture2D(map, texCoord);
}
