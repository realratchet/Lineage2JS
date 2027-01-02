import { COMPONENT_EVENT_NOT_HANDLED, type ComponentEventResult_T, ObjectComponent } from "../../game/components";
import { SCRIPT_NATIVE_EVENT } from "../../game/script-component";
import type BaseActor from "../../base-actor";
import type { ScriptNativeCall_T, ScriptValue_T } from "../../ue-script/vm";
import type { IAnimationNotifyDecodeInfo } from "@l2js/engine/contracts/anim-notify";
import type { INpcEnterEvent } from "@l2js/engine/contracts/pawn";

export const ANIMATION_NOTIFY_EVENT = "animationNotify";
export const NPC_ENTER_EVENT = "npcEnter";

export abstract class ActorEventComponent extends ObjectComponent<BaseActor> {
    public onEvent(type: string, data: unknown): ComponentEventResult_T<ScriptValue_T | void> {
        switch (type) {
            case ANIMATION_NOTIFY_EVENT: return this.onAnimationNotify(data as IAnimationNotifyDecodeInfo);
            case NPC_ENTER_EVENT: return this.onNpcEnter(data as INpcEnterEvent);
            case SCRIPT_NATIVE_EVENT: return this.onScriptNative(data as ScriptNativeCall_T);
            default: return COMPONENT_EVENT_NOT_HANDLED;
        }
    }

    protected abstract onAnimationNotify(notify: IAnimationNotifyDecodeInfo): ComponentEventResult_T<ScriptValue_T | void>;
    protected abstract onNpcEnter(event: INpcEnterEvent): ComponentEventResult_T<ScriptValue_T | void>;
    protected abstract onScriptNative(call: ScriptNativeCall_T): ComponentEventResult_T<ScriptValue_T | void>;
}

export default ActorEventComponent;
