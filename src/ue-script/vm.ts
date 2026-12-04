import { NativeFunctionIndex_T } from "./native-function-index";
import UNativeRegistry from "./native-registry";
import ConfigCache from "./config-cache";
import { CastToken_T, ExprToken_T, EStateFlags_T, ObjectFlags_T, PropertyFlags_T } from "@l2js/core";
import { EClassFlags_T } from "@l2js/core/unreal/un-class";
import { ENetRole_T } from "../assets/unreal/un-aactor";
import DecodeLibrary, { hasScriptStateCode } from "@l2js/engine/decode-library";
import type GameManager from "../game/game-manager";
import type { IEngineComponent } from "../game/components";
import type { Vector3Arr } from "@l2js/engine";
import type { ScriptPropertyValue_T, IScriptBytecodeOffsetDecodeInfo, IScriptFunctionDecodeInfo, ScriptBytecodeValue_T, IScriptBytecodeEntryDecodeInfo, IScriptClassDecodeInfo, IScriptStateDecodeInfo } from "@l2js/engine/contracts/script";

export type ScriptValue_T = ScriptPropertyValue_T | IScriptBytecodeOffsetDecodeInfo | ScriptHost_T | ScriptValue_T[] | { [key: string]: ScriptValue_T } | undefined;
export type ScriptProperties_T = Map<string, ScriptValue_T> | Record<string, ScriptValue_T>;

export type ScriptNativeCall_T = {
    index: number,
    name: string,
    args: ScriptArgument_T[],
    self: ScriptHost_T,
    context: ScriptHost_T
};

export type ScriptHost_T = {
    scriptClassId: string,
    isLevelActor?: boolean,
    isClassDefaultObject?: boolean,
    scriptProperties?: ScriptProperties_T,
    getUnrealScriptProperty?(id: string): ScriptValue_T,
    setUnrealScriptProperty?(id: string, value: ScriptValue_T): void,
    handlesUnrealScriptFunction?(fn: IScriptFunctionDecodeInfo): boolean,
    handlesUnrealNative?(index: number, name: string): boolean,
    callUnrealNative?(call: ScriptNativeCall_T): ScriptValue_T,
    postEditChange?(): void
};

export type ScriptSlot_T = {
    arrayElementDefault?: ScriptValue_T,
    get(): ScriptValue_T,
    set(value: ScriptValue_T): void
};

export type ScriptArgument_T = ScriptValue_T | ScriptSlot_T;
type ScriptDelegate_T = { object: ScriptValue_T, functionName: string };
type ScriptDelegateCall_T = { context: ScriptHost_T, fn: IScriptFunctionDecodeInfo, vm: UnScriptVM };
type PropertyTextToken_T = { value: string, offset: number };
type PropertyTextImport_T = { value: ScriptValue_T, offset: number, isWritten: boolean };

export type ScriptFrame_T = {
    fn: IScriptFunctionDecodeInfo | IScriptStateDecodeInfo,
    self: ScriptHost_T,
    context: ScriptHost_T,
    locals: Map<string, ScriptArgument_T>,
    returnValue: ScriptValue_T,
    didReturn: boolean,
    stopped: boolean
};

const CPF_Parm = 0x00000080;
const CPF_OutParm = 0x00000100;
const CPF_ReturnParm = 0x00000400;
const FUNC_Native = 0x00000400;
const NAME_SIZE = 64;
const assignmentNatives = new Set([
    NativeFunctionIndex_T.MultiplyEqual_ByteByte, NativeFunctionIndex_T.DivideEqual_ByteByte, NativeFunctionIndex_T.AddEqual_ByteByte, NativeFunctionIndex_T.SubtractEqual_ByteByte, NativeFunctionIndex_T.AddAdd_PreByte, NativeFunctionIndex_T.SubtractSubtract_PreByte, NativeFunctionIndex_T.AddAdd_Byte, NativeFunctionIndex_T.SubtractSubtract_Byte,
    NativeFunctionIndex_T.MultiplyEqual_IntFloat, NativeFunctionIndex_T.DivideEqual_IntFloat, NativeFunctionIndex_T.AddEqual_IntInt, NativeFunctionIndex_T.SubtractEqual_IntInt, NativeFunctionIndex_T.AddAdd_PreInt, NativeFunctionIndex_T.SubtractSubtract_PreInt, NativeFunctionIndex_T.AddAdd_Int, NativeFunctionIndex_T.SubtractSubtract_Int,
    NativeFunctionIndex_T.MultiplyEqual_FloatFloat, NativeFunctionIndex_T.DivideEqual_FloatFloat, NativeFunctionIndex_T.AddEqual_FloatFloat, NativeFunctionIndex_T.SubtractEqual_FloatFloat,
    NativeFunctionIndex_T.MultiplyEqual_VectorFloat, NativeFunctionIndex_T.DivideEqual_VectorFloat, NativeFunctionIndex_T.AddEqual_VectorVector, NativeFunctionIndex_T.SubtractEqual_VectorVector,
    NativeFunctionIndex_T.MultiplyEqual_RotatorFloat, NativeFunctionIndex_T.DivideEqual_RotatorFloat, NativeFunctionIndex_T.MultiplyEqual_VectorVector, NativeFunctionIndex_T.AddEqual_RotatorRotator, NativeFunctionIndex_T.SubtractEqual_RotatorRotator
]);
const postAssignmentNatives = new Set([NativeFunctionIndex_T.AddAdd_Byte, NativeFunctionIndex_T.SubtractSubtract_Byte, NativeFunctionIndex_T.AddAdd_Int, NativeFunctionIndex_T.SubtractSubtract_Int]);

enum EPollSlowFuncs {
    EPOLL_Sleep = 384,
    EPOLL_FinishInterpolation = 302,
    AI_PollFinishRotation = 509
}

type StateFrame_T = { initializedProperties?: ScriptProperties_T, node: IScriptStateDecodeInfo, cls: IScriptClassDecodeInfo, vm: UnScriptVM, probeMask: bigint, execution: ScriptExecutor | null, latentAction: number, isEndingState: boolean, stateChanged: boolean, hasTick: boolean };
type ObjectName_T = { names: Map<string, WeakRef<ScriptHost_T>>, name: string, object: WeakRef<ScriptHost_T> };
type ScriptObjectClasses_T = { parents: Map<string, string | null>, aliases: Map<string, string>, vm?: WeakRef<UnScriptVM> };
type ScriptResource_T = ScriptHost_T & { isScriptResource: true, scriptObjectPath: string };

export type ScriptLevelActors_T = { getFirstDynamicActor(): number, getLevelActorCount(): number, getLevelActor(index: number): ScriptHost_T | null, addLevelActor(actor: ScriptHost_T): void, removeLevelActor(actor: ScriptHost_T): void };
export type ScriptTraceQuery_T = { sourceActor: ScriptHost_T, start: Vector3Arr, end: Vector3Arr, extent: Vector3Arr, traceActors: boolean, material: boolean };
export type ScriptTraceResult_T = { actor: ScriptHost_T, location: Vector3Arr, normal: Vector3Arr, material: ScriptValue_T };
export type ScriptLevel_T = ScriptLevelActors_T & { singleLineCheck(query: ScriptTraceQuery_T): ScriptTraceResult_T | null };

const cacheLevelActors = new WeakMap<ScriptHost_T, ScriptLevelActors_T>();
const cacheActorLevels = new WeakMap<ScriptHost_T, ScriptLevelActors_T | null>();
const cacheObjectNames = new WeakMap<IScriptClassDecodeInfo, number>();
const cacheOuterObjects = new WeakMap<ScriptHost_T, Map<string, WeakRef<ScriptHost_T>>>();
const objectNames = new FinalizationRegistry<ObjectName_T>(entry => {
    if (entry.names.get(entry.name) === entry.object) entry.names.delete(entry.name);
});
const transientPackage: ScriptHost_T = { scriptClassId: "core.Package", isLevelActor: false, scriptProperties: { Name: "Transient", Outer: null, Class: "core.Package", ObjectFlags: 0 } };
let colorModifier: ScriptHost_T = null;

function isIn(object: ScriptHost_T, parent: ScriptHost_T): boolean {
    const seen = new Set<ScriptHost_T>();

    for (let node = getProperty(object, "Outer"); node && typeof node === "object"; node = getProperty(node as ScriptHost_T, "Outer")) {
        if (node === parent) return true;
        if (seen.has(node as ScriptHost_T)) throw new Error(`Cyclic UnrealScript object Outer.`);
        seen.add(node as ScriptHost_T);
    }
    return false;
}

export function setLevelActors(level: ScriptHost_T, actors: ScriptLevelActors_T): void { cacheLevelActors.set(level, actors); }
export function deleteLevelActors(level: ScriptHost_T): void { cacheLevelActors.delete(level); }
export function getLevelActors(actor: ScriptHost_T): ScriptLevelActors_T {
    const level = getProperty(actor, "Level") as ScriptHost_T, actors = level && typeof level === "object" ? cacheLevelActors.get(level) : null;

    if (!actors) throw new Error(`UnrealScript actor '${actor.scriptClassId}' has no registered level actor list`);
    return actors;
}

export function registerLevelActor(actor: ScriptHost_T): void {
    if (actor.isLevelActor === false || cacheActorLevels.get(actor) || !getProperty(actor, "Level")) return;
    const actors = getLevelActors(actor);

    actors.addLevelActor(actor);
    cacheActorLevels.set(actor, actors);
}

export function updateLevelActor(actor: ScriptHost_T): void {
    if (actor.isLevelActor === false) return;
    if (!cacheActorLevels.has(actor)) { registerLevelActor(actor); return; }
    const previous = cacheActorLevels.get(actor), next = getProperty(actor, "Level") ? getLevelActors(actor) : null;

    if (next === previous) return;
    if (previous) previous.removeLevelActor(actor);
    if (next) next.addLevelActor(actor);
    cacheActorLevels.set(actor, next);
}

export function unregisterLevelActor(actor: ScriptHost_T): void {
    const actors = cacheActorLevels.get(actor);

    if (actors) actors.removeLevelActor(actor);
    cacheActorLevels.delete(actor);
}

const cacheStateFrames = new WeakMap<ScriptHost_T, StateFrame_T>();
// Core.dll FName indices 300..363; execEnable 0x101412f0, execDisable 0x10141420.
const arrProbeNames = ["Spawned", "Destroyed", "GainedChild", "LostChild", "Probe4", "Probe5", "Trigger", "UnTrigger", "Timer", "HitWall", "Falling", "Landed", "PhysicsVolumeChange", "Touch", "UnTouch", "Bump", "BeginState", "EndState", "BaseChange", "Attach", "Detach", "ActorEntered", "ActorLeaving", "ZoneChange", "AnimEnd", "EndedRotation", "InterpolateEnd", "EncroachingOn", "EncroachedBy", "NotifyTurningInPlace", "HeadVolumeChange", "PostTouch", "PawnEnteredVolume", "MayFall", "CheckDirectionChange", "PawnLeavingVolume", "Tick", "PlayerTick", "ModifyVelocity", "CheckMovementTransition", "SeePlayer", "EnemyNotVisible", "HearNoise", "UpdateEyeHeight", "SeeMonster", "SeeFriend", "SpecialHandling", "BotDesireability", "NotifyBump", "NotifyPhysicsVolumeChange", "AIHearSound", "NotifyHeadVolumeChange", "NotifyLanded", "NotifyHitWall", "PostNetReceive", "PreBeginPlay", "BeginPlay", "PostBeginPlay", "Probe58", "PhysicsChangedFor", "ActorEnteredVolume", "ActorLeavingVolume", "PrepareForMove", "All"];
const cacheProbeMasks = new Map(arrProbeNames.map((name, index) => [name.toLowerCase(), 1n << BigInt(index)]));

function getFieldName(id: string): string {
    const index = id.lastIndexOf(".");

    return index < 0 ? id : id.slice(index + 1);
}

function isPropertyPorted(field: IScriptClassDecodeInfo["fields"][number]): boolean {
    return field.arrayDimensions > 0 && field.name.toLowerCase() !== "class" && (
        field.categoryName.toLowerCase() !== "none" || !(field.flags & (PropertyFlags_T.CPF_Transient | PropertyFlags_T.CPF_Native)));
}

const cacheClassFields = new WeakMap<IScriptClassDecodeInfo, Map<string, IScriptClassDecodeInfo["fields"][number]>>();

function getClassField(cls: IScriptClassDecodeInfo, fieldName: string) {
    let fields = cacheClassFields.get(cls);

    if (!fields) {
        fields = new Map();

        for (const field of cls.fields) {
            const name = getFieldName(field.name).toLowerCase();

            if (!fields.has(name)) fields.set(name, field);
        }

        cacheClassFields.set(cls, fields);
    }

    return fields.get(fieldName);
}

type ClassDefault_T = { name: string, lowerName: string, fieldName: string, value: ScriptValue_T, isStructOrArray: boolean, isArray: boolean };

const cacheClassDefaults = new WeakMap<IScriptClassDecodeInfo, ClassDefault_T[]>();
const cacheDefaultObjects = new WeakMap<IScriptClassDecodeInfo, ScriptHost_T>();
const cacheDefaultConfig = new WeakMap<IScriptClassDecodeInfo, { config: ConfigCache, revision: number }>();
const scriptVMs = new Set<WeakRef<UnScriptVM>>();
const scriptVMFinalizer = new FinalizationRegistry<WeakRef<UnScriptVM>>(reference => scriptVMs.delete(reference));
const registeredScriptObjects = new Set<WeakRef<ScriptHost_T>>();
const cacheScriptObjects = new WeakMap<ScriptHost_T, WeakRef<ScriptHost_T>>();
const cacheScriptObjectClasses = new WeakMap<ScriptHost_T, ScriptObjectClasses_T>();
const cacheInputProperties = new WeakMap<IScriptClassDecodeInfo, IScriptClassDecodeInfo["fields"]>();
const cacheScriptResources = new Map<string, WeakRef<ScriptHost_T>>();
const cacheScriptResourceAliases = new WeakMap<WeakRef<ScriptHost_T>, Set<string>>();
const cacheResourceProperties = new WeakSet<ScriptHost_T>();
const cacheClassParents = new WeakMap<Record<string, string | null>, [string, string | null][]>();
let scriptLocalization: Map<string, Map<string, Map<string, string>>> = null;
const scriptObjectFinalizer = new FinalizationRegistry<WeakRef<ScriptHost_T>>(reference => {
    registeredScriptObjects.delete(reference);
    const aliases = cacheScriptResourceAliases.get(reference);

    if (aliases)
        for (const id of aliases)
            if (cacheScriptResources.get(id) === reference) cacheScriptResources.delete(id);
});

function registerScriptObject(object: ScriptHost_T, classes: ScriptObjectClasses_T): void {
    if (object !== transientPackage) cacheScriptObjectClasses.set(object, classes);
    if (cacheScriptObjects.has(object)) return;
    const reference = new WeakRef(object);

    cacheScriptObjects.set(object, reference);
    registeredScriptObjects.add(reference);
    scriptObjectFinalizer.register(object, reference);
}

export function getInputProperties(context: ScriptHost_T): IScriptClassDecodeInfo["fields"] {
    const vm = cacheScriptObjectClasses.get(context)?.vm?.deref();

    if (!vm) throw new Error(`Input property host '${context.scriptClassId}' has no script VM.`);
    const library = vm.getLibrary(), cls = library.scriptClasses[context.scriptClassId];

    if (!cls) throw new Error(`Input property class '${context.scriptClassId}' is not in the decode library.`);
    let properties = cacheInputProperties.get(cls);

    if (properties) return properties;
    properties = [];
    for (let owner = cls; owner; owner = owner.superClassId ? library.scriptClasses[owner.superClassId] : null)
        for (const field of owner.fields)
            if (field.flags & PropertyFlags_T.CPF_Input) properties.push(field);

    cacheInputProperties.set(cls, properties);
    return properties;
}

function getClassParents(parents: Record<string, string | null>): [string, string | null][] {
    let entries = cacheClassParents.get(parents);

    if (!entries) {
        entries = Object.entries(parents).map(([id, parent]) => [id.toLowerCase(), parent ? parent.toLowerCase() : null]);
        cacheClassParents.set(parents, entries);
    }
    return entries;
}

type ClassParentRecords_T = { parents: Map<string, string | null>, records: Map<Record<string, string | null>, number>, revision: number };

function loadClassParents(parents: Record<string, string | null>, cache: ClassParentRecords_T): void {
    if (cache.records.get(parents) === cache.revision) return;

    for (const [id, parent] of getClassParents(parents)) {
        const previous = cache.parents.get(id);

        if (previous !== undefined && previous !== parent) cache.revision++;
        cache.parents.set(id, parent);
    }
    cache.records.set(parents, cache.revision);
}

function getResourceKey(info: DecodeLibrary["scriptObjects"][string]): string { return info.classId.toLowerCase() + "\0" + info.path.toLowerCase(); }

export function getScriptResource(path: string): ScriptHost_T | null { return cacheScriptResources.get(path.toLowerCase())?.deref() || null; }
export function getScriptVM(host: ScriptHost_T): UnScriptVM | null { return cacheStateFrames.get(host)?.vm || null; }

function registerScriptResourceAlias(id: string, object: ScriptHost_T): void {
    id = id.toLowerCase();
    const reference = cacheScriptObjects.get(object);
    const existing = cacheScriptResources.get(id)?.deref() as ScriptResource_T;

    if (existing && existing !== object && existing.isScriptResource && existing.scriptObjectPath.toLowerCase() === id) return;
    if (!reference) throw new Error(`Script resource '${id}' has no registration.`);
    let aliases = cacheScriptResourceAliases.get(reference);

    if (!aliases) cacheScriptResourceAliases.set(reference, aliases = new Set());
    aliases.add(id);
    cacheScriptResources.set(id, reference);
}

type HostDefault_T = { key: string, value: ScriptValue_T, isEmptyArray: boolean };

const cacheHostDefaults = new WeakMap<IScriptClassDecodeInfo, Map<string, HostDefault_T[]>>();

function getClassDefaults(cls: IScriptClassDecodeInfo): ClassDefault_T[] {
    let defaults = cacheClassDefaults.get(cls);

    if (defaults) return defaults;
    if (!cls.defaults) throw new Error(`UnrealScript class '${cls.id}' has no decoded defaults`);

    defaults = Object.entries(cls.defaults).map(([name, value]) => {
        const fieldName = getFieldName(name).toLowerCase();
        const type = getClassField(cls, fieldName)?.type as any;

        return { name, lowerName: name.toLowerCase(), fieldName, value, isStructOrArray: type === "Struct" || type === "Array", isArray: type === "Array" };
    });
    cacheClassDefaults.set(cls, defaults);

    return defaults;
}

function getProperties(host: ScriptHost_T): ScriptProperties_T {
    if (host.scriptProperties) return host.scriptProperties;

    return host as unknown as Record<string, ScriptValue_T>;
}

