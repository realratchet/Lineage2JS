import { expandBillboardBounds } from "../objects/static-mesh-lod";
import { Box3, Matrix4, Sphere, Vector3 } from "three";
import type ShadowProjector from "../objects/shadow-projector";

type Attribute_T = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Sway_T = {
    position: Attribute_T, sway: Attribute_T, billboard: Attribute_T,
    positionVersion: number, swayVersion: number, billboardVersion: number,
    margin: Vector3, bounds: Box3, bounded: boolean
};
type Instances_T = { matrix: THREE.InstancedBufferAttribute, count: number, sway: Sway_T, bounds: Box3 };

const tmpInstanceBox = new Box3();
const tmpBox = new Box3();
const tmpInstanceMatrix = new Matrix4();
const tmpVertex = new Vector3();

function version(attribute: Attribute_T): number {
    if (!attribute) return -1;
    return ("isInterleavedBufferAttribute" in attribute ? attribute.data : attribute).version;
}

function createSway(geometry: THREE.BufferGeometry): Sway_T {
    const { position, sway, lodBillboard: billboard } = geometry.attributes;
    return {
        position, sway, billboard,
        positionVersion: version(position), swayVersion: version(sway), billboardVersion: version(billboard),
        margin: new Vector3(), bounds: new Box3(), bounded: true
    };
}

function expandSwayBounds(cached: Sway_T, start: number, end: number) {
    const { position, sway, billboard } = cached;
    let lastAngle = NaN, lastPhase = NaN, tangent = 0, x = 0, y = 0;
    for (let i = start; i < end; i++) {
        tmpVertex.fromBufferAttribute(position, i);
        cached.bounds.expandByPoint(tmpVertex);
        if (billboard) expandBillboardBounds(cached.bounds, billboard, i);
        if (!sway || sway.getY(i) <= 0) continue;
        const angle = sway.getZ(i), phase = sway.getW(i);
        if (angle === 0) continue;
        if (Math.abs(angle) >= 90) {
            cached.bounded = false;
            continue;
        }
        if (angle !== lastAngle) {
            tangent = Math.abs(Math.tan(angle * Math.PI / 180));
            lastAngle = angle;
        }
        if (phase !== lastPhase) {
            x = Math.abs(Math.cos(phase));
            y = Math.abs(Math.sin(phase));
            lastPhase = phase;
        }
        const distance = tangent * Math.max(tmpVertex.z - sway.getX(i), 0);
        cached.margin.x = Math.max(cached.margin.x, x * distance);
        cached.margin.y = Math.max(cached.margin.y, y * distance);
    }
}

export class MeshBounds {
    protected readonly cacheSway = new WeakMap<THREE.BufferGeometry, Sway_T>();
    protected readonly cacheInstances = new WeakMap<THREE.Object3D, Instances_T>();

    public constructor(protected readonly bounds: ShadowProjector) {}

    public isStatic(geometry: THREE.BufferGeometry): boolean {
        const sway = this.getSway(geometry);
        return sway.bounded && sway.margin.lengthSq() === 0;
    }

    protected getCachedSway(geometry: THREE.BufferGeometry): Sway_T | undefined {
        const cached = this.cacheSway.get(geometry);
        if (!cached) return undefined;

        const { position, sway, lodBillboard: billboard } = geometry.attributes;
        if (cached.position !== position || cached.sway !== sway || cached.billboard !== billboard) return undefined;
        if (cached.positionVersion !== version(position) || cached.swayVersion !== version(sway) || cached.billboardVersion !== version(billboard)) return undefined;

        return cached;
    }

    protected getSway(geometry: THREE.BufferGeometry): Sway_T {
        const existing = this.getCachedSway(geometry);
        if (existing) return existing;

        const cached = createSway(geometry);
        expandSwayBounds(cached, 0, cached.position.count);
        this.cacheSway.set(geometry, cached);
        return cached;
    }

    public *prepare(root: THREE.Object3D): Generator<void, void, unknown> {
        const geometries = new Set<THREE.BufferGeometry>(), instanced: THREE.InstancedMesh[] = [];
        root.traverse(object => {
            const geometry = (object as THREE.Mesh).geometry;
            if (geometry?.attributes.position) geometries.add(geometry);
            if ((object as THREE.InstancedMesh).isInstancedMesh) instanced.push(object as THREE.InstancedMesh);
        });
        for (const geometry of geometries) {
            if (this.getCachedSway(geometry) && (geometry.boundingSphere || geometry.morphAttributes.position?.length)) continue;

            const cached = createSway(geometry);
            const { position, positionVersion } = cached;
            for (let start = 0; start < position.count; start += 8192) {
                expandSwayBounds(cached, start, Math.min(start + 8192, position.count));
                yield;
            }

            this.cacheSway.set(geometry, cached);
            if (geometry.morphAttributes.position?.length || geometry.attributes.position !== position || version(position) !== positionVersion) continue;
            if (!geometry.boundingBox) geometry.boundingBox = cached.bounds.clone();
            if (!geometry.boundingSphere) {
                const sphere = new Sphere();
                cached.bounds.getCenter(sphere.center);
                let radiusSq = 0;
                for (let start = 0; start < position.count; start += 8192) {
                    for (let i = start, end = Math.min(start + 8192, position.count); i < end; i++) {
                        tmpVertex.fromBufferAttribute(position, i);
                        radiusSq = Math.max(radiusSq, sphere.center.distanceToSquared(tmpVertex));
                    }
                    yield;
                }
                if (!geometry.boundingSphere && !geometry.morphAttributes.position?.length && geometry.attributes.position === position && version(position) === positionVersion) {
                    sphere.radius = Math.sqrt(radiusSq);
                    geometry.boundingSphere = sphere;
                }
            }
        }
        for (const object of instanced) {
            if (!object.boundingBox) object.computeBoundingBox();
            yield;
            if ((object as any).isTerrainDecoration && this.getBounds({ object, geometry: object.geometry }, tmpBox, true)) yield;
        }
    }

    public getBounds(item: any, target: Box3, whole = false): boolean {
        const object = item.object, geometry = item.geometry;
        if (object.isTerrainDecoration && object.windPlacements) {
            target.copy(object.bounds).applyMatrix4(object.matrixWorld);
            return true;
        }
        const sway = this.getSway(geometry);
        if (!sway.bounded) return false;
        if (object.isTerrainDecoration) {
            let cached = this.cacheInstances.get(object);
            if (!cached || cached.matrix !== object.instanceMatrix || cached.count !== object.count || cached.sway !== sway) {
                cached = { matrix: object.instanceMatrix, count: object.count, sway, bounds: new Box3() };
                for (let i = 0; i < object.count; i++) {
                    object.getMatrixAt(i, tmpInstanceMatrix);
                    tmpInstanceBox.copy(sway.bounds).expandByVector(sway.margin).applyMatrix4(tmpInstanceMatrix);
                    cached.bounds.union(tmpInstanceBox);
                }
                this.cacheInstances.set(object, cached);
            }
            target.copy(cached.bounds);
        } else {
            target.copy(!whole && item.group ? this.bounds.getReceiverBounds(geometry, item.group) : sway.bounds).expandByVector(sway.margin);
        }
        target.applyMatrix4(object.matrixWorld);
        return true;
    }
}

export default MeshBounds;
