import UAActor from "./un-aactor";
import type { USound } from "./un-sound";
import type { DecodeLibraryBuilder } from "./decode-library-builder";
import type { Vector3Arr } from "./library-types";
import type { IAudioDecodeInfo } from "./decode-library";

export type AmbientSoundTypes_T = "always" | "day" | "night" | "water";
export type IAmbientSoundObjectDecodeInfo = IAudioDecodeInfo & {
    type: "AmbientSoundObject",
    position: Vector3Arr,
    refDistance: number,
    maxDistance: number,
    volume: number,
    pitch: number,
    soundName: string, // resolved against the sector's soundBlobCache, see SectorObject.getSoundUri
    looping: boolean,
    soundType: AmbientSoundTypes_T,
    randomChance: number,
};

export abstract class UAmbientSoundObject extends UAActor {
    declare public readonly sound: USound;
    declare public readonly radius: number;
    declare public readonly volume: number;
    declare public readonly pitch: number;
    declare public readonly randomAmbient: number;
    declare public readonly isHiddenEdGroup: boolean;
    declare public readonly isHiddenEd: boolean;
    declare public readonly startTime: number;
    declare public readonly soundType: ASType1_T;

    protected getPropertyMap() {
        return Object.assign({}, super.getPropertyMap(), {
            "AmbientSound": "sound",
            "SoundRadius": "radius",
            "SoundVolume": "volume",
            "bHiddenEdGroup": "isHiddenEdGroup",
            "SoundPitch": "pitch",
            "AmbientRandom": "randomAmbient",
            "AmbientSoundStartTime": "startTime",
            "bHiddenEd": "isHiddenEd",
            "AmbientSoundType": "soundType"
        });
    }

    public getDecodeInfo(builder: DecodeLibraryBuilder) {
        if (this.sound) console.assert(isFinite(this.soundType));

        return decodeAmbientSound(this, builder, this.sound, this.radius, this.volume, this.pitch, this.soundType, this.randomAmbient);
    }
}

export abstract class UKeypointAmbientSound extends UAActor {
    public getDecodeInfo(builder: DecodeLibraryBuilder) {
        const properties = this.propertyDict;

        return decodeAmbientSound(this, builder, properties.get("AmbientSound"), properties.get("SoundRadius"), properties.get("SoundVolume"), properties.get("SoundPitch"), properties.get("AmbientSoundType"), properties.get("AmbientRandom") ?? 0);
    }
}

function decodeAmbientSound(actor: UAActor, builder: DecodeLibraryBuilder, sound: USound, radius: number, volume: number, pitch: number, soundType: ASType1_T, randomChance: number): IAmbientSoundObjectDecodeInfo {
    if (!sound) return null;

    console.assert(isFinite(radius));
    console.assert(isFinite(volume));
    console.assert(isFinite(pitch));
    console.assert(isFinite(randomChance));

    if (!builder.pullSound(sound)) return null;

    return {
        uuid: actor.uuid,
        name: actor.objectName,
        type: "AmbientSoundObject",
        position: actor.location.getElements(),
        refDistance: radius,
        maxDistance: radius * 50, // Core.dll GAudioMaxRadiusMultiplier 0x101cdf80 = 50.
        volume: volume / 255,
        pitch: pitch / 64,
        soundName: sound.name,
        looping: randomChance <= 0 || randomChance >= 100,
        soundType: AS_TYPE_NAMES[(soundType?.valueOf() as ASType1_T) ?? ASType1_T.AST1_Always],
        randomChance
    };
}

export enum ASType1_T {
    AST1_Always,
    AST1_Day,
    AST1_Night,
    AST1_Water
}

const AS_TYPE_NAMES: Record<ASType1_T, AmbientSoundTypes_T> = {
    [ASType1_T.AST1_Always]: "always",
    [ASType1_T.AST1_Day]: "day",
    [ASType1_T.AST1_Night]: "night",
    [ASType1_T.AST1_Water]: "water"
};

export default UAmbientSoundObject;