function findPropertyKey(properties: ScriptProperties_T, id: string): string | null {
    const name = getFieldName(id);

    if (properties instanceof Map) {
        if (properties.has(id)) return id;
        if (properties.has(name)) return name;

        const lowerId = id.toLowerCase(), lowerName = name.toLowerCase();

        for (const key of properties.keys())
            if (key.toLowerCase() === lowerId || key.toLowerCase() === lowerName) return key;
    } else {
        if (id in properties) return id;
        if (name in properties) return name;

        const lowerId = id.toLowerCase(), lowerName = name.toLowerCase();

        for (const key of Object.keys(properties))
            if (key.toLowerCase() === lowerId || key.toLowerCase() === lowerName) return key;
    }

    return null;
}

export function cloneScriptValue(value: ScriptValue_T): ScriptValue_T {
    if (!value || typeof value !== "object") return value;
    if ("scriptClassId" in value) return value;
    if (Array.isArray(value)) return value.map(cloneScriptValue) as ScriptPropertyValue_T[];
    const prototype = Object.getPrototypeOf(value);

    if (prototype !== Object.prototype && prototype !== null) return value;

    const clone: Record<string, ScriptPropertyValue_T> = {};

    for (const [key, entry] of Object.entries(value)) clone[key] = cloneScriptValue(entry) as ScriptPropertyValue_T;

    return clone;
}

function getSwitchValue(value: ScriptValue_T, size: number): ScriptValue_T {
    if (typeof value === "string" && size !== 1) return value.split("\0", 1)[0].toLowerCase();
    if (size !== 0) {
        if (typeof value === "number") {
            if (Number.isNaN(value)) { debugger; throw new Error(`Unimplemented NaN Switch storage.`); }
            return size === 1 ? value & 255 : value;
        }
        if (typeof value === "boolean") return size === 1 ? Number(value) : value;
        if (size === 4 && (value === null || typeof value === "object" && "scriptClassId" in value)) return value;
    }
    throw new Error(`Unsupported ${size}-byte UnrealScript Switch value.`);
}

export function parseScriptInteger(text: string): number {
    // MSVCR70 0x7c039472 includes NBSP in its wide whitespace table.
    const match = /^[\t\n\v\f\r \u00a0]*([+-]?[0-9]+)/.exec(text);

    return match ? Number(BigInt(match[1]) & 0xffffffffn) | 0 : 0;
}

export function parseScriptFloat(text: string): number {
    // Core.dll 0x10156346 bounds appToAnsi's temporary buffer to 1023 bytes.
    const match = /^[\t\n\v\f\r ]*[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eEdD][+-]?[0-9]+)?/.exec(text.slice(0, 1023));

    return Math.fround(match ? Number(match[0].replace(/[dD]/, "e")) : 0);
}

const tmpTextFloat = new Float32Array(1), tmpTextBits = new Uint32Array(tmpTextFloat.buffer);

function formatScriptFloat(value: number): string {
    const number = Math.fround(value);

    if (Number.isNaN(number)) {
        tmpTextFloat[0] = number;
        const bits = tmpTextBits[0];

        return bits === 0xffc00000 ? "-1.#J" : `${bits & 0x80000000 ? "-" : ""}1.#R`;
    }
    if (!Number.isFinite(number)) return number < 0 ? "-1.#J" : "1.#J";
    if (Math.abs(number) >= 1e17) {
        const [digits, exponent] = number.toExponential(16).split("e");

        return `${digits.replace(".", "")}${"0".repeat(Number(exponent) - 16)}.00`;
    }
    return number.toFixed(2);
}

function getScriptPathName(value: ScriptValue_T, id: string): string {
    if (value === null) return "None";
    if (typeof value === "string") return value;
    const names: string[] = [], seen = new Set<ScriptHost_T>();

    while (value) {
        if (typeof value === "string") { names.unshift(value); break; }
        const object = asHost(value);

        if (seen.has(object)) throw new Error(`Cyclic UnrealScript object path for '${id}'.`);
        seen.add(object);
        const name = getProperty(object, "Name");

        if (typeof name !== "string") throw new Error(`UnrealScript object for '${id}' has no Name.`);
        names.unshift(name);
        value = getProperty(object, "Outer");
    }
    return names.join(".");
}

export function getLatentAction(host: ScriptHost_T): number { return cacheStateFrames.get(host)?.latentAction || 0; }

export function resetLatentAction(host: ScriptHost_T): void {
    const frame = cacheStateFrames.get(host);

    if (frame) frame.latentAction = 0;
}

export function getProperty(host: ScriptHost_T, id: string): ScriptValue_T {
    if (host.getUnrealScriptProperty) return host.getUnrealScriptProperty(id);

    const properties = getProperties(host);
    const key = findPropertyKey(properties, id);

    if (key === null) return null;

    return properties instanceof Map ? properties.get(key) : properties[key];
}

export function setProperty(host: ScriptHost_T, id: string, value: ScriptValue_T): void {
    if (host.setUnrealScriptProperty) {
        host.setUnrealScriptProperty(id, value);
        return;
    }

    const properties = getProperties(host);
    const name = getFieldName(id);
    const key = findPropertyKey(properties, id);

    if (properties instanceof Map) {
        properties.set(key ?? name, value);
        return;
    }

    properties[key ?? name] = value;
}

function getArrayStructMemberIndex(id: string): number {
    const path = id.split(".");
    const struct = path[path.length - 2].toLowerCase();
    const member = path[path.length - 1].toLowerCase();

    switch (struct) {
        case "vector":
        case "vector2d":
        case "plane":
        case "quat":
        case "quaternion": return ["x", "y", "z", "w"].indexOf(member);
        case "rotator": return ["pitch", "yaw", "roll"].indexOf(member);
        case "color": return ["r", "g", "b", "a"].indexOf(member);
        default: return -1;
    }
}

function createDefaultArrayStruct(id: string): ScriptValue_T {
    const path = id.split(".");
    const struct = path[path.length - 2].toLowerCase();

    switch (struct) {
        case "vector": return [0, 0, 0];
        case "vector2d": return [0, 0];
        case "plane":
        case "quat":
        case "quaternion":
        case "color": return [0, 0, 0, 0];
        case "rotator": return [0, 0, 0];
        default: throw new Error(`UnrealScript struct '${id}' has no value`);
    }
}

function getStructMemberKey(value: ScriptValue_T, id: string): string | number {
    if (!value || typeof value !== "object") throw new Error(`UnrealScript struct '${id}' has no value`);

    const member = getFieldName(id);

    if (Array.isArray(value)) {
        const index = getArrayStructMemberIndex(id);

        if (index < 0 || index >= value.length) throw new Error(`UnrealScript struct member '${id}' is not mapped`);

        return index;
    }

    if (member in value) return member;

    const lowerMember = member.toLowerCase();

    for (const key of Object.keys(value))
        if (key.toLowerCase() === lowerMember) return key;

    throw new Error(`UnrealScript struct member '${id}' is not in its value`);
}

function isOffset(value: ScriptBytecodeValue_T): value is IScriptBytecodeOffsetDecodeInfo {
    return value !== null && typeof value === "object" && !Array.isArray(value) && "entryIndex" in value;
}

function asHost(value: ScriptValue_T, vm?: UnScriptVM, context?: ScriptHost_T): ScriptHost_T {
    if (typeof value === "string") value = vm ? vm.getResource(value, context) : getScriptResource(value);
    if (value === null || value === undefined || typeof value !== "object" || !("scriptClassId" in value))
        throw new Error("UnrealScript context is not a script host");

    return value as ScriptHost_T;
}

export function isScriptSlot(value: ScriptArgument_T): value is ScriptSlot_T {
    return value !== null && typeof value === "object" && "get" in value && "set" in value;
}

class ScriptExecutor {
    protected readonly vm: UnScriptVM;
    protected readonly frame: ScriptFrame_T;
    protected readonly entries: IScriptBytecodeEntryDecodeInfo[];
    protected pc: number = 0;
    protected steps: number = 0;

    public constructor(vm: UnScriptVM, frame: ScriptFrame_T, entryIndex: number = 0) {
        this.vm = vm;
        this.frame = frame;
        this.entries = frame.fn.program.entries;
        this.pc = entryIndex;
    }

    protected next(): IScriptBytecodeEntryDecodeInfo {
        const entry = this.entries[this.pc++];

        if (!entry) throw new Error(`UnrealScript '${this.frame.fn.id}' read past its program`);

        return entry;
    }

    protected readOffset(): IScriptBytecodeOffsetDecodeInfo {
        const entry = this.next();

        if (!isOffset(entry.value)) throw new Error(`UnrealScript '${this.frame.fn.id}' expected an offset at '${entry.virtualOffset}'`);

        return entry.value;
    }

    protected evalLValue(): ScriptSlot_T {
        const entry = this.next();
        const opcode = entry.value as number;

        switch (opcode) {
            case ExprToken_T.LocalVariable: {
                const field = this.next(), id = field.value as string;
                const name = getFieldName(id);

                return {
                    arrayElementDefault: field.arrayElementDefault,
                    get: () => {
                        if (!this.frame.locals.has(name)) {
                            const property = this.frame.fn.fields.find(field => field.name === name);

                            if (!property || property.zeroValue === undefined) throw new Error(`Missing local zero storage '${id}'.`);
                            this.frame.locals.set(name, cloneScriptValue(property.zeroValue) as ScriptValue_T);
                        }
                        const value = this.frame.locals.get(name);

                        return isScriptSlot(value) ? value.get() : value;
                    },
                    set: value => {
                        const current = this.frame.locals.get(name);

                        if (isScriptSlot(current)) current.set(value);
                        else this.frame.locals.set(name, value);
                    }
                };
            }
            case ExprToken_T.InstanceVariable:
            case ExprToken_T.DefaultVariable: {
                const field = this.next(), id = field.value as string;
                const context = opcode === ExprToken_T.DefaultVariable && !this.frame.context.isClassDefaultObject
                    ? (cacheStateFrames.get(this.frame.context)?.vm || this.vm).getDefaultObject(this.frame.context.scriptClassId)
                    : this.frame.context;

                return {
                    arrayElementDefault: field.arrayElementDefault,
                    get: () => getProperty(context, id),
                    set: value => { setProperty(context, id, value); }
                };
            }
            case ExprToken_T.BoolVariable:
                return this.evalLValue();
            case ExprToken_T.ClassContext:
            case ExprToken_T.Context: {
                const contextValue = this.evalToken();

                const target = this.readOffset();
                this.next();

                if (contextValue === null || contextValue === undefined) {
                    if (target.entryIndex < 0) throw new Error(`UnrealScript '${this.frame.fn.id}' cannot skip null context to non-expression offset '${target.virtualOffset}'.`);
                    this.pc = target.entryIndex;
                    return { get: () => null, set: () => { } };
                }

                const previous = this.frame.context;

                this.frame.context = opcode === ExprToken_T.ClassContext ? (cacheStateFrames.get(previous)?.vm || this.vm).getDefaultObject(contextValue as string) : asHost(contextValue, this.vm, previous);

                try {
                    return this.evalLValue();
                } finally {
                    this.frame.context = previous;
                }
            }
            case ExprToken_T.ArrayElement:
            case ExprToken_T.DynArrayElement: {
                const index = Number(this.evalToken());
                const parent = this.evalLValue();

                return {
                    arrayElementDefault: parent.arrayElementDefault,
                    get: () => {
                        const value = parent.get();

                        if (!Array.isArray(value)) throw new Error(`UnrealScript '${this.frame.fn.id}' array lvalue is not an array`);

                        return value[index];
                    },
                    set: value => {
                        const array = parent.get();

                        if (!Array.isArray(array)) throw new Error(`UnrealScript '${this.frame.fn.id}' array lvalue is not an array`);

                        const copy = array.slice();

                        copy[index] = value as any;
                        parent.set(copy);
                    }
                };
            }
            case ExprToken_T.DynArrayLength: {
                const parent = this.evalLValue();

                return {
                    get: () => (parent.get() as ScriptValue_T[]).length,
                    set: value => {
                        const array = parent.get(), length = value as number;

                        if (!Array.isArray(array)) throw new Error(`UnrealScript '${this.frame.fn.id}' array length target is not an array`);
                        if (!Number.isInteger(length) || length < 0 || length > 0x7fffffff) throw new Error(`UnrealScript '${this.frame.fn.id}' invalid array length '${length}'`);
                        if (length === array.length) return;
                        if (length > array.length && parent.arrayElementDefault === undefined) throw new Error(`UnrealScript '${this.frame.fn.id}' array element default is missing`);

                        const copy = array.slice(0, length);

                        while (copy.length < length) copy.push(cloneScriptValue(parent.arrayElementDefault) as any);
                        parent.set(copy);
                    }
                };
            }
            case ExprToken_T.StructMember: {
                const field = this.next(), id = field.value as string;
                const parent = this.evalLValue();

                return {
                    arrayElementDefault: field.arrayElementDefault,
                    get: () => {
                        const value = parent.get() ?? createDefaultArrayStruct(id);

                        return (value as any)[getStructMemberKey(value, id)] as ScriptValue_T;
                    },
                    set: value => {
                        const struct = parent.get() ?? createDefaultArrayStruct(id);
                        const key = getStructMemberKey(struct, id);
                        const copy = Array.isArray(struct) ? struct.slice() : { ...struct as any };

                        copy[key as any] = value;
                        parent.set(copy as ScriptValue_T);
                    }
                };
            }
            default:
                throw new Error(`UnrealScript '${this.frame.fn.id}' cannot write opcode '0x${opcode.toString(16)}' at '${entry.virtualOffset}'`);
        }
    }

    protected evalContext(opcode: number): ScriptValue_T {
        const contextValue = this.evalToken();
        const target = this.readOffset();

        this.next();

        if (contextValue === null || contextValue === undefined) {
            if (target.entryIndex < 0) throw new Error(`UnrealScript '${this.frame.fn.id}' cannot skip null context to non-expression offset '${target.virtualOffset}'.`);
            this.pc = target.entryIndex;
            return null;
        }

        const previous = this.frame.context;

        this.frame.context = opcode === ExprToken_T.ClassContext ? (cacheStateFrames.get(previous)?.vm || this.vm).getDefaultObject(contextValue as string) : asHost(contextValue, this.vm, previous);

        try {
            return this.evalToken();
        } finally {
            this.frame.context = previous;
        }
    }

    protected evalCall(opcode: number): ScriptValue_T {
        let fn: IScriptFunctionDecodeInfo;
        const context = this.frame.context;
        const script = opcode === ExprToken_T.VirtualFunction && context !== this.frame.self && typeof (context as any).findComponent === "function" ? (context as any).findComponent("script") : null;
        const runtime = opcode === ExprToken_T.FinalFunction ? null : cacheStateFrames.get(opcode === ExprToken_T.GlobalFunction ? this.frame.self : context)?.vm;
        const vm = runtime || (script ? script.getVM() as UnScriptVM : this.vm);
        const name = this.next().value as string;

        if (opcode === ExprToken_T.FinalFunction) fn = this.vm.getFunction(name);
        else fn = vm.findFunction(opcode === ExprToken_T.GlobalFunction ? this.frame.self.scriptClassId : context, name);

        let args: ScriptArgument_T[];

        if (script || fn.nativeIndex === NativeFunctionIndex_T.Spawn || fn.nativeIndex === NativeFunctionIndex_T.Trace) {
            this.frame.context = this.frame.self;

            try {
                args = this.readArguments(fn, context);
            } finally {
                this.frame.context = context;
            }
        } else args = this.readArguments(fn, context);

        return vm.invoke(context, fn, args, script ? context : this.frame.self);
    }

    protected evalDelegateCall(): ScriptValue_T {
        const property = this.next().value as string, name = this.next().value as string;
        const call = this.vm.resolveDelegate(this.frame.context, property, name);
        const context = this.frame.context;
        let args: ScriptArgument_T[];

        this.frame.context = this.frame.self;
        try {
            args = this.readArguments(call.fn, call.context);
        } finally {
            this.frame.context = context;
        }
        return call.vm.invoke(call.context, call.fn, args);
    }

    protected evalNative(entry: IScriptBytecodeEntryDecodeInfo): ScriptValue_T {
        const index = entry.value as number;

        if (index === NativeFunctionIndex_T.AllActors || index === NativeFunctionIndex_T.TouchingActors || index === NativeFunctionIndex_T.DynamicActors) return this.evalActorIterator(index);

        if (assignmentNatives.has(index)) {
            const slot = this.evalLValue();
            const args = this.readArguments();
            const previous = slot.get();
            const value = this.vm.invokeNative(this.frame.self, this.frame.context, index, entry.tokenName || `Native${index}`, [previous, ...args]);

            if (index !== NativeFunctionIndex_T.DivideEqual_ByteByte || args[0] !== 0) slot.set(value);
            return postAssignmentNatives.has(index) ? previous : value;
        }

        let args: ScriptArgument_T[];

        if (index === NativeFunctionIndex_T.Spawn || index === NativeFunctionIndex_T.Trace) {
            const context = this.frame.context;

            this.frame.context = this.frame.self;
            try {
                args = this.readArguments(null, context, index);
            } finally {
                this.frame.context = context;
            }
        } else args = this.readArguments(null, this.frame.context, index);

        return this.vm.invokeNative(this.frame.self, this.frame.context, index, entry.tokenName || `Native${index}`, args);
    }

    protected evalActorIterator(nativeIndex: number): ScriptValue_T {
        const context = this.frame.context;

        this.frame.context = this.frame.self;

        try {
            const baseClass = this.evalToken() as string || "engine.Actor", slot = this.evalLValue();
            const matchTag = nativeIndex !== NativeFunctionIndex_T.TouchingActors && this.entries[this.pc].value !== ExprToken_T.EndFunctionParms ? this.evalToken() as string : null, end = this.next();

            if (end.type !== "token" || end.value !== ExprToken_T.EndFunctionParms) throw new Error(`UnrealScript '${this.frame.fn.id}' expected actor iterator parameters to end`);
            if (this.entries[this.pc].value === ExprToken_T.DebugInfo) this.evalToken();

            const target = this.readOffset(), start = this.pc, pop = this.entries[target.entryIndex];

            if (!pop || pop.type !== "token" || pop.value !== ExprToken_T.IteratorPop) throw new Error(`UnrealScript '${this.frame.fn.id}' has no IteratorPop at '${target.virtualOffset}'`);
            if (!this.vm.metaCast(baseClass, baseClass)) throw new Error(`UnrealScript iterator class '${baseClass}' is not in the decode library`);

            let index = nativeIndex === NativeFunctionIndex_T.DynamicActors ? getLevelActors(context).getFirstDynamicActor() : 0;

            while (true) {
                slot.set(null);

                while (true) {
                    let actor: ScriptHost_T;

                    if (nativeIndex !== NativeFunctionIndex_T.TouchingActors) {
                        const level = getLevelActors(context);

                        if (index >= level.getLevelActorCount()) break;
                        actor = level.getLevelActor(index++);
                    } else {
                        const touching = getProperty(context, "Touching") as ScriptHost_T[];

                        if (!Array.isArray(touching)) throw new Error(`UnrealScript TouchingActors requires a Touching array for '${context.scriptClassId}'`);
                        if (index >= touching.length) break;
                        actor = touching[index++];
                    }

                    if (!actor) continue;

                    const script = typeof (actor as any).findComponent === "function" ? (actor as any).findComponent("script") : null;
                    const vm = cacheStateFrames.get(actor)?.vm || (script ? script.getVM() as UnScriptVM : this.vm);
                    let classId = actor.scriptClassId;

                    while (classId && classId !== baseClass) {
                        const cls = vm.getLibrary().scriptClasses[classId];

                        if (!cls) throw new Error(`UnrealScript class '${classId}' is not in the decode library`);
                        classId = cls.superClassId;
                    }

                    if (classId && (!matchTag || matchTag.toLowerCase() === "none" || (getProperty(actor, "Tag") as string || "None").toLowerCase() === matchTag.toLowerCase())) { slot.set(actor); break; }
                }

                if (slot.get() === null) { this.pc = target.entryIndex + 1; return undefined; }

                while (true) {
                    const entry = this.entries[this.pc];

                    if (!entry) throw new Error(`UnrealScript '${this.frame.fn.id}' read past its iterator body`);
                    if (entry.type === "token" && entry.value === ExprToken_T.IteratorPop) { this.pc++; return undefined; }
                    if (entry.type === "token" && entry.value === ExprToken_T.IteratorNext) { this.pc = start; break; }
                    this.evalToken();
                }
            }
        } finally {
            this.frame.context = context;
        }
    }

