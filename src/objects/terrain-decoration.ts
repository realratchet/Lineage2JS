import Terrain from "./terrain";
import { Box3, BufferGeometry, Camera, DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Material, Matrix4, Scene, ShaderMaterial, Sphere, StaticDrawUsage, Vector3, WebGLRenderer } from "three";
import { type ITerrainDecorationDecodeInfo, ESortOrder_T } from "@l2js/engine/contracts/terrain";
import type { EnvWind_T } from "@l2js/engine/contracts/config";
import type { default as TerrainWind, TerrainWindAllocation } from "../rendering/terrain-wind";

export type TerrainDecorationGroup_T = THREE.GeometryGroup & { decorationNear: number, decorationFar: number };

const tmpVec = new Vector3();
const tmpWindSphere = new Sphere();
const rotatorRadians = Math.PI / 8192;
let tmpSortKeys = new Float64Array(0);
let tmpSortSource = new Float32Array(0);
let sortCandidate: TerrainDecoration = null;
let sortCandidateScore = 0;

function reorderInstances(array: Float32Array | Uint8Array | Uint32Array | Int16Array, itemSize: number, count: number) {
    for (let i = 0, len = count * itemSize; i < len; i++) tmpSortSource[i] = array[i];

    for (let i = 0; i < count; i++) {
        const source = (tmpSortKeys[i] % count) * itemSize, target = i * itemSize;

        for (let j = 0; j < itemSize; j++) array[target + j] = tmpSortSource[source + j];
    }
}

export function sortTerrainDecorations(cameraPosition: Vector3) {
    if (sortCandidate) sortCandidate.sortInstances(cameraPosition);

    sortCandidate = null;
    sortCandidateScore = 0;
}

function makeGeometry(source: BufferGeometry) {
    const geometry = new InstancedBufferGeometry();

    geometry.index = source.index;
    Object.keys(source.attributes).forEach(name => geometry.setAttribute(name, source.getAttribute(name)));
    source.groups.forEach(group => geometry.addGroup(group.start, group.count, group.materialIndex));
    geometry.boundingBox = source.boundingBox;
    geometry.boundingSphere = source.boundingSphere;

    return geometry;
}

function containsWindBounds(bounds: Box3, position: Vector3, radiusSq: number, frustum: Frustum) {
    const min = bounds.min, max = bounds.max;
    const dx = Math.max(Math.abs(min.x - position.x), Math.abs(max.x - position.x));
    const dy = Math.max(Math.abs(min.y - position.y), Math.abs(max.y - position.y));
    const dz = Math.max(Math.abs(min.z - position.z), Math.abs(max.z - position.z));
    if (dx * dx + dy * dy + dz * dz > radiusSq) return false;

    for (const plane of frustum.planes) {
        const n = plane.normal;
        if (n.x * (n.x > 0 ? min.x : max.x) + n.y * (n.y > 0 ? min.y : max.y) + n.z * (n.z > 0 ? min.z : max.z) + plane.constant < 0) return false;
    }

    return true;
}

function setWindRotation(matrices: Float32Array | Matrix4["elements"], offset: number, placements: Float32Array, placementOffset: number, pitch: number, roll: number) {
    const pr = (pitch >> 2) * rotatorRadians, yr = (placements[placementOffset + 1] >> 2) * rotatorRadians, rr = (roll >> 2) * rotatorRadians;
    const sp = Math.sin(pr), cp = Math.cos(pr), sy = Math.sin(yr), cy = Math.cos(yr), sr = Math.sin(rr), cr = Math.cos(rr);
    const scaleX = placements[placementOffset + 2], scaleY = placements[placementOffset + 3], scaleZ = placements[placementOffset + 4];

    matrices[offset] = cp * cy * scaleX;
    matrices[offset + 1] = cp * sy * scaleX;
    matrices[offset + 2] = sp * scaleX;
    matrices[offset + 4] = (sr * sp * cy - cr * sy) * scaleY;
    matrices[offset + 5] = (sr * sp * sy + cr * cy) * scaleY;
    matrices[offset + 6] = -sr * cp * scaleY;
    matrices[offset + 8] = -(cr * sp * cy + sr * sy) * scaleZ;
    matrices[offset + 9] = (sr * cy - cr * sp * sy) * scaleZ;
    matrices[offset + 10] = cr * cp * scaleZ;
}

