import type { Camera, Frustum, Material, Object3D, Scene, Vector3, WebGLRenderer } from "three";
import type { RenderItem } from "three/src/renderers/webgl/WebGLRenderLists.js";
import type BaseActor from "../../base-actor";
import type Player from "../../player";
import { EDrawType_T } from "@l2js/engine/contracts/actor";
import type { ScriptComponent } from "../../game/script-component";
import type MeshStaticMaterial from "@chronicle/materials/mesh-static-material/mesh-static-material";
import boneAtlas from "../../objects/bone-atlas";
import type AnimationComponent from "../../objects/components/animation-component";
import type NpcLifecycleComponent from "../../objects/components/npc-lifecycle-component";
import type PawnAttackComponent from "../../objects/components/pawn-attack-component";
import type LitSkinnedMesh from "../../objects/lit-skinned-mesh";
import LocalSpaceSkeleton from "../../objects/local-space-skeleton";
import PawnCrowd from "../../objects/pawn-crowd";
import type PawnMesh from "../../objects/pawn-mesh";
import type { SectorObject } from "../../objects/zone-object";
import { getProperty, setProperty } from "../../ue-script/vm";
import { CLIPPING_RANGE_SCALE } from "../l2-env";
import type PawnRenderableComponent from "./pawn-renderable-component";
import type ProjectorComponent from "./projector-component";

const MIN_ACTOR_DELTA = Math.fround(0.0005);
const MAX_ACTOR_DELTA = Math.fround(0.4);

type PawnLocation_T = { position: Vector3, sector: SectorObject | null, leafIndex: number | null };

function resetDynamicActorFilter(pawn: BaseActor): boolean {
    const script = pawn.findComponent<ScriptComponent>("script");

    if (!script || !script.getVM().isA(pawn, "Pawn")) return false;
    // RenderLevel 0x1064ee01; ProcessLeaf 0x1064b0e0 / 0x1064b44d.
    if (getProperty(pawn, "DrawType") === EDrawType_T.DT_Mesh && !getProperty(pawn, "bIgnoredRange"))
        setProperty(pawn, "bDynamicActorFilterState", false);
    return true;
}

export class PawnCrowdComponent {
    protected readonly pawnCrowd: PawnCrowd;
    public readonly pawnRenderables = new Set<PawnRenderableComponent>();
    protected readonly arrVisiblePawns: PawnRenderableComponent[] = [];
    protected pawnRange: number = null;
    protected pawnLimit = 10000;

    public constructor(protected readonly renderer: WebGLRenderer, protected readonly scene: Scene, protected readonly projectors: ProjectorComponent, protected readonly sectors: ReadonlyMap<number, ReadonlyMap<number, SectorObject>>, protected readonly resolvePawnLocation: (actor: Object3D) => PawnLocation_T, protected readonly getDefaultPawnRange: () => number) {
        this.pawnCrowd = new PawnCrowd(renderer);
    }

    public attach(): void { this.scene.add(this.pawnCrowd); }
    public dispose(): void { this.pawnCrowd.dispose(); }
    public begin(): void { this.pawnCrowd.begin(); }
    public joinPawnBatch(mesh: PawnMesh): void { this.pawnCrowd.join(mesh); }
    public joinPawnParts(mesh: LitSkinnedMesh): void { this.pawnCrowd.joinParts(mesh); }
    public releasePawnParts(mesh: LitSkinnedMesh): void { this.pawnCrowd.unregisterParts(mesh); }

    public orderBlended(items: RenderItem[], camera: Camera): void { this.pawnCrowd.orderBlended(items, camera); }

    public drawOrdered(scene: Scene, camera: Camera, range: THREE.GeometryGroup, draw: WebGLRenderer["renderBufferDirect"], depthCopied: boolean): void {
        this.pawnCrowd.drawOrdered(this.renderer, scene, camera, range, draw, depthCopied);
    }

    public beginRenderFrame(): number {
        const frame = LocalSpaceSkeleton.renderFrame;
        LocalSpaceSkeleton.renderFrame = ++LocalSpaceSkeleton.nextRenderFrame;
        return frame;
    }

