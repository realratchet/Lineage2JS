import { cyrb53 } from "./unreal/utils/hash-cyrb";
import InstallShieldCabinet from "./install-shield-cabinet";
import type CabinetFileReader from "./cabinet-file-reader";
import { startLoadingStep } from "../loading-profile";
import { modulo111, modulo121 } from "@l2js/core/crypto/keys/modulo";
import { ASSET_EXTENSIONS, isPackageFile } from "@l2js/core/supported-extensions";
import gameVersion, { clientVersion, corePackageVersion, getClientStorageKey, getGameVersionName, parseGameVersion } from "../game-version";

export type AssetFiles_T = [string, File][];
export type ClientVersion_T = typeof clientVersion;
export type ServedAssets_T = { files: Record<string, string>; version: string; clientVersion?: ClientVersion_T; fallbacks?: string[]; };

type AssetEntry_T = { path: string; file?: File; cacheSource?: boolean; read(): Promise<Blob | Uint8Array>; open?(): Promise<CabinetFileReader>; };
export type AssetList_T = { supported: Record<string, string>; unsupported: string[]; };

const ASSET_PATH = /^(?:\.\/|\/)?assets\//i;
const httpSourceId = getClientStorageKey("http");

let assetFiles: AssetFiles_T = null;
let assetSourceId = httpSourceId;
let assetIndex: Map<string, AssetEntry_T> = null;
let servedAssets: ServedAssets_T = { files: Object.create(null), version: "", clientVersion };
let servedFallbacks = new Set<string>();
let openExternalAssetFile: (path: string) => Promise<File | null> = null;
let httpAssetList: Promise<AssetList_T> = null;
let httpAssetPaths: Promise<Map<string, string>> = null;

async function openCabinet(files: AssetFiles_T, header: [string, File], sourceId: string) {
    const dir = header[0].slice(0, header[0].length - "data1.hdr".length).toLowerCase();
    const volumes = new Map<number, Blob>();

    for (const [path, file] of files) {
        const match = path.toLowerCase().match(/^(.*)data(\d+)\.cab$/);

        if (match && match[1] === dir) volumes.set(Number(match[2]), file);
    }

    const cabinet = await InstallShieldCabinet.open(header[1], volumes);
    let cacheSource = true;

    if (globalThis.isSecureContext && navigator.storage?.estimate) {
        const { quota, usage } = await navigator.storage.estimate();
        const size = cabinet.files.reduce((sum, file) => isPackageFile(file.path) ? sum + file.expandedSize : sum, 0);

        if (quota - usage < size) cacheSource = false;
    }

    return cabinet.files.map(file => ({
        path: file.path,
        cacheSource,
        read: () => cabinet.extract(file, isPackageFile(file.path) ? `${sourceId}/v1-${file.index}` : null),
        open: () => cabinet.openFile(file, `${sourceId}/v1-${file.index}`)
    }));
}

export function findInstallCore(files: AssetFiles_T) {
    const marker = files.find(([path]) => /(^|\/)system\/core\.u$/i.test(path));

    if (!marker) throw new Error(`Selected folder has neither a System/Core.u nor an InstallShield data1.hdr.`);

    return marker;
}

function indexInstall(files: AssetFiles_T) {
    const marker = findInstallCore(files);
    const root = marker[0].length - "system/core.u".length;

    return files
        .filter(([path]) => path.slice(0, root) === marker[0].slice(0, root))
        .map(([path, file]) => ({ path: path.slice(root), file, read: async () => file }));
}

export function findCabinetHeader(files: AssetFiles_T) {
    return files.find(([path]) => /(^|\/)data1\.hdr$/i.test(path));
}

async function buildIndex(files: AssetFiles_T, sourceId: string) {
    const header = findCabinetHeader(files);
    const entries = header ? await openCabinet(files, header, sourceId) : indexInstall(files);

    return new Map(entries.map(entry => [entry.path.toLowerCase(), entry]));
}

function getServedPath(key: string) {
    if (servedFallbacks.has(key) && assetIndex?.has(key)) return undefined;
    return servedAssets.files[key];
}

function createAssetList(index: Map<string, AssetEntry_T>): AssetList_T {
    const assetList = { supported: {} as Record<string, string>, unsupported: new Array<string>() };

    const paths = new Map(Array.from(index.values(), entry => [entry.path.toLowerCase(), entry.path]));

    for (const [key, path] of Object.entries(servedAssets.files))
        if (getServedPath(key)) paths.set(key, path);

    for (const path of paths.values()) {
        const ext = path.slice(path.lastIndexOf(".") + 1).toUpperCase();

        if (ASSET_EXTENSIONS.includes(ext)) assetList.supported[path.toLowerCase()] = path;
        else assetList.unsupported.push(path);
    }

    return assetList;
}