export class TerrainDecoration extends InstancedMesh {
    public readonly isTerrainDecoration = true;
    public readonly terrainSegment: string;
    public readonly fadeoutRadius: [number, number];
    public readonly forceRender: boolean;
    public readonly drawOrder: ESortOrder_T;
    public readonly bounds = new Box3();
    public readonly windPlacements?: Float32Array;
    public readonly windRotation?: InstancedBufferAttribute;
    public fadeoutScale = 1;

    protected windState?: Float32Array;
    protected windAllocation?: TerrainWindAllocation;
    protected readonly windRadius: number;
    protected readonly colorMultipliers: Uint8Array;
    protected readonly colorAttribute: InstancedBufferAttribute;
    protected readonly terrainVertexIndices?: Uint16Array;
    protected readonly instanceOrder?: Uint32Array;
    protected readonly sortPosition = new Vector3(Infinity, Infinity, Infinity);
    protected terrain?: Terrain;
    protected lightingRevision = -1;

    public constructor(public readonly sourceGeometry: BufferGeometry, material: Material | Material[], info: ITerrainDecorationDecodeInfo) {
        const geometry = sourceGeometry;
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();

        const instanceGeometry = makeGeometry(geometry);
        const instanceCount = info.matrices.length / 16;
        const geometryRadius = geometry.boundingSphere.center.length() + geometry.boundingSphere.radius;
        let boundsPadding = 0;

        super(instanceGeometry, material, instanceCount);

        this.name = info.name;
        this.terrainSegment = info.terrainSegment;
        this.fadeoutRadius = info.fadeoutRadius;
        this.forceRender = info.forceRender;
        this.renderOrder = 1; // after world translucency
        this.drawOrder = info.drawOrder;
        this.colorMultipliers = info.colors;
        this.terrainVertexIndices = info.terrainVertexIndices;
        this.visible = false;

        this.windPlacements = info.windPlacements;
        if (this.windPlacements) {
            const materials = Array.isArray(material) ? material : [material];
            if (materials.every(entry => (entry as ShaderMaterial)?.defines?.USE_TERRAIN_DECORATION_FADE !== undefined)) {
                this.windRotation = new InstancedBufferAttribute(new Int16Array(instanceCount * 4), 4).setUsage(DynamicDrawUsage);
                instanceGeometry.setAttribute("decorationWind", this.windRotation);
            }
        }

        (this.instanceMatrix.array as Float32Array).set(info.matrices);
        this.instanceMatrix.setUsage(this.drawOrder === ESortOrder_T.SORT_NoSort && (!this.windPlacements || this.windRotation) ? StaticDrawUsage : DynamicDrawUsage);
        this.instanceMatrix.needsUpdate = true;

        this.colorAttribute = new InstancedBufferAttribute(info.colors.slice(), 3, true);
        if (this.terrainVertexIndices || this.drawOrder !== ESortOrder_T.SORT_NoSort) this.colorAttribute.setUsage(DynamicDrawUsage);
        instanceGeometry.setAttribute("colorInstance", this.colorAttribute);

        for (let i = 0; i < instanceCount; i++) {
            const offset = i * 16;
            const scaleX = Math.hypot(info.matrices[offset + 0], info.matrices[offset + 1], info.matrices[offset + 2]);
            const scaleY = Math.hypot(info.matrices[offset + 4], info.matrices[offset + 5], info.matrices[offset + 6]);
            const scaleZ = Math.hypot(info.matrices[offset + 8], info.matrices[offset + 9], info.matrices[offset + 10]);

            boundsPadding = Math.max(boundsPadding, geometryRadius * Math.max(scaleX, scaleY, scaleZ));
            this.bounds.expandByPoint(tmpVec.fromArray(info.matrices, offset + 12));
        }

        this.bounds.expandByScalar(boundsPadding);
        this.windRadius = boundsPadding;

        if (this.windPlacements) {
            this.boundingBox = this.bounds.clone();
            this.boundingSphere = this.bounds.getBoundingSphere(new Sphere());
        }

        if (this.drawOrder !== ESortOrder_T.SORT_NoSort) {
            this.instanceOrder = new Uint32Array(instanceCount);
            for (let i = 0; i < instanceCount; i++) this.instanceOrder[i] = i;
        }
    }