    protected readArguments(fn: IScriptFunctionDecodeInfo = null, context: ScriptHost_T = this.frame.context, nativeIndex: number = fn ? fn.nativeIndex : 0): ScriptArgument_T[] {
        const args = new Array<ScriptArgument_T>();
        const fields = fn ? fn.fields.filter(field => field.flags & CPF_Parm && !(field.flags & CPF_ReturnParm)) : null;
        const isSpawn = nativeIndex === NativeFunctionIndex_T.Spawn;
        const isScript = fn && fn.nativeIndex === 0 && !(fn.flags & FUNC_Native);

        while (true) {
            const entry = this.entries[this.pc];

            if (!entry) throw new Error(`UnrealScript '${this.frame.fn.id}' has an unterminated call`);

            if (entry.type === "token" && entry.value === ExprToken_T.EndFunctionParms) {
                this.pc++;
                if (isSpawn) {
                    if (args.length < 4) args[3] = cloneScriptValue(getProperty(context, "Location"));
                    if (args.length < 5) args[4] = cloneScriptValue(getProperty(context, "Rotation"));
                }
                return args;
            }

            const field = fields && fields[args.length];

            const isTransform = isSpawn && (args.length === 3 || args.length === 4);
            const fallback = isTransform ? cloneScriptValue(getProperty(context, args.length === 3 ? "Location" : "Rotation")) : undefined;
            const isTraceOut = nativeIndex === NativeFunctionIndex_T.Trace && (args.length < 2 || args.length === 6);
            const isOut = field ? field.flags & CPF_OutParm : isTraceOut || nativeIndex === NativeFunctionIndex_T.Invert || (nativeIndex === NativeFunctionIndex_T.GetAxes || nativeIndex === NativeFunctionIndex_T.GetUnAxes) && args.length > 0;
            const isEmpty = (isScript || nativeIndex === NativeFunctionIndex_T.Trace) && entry.type === "token" && entry.value === ExprToken_T.Nothing;
            let value: ScriptArgument_T = isOut && !isEmpty ? this.evalLValue() : this.evalToken();

            if (isScript) {
                if (isScriptSlot(value)) {
                    const slot = value as ScriptSlot_T, copied = cloneScriptValue(slot.get());

                    value = { get: () => copied, set: value => slot.set(value) };
                } else value = cloneScriptValue(value as ScriptValue_T);
            }

            args.push(value === undefined ? fallback : isTransform ? cloneScriptValue(value as ScriptValue_T) : value);
        }
    }

    protected evalSwitch(): ScriptValue_T {
        const size = this.next().value as number;

        if (size !== 0 && size !== 1 && size !== 4) throw new Error(`UnrealScript '${this.frame.fn.id}' does not implement ${size}-byte Switch values`);

        // Core.dll 0x10146b3e: nonzero size uses appMemcmp; zero uses appStricmp.
        const value = getSwitchValue(this.evalToken(), size);

        while (true) {
            const entry = this.next();

            if (entry.type !== "token" || entry.value !== ExprToken_T.Case)
                throw new Error(`UnrealScript '${this.frame.fn.id}' expected Case at '${entry.virtualOffset}'`);

            const target = this.next();

            if (target.value === 0xffff) return undefined;
            if (!isOffset(target.value)) throw new Error(`UnrealScript '${this.frame.fn.id}' expected a case offset at '${target.virtualOffset}'`);
            if (Object.is(getSwitchValue(this.evalToken(), size), value)) return undefined;

            this.pc = target.value.entryIndex;
        }
    }

    protected evalPrimitiveCast(): ScriptValue_T {
        const cast = this.next().value as number;
        const value = this.evalToken();

        switch (cast) {
            case CastToken_T.RotatorToVector: return UNativeRegistry.getNativeFunc("Rotator2Vector")(value);
            case CastToken_T.VectorToRotator: return UNativeRegistry.getNativeFunc("Vector2Rotator")(value);
            case CastToken_T.FloatToInt: return Math.fround(Number(value)) | 0;
            case CastToken_T.FloatToByte: return (Math.fround(Number(value)) | 0) & 255;
            case CastToken_T.ByteToInt:
            case CastToken_T.ByteToFloat:
            case CastToken_T.IntToByte: return Number(value) & 255;
            case CastToken_T.BoolToByte:
            case CastToken_T.BoolToInt:
            case CastToken_T.BoolToFloat: return Number(value) & 1;
            case CastToken_T.IntToFloat: return Math.fround(Number(value) | 0);
            case CastToken_T.ByteToBool: return !!(Number(value) & 255);
            case CastToken_T.IntToBool: return !!(Number(value) | 0);
            case CastToken_T.FloatToBool: return Math.fround(Number(value)) !== 0;
            case CastToken_T.ObjectToBool: return !!value;
            case CastToken_T.NameToBool: return (value as string).toLowerCase() !== "none";
            case CastToken_T.StringToBool: {
                const text = (value as string).split("\0", 1)[0];

                return text.toLowerCase() === "true" || !!parseScriptInteger(text);
            }
            case CastToken_T.VectorToBool: {
                const vector = value as number[];

                return Math.fround(vector[0]) !== 0 || Math.fround(vector[1]) !== 0 || Math.fround(vector[2]) !== 0;
            }
            case CastToken_T.RotatorToBool: {
                const rotator = value as number[];

                return !!((rotator[0] | rotator[1] | rotator[2]) & 65535);
            }
            case CastToken_T.StringToFloat: return parseScriptFloat(value as string);
            case CastToken_T.StringToByte: return parseScriptInteger(value as string) & 255;
            case CastToken_T.StringToInt: return parseScriptInteger(value as string);
            case CastToken_T.StringToVector:
            case CastToken_T.StringToRotator: {
                const parts = (value as string).split("\0", 1)[0].split(",", 3), result = [0, 0, 0];

                for (let i = 0; i < parts.length; i++)
                    result[i] = cast === CastToken_T.StringToVector ? parseScriptFloat(parts[i]) : parseScriptInteger(parts[i]);
                return result;
            }
            case CastToken_T.ByteToString: return String(Number(value) & 255);
            case CastToken_T.IntToString: return String(Number(value) | 0);
            case CastToken_T.BoolToString: return value ? "True" : "False";
            case CastToken_T.FloatToString: return formatScriptFloat(value as number);
            case CastToken_T.ObjectToString: return getScriptPathName(value, this.frame.fn.id);
            case CastToken_T.NameToString: return (value as string).split("\0", 1)[0];
            case CastToken_T.VectorToString: {
                const vector = value as number[];

                return `${formatScriptFloat(vector[0])},${formatScriptFloat(vector[1])},${formatScriptFloat(vector[2])}`;
            }
            case CastToken_T.RotatorToString: {
                const rotator = value as number[];

                return `${rotator[0] & 65535},${rotator[1] & 65535},${rotator[2] & 65535}`;
            }
            default: throw new Error(`UnrealScript '${this.frame.fn.id}' does not implement cast '0x${cast.toString(16)}'`);
        }
    }

    protected evalToken(): ScriptValue_T {
        const entry = this.next();

        if (++this.steps > 1000000) throw new Error(`UnrealScript '${this.frame.fn.id}' exceeded its runaway limit`);
        if (entry.type === "nativeCall") return this.evalNative(entry);
        if (entry.type !== "token") throw new Error(`UnrealScript '${this.frame.fn.id}' expected an opcode at '${entry.virtualOffset}'`);

        const opcode = entry.value as number;

        switch (opcode) {
            case ExprToken_T.LocalVariable:
            case ExprToken_T.InstanceVariable:
            case ExprToken_T.DefaultVariable: return this.evalLValueFromEntry(entry).get();
            case ExprToken_T.StructMember: {
                const id = this.next().value as string;
                const value = this.evalToken() ?? createDefaultArrayStruct(id);

                return (value as any)[getStructMemberKey(value, id)] as ScriptValue_T;
            }
            case ExprToken_T.Return:
                this.frame.returnValue = this.evalToken();
                this.frame.didReturn = true;
                return this.frame.returnValue;
            case ExprToken_T.Assert: {
                const line = this.next().value as number;

                if (!this.evalToken()) throw new Error(`UnrealScript assertion failed in '${this.frame.fn.id}', line ${line}.`);
                return undefined;
            }
            case ExprToken_T.Jump:
                this.pc = this.readOffset().entryIndex;
                return undefined;
            case ExprToken_T.JumpIfNot: {
                const target = this.readOffset();

                if (!this.evalToken()) this.pc = target.entryIndex;

                return undefined;
            }
            case ExprToken_T.Switch: return this.evalSwitch();
            case ExprToken_T.Case:
                if (this.next().value !== 0xffff) this.evalToken();
                return undefined;
            case ExprToken_T.Stop:
                this.frame.stopped = true;
                return undefined;
            case ExprToken_T.Iterator:
            case ExprToken_T.Nothing: return undefined;
            case ExprToken_T.GotoLabel: {
                const label = this.evalToken() as string;

                if (!this.vm.gotoLabel(this.frame.context, label)) throw new Error(`UnrealScript '${this.frame.fn.id}' has no label '${label}'`);
                return undefined;
            }
            case ExprToken_T.EatString:
                this.evalToken();
                return undefined;
            case ExprToken_T.Let:
            case ExprToken_T.LetBool: {
                const slot = this.evalLValue();
                const value = this.evalToken();

                slot.set(value);
                return value;
            }
            case ExprToken_T.LetDelegate: {
                const slot = this.evalLValue();
                const value = this.evalToken() as ScriptDelegate_T;

                slot.set(value ? { object: value.object, functionName: value.functionName } as ScriptValue_T : null);
                return undefined;
            }
            case ExprToken_T.DelegateProperty: {
                const name = this.next().value as string;

                return name.toLowerCase() === "none" ? null : { object: this.frame.context, functionName: name };
            }
            case ExprToken_T.DelegateFunction: return this.evalDelegateCall();
            case ExprToken_T.ClassContext:
            case ExprToken_T.Context: return this.evalContext(opcode);
            case ExprToken_T.New: {
                const outer = this.evalToken(), name = this.evalToken(), flags = this.evalToken(), cls = this.evalToken();

                const object = this.vm.constructObject(cls as string, outer === undefined ? this.frame.context : outer as ScriptHost_T, name === undefined ? "" : name as string, flags === undefined ? 0 : flags as number);

                if (!this.vm.getHostLibrary(object)) this.vm.setHostLibrary(object, this.vm.getHostLibrary(this.frame.self));
                return object;
            }
            case ExprToken_T.MetaCast: {
                const cls = this.next().value as string, value = this.evalToken();

                return this.vm.metaCast(value, cls);
            }
            case ExprToken_T.DynamicCast: {
                const cls = this.next().value as string, value = this.evalToken();

                return this.vm.dynamicCast(value, cls, this.frame.context);
            }
            case ExprToken_T.EndFunctionParms: return undefined;
            case ExprToken_T.Self: return this.frame.self;
            case ExprToken_T.Skip:
                this.readOffset();
                return this.evalToken();
            case ExprToken_T.ArrayElement:
            case ExprToken_T.DynArrayElement: {
                const index = this.evalToken() as number;
                const array = this.evalToken() as unknown as ScriptValue_T[];

                return array[index];
            }
            case ExprToken_T.VirtualFunction:
            case ExprToken_T.FinalFunction:
            case ExprToken_T.GlobalFunction: return this.evalCall(opcode);
            case ExprToken_T.IntConst:
            case ExprToken_T.FloatConst:
            case ExprToken_T.StringConst:
            case ExprToken_T.NameConst:
            case ExprToken_T.RotationConst:
            case ExprToken_T.VectorConst:
            case ExprToken_T.ByteConst:
            case ExprToken_T.IntConstByte: return this.next().value as ScriptValue_T;
            case ExprToken_T.ObjectConst: {
                const id = this.next().value as string | null;

                return id === null ? null : this.vm.resolveObject(this.frame.context, id);
            }
            case ExprToken_T.IntZero: return 0;
            case ExprToken_T.IntOne: return 1;
            case ExprToken_T.True: return true;
            case ExprToken_T.False: return false;
            case ExprToken_T.NoObject: return null;
            case ExprToken_T.BoolVariable: return this.evalToken();
            case ExprToken_T.UnicodeStringConst: return this.next().value as string;
            case ExprToken_T.DynArrayLength: return (this.evalToken() as unknown as ScriptValue_T[]).length;
            case ExprToken_T.DynArrayInsert: {
                const slot = this.evalLValue(), index = this.evalToken() as number, count = this.evalToken() as number;
                const array = slot.get();

                if (!Array.isArray(array)) throw new Error(`UnrealScript '${this.frame.fn.id}' array insertion is not an array`);
                if (count < 0) throw new Error(`UnrealScript '${this.frame.fn.id}' cannot insert a negative array count '${count}'`);
                if (count === 0) return undefined;
                if (slot.arrayElementDefault === undefined) throw new Error(`UnrealScript '${this.frame.fn.id}' array element default is missing`);

                const start = Math.max(0, Math.min(index, array.length)), copy = array.slice(0, start);

                for (let i = 0; i < count; i++) copy.push(cloneScriptValue(slot.arrayElementDefault) as any);
                for (let i = start; i < array.length; i++) copy.push(array[i]);
                slot.set(copy);
                return undefined;
            }
            case ExprToken_T.DynArrayRemove: {
                const slot = this.evalLValue(), index = this.evalToken() as number, count = this.evalToken() as number;
                const array = slot.get();

                if (!Array.isArray(array)) throw new Error(`UnrealScript '${this.frame.fn.id}' array removal is not an array`);
                if (count < 0) throw new Error(`UnrealScript '${this.frame.fn.id}' cannot remove a negative array count '${count}'`);
                if (count === 0) return undefined;

                const start = Math.max(0, Math.min(index, array.length)), copy = array.slice();

                copy.splice(start, Math.min(count, array.length - start));
                slot.set(copy);
                return undefined;
            }
            case ExprToken_T.PrimitiveCast: return this.evalPrimitiveCast();
            case ExprToken_T.DebugInfo:
                this.next();
                this.next();
                this.next();
                this.next();
                return undefined;
            default: throw new Error(`UnrealScript '${this.frame.fn.id}' does not implement opcode '0x${opcode.toString(16)}' at '${entry.virtualOffset}'`);
        }
    }

    protected evalLValueFromEntry(_entry: IScriptBytecodeEntryDecodeInfo): ScriptSlot_T {
        this.pc--;

        return this.evalLValue();
    }

    public run(): ScriptValue_T {
        while (this.pc < this.entries.length && !this.frame.didReturn && !this.frame.stopped)
            this.evalToken();

        return this.frame.returnValue;
    }

    public step(): void { this.steps = 0; this.evalToken(); }
    public hasFinished(): boolean { return this.frame.didReturn || this.frame.stopped || this.pc >= this.entries.length; }

    public rebind(vm: UnScriptVM): ScriptExecutor {
        if (this.hasFinished()) return null;

        const library = vm.getLibrary(), node = library.scriptStates[this.frame.fn.id] || library.scriptClasses[this.frame.fn.id];

        if (!node) throw new Error(`UnrealScript state '${this.frame.fn.id}' is not in the replacement decode library`);
        const offset = this.entries[this.pc].virtualOffset, index = node.program.entries.findIndex(entry => entry.virtualOffset === offset);

        if (index < 0) throw new Error(`UnrealScript state '${node.id}' has no replacement cursor at '${offset}'`);
        return new ScriptExecutor(vm, { ...this.frame, fn: node }, index);
    }
}

export class UnScriptVM implements IEngineComponent<GameManager> {
    protected static config: ConfigCache = null;
    protected static configRevision = 0;
    protected static readonly configChanges = new Map<string, number>();
    protected gameManager: GameManager;
    protected readonly library: DecodeLibrary;
    protected readonly scriptResources = new Map<string, ScriptHost_T>();
    protected readonly sourceLibrary: DecodeLibrary;
    protected readonly hostLibraries = new WeakMap<ScriptHost_T, DecodeLibrary>();
    protected readonly loadedLibraries = new WeakSet<DecodeLibrary>();
    protected readonly levelPackages = new WeakMap<DecodeLibrary, ScriptHost_T>();
    protected readonly levelInfos = new WeakMap<DecodeLibrary, ScriptHost_T>();
    protected readonly levels = new WeakMap<DecodeLibrary, ScriptHost_T & ScriptLevelActors_T>();
    protected readonly constructingTemplates = new Set<ScriptHost_T>();
    protected readonly functionsById = new Map<string, IScriptFunctionDecodeInfo>();
    protected readonly functionsByClass = new Map<string, Map<string, IScriptFunctionDecodeInfo>>();
    protected readonly enumsById = new Map<string, string[]>();
    protected readonly classParents = new Map<string, string | null>();
    protected readonly classAliases = new Map<string, string>();
    protected readonly cacheIsA = new Map<string, Map<string, boolean>>();
    protected readonly objectClasses = new Map<string, string>();
    protected readonly scriptObjectClasses: ScriptObjectClasses_T = { parents: this.classParents, aliases: this.classAliases, vm: new WeakRef(this) };

    public static setLocalization(localization: Map<string, Map<string, Map<string, string>>>): void { scriptLocalization = localization; }
    public static setConfig(config: ConfigCache): void { this.config = config; }

    public constructor(library: DecodeLibrary = null, isDeferred = false) {
        this.sourceLibrary = library;
        this.library = library || new DecodeLibrary();
        registerScriptObject(transientPackage, this.scriptObjectClasses);
        registerScriptResourceAlias("Transient", transientPackage);
        const reference = new WeakRef(this);

        scriptVMs.add(reference);
        scriptVMFinalizer.register(this, reference);
        if (library?.levelPackageName) this.getLevelPackage(library);
        if (library && !isDeferred) this.registerLibrary(library);
    }

