import { Material, NormalBlending, Texture } from "three";
import { COMPONENT_EVENT_NOT_HANDLED, GameObject, ObjectComponent, type ComponentEventResult_T } from "../../game/components";
import type BaseActor from "../../base-actor";
import type { DecodeLibrary } from "@l2js/engine";
import ActorMeshComponent from "../../rendering/components/actor-mesh-component";
import decodeObject3D from "../../assets/decoders/object3d-decoder";
import type { IEmitterActorDecodeInfo, IEmitterDecodeInfo } from "@l2js/engine/contracts/emitter";
import type RenderManager from "../../rendering/render-manager";
import { AnimationComponent, ExtraMeshAnimationComponent } from "./animation-component";
import type LitSkinnedMesh from "../lit-skinned-mesh";
import type MeshStaticMaterial from "../../materials/mesh-static-material/mesh-static-material";
import { WeaponType, type IWeaponEnchantEffect, type IWeaponEnchantMesh } from "@l2js/engine/contracts/pawn";
import { EQUIPMENT_MESHES_CHANGED_EVENT } from "../../rendering/components/pawn-renderable-component";
import { PAWN_TELEPORTED_EVENT } from "../../physics/components/pawn-movement-component";
import CloakSimulation from "../cloak-simulation";

const basePawnSize = Math.fround(Math.sqrt(207));

// C4 GetPcMeshName 0x10468834 and SetMeshes 0x105ddc74 use different ordinals from the header.
export enum EPawnSubMeshStyle_T {
    PMS_Boots = 0,
    PMS_LowBody = 1,
    PMS_UpBody = 2,
    PMS_Glove = 3,
    PMS_Hair2 = 4,
    PMS_Hair1 = 5,
    PMS_Helm = 6,
    PMS_Face = 7,
    PMS_RightHand = 8,
    PMS_LeftHand = 9,
    PMS_RightArm = 10,
    PMS_LeftArm = 11,
    PMS_Cloak = 12
}

const weaponBones: Record<number, string> = {
    [EPawnSubMeshStyle_T.PMS_RightHand]: "RightHandBone",
    [EPawnSubMeshStyle_T.PMS_LeftHand]: "LeftHandBone",
    [EPawnSubMeshStyle_T.PMS_RightArm]: "RightArmBone",
    [EPawnSubMeshStyle_T.PMS_LeftArm]: "LeftArmBone"
};

class EquippedItem extends GameObject {
    public readonly scriptProperties = new Map<string, any>();
}

class EquipmentMeshComponent extends ActorMeshComponent {
    public getMesh(): LitSkinnedMesh { return this.mesh; }
}

export class PawnEquipmentComponent extends ObjectComponent<BaseActor> {
    public readonly componentName = "pawnEquipment";
    protected library: DecodeLibrary;
    protected readonly renderManager: RenderManager;
    protected readonly items: { object: GameObject; bone: string | number; mesh?: LitSkinnedMesh; animation?: ExtraMeshAnimationComponent; cloak?: CloakSimulation; enchant?: IWeaponEnchantMesh }[] = [];
    protected hiddenAnimation: string = null;
    protected weaponScale: number = null;

    public constructor(library: DecodeLibrary, renderManager: RenderManager) {
        super();

        this.library = library;
        this.renderManager = renderManager;
    }

    public onAttach(): void {
        const bow = this.library.npcBow;
        const equipment = this.library.pawnEquipment;

        if (equipment) {
            for (const item of equipment.items) {
                if (!this.attachItem(item.mesh, item.skins, item.bone, item.extraMesh)) continue;
                if (item.enchantMesh) this.attachEnchantMesh(item.enchantMesh, item.bone as string);
                if (item.enchantEffect) this.attachEnchantEffect(item.enchantEffect, typeof item.bone === "string" && item.bone.startsWith("Left") ? "LeftHandBone" : "RightHandBone");
            }
        } else if (bow) this.attachItem(bow.weaponMesh, bow.weaponSkins, "LeftHandBone");

        this.weaponScale = null;
        this.updateWeaponScale();
        this.dispatchEvent(EQUIPMENT_MESHES_CHANGED_EVENT, this.items.filter(item => item.mesh).map(item => item.mesh));
    }

    public setLibrary(library: DecodeLibrary): void {
        const meshes = this.items.filter(item => item.mesh).map(item => item.mesh);
        const resources = new Set<Material | Texture>();

        for (const mesh of meshes) this.renderManager.retainGeometry(mesh.geometry);
        this.renderManager.retainMeshResources(meshes, resources);
        try {
            this.onDetach();
            this.library = library;
            this.hiddenAnimation = null;
            this.onAttach();
        } catch (error) {
            this.onDetach();
            throw error;
        } finally {
            for (const mesh of meshes) this.renderManager.releaseGeometry(mesh.geometry);
            this.renderManager.releaseMeshResources(resources);
        }
    }