    public getWindPage() { return this.windAllocation?.page; }

    public releaseWind() {
        this.windAllocation?.dispose();
        this.windAllocation = undefined;
    }

    protected allocateWind(simulation: TerrainWind) {
        const allocation = simulation.allocate(this);
        if (!allocation) return;

        this.windAllocation = allocation;
        const rotations = this.windRotation.array, matrices = this.instanceMatrix.array;
        for (let i = 0; i < this.count; i++) {
            const instance = this.instanceOrder ? this.instanceOrder[i] : i;
            const placement = instance * 5, slot = allocation.offset + instance, offset = i * 16;
            allocation.page.setPlacement(slot, matrices[offset + 12], matrices[offset + 13], matrices[offset + 14], this.windPlacements[placement]);

            const rotation = i * 4;
            rotations[rotation] = slot;
            rotations[rotation + 1] = this.windPlacements[placement + 1] >> 2;
            rotations[rotation + 2] = this.windPlacements[placement];
            rotations[rotation + 3] = -(8 | (this.windPlacements[placement + 2] < 0 ? 1 : 0) | (this.windPlacements[placement + 3] < 0 ? 2 : 0) | (this.windPlacements[placement + 4] < 0 ? 4 : 0));
        }

        this.windRotation.needsUpdate = true;
    }

    public updateWind(wind: EnvWind_T, deltaTime: number, cameraPosition: Vector3, frustum: Frustum, simulation?: TerrainWind) {
        if (!this.visible || !this.windPlacements || !frustum.intersectsBox(this.bounds)) return;
        const radiusSq = (this.fadeoutRadius[1] * this.fadeoutScale + (this.fadeoutScale > 1 ? this.windRadius : 0)) ** 2, step = deltaTime * 20;
        const fullyVisible = containsWindBounds(this.bounds, cameraPosition, radiusSq, frustum);
        if (simulation && this.windRotation) {
            if (!this.windAllocation) this.allocateWind(simulation);
            if (this.windAllocation) {
                this.windAllocation.page.enqueue(this.windAllocation, this.count, fullyVisible ? -1 : radiusSq, this.windRadius);
                return;
            }
        }

        if (!this.windState) {
            this.windState = new Float32Array(this.windPlacements.length / 5 * 4);
            for (let i = 0; i < this.windState.length / 4; i++) this.windState[i * 4 + 2] = this.windPlacements[i * 5];
        }

        const matrices = this.instanceMatrix.array as Float32Array, state = this.windState;
        const rotations = this.windRotation?.array as Int16Array;
        let changed = false;
        tmpWindSphere.radius = this.windRadius;

        for (let i = 0; i < this.count; i++) {
            const offset = i * 16;
            if (!fullyVisible) {
                tmpWindSphere.center.fromArray(matrices, offset + 12);
                if (tmpWindSphere.center.distanceToSquared(cameraPosition) > radiusSq || !frustum.intersectsSphere(tmpWindSphere)) continue;
            }

            const instance = this.instanceOrder ? this.instanceOrder[i] : i;
            const stateOffset = instance * 4;
            // Engine.dll 0x824EF0 advances the instance's wind accumulator and reverses its acceleration.
            let accel = state[stateOffset + 1] || wind.accel;
            let amount = state[stateOffset] + step * accel;
            if (Math.abs(amount) > wind.speed) {
                amount = Math.sign(amount) * wind.speed;
                accel = -accel;
            } else if (Math.abs(amount + (Math.random() - 0.5) * wind.speed) > wind.speed) accel = -accel;

            state[stateOffset] = amount;
            state[stateOffset + 1] = accel;

            // ATerrainInfo::RenderDecorations at 0x9B8D9F passes the updated accumulator to 0x8250C0.
            const pitch = state[stateOffset + 2], roll = state[stateOffset + 3], increment = step * amount;
            const nextPitch = pitch + increment * wind.direction[0], nextRoll = roll + increment * wind.direction[1];
            state[stateOffset + 2] = Math.abs(nextPitch) < 5461 ? nextPitch : pitch;
            state[stateOffset + 3] = Math.abs(nextRoll) < 5461 ? nextRoll : roll;
            if ((pitch >> 2) === (state[stateOffset + 2] >> 2) && (roll >> 2) === (state[stateOffset + 3] >> 2)) continue;

            if (rotations) {
                const rotation = i * 4;
                rotations[rotation] = state[stateOffset + 2] >> 2;
                rotations[rotation + 2] = state[stateOffset + 3] >> 2;
                if (!rotations[rotation + 3]) {
                    const placement = instance * 5;
                    rotations[rotation + 1] = this.windPlacements[placement + 1] >> 2;
                    rotations[rotation + 3] = 8 | (this.windPlacements[placement + 2] < 0 ? 1 : 0) | (this.windPlacements[placement + 3] < 0 ? 2 : 0) | (this.windPlacements[placement + 4] < 0 ? 4 : 0);
                }
            } else setWindRotation(matrices, offset, this.windPlacements, instance * 5, state[stateOffset + 2], state[stateOffset + 3]);
            changed = true;
        }

        if (changed) (this.windRotation || this.instanceMatrix).needsUpdate = true;
    }

