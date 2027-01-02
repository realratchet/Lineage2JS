import { BSPVolume } from "./volume-actor";
import type { PhysicsVolumeDecodeInfo_T } from "@l2js/engine/contracts/volume";

export class PhysicsVolume extends BSPVolume {
    public readonly objectPath: string;

    public constructor(info: PhysicsVolumeDecodeInfo_T, isLevelActor: boolean = true) {
        super(info, isLevelActor);
        this.objectPath = info.objectPath;
        this.applyVolumeTransform();
    }
}

export default PhysicsVolume;
