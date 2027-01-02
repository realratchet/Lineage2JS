import { clientDownloadUrl } from "./build-settings";
import { getClientStorageKey } from "./game-version";
import fetchAsset, { findCabinetHeader, findInstallCore, getAssetFiles, selectAssetFiles, selectHttpAssets, setServedAssets, type AssetFiles_T } from "./assets/asset-source";
import DecodeWorkerClient from "./assets/decode-worker/decode-worker-client";
import decodeIcon from "./assets/decoders/icon-decoder";
import type { HTMLViewportElement_T } from "./rendering/render-manager";

type SystemImport_T = { handle: FileSystemDirectoryHandle; files: AssetFiles_T; path: string; core: File; paths: Set<string>; };
type SystemCache_T = { path: string; coreSize: number; coreModified: number; files: AssetFiles_T; };

const directoryKey = getClientStorageKey("directory");
const systemKey = getClientStorageKey("system");

export function canRefreshSystem() {
    const files = getAssetFiles();
    return "showDirectoryPicker" in window && !!files && !findCabinetHeader(files);
}

function openHandleStore(mode: IDBTransactionMode) {
    return new Promise<IDBObjectStore>((resolve, reject) => {
        const request = indexedDB.open("asset-source", 1);

        request.onupgradeneeded = () => request.result.createObjectStore("handles");
        request.onsuccess = () => resolve(request.result.transaction("handles", mode).objectStore("handles"));
        request.onerror = () => reject(request.error);
    });
}