    public endRenderFrame(frame: number): void { LocalSpaceSkeleton.renderFrame = frame; }

    public projectMesh(mesh: PawnMesh, camera: THREE.Camera): boolean {
        const material = mesh.material as Material;
        if (!this.pawnCrowd.isEnabled || !mesh.crowdEntry || !material.visible || material.transparent) return false;

        if (!mesh.skeleton.hasCurrentPose()) mesh.skeleton.update();
        mesh.updateBatch(camera);
        mesh.actorRenderable.markRendered();
        return this.pawnCrowd.accept(mesh, false);
    }

    public prepareDraw(scene: Object3D, object: Object3D, material: Material, group: THREE.GeometryGroup): boolean {
        if ((object as PawnMesh).isPawnMesh) {
            if (scene === this.scene && this.pawnCrowd.accept(object as PawnMesh, material.transparent)) return false;
            return boneAtlas.upload(this.renderer);
        }

        const mesh = object as LitSkinnedMesh;
        if (scene === this.scene && mesh.isLitSkinnedMesh && mesh.actorRenderable &&
            this.pawnCrowd.acceptPart(mesh, material as MeshStaticMaterial, group)) return false;

        const skeleton = mesh.skeleton as LocalSpaceSkeleton;
        if (mesh.isLitSkinnedMesh) {
            const mat = material as MeshStaticMaterial, uniform = mat.uniforms?.pawnSkinAtlasOffset;
            if (uniform) {
                const offset = scene === this.scene && mesh.actorRenderable && !(mat as any).refractionMask && skeleton?.isAtlasPacked &&
                    !skeleton.rootBoneSource && skeleton.hasCurrentPose() && boneAtlas.hasCurrentTexture() ? skeleton.atlasOffset : -1;
                uniform.value = offset;
                if (offset >= 0) {
                    skeleton.resolveAtlasAttachments();
                    return true;
                }
            }
        }
        if (skeleton && skeleton.isAtlasPacked) skeleton.resolveMatrices();

        return true;
    }

    public getPawnRange(): number { return this.pawnRange ?? this.getDefaultPawnRange(); }

    public setPawnRange(range: number): void {
        if (!Number.isFinite(range) || range <= 0) throw new Error(`Invalid pawn range '${range}'.`);
        this.pawnRange = range;
    }

    public setPawnLimit(limit: number): void {
        if (!Number.isInteger(limit) || limit < 1) throw new Error(`Invalid pawn limit '${limit}'.`);
        this.pawnLimit = limit;
    }

    public updateAnimationSimulation(player: Player, currentTime: number): void {
        for (const component of this.pawnRenderables) {
            const pawn = component.getParent(), animation = pawn.findComponent<AnimationComponent>("animation");
            if (animation) animation.setSimulationEnabled((pawn === player || pawn.isInteractive()) && !pawn.isInStasis(currentTime));
        }
    }

    public holdPoses(player: Player, target: BaseActor, deltaTime: number, interval: number): void {
        for (const component of this.pawnRenderables) {
            const pawn = component.getParent(), animation = pawn === player || pawn === target ? null : pawn.findComponent<AnimationComponent>("animation");
            if (animation) animation.holdPose(deltaTime, interval);
        }
    }

    public updatePawnPresentation(player: Player, currentTime: number, deltaTime: number, timeDilation: number): void {
        const actorDelta = Math.fround(Math.max(MIN_ACTOR_DELTA, Math.min(MAX_ACTOR_DELTA, Math.fround(Math.fround(deltaTime / 1000) * timeDilation))));

        for (const component of this.pawnRenderables) {
            const pawn = component.getParent();
            if (pawn !== player && !pawn.isInteractive()) continue;
            if (pawn.isInStasis(currentTime)) continue;

            pawn.tickGuiltyName(actorDelta);
            component.tickActorView(actorDelta);

            if (!pawn.visible && !(pawn as any).isPlayer && !pawn.findComponent("npcSimulation")) {
                const animation = pawn.findComponent<AnimationComponent>("animation");
                const attack = pawn.findComponent<PawnAttackComponent>("pawnAttack");
                const lifecycle = pawn.findComponent<NpcLifecycleComponent>("npcLifecycle");
                const script = pawn.findComponent<ScriptComponent>("script");

                if (script) script.onUpdate(currentTime, actorDelta);

                if (animation) animation.onUpdate(currentTime, actorDelta);
                if (attack) attack.onUpdate(currentTime, actorDelta);
                if (lifecycle) lifecycle.onUpdate(currentTime, actorDelta);
                continue;
            }

            pawn.updatePresentation(currentTime, actorDelta);
        }
    }

