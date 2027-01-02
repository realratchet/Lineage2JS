import type { Collider, RigidBody, World } from "@dimforge/rapier3d";
import VolumeActor from "./volume-actor";
import type BSPCollider from "./bsp-collider";
import { getCollisionFlag, type ActorCollisionProfile_T, type CollisionPrimitive_T, type ICollidable } from "./objects";
import { Vector3 } from "three";
import { pointPrimitive } from "../physics/collision-primitive";
import { getScriptPropertyName } from "../ue-script/script-properties";
import type { ScriptNativeCall_T, ScriptValue_T } from "../ue-script/vm";
import { callSetCollision, isSetCollisionCall } from "../physics/components/physics-component";

const zeroExtent = new Vector3();

export class Volume extends VolumeActor implements ICollidable {
    public readonly isCollidable = true;
    public readonly collisionOwner: BSPCollider;
    protected readonly collisionProfile: ActorCollisionProfile_T;

    public constructor(owner: BSPCollider) {
        super({ uuid: owner.actorUuid, name: owner.name, scriptClassId: owner.scriptClassId, scriptProperties: Object.fromEntries(owner.scriptProperties) });

        this.collisionOwner = owner;
        this.collisionProfile = { ...owner.getCollisionProfile() };
        this.applyVolumeTransform();
    }

    public createCollider(_world: World): Collider { throw new Error(`Actor '${this.name}' uses the collider of '${this.collisionOwner.name}'.`); }
    public getCollider(): Collider { return this.collisionOwner.getCollider(); }
    public getRigidbody(): RigidBody { return this.collisionOwner.getRigidbody(); }
    public getCollisionProfile(): ActorCollisionProfile_T { return this.collisionProfile; }
    public getCollisionPrimitive(): CollisionPrimitive_T { return this.collisionOwner.getCollisionPrimitive(); }
    public getCollisionRadius(): number { return this.collisionProfile.collisionRadius; }
    public getCollisionHeight(): number { return this.collisionProfile.collisionHeight; }
    public setUnrealScriptProperty(id: string, value: ScriptValue_T): void {
        super.setUnrealScriptProperty(id, value);

        const flag = getCollisionFlag(getScriptPropertyName(id));
        if (flag) this.collisionProfile[flag] = !!value;
    }

    protected containsPoint(location: Vector3): boolean {
        return !!pointPrimitive(this.getCollisionPrimitive(), location, zeroExtent);
    }

    public callUnrealNative(call: ScriptNativeCall_T): ScriptValue_T {
        if (isSetCollisionCall(call)) return callSetCollision(this, call);

        return super.callUnrealNative(call);
    }
}

export default Volume;