    public getInstanceId(index: number): number { return this.instanceOrder ? this.instanceOrder[index] : index; }

    public getMatrixAt(index: number, matrix: Matrix4): Matrix4 {
        super.getMatrixAt(index, matrix);

        if (!this.windRotation) return matrix;
        const rotations = this.windRotation.array, offset = index * 4;
        if (!rotations[offset + 3]) return matrix;

        const instance = this.instanceOrder ? this.instanceOrder[index] : index, placement = instance * 5;
        if (rotations[offset + 3] < 0) {
            const pixels = this.windAllocation?.read();
            if (!pixels) return matrix;

            const pitch = pixels[instance * 4 + 2], roll = pixels[instance * 4 + 3];
            if ((pitch >> 2) === (this.windPlacements[placement] >> 2) && (roll >> 2) === 0) return matrix;
            setWindRotation(matrix.elements, 0, this.windPlacements, placement, pitch, roll);
        } else setWindRotation(matrix.elements, 0, this.windPlacements, placement, rotations[offset] * 4, rotations[offset + 2] * 4);

        return matrix;
    }

    public sortInstances(cameraPosition: Vector3) {
        const matrices = this.instanceMatrix.array as Float32Array, count = this.count;
        let sorted = true;

        if (tmpSortKeys.length < count) {
            tmpSortKeys = new Float64Array(count);
            tmpSortSource = new Float32Array(count * 16);
        }

        const keys = tmpSortKeys.subarray(0, count);

        for (let i = 0; i < count; i++) {
            const dx = matrices[i * 16 + 12] - cameraPosition.x;
            const dy = matrices[i * 16 + 13] - cameraPosition.y;
            const dz = matrices[i * 16 + 14] - cameraPosition.z;

            keys[i] = Math.floor(dx * dx + dy * dy + dz * dz) * count + i;
        }

        keys.sort();
        if (this.drawOrder === ESortOrder_T.SORT_BackToFront) keys.reverse();

        this.sortPosition.copy(cameraPosition);

        for (let i = 0; i < count && sorted; i++) sorted = keys[i] % count === i;
        if (sorted) return;

        reorderInstances(matrices, 16, count);
        reorderInstances(this.colorAttribute.array as Uint8Array, 3, count);
        reorderInstances(this.instanceOrder, 1, count);
        if (this.windRotation) {
            reorderInstances(this.windRotation.array as Int16Array, 4, count);
            this.windRotation.needsUpdate = true;
        }

        this.instanceMatrix.needsUpdate = true;
        this.colorAttribute.needsUpdate = true;
    }

