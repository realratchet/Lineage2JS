import { serializeLibraryBlob, serializeLibraryParts, isSerializedLibrary, openLibraryFile, hydrateLibraryFile, type LibraryBytes_T, type SeekableLibrary_T } from "./library-serializer";
import type { LoadSettings_T } from "@l2js/engine/contracts/config";
import { openAssetCatalog, storeAssetCatalog } from "./asset-catalog";
import { restorePackageAssets } from "./package-cache";
import { getAssetSourceId } from "../asset-source";
import { getCacheAccess, getCachedFileAccess, touchCachedFile } from "../cache-access";
import requestWebLock from "../web-lock";
import { isStorageError, isStorageFull, reportStorageError } from "../storage-error";
import { startLoadingStep } from "../../loading-profile";
import { isFirefox } from "../../browser";
import { CACHE_TTL_MS, isCacheEnabled, getCacheVersion, hashSettings, getCacheDir, getCacheReader, removeCacheFile, writeCacheBytes } from "./cache-storage";

type CachedFile_T = { file: File, path: string, handle: FileSystemFileHandle };

let cacheCatalogDir: FileSystemDirectoryHandle = null;

function isAssetCatalog(sectorName: string): boolean {
    return ["npc_runtime", "npc_deco_effects", "skill_visuals", "skill_channeling", "effect_templates", "character_effects", "character_sounds", "character_equipment", "character_parts"].includes(sectorName);
}

function isMissingFile(error: any): boolean {
    return error instanceof DOMException && error.name === "NotFoundError" || error?.name === "NS_ERROR_FILE_NOT_FOUND"; // Firefox FileReaderSync
}

function cacheFileName(sectorName: string, settings: LoadSettings_T): string {
    return `${sectorName}.v${getCacheVersion(settings)}.${hashSettings(settings)}.bin`;
}

async function isExpired(file: File, path: string): Promise<boolean> {
    const cutoff = Date.now() - CACHE_TTL_MS;
    return file.lastModified < cutoff && (await getCachedFileAccess(path) ?? file.lastModified) < cutoff;
}

async function getCachedFile(sectorName: string, settings: LoadSettings_T): Promise<CachedFile_T | null> {
    if (!isCacheEnabled(settings)) return null;

    const catalog = isAssetCatalog(sectorName);

    try {
        const dir = catalog && cacheCatalogDir?.name === getAssetSourceId() ? cacheCatalogDir : await getCacheDir(false);
        const handle = await dir.getFileHandle(cacheFileName(sectorName, settings));
        const file = await handle.getFile();
        const path = `decode-cache/${dir.name}/${handle.name}`;

        if (catalog) cacheCatalogDir = dir;

        if (await isExpired(file, path) || !catalog && !isSerializedLibrary(await file.slice(0, 5).arrayBuffer())) {
            try { await removeCacheFile(dir, handle.name); } catch (e) { }
            return null;
        }

        return { file, path, handle };
    } catch (e) {
        if (catalog) cacheCatalogDir = null;
        if (!isMissingFile(e))
            console.warn(`[decode-cache] failed to inspect cached sector '${sectorName}', re-decoding:`, e);

        return null;
    }
}

export async function hasCachedLibrary(sectorName: string, settings: LoadSettings_T): Promise<boolean> {
    return (await getCachedFile(sectorName, settings)) !== null;
}

export async function loadCachedLibrary(sectorName: string, settings: LoadSettings_T): Promise<any | null> {
    const seekable = await openCachedLibrary(sectorName, settings);

    if (!seekable) return null;

    try {
        return await hydrateLibraryFile(seekable);
    } catch (e) {
        console.warn(`[decode-cache] failed to read cached sector '${sectorName}', re-decoding:`, e);
        return null;
    }
}

export async function openCachedLibrary(sectorName: string, settings: LoadSettings_T, preparePackageAsset: (value: any, name: string, uuid: string) => any = null): Promise<SeekableLibrary_T | null> {
    if (!isCacheEnabled(settings)) return null;

    return requestWebLock(cacheFileName(sectorName, settings), async () => {
        const cached = await getCachedFile(sectorName, settings);

        if (!cached) return null;
        const { file, path } = cached;
        let seekable: SeekableLibrary_T;

        try {
            seekable = isAssetCatalog(sectorName) ? await openAssetCatalog(file) : await openLibraryFile(file);
            if (!seekable) return null;
            seekable.readRanges = getCacheReader(file, cached.handle, file.name);
            seekable.packageBuffers = new Set();
            if (!await restorePackageAssets(seekable.library, settings, preparePackageAsset, seekable.packageBuffers)) return null;
        } catch (e) {
            if (isAssetCatalog(sectorName)) {
                try { await removeCacheFile(await getCacheDir(false), file.name); } catch { }
            }
            console.warn(`[decode-cache] failed to open cached sector '${sectorName}', re-decoding:`, e);
            return null;
        }
        await touchCachedFile(path);
        return seekable;
    });
}

export async function loadCachedLibraryBuffer(sectorName: string, settings: LoadSettings_T): Promise<ArrayBuffer | null> {
    return readCachedLibrary(sectorName, settings, file => file.arrayBuffer());
}

