import { Camera, CustomBlending, DoubleSide, Mesh, MeshBasicMaterial, OneFactor, OneMinusSrcColorFactor, PlaneGeometry, Scene, Vector3, Vector4, type PerspectiveCamera, type WebGLRenderer } from "three";
import type { LensFlare_T } from "../objects/zone-object";
import type PhysicsManager from "../physics/physics-manager";
import type { CollisionQuery_T } from "../physics/collision-world";

const tmpPosition = new Vector3();
const tmpViewport = new Vector4();

export default class SunFlare {
    protected readonly camera = new Camera();
    protected readonly scene = new Scene();
    protected readonly geometry = new PlaneGeometry(1, -1);
    protected readonly meshes: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
    protected readonly trace: CollisionQuery_T = {
        location: new Vector3(), delta: new Vector3(), extent: new Vector3(),
        sourceIsPlayer: false, onlyWorldGeometry: true, traceLevel: false, traceMovers: false, ignorePawns: true
    };

    public render(renderer: WebGLRenderer, camera: PerspectiveCamera, position: Vector3, flares: LensFlare_T[], physics: PhysicsManager): boolean {
        tmpPosition.copy(position).applyMatrix4(camera.matrixWorldInverse);
        if (tmpPosition.z >= -camera.near) return false;

        tmpPosition.applyMatrix4(camera.projectionMatrix);
        const { z: width, w: height } = renderer.getCurrentViewport(tmpViewport);
        const centerX = Math.trunc(width / 2), centerY = Math.trunc(height / 2);
        const x = (1 + tmpPosition.x) * width / 2, y = (1 - tmpPosition.y) * height / 2;
        const radius = Math.trunc(Math.hypot(centerX, centerY));
        const distance = Math.trunc(Math.hypot(x - centerX, y - centerY));
        if (distance >= radius) return false;

        this.trace.location.copy(camera.position);
        this.trace.delta.subVectors(position, camera.position);
        if (physics.singleLineCheck(this.trace)) return false;

        // RenderSunFlare 0x8EC2D5: FB_Translucent quads sized by distance from the viewport center.
        const size = Math.trunc(width * 0.3) * (radius - distance) / radius;
        const maxSize = Math.trunc(width * 0.4);
        let visible = 0;

        for (let i = 0; i < flares.length; i++) {
            const { texture, offset, scale } = flares[i];
            const halfSize = Math.trunc(Math.min(maxSize, Math.trunc(size * scale)) / 2);
            let mesh = this.meshes[i];

            if (!mesh) {
                mesh = new Mesh(this.geometry, new MeshBasicMaterial({
                    transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcColorFactor,
                    depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: DoubleSide, forceSinglePass: true,
                }));
                mesh.renderOrder = i;
                mesh.frustumCulled = false;
                this.meshes.push(mesh);
                this.scene.add(mesh);
            }

            mesh.visible = halfSize > 0;
            if (!mesh.visible) continue;

            visible++;
            mesh.material.map = texture;
            const flareX = Math.trunc(x * (1 - offset) + Math.trunc(2 * centerX - x) * offset);
            const flareY = Math.trunc(y * (1 - offset) + Math.trunc(2 * centerY - y) * offset);
            mesh.position.set(2 * flareX / width - 1, 1 - 2 * flareY / height, 0);
            mesh.scale.set(4 * halfSize / width, 4 * halfSize / height, 1);
        }

        for (let i = flares.length; i < this.meshes.length; i++) this.meshes[i].visible = false;
        if (visible === 0) return false;

        const calls = renderer.info.autoReset ? 0 : renderer.info.render.calls;
        renderer.render(this.scene, this.camera);
        for (const mesh of this.meshes) mesh.material.map = null;

        return renderer.info.render.calls - calls < visible;
    }

    public dispose() {
        this.geometry.dispose();
        for (const mesh of this.meshes) mesh.material.dispose();
    }
}