    public setParent(parent: GameManager): this { this.gameManager = parent; return this; }
    public getParent(): GameManager { return this.gameManager; }
    public getLibrary(): DecodeLibrary { return this.library; }
    public getHostLibrary(host: ScriptHost_T): DecodeLibrary { return this.hostLibraries.get(host) || this.sourceLibrary; }
    public setHostLibrary(host: ScriptHost_T, library: DecodeLibrary): void { this.hostLibraries.set(host, library); }
    public getLevel(library = this.sourceLibrary) { return this.levels.get(library) || null; }
    public getLevelInfo(library = this.sourceLibrary): ScriptHost_T { return this.levelInfos.get(library) || null; }
    public setLevelInfo(info: ScriptHost_T, library = this.sourceLibrary): void {
        if (info) this.levelInfos.set(library, info);
        else this.levelInfos.delete(library);
    }

    public releaseLevel(library: DecodeLibrary): void {
        deleteLevelActors(this.getLevelInfo(library));
        this.levelInfos.delete(library);
        this.levels.delete(library);
    }

    protected getLevelPackage(library: DecodeLibrary): ScriptHost_T {
        const previous = this.levelPackages.get(library);

        if (previous) return previous;
        const levelPackage: ScriptHost_T = cacheScriptResources.get(library.levelPackageName.toLowerCase())?.deref() || {
            scriptClassId: "core.Package", isLevelActor: false,
            scriptProperties: { Name: library.levelPackageName, Outer: null, Class: "core.Package", ObjectFlags: 0 }
        };
        registerScriptObject(levelPackage, this.scriptObjectClasses);
        registerScriptResourceAlias(library.levelPackageName, levelPackage);
        this.levelPackages.set(library, levelPackage);
        return levelPackage;
    }

    public initializeLevel(level: ScriptHost_T & ScriptLevelActors_T, library = this.sourceLibrary): void {
        if (this.levels.has(library) && this.levels.get(library) !== level) throw new Error(`UnrealScript world is already initialized.`);
        if (!library.levelPackageName || !library.levelObjectName) throw new Error(`Decode library '${library.name}' has no level identity.`);
        if (library.levelObjectOuter !== library.levelPackageName) throw new Error(`Level Outer '${library.levelObjectOuter}' is unresolved.`);
        const levelPackage = this.getLevelPackage(library);
        setProperty(level, "Name", library.levelObjectName);
        setProperty(level, "Class", level.scriptClassId);
        setProperty(level, "Outer", levelPackage);
        this.setHostLibrary(level, library);
        this.levels.set(library, level);
        registerScriptObject(level, this.scriptObjectClasses);
    }

    public constructObject(classId: string, outer: ScriptHost_T, name: string, flags: number, template: ScriptHost_T = null, superObject: ScriptHost_T = null): ScriptHost_T {
        // Core.dll execNew 0x101454d0; StaticAllocateObject 0x101687f0; MakeUniqueObjectName 0x1015ef10.
        if (typeof classId !== "string" || !this.library.scriptClasses[classId]) throw new Error(`UnrealScript class '${classId}' is not in the decode library`);
        if (outer !== null && (!outer || typeof outer !== "object" || typeof outer.scriptClassId !== "string" || !outer.scriptClassId)) throw new Error(`Invalid UnrealScript object outer.`);
        if (typeof name !== "string" || !Number.isInteger(flags) || flags < -0x80000000 || flags > 0x7fffffff || flags & ~ObjectFlags_T.RF_ScriptMask)
            throw new Error(`Invalid UnrealScript object name or flags.`);
        // Named construction requires StaticAllocateObject's existing-object replacement path.
        if (name) throw new Error(`UnrealScript construction of named objects is not implemented.`);

        const cls = this.library.scriptClasses[classId];

        if (cls.classFlags & EClassFlags_T.CLASS_Abstract) throw new Error(`Cannot construct abstract UnrealScript class '${classId}'.`);
        this.validateConstructorOuter(cls, outer || transientPackage);
        this.validateConstructorTemplate(cls, template, superObject);
        // Engine.dll UPlayerInput 0x1034db00, UL2ColorModifier 0x10347640 and UMaterial 0x105a8780 only call their base and install a vtable.
        for (let parent = cls; parent; parent = this.library.scriptClasses[parent.superClassId])
            if (parent.isNative && parent.superClassId && !["engine.playerinput", "engine.l2colormodifier", "engine.modifier", "engine.material"].includes(parent.id.toLowerCase())) throw new Error(`UnrealScript native constructor '${parent.id}' is not implemented.`);

        const object: ScriptHost_T = { scriptClassId: classId, isLevelActor: false, scriptProperties: new Map() };

        this.initializeObject(object, outer, flags);
        this.initializeTemplate(object, template || this.getDefaultObject(classId), superObject);
        if (cls.classFlags & EClassFlags_T.CLASS_PerObjectConfig) {
            this.loadConfig(object);
            this.loadLocalized(object);
        }
        return object;
    }

    public getModifiedTextureMaterial(modify: Record<string, any>, material: ScriptValue_T): ScriptHost_T { // Engine.dll 0x104ff670..0x104ff75a: one object shared by every actor
        if (!colorModifier) colorModifier = this.constructObject("engine.L2ColorModifier", null, "", 0);

        setProperty(colorModifier, "RenderTwoSided", modify.bTwoSide);
        setProperty(colorModifier, "Color", cloneScriptValue(modify.Color));
        setProperty(colorModifier, "AlphaBlend", modify.bAlphaBlend);
        setProperty(colorModifier, "AlphaOp", modify.AlphaOp);
        setProperty(colorModifier, "ColorOp", modify.ColorOp);
        setProperty(colorModifier, "Material", material);

        return colorModifier;
    }

    public constructActor(object: ScriptHost_T, outer: ScriptHost_T, template: ScriptHost_T = null): void {
        const cls = this.library.scriptClasses[object.scriptClassId];

        if (!cls) throw new Error(`UnrealScript class '${object.scriptClassId}' is not in the decode library`);
        if (outer !== null && (!outer || typeof outer !== "object" || typeof outer.scriptClassId !== "string" || !outer.scriptClassId)) throw new Error(`Invalid UnrealScript object outer.`);
        if (cls.classFlags & EClassFlags_T.CLASS_Abstract) throw new Error(`Cannot construct abstract UnrealScript class '${cls.id}'.`);
        const properties = getProperties(object);

        if (object.isClassDefaultObject || (properties instanceof Map ? properties.size : Object.keys(properties).length)) throw new Error(`Actor construction requires uninitialized property storage.`);

        this.validateConstructorOuter(cls, outer || transientPackage);
        this.validateConstructorTemplate(cls, template, null);
        let isActor = false;

        for (let parent = cls; parent; parent = this.library.scriptClasses[parent.superClassId]) {
            if (parent.id.toLowerCase() === "engine.actor") isActor = true;
            if (parent.isNative && parent.superClassId && !["engine.actor", "engine.info", "engine.mutator", "engine.gameinfo"].includes(parent.id.toLowerCase()))
                throw new Error(`UnrealScript native constructor '${parent.id}' is not implemented.`);
        }
        if (!isActor) throw new Error(`UnrealScript class '${cls.id}' is not an actor class.`);

        this.initializeObject(object, outer, 0);
        this.initializeTemplate(object, template || this.getDefaultObject(cls.id), null);
        if (cls.classFlags & EClassFlags_T.CLASS_PerObjectConfig) {
            this.loadConfig(object);
            this.loadLocalized(object);
        }

        const modify = getProperty(object, "TexModifyInfo") as Record<string, any>;

        // AActor::AActor 0x1032821a resets TexModifyInfo after InitProperties.
        modify.bUseModify = modify.bTwoSide = modify.bAlphaBlend = false;
        modify.Color.fill(255);
        modify.AlphaOp = modify.ColorOp = 1;
    }

    protected validateConstructorOuter(cls: IScriptClassDecodeInfo, outer: ScriptHost_T): void {
        if (typeof cls.withinClassId !== "string" || !cls.withinClassId) throw new Error(`UnrealScript class '${cls.id}' has no Within metadata.`);
        const within = cls.withinClassId.toLowerCase();

        // Core.Object accepts native-only outers such as Core.Package.
        if (within === "core.object") return;
        const script = typeof (outer as any).findComponent === "function" ? (outer as any).findComponent("script") : null;
        const vm = cacheStateFrames.get(outer)?.vm || (script ? script.getVM() as UnScriptVM : this);
        let classId = outer.scriptClassId;

        while (classId) {
            if (classId.toLowerCase() === within) return;
            const parent = vm.library.scriptClasses[classId];

            if (!parent) throw new Error(`Within validation class '${classId}' is not in the decode library.`);
            classId = parent.superClassId;
        }
        throw new Error(`UnrealScript class '${cls.id}' requires outer within '${cls.withinClassId}', got '${outer.scriptClassId}'.`);
    }

    protected validateConstructorTemplate(cls: IScriptClassDecodeInfo, template: ScriptHost_T, superObject: ScriptHost_T): void {
        // shortcut: same-class templates; cross-class native memory layouts need qualification before accepting them.
        if (template !== null && (!template || typeof template !== "object" || (typeof template.scriptClassId !== "string" || template.scriptClassId.toLowerCase() !== cls.id.toLowerCase())))
            throw new Error(`Invalid constructor template for '${cls.id}'.`);
        if (superObject !== null && (!superObject || typeof superObject !== "object" || (typeof superObject.scriptClassId !== "string" || !superObject.scriptClassId)))
            throw new Error(`Invalid constructor SuperObject for '${cls.id}'.`);
    }

    protected initializeTemplate(object: ScriptHost_T, template: ScriptHost_T, superObject: ScriptHost_T): void {
        if (this.constructingTemplates.has(template)) throw new Error(`Recursive constructor template '${template.scriptClassId}' is not supported.`);
        this.constructingTemplates.add(template);
        try {
            const defaults = this.getDefaultObject(object.scriptClassId);

            const properties = getProperties(object);

            for (let pass = 0; pass < 2; pass++) {
                for (let cls = this.library.scriptClasses[object.scriptClassId]; cls.superClassId; cls = this.library.scriptClasses[cls.superClassId]) {
                    const fields = cls.propertyFields;

                    if (!fields) throw new Error(`UnrealScript class '${cls.id}' has no constructor property metadata.`);
                    for (const field of cls.fields) {
                        if (!fields[field.id]) throw new Error(`Missing constructor property metadata for '${field.name}'.`);
                        if (pass === 0 ? template === defaults && !superObject : !(field.flags & PropertyFlags_T.CPF_NeedCtorLink)) continue;
                        const source = superObject && field.flags & PropertyFlags_T.CPF_Transient ? defaults : template;
                        const sourceValue = getProperty(source, field.name);
                        const value = pass === 0 ? field.flags & PropertyFlags_T.CPF_NeedCtorLink ? sourceValue : cloneScriptValue(sourceValue) : this.getConstructorZero(fields, fields[field.id], sourceValue, field.name);
                        const key = findPropertyKey(properties, field.name) ?? field.name;

                        if (properties instanceof Map) properties.set(key, value);
                        else properties[key] = value;
                        if (pass === 1) {
                            const copied = this.copyConstructorProperty(fields, fields[field.id], sourceValue, value, superObject || object, field.name);

                            if (properties instanceof Map) properties.set(key, copied);
                            else properties[key] = copied;
                        }
                    }
                }
            }
        } finally { this.constructingTemplates.delete(template); }
    }

    protected getConstructorZero(fields: IScriptClassDecodeInfo["propertyFields"], field: IScriptClassDecodeInfo["fields"][number], value: ScriptValue_T, path: string, index: number = -1): ScriptValue_T {
        if (!field) throw new Error(`Missing constructor property metadata for '${path}'.`);
        if (index < 0 && field.arrayDimensions > 1)
            return Array.from({ length: field.arrayDimensions }, (_, i) => this.getConstructorZero(fields, field, (value as ScriptValue_T[])[i], `${path}[${i}]`, i)) as ScriptValue_T;

        switch (field.type as string) {
            case "Object":
            case "Class":
            case "Delegate": return null;
            case "Str":
            case "String": return "";
            case "Name": return "None";
            case "Bool": return false;
            case "Byte":
            case "Int":
            case "Float":
            case "Pointer": return 0;
            case "Array": return [];
            case "Struct": {
                if (!field.structFieldIds) throw new Error(`Missing constructor struct metadata for '${path}'.`);
                if (Array.isArray(value)) {
                    if (value.length !== field.structFieldIds.length ||
                        !field.structFieldIds.every(id => fields[id] && ["Byte", "Int", "Float"].includes(fields[id].type) && fields[id].arrayDimensions === 1))
                        throw new Error(`Unsupported packed constructor struct '${path}'.`);
                    return value.map(() => 0);
                }
                const result: Record<string, ScriptValue_T> = {};

                for (const id of field.structFieldIds) {
                    const child = fields[id];

                    if (!child) throw new Error(`Missing constructor property metadata '${id}'.`);
                    result[child.name] = this.getConstructorZero(fields, child, (value as Record<string, ScriptValue_T>)[child.name], `${path}.${child.name}`);
                }
                return result as ScriptValue_T;
            }
            default: throw new Error(`Constructor zero storage for '${field.type}' property '${path}' is not implemented.`);
        }
    }

    protected copyConstructorProperty(fields: IScriptClassDecodeInfo["propertyFields"], field: IScriptClassDecodeInfo["fields"][number], value: ScriptValue_T, target: ScriptValue_T, context: ScriptHost_T, path: string, index: number = -1): ScriptValue_T {
        if (!field) throw new Error(`Missing constructor property metadata for '${path}'.`);
        if (index < 0 && field.arrayDimensions > 1) {
            const result = target as ScriptValue_T[];

            for (let i = 0; i < field.arrayDimensions; i++) result[i] = this.copyConstructorProperty(fields, field, (value as ScriptValue_T[])[i], result[i], context, `${path}[${i}]`, i);
            return result as ScriptValue_T;
        }

        if ((field.type as string) === "Delegate") {
            if (value === null) return null;
            const delegate = value as ScriptDelegate_T;
            const cls = context ? this.metaCast(delegate.object, "core.Object") as string : null;

            return { object: cls && this.dynamicCast(context, cls) ? context : delegate.object, functionName: delegate.functionName } as ScriptValue_T;
        }
        if (((field.type as string) === "Object" || (field.type as string) === "Class") && field.flags & PropertyFlags_T.CPF_NeedCtorLink && context) {
            if (value === null) return null;
            const template = value as ScriptHost_T;

            if (!template || typeof template !== "object" || !template.scriptClassId) throw new Error(`Constructor-linked object '${path}' has no resolved template.`);
            const cls = this.library.scriptClasses[template.scriptClassId];

            if (!cls) throw new Error(`Constructor-linked object '${path}' class '${template.scriptClassId}' is not in the decode library.`);
            for (let parent = cls; parent; parent = this.library.scriptClasses[parent.superClassId])
                if (parent.isNative && parent.superClassId) throw new Error(`Constructor-linked object '${path}' requires unsupported native constructor '${parent.id}'.`);
            const outer = getProperty(context, "Outer") as ScriptHost_T;

            if (!outer || typeof outer !== "object" || typeof outer.scriptClassId !== "string" || !outer.scriptClassId) throw new Error(`Constructor-linked object '${path}' has invalid outer.`);
            return this.constructObject(cls.id, outer, "", 0, template, context);
        }
        if ((field.type as string) === "Array") {
            const inner = fields[field.innerId], source = value as ScriptValue_T[], result = target as ScriptValue_T[];

            if (!inner) throw new Error(`Missing constructor array metadata for '${path}'.`);
            result.length = source.length;
            if (inner.flags & PropertyFlags_T.CPF_NeedCtorLink) {
                for (let i = 0; i < source.length; i++) result[i] = this.getConstructorZero(fields, inner, source[i], `${path}[${i}]`);
                for (let i = 0; i < source.length; i++) result[i] = this.copyConstructorProperty(fields, inner, source[i], result[i], context, `${path}[${i}]`);
            } else {
                for (let i = 0; i < source.length; i++) result[i] = cloneScriptValue(source[i]);
            }
            return result as ScriptValue_T;
        }
        if ((field.type as string) === "Struct") {
            if (Array.isArray(value)) {
                const result = target as ScriptValue_T[];

                for (let i = 0; i < value.length; i++) result[i] = value[i];
                return result as ScriptValue_T;
            }
            const result = target as Record<string, ScriptValue_T>;

            for (const id of field.structFieldIds) {
                const child = fields[id];

                result[child.name] = this.copyConstructorProperty(fields, child, (value as Record<string, ScriptValue_T>)[child.name], result[child.name], context, `${path}.${child.name}`);
            }
            return result as ScriptValue_T;
        }
        return cloneScriptValue(value);
    }

    protected initializeObject(object: ScriptHost_T, outer: ScriptHost_T, flags: number): void {
        const cls = this.library.scriptClasses[object.scriptClassId];

        if (outer && this.getHostLibrary(outer)) this.setHostLibrary(object, this.getHostLibrary(outer));
        this.initializeHostDefaults(object);
        outer = outer || transientPackage;
        let names = cacheOuterObjects.get(outer), index = cacheObjectNames.get(cls) ?? 0;
        let name: string;

        if (!names) cacheOuterObjects.set(outer, names = new Map());
        do {
            const suffix = String(index++);

            name = cls.name.replace(/[0-9]+$/, "").slice(0, NAME_SIZE - suffix.length - 2) + suffix;
        } while (names.get(name.toLowerCase())?.deref());
        cacheObjectNames.set(cls, index);
        const reference = new WeakRef(object), lowerName = name.toLowerCase();

        names.set(lowerName, reference);
        objectNames.register(object, { names, name: lowerName, object: reference });
        setProperty(object, "Outer", outer);
        setProperty(object, "Name", name);
        setProperty(object, "Class", cls.id);
        setProperty(object, "ObjectFlags", flags | (cls.classFlags & EClassFlags_T.CLASS_Transient ? ObjectFlags_T.RF_Transient : 0));
        registerScriptObject(object, this.scriptObjectClasses);
    }

    public hasLibrary(library: DecodeLibrary): boolean { return this.loadedLibraries.has(library); }

    public *loadSteps(): Generator<void, void> { yield* this.registerLibrarySteps(this.library); }
    public *loadFunctionSteps(): Generator<void, void> { yield* this.registerLibrarySteps(this.library, true); }

    public loadFunctions(): void {
        const steps = this.loadFunctionSteps();

        while (!steps.next().done);
    }

    public registerLibrary(library: DecodeLibrary): this {
        if (!this.loadedLibraries.has(library)) {
            const steps = this.registerLibrarySteps(library);

            while (!steps.next().done);
        }
        return this;
    }

