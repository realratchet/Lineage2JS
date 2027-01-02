import { BSPVolume } from "./volume-actor";
import type { IMusicVolumeDecodeInfo } from "@l2js/engine/contracts/volume";

export class MusicVolume extends BSPVolume {
    public constructor(info: IMusicVolumeDecodeInfo) { super(info); }
}

export default MusicVolume;
