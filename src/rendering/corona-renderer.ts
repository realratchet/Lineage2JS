import { CustomBlending, DoubleSide, MathUtils, Mesh, MeshBasicMaterial, OneFactor, OneMinusSrcColorFactor, PlaneGeometry, Scene, Vector3, type Frustum, type PerspectiveCamera, type WebGLRenderer } from "three";
import type DynamicLight from "../objects/dynamic-light";
import type Terrain from "../objects/terrain";
import type { SectorObject } from "../objects/zone-object";
import type { Vector3Arr } from "@l2js/engine";
import { getProperty } from "../ue-script/vm";
import type PhysicsManager from "../physics/physics-manager";
import type { CollisionQuery_T } from "../physics/collision-world";

const MAX_CORONA_LIGHTS = 64;

type CoronaState_T = { bright: number, traceTime: number, isOccluded: boolean, mesh: Mesh<PlaneGeometry, MeshBasicMaterial> };

const tmpRight = new Vector3(), tmpUp = new Vector3(), tmpFront = new Vector3(), tmpAxis = new Vector3();

// FCoronaRender::RenderCoronas, client 530 Engine.dll 0x105ee8aa..0x105ef21d, same instructions in client 656
export class CoronaRenderer {
    protected readonly scene = new Scene();
    protected readonly geometry = new PlaneGeometry(2, -2);
    protected readonly states = new Map<DynamicLight, CoronaState_T>();
    protected readonly arrFreeMeshes: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
    protected readonly trace: CollisionQuery_T = {
        location: new Vector3(), delta: new Vector3(), extent: new Vector3(),
        sourceIsPlayer: false, traceWorld: true, tracePawns: true, ignoredActors: new Set()
    };
    protected lastTime = 0;

    public constructor() { this.scene.matrixWorldAutoUpdate = false; }

    public render(renderer: WebGLRenderer, camera: PerspectiveCamera, frustum: Frustum, sectors: SectorObject[], physics: PhysicsManager): boolean {
        const time = performance.now() / 1000, delta = Math.min(1, 3 * (time - this.lastTime));
        this.lastTime = time;

        for (const [light, state] of this.states) {
            state.bright -= delta * light.corona.scaleGlow;
            if (state.bright < 0) this.release(light, state);
        }

        for (const sector of sectors) {
            if (!sector.visible) continue;

            for (const light of sector.coronaLights) {
                // Visibility pass 0x1061aee6..0x1061afc3
                if (light.position.distanceToSquared(camera.position) >= light.worldLightRadius() ** 2) continue;
                if (!frustum.containsPoint(light.position) || !sector.isPointVisible(light.position)) continue;

                this.addLight(light, sector, camera, physics, time, delta);
            }
        }

        if (!this.states.size) return false;

        let isFading = false;

        for (const [light, state] of this.states) {
            this.place(light, state, camera);
            if (state.bright < 1) isFading = true;
        }

        renderer.render(this.scene, camera);

        return isFading;
    }

    protected isOccluded(light: DynamicLight, sector: SectorObject, camera: PerspectiveCamera, physics: PhysicsManager): boolean {
        this.trace.location.copy(light.position);
        this.trace.delta.subVectors(camera.position, light.position);
        this.trace.ignoredActors.clear();

        while (true) {
            const hit = physics.singleLineCheck(this.trace);

            if (!hit) return false;
            if (!(hit.actor as Terrain).isTerrain) return true;

            // ULevel::MultiLineCheck 0x105662c9..0x105662d1 keeps a terrain hit in the zone of the terrain or of LevelInfo
            const zone = sector.pointRegion(hit.location).Zone, location = getProperty((hit.actor as Terrain).terrainInfoActor, "Location") as Vector3Arr;

            if (zone === sector.levelInfoActor || zone === sector.pointRegion(tmpAxis.fromArray(location)).Zone) return true;
            this.trace.ignoredActors.add(hit.actor);
        }
    }

    protected addLight(light: DynamicLight, sector: SectorObject, camera: PerspectiveCamera, physics: PhysicsManager, time: number, delta: number): void {
        let state = this.states.get(light);

        if (!state || time - state.traceTime >= Math.random() * 0.33 + 0.33) { // IsOccluded 0x105e6a24
            const isOccluded = this.isOccluded(light, sector, camera, physics);

            if (!state) {
                if (isOccluded || this.states.size >= MAX_CORONA_LIGHTS) return;

                state = { bright: 0, traceTime: time, isOccluded: false, mesh: this.arrFreeMeshes.pop() || this.createMesh() };
                this.states.set(light, state);
                this.scene.add(state.mesh);
            }
            state.isOccluded = isOccluded;
            state.traceTime = time;
        }

        if (!state.isOccluded) state.bright = Math.min(1, state.bright + 2 * delta * light.corona.scaleGlow);
    }

    protected place(light: DynamicLight, { bright, mesh }: CoronaState_T, camera: PerspectiveCamera): void {
        const { texture, drawScale, scale, minSize, maxSize, rotation, rotationOffset } = light.corona;
        const distance = MathUtils.clamp(light.position.distanceTo(camera.position) / 1000, 0.01, 10);
        const material = mesh.material;

        camera.matrixWorld.extractBasis(tmpRight, tmpUp, tmpFront);
        light.getCoronaColor(material.color).multiplyScalar(bright);

        if (scale[0] !== scale[1] && scale[2] > 0) {
            const front = tmpFront.clone();

            tmpRight.set(1, 0, 0).applyQuaternion(light.quaternion);
            tmpUp.set(0, 1, 0).applyQuaternion(light.quaternion);
            material.color.multiplyScalar(Math.sqrt((1 - Math.abs(front.dot(tmpRight))) * (1 - Math.abs(front.dot(tmpUp)))));
            tmpFront.crossVectors(tmpRight, tmpUp);
        } else {
            tmpRight.multiplyScalar(Math.sign(camera.projectionMatrix.elements[0]));

            if (rotation || rotationOffset) {
                const angle = Math.trunc(rotation * 16384 * distance + rotationOffset) / 32768 * Math.PI;

                tmpAxis.crossVectors(tmpRight, tmpUp).normalize();
                tmpRight.applyAxisAngle(tmpAxis, angle);
                tmpUp.applyAxisAngle(tmpAxis, angle);
            }
        }

        material.map = texture;
        tmpRight.multiplyScalar(MathUtils.clamp(drawScale * scale[0] * distance * 512, minSize, maxSize));
        tmpUp.multiplyScalar(MathUtils.clamp(drawScale * scale[1] * distance * 512, minSize, maxSize));
        mesh.matrixWorld.makeBasis(tmpRight, tmpUp, tmpFront).setPosition(light.position);
    }

    protected createMesh(): Mesh<PlaneGeometry, MeshBasicMaterial> {
        const mesh = new Mesh(this.geometry, new MeshBasicMaterial({ transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcColorFactor, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: DoubleSide, forceSinglePass: true }));

        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.matrixWorldAutoUpdate = false;

        return mesh;
    }

    protected release(light: DynamicLight, state: CoronaState_T): void {
        this.states.delete(light);
        this.scene.remove(state.mesh);
        state.mesh.material.map = null;
        this.arrFreeMeshes.push(state.mesh);
    }

    public dispose(): void {
        for (const [light, state] of this.states) this.release(light, state);
        for (const mesh of this.arrFreeMeshes) mesh.material.dispose();
        this.geometry.dispose();
    }
}

export default CoronaRenderer;
