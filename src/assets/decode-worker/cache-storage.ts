import { serializeLibraryBlob, serializeLibraryParts, openLibraryFile, type LibraryBytes_T, type LibraryReader_T } from "./library-serializer";
import type { LoadSettings_T } from "@l2js/engine/contracts/config";
import { getAssetSourceId } from "../asset-source";
import { touchCachedFile } from "../cache-access";
import { DECODE_CACHE_VERSION } from "../decode-version";
import requestWebLock from "../web-lock";
import { isStorageError, isStorageFull, reportStorageError } from "../storage-error";
import { startLoadingStep } from "../../loading-profile";
import { isFirefox } from "../../browser";

let cacheReady: Promise<void>;

const CACHE_TTL_DAYS = 7;
const WRITE_SIZE = 4 * 1024 * 1024;
export const CACHE_TTL_MS = CACHE_TTL_DAYS * 24 * 60 * 60 * 1000;

export function isCacheEnabled(settings: LoadSettings_T): boolean {
    return !!globalThis.isSecureContext && !!navigator.storage?.getDirectory && (settings.cache === false ? false : settings.cache?.enabled ?? true);
}

export function isPackageCacheEnabled(settings: LoadSettings_T): boolean {
    return isCacheEnabled(settings) && settings._packageCache !== false;
}

export function getCacheVersion(settings: LoadSettings_T): number {
    return settings.cache === false ? 0 : settings.cache?.version ?? 0;
}

export function hashSettings(settings: LoadSettings_T): string {
    const json = JSON.stringify({ ...settings, loadExtendedBoneInfluences: settings.loadExtendedBoneInfluences !== false, cache: undefined, textures: undefined, rgbaTextures: settings.rgbaTextures !== false, decodeWorkerPoolSize: undefined });
    let hash = 5381;

    for (let i = 0; i < json.length; i++)
        hash = ((hash * 33) ^ json.charCodeAt(i)) >>> 0;

    return hash.toString(16).padStart(8, "0");
}

export async function removeCacheFile(dir: FileSystemDirectoryHandle, name: string): Promise<void> {
    await dir.removeEntry(name);
    await touchCachedFile(`decode-cache/${dir.name}/${name}`, null);
}

async function removeOldEntries(dir: FileSystemDirectoryHandle, root: boolean): Promise<void> {
    for await (const entry of dir.values()) {
        const directory = entry.kind === "directory";
        const match = directory ? /^packages\.v(\d+)\.[\da-f]{8}$/.exec(entry.name) : /\.v(\d+)\.[\da-f]{8}(?:\.[a-z]\d+)*\.bin(?:\.tmp)?$/.exec(entry.name);

        if (match && Number(match[1]) !== DECODE_CACHE_VERSION) {
            if (directory || root) await dir.removeEntry(entry.name, { recursive: directory });
            else await removeCacheFile(dir, entry.name);
        } else if (root && directory && /^(?:http|files-[\da-f]+)(?:-|$)/.test(entry.name))
            await removeOldEntries(entry as FileSystemDirectoryHandle, false);
    }
}

async function checkCacheVersion(dir: FileSystemDirectoryHandle): Promise<void> {
    try {
        await requestWebLock("decode-cache-version", async () => {
            const marker = await dir.getFileHandle("version", { create: true });
            const version = String(DECODE_CACHE_VERSION);
            if (await (await marker.getFile()).text() === version) return;

            await removeOldEntries(dir, true);
            const writer = await marker.createWritable();
            await writer.write(version);
            await writer.close();
        });
    } catch (error) {
        if (!isStorageError(error)) cacheReady = null;
        reportStorageError("[decode-cache] failed to update the cache version", error);
    }
}

export async function getCacheDir(create: boolean): Promise<FileSystemDirectoryHandle> {
    const root = await navigator.storage.getDirectory();

    const dir = await root.getDirectoryHandle("decode-cache", { create });
    if (!cacheReady) cacheReady = checkCacheVersion(dir);
    await cacheReady;

    return dir.getDirectoryHandle(getAssetSourceId(), { create });
}

export async function writeCacheEntry(dir: FileSystemDirectoryHandle, name: string, bytes: Uint8Array | Blob | LibraryBytes_T): Promise<FileSystemFileHandle> {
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

async function writeCacheBytes(writable: FileSystemWritableFileStream, bytes: Uint8Array | Blob | LibraryBytes_T): Promise<void> {
    if ("parts" in bytes) {
        const buffer = new Uint8Array(Math.min(bytes.byteLength, WRITE_SIZE));
        let used = 0;

        for (const part of bytes.parts) {
            const size = part instanceof Blob ? part.size : part.byteLength;

            for (let offset = 0; offset < size;) {
                const length = Math.min(size - offset, buffer.length - used);
                const value = part instanceof Blob ? new Uint8Array(await part.slice(offset, offset + length).arrayBuffer()) : part.subarray(offset, offset + length);

                buffer.set(value, used);
                used += length;
                offset += length;
                if (used === buffer.length) {
                    await writable.write(buffer);
                    used = 0;
                }
            }
        }

        if (used) await writable.write(buffer.subarray(0, used));
        return;
    }

    if (bytes instanceof Blob && isFirefox) {
        for (let offset = 0; offset < bytes.size; offset += WRITE_SIZE)
            await writable.write(await bytes.slice(offset, offset + WRITE_SIZE).arrayBuffer());
        return;
    }

    await writable.write(bytes as FileSystemWriteChunkType);
}

function hashPackageSettings(settings: LoadSettings_T): string {
    return hashSettings({ cache: settings.cache, textures: "auto", rgbaTextures: false });
}

export async function getPackageCacheDir(settings: LoadSettings_T, create: boolean, path: string): Promise<FileSystemDirectoryHandle> {
    const dir = await getCacheDir(create);
    const packages = await dir.getDirectoryHandle(`packages.v${getCacheVersion(settings)}.${hashPackageSettings(settings)}`, { create });
    return packages.getDirectoryHandle(path.slice(path.lastIndexOf(".") + 1).toLowerCase(), { create });
}

function packageFileName(path: string): string {
    return path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, ".bin").toLowerCase();
}