function awaitRequest<T>(request: IDBRequest<T>) {
    return new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function readDirectory(handle: any, path: string, files: AssetFiles_T): Promise<AssetFiles_T> {
    const entries: any[] = [];

    for await (const entry of handle.values()) entries.push(entry);

    await Promise.all(entries.map(async entry => {
        if (entry.kind === "directory") await readDirectory(entry, `${path}${entry.name}/`, files);
        else files.push([`${path}${entry.name}`, await entry.getFile()]);
    }));

    return files;
}

async function saveDirectory(handle: FileSystemDirectoryHandle, system?: SystemCache_T) {
    const store = await openHandleStore("readwrite");

    await new Promise<void>((resolve, reject) => {
        store.transaction.oncomplete = () => resolve();
        store.transaction.onabort = () => reject(store.transaction.error);
        store.put(handle, directoryKey);
        if (system) store.put(system, systemKey);
        else store.delete(systemKey);
    });
}

function hasSystemFiles(path: string, files: AssetFiles_T) {
    const names = files.filter(([key]) => key.startsWith(path)).map(([key]) => key.slice(path.length));
    return names.some(name => /^[^/]+\.ini$/i.test(name)) && names.some(name => /^[^/]+\.dll$/i.test(name));
}

async function selectDirectory(handle: FileSystemDirectoryHandle, cached?: SystemCache_T, refresh = false): Promise<SystemImport_T> {
    const files = await readDirectory(handle, `${handle.name}/`, []);

    if (!findCabinetHeader(files)) {
        const [marker, core] = findInstallCore(files);
        const path = marker.slice(0, -core.name.length);
        const paths = new Set(files.map(([key]) => key.toLowerCase()));
        const pending = { handle, files, path, core, paths };

        const compared = cached?.path === path && cached.coreSize === core.size && cached.coreModified === core.lastModified;

        if (refresh || (!compared && navigator.platform.startsWith("Win"))) return pending;

        const system = compared ? cached.files.filter(([key]) => !paths.has(key.toLowerCase())) : [];
        const merged = files.concat(system);
        if (!hasSystemFiles(path, merged)) return pending;

        try {
            await validateAssetFiles(merged);
        } catch (e) {
            if (e instanceof MissingSystemFile) return pending;
            throw e;
        }

        if (!compared) await saveDirectory(handle);
        return null;
    }

    await validateAssetFiles(files);
    await saveDirectory(handle);
    return null;
}

async function matchesCore(core: File, marker: File) {
    if (!marker || marker.size !== core.size || marker.lastModified !== core.lastModified) return false;

    const [a, b] = await Promise.all([core.arrayBuffer(), marker.arrayBuffer()]);
    const bytes = new Uint8Array(b);
    return new Uint8Array(a).every((value, i) => value === bytes[i]);
}

async function importSystem({ handle, files, path, core, paths }: SystemImport_T, selected: FileList) {
    const entries = Array.from(selected);
    const marker = entries.find(file => file.webkitRelativePath.toLowerCase() === "system/core.u");

    if (!await matchesCore(core, marker))
        throw new Error(`Choose the '${path}' folder from the same installation.`);

    const system: AssetFiles_T = [];

    for (const file of entries) {
        const key = path + file.webkitRelativePath.slice("system/".length);
        if (!/\.(ini|dll)$/i.test(key) || paths.has(key.toLowerCase())) continue;

        system.push([key, new File([await file.arrayBuffer()], file.name, { lastModified: file.lastModified })]);
    }

    const merged = files.concat(system);
    if (!hasSystemFiles(path, merged)) throw new Error(`Expected .ini and .dll files in '${path}'.`);

    await validateAssetFiles(merged);
    await saveDirectory(handle, { path, coreSize: core.size, coreModified: core.lastModified, files: system });
}

async function validateAssetFiles(files: AssetFiles_T): Promise<void> {
    await selectAssetFiles(files);

    const worker = new DecodeWorkerClient();

    try {
        await worker.ready;
        await updateAssetIcon();
    } finally {
        worker.terminate();
    }
}

export async function pickAssetSource(): Promise<void> {
    const servedResponse = await fetch("served-assets.json", { cache: "no-store" });

    if (servedResponse.ok) setServedAssets(await servedResponse.json());
    else if (servedResponse.status !== 404) throw new Error(`served-assets.json: ${servedResponse.statusText}`);

    const url = new URL(location.href);
    if (!url.searchParams.has("diskAssets")) {
        const response = await fetch("asset-list.json", { method: "HEAD" });
        await response.arrayBuffer();

        if (response.ok) {
            await selectHttpAssets();
            await updateAssetIcon();
            return;
        }
    }

    const hasDirectoryPicker = "showDirectoryPicker" in window;
    const store = hasDirectoryPicker ? await openHandleStore("readonly") : null;
    const [stored, systemCache] = store ? await Promise.all([awaitRequest(store.get(directoryKey)), awaitRequest(store.get(systemKey))]) : [];
    const refresh = url.searchParams.has("refreshSystem");

    if (refresh) {
        url.searchParams.delete("refreshSystem");
        history.replaceState(history.state, "", url);
    }

    let storedError = "";
    let pending: SystemImport_T = null;

    if (stored && await stored.queryPermission({ mode: "read" }) === "granted") {
        try {
            pending = await selectDirectory(stored, systemCache, refresh);
            if (!pending) return;
        } catch (e) {
            storedError = `Could not load game files from '${stored.name}': ${(e as Error).message}\nChoose another Lineage II client or installer folder.`;
        }
    }

    const viewport = document.querySelector("viewport") as HTMLViewportElement_T;

    const storageWarning = document.querySelector<HTMLElement>(".storage-warning");

    viewport.classList.add("asset-source");
    viewport.innerHTML = `<main><h1>Game files</h1><p>Select an installed Lineage II folder, or an InstallShield installer folder (data1.hdr, data1.cab, data2.cab, ...).</p>${hasDirectoryPicker ? "" : `<p class="browser-notice">This browser can't remember the folder between launches. On Brave enable <code>brave://flags/#file-system-access-api</code>, otherwise use Chrome, Edge, Opera or Vivaldi.</p>`}${storageWarning.hidden ? "" : storageWarning.outerHTML}<div>${stored ? `<button class="continue">Continue with ${stored.name}</button>` : ""}<button class="choose">Choose folder</button>${clientDownloadUrl ? `<a class="client-download" href="${clientDownloadUrl}">Client download</a>` : ""}</div><pre></pre></main>`;

    const errors = viewport.querySelector("pre");

    errors.textContent = storedError;

    await new Promise<void>(resolve => {
        const choose = viewport.querySelector<HTMLButtonElement>("button.choose");
        const input = document.createElement("input");
        const system = document.createElement("button");
        const notice = document.createElement("p");
        let selecting = false;

        input.type = "file";
        input.webkitdirectory = true;
        system.className = "choose-system";
        system.textContent = "Choose System folder";
        notice.className = "browser-notice";

        function showSystemPicker() {
            notice.textContent = `Select '${pending.path}' to save any .ini and .dll files your browser couldn't read from the game folder.`;
            choose.parentElement.before(notice);
            choose.parentElement.prepend(system);
            system.focus();
        }

        async function select(selectFiles: () => Promise<void | SystemImport_T>) {
            if (selecting) return;

            const controls = viewport.querySelectorAll("button");
            selecting = true;
            controls.forEach(control => control.disabled = true);
            errors.textContent = "";

            try {
                const result = await selectFiles();
                if (result) {
                    pending = result;
                    showSystemPicker();
                } else resolve();
            } catch (e) {
                if ((e as Error).name !== "AbortError")
                    errors.textContent = `Could not load the selected game files: ${(e as Error).message}`;
            } finally {
                selecting = false;
                controls.forEach(control => control.disabled = false);
            }
        }

        if (stored) viewport.querySelector<HTMLButtonElement>("button.continue").onclick = () => select(async () => {
            if (await stored.requestPermission({ mode: "read" }) !== "granted") throw new Error(`Read access to '${stored.name}' was denied.`);

            return await selectDirectory(stored, systemCache, refresh);
        });

        if (hasDirectoryPicker) choose.onclick = () => select(async () => selectDirectory(await (window as any).showDirectoryPicker({ id: getClientStorageKey("lineage2"), mode: "read" }), null, refresh));
        if (pending) showSystemPicker();

        input.onchange = () => select(() => pending ? importSystem(pending, input.files) : validateAssetFiles(Array.from(input.files, file => [file.webkitRelativePath, file])));
        (hasDirectoryPicker ? system : choose).onclick = () => {
            input.value = "";
            input.click();
        };
    });

    viewport.classList.remove("asset-source");
    viewport.innerHTML = "";
}

class MissingSystemFile extends Error {}

async function updateAssetIcon(): Promise<void> {
    const response = await fetchAsset("assets/system/Window.dll");

    if (response.status === 404) throw new MissingSystemFile(`Window.dll: ${response.statusText}`);
    if (!response.ok) throw new Error(`Window.dll: ${response.statusText}`);

    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const url = link.href;

    link.href = URL.createObjectURL(new Blob([decodeIcon(await response.arrayBuffer(), 128)], { type: "image/x-icon" }));
    if (url.startsWith("blob:")) URL.revokeObjectURL(url);
}

export default pickAssetSource;