    protected attachItem(mesh: string, skins: string[], bone: string | number, extraMesh = false): EquippedItem {
        if (!mesh || mesh.toLowerCase() === "none") return null;

        const parent = this.getParent();
        const boneName = typeof bone === "number" || bone === "cape_bone" ? bone : parent.getUnrealScriptProperty(bone) as string;

        // USubSkeletalMeshInstance::AttachedMeshRender 0x95ee0a..0x95ee1d skips absent direct-slot bones.
        if (!extraMesh && ["RightHandBone", "LeftHandBone", "RightArmBone", "LeftArmBone"].includes(bone as string)) {
            const meshes = this.getComponent<AnimationComponent>("animation").getMeshes();
            if (meshes.length && meshes.every(mesh => (mesh as any).skeleton.matchRefBone(boneName) < 0)) return null;
        }

        const item = new EquippedItem();

        (item as any).isAttachedMesh = ["RightHandBone", "LeftHandBone", "RightArmBone", "LeftArmBone"].includes(bone as string);

        item.scriptProperties.set("Mesh", mesh);
        item.scriptProperties.set("Skins", skins);
        item.scriptProperties.set("bUnlit", false);
        item.scriptProperties.set("AmbientGlow", parent.getUnrealScriptProperty("AmbientGlow"));
        item.scriptProperties.set("ScaleGlow", parent.getUnrealScriptProperty("ScaleGlow"));
        const meshComponent = item.addComponent(new EquipmentMeshComponent(this.library, this.renderManager));
        meshComponent.onUpdate();
        const equipmentMesh = meshComponent.getMesh();
        if (bone === "cape_bone") {
            const materials = Array.isArray(equipmentMesh.material) ? equipmentMesh.material : [equipmentMesh.material];
            for (const material of materials as MeshStaticMaterial[]) {
                if (!material.isStaticMeshMaterial || material.blending !== NormalBlending || material.depthWrite) continue;

                material.depthWrite = true;
                if ("USE_ALPHATEST" in material.defines && material.uniforms.alphaTest.value === 0)
                    material.uniforms.alphaTest.value = 1e-6;
            }
        }
        const animation = extraMesh ? item.addComponent(new ExtraMeshAnimationComponent(this.renderManager, equipmentMesh)) : null;
        let cloak: CloakSimulation = null;

        try {
            if (bone === "cape_bone") cloak = CloakSimulation.create(equipmentMesh);
            if (!parent.attachObjectToBone(item, boneName, false))
                throw new Error(`Pawn '${parent.scriptClassId}' cannot attach '${mesh}' to ${bone}.`);
        } catch (error) {
            item.detachComponents();
            throw error;
        }

        this.items.push({ object: item, bone, mesh: equipmentMesh, animation, cloak });
        return item;
    }

    protected attachEnchantMesh(info: IWeaponEnchantMesh, bone: string): void {
        const item = this.attachItem(info.mesh, [info.skin], bone);

        if (!item) return;

        item.scriptProperties.set("bActorShadows", false);
        item.scale.fromArray(info.scale);
        this.items[this.items.length - 1].enchant = info;
        item.traverse((object: any) => {
            if (!object.isMesh) return;

            object.isUnlit = true; // retail draws the enchant shell with D3DRS_LIGHTING off, TFACTOR fade x cube only

            const materials = Array.isArray(object.material) ? object.material : [object.material];

            for (const material of materials) {
                const fade = material.uniforms.shDiffuse.value?.fadeColors;

                if (!fade || !info.colors) continue;

                fade.color1.fromArray(info.colors[0]);
                fade.color2.fromArray(info.colors[1]);
            }
        });
    }

    protected attachEnchantEffect(info: IWeaponEnchantEffect, bone: string): void {
        const parent = this.getParent();
        const template = this.library.effectTemplates[info.path];
        // FNWeaponEffect::Init 0x763551 / 0x763796..0x763917.
        const scale = Math.sqrt(parent.getCollisionRadius() * parent.getCollisionHeight() / 207);
        const children = template.children.map(source => {
            const child = structuredClone(source) as IEmitterDecodeInfo;

            for (const side of ["min", "max"] as const) {
                child.initial.scale[side] = child.initial.scale[side].map(value => value * info.scale * scale) as [number, number, number];
                child.initial.velocity[side] = child.initial.velocity[side].map(value => value * info.velocityScale * scale) as [number, number, number];
            }

            child.initial.offset = child.initial.offset.map(value => value * scale) as [number, number, number];
            child.opacity *= info.opacity > 0 ? info.opacity : 0.001;

            // AEmitter::SetMaxParticles 0x8a3960 only scales nonzero initial spawning rates.
            if (info.num > 0 && child.initial.particlesPerSecond !== 0 && child.maxParticles !== 0) {
                child.settings.maxParticles = child.maxParticles = Math.trunc(child.maxParticles * info.num);
                child.settings.initialParticlesPerSecond = child.initial.particlesPerSecond *= info.num;
            }

            return child;
        });
        const effect = decodeObject3D(this.library, { ...template, children } as unknown as IEmitterActorDecodeInfo) as GameObject;

        this.renderManager.addTransientEffect(effect, parent);

        if (!parent.attachObjectToBone(effect, parent.getUnrealScriptProperty(bone) as string, false)) {
            this.renderManager.removeTransientEffect(effect);
            throw new Error(`Pawn '${parent.scriptClassId}' cannot attach '${info.path}' to ${bone}.`);
        }

        effect.position.fromArray(info.offset).multiplyScalar(scale);
        this.items.push({ object: effect, bone });
    }