export async function loadCachedPackage(path: string, settings: LoadSettings_T): Promise<any> {
    return readCachedPackage(path, settings, async (file, handle, lock) => {
        const cached = await openLibraryFile(file);
        cached.readRanges = getCacheReader(file, handle, lock);
        return cached;
    });
}

export function getCacheReader(file: File, handle: FileSystemFileHandle, lock: string): LibraryReader_T {
    if (isFirefox || !(handle as any).createSyncAccessHandle) return null;

    return consume => requestWebLock(lock, async () => {
        const current = await handle.getFile();
        if (current.size !== file.size || current.lastModified !== file.lastModified)
            throw new DOMException(`Cache file '${file.name}' changed while reading.`, "NotReadableError");

        let shared = false, access;
        try {
            access = await (handle as any).createSyncAccessHandle({ get mode() {
                shared = true;
                return "read-only";
            } });
        } catch (error) {
            if (error instanceof DOMException && error.name === "NoModificationAllowedError") return false;
            throw error;
        }

        try {
            if (!shared) return false;
            await consume((target, offset) => {
                let position = 0;
                while (position < target.length) {
                    const count = access.read(position ? target.subarray(position) : target, { at: offset + position });
                    if (!Number.isInteger(count) || count <= 0 || count > target.length - position) throw new Error(`Incomplete cache read from '${file.name}'.`);
                    position += count;
                }
            });
            return true;
        } finally {
            access.close();
        }
    }, { mode: "shared" });
}

export async function getCachedPackageFile(path: string, settings: LoadSettings_T): Promise<File | null> {
    return readCachedPackage(path, settings, file => file);
}

export async function getCachedPackageSource(path: string, settings: LoadSettings_T, cacheDirs: Map<string, Promise<FileSystemDirectoryHandle>>): Promise<{ file: File, readRanges: LibraryReader_T } | null> {
    return readCachedPackage(path, settings, (file, handle, lock) => ({ file, readRanges: getCacheReader(file, handle, lock) }), cacheDirs);
}

async function readCachedPackage(path: string, settings: LoadSettings_T, read: (file: File, handle: FileSystemFileHandle, lock: string) => any, cacheDirs: Map<string, Promise<FileSystemDirectoryHandle>> = null): Promise<any> {
    if (!isPackageCacheEnabled(settings)) return null;
    try {
        const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
        let pending = cacheDirs?.get(extension);
        if (!pending) {
            pending = getPackageCacheDir(settings, false, path);
            if (cacheDirs) cacheDirs.set(extension, pending);
        }
        const dir = await pending;
        const handle = await dir.getFileHandle(packageFileName(path));
        const lock = `package:${path}:${hashPackageSettings(settings)}`;
        return await requestWebLock(lock, async () => {
            const file = await handle.getFile();
            if (!file.size) return null;
            try {
                return await read(file, handle, lock);
            } catch (error) {
                console.warn(`[decode-cache] failed to read cached package '${path}', re-decoding:`, error);
                return null;
            }
        }, { mode: "shared" });
    } catch (error) {
        if (error instanceof DOMException && error.name === "NotFoundError") return null;
        reportStorageError(`[decode-cache] failed to open cached package '${path}'`, error);
        return null;
    }
}

export async function storeCachedPackage(path: string, settings: LoadSettings_T, data: any): Promise<void> {
    if (!isPackageCacheEnabled(settings) || isStorageFull()) return;
    const finish = startLoadingStep("cache", path);
    try {
        const sourcePixels = [];
        const entries: Record<string, any> = {};
        for (const [key, entry] of Object.entries(data.entries) as [string, any][]) {
            const source = entry.result?.source;
            if (!source) {
                entries[key] = entry;
                continue;
            }
            const pixelIndex = sourcePixels.length;
            const pixels = source.pixelIndex === undefined ? source : data.sourcePixels[source.pixelIndex];
            sourcePixels.push({ data: pixels.data, paletteRed: pixels.paletteRed });
            entries[key] = { ...entry, result: { ...entry.result, source: { ...source, data: null, paletteRed: null, pixelIndex } } };
        }
        const stored = { ...data, entries, sourcePixels };
        const bytes = isFirefox ? serializeLibraryParts(stored) : serializeLibraryBlob(stored);
        await requestWebLock(`package:${path}:${hashPackageSettings(settings)}`, async () => {
            const dir = await getPackageCacheDir(settings, true, path);
            const name = packageFileName(path);
            await writeCacheEntry(dir, name, bytes);
        });
    } catch (error) {
        reportStorageError(`[decode-cache] failed to store package '${path}'`, error);
    } finally {
        finish();
    }
}