    public setTerrain(terrain: Terrain) {
        this.terrain = terrain;
        terrain.decorations.push(this);
        this.updateLighting();
    }

    public getDecoLayerAlpha(location: Vector3, radius: number = 0): number {
        const matrices = this.instanceMatrix.array;
        const range = radius > 0 ? radius : 64;
        let count = 0;

        for (let i = 0; i < this.count; i++) {
            const dx = matrices[i * 16 + 12] - location.x;
            const dy = matrices[i * 16 + 13] - location.y;

            if (Math.sqrt(dx * dx + dy * dy) < range) count++;
        }
        return count;
    }

    public updateLighting() {
        if (!this.terrain || !this.terrainVertexIndices || this.lightingRevision === this.terrain.lightingRevision) return;

        const terrain = this.terrain;
        const geometry = terrain.batchGeometry || terrain.geometry;
        const source = geometry.getAttribute("color").array as Uint8ClampedArray;
        const sourceVertexOffset = terrain.batchVertexOffset;
        const target = this.colorAttribute.array as Uint8Array;

        for (let i = 0; i < this.terrainVertexIndices.length; i++) {
            const instance = this.instanceOrder ? this.instanceOrder[i] : i;
            const sourceOffset = (sourceVertexOffset + this.terrainVertexIndices[instance]) * 3;
            const multiplierOffset = instance * 3;
            const targetOffset = i * 3;

            target[targetOffset + 0] = source[sourceOffset + 0] * this.colorMultipliers[multiplierOffset + 0] / 255;
            target[targetOffset + 1] = source[sourceOffset + 1] * this.colorMultipliers[multiplierOffset + 1] / 255;
            target[targetOffset + 2] = source[sourceOffset + 2] * this.colorMultipliers[multiplierOffset + 2] / 255;
        }

        this.colorAttribute.needsUpdate = true;
        this.lightingRevision = terrain.lightingRevision;
    }

    public updateVisibility(cameraPosition: Vector3, terrainVisible: boolean, renderDeco: boolean = true) {
        const visible = terrainVisible && (this.forceRender || renderDeco && this.bounds.distanceToPoint(cameraPosition) <= this.fadeoutRadius[1] * this.fadeoutScale);

        this.visible = visible;
        if (this.visible) this.updateLighting();
    }

    public offerSort(cameraPosition: Vector3) {
        if (!this.visible || !this.instanceOrder) return;

        const moved = this.sortPosition.distanceTo(cameraPosition);
        if (moved === 0) return;

        const score = Math.min(moved, Number.MAX_VALUE) / Math.max(this.bounds.distanceToPoint(cameraPosition), 1);

        if (score > sortCandidateScore) {
            sortCandidate = this;
            sortCandidateScore = score;
        }
    }

    public onBeforeRender = (_renderer: WebGLRenderer, _scene: Scene, _camera: Camera, _geometry: BufferGeometry, material: Material, group: unknown) => {
        const shader = material as ShaderMaterial, uniforms = shader.uniforms;
        if (!uniforms?.terrainDecorationDistanceRange) return;

        const windTexture = this.windAllocation?.initialized ? this.windAllocation.page.getTexture() : null;
        if (uniforms.decorationWindState.value !== windTexture) {
            uniforms.decorationWindState.value = windTexture;
            uniforms.decorationWindOnGpu.value = !!windTexture;
            shader.uniformsNeedUpdate = true;
        }

        const fade = uniforms.terrainDecorationFadeRange.value, depth = uniforms.terrainDecorationDistanceRange.value;
        const start = this.forceRender ? 1e20 : this.fadeoutRadius[0] * this.fadeoutScale, end = this.forceRender ? 1e20 : this.fadeoutRadius[1] * this.fadeoutScale;
        const range = group as TerrainDecorationGroup_T;
        const near = range?.decorationNear ?? 0, far = range?.decorationFar ?? Infinity;
        if (fade.x === start && fade.y === end && depth.x === near && depth.y === far) return;

        fade.set(start, end);
        depth.set(near, far);
        shader.uniformsNeedUpdate = true;
    };
}

export default TerrainDecoration;
