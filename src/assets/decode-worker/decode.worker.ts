import DecodeEngine from "@chronicle/assets/decode-worker/decode-engine";
import { DECODE_CACHE_VERSION } from "../decode-version";
import type { MainToWorkerMessage_T, WorkerToMainMessage_T } from "./decode-protocol";
import { selectAssetFiles, selectHttpAssets, setServedAssets } from "../asset-source";
import { withAssetSources, releaseAssetSources } from "../unreal/asset-handle";
import { setLoadingStepHandler, type LoadingPackage_T, type LoadingStep_T } from "../../loading-profile";
import { serializeLibraryBuffer } from "./library-serializer";
import { isStorageError } from "../storage-error";
import type { LoadSettings_T } from "@l2js/engine/contracts/config";

const ctx = self as any;

// webpack-dev-server expects WorkerLocation.reload in its injected client.
if (typeof ctx.location.reload !== "function") {
    ctx.location.reload = () => { };
}

const engine = new DecodeEngine();
const loadingLabels: Partial<Record<LoadingStep_T, string>> = { read: "Reading", dependencies: "Loading package", convert: "Converting", cache: "Writing cache", load: "Loading built package" };
const PROGRESS_INTERVAL_MS = 250;
type WorkerProgress_T = { requestId: number, type: MainToWorkerMessage_T["type"], started: number, steps: Record<string, { ms: number, count: number }>, active: Map<number, LoadingPackage_T>, lastUpdate: number, timer: number };
let currentProgress: WorkerProgress_T = null;

function post(message: WorkerToMainMessage_T, transfer?: Transferable[]) {
    if (currentProgress && "requestId" in message && message.requestId === currentProgress.requestId && message.type !== "sectorCache") updateProgress(currentProgress);
    ctx.postMessage(message, transfer ?? []);
}

function updateProgress(progress: WorkerProgress_T): void {
    clearTimeout(progress.timer);
    progress.timer = 0;
    progress.lastUpdate = performance.now();
    const active = [...progress.active.values()];
    const step = active[active.length - 1];
    ctx.postMessage({
        type: "loadingProgress",
        profile: {
            requestId: progress.requestId,
            started: progress.started,
            active: step ? (step.kind === "lock" ? "Waiting for cache access" : `${loadingLabels[step.kind] || step.kind} ${step.name}`) : progress.type,
            steps: progress.steps,
            packages: active.filter(step => step.kind !== "lock")
        }
    });
}