    public *registerLibrarySteps(library: DecodeLibrary, reload = false): Generator<void, void> {
        if (!reload && this.loadedLibraries.has(library)) return;
        const shared = library !== this.library;
        const parents: ClassParentRecords_T = { parents: this.classParents, records: new Map(), revision: 0 };
        const classes: IScriptClassDecodeInfo[] = [];
        let count = 0;

        for (const id in library.scriptStates)
            if (!(id in this.library.scriptStates)) this.library.scriptStates[id] = library.scriptStates[id];
        for (const id in library.scriptClasses) {
            const cls = library.scriptClasses[id], previous = this.library.scriptClasses[id];

            if (shared && previous) {
                if (hasScriptStateCode(previous) || !hasScriptStateCode(cls)) continue;
                classes.push(cls);
                continue;
            }
            this.cacheIsA.clear();
            for (const [id, names] of Object.entries(cls.enums || {})) this.enumsById.set(id.toLowerCase(), names);
            loadClassParents(cls.classParents || {}, parents);
            for (const [id, actual] of Object.entries(cls.classAliases || {})) this.classAliases.set(id.toLowerCase(), actual.toLowerCase());
            for (const [id, type] of Object.entries(cls.objectClasses || {})) this.objectClasses.set(id.toLowerCase(), type.toLowerCase());
            classes.push(cls);
            if (++count % 64 === 0) yield;
        }
        if (!shared)
            for (const id in library.scriptObjects) loadClassParents(library.scriptObjects[id].classParents, parents);
        if (count) {
            for (const id in this.library.scriptClasses) {
                const cls = this.library.scriptClasses[id];
                this.classParents.set(cls.id.toLowerCase(), cls.superClassId ? cls.superClassId.toLowerCase() : null);
            }
            if (shared) for (const cls of classes)
                this.classParents.set(cls.id.toLowerCase(), cls.superClassId ? cls.superClassId.toLowerCase() : null);
            this.cacheIsA.clear();
        }
        parents.records.clear();
        if (this.classParents.has("__native__.class")) this.classAliases.set("core.class", "__native__.class");
        yield* this.registerResources(library, parents);

        for (const id in library.scriptFunctions) {
            if (shared && id in this.library.scriptFunctions) continue;
            const fn = library.scriptFunctions[id];
            this.library.scriptFunctions[id] = fn;

            this.functionsById.set(fn.id.toLowerCase(), fn);

            let functions = this.functionsByClass.get(fn.owner);

            if (!functions) this.functionsByClass.set(fn.owner, functions = new Map());

            functions.set(fn.name.toLowerCase(), fn);
            if (++count % 64 === 0) yield;
        }
        if (shared) for (const cls of classes) {
            const previous = this.library.scriptClasses[cls.id];
            if (!previous) this.library.scriptClasses[cls.id] = { ...cls };
            else if (!hasScriptStateCode(previous) && hasScriptStateCode(cls)) {
                previous.stateIds = cls.stateIds;
                previous.program = cls.program;
                previous.labelTableVirtualOffset = cls.labelTableVirtualOffset;
            }
        }
        this.loadedLibraries.add(library);
    }

    protected *registerResources(library: DecodeLibrary, parents: ClassParentRecords_T): Generator<void, void> {
        const resources = this.scriptResources;
        const seen = new Set<DecodeLibrary["scriptObjects"][string]>();
        const active = new Set<DecodeLibrary["scriptObjects"][string]>(), objectClasses = this.objectClasses;

        function pull(info: DecodeLibrary["scriptObjects"][string], classes: ScriptObjectClasses_T): ScriptHost_T {
            if (!info.path) throw new Error(`Script resource has no canonical path.`);
            loadClassParents(info.classParents, parents);
            const key = getResourceKey(info);
            let object = resources.get(key) || cacheScriptResources.get(key)?.deref();
            if (seen.has(info)) {
                if (!object) throw new Error(`Script resource '${info.path}' lost its registration.`);
                return object;
            }
            if (active.has(info)) throw new Error(`Cyclic script resource Outer at '${info.path}'.`);
            active.add(info);
            const outer = info.outer ? pull(info.outer, classes) : null;

            if (!object) {
                object = { scriptClassId: info.classId, isLevelActor: false, isScriptResource: true, scriptObjectPath: info.path, scriptProperties: { ...info.properties, Name: info.path.slice(info.path.lastIndexOf(".") + 1), Outer: outer, Class: info.classId, ObjectFlags: 0 } } as ScriptResource_T;
                registerScriptObject(object, classes);
            }
            if (info.properties && !cacheResourceProperties.has(object)) {
                Object.assign(object.scriptProperties, info.properties);
                cacheResourceProperties.add(object);
            }
            resources.set(key, object);
            objectClasses.set(info.path.toLowerCase(), info.classId.toLowerCase());
            registerScriptResourceAlias(key, object);
            registerScriptResourceAlias(info.path, object);
            active.delete(info);
            seen.add(info);
            return object;
        }

        let count = 0;

        for (const id in library.scriptObjects) {
            const info = library.scriptObjects[id], existing = this.library.scriptObjects[id];

            if (library !== this.library && existing && existing.path === info.path && existing.classId === info.classId && (existing.properties || !info.properties)) continue;
            const object = pull(info, this.scriptObjectClasses);

            this.objectClasses.set(info.path.toLowerCase(), info.classId.toLowerCase());
            registerScriptResourceAlias(id, object);
            this.objectClasses.set(id.toLowerCase(), info.classId.toLowerCase());
            this.library.scriptObjects[id] = info;
            this.cacheIsA.clear();
            if (++count % 64 === 0) yield;
        }
    }

    public getFunction(id: string): IScriptFunctionDecodeInfo {
        const fn = this.library.scriptFunctions[id] || this.functionsById.get(id.toLowerCase());

        if (!fn) throw new Error(`UnrealScript function '${id}' is not in the decode library`);

        return fn;
    }

    public refreshClassDefaults(classId: string, names: Set<string>): void {
        if (!names.size) return;
        const source = this.library.scriptClasses[classId];

        cacheClassDefaults.delete(source);
        for (const cls of Object.values(this.library.scriptClasses)) {
            if (!this.isClassChildOf(cls.id, classId)) continue;
            cacheHostDefaults.delete(cls);
            const object = cacheDefaultObjects.get(cls);

            if (!object) continue;
            for (const name of names) {
                let owner = cls;
                while (!(name in owner.defaults)) owner = this.library.scriptClasses[owner.superClassId];
                setProperty(object, name, cloneScriptValue(owner.defaults[name]));
            }
        }
    }

    public getDefaultObject(classId: string): ScriptHost_T {
        if (typeof classId !== "string") throw new Error(`Invalid UnrealScript class '${classId}'.`);

        const cls = this.library.scriptClasses[classId] || Object.values(this.library.scriptClasses).find(cls => cls.id.toLowerCase() === classId.toLowerCase());

        if (!cls) throw new Error(`UnrealScript class '${classId}' is not in the decode library`);
        let object = cacheDefaultObjects.get(cls);

        if (!object) {
            object = { scriptClassId: cls.id, isLevelActor: false, isClassDefaultObject: true, scriptProperties: new Map() };
            this.initializeHostDefaults(object);
            setProperty(object, "Class", cls.id);
            cacheDefaultObjects.set(cls, object);
            registerScriptObject(object, this.scriptObjectClasses);
        }

        if (UnScriptVM.config && cls.classFlags & EClassFlags_T.CLASS_Config) {
            const loaded = cacheDefaultConfig.get(cls);
            let reload = !loaded || loaded.config !== UnScriptVM.config;

            if (!reload && loaded.revision !== UnScriptVM.configRevision)
                for (const [classId, revision] of UnScriptVM.configChanges)
                    if (revision > loaded.revision && this.classParents.has(classId) && this.isClassChildOf(cls.id, classId)) { reload = true; break; }
            if (reload) this.loadConfig(object);
            if (reload || loaded.revision !== UnScriptVM.configRevision) cacheDefaultConfig.set(cls, { config: UnScriptVM.config, revision: UnScriptVM.configRevision });
        }

        return object;
    }

    public initializeHost(host: ScriptHost_T, library?: DecodeLibrary): void {
        if (library) this.setHostLibrary(host, library);
        const frame = cacheStateFrames.get(host), properties = getProperties(host);

        if (frame && frame.cls.id === host.scriptClassId && frame.initializedProperties === properties) {
            if (frame.vm === this) return;
            this.bindHost(host);
            frame.initializedProperties = undefined;
        } else this.initExecution(host);

        this.initializeHostDefaults(host);
        const source = this.getHostLibrary(host);
        if (source?.levelPackageName && getProperty(host, "Outer") === source.levelPackageName) setProperty(host, "Outer", this.getLevelPackage(source));
        cacheStateFrames.get(host).initializedProperties = properties;
    }

    public initExecution(host: ScriptHost_T): void {
        const cls = this.library.scriptClasses[host.scriptClassId];

        if (!cls) throw new Error(`UnrealScript class '${host.scriptClassId}' is not in the decode library`);
        cacheStateFrames.set(host, { node: cls, cls, vm: this, probeMask: 0xffffffffffffffffn, execution: null, latentAction: 0, isEndingState: false, stateChanged: false, hasTick: false });
        this.updateStateTick(host);
        setProperty(host, "ObjectFlags", (getProperty(host, "ObjectFlags") as number) | ObjectFlags_T.RF_HasStack);
        registerScriptObject(host, this.scriptObjectClasses);
    }

    public initActorExecution(host: ScriptHost_T): void {
        this.initExecution(host);
        const level = getProperty(host, "XLevel") as unknown as ScriptLevelActors_T;

        if (!level) throw new Error(`Actor '${host.scriptClassId}' has no world.`);
        const levelInfo = level.getLevelActor(0);

        if (!levelInfo) throw new Error(`Actor '${host.scriptClassId}' world has no first actor.`);
        if (getProperty(host, "Level") !== levelInfo) throw new Error(`Actor '${host.scriptClassId}' Level does not match its world's first actor.`);
    }

    protected initializeHostDefaults(host: ScriptHost_T): void {
        const classes = new Array<IScriptClassDecodeInfo>();
        let cls = this.library.scriptClasses[host.scriptClassId];

        if (!cls) throw new Error(`UnrealScript class '${host.scriptClassId}' is not in the decode library`);

        while (cls) {
            classes.push(cls);
            if (!cls.superClassId) break;

            cls = this.library.scriptClasses[cls.superClassId];
        }

        const properties = getProperties(host);
        const defaultObject = !host.isClassDefaultObject && UnScriptVM.config && classes[0].classFlags & EClassFlags_T.CLASS_Config ? this.getDefaultObject(classes[0].id) : cacheDefaultObjects.get(classes[0]);
        let layout = "";

        if (properties instanceof Map) for (const [key, value] of properties) layout += value === null ? `${key}\0!` : `${key}\0`;
        else for (const key of Object.keys(properties)) layout += properties[key] === null ? `${key}\0!` : `${key}\0`;

        let cacheLayouts = cacheHostDefaults.get(classes[0]);
        if (!cacheLayouts) cacheHostDefaults.set(classes[0], cacheLayouts = new Map());

        const replay = defaultObject ? null : cacheLayouts.get(layout); // the defaults pass only depends on the class chain and the initial keys and nulls

        if (replay) {
            for (let i = 0, len = replay.length; i < len; i++) {
                const { key, value, isEmptyArray } = replay[i];
                const initialized = isEmptyArray ? [] : cloneScriptValue(value);

                if (properties instanceof Map) properties.set(key, initialized);
                else properties[key] = initialized;
            }
            return;
        }

        const recorded: HostDefault_T[] = [];
        const initialProperties = new Map<string, ScriptValue_T>();
        const keysByLower = new Map<string, string>();

        for (const key of properties instanceof Map ? properties.keys() : Object.keys(properties))
            if (!keysByLower.has(key.toLowerCase())) keysByLower.set(key.toLowerCase(), key);

        if (properties instanceof Map) {
            for (const [name, value] of properties)
                initialProperties.set(getFieldName(name).toLowerCase(), value);
        } else {
            for (const [name, value] of Object.entries(properties))
                initialProperties.set(getFieldName(name).toLowerCase(), value);
        }

        if (defaultObject) {
            for (const [name, value] of defaultObject.scriptProperties as Map<string, ScriptValue_T>) {
                const fieldName = getFieldName(name).toLowerCase();
                const key = keysByLower.get(name.toLowerCase()) ?? keysByLower.get(fieldName) ?? name;
                const fieldClass = classes.find(cls => getClassField(cls, fieldName));
                const type = fieldClass ? getClassField(fieldClass, fieldName).type as any : null;

                if (initialProperties.has(fieldName) && !(initialProperties.get(fieldName) === null && (type === "Struct" || type === "Array"))) continue;
                const initialized = cloneScriptValue(value);

                if (properties instanceof Map) properties.set(key, initialized);
                else properties[key] = initialized;
            }
            return;
        }

        for (let i = classes.length - 1; i >= 0; i--) {
            const defaults = getClassDefaults(classes[i]);

            for (let j = 0, len = defaults.length; j < len; j++) {
                const { name, lowerName, fieldName, value, isStructOrArray, isArray } = defaults[j];
                const key = keysByLower.get(lowerName) ?? keysByLower.get(fieldName) ?? null;
                const initial = initialProperties.get(fieldName);

                if (initialProperties.has(fieldName) && !(initial === null && isStructOrArray)) continue;
                const initialized = value === null && isArray ? [] : cloneScriptValue(value);

                if (properties instanceof Map) properties.set(key ?? name, initialized);
                else properties[key ?? name] = initialized;
                recorded.push({ key: key ?? name, value, isEmptyArray: value === null && isArray });

                if (key === null) keysByLower.set(lowerName, name);
            }
        }

        cacheLayouts.set(layout, recorded);
    }

    protected findFunctionOptional(classId: string | ScriptHost_T, name: string): IScriptFunctionDecodeInfo | null {
        const lowerName = name.toLowerCase();
        if (typeof classId !== "string") {
            const frame = cacheStateFrames.get(classId);

            if (!frame) return this.findFunctionOptional(classId.scriptClassId, name);
            if (frame.node !== frame.cls) {
                let node = frame.node;

                while (node) {
                    const fn = frame.vm.functionsByClass.get(node.id)?.get(lowerName);

                    if (fn) return fn;
                    node = this.getStateParent(frame, node);
                }
            }

            return frame.vm.findFunctionOptional(frame.cls.id, name);
        }

        let cls = this.library.scriptClasses[classId];

        while (cls) {
            const fn = this.functionsByClass.get(cls.id)?.get(lowerName);

            if (fn) return fn;
            if (!cls.superClassId) break;

            cls = this.library.scriptClasses[cls.superClassId];
        }

        return null;
    }

    public findFunction(classId: string | ScriptHost_T, name: string): IScriptFunctionDecodeInfo {
        const fn = this.findFunctionOptional(classId, name);

        if (!fn)
            throw new Error(`UnrealScript function '${typeof classId === "string" ? classId : classId.scriptClassId}.${name}' is not in the decode library`);

        return fn;
    }

    public hasScriptFunction(classId: string | ScriptHost_T, name: string): boolean {
        const fn = this.findFunctionOptional(classId, name);

        return !!fn && fn.nativeIndex === 0 && !(fn.flags & FUNC_Native);
    }

    public resolveDelegate(context: ScriptHost_T, property: string, name: string): ScriptDelegateCall_T {
        let value = getProperty(context, property) as ScriptDelegate_T;
        let target = value && value.object;

        if (typeof target === "string") {
            const object = this.findRegisteredObject(target, null, null, false, false, true);

            if (!object) throw new Error(`UnrealScript delegate object '${target}' is not loaded.`);
            target = object;
        }
        let receiver = target ? asHost(target) : context;
        let script = typeof (receiver as any).findComponent === "function" ? (receiver as any).findComponent("script") : null;
        let vm = cacheStateFrames.get(receiver)?.vm || (script ? script.getVM() as UnScriptVM : null) || cacheScriptObjectClasses.get(receiver)?.vm?.deref() || this;

        if (target && getProperty(receiver, "bDeleteMe") && vm.classParents.has("engine.actor") && vm.dynamicCast(receiver, "engine.Actor")) {
            setProperty(context, property, null);
            value = null;
            receiver = context;
            script = typeof (receiver as any).findComponent === "function" ? (receiver as any).findComponent("script") : null;
            vm = cacheStateFrames.get(receiver)?.vm || (script ? script.getVM() as UnScriptVM : null) || cacheScriptObjectClasses.get(receiver)?.vm?.deref() || this;
        }
        return { context: receiver, vm, fn: vm.findFunction(receiver, value && value.object ? value.functionName : name) };
    }

    public getResource(id: string, context?: ScriptHost_T): ScriptHost_T {
        const key = id.toLowerCase(), info = this.getHostLibrary(context)?.scriptObjects?.[key] || this.library.scriptObjects?.[key];

        if (!info) return getScriptResource(id);
        const resourceKey = getResourceKey(info);
        return this.scriptResources.get(resourceKey) || getScriptResource(resourceKey);
    }

    public resolveObject(context: ScriptHost_T, id: string): ScriptValue_T {
        const resolver = (context as any).resolveUnrealObject;
        const resource = this.getResource(id, context);

        if (resource) id = (resource as ScriptResource_T).isScriptResource ? (resource as ScriptResource_T).scriptObjectPath : id;

        return typeof resolver === "function" ? resolver.call(context, id) : id;
    }

    public localize(section: string = "", key: string = "", packageName: string = ""): string {
        section = section.split("\0", 1)[0];
        key = key.split("\0", 1)[0];
        packageName = packageName.split("\0", 1)[0];
        if (!scriptLocalization) return key;
        const value = scriptLocalization.get(packageName.toLowerCase())?.get(section.toLowerCase())?.get(key.toLowerCase());

        if (value !== undefined) return value.split("\0", 1)[0].slice(0, 1023);
        console.warn(`No localization: ${packageName}.${section}.${key} (int)`);
        return `<?int?${packageName}.${section}.${key}?>`;
    }

    public loadLocalized(context: ScriptHost_T): void {
        const source = this.library.scriptClasses[context.scriptClassId];

        if (!(source.classFlags & EClassFlags_T.CLASS_Localized) || !scriptLocalization) return;
        const outer = getProperty(context, "Outer") as ScriptHost_T;
        const parent = outer && getProperty(outer, "Outer") as ScriptHost_T;
        const perObject = !context.isClassDefaultObject && (getProperty(context, "ObjectFlags") as number) & ObjectFlags_T.RF_PerObjectLocalized && parent;
        const packageName = context.isClassDefaultObject ? source.id.slice(0, source.id.indexOf(".")) : getProperty(perObject ? parent : outer, "Name") as string;
        const section = context.isClassDefaultObject ? source.name : getProperty(perObject ? outer : context, "Name") as string;
        const prefix = perObject ? getProperty(context, "Name") as string : null;
        const entries = scriptLocalization.get(packageName.toLowerCase())?.get(section.toLowerCase());

        if (!entries) return;
        // Core StaticAllocateObject 0x10168cc9 loads config before localized instance properties.
        for (let cls = source; cls; cls = this.library.scriptClasses[cls.superClassId])
            for (const field of cls.fields)
                this.loadLocalizedProperty(cls.propertyFields, cls.propertyFields[field.id], getProperty(context, field.id), prefix, entries, value => setProperty(context, field.id, value));
    }

