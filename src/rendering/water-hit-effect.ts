import { Quaternion, Vector3 } from "three";
import Rotator from "../utils/rotator";
import type BaseActor from "../base-actor";
import type { SectorObject } from "../objects/zone-object";
import type RenderManager from "./render-manager";
import decodeObject3D from "../assets/decoders/object3d-decoder";
import type { DecodeLibrary } from "@l2js/engine";

const tmpRotator = new Rotator();
const tmpRotation = new Quaternion();

export class WaterHitEffect {
    protected static readonly SIZE_SCALE = Math.fround(1 / 9);

    protected readonly owner: BaseActor;
    protected readonly renderManager: RenderManager;

    public constructor(owner: BaseActor, renderManager: RenderManager) {

        this.owner = owner;
        this.renderManager = renderManager;
    }

    public spawn(sector: SectorObject, effectName: string, position: Vector3, velocity: Vector3, moving: boolean): number {
        if (moving) tmpRotator.set(0, Math.trunc(Math.atan2(velocity.y, velocity.x) * 10430.219195527361), 0).toQuaternion(tmpRotation);
        else tmpRotation.copy(this.owner.quaternion);

        const effect = this.spawnEffect(sector, effectName, position, tmpRotation);
        const spawnRate = Number(sector.scriptVM.call(effect as any, "GetSpawnRate", [Math.fround(velocity.length())]));

        return Math.fround(1 / (spawnRate > 0 ? spawnRate : 2));
    }

    public spawnEffect(sector: SectorObject, effectName: string, position: Vector3, rotation: Quaternion) {
        const library = (sector as any).decodeLibrary as DecodeLibrary;
        const info = library.effectTemplates[effectName] || library.effectTemplates[effectName.toLowerCase()];

        if (!info) throw new Error(`Water hit effect '${effectName}' is not in '${library.name}'.`);

        const effect = decodeObject3D(library, info);

        sector.scriptVM.initializeHost(effect as any, library);

        effect.position.copy(position);
        const scale = Math.fround(this.owner.getCollisionRadius() * WaterHitEffect.SIZE_SCALE);
        for (const emitter of (effect as any).scriptProperties.get("Emitters")) emitter.setSizeScale(scale);
        effect.quaternion.copy(rotation);

        this.renderManager.addTransientEffect(effect);

        return effect;
    }
}

export default WaterHitEffect;