export function getAssetFiles() { return assetFiles; }
export function shouldCacheAssetSource(path: string) { return assetIndex?.get(path.replace(ASSET_PATH, "").toLowerCase())?.cacheSource !== false; }
export function getClientVersion(): ClientVersion_T { return clientVersion; }
export function getAssetFile(path: string) { return isServedAsset(path) ? null : assetIndex?.get(path.replace(ASSET_PATH, "").toLowerCase())?.file ?? null; }

function getHttpAssetList(): Promise<AssetList_T> {
    if (!httpAssetList) httpAssetList = (async () => {
        const response = await fetch("asset-list.json");
        if (!response.ok) throw new Error(`asset-list.json: ${response.statusText}`);
        return response.json();
    })();

    return httpAssetList;
}

function getHttpAssetPaths(): Promise<Map<string, string>> {
    if (!httpAssetPaths) httpAssetPaths = (async () => {
        const list = await getHttpAssetList();
        return new Map([...Object.entries(list.supported), ...list.unsupported.map(path => [path.toLowerCase(), path] as [string, string])]);
    })();

    return httpAssetPaths;
}

export async function hasAssetPath(path: string): Promise<boolean> {
    const key = path.replace(ASSET_PATH, "").toLowerCase();
    if (getServedPath(key)) return true;
    if (assetIndex) return assetIndex.has(key);

    return (await getHttpAssetPaths()).has(key);
}

export function setAssetFileProvider(open: (path: string) => Promise<File | null>) { openExternalAssetFile = open; }
export function openAssetFile(path: string) { return assetFiles || !openExternalAssetFile ? null : openExternalAssetFile(path); }
export async function openAssetReader(path: string) { return isServedAsset(path) ? null : assetIndex?.get(path.replace(ASSET_PATH, "").toLowerCase())?.open?.() ?? null; }
export function getRawAssetSourceId() { return assetFiles ? assetSourceId : getAssetSourceId(); }
export function getAssetSourceId() {
    return servedAssets.version ? `${assetSourceId}-${servedAssets.version}` : assetSourceId;
}
export function getServedAssets() { return servedAssets; }
export function setServedAssets(assets: ServedAssets_T) {
    if (!assets || typeof assets.version !== "string" || !assets.files || typeof assets.files !== "object" || Array.isArray(assets.files))
        throw new Error(`Invalid served asset manifest.`);
    const version = parseGameVersion(assets.clientVersion ?? "c4");
    if (version !== gameVersion) throw new Error(`Served assets are from the '${getGameVersionName(version)}' client, but this build is for '${clientVersion}'.`);

    for (const [key, path] of Object.entries(assets.files))
        if (typeof path !== "string" || key !== path.toLowerCase() || path.startsWith("/") || path.includes("\\") || path.split("/").some(part => !part || part === "." || part === ".."))
            throw new Error(`Invalid served asset path '${path}'.`);

    const fallbacks = assets.fallbacks === undefined ? [] : assets.fallbacks;
    if (!Array.isArray(fallbacks) || fallbacks.some(key => typeof key !== "string" || !Object.prototype.hasOwnProperty.call(assets.files, key)))
        throw new Error(`Invalid served asset fallbacks.`);

    servedAssets = { files: Object.assign(Object.create(null), assets.files), version: assets.version, clientVersion, fallbacks: fallbacks.slice() };
    servedFallbacks = new Set(fallbacks);
}
export function isServedAsset(path: string) { return !!getServedPath(path.replace(ASSET_PATH, "").toLowerCase()); }
export function isServedAssetFallback(path: string) {
    const key = path.replace(ASSET_PATH, "").toLowerCase();
    return servedFallbacks.has(key) && !!getServedPath(key);
}

