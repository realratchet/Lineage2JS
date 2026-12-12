import { SKIN_SLOTS, type SkinDefinition_T } from "../nwindow/skin-textures";
import { probePlugin } from "./plugin-worker";
import gameVersion, { parseGameVersion } from "../game-version";
declare const require: { context(path: string, recursive: boolean, match: RegExp): { keys(): string[], (key: string): { default: string } } };

export type ScriptPlugin_T = { id: string, name: string, version: 1, kind: "script", source: string, shortcut?: number, actionShortcut?: number[], skills?: number[], items?: number[], events?: string[], systemMessages?: number[], stopOn?: string[], presentation?: true, defaultEnabled?: boolean };
export type SkinPlugin_T = { id: string, name: string, version: 1, kind: "skin", source?: string, textures?: SkinDefinition_T["textures"], slots?: SkinDefinition_T["slots"] };
export type InstalledPlugin_T = { plugin: ScriptPlugin_T | SkinPlugin_T, enabled: boolean };

const STORAGE_KEY = "l2js.plugins.v2";

function isId(id: unknown): id is number { return Number.isSafeInteger(id) && Number(id) > 0 && Number(id) <= 0x7fffffff; }
function isEventList(events: unknown) { return Array.isArray(events) && events.length <= 32 && events.every(event => typeof event === "string" && /^[a-z][a-zA-Z0-9]{0,31}$/.test(event)); }

export function parsePlugin(data: any): InstalledPlugin_T["plugin"] {
    if (!data || data.version !== 1 || typeof data.id !== "string" || !/^[a-z0-9][a-z0-9.-]{0,63}$/.test(data.id) || typeof data.name !== "string" || !data.name.trim() || data.name.length > 64)
        throw new Error("Expected a plugin name, ID, and API version 1.");

    const { id, name, version } = data;

    const { source } = data;

    if ((data.kind === "script" || source !== undefined) && (typeof source !== "string" || !source.trim() || source.length > 128 * 1024))
        throw new Error("Expected a JavaScript module up to 128 KiB.");

    if (data.kind === "script") {
        const { shortcut, skills, items, events, systemMessages, stopOn, presentation, defaultEnabled } = data;
        const actionShortcut = typeof data.actionShortcut === "number" ? [data.actionShortcut] : data.actionShortcut;
        if (presentation !== undefined && presentation !== true) throw new Error("Expected presentation permission.");
        if (defaultEnabled !== undefined && typeof defaultEnabled !== "boolean") throw new Error("Expected defaultEnabled to be a boolean.");
        if (shortcut !== undefined && !isId(shortcut) || skills !== undefined && (!Array.isArray(skills) || skills.length > 32 || !skills.every(isId) || !shortcut))
            throw new Error("Expected skill IDs and a quick-bar shortcut for skill access.");
        if (actionShortcut !== undefined && (!Array.isArray(actionShortcut) || !actionShortcut.length || actionShortcut.length > 32 || !actionShortcut.every(id => id === 0 || isId(id)) || shortcut !== undefined))
            throw new Error("Expected 1 to 32 quick-bar action IDs.");
        if (items !== undefined && (!Array.isArray(items) || items.length > 32 || !items.every(isId)))
            throw new Error("Expected up to 32 item IDs.");
        if (events !== undefined && !isEventList(events))
            throw new Error("Expected up to 32 game event names.");
        if (systemMessages !== undefined && (!Array.isArray(systemMessages) || systemMessages.length > 128 || !systemMessages.every(id => id === 0 || isId(id))))
            throw new Error("Expected up to 128 system message IDs.");
        if (stopOn !== undefined && !isEventList(stopOn))
            throw new Error("Expected up to 32 shortcut interruption event names.");

        return { id, name, version, kind: "script", source, shortcut, actionShortcut, skills, items, events, systemMessages, stopOn, presentation, defaultEnabled };
    }
    if (data.kind === "skin") {
        for (const [entries, slots] of [[data.slots, true], [data.textures, false]]) {
            if (entries === undefined) continue;
            if (entries === null || typeof entries !== "object" || Array.isArray(entries)) throw new Error("Expected texture overrides.");

            for (const [key, value] of Object.entries(entries)) {
                if (slots && !Object.hasOwn(SKIN_SLOTS, key) || !key || typeof value !== "string" || !value || value.length > 2048)
                    throw new Error("Invalid texture override.");
            }
        }

        return { id, name, version, kind: "skin", source, textures: data.textures, slots: data.slots };
    }

    throw new Error("Expected a script or skin plugin.");
}

export async function importPlugin(text: string, builtIn = false) {
    if (text.trimStart().startsWith("{")) return parsePlugin(JSON.parse(text));

    const manifest = await probePlugin(text);

    if (builtIn && manifest.minimumChronicle && gameVersion < parseGameVersion(manifest.minimumChronicle)) return null;
    return parsePlugin({ kind: "script", ...manifest, source: text });
}

export const builtInPlugins: InstalledPlugin_T["plugin"][] = [];

export async function loadBuiltInPlugins(reportError: (text: string) => void) {
    const sources = require.context("!!raw-loader!.", false, /\.l2plugin\.js$/);
    const results = await Promise.allSettled(sources.keys().map(key => importPlugin(sources(key).default, true)));

    for (const result of results) {
        if (result.status === "rejected") reportError(result.reason instanceof Error ? result.reason.message : String(result.reason));
        else if (result.value) builtInPlugins.push(result.value);
    }
}

export function getBuiltInPlugin(id: string) { return builtInPlugins.find(plugin => plugin.id === id); }

function readStoredPlugins(): { plugin: any, enabled: boolean }[] {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");

    if (!Array.isArray(stored)) throw new Error("Invalid stored plugin list.");

    return stored;
}

function isBuiltInReference(plugin: any) {
    return typeof plugin?.id === "string" && Object.keys(plugin).length === 1;
}

export function loadPlugins(kind?: "skin"): InstalledPlugin_T[] {
    const plugins: InstalledPlugin_T[] = [];

    for (const { plugin, enabled } of readStoredPlugins()) {
        if (kind && plugin?.kind !== kind) continue;

        const builtIn = getBuiltInPlugin(plugin?.id);
        if (!builtIn && isBuiltInReference(plugin)) continue;

        plugins.push({ plugin: builtIn ?? parsePlugin(plugin), enabled: enabled === true });
    }

    return plugins;
}

export function savePlugins(plugins: readonly InstalledPlugin_T[]) {
    const stored = plugins.map(({ plugin, enabled }) => ({ plugin: getBuiltInPlugin(plugin.id) ? { id: plugin.id } : plugin, enabled }));
    let previous: ReturnType<typeof readStoredPlugins> = [];
    try { previous = readStoredPlugins(); } catch {}

    const unresolved = previous.filter(entry => isBuiltInReference(entry?.plugin) && !getBuiltInPlugin(entry.plugin.id) && !plugins.some(({ plugin }) => plugin.id === entry.plugin.id));

    localStorage.setItem(STORAGE_KEY, JSON.stringify([...stored, ...unresolved]));
}
