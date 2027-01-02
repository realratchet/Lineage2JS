import Actor, { type ActorInfo_T } from "./actor";
import type { IVolumeBspDecodeInfo } from "@l2js/engine/contracts/volume";
import type { Vector3Arr } from "@l2js/engine";
import Rotator from "../utils/rotator";
import { encompassesVolume } from "../physics/volume-bsp";
import { Vector3 } from "three";
import type { ScriptNativeCall_T, ScriptValue_T } from "../ue-script/vm";

const tmpRotator = new Rotator();
const tmpLocation = new Vector3();

export abstract class VolumeActor extends Actor {
    public readonly isVolume = true;

    protected applyVolumeTransform() {
        this.position.fromArray(this.getUnrealScriptProperty("Location") as Vector3Arr);
        const [pitch, yaw, roll] = this.getUnrealScriptProperty("Rotation") as Vector3Arr;
        tmpRotator.set(pitch, yaw, roll).toQuaternion(this.quaternion);
        this.scale.fromArray(this.getUnrealScriptProperty("DrawScale3D") as Vector3Arr).multiplyScalar(this.getUnrealScriptProperty("DrawScale") as number);
    }

    public encompasses(location: Vector3): boolean {
        if (!this.getUnrealScriptProperty("Brush")) return false;

        return this.containsPoint(location);
    }

    protected abstract containsPoint(location: Vector3): boolean;

    public callUnrealNative(call: ScriptNativeCall_T): ScriptValue_T {
        if (call.name.toLowerCase() === "encompasses") return this.encompasses(tmpLocation.fromArray(call.args[0] as Vector3Arr));

        return super.callUnrealNative(call);
    }
}

export abstract class BSPVolume extends VolumeActor {
    public readonly bsp: IVolumeBspDecodeInfo | null;

    protected constructor(info: ActorInfo_T & { bsp: IVolumeBspDecodeInfo | null }, isLevelActor: boolean = true) {
        super(info, isLevelActor);
        this.bsp = info.bsp;
    }

    protected containsPoint(location: Vector3): boolean {
        if (!this.bsp) throw new Error(`Volume '${this.name}' has no decoded Brush.`);

        return encompassesVolume(location, this.bsp);
    }
}

export default VolumeActor;