async function handleProfiledMessage(message: MainToWorkerMessage_T): Promise<void> {
    if (!("requestId" in message) || message.type === "memoryStats") return handleMessage(message);

    const progress: WorkerProgress_T = { requestId: message.requestId, type: message.type, started: performance.timeOrigin + performance.now(), steps: {}, active: new Map(), lastUpdate: 0, timer: 0 };
    const { active, steps } = progress;
    currentProgress = progress;
    setLoadingStepHandler((id, kind, name, _start, elapsed) => {
        if (elapsed < 0) active.set(id, { kind, name: name.replace(/^assets\//, "") });
        else {
            active.delete(id);
            const row = steps[kind] || (steps[kind] = { ms: 0, count: 0 });

            row.ms += elapsed;
            row.count++;
            if (kind === "lock") {
                const lock = steps[`lock:${name}`] || (steps[`lock:${name}`] = { ms: 0, count: 0 });
                lock.ms += elapsed;
                lock.count++;
            }
        }
        if (performance.now() - progress.lastUpdate >= PROGRESS_INTERVAL_MS) updateProgress(progress);
        else if (!progress.timer) progress.timer = setTimeout(updateProgress, PROGRESS_INTERVAL_MS - (performance.now() - progress.lastUpdate), progress) as any;
    });
    updateProgress(progress);

    try {
        await handleMessage(message);
    } finally {
        clearTimeout(progress.timer);
        setLoadingStepHandler(null);
        currentProgress = null;
    }
}

async function decodeWithCache<T>(settings: LoadSettings_T, decode: (settings: LoadSettings_T) => Promise<T>): Promise<T> {
    try {
        return await decode(settings);
    } catch (error) {
        if (!isStorageError(error)) throw error;

        console.warn("[decode-worker] a cached file is gone, decoding from the source:", error);
        engine.forgetCachedFiles();
        return decode({ ...settings, cache: false });
    }
}

async function fillCache<T>(fill: () => Promise<T>, skipped: T = null): Promise<T> {
    try {
        return await fill();
    } catch (error) {
        if (!isStorageError(error)) throw error;

        console.warn("[decode-worker] a cached file is gone, nothing is cached ahead:", error);
        engine.forgetCachedFiles();
        return skipped;
    }
}

async function handleMessage(msg: MainToWorkerMessage_T) {
    switch (msg.type) {
        case "init": {
            try {
                if (msg.decodeCacheVersion !== DECODE_CACHE_VERSION) throw new Error(`Decode worker version ${DECODE_CACHE_VERSION} does not match client ${msg.decodeCacheVersion}.`);
                setServedAssets(msg.servedAssets);
                if (msg.assetFiles) await selectAssetFiles(msg.assetFiles);
                else await selectHttpAssets();

                await engine.initialize();
                post({ type: "ready", decodeCacheVersion: DECODE_CACHE_VERSION });
            } catch (e) {
                console.error("[decode-worker] initialization failed:", e);
                post({ type: "initError", message: (e as Error)?.message ?? String(e) });
            }
            break;
        }
        case "decode": {
            try {
                const buffer = await decodeWithCache(msg.settings, async settings => {
                    const { library, forgetSent } = await engine.decodeSectorTransfer(msg.sectorName, settings, fromCache => post({ type: "sectorCache", requestId: msg.requestId, sectorName: msg.sectorName, fromCache }));

                    try {
                        return await serializeLibraryBuffer(library); // Blob.arrayBuffer() sometimes fails on large sectors
                    } catch (error) {
                        forgetSent();
                        throw error;
                    }
                });

                if (msg.flushAssets) await engine.flushStoredAssets();
                post({ type: "decoded", requestId: msg.requestId, buffer }, [buffer]);
            } catch (e) {
                console.error(`[decode-worker] failed to decode sector '${msg.sectorName}':`, e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "precache": {
            try {
                post({ type: "precached", requestId: msg.requestId, result: await fillCache(() => engine.precacheSector(msg.sectorName, msg.settings), { cached: false, bytes: 0 }) });
            } catch (e) {
                console.error(`[decode-worker] failed to precache sector '${msg.sectorName}':`, e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "sectorPackages": {
            try {
                post({
                    type: "sectorPackagesListed",
                    requestId: msg.requestId,
                    packages: await decodeWithCache(msg.settings, settings => engine.getSectorPackages(msg.sectorName, settings, packages => ctx.postMessage({ type: "sectorPackagesReady", ready: { requestId: msg.requestId, packages } })))
                });
            } catch (error) {
                post({ type: "decodeError", requestId: msg.requestId, message: (error as Error).message });
            }
            break;
        }
        case "packageDependencies": {
            try {
                const packages = await decodeWithCache(msg.settings, settings => engine.getPackageDependencies(msg.path, settings, packages => ctx.postMessage({ type: "sectorPackagesReady", ready: { requestId: msg.requestId, packages } }), msg.names));
                post({ type: "sectorPackagesListed", requestId: msg.requestId, packages });
            } catch (error) {
                post({ type: "decodeError", requestId: msg.requestId, message: (error as Error).message });
            }
            break;
        }
        case "precachePackage": {
            try {
                await fillCache(() => engine.precachePackage(msg.path, msg.settings, false, msg.lockHeld));
                post({ type: "packagePrecached", requestId: msg.requestId });
            } catch (error) {
                post({ type: "decodeError", requestId: msg.requestId, message: (error as Error).message });
            }
            break;
        }
        case "free": {
            engine.freeSector(msg.sectorName);
            break;
        }
        case "decodeEnv": {
            try {
                const info = await decodeWithCache(msg.settings, settings => engine.decodeEnvConfig(settings));
                const transfer = engine.collectTransferables(info);

                post({ type: "envDecoded", requestId: msg.requestId, info }, transfer);
            } catch (e) {
                console.error("[decode-worker] failed to decode env config:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e) });
            }
            break;
        }
        case "precacheCharacters": {
            try {
                await fillCache(async () => {
                    await engine.precacheCharacters(msg.settings, [{ index: msg.charIndex, name: msg.name }]);
                    await engine.flushStoredAssets();
                });
                post({ type: "charactersPrecached", requestId: msg.requestId });
            } catch (e) {
                console.error("[decode-worker] failed to precache characters:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "precacheNpcBundle": {
            try {
                await fillCache(async () => {
                    await engine.precacheNpcBundle(msg.settings, msg.packageName);
                    await engine.flushStoredAssets();
                });
                post({ type: "npcBundlePrecached", requestId: msg.requestId });
            } catch (e) {
                console.error(`[decode-worker] failed to precache npc bundle '${msg.packageName}':`, e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "charGroups": {
            try {
                post({ type: "charGroupsDecoded", requestId: msg.requestId, groups: await decodeWithCache(msg.settings, settings => engine.decodeCharGroups(settings, msg.names)) });
            } catch (e) {
                console.error("[decode-worker] failed to decode character groups:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "decodeCharacter": {
            try {
                const buffer = await decodeWithCache(msg.settings, settings => engine.decodeCharacterBinary(settings, msg.charIndex, msg.faceVariant, msg.hairVariant, msg.hairColour, msg.armor, msg.includeAnimations, msg.equipment, msg.includeSoundsAndEffects));

                post({ type: "decoded", requestId: msg.requestId, buffer }, [buffer]);
            } catch (e) {
                console.error("[decode-worker] failed to decode character:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "decodeCharacterSoundsAndEffects": {
            try {
                const buffer = await decodeWithCache(msg.settings, settings => engine.decodeCharacterSoundsAndEffectsBinary(settings, msg.charIndex, msg.armor, msg.equipment));
                post({ type: "decoded", requestId: msg.requestId, buffer }, [buffer]);
            } catch (e) {
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error).message, stack: (e as Error).stack });
            }
            break;
        }
        case "decodeCharacterEquipment": {
            try {
                const buffer = await decodeWithCache(msg.settings, settings => engine.decodeCharacterEquipmentBinary(settings, msg.charIndex, msg.hairVariant, msg.equipment));

                post({ type: "decoded", requestId: msg.requestId, buffer }, [buffer]);
            } catch (e) {
                console.error("[decode-worker] failed to decode character equipment:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "decodeReducedModels": {
            try {
                const buffer = await decodeWithCache(msg.settings, settings => engine.decodeReducedModelsBinary(settings, msg.path));

                post({ type: "decoded", requestId: msg.requestId, buffer }, [buffer]);
            } catch (e) {
                console.error(`[decode-worker] failed to decode the reduced models of '${msg.path}':`, e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "resolveNpc": {
            try {
                post({ type: "npcResolved", requestId: msg.requestId, npc: await engine.resolveNpc(msg.selector, msg.settings) });
            } catch (e) {
                console.error(`[decode-worker] failed to resolve NPC '${msg.selector}':`, e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "listNpcs": {
            try {
                post({ type: "npcsListed", requestId: msg.requestId, npcs: await engine.listNpcs(msg.settings) });
            } catch (e) {
                console.error("[decode-worker] failed to list NPCs:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "decodeUITextures": {
            try {
                const textures = await decodeWithCache(msg.settings, settings => engine.decodeUITextures(settings, msg.paths, msg.useIntrinsicAlpha));

                post({ type: "uiTexturesDecoded", requestId: msg.requestId, textures }, textures.flatMap(texture => texture.frames));
            } catch (e) {
                console.error("[decode-worker] failed to decode UI textures:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "matineeScenes": {
            try {
                post({ type: "matineeScenesDecoded", requestId: msg.requestId, scenes: await engine.decodeMatineeScenes(msg.levelName) });
            } catch (e) {
                console.error(`[decode-worker] failed to decode matinee scenes of '${msg.levelName}':`, e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "gameStrings": {
            try {
                const strings = await engine.decodeGameStrings(msg.settings);
                const transfer = engine.collectTransferables(strings.zoneNameMasks);

                post({ type: "gameStringsDecoded", requestId: msg.requestId, strings }, transfer);
            } catch (e) {
                console.error("[decode-worker] failed to decode game strings:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "listPlayerSkills": {
            try {
                post({ type: "playerSkillsListed", requestId: msg.requestId, skills: await engine.listPlayerSkills(msg.includeAssetVariants) });
            } catch (e) {
                console.error("[decode-worker] failed to list player skills:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "decodeSkeletalMesh": {
            try {
                const library = await decodeWithCache(msg.settings, settings => engine.decodeSkeletalMeshTransfer(settings, msg.packageName, msg.meshName, msg.scriptClassPath, msg.texturePaths, msg.npcId, msg.includeAnimations, msg.equipment));

                post({ type: "decoded", requestId: msg.requestId, library });
            } catch (e) {
                console.error(`[decode-worker] failed to decode skeletal mesh '${msg.packageName}.${msg.meshName}':`, e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "decodeVehicle": {
            try {
                const buffer = await decodeWithCache(msg.settings, settings => engine.decodeVehicleBinary(settings));

                post({ type: "decoded", requestId: msg.requestId, buffer }, [buffer]);
            } catch (e) {
                console.error("[decode-worker] failed to decode vehicle:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error).message, stack: (e as Error).stack });
            }
            break;
        }
        case "decodeEffectTemplates": {
            try {
                const buffer = await decodeWithCache(msg.settings, settings => engine.decodeEffectTemplatesBinary(settings, msg.classPaths, msg.soundPaths, msg.scriptClassPaths, msg.requiredSounds, msg.staticMeshPaths));

                post({ type: "decoded", requestId: msg.requestId, buffer }, [buffer]);
            } catch (e) {
                console.error("[decode-worker] failed to decode effect templates:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "decodeItem": {
            try {
                const buffer = await decodeWithCache(msg.settings, settings => engine.decodeItemBinary(settings, msg.id));

                post({ type: "decoded", requestId: msg.requestId, buffer }, [buffer]);
            } catch (e) {
                console.error(`[decode-worker] failed to decode item '${msg.id}':`, e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error).message, stack: (e as Error).stack });
            }
            break;
        }
        case "decodeSkill": {
            try {
                const library = await decodeWithCache(msg.settings, settings => engine.decodeSkillTransfer(settings, msg.id, msg.level, msg.urgent, msg.record));

                post({ type: "decoded", requestId: msg.requestId, library });
            } catch (e) {
                console.error(`[decode-worker] failed to decode skill '${msg.id}:${msg.level}':`, e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "musicInfo": {
            try {
                post({ type: "musicInfoDecoded", requestId: msg.requestId, music: await engine.decodeMusicInfo() });
            } catch (e) {
                console.error("[decode-worker] failed to decode music info:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e) });
            }
            break;
        }
        case "clientConfig": {
            try {
                post({ type: "clientConfigDecoded", requestId: msg.requestId, config: await engine.decodeClientConfig(msg.settings) });
            } catch (e) {
                console.error("[decode-worker] failed to decode client config:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e) });
            }
            break;
        }
        case "scriptLocalization": {
            try {
                post({ type: "scriptLocalizationDecoded", requestId: msg.requestId, properties: await engine.decodeScriptLocalization(msg.scriptClassPath) });
            } catch (e) {
                console.error(`[decode-worker] failed to decode script localization '${msg.scriptClassPath}':`, e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e) });
            }
            break;
        }
        case "bigHeadScales": {
            try {
                post({ type: "bigHeadScalesDecoded", requestId: msg.requestId, scales: await engine.decodeBigHeadScales(msg.settings) });
            } catch (e) {
                console.error("[decode-worker] failed to decode big-head scales:", e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e), stack: (e as Error)?.stack });
            }
            break;
        }
        case "l2Text": {
            try {
                post({ type: "l2TextDecoded", requestId: msg.requestId, text: await engine.decodeL2Text(msg.name) });
            } catch (e) {
                console.error(`[decode-worker] failed to decode l2text '${msg.name}':`, e);
                post({ type: "decodeError", requestId: msg.requestId, message: (e as Error)?.message ?? String(e) });
            }
            break;
        }
    }
}

const arrMessages: MainToWorkerMessage_T[] = [];
let isProcessingMessages = false;

function isUrgentMessage(message: MainToWorkerMessage_T): boolean {
    return message.type === "decodeUITextures" || message.type === "decodeCharacterEquipment" || message.type === "decodeCharacter" || message.type === "decodeSkill" && message.urgent;
}

function queueMessage(message: MainToWorkerMessage_T): void {
    const index = isUrgentMessage(message) ? arrMessages.findIndex(entry => !isUrgentMessage(entry)) : -1;

    if (index < 0) arrMessages.push(message);
    else arrMessages.splice(index, 0, message);
}

function onMessage(event: MessageEvent<MainToWorkerMessage_T>) {
    const message = event.data;

    if (message.type === "memoryStats") {
        post({ type: "memoryStatsDecoded", requestId: message.requestId, stats: engine.getMemoryStats() });
        return;
    }
    if (message.type === "maintenance") {
        if (!isProcessingMessages && arrMessages.length === 0) void maintainPackages();
        return;
    }
    if (message.type === "promoteSkill") {
        const index = arrMessages.findIndex(entry => entry.type === "decodeSkill" && entry.requestId === message.requestId);

        if (index >= 0) {
            const skill = arrMessages.splice(index, 1)[0] as Extract<MainToWorkerMessage_T, { type: "decodeSkill" }>;
            skill.urgent = true;
            queueMessage(skill);
        }
        return;
    }
    if (message.type === "forgetSharedTextures") {
        engine.forgetSharedTextures(message.keys);
        return;
    }
    if (message.type === "forgetSharedSounds") {
        engine.forgetSharedSounds(message.keys);
        return;
    }
    if (message.type === "confirmSharedTextures") {
        engine.confirmSharedTextures(message.keys);
        return;
    }
    if (message.type === "confirmSharedScript") {
        engine.confirmSharedScript(message.keys);
        return;
    }
    queueMessage(message);
    void processMessages();
}

async function processMessages(): Promise<void> {
    if (isProcessingMessages || arrMessages.length === 0) return;

    isProcessingMessages = true;

    await withAssetSources(async () => {
        while (arrMessages.length > 0)
            await handleProfiledMessage(arrMessages.shift()!);
    });

    isProcessingMessages = false;
}

ctx.onmessage = onMessage;

async function maintainPackages(): Promise<void> {
    isProcessingMessages = true;
    try {
        await engine.flushStoredAssets();
        engine.releaseDecodePackages(0);
        await releaseAssetSources();
    } catch (error) {
        console.warn("[decode-worker] failed to clean up:", error);
    } finally {
        isProcessingMessages = false;
        void processMessages();
    }
}