    protected loadLocalizedProperty(fields: IScriptClassDecodeInfo["propertyFields"], field: IScriptClassDecodeInfo["fields"][number], value: ScriptValue_T, prefix: string, entries: Map<string, string>, onWrite: (value: ScriptValue_T) => void): void {
        for (let index = 0; index < field.arrayDimensions; index++) {
            const key = (prefix === null ? "" : prefix + ".") + field.name + (field.arrayDimensions > 1 ? `[${index}]` : "");
            const current = field.arrayDimensions > 1 ? (value as ScriptValue_T[])[index] : value;
            function write(next: ScriptValue_T): void {
                if (field.arrayDimensions > 1) { (value as ScriptValue_T[])[index] = next; onWrite(value); }
                else onWrite(next);
            }

            if ((field.type as string) === "Struct") {
                for (const id of field.structFieldIds) {
                    const child = fields[id], member = getStructMemberKey(current, child.id);

                    this.loadLocalizedProperty(fields, child, (current as any)[member], key, entries, next => { (current as any)[member] = next; write(current); });
                }
            } else if (field.flags & PropertyFlags_T.CPF_Localized) {
                const translation = entries.get(key.toLowerCase()), text = translation && translation.split("\0", 1)[0].slice(0, 1023);

                if (text) this.importPropertyText(field, text, current, false, fields, write);
            }
        }
    }

    public findObject(name: string, classId: string, context?: ScriptHost_T): ScriptValue_T {
        name = name.split("\0", 1)[0];
        const resource = this.getResource(name, context);

        if (resource && (resource as ScriptResource_T).isScriptResource) name = (resource as ScriptResource_T).scriptObjectPath;
        const object = this.findRegisteredObject(name, classId);

        return object && (object as ScriptResource_T).isScriptResource ? (object as ScriptResource_T).scriptObjectPath : object;
    }

    protected resolveConfigName(name: string): string | null {
        name = name.split("\0", 1)[0];
        if (/^(ini|usr):/i.test(name) && name.length < 1024) {
            const index = name.lastIndexOf(".");

            if (index >= 0) {
                const config = UnScriptVM.config;

                if (!config) throw new Error(`UnrealScript configuration is not initialized.`);
                const value = config.getString(name.slice(4, index), name.slice(index + 1), name.slice(0, 3).toLowerCase() === "ini" ? "System" : "User", 1024);

                if (value === null) return null;
                return value;
            }
        }
        return name;
    }

    protected findRegisteredObject(name: string, classId: string, outer: ScriptHost_T = null, isAnyPackage = false, isExactClass = false, isConfigResolved = false): ScriptHost_T | null {
        if (!isConfigResolved) name = this.resolveConfigName(name);
        if (name === null) return null;
        if (classId) classId = this.classAliases.get(classId.toLowerCase()) || classId;
        const lookupClasses = this.scriptObjectClasses, objects = Array.from(registeredScriptObjects);

        function lookup(name: string, target: string, parent: ScriptHost_T, isAny: boolean, isExact = false): ScriptHost_T | null {
            name = name.toLowerCase();
            if (!name || name === "none") return null;

            for (let i = objects.length - 1; i >= 0; i--) {
                const object = objects[i].deref();

                if (!object) continue;
                const objectName = getProperty(object, "Name");

                if (typeof objectName !== "string" || objectName.toLowerCase() !== name) continue;
                if (getProperty(object, "Outer") !== parent && (!isAny || parent && !isIn(object, parent))) continue;
                if (target) {
                    const classes = cacheScriptObjectClasses.get(object) || lookupClasses;
                    const requested = classes.aliases.get(target.toLowerCase()) || target.toLowerCase();
                    let actual = object.scriptClassId.toLowerCase();

                    actual = classes.aliases.get(actual) || actual;
                    if (!isExact)
                        while (actual && actual !== requested) {
                            if (actual === "core.package") { actual = "core.object"; continue; }
                            if (actual === "core.object") { actual = null; continue; }
                            if (!classes.parents.has(actual)) throw new Error(`Object lookup class '${actual}' has no ancestry metadata.`);
                            actual = classes.parents.get(actual);
                        }
                    if (actual !== requested) continue;
                }
                return object;
            }
            return null;
        }

        const parts = name.split(".");

        for (let i = 0; i < parts.length - 1; i++) {
            outer = lookup(parts[i], "core.Package", outer, false) || lookup(parts[i], "__native__.Package", outer, false) || lookup(parts[i], "core.Object", outer, false);
            if (!outer) return null;
        }
        return lookup(parts[parts.length - 1], classId, outer, isAnyPackage, isExactClass);
    }

    protected getConfigFilename(context: ScriptHost_T, source: IScriptClassDecodeInfo, filename: string): string {
        if (filename !== null) return filename;
        const isPerObject = !!(source.classFlags & EClassFlags_T.CLASS_PerObjectConfig) && !context.isClassDefaultObject;
        const outer = isPerObject ? getProperty(context, "Outer") : null;
        const name = isPerObject && outer && outer !== transientPackage && outer !== "Transient" ? typeof outer === "string" ? getFieldName(outer) : getProperty(asHost(outer), "Name") as string : source.configName;

        if (typeof name !== "string") throw new Error(`Configuration object '${context.scriptClassId}' has no filename.`);
        return name;
    }

    public saveConfig(context: ScriptHost_T, flags: number = PropertyFlags_T.CPF_Config, filename: string = null): void {
        const script = typeof (context as any).findComponent === "function" ? (context as any).findComponent("script") : null;
        const vm = cacheStateFrames.get(context)?.vm || (script ? script.getVM() as UnScriptVM : this);
        const source = vm.library.scriptClasses[context.scriptClassId];
        const config = UnScriptVM.config;

        if (!source) throw new Error(`Configuration class '${context.scriptClassId}' is not in the decode library.`);
        if (!config) throw new Error(`UnrealScript configuration is not initialized.`);
        filename = vm.getConfigFilename(context, source, filename);
        const isPerObject = !!(source.classFlags & EClassFlags_T.CLASS_PerObjectConfig) && !context.isClassDefaultObject;

        for (let cls = source; cls; cls = cls.superClassId ? vm.library.scriptClasses[cls.superClassId] : null) {
            for (const field of cls.fields) {
                if ((field.flags & flags) !== flags) continue;
                const section = isPerObject ? getProperty(context, "Name") as string : field.flags & PropertyFlags_T.CPF_GlobalConfig ? field.id.slice(0, field.id.lastIndexOf(".")) : source.id;
                const fields = cls.propertyFields, metadata = fields && fields[field.id];

                if (!metadata) throw new Error(`Missing configuration property metadata '${field.id}'.`);
                if (typeof section !== "string") throw new Error(`Configuration object '${context.scriptClassId}' has no section.`);
                if ((field.type as string) === "Array" || (field.type as string) === "Map") {
                    const entries = config.getSection(section, filename, true, false);

                    for (let index = entries.length - 1; index >= 0; index--)
                        if (entries[index][0].toLowerCase() === field.name.toLowerCase()) entries.splice(index, 1);
                    if ((field.type as string) === "Array") {
                        const array = getProperty(context, field.id);

                        if (!Array.isArray(array)) throw new Error(`Invalid configuration array '${field.id}'.`);
                        for (const value of array) entries.push([field.name, vm.exportPropertyText(fields, fields[metadata.innerId], value, false, 0, context)]);
                    }
                    continue;
                }
                for (let index = 0; index < field.arrayDimensions; index++)
                    config.setString(section, field.arrayDimensions > 1 ? `${field.name}[${index}]` : field.name, vm.exportPropertyText(fields, metadata, getProperty(context, field.id), false, index, context), filename);
            }
        }
        config.flush();
        let root = source;

        while (root.superClassId && vm.library.scriptClasses[root.superClassId].classFlags & EClassFlags_T.CLASS_Config) root = vm.library.scriptClasses[root.superClassId];
        vm.reloadConfigDefaults(root.id);
    }

    protected reloadConfigDefaults(classId: string): void {
        classId = classId.toLowerCase();
        UnScriptVM.configChanges.set(classId, ++UnScriptVM.configRevision);
        for (const reference of scriptVMs) {
            const machine = reference.deref();

            if (!machine) { scriptVMs.delete(reference); continue; }
            if (!machine.classParents.has(classId)) continue;
            for (const cls of Object.values(machine.library.scriptClasses))
                if (machine.isClassChildOf(cls.id, classId)) machine.getDefaultObject(cls.id);
        }
    }

    public resetConfig(context: ScriptHost_T): void {
        const script = typeof (context as any).findComponent === "function" ? (context as any).findComponent("script") : null;
        const vm = cacheStateFrames.get(context)?.vm || (script ? script.getVM() as UnScriptVM : this), cls = vm.library.scriptClasses[context.scriptClassId];

        if (!cls) throw new Error(`Configuration class '${context.scriptClassId}' is not in the decode library.`);
        const name = cls.configName.toLowerCase();

        if (name !== "system" && name !== "user") return;
        const config = UnScriptVM.config;

        if (!config) throw new Error(`UnrealScript configuration is not initialized.`);
        const entries = config.getSectionText(cls.id, name === "system" ? "Default.ini" : "DefUser.ini", 32000);

        if (entries)
            for (const entry of entries) {
                const index = entry.indexOf("=");

                if (index >= 0) config.setString(cls.id, entry.slice(0, index), entry.slice(index + 1), cls.configName);
            }
        vm.reloadConfigDefaults(cls.id);
        for (const reference of registeredScriptObjects) {
            const object = reference.deref();

            if (!object || object.isClassDefaultObject || (object as ScriptResource_T).isScriptResource) continue;
            const owner = cacheStateFrames.get(object)?.vm || cacheScriptObjectClasses.get(object)?.vm?.deref() || vm;

            if (!owner.classParents.has(object.scriptClassId.toLowerCase()) || !owner.classParents.has(cls.id.toLowerCase()) || !owner.isClassChildOf(object.scriptClassId, cls.id)) continue;
            owner.loadConfig(object);
            if (object.postEditChange) object.postEditChange();
        }
    }

    public loadConfig(context: ScriptHost_T, propagate: boolean = true, classId: string = null, filename: string = null): void {
        const script = typeof (context as any).findComponent === "function" ? (context as any).findComponent("script") : null;
        const vm = cacheStateFrames.get(context)?.vm || (script ? script.getVM() as UnScriptVM : this);
        const source = vm.library.scriptClasses[context.scriptClassId], cls = classId ? vm.library.scriptClasses[classId] : source;

        if (!cls) {
            const name = (classId || context.scriptClassId).toLowerCase();

            // Retail UPackage ClassFlags at 0x102d5d14 are 0x12, without CLASS_Config.
            if (name === "core.package" || name === "__native__.package") return;
            throw new Error(`Configuration class '${classId || context.scriptClassId}' is not in the decode library.`);
        }
        if (!(cls.classFlags & EClassFlags_T.CLASS_Config)) return;
        if (!source) throw new Error(`Configuration class '${context.scriptClassId}' is not in the decode library.`);
        const config = UnScriptVM.config;

        if (!config) throw new Error(`UnrealScript configuration is not initialized.`);
        if (propagate && cls.superClassId) vm.loadConfig(context, true, cls.superClassId, filename);
        const isPerObject = !!(source.classFlags & EClassFlags_T.CLASS_PerObjectConfig) && !context.isClassDefaultObject;

        filename = vm.getConfigFilename(context, source, filename);

        for (let owner = cls; owner; owner = owner.superClassId ? vm.library.scriptClasses[owner.superClassId] : null) {
            for (const field of owner.fields) {
                if (!(field.flags & PropertyFlags_T.CPF_Config)) continue;
                const section = isPerObject ? getProperty(context, "Name") as string : field.flags & PropertyFlags_T.CPF_GlobalConfig ? field.id.slice(0, field.id.lastIndexOf(".")) : cls.id;
                const fields = owner.propertyFields, metadata = fields && fields[field.id];

                if (!metadata) throw new Error(`Missing configuration property metadata '${field.id}'.`);
                if (typeof section !== "string") throw new Error(`Configuration object '${context.scriptClassId}' has no section.`);
                if ((field.type as string) === "Array" || (field.type as string) === "Map") {
                    const entries = config.getSection(section, filename);

                    if (!entries) continue;
                    if ((field.type as string) === "Map") continue;
                    const inner = fields[metadata.innerId];

                    if (!inner || metadata.arrayElementDefault === undefined) throw new Error(`Missing configuration array metadata '${field.id}'.`);
                    const values = entries.filter(([key]) => key.toLowerCase() === field.name.toLowerCase());
                    const array = values.map(() => vm.getConstructorZero(fields, inner, metadata.arrayElementDefault, field.id));

                    setProperty(context, field.id, array as ScriptValue_T);
                    for (let index = 0; index < values.length; index++)
                        vm.importPropertyText(inner, values[index][1].split("\0", 1)[0], array[index], false, fields, next => { array[index] = next; setProperty(context, field.id, array as ScriptValue_T); });
                    continue;
                }
                for (let index = 0; index < field.arrayDimensions; index++) {
                    const text = config.getString(section, field.arrayDimensions > 1 ? `${field.name}[${index}]` : field.name, filename, 1024);

                    if (text === null) continue;
                    const current = getProperty(context, field.id), value = field.arrayDimensions > 1 ? (current as ScriptValue_T[])[index] : current;

                    vm.importPropertyText(metadata, text, value, false, fields, next => {
                        if (field.arrayDimensions > 1) { (current as ScriptValue_T[])[index] = next; setProperty(context, field.id, current); }
                        else setProperty(context, field.id, next);
                    });
                }
            }
        }
    }

    protected exportPropertyText(fields: IScriptClassDecodeInfo["propertyFields"], field: IScriptClassDecodeInfo["fields"][number], value: ScriptValue_T, isDelimited: boolean, index: number = 0, context?: ScriptHost_T): string {
        if (!field) throw new Error(`Missing property text metadata.`);
        if (field.arrayDimensions > 1) value = (value as ScriptValue_T[])[index];

        switch (field.type as string) {
            case "Byte": return field.enumNames ? field.enumNames[(value as number) & 255] ?? "(INVALID)" : String((value as number) & 255);
            case "Int": return String((value as number) | 0);
            case "Bool": return value ? "True" : "False";
            case "Float": {
                const number = Math.fround(value as number);

                if (!Number.isFinite(number)) throw new Error(`Non-finite property text export for '${field.id}' is not implemented.`);
                if (Math.abs(number) >= 1e21) return `${BigInt(number)}.000000`;
                return `${Object.is(number, -0) ? "-" : ""}${number.toFixed(6)}`;
            }
            case "Name":
            case "Str": {
                const text = (value as string).split("\0", 1)[0];

                return isDelimited ? `"${text}"` : text;
            }
            case "Delegate": {
                const delegate = value as ScriptDelegate_T;

                if (!delegate || !delegate.object) throw new Error(`Property text delegate '${field.id}' has no object.`);
                const target = typeof delegate.object === "string" ? this.findRegisteredObject(delegate.object, null, null, false, false, true) : asHost(delegate.object);

                if (!target) throw new Error(`Property text delegate object '${delegate.object}' is not loaded.`);
                const name = getProperty(target, "Name");

                if (typeof name !== "string") throw new Error(`Property text delegate '${field.id}' object has no Name.`);
                return `${name}.${delegate.functionName}`;
            }
            case "Object":
            case "Class": {
                if (value === null) return "None";
                let classId: string, path: string;

                if (typeof value === "string") {
                    classId = this.getResource(value, context)?.scriptClassId || this.library.scriptObjects[value.toLowerCase()]?.classId;
                    if (!classId)
                        for (const cls of Object.values(this.library.scriptClasses)) {
                            const entry = Object.entries(cls.objectClasses).find(([id]) => id.toLowerCase() === value.toLowerCase());

                            if (entry) { classId = entry[1]; break; }
                        }
                    path = value;
                } else {
                    classId = asHost(value).scriptClassId;
                    path = getScriptPathName(value, field.id);
                }
                if (!classId) throw new Error(`Property text object '${path}' has no class metadata.`);
                return `${getFieldName(classId)}'${path}'`;
            }
            case "Array": {
                if (!field.innerId || !Array.isArray(value)) throw new Error(`Invalid property text array '${field.id}'.`);

                return `(${value.map(item => this.exportPropertyText(fields, fields[field.innerId], item, true, 0, context)).join(",")})`;
            }
            case "Struct": {
                if (!field.structFieldIds) throw new Error(`Missing property text struct metadata '${field.id}'.`);
                const entries: string[] = [];

                for (const id of field.structFieldIds) {
                    const child = fields[id];

                    if (!child) throw new Error(`Missing property text field '${id}'.`);
                    if (!isPropertyPorted(child)) continue;
                    const member = (value as any)[getStructMemberKey(value, id)];

                    for (let i = 0; i < child.arrayDimensions; i++)
                        entries.push(`${child.name}${child.arrayDimensions > 1 ? `[${i}]` : ""}=${this.exportPropertyText(fields, child, member, true, i, context)}`);
                }
                return entries.length ? `(${entries.join(",")})` : "";
            }
            case "Map": return "";
            default: throw new Error(`Property text export for '${field.type}' field '${field.id}' is not implemented.`);
        }
    }

    public getPropertyText(context: ScriptHost_T, name: string): string {
        const script = typeof (context as any).findComponent === "function" ? (context as any).findComponent("script") : null;
        const vm = cacheStateFrames.get(context)?.vm || (script ? script.getVM() as UnScriptVM : this);
        let cls = vm.library.scriptClasses[context.scriptClassId];

        if (!cls) throw new Error(`Property text class '${context.scriptClassId}' is not in the decode library.`);
        name = name.split("\0", 1)[0].toLowerCase();
        while (cls) {
            const field = getClassField(cls, name);

            // Core.dll 0x1014677a..0x10146796 exports only fixed-array element zero.
            if (field) return field.isPublic ? vm.exportPropertyText(cls.propertyFields, cls.propertyFields[field.id], getProperty(context, field.id), false, 0, context) : "";
            cls = cls.superClassId ? vm.library.scriptClasses[cls.superClassId] : null;
        }
        return "";
    }

    protected readPropertyTextToken(text: string, maxLength: number, isDotted: boolean = false): PropertyTextToken_T | null {
        let offset = 0, value = "";

        if (text.charAt(0) === "\"") {
            offset++;
            while (offset < text.length && text.charAt(offset) !== "\"" && text.charAt(offset) !== "\0" && text.charAt(offset) !== "\r" && text.charAt(offset) !== "\n" && value.length < maxLength - 1) {
                if (text.charAt(offset) !== "\\") value += text.charAt(offset++);
                else {
                    offset++;
                    if (text.charAt(offset) === "\\") { value += "\\"; offset++; }
                    else {
                        const first = parseInt(text.charAt(offset), 16) || 0, second = parseInt(text.charAt(offset + 1), 16) || 0;

                        value += String.fromCharCode(first * 16 + second); offset += 2;
                    }
                }
            }
            if (value.length === maxLength - 1 || text.charAt(offset) !== "\"") return null;
            offset++;
        } else if (/[A-Za-z0-9]/.test(text.charAt(0))) {
            while (/[A-Za-z0-9_-]/.test(text.charAt(offset)) || isDotted && text.charAt(offset) === ".") {
                if (value.length === maxLength - 1) break;
                value += text.charAt(offset++);
            }
            if (value.length === maxLength - 1) return null;
        } else value = text.charAt(0);

        return { value: value.split("\0", 1)[0], offset };
    }