export async function readCachedLibrary<T>(sectorName: string, settings: LoadSettings_T, read: (file: File) => Promise<T>, touch: boolean = true): Promise<T | null> {
    if (!isCacheEnabled(settings)) return null;

    return requestWebLock(cacheFileName(sectorName, settings), async () => {
        const cached = await getCachedFile(sectorName, settings);

        if (!cached) return null;

        try {
            const result = await read(cached.file);
            if (touch && result != null) await touchCachedFile(cached.path);
            return result;
        } catch (error) {
            if (isStorageError(error) || error instanceof DOMException && error.name === "AbortError") return null;
            throw error;
        }
    }, { mode: "shared" });
}

export async function storeCachedLibraryDurable(sectorName: string, settings: LoadSettings_T, library: any, seekable: SeekableLibrary_T = null, shouldReplace: (cached: any) => boolean = null): Promise<number> {
    if (!isCacheEnabled(settings) || isStorageFull()) return 0;
    const finish = startLoadingStep("cache", sectorName);
    try {

        if (isAssetCatalog(sectorName)) {
            const name = cacheFileName(sectorName, settings);

            return await requestWebLock(name, async () => {
                for (let attempt = 0; ; attempt++) {
                    try {
                        const dir = await getCacheDir(true);
                        const handle = await dir.getFileHandle(name, { create: true });

                        return await storeAssetCatalog(handle, library.entries, seekable, library.replace);
                    } catch (error) {
                        if (attempt || !isMissingFile(error)) throw error;
                    }
                }
            });
        }

        return await requestWebLock(cacheFileName(sectorName, settings), async () => {
            const isCharacterBundle = /^character_\d+_/.test(sectorName);

            if (sectorName === "npc_npcs" || sectorName === "npc_monsters" || isCharacterBundle) {
                const entry = await getCachedFile(sectorName, settings);

                if (entry) {
                    if (!shouldReplace) return 0;

                    let cached: SeekableLibrary_T = null;
                    try { cached = await openLibraryFile(entry.file); }
                    catch (e) { console.warn(`[decode-cache] failed to read cached sector '${sectorName}', replacing:`, e); }
                    if (cached && !shouldReplace(cached.library)) return 0;
                }
            }

            // Chrome can produce an unreadable Blob when several workers assemble character bundles at login.
            const bytes = isFirefox || isCharacterBundle ? serializeLibraryParts(library, seekable) : serializeLibraryBlob(library, seekable);

            await writeCacheFile(cacheFileName(sectorName, settings), sectorName, bytes, seekable);

            return bytes instanceof Blob ? bytes.size : bytes.byteLength;
        });
    } catch (error) {
        reportStorageError(`[decode-cache] failed to store '${sectorName}'`, error);
        return 0;
    } finally {
        finish();
    }
}

export async function storeCachedLibraryBufferDurable(sectorName: string, settings: LoadSettings_T, buffer: ArrayBuffer): Promise<void> {
    if (!isCacheEnabled(settings)) return;

    await writeCacheFile(cacheFileName(sectorName, settings), sectorName, new Uint8Array(buffer));
}

async function writeFile(dir: FileSystemDirectoryHandle, name: string, bytes: Uint8Array | Blob | LibraryBytes_T): Promise<FileSystemFileHandle> {
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();

    try {
        await writeCacheBytes(writable, bytes);
        await writable.close();
    } catch (error) {
        try { await writable.abort(); } catch { }
        throw error;
    }

    return handle;
}

async function writeCacheFile(fileName: string, sectorName: string, bytes: Uint8Array | Blob | LibraryBytes_T, seekable: SeekableLibrary_T = null): Promise<void> {
    const dir = await getCacheDir(true);
    const temporaryName = `${fileName}.tmp`;

    if (!seekable) await writeFile(dir, fileName, bytes);
    else {
        try {
            const temporary = await writeFile(dir, temporaryName, bytes);

            if (typeof (temporary as any).move === "function") {
                await (temporary as any).move(fileName);
                return;
            }
            bytes = await temporary.getFile();
            await writeFile(dir, fileName, bytes);
            await dir.removeEntry(temporaryName);
        } catch (error) {
            try { await dir.removeEntry(temporaryName); } catch { }
            throw error;
        }
    }

    console.log(`[decode-cache] cached sector '${sectorName}' (${((bytes instanceof Blob ? bytes.size : bytes.byteLength) / 1024 / 1024).toFixed(1)} MB)`);
}

export async function sweepDecodeCache(settings: LoadSettings_T): Promise<void> {
    if (!isCacheEnabled(settings)) return;

    let dir: FileSystemDirectoryHandle;

    try {
        dir = await getCacheDir(false);
    } catch (e) {
        return; // no cache directory yet
    }

    const prefix = `decode-cache/${dir.name}/`;
    const cutoff = Date.now() - CACHE_TTL_MS;
    let access: Map<string, number>, removed = 0;

    for await (const [name, handle] of (dir as any).entries() as AsyncIterable<[string, FileSystemHandle]>) {
        if (handle.kind !== "file") continue;

        try {
            const file = await (handle as FileSystemFileHandle).getFile();

            if (file.lastModified >= cutoff) continue;
            if (!access) access = await getCacheAccess(prefix);
            if ((access.get(prefix + name) ?? file.lastModified) >= cutoff) continue;

            await requestWebLock(name, async lock => {
                if (!lock) return;
                const current = await (await dir.getFileHandle(name)).getFile();
                if (!await isExpired(current, prefix + name)) return;
                await removeCacheFile(dir, name);
                removed++;
            }, { ifAvailable: true });
        } catch (e) { } // unreadable entry - leave it alone
    }

    if (removed > 0)
        console.log(`[decode-cache] swept ${removed} cache entries`);
}