    public hideForAnimation(animation: string, right: boolean, left: boolean): void {
        this.hiddenAnimation = animation;

        for (const { object, bone } of this.items)
            object.visible = !(typeof bone === "string" && (bone.startsWith("Right") && right || bone.startsWith("Left") && left));
    }

    protected getWeaponItem(kind: number) {
        const bone = weaponBones[kind];
        return this.items.find(item => item.bone === bone && item.mesh);
    }

    public getWeaponMesh(kind: number): LitSkinnedMesh {
        const item = this.getWeaponItem(kind);
        return item ? item.mesh : null;
    }

    public playWeaponAnimation(kind: number, name: string, tween: number, rate: number, loop: boolean): void {
        const item = this.getWeaponItem(kind);
        if (item && item.animation) item.animation.play(name, tween, rate, loop, true);
    }

    public stopWeaponAnimation(kind: number): void {
        const item = this.getWeaponItem(kind);
        if (item && item.animation) item.animation.stopOwnerAnimation(this.getParent().getAnimationAction());
    }

    public playExtraAnimation(name: string, tween: number, rate: number, loop: boolean, restart: boolean): void {
        for (const item of this.items)
            if (item.animation) item.animation.playOwnerAnimation(name, tween, rate, loop, restart);
    }

    public onEvent(type: string): ComponentEventResult_T<void> {
        if (type !== PAWN_TELEPORTED_EVENT) return COMPONENT_EVENT_NOT_HANDLED;

        for (const item of this.items)
            if (item.cloak) item.cloak.reset();
    }

    public onUpdate(_currentTime: number, deltaTime: number): void {
        this.updateWeaponScale();
        const parent = this.getParent(), action = parent.getAnimationAction();
        for (const item of this.items) {
            if (item.animation) item.animation.copyOwnerAnimation(action, deltaTime);
            if (item.cloak && parent.visible) item.cloak.update(parent, deltaTime);
        }

        if (!this.hiddenAnimation || this.getParent().isPlayingOneShotAnimation(this.hiddenAnimation)) return;

        for (const item of this.items) item.object.visible = true;
        this.hiddenAnimation = null;
    }

    protected updateWeaponScale(): void {
        const parent = this.getParent();
        const weaponScale = Math.fround(parent.getUnrealScriptProperty("WeaponScale") as number);
        const scale = weaponScale === 0 ? Math.fround(Math.fround(Math.sqrt(Math.fround(parent.getCollisionRadius()) * Math.fround(parent.getCollisionHeight()))) / basePawnSize) : weaponScale;

        if (scale === this.weaponScale) return;

        for (const item of this.items)
            if (item.enchant) {
                item.mesh.scale.setScalar(scale);
                item.object.position.fromArray(item.enchant.offset).multiply(item.object.scale).multiplyScalar(scale); // EnchantedWeaponMeshToWorld C4 0x106806af
            } else if ((item.object as any).isAttachedMesh) this.setWeaponTransform(item.mesh, item.bone, scale);
        this.weaponScale = scale;
    }

    protected setWeaponTransform(mesh: LitSkinnedMesh, bone: string | number, scale: number): void {
        // AttachedMeshToWorld C4 0x1067fa90 uses the hand axes without the weapon's RotOrigin.
        mesh.quaternion.identity();

        if (this.library.pawnEquipment?.weaponType === WeaponType.WT_DUALFIST) {
            const meshes = this.getComponent<AnimationComponent>("animation").getMeshes() as readonly LitSkinnedMesh[];

            for (const glove of meshes) {
                const index = glove.tagAliases.findIndex(alias => alias.toLowerCase() === "e_hand");
                if (index < 0) continue;

                const [offset, size] = glove.tagOrigins[index];

                if (bone === "LeftHandBone") mesh.quaternion.set(0, 1, 0, 0);
                mesh.position.x = mesh.meshOrigin.x - offset;
                if (!this.getParent().getUnrealScriptProperty("WeaponScale"))
                    scale = Math.fround(size * 0.3448275625705719) || 1; // 0x105d6a43
                break;
            }
        }

        mesh.scale.setScalar(scale);
    }

    public onDetach(): void {
        for (const item of this.items)
            if (item.object.parent) this.renderManager.removeTransientEffect(item.object);
        this.items.length = 0;
        this.dispatchEvent(EQUIPMENT_MESHES_CHANGED_EVENT, []);
    }
}

export default PawnEquipmentComponent;
