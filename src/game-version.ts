export const allChronicles = ["Prelude", "C1", "C2", "C3", "C4", "C5", "Interlude"] as const;

export type GameVersion_T = number;
export const GameVersion_T = Object.fromEntries(allChronicles.map((name, index) => [name, 1 << index])) as Record<typeof allChronicles[number], GameVersion_T>;

declare const CLIENT_VERSION: Lowercase<keyof typeof GameVersion_T>;

export const clientVersion = CLIENT_VERSION;
export const corePackageVersion = 0x001b007b;

export function parseGameVersion(name: string): GameVersion_T {
    const index = allChronicles.findIndex(chronicle => chronicle.toLowerCase() === name);

    if (index < 0) throw new Error(`Unknown game version '${name}'.`);
    return 1 << index;
}

export function getGameVersionName(version: GameVersion_T): string { return allChronicles[Math.log2(version)].toLowerCase(); }
export function getClientStorageKey(key: string) { return gameVersion === GameVersion_T.C4 ? key : `${key}-${clientVersion}`; }

export const gameVersion = parseGameVersion(clientVersion);
export default gameVersion;
