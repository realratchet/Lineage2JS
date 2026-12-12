import gameVersion, { GameVersion_T } from "./game-version";

type Chronicle_T = keyof typeof GameVersion_T;
type Method_T = (this: any, ...args: any[]) => any;
type VoidOnly_T<T extends Method_T> = ReturnType<T> extends void ? unknown : never; // a skipped method has nothing to return

function skip() {}

function createDecorator(isInRange: boolean) {
    return function <T extends Method_T>(_target: object, _name: string, descriptor: TypedPropertyDescriptor<T> & VoidOnly_T<T>) { if (!isInRange) descriptor.value = skip as T; };
}

export function minChronicle(name: Chronicle_T) { return createDecorator(gameVersion >= GameVersion_T[name]); }
export function maxChronicle(name: Chronicle_T) { return createDecorator(gameVersion <= GameVersion_T[name]); }
