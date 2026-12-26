import type { IScriptFunctionDecodeInfo } from "@l2js/engine/contracts/script";
import { NativeFunctionIndex_T } from "../ue-script/native-function-index";
import { COMPONENT_EVENT_NOT_HANDLED, ComponentEventResult_T, IObject, ObjectComponent } from "./components";
import UnScriptVM, { getProperty, setProperty, registerLevelActor, ScriptHost_T, ScriptNativeCall_T, ScriptValue_T } from "../ue-script/vm";
import { setActorOwner, type OwnedActor_T } from "../objects/components/actor-ownership-component";

export const SCRIPT_CALL_EVENT = "scriptCall";
export const SCRIPT_NATIVE_EVENT = "scriptNative";

export type ScriptCallEvent_T = { name: string, args: ScriptValue_T[] };
export type ScriptObjectFactory_T = (classId: string) => ScriptHost_T;

function handlesUnrealScriptFunction(this: ScriptHost_T, fn: IScriptFunctionDecodeInfo): boolean {
    if (fn.id !== "engine.Actor.PreBeginPlay") return false;

    const level = getProperty(this, "Level") as ScriptHost_T;

    // The client has no GameInfo for the server-side relevance check.
    return !level || !getProperty(level, "Game");
}

export class ScriptComponent<TParent extends IObject & ScriptHost_T = IObject & ScriptHost_T> extends ObjectComponent<TParent> {
    public readonly componentName = "script";
    public readonly updateOrder = -100;
    protected vm: UnScriptVM;
    protected objectFactory: ScriptObjectFactory_T;
    protected readonly classId: string;
    protected readonly initializeHost: boolean;
    protected readonly properties = new Map<string, ScriptValue_T>();
    protected hasBegunPlay = false;
    protected isDestroyed = false;

    public constructor(vm: UnScriptVM, objectFactory: ScriptObjectFactory_T, classId: string, initializeHost: boolean = true) {
        super();

        this.vm = vm;
        this.objectFactory = objectFactory;
        this.classId = classId;
        this.initializeHost = initializeHost;
    }

    public setRuntime(vm: UnScriptVM, objectFactory: ScriptObjectFactory_T, requireFrame: boolean = true): void {
        vm.bindHost(this.getParent(), requireFrame);
        this.vm = vm;
        this.objectFactory = objectFactory;
    }

    public onAttach(): void {
        const parent = this.getParent();
        if (!parent.handlesUnrealScriptFunction) parent.handlesUnrealScriptFunction = handlesUnrealScriptFunction;

        if (this.initializeHost) {
            this.vm.initializeHost(parent);
            const library = this.vm.getHostLibrary(parent), level = this.vm.getLevel(library), info = this.vm.getLevelInfo(library);

            if (info) setProperty(parent, "Level", info);
            if (level && this.vm.invokeNative(parent, parent, NativeFunctionIndex_T.IsA, "IsA", ["Actor"])) setProperty(parent, "XLevel", level);
        } else this.vm.bindHost(parent, false);
        registerLevelActor(parent);
    }

    public onDetach(): void { this.destroy(); }

    public getHasBegunPlay(): boolean { return this.hasBegunPlay; }

    public beginPlay(initialize?: () => void): void {
        if (this.hasBegunPlay || this.isDestroyed) return;

        this.preBeginPlay();
        this.beginPlayEvent("BeginPlay");
        if (this.isDestroyed || getProperty(this.getParent(), "bDeleteMe")) return;
        if (initialize) initialize();
        this.beginPlayEvent("PostBeginPlay");
        this.beginPlayEvent("SetInitialState");
        this.beginPlayEvent("PostNetBeginPlay");
    }

    public preBeginPlay(): void {
        if (this.hasBegunPlay || this.isDestroyed) return;

        this.hasBegunPlay = true;
        registerLevelActor(this.getParent());
        this.beginPlayEvent("PreBeginPlay");
    }

    public beginPlayEvent(name: string): void {
        if (this.isDestroyed || getProperty(this.getParent(), "bDeleteMe")) return;
        if (this.hasFunction(name)) this.call(name);
    }

    public tick(deltaTime: number): void {
        if (!this.hasBegunPlay || this.isDestroyed) return;

        const parent = this.getParent();

        if (this.vm.hasTickFunction(parent)) this.call("Tick", [deltaTime]);
        this.vm.processState(parent, deltaTime);
        this.updateTimers(deltaTime);
    }

    public updateTimers(deltaTime: number): void {
        if (!this.hasBegunPlay || this.isDestroyed) return;

        const parent = this.getParent();

        const rate = Math.fround(getProperty(parent, "TimerRate") as number);

        if (!(rate > 0)) return;

        const counter = Math.fround(Math.fround(getProperty(parent, "TimerCounter") as number) + Math.fround(deltaTime));

        setProperty(parent, "TimerCounter", counter);
        if (!(counter >= rate)) return;

        // AActor::UpdateTimers 0x10594900..0x1059499f dispatches once after normalizing all elapsed intervals.
        const ticks = Math.trunc(counter / rate) | 0;

        setProperty(parent, "TimerCounter", Math.fround(counter - rate * ticks));
        if (ticks && !getProperty(parent, "bTimerLoop")) setProperty(parent, "TimerRate", 0);
        if (!this.isDestroyed) this.call("Timer");
    }

    public onUpdate(_currentTime: number, deltaTime: number): void { this.tick(deltaTime); }

    public destroy(notify = true): void {
        if (this.isDestroyed) return;

        this.isDestroyed = true;

        if (notify && this.hasBegunPlay && this.hasFunction("Destroyed")) this.call("Destroyed");
    }

    public call(name: string, args: ScriptValue_T[] = []): ScriptValue_T {
        const parent = this.getParent();
        const event: ScriptCallEvent_T = { name, args };

        this.dispatchEvent(SCRIPT_CALL_EVENT, event);

        return this.vm.call(parent, name, args);
    }

    public dispatchNative(call: ScriptNativeCall_T): ComponentEventResult_T<ScriptValue_T> {
        if (call.index === NativeFunctionIndex_T.SetOwner) {
            const parent = this.getParent();

            if (call.context !== parent) throw new Error(`SetOwner context does not match '${parent.scriptClassId}'.`);
            if (!(parent as any).isObject3D || !this.vm.invokeNative(parent, parent, NativeFunctionIndex_T.IsA, "IsA", ["Actor"])) throw new Error(`SetOwner requires an actor host.`);
            setActorOwner(parent as unknown as OwnedActor_T, (call.args[0] ?? null) as unknown as OwnedActor_T);
            return undefined;
        }
        return this.dispatchEvent<ScriptValue_T>(SCRIPT_NATIVE_EVENT, call);
    }

    public createObject(classId: string, factory: ScriptObjectFactory_T = this.objectFactory): ScriptHost_T {
        const object = factory(classId);

        this.vm.initializeHost(object, this.vm.getHostLibrary(object) || this.vm.getHostLibrary(this.getParent()));
        return object;
    }
    public hasFunction(name: string): boolean { return this.vm.hasScriptFunction(this.getParent(), name); }

    public onEvent(type: string, data: unknown): ComponentEventResult_T<ScriptValue_T> {
        if (type !== SCRIPT_CALL_EVENT) return COMPONENT_EVENT_NOT_HANDLED;

        const event = data as ScriptCallEvent_T;

        return this.vm.call(this.getParent(), event.name, event.args);
    }

    public getVM(): UnScriptVM { return this.vm; }
    public getClassId(): string { return this.classId; }
    public getProperties(): Map<string, ScriptValue_T> { return this.properties; }
}