    public updatePawnVisibility(player: Player, frustum: Frustum, origin: Vector3, frustumCullingEnabled: boolean, inWorld: boolean, isObserving: boolean): void {
        const range = Math.fround(this.getPawnRange()) * CLIPPING_RANGE_SCALE;
        const originX = Math.fround(origin.x), originY = Math.fround(origin.y);
        const limit = inWorld ? this.pawnLimit : 10000;

        this.arrVisiblePawns.length = 0;
        this.projectors.largeShadowCasters.clear();
        for (const component of this.pawnRenderables) {
            const pawn = component.getParent();
            const filterPawn = resetDynamicActorFilter(pawn);
            const state = this.resolvePawnLocation(pawn);
            const dx = Math.fround(state.position.x) - originX, dy = Math.fround(state.position.y) - originY;
            const inRange = inWorld ? component.updateActorView(Math.sqrt(dx * dx + dy * dy), range) : component.prepareActorView();

            if (!state.sector || !state.sector.staticMeshGroup) {
                pawn.visible = false;
                continue;
            }

            pawn.visible = !pawn.getUnrealScriptProperty("bHidden") && (pawn !== player || !isObserving) && inRange;
            if (pawn.visible) {
                let leafVisible = false;
                if (pawn.findComponent("script")) {
                    const leaves = component.getAmbientZone(state.sector).leaves;

                    for (let i = 0; i < leaves.length; i++)
                        if (state.sector.visibleLeaves.has(leaves[i])) {
                            leafVisible = true;
                            break;
                        }
                    if (leafVisible && state.sector.hasActiveAntiPortals && state.sector.isPawnOccluded(component.getRenderBox(), leaves)) leafVisible = false;
                } else leafVisible = state.leafIndex !== null && state.sector.visibleLeaves.has(state.leafIndex);

                pawn.visible = leafVisible;
                if (leafVisible) {
                    const sphere = component.getRenderSphere();
                    const largeShadow = this.projectors.isLargeShadowCaster(sphere.radius, state.position, player.position);
                    pawn.visible = !frustumCullingEnabled || frustum.intersectsSphere(sphere);
                    if (pawn.visible && filterPawn) setProperty(pawn, "bDynamicActorFilterState", true);
                    if ((pawn.visible || largeShadow) && pawn.checkLoadingResource(false)) pawn.visible = false;
                    else if (largeShadow) this.projectors.largeShadowCasters.add(pawn);
                }
            }
            if (pawn.visible) {
                if (limit < 10000 && pawn !== player) this.arrVisiblePawns.push(component);
                else component.createSkin();
            }
        }
        if (this.arrVisiblePawns.length > limit)
            this.arrVisiblePawns.sort((a, b) => a.getParent().position.distanceToSquared(origin) - b.getParent().position.distanceToSquared(origin));
        this.arrVisiblePawns.forEach((component, index) => {
            component.getParent().visible = index < limit;
            if (index < limit) component.createSkin();
            else this.projectors.largeShadowCasters.delete(component.getParent());
        });

        this.sectors.forEach(row => row.forEach(sector => {
            for (const pawn of sector.pawns.children) {
                const state = this.resolvePawnLocation(pawn);

                if (!state.sector || !state.sector.staticMeshGroup) {
                    pawn.visible = false;
                    continue;
                }

                pawn.visible = state.leafIndex !== null && state.sector.visibleLeaves.has(state.leafIndex);
            }
        }));
    }

}

export default PawnCrowdComponent;
