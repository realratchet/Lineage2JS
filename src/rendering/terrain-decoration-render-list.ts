import { Box3, Vector3 } from "three";
import type { TerrainDecorationGroup_T } from "../objects/terrain-decoration";
import type MeshBounds from "./mesh-bounds";

const tmpBox = new Box3();
const tmpCenter = new Vector3();
const tmpSize = new Vector3();

type Layer_T = { item: any, index: number, near: number, far: number, limit: number, screen: Box3 };

function projectBox(box: Box3, camera: THREE.PerspectiveCamera) {
    box.max.z = Math.min(box.max.z, -camera.near);
    box.min.z = Math.min(box.min.z, box.max.z);
    box.applyMatrix4(camera.projectionMatrix);
}

export class TerrainDecorationRenderList {
    protected readonly arrLayers: Layer_T[] = [];
    protected readonly arrSlices: any[] = [];
    protected readonly arrItems: any[] = [];
    protected sliceCount = 0;

    public constructor(protected readonly bounds: MeshBounds) {}

    protected pushSlice(item: any, near: number, far: number) {
        if (near === 0 && far === Infinity) {
            this.arrItems.push(item);
            return;
        }

        const slice = this.arrSlices[this.sliceCount] || (this.arrSlices[this.sliceCount] = { group: {} });
        this.sliceCount++;
        const group = slice.group as TerrainDecorationGroup_T;
        Object.assign(slice, item);
        slice.group = group;
        group.start = item.group ? item.group.start : 0;
        group.count = item.group ? item.group.count : Infinity;
        group.materialIndex = item.group ? item.group.materialIndex : 0;
        group.decorationNear = near;
        group.decorationFar = far;
        this.arrItems.push(slice);
    }

    public sort(items: any[], camera: THREE.PerspectiveCamera) {
        for (let i = 0; i < this.sliceCount; i++) {
            const slice = this.arrSlices[i];
            slice.object = slice.geometry = slice.material = slice.range = null;
        }
        this.sliceCount = 0;

        if (!camera?.isPerspectiveCamera) return;
        const firstPawn = items.findIndex(item => item.object.actorRenderable);
        if (firstPawn < 0) return;

        let count = 0;
        for (let i = firstPawn + 1; i < items.length; i++) {
            const item = items[i];
            if (!item.object.isTerrainDecoration || !item.material.uniforms?.terrainDecorationDistanceRange) continue;

            const layer = this.arrLayers[count] || (this.arrLayers[count] = { screen: new Box3() } as Layer_T);
            count++;
            layer.item = item;
            layer.index = i;
            layer.limit = Infinity;
            if (this.bounds.getBounds(item, layer.screen, true)) {
                layer.near = layer.screen.distanceToPoint(camera.position);
                layer.far = layer.screen.getCenter(tmpCenter).distanceTo(camera.position) + layer.screen.getSize(tmpSize).length() * 0.5;
                projectBox(layer.screen.applyMatrix4(camera.matrixWorldInverse), camera);
            } else {
                layer.near = 0;
                layer.far = Infinity;
                layer.screen.min.setScalar(-Infinity);
                layer.screen.max.setScalar(Infinity);
            }
        }
        if (!count) return;

        let next = 0;
        for (let i = firstPawn; i < items.length; i++) {
            const item = items[i];
            if (next < count && i === this.arrLayers[next].index) {
                const layer = this.arrLayers[next++];
                if (layer.limit > 0) this.pushSlice(item, 0, layer.limit);
                layer.item = null;
                continue;
            }
            const pawn = item.object.actorRenderable;
            if (pawn && (i === firstPawn || pawn !== items[i - 1].object.actorRenderable)) {
                const sphere = pawn.getRenderSphere();
                tmpCenter.copy(sphere.center).applyMatrix4(camera.matrixWorldInverse);
                const distance = sphere.center.distanceTo(camera.position);
                tmpBox.min.copy(tmpCenter).addScalar(-sphere.radius);
                tmpBox.max.copy(tmpCenter).addScalar(sphere.radius);
                projectBox(tmpBox, camera);

                for (let j = next; j < count; j++) {
                    const layer = this.arrLayers[j], screen = layer.screen;
                    if (distance >= layer.limit || distance >= layer.far || screen.max.x < tmpBox.min.x || screen.min.x > tmpBox.max.x || screen.max.y < tmpBox.min.y || screen.min.y > tmpBox.max.y) continue;

                    const near = distance <= layer.near ? 0 : distance;
                    this.pushSlice(layer.item, near, layer.limit);
                    layer.limit = near;
                }
            }
            this.arrItems.push(item);
        }
        items.length = firstPawn;
        for (const item of this.arrItems) items.push(item);
        this.arrItems.length = 0;
    }
}

export default TerrainDecorationRenderList;
