precision highp float;

in vec3 position;
in vec4 windRows;
in vec2 windInstances;

uniform vec2 stateSize;

flat out vec4 rows;
flat out vec2 instances;

void main() {
    rows = windRows;
    instances = windInstances;
    float y = (windRows.x + position.y * windRows.y) * 2.0 / stateSize.y - 1.0;
    gl_Position = vec4(position.x * 2.0 - 1.0, y, 0.0, 1.0);
}
