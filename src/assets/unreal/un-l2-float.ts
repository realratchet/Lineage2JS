import UAActor from "./un-aactor";
import type FVector from "./un-vector";
import type { TagState_T } from "./contracts/actor";

export { TagState_T } from "./contracts/actor";

export abstract class UL2Float extends UAActor {
    declare public readonly state: TagState_T;
    declare public readonly fishType: number;
    declare public readonly hasGut: boolean;
    declare public readonly waterEffectTimer: number;
    declare public readonly oldEffectLocation: FVector;
    declare public readonly effectElapsedTime: number;
    declare public readonly effectType: number;
    declare public readonly originalLocation: FVector;
    declare public readonly waitAnimName: string;
    declare public readonly battleAnimName: string;
    declare public readonly battleWaitAnimName: string[];

    protected getPropertyMap() {
        return Object.assign({}, super.getPropertyMap(), {
            "State": "state",
            "FishType": "fishType",
            "Gut": "hasGut",
            "WaterEffectTimer": "waterEffectTimer",
            "OldEffectLoc": "oldEffectLocation",
            "fEffectElapsedTime": "effectElapsedTime",
            "EffectType": "effectType",
            "OrgLocation": "originalLocation",
            "WaitAnimName": "waitAnimName",
            "BattleAnimName": "battleAnimName",
            "BattleWaitAnimName": "battleWaitAnimName"
        });
    }
}

export default UL2Float;