    protected importPropertyInteger(text: string): number {
        const match = /^-?\d+/.exec(text), value = match ? BigInt(match[0]) : 0n;

        if (value < -2147483648n || value > 2147483647n) throw new Error(`Property text integer overflow is not implemented.`);
        return Number(value);
    }

    protected importPropertyText(field: IScriptClassDecodeInfo["fields"][number], text: string, value: ScriptValue_T, isDelimited: boolean, fields: IScriptClassDecodeInfo["propertyFields"] = null, onWrite: (value: ScriptValue_T) => void = null): PropertyTextImport_T | null {
        if (!field) throw new Error(`Missing property text metadata.`);
        if ((field.type as string) === "Array") return this.importArrayPropertyText(fields, field, text, value, onWrite);
        if ((field.type as string) === "Struct") return this.importStructPropertyText(fields, field, text, value, onWrite);
        if ((field.type as string) === "Object" || (field.type as string) === "Class") return this.importObjectPropertyText(field, text, onWrite);
        if ((field.type as string) === "Delegate") return this.importDelegatePropertyText(field, text, onWrite);
        const result = this.importPropertyScalarText(field, text, value, isDelimited);

        if (result && result.isWritten && onWrite) onWrite(result.value);
        return result;
    }

    protected importDelegatePropertyText(field: IScriptClassDecodeInfo["fields"][number], text: string, onWrite: (value: ScriptValue_T) => void): PropertyTextImport_T {
        text = text.split("\0", 1)[0];
        const dot = text.indexOf("."), name = dot < 0 ? text : text.slice(0, dot), functionName = dot < 0 ? "" : text.slice(dot + 1);

        if (name.length >= NAME_SIZE || functionName.length >= NAME_SIZE) throw new Error(`Delegate property text for '${field.id}' exceeds native name storage.`);
        const object = this.findRegisteredObject(name, null, null, true, false, true);
        let fn: IScriptFunctionDecodeInfo = null;

        if (object) {
            const isResource = (object as ScriptResource_T).isScriptResource,
                script = typeof (object as any).findComponent === "function" ? (object as any).findComponent("script") : null;
            let vm = isResource ? this : cacheStateFrames.get(object)?.vm || (script ? script.getVM() as UnScriptVM : null) || cacheScriptObjectClasses.get(object)?.vm?.deref() || this;
            const classId = isResource && this.dynamicCast((object as ScriptResource_T).scriptObjectPath, "core.Class") ? (object as ScriptResource_T).scriptObjectPath : object.scriptClassId;

            if (isResource && !vm.library.scriptClasses[classId]) vm = cacheScriptObjectClasses.get(object)?.vm?.deref() || vm;
            if (!vm.library.scriptClasses[classId]) throw new Error(`Delegate object class '${classId}' is not in the decode library.`);
            fn = vm.findFunctionOptional(classId, functionName);
            if (fn) {
                if (field.name.length <= 12) throw new Error(`Invalid delegate property name '${field.name}'.`);
                // Core.dll 0x10176228..0x10176324 derives __Name__Delegate and checks property class/OutParm only.
                const signatureName = field.name.slice(2, -10), signature = this.findFunction(field.id.slice(0, field.id.lastIndexOf(".")), signatureName);
                const parameters = fn.fields.filter(field => field.flags & CPF_Parm), expected = signature.fields.filter(field => field.flags & CPF_Parm);

                if (parameters.length !== expected.length || parameters.some((field, index) => field.type !== expected[index].type || (field.flags ^ expected[index].flags) & CPF_OutParm)) fn = null;
            }
        }
        const value = fn ? { object: (object as ScriptResource_T).isScriptResource ? (object as ScriptResource_T).scriptObjectPath : object, functionName: fn.name } as ScriptValue_T : null;

        if (onWrite) onWrite(value);
        return { value, offset: text.length, isWritten: true };
    }

    protected importObjectPropertyText(field: IScriptClassDecodeInfo["fields"][number], text: string, onWrite: (value: ScriptValue_T) => void): PropertyTextImport_T | null {
        const token = this.readPropertyTextToken(text, 1024, true);

        if (!token) return null;
        if (token.value.toLowerCase() === "none") {
            if (onWrite) onWrite(null);
            return { value: null, offset: token.offset, isWritten: true };
        }
        if (!field.propertyClassId) throw new Error(`Missing property text object class '${field.id}'.`);
        let offset = token.offset, object: ScriptHost_T;

        while (text.charAt(offset) === " ") offset++;
        if (text.charAt(offset++) !== "'") object = this.findRegisteredObject(token.value, field.propertyClassId, null, true);
        else {
            const path = this.readPropertyTextToken(text.slice(offset), 1024, true);

            if (!path) return null;
            offset += path.offset;
            if (text.charAt(offset++) !== "'") return null;
            const cls = this.findRegisteredObject(token.value, "core.Class", null, true);

            if (!cls) return null;
            const classId = (cls as ScriptResource_T).scriptObjectPath;

            if (!classId) throw new Error(`Property text class '${token.value}' has no canonical path.`);
            object = this.findRegisteredObject(path.value, classId, null, true);
            if (!object) throw new Error(`Property text dynamic loading for '${path.value}' is not implemented.`);
        }
        let value: ScriptValue_T = object && (object as ScriptResource_T).isScriptResource ? (object as ScriptResource_T).scriptObjectPath : object;

        if ((field.type as string) === "Class" && object) {
            if (!field.metaClassId) throw new Error(`Missing property text metaclass '${field.id}'.`);
            const classId = this.classAliases.get("core.class") || "core.class";

            if (object.scriptClassId.toLowerCase() !== classId || !this.isClassChildOf(value as string, field.metaClassId)) value = null;
        }
        if (onWrite) onWrite(value);
        return object ? { value, offset, isWritten: true } : null;
    }

    protected importArrayPropertyText(fields: IScriptClassDecodeInfo["propertyFields"], field: IScriptClassDecodeInfo["fields"][number], text: string, value: ScriptValue_T, onWrite: (value: ScriptValue_T) => void): PropertyTextImport_T | null {
        if (text.charAt(0) !== "(") return null;
        if (!fields || !fields[field.innerId] || field.arrayElementDefault === undefined) throw new Error(`Missing property text array metadata '${field.id}'.`);
        if (!Array.isArray(value)) throw new Error(`Invalid property text array '${field.id}'.`);
        value.length = 0;
        if (onWrite) onWrite(value);
        let offset = 1;

        while (text.charAt(offset) !== ")") {
            const index = value.length;

            value.push(cloneScriptValue(field.arrayElementDefault) as ScriptPropertyValue_T);
            if (onWrite) onWrite(value);
            const result = this.importPropertyText(fields[field.innerId], text.slice(offset), value[index], true, fields, next => {
                value[index] = next as ScriptPropertyValue_T;
                if (onWrite) onWrite(value);
            });

            if (!result) return null;
            offset += result.offset;
            if (text.charAt(offset) !== ",") break;
            offset++;
        }
        return text.charAt(offset) === ")" ? { value, offset: offset + 1, isWritten: true } : null;
    }

    protected importStructPropertyText(fields: IScriptClassDecodeInfo["propertyFields"], field: IScriptClassDecodeInfo["fields"][number], text: string, value: ScriptValue_T, onWrite: (value: ScriptValue_T) => void): PropertyTextImport_T | null {
        if (text.charAt(0) !== "(") return null;
        if (!fields || !field.structFieldIds) throw new Error(`Missing property text struct metadata '${field.id}'.`);
        let offset = 1, isWritten = false;

        while (text.charAt(offset) !== ")") {
            const start = offset;

            while (offset - start < NAME_SIZE - 1 && offset < text.length && text.charAt(offset) !== "=" && text.charAt(offset) !== "[") offset++;
            const name = text.slice(start, offset).toLowerCase();
            let index = 0;

            if (text.charAt(offset) === "[") {
                const start = ++offset;

                while (/[0-9]/.test(text.charAt(offset))) offset++;
                if (text.charAt(offset++) !== "]") return null;
                index = this.importPropertyInteger(text.slice(start));
            }
            if (text.charAt(offset++) !== "=" || index < 0) return null;
            let child: IScriptClassDecodeInfo["fields"][number] = null;

            if (name && name !== "none")
                for (const id of field.structFieldIds) {
                    const candidate = fields[id];

                    if (!candidate) throw new Error(`Missing property text field '${id}'.`);
                    if (candidate.name.toLowerCase() === name && isPropertyPorted(candidate)) { child = candidate; break; }
                }
            if (child) {
                if (index >= child.arrayDimensions) return null;
                const key = getStructMemberKey(value, child.id), member = (value as any)[key];
                const result = this.importPropertyText(child, text.slice(offset), child.arrayDimensions > 1 ? member[index] : member, true, fields, next => {
                    if (child.arrayDimensions > 1) member[index] = next;
                    else (value as any)[key] = next;
                    isWritten = true;
                    if (onWrite) onWrite(value);
                });

                if (!result) return null;
                offset += result.offset;
            } else {
                let depth = 0;

                // Core.dll 0x101772dc..0x10177327 leaves quotes unprotected while skipping unknown fields.
                while (offset < text.length && text.charAt(offset) !== "\n" && text.charAt(offset) !== "\r" && (depth > 0 || text.charAt(offset) !== ")" && text.charAt(offset) !== ",")) {
                    if (text.charAt(offset) === "(") depth++;
                    else if (text.charAt(offset) === ")" && --depth < 0) return null;
                    offset++;
                }
                if (depth > 0) return null;
            }
            if (text.charAt(offset) === ",") offset++;
            else if (text.charAt(offset) !== ")") return null;
        }
        return { value, offset: offset + 1, isWritten };
    }

