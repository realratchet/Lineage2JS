import { DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, type Vector3 } from "three";
import { appendGlobalUniforms } from "../materials/global-uniforms";
import VERTEX_SHADER from "./shader/blob-shadows.vs";
import FRAGMENT_SHADER from "./shader/blob-shadows.fs";
import type AnimationComponent from "./components/animation-component";
import type PawnRenderableComponent from "../rendering/components/pawn-renderable-component";
import type { PawnMovementComponent } from "../physics/components/pawn-movement-component";

function createGeometry(capacity: number) {
    const geometry = new InstancedBufferGeometry();

    geometry.setIndex([0, 2, 1, 0, 3, 2]);
    geometry.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setAttribute("centerRadius", new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage));
    geometry.setAttribute("slopeAlpha", new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage));
    geometry.instanceCount = 0;
    return geometry;
}

export class BlobShadows extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
    public constructor() {
        super(createGeometry(64), new ShaderMaterial({
            transparent: true, depthWrite: false,
            defines: { USE_FOG: "" },
            uniforms: appendGlobalUniforms({}),
            vertexShader: VERTEX_SHADER,
            fragmentShader: FRAGMENT_SHADER
        }));
        this.visible = this.frustumCulled = false;
        this.renderOrder = -1;
    }

    public canAddPawn(component: PawnRenderableComponent): boolean {
        const pawn = component.getParent(), movement = pawn.getComponent<PawnMovementComponent>("pawnMovement");
        const mode = movement.getPhysicsMode(), radius = movement.getCollisionRadius();
        if (mode !== "walking" && mode !== "none" || radius <= 0) return false;
        return !pawn.getUnrealScriptProperty("bHidden") && !pawn.getUnrealScriptProperty("bHideShadow") && pawn.getComponent<AnimationComponent>("animation").getMeshes().length > 0;
    }

    public addPawn(component: PawnRenderableComponent, position: Vector3, alpha: number) {
        const movement = component.getParent().getComponent<PawnMovementComponent>("pawnMovement");
        const radius = movement.getCollisionRadius();

        const index = this.geometry.instanceCount;
        if (index === this.geometry.attributes.centerRadius.count) {
            const geometry = createGeometry(index * 2);
            for (const name of ["centerRadius", "slopeAlpha"])
                geometry.attributes[name].array.set(this.geometry.attributes[name].array);
            this.geometry.dispose();
            this.geometry = geometry;
        }

        const floor = movement.getFloorNormal(), slope = floor.z > 0.5 ? -1 / floor.z : 0;
        this.geometry.attributes.centerRadius.setXYZW(index, position.x, position.y, position.z, radius * 2);
        this.geometry.attributes.slopeAlpha.setXYZ(index, floor.x * slope, floor.y * slope, component.getViewAlpha() * alpha);
        this.geometry.instanceCount = index + 1;
    }

    public finish() {
        this.visible = this.geometry.instanceCount > 0;
        if (!this.visible) return;

        this.geometry.attributes.centerRadius.needsUpdate = true;
        this.geometry.attributes.slopeAlpha.needsUpdate = true;
    }

    public dispose() {
        this.removeFromParent();
        this.geometry.dispose();
        this.material.dispose();
    }
}

export default BlobShadows;