async function checkCoreVersion(data: Blob | Uint8Array): Promise<void> {
    const bytes = data instanceof Blob ? new Uint8Array(await data.slice(0, 36).arrayBuffer()) : data.subarray(0, 36);
    if (bytes.length !== 36) throw new Error(`Truncated Core.u header.`);

    let header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    if (header.getUint32(0, true) === 0x0069004c) {
        const version = new TextDecoder("utf-16le").decode(bytes.subarray(22, 28));
        const key = version === "111" ? modulo111 : version === "121" ? bytes[28] ^ modulo121 : null;
        if (key === null) throw new Error(`Unsupported Core.u encoding '${version}'.`);

        const decoded = bytes.slice(28, 36);
        for (let i = 0; i < decoded.length; i++) decoded[i] ^= key;
        header = new DataView(decoded.buffer);
    }

    if (header.getUint32(0, true) !== 0x9e2a83c1) throw new Error(`Invalid Core.u signature.`);

    if (header.getUint32(4, true) !== corePackageVersion)
        throw new Error(`Expected ${clientVersion.toUpperCase()} Core.u, got package version ${header.getUint16(4, true)}:${header.getUint16(6, true)}.`);
}

async function fetchCoreHeader(core: string): Promise<Uint8Array> {
    const response = await fetch(`assets/${core.split("/").map(encodeURIComponent).join("/")}`, { headers: { Range: "bytes=0-35" } });
    if (!response.ok) throw new Error(`${core}: ${response.statusText}`);

    return new Uint8Array(await response.arrayBuffer());
}

export async function selectHttpAssets(): Promise<void> {
    const list = await getHttpAssetList();
    const core = list.supported["system/core.u"];

    if (!core || !list.supported["system/engine.u"]) throw new Error(`HTTP assets are missing System/Core.u or System/Engine.u.`);

    await checkCoreVersion(await fetchCoreHeader(core));

    assetFiles = null;
    assetIndex = null;
    assetSourceId = httpSourceId;
}

export async function selectAssetFiles(files: AssetFiles_T): Promise<void> {
    const sources = files.map(([path, file]) => ({ path, size: file.size, modified: file.lastModified })).sort((a, b) => a.path.localeCompare(b.path));
    const sourceId = getClientStorageKey(`files-${cyrb53(JSON.stringify(sources)).toString(16)}`);
    const index = await buildIndex(files, sourceId);
    const missing = ["system/core.u", "system/engine.u"].filter(path => !index.has(path) && !servedAssets.files[path]);

    if (missing.length) throw new Error(`Missing required client files: ${missing.join(", ")}. Select a complete Lineage II client or installer folder.`);

    const core = index.get("system/core.u");
    await checkCoreVersion(core ? await core.read() : await fetchCoreHeader(servedAssets.files["system/core.u"]));

    assetIndex = index;
    assetFiles = files;
    assetSourceId = sourceId;
}

export async function loadAssetList(): Promise<AssetList_T> {
    if (isServedAsset("asset-list.json")) return (await fetchAsset("asset-list.json")).json();

    return assetIndex ? createAssetList(assetIndex) : getHttpAssetList();
}

export async function fetchAsset(path: string): Promise<Response> {
    const key = path.replace(ASSET_PATH, "").toLowerCase(), servedPath = getServedPath(key);

    if (servedPath) {
        let response: Response;

        try { response = await fetch(`assets/${servedPath.split("/").map(encodeURIComponent).join("/")}`); }
        catch (e) {
            if (!(e instanceof TypeError)) throw e;
            if (!assetFiles) throw e;
        }

        if (response && (response.ok || (response.status !== 404 && response.status !== 410))) return response;
    }

    if (!assetFiles) {
        if (path === "asset-list.json") return new Response(JSON.stringify(await getHttpAssetList()));
        if (ASSET_PATH.test(path)) {
            const actual = (await getHttpAssetPaths()).get(key);
            return actual ? fetch(`assets/${actual.split("/").map(encodeURIComponent).join("/")}`) : new Response(null, { status: 404, statusText: "Not Found" });
        }
        return fetch(path);
    }

    if (path === "asset-list.json") return new Response(JSON.stringify(createAssetList(assetIndex)));

    const entry = assetIndex.get(key);

    if (!entry) return new Response(null, { status: 404, statusText: "Not Found" });

    const startTime = performance.now();
    const finish = startLoadingStep("read", entry.path);
    let data: Blob | Uint8Array;

    try {
        data = await entry.read();
    } finally {
        finish();
    }
    const size = data instanceof Blob ? data.size : data.byteLength;

    console.log(`[asset-source] ${entry.path} (${(size / 1024).toFixed(1)} kB, ${(performance.now() - startTime).toFixed(0)} ms)`);

    if (data instanceof Blob) return new Response(data);

    return new Response(new ReadableStream({
        start(controller) {
            controller.enqueue(data);
            controller.close();
        }
    }));
}

export default fetchAsset;