    protected importPropertyScalarText(field: IScriptClassDecodeInfo["fields"][number], text: string, value: ScriptValue_T, isDelimited: boolean): PropertyTextImport_T | null {
        if (!field) throw new Error(`Missing property text metadata.`);

        switch (field.type as string) {
            case "Int": {
                const match = /^[-0-9]+/.exec(text);

                return { value: match ? this.importPropertyInteger(text) : value, offset: match ? match[0].length : 0, isWritten: !!match };
            }
            case "Byte": {
                let offset = 0;

                if (field.enumNames) {
                    const token = this.readPropertyTextToken(text, 1024);

                    if (!token) return null;
                    const name = token.value.toLowerCase(), index = name === "none" ? -1 : field.enumNames.findIndex(value => value.toLowerCase() === name);

                    if (index >= 0) return { value: index & 255, offset: token.offset, isWritten: true };
                    offset = token.offset;
                }
                const match = /^[0-9]+/.exec(text.slice(offset));

                if (!match) return null;
                return { value: this.importPropertyInteger(text.slice(offset)) & 255, offset: offset + match[0].length, isWritten: true };
            }
            case "Bool": {
                const token = this.readPropertyTextToken(text, 1024);

                if (!token) return null;
                const name = token.value.toLowerCase();

                if (!["0", "1", "true", "false"].includes(name)) return null;
                return { value: name === "1" || name === "true", offset: token.offset, isWritten: true };
            }
            case "Float": {
                if (/^[\t\n\v\f\r ]*[+-]?(?:inf|nan)/i.test(text)) throw new Error(`Non-finite property text parsing is not implemented.`);
                const match = /^[\t\n\v\f\r ]*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(text), end = /[,)\r\n]/.exec(text);

                return { value: Math.fround(match ? parseFloat(match[0]) : 0), offset: end ? end.index : text.length, isWritten: true };
            }
            case "Str":
            case "Name": {
                if ((field.type as string) === "Str" && !isDelimited) return { value: text, offset: 0, isWritten: true };

                const token = this.readPropertyTextToken(text, (field.type as string) === "Str" ? 4096 : 1024);

                if (!token) return null;
                let name = token.value;

                if ((field.type as string) === "Name") {
                    if (!name || name.toLowerCase() === "none") name = "None";
                    else if (typeof value === "string" && value.toLowerCase() === name.toLowerCase()) name = value;
                }
                return { value: name, offset: token.offset, isWritten: true };
            }
            default: throw new Error(`Property text import for '${field.type}' field '${field.id}' is not implemented.`);
        }
    }

    public setPropertyText(context: ScriptHost_T, name: string, text: string): void {
        const script = typeof (context as any).findComponent === "function" ? (context as any).findComponent("script") : null;
        const vm = cacheStateFrames.get(context)?.vm || (script ? script.getVM() as UnScriptVM : this);
        let cls = vm.library.scriptClasses[context.scriptClassId];

        if (!cls) throw new Error(`Property text class '${context.scriptClassId}' is not in the decode library.`);
        name = name.split("\0", 1)[0].toLowerCase();
        while (cls) {
            const field = getClassField(cls, name);

            if (field) {
                if (!field.isPublic || field.flags & PropertyFlags_T.CPF_Const) return;
                const current = getProperty(context, field.id), value = field.arrayDimensions > 1 ? (current as ScriptValue_T[])[0] : current;
                vm.importPropertyText(cls.propertyFields[field.id], text.split("\0", 1)[0], value, false, cls.propertyFields, next => {
                    if (field.arrayDimensions > 1) { (current as ScriptValue_T[])[0] = next; setProperty(context, field.id, current); }
                    else setProperty(context, field.id, next);
                });
                return;
            }
            cls = cls.superClassId ? vm.library.scriptClasses[cls.superClassId] : null;
        }
    }

    public isClassChildOf(cls: string, target: string): boolean {
        if (!cls || !target) return false;
        cls = cls.toLowerCase();
        cls = this.classAliases.get(cls) || cls;
        const resource = cacheScriptResources.get(cls)?.deref(),
            classes = resource ? cacheScriptObjectClasses.get(resource) || this.scriptObjectClasses : this.scriptObjectClasses;

        cls = classes.aliases.get(cls) || cls;
        target = target.toLowerCase();
        target = this.classAliases.get(target) || target;
        target = classes.aliases.get(target) || target;
        if (!classes.parents.has(target) && !this.classParents.has(target)) throw new Error(`UnrealScript class '${target}' is not in the decode library`);

        return this.isChildOf(cls, target, classes.parents);
    }

    protected isChildOf(cls: string, target: string, parents = this.classParents): boolean {
        while (cls) {
            if (!parents.has(cls)) throw new Error(`UnrealScript class '${cls}' is not in the decode library`);
            if (cls === target) return true;
            cls = parents.get(cls);
        }
        return false;
    }

    public metaCast(value: ScriptValue_T, target: string): ScriptValue_T {
        if (typeof value !== "string" || !target) return null;
        const cls = value.toLowerCase();
        const resource = cacheScriptResources.get(cls)?.deref(),
            classes = resource ? cacheScriptObjectClasses.get(resource) || this.scriptObjectClasses : this.scriptObjectClasses;

        if (!classes.parents.has(classes.aliases.get(this.classAliases.get(cls) || cls) || cls)) return null;
        return this.isClassChildOf(cls, target) ? value : null;
    }

    public dynamicCast(value: ScriptValue_T, target: string, context?: ScriptHost_T): ScriptValue_T {
        if (value === null || value === undefined) return null;
        if (!target) return value;
        let vm: UnScriptVM = this, cls: string;

        if (typeof value === "string") {
            cls = this.objectClasses.get(value.toLowerCase());
            const resource = this.getResource(value, context);

            if (resource) {
                const classes = cacheScriptObjectClasses.get(resource) || this.scriptObjectClasses;

                cls = resource.scriptClassId.toLowerCase();
                target = this.classAliases.get(target.toLowerCase()) || target.toLowerCase();
                target = classes.aliases.get(target) || target;
                if (!classes.parents.has(target) && !this.classParents.has(target)) throw new Error(`UnrealScript class '${target}' is not in the decode library`);
                return this.isChildOf(classes.aliases.get(cls) || cls, target, classes.parents) ? value : null;
            }

            if (!cls) throw new Error(`UnrealScript object '${value}' has no class metadata.`);
        } else {
            const host = asHost(value), script = typeof (host as any).findComponent === "function" ? (host as any).findComponent("script") : null;

            vm = cacheStateFrames.get(host)?.vm || (script ? script.getVM() as UnScriptVM : this);
            cls = host.scriptClassId;
            if (cls) {
                cls = cls.toLowerCase();
                cls = vm.classAliases.get(cls) || cls;
            }
        }
        target = target.toLowerCase();
        target = this.classAliases.get(target) || target;
        if (!this.classParents.has(target)) throw new Error(`UnrealScript class '${target}' is not in the decode library`);
        return vm.isChildOf(cls, target) ? value : null;
    }

    protected getStateParent(frame: StateFrame_T, node: IScriptStateDecodeInfo): IScriptStateDecodeInfo {
        if (!node.superStateId) return null;

        const parent = frame.vm.library.scriptStates[node.superStateId] || frame.vm.library.scriptClasses[node.superStateId];

        if (!parent) throw new Error(`UnrealScript state '${node.superStateId}' is not in the decode library`);
        return parent;
    }

    protected updateStateTick(context: ScriptHost_T): void {
        const frame = cacheStateFrames.get(context), fn = frame.vm.findFunctionOptional(context, "Tick");

        frame.hasTick = !!fn && fn.nativeIndex === 0 && !(fn.flags & FUNC_Native) && fn.program.entries.length > 2;
    }

    public hasTickFunction(context: ScriptHost_T): boolean { return cacheStateFrames.get(context)?.hasTick ?? false; }

    public bindHost(context: ScriptHost_T, requireFrame: boolean = true): void {
        const frame = cacheStateFrames.get(context), cls = this.library.scriptClasses[context.scriptClassId];

        if (!cls || !frame && requireFrame) throw new Error(`UnrealScript runtime replacement requires an initialized class '${context.scriptClassId}'`);
        if (!frame) { registerScriptObject(context, this.scriptObjectClasses); return; }
        if (frame.vm === this && frame.cls === cls) return;
        const node = frame.node === frame.cls ? cls : this.library.scriptStates[frame.node.id] || this.library.scriptClasses[frame.node.id];

        if (!node) throw new Error(`UnrealScript state '${frame.node.id}' is not in the replacement decode library`);
        const execution = frame.execution ? frame.execution.rebind(this) : null;

        frame.vm = this;
        frame.cls = cls;
        frame.node = node;
        frame.execution = execution;
        this.updateStateTick(context);
        registerScriptObject(context, this.scriptObjectClasses);
    }

    public gotoState(context: ScriptHost_T, name: string): number {
        const frame = cacheStateFrames.get(context);

        if (!frame) return 0;

        const previous = frame.node !== frame.cls ? frame.node.name.toLowerCase() : "none", requested = name.toLowerCase();
        let node: IScriptStateDecodeInfo = null, cls = frame.cls;

        frame.latentAction = 0;
        while (cls && !node && requested !== "none") {
            for (const id of cls.stateIds) {
                const state = frame.vm.library.scriptStates[id];

                if (!state) throw new Error(`UnrealScript state '${id}' is not in the decode library`);
                if (requested === "auto" ? state.flags & EStateFlags_T.STATE_Auto : state.name.toLowerCase() === requested) { node = state; break; }
            }
            cls = cls.superClassId ? frame.vm.library.scriptClasses[cls.superClassId] : null;
        }

        const target = node ? node.name.toLowerCase() : "none";

        if (previous !== "none" && previous !== target && !frame.isEndingState && this.isProbing(context, "EndState")) {
            frame.stateChanged = false;
            frame.isEndingState = true;
            frame.vm.call(context, "EndState");
            frame.isEndingState = false;
            if (frame.stateChanged) return 2;
        }

        frame.node = node || frame.cls;
        frame.execution = null;
        frame.probeMask = (frame.node.probeMask | frame.cls.probeMask) & frame.node.ignoreMask;
        this.updateStateTick(context);
        if (target === "none") return 0;

        if (previous !== target && this.isProbing(context, "BeginState")) {
            frame.stateChanged = false;
            frame.vm.call(context, "BeginState");
            if (frame.stateChanged) return 2;
        }

        frame.stateChanged = true;
        return 1;
    }

    public gotoLabel(context: ScriptHost_T, name: string): boolean {
        const frame = cacheStateFrames.get(context);

        if (!frame) return false;

        frame.latentAction = 0;
        frame.execution = null;
        if (name.toLowerCase() === "none") return false;

        let node = frame.node;

        while (node) {
            if (node.labelTableVirtualOffset !== 65535) {
                const entries = node.program.entries;
                let index = entries.findIndex(entry => entry.virtualOffset === node.labelTableVirtualOffset && entry.type === "label");

                if (index < 0) throw new Error(`UnrealScript state '${node.id}' has no label table at '${node.labelTableVirtualOffset}'`);
                for (; index < entries.length; index++) {
                    const label = entries[index].value as any;

                    if (entries[index].type !== "label") throw new Error(`Invalid label table in UnrealScript state '${node.id}'`);
                    if (label.name.toLowerCase() === "none") break;
                    if (label.name.toLowerCase() !== name.toLowerCase()) continue;
                    if (label.entryIndex < 0 || entries[label.entryIndex]?.virtualOffset !== label.virtualOffset) throw new Error(`Invalid label '${label.name}' in UnrealScript state '${node.id}'`);

                    frame.execution = new ScriptExecutor(frame.vm, { fn: node, self: context, context, locals: new Map(), returnValue: undefined, didReturn: false, stopped: false }, label.entryIndex);
                    return true;
                }
            }
            node = this.getStateParent(frame, node);
        }

        return false;
    }

    public processState(context: ScriptHost_T, deltaTime: number): void {
        const frame = cacheStateFrames.get(context);

        if (!frame || !frame.latentAction && !frame.execution) return;

        const role = getProperty(context, "Role") as number;

        if (role == null || role < ENetRole_T.ROLE_Authority && !(frame.node.flags & EStateFlags_T.STATE_Simulated) || getProperty(context, "bDeleteMe")) return;

        if (frame.latentAction) {
            switch (frame.latentAction) {
                case EPollSlowFuncs.EPOLL_Sleep: {
                    const delta = Math.fround(deltaTime), remaining = Math.fround(getProperty(context, "LatentFloat") as number) - delta;

                    setProperty(context, "LatentFloat", Math.fround(remaining));
                    if (remaining < delta * 0.5) frame.latentAction = 0;
                    break;
                }
                case EPollSlowFuncs.EPOLL_FinishInterpolation:
                    if (!getProperty(context, "bInterpolating")) frame.latentAction = 0;
                    break;
                case EPollSlowFuncs.AI_PollFinishRotation: { // AController::execPollFinishRotation 0x10535630..0x10535691.
                    const pawn = getProperty(context, "Pawn") as ScriptHost_T;

                    if (!pawn) frame.latentAction = 0;
                    else {
                        let delta = ((getProperty(pawn, "DesiredRotation") as number[])[1] - ((getProperty(pawn, "Rotation") as number[])[1] & 65535)) | 0;

                        if (delta < 0) delta = -delta | 0;
                        if (delta < 2000 || delta > 63535) frame.latentAction = 0;
                    }
                    break;
                }
                default: debugger; throw new Error(`Unimplemented latent action '${frame.latentAction}' for '${context.scriptClassId}'`);
            }
        }

        let node = frame.node, changes = 0, steps = 0;

        while (frame.execution && !frame.latentAction && !getProperty(context, "bDeleteMe")) {
            if (++steps > 1e6) throw new Error(`UnrealScript state '${frame.node.id}' exceeded its runaway limit`);
            const execution = frame.execution;

            execution.step();
            if (frame.execution === execution && execution.hasFinished()) frame.execution = null;
            if (frame.node.id !== node.id) {
                node = frame.node;
                if (++changes > 4) break;
            }
        }
    }

    public isA(context: ScriptHost_T, className: string): boolean {
        const script = typeof (context as any).findComponent === "function" ? (context as any).findComponent("script") : null;
        const vm = cacheStateFrames.get(context)?.vm || (script ? script.getVM() as UnScriptVM : this);
        let cache = vm.cacheIsA.get(context.scriptClassId);

        if (!cache) vm.cacheIsA.set(context.scriptClassId, cache = new Map());

        let result = cache.get(className);

        if (result === undefined) cache.set(className, result = vm.isClassA(context.scriptClassId.toLowerCase(), className.toLowerCase()));

        return result;
    }

    protected isClassA(classId: string, className: string): boolean {
        classId = this.classAliases.get(classId) || classId;

        // UObject::execIsA (Core.dll 0x10137eb9..0x10137edd) compares class names up the superclass chain.
        while (classId) {
            if (!this.classParents.has(classId)) throw new Error(`UnrealScript class '${classId}' is not in the decode library`);
            if (getFieldName(classId) === className) return true;
            classId = this.classParents.get(classId);
        }

        return false;
    }

    public invokeNative(self: ScriptHost_T, context: ScriptHost_T, index: number, name: string, args: ScriptArgument_T[]): ScriptValue_T {
        if (context.handlesUnrealNative && context.handlesUnrealNative(index, name))
            return context.callUnrealNative!({ index, name, args, self, context });

        if (index === NativeFunctionIndex_T.IsA && name === "IsA") return this.isA(context, args[0] as string);

        if (index === NativeFunctionIndex_T.Trace) {
            // AActor::execTrace 0x1066a0e0..0x1066a3d8.
            const level = getLevelActors(context) as ScriptLevel_T;
            const start = (args[3] === undefined ? getProperty(context, "Location") : args[3]) as Vector3Arr;
            const end = args[2] as Vector3Arr;
            const extent = (args[5] === undefined ? [0, 0, 0] : args[5]) as Vector3Arr;
            const traceActors = args[4] === undefined ? !!getProperty(context, "bCollideActors") : !!args[4];
            const pawn = this.isA(context, "Controller") ? getProperty(context, "Pawn") : null;
            const source = pawn ? asHost(pawn) : context;

            if (!level.singleLineCheck) throw new Error(`Actor.Trace requires an initialized collision world for '${context.scriptClassId}'.`);
            const hit = level.singleLineCheck({
                sourceActor: source,
                start: start.map(Math.fround) as Vector3Arr,
                end: end.map(Math.fround) as Vector3Arr,
                extent: extent.map(Math.fround) as Vector3Arr,
                traceActors,
                material: isScriptSlot(args[6])
            });

            if (isScriptSlot(args[0])) args[0].set(hit ? hit.location : [0, 0, 0]);
            if (isScriptSlot(args[1])) args[1].set(hit ? hit.normal : [0, 0, 0]);
            if (isScriptSlot(args[6])) args[6].set(hit ? hit.material : null);
            return hit ? hit.actor : null;
        }

        if (name.toLowerCase() === "getpropertytext") return this.getPropertyText(context, args[0] as string);
        if (name.toLowerCase() === "setpropertytext") return this.setPropertyText(context, args[0] as string, args[1] as string) as undefined;
        if (name.toLowerCase() === "findobject") return this.findObject(args[0] as string, args[1] as string, context);
        if (name.toLowerCase() === "localize") return this.localize(args[0] as string, args[1] as string, args[2] as string);
        if (name.toLowerCase() === "saveconfig" || index === NativeFunctionIndex_T.SaveConfig) return this.saveConfig(context) as undefined;
        if (name.toLowerCase() === "resetconfig") return this.resetConfig(context) as undefined;
        if (name.toLowerCase() === "staticsaveconfig") {
            const script = typeof (context as any).findComponent === "function" ? (context as any).findComponent("script") : null;
            const vm = cacheStateFrames.get(context)?.vm || (script ? script.getVM() as UnScriptVM : this);

            return vm.saveConfig(vm.getDefaultObject(context.scriptClassId)) as undefined;
        }

        if (name.toLowerCase() === "getenum") {
            const names = typeof args[0] === "string" ? this.enumsById.get(args[0].toLowerCase()) : null, index = args[1] as number;

            return names && index >= 0 && index < names.length ? names[index] : "None";
        }

        if (name.toLowerCase() === "onlyaffectpawns") {
            const value = !!args[0];

            if (!getProperty(context, "bCollideActors") || value === !!getProperty(context, "bOnlyAffectPawns")) return undefined;

            this.invokeNative(self, context, NativeFunctionIndex_T.SetCollision, "SetCollision", [false, getProperty(context, "bBlockActors"), getProperty(context, "bBlockPlayers")]);
            setProperty(context, "bOnlyAffectPawns", value);
            this.invokeNative(self, context, NativeFunctionIndex_T.SetCollision, "SetCollision", [true, getProperty(context, "bBlockActors"), getProperty(context, "bBlockPlayers")]);
            return undefined;
        }

        if (index === NativeFunctionIndex_T.GotoState) {
            const frame = cacheStateFrames.get(context);
            const previous = frame && frame.node !== frame.cls ? frame.node.name : "None";
            const requested = args[0] == null ? previous : args[0] as string;
            const label = args[1] == null || (args[1] as string).toLowerCase() === "none" ? "Begin" : args[1] as string;
            const result = requested.toLowerCase() === previous.toLowerCase() ? 1 : this.gotoState(context, requested);

            if (result === 1) {
                if (!this.gotoLabel(context, label) && args[1] != null && (args[1] as string).toLowerCase() !== "none") throw new Error(`UnrealScript state '${requested}' has no label '${label}'`);
            } else if (result === 0 && requested.toLowerCase() !== "none" && requested.toLowerCase() !== "auto") throw new Error(`UnrealScript state '${requested}' does not exist for '${context.scriptClassId}'`);
            return undefined;
        }

        if (index === NativeFunctionIndex_T.Sleep) {
            const frame = cacheStateFrames.get(context);

            if (!frame) throw new Error(`UnrealScript Sleep requires an initialized state frame for '${context.scriptClassId}'`);
            frame.latentAction = EPollSlowFuncs.EPOLL_Sleep;
            setProperty(context, "LatentFloat", Math.fround(args[0] as number));
            return undefined;
        }

        if (index === NativeFunctionIndex_T.FinishInterpolation) {
            const frame = cacheStateFrames.get(context);

            if (!frame) throw new Error(`UnrealScript FinishInterpolation requires an initialized state frame for '${context.scriptClassId}'`);
            frame.latentAction = EPollSlowFuncs.EPOLL_FinishInterpolation;
            return undefined;
        }

        if (index === NativeFunctionIndex_T.FinishRotation) {
            const frame = cacheStateFrames.get(context);

            if (!frame) throw new Error(`UnrealScript FinishRotation requires an initialized state frame for '${context.scriptClassId}'`);
            frame.latentAction = EPollSlowFuncs.AI_PollFinishRotation;
            return undefined;
        }

        // Engine.dll execMakeNoise 0x105dcfe0 consumes its arguments without producing a noise event.
        if (index === NativeFunctionIndex_T.MakeNoise) return undefined;

        if (index === NativeFunctionIndex_T.Enable || index === NativeFunctionIndex_T.Disable) {
            const probe = args[0] as string, mask = typeof probe === "string" ? cacheProbeMasks.get(probe.toLowerCase()) : undefined;
            const frame = cacheStateFrames.get(context);

            if (mask === undefined || !frame) throw new Error(`UnrealScript '${name}' requires a probe function and an initialized state frame for '${context.scriptClassId}'.`);

            if (index === NativeFunctionIndex_T.Enable) frame.probeMask |= (frame.node.probeMask | frame.cls.probeMask) & frame.node.ignoreMask & mask;
            else frame.probeMask &= ~mask;
            return undefined;
        }

        if (index === NativeFunctionIndex_T.IsInState) {
            const frame = cacheStateFrames.get(context), name = (args[0] as string).toLowerCase();
            let node = frame ? frame.node : null;

            while (node) {
                if (node.name.toLowerCase() === name) return true;

                node = this.getStateParent(frame, node);
            }

            return false;
        }

        if (index === NativeFunctionIndex_T.GetStateName) {
            const frame = cacheStateFrames.get(context);

            return frame && frame.node ? frame.node.name : "None";
        }

        if (name.toLowerCase() === "dynamicloadobject") {
            const path = this.resolveConfigName(args[0] as string);

            if (path === null) return null;
            const resource = this.getResource(path, context) as ScriptResource_T;
            let object: ScriptHost_T = resource && resource.isScriptResource && this.dynamicCast(resource.scriptObjectPath, args[1] as string, context) !== null ? resource : null;
            const isSound = typeof args[1] === "string" && (this.classAliases.get(args[1].toLowerCase()) || args[1].toLowerCase()) === (this.classAliases.get("engine.sound") || "engine.sound");

            if (!object) object = this.findRegisteredObject(path, args[1] as string, null, false, false, true);
            if (object) {
                const value = (object as ScriptResource_T).isScriptResource ? (object as ScriptResource_T).scriptObjectPath : object;

                if (!isSound) return value;
            } else if (this.findRegisteredObject(path, null, null, false, false, true)) return null;
            if (isSound) {
                const library = this.getHostLibrary(context) || this.getHostLibrary(self);
                if (!library) throw new Error(`Script sound '${path}' has no actor asset library.`);
                const sounds = library.sounds;
                const key = path in sounds ? path : Object.keys(sounds).find(id => id.toLowerCase() === path.toLowerCase());

                if (key === undefined) throw new Error(`Script sound '${path}' has not been decoded.`);
                return sounds[key];
            }
            args = args.slice();
            args[0] = path;
        }

        if (index === NativeFunctionIndex_T.SetTimer) {
            const rate = Math.fround(args[0] as number);

            if (!Number.isFinite(rate)) throw new Error(`Invalid timer rate for '${context.scriptClassId}'.`);

            setProperty(context, "TimerRate", rate);
            setProperty(context, "TimerCounter", 0);
            setProperty(context, "bTimerLoop", !!args[1]);
            return undefined;
        }

        if (index === NativeFunctionIndex_T.ClassIsChildOf) return this.isClassChildOf(args[0] as string, args[1] as string);

        if (index === NativeFunctionIndex_T.IsA) return this.isA(context, args[0] as string);

        if (index === NativeFunctionIndex_T.Spawn) {
            if (args[0] === null || args[0] === undefined) return null;
            const location = args[3] === undefined ? getProperty(context, "Location") : args[3];
            const rotation = args[4] === undefined ? getProperty(context, "Rotation") : args[4];

            if (!Array.isArray(location) || location.length !== 3 || !Array.isArray(rotation) || rotation.length !== 3) throw new Error(`Spawn requires actor Location and Rotation vectors.`);
            args = [args[0], args[1] ?? null, args[2] ?? "None", location.map(value => Math.fround(value as number)), rotation.map(value => (value as number) | 0), !!args[5]];
        }

        if (UNativeRegistry.hasNativeFunc(index)) return UNativeRegistry.getNativeFunc(index)(...args) as ScriptValue_T;
        if (UNativeRegistry.hasNativeFunc(name)) return UNativeRegistry.getNativeFunc(name)(...args) as ScriptValue_T;

        const handler = context.callUnrealNative || self.callUnrealNative;

        if (!handler)
            throw new Error(`UnrealScript native '${name}' (${index}) is not registered for '${context.scriptClassId}'`);

        const result = handler.call(handler === context.callUnrealNative ? context : self, { index, name, args, self, context });

        if (index === NativeFunctionIndex_T.Spawn && result && typeof args[2] === "string" && args[2] && args[2].toLowerCase() !== "none") setProperty(asHost(result), "Tag", args[2]);
        return result;
    }

    public invoke(context: ScriptHost_T, fn: IScriptFunctionDecodeInfo, args: ScriptArgument_T[] = [], self: ScriptHost_T = context): ScriptValue_T {
        if (fn.nativeIndex !== 0 || fn.flags & FUNC_Native) return this.invokeNative(self, context, fn.nativeIndex, fn.name, args);
        if (context.handlesUnrealScriptFunction && context.handlesUnrealScriptFunction(fn)) return undefined;

        const locals = new Map<string, ScriptArgument_T>();
        let outArgs: [string, ScriptSlot_T][];
        let argIndex = 0;

        for (const field of fn.fields) {
            if (!(field.flags & CPF_Parm)) continue;
            if (field.flags & CPF_ReturnParm) continue;

            const value = args[argIndex++];

            if (isScriptSlot(value)) {
                locals.set(field.name, cloneScriptValue(value.get()));
                if (field.flags & CPF_OutParm) {
                    if (!outArgs) outArgs = [];
                    outArgs.push([field.name, value]);
                }
            } else if (value !== undefined) locals.set(field.name, cloneScriptValue(value));
        }

        const frame: ScriptFrame_T = { fn, self, context, locals, returnValue: undefined, didReturn: false, stopped: false };

        const result = new ScriptExecutor(this, frame).run();

        // UObject::CallFunction 0x10141aca copies out parameters in reverse order.
        if (outArgs)
            for (let i = outArgs.length - 1; i >= 0; i--) {
                const [name, slot] = outArgs[i];

                slot.set(cloneScriptValue(locals.get(name) as ScriptValue_T));
            }
        return result;
    }

    public isProbing(context: ScriptHost_T, name: string): boolean {
        const mask = cacheProbeMasks.get(name.toLowerCase()), frame = cacheStateFrames.get(context);

        return mask === undefined || !frame || (frame.probeMask & mask) !== 0n;
    }

    public call(context: ScriptHost_T, name: string, args: ScriptValue_T[] = []): ScriptValue_T {
        const vm = cacheStateFrames.get(context)?.vm || this;
        const fn = vm.findFunction(context, name);

        if (!vm.isProbing(context, name)) return undefined;

        return vm.invoke(context, fn, args);
    }
}

export default UnScriptVM;
