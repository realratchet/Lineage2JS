import { clientDownloadUrl } from "./build-settings";
import fetchAsset, { findCabinetHeader, findInstallCore, getServedAssets, selectAssetFiles, setServedAssets, type AssetFiles_T } from "./assets/asset-source";
import DecodeWorkerClient from "./assets/decode-worker/decode-worker-client";
import decodeIcon from "./assets/decoders/icon-decoder";
import type { HTMLViewportElement_T } from "./rendering/render-manager";

type SystemImport_T = { handle: FileSystemDirectoryHandle; files: AssetFiles_T; path: string; core: File; missing: string[]; };
type SystemCache_T = { coreSize: number; coreModified: number; files: AssetFiles_T; };

const systemFiles = ["l2.ini", "user.ini", "ttfontinfo.ini", "localization.ini", "Window.dll", "NWindow.dll"];
let usingSystemCache = false;

export function isUsingSystemCache() { return usingSystemCache; }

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
        store.put(handle, "directory");
        if (system) store.put(system, "system");
        else store.delete("system");
    });
}

async function selectDirectory(handle: FileSystemDirectoryHandle, cached?: SystemCache_T): Promise<SystemImport_T> {
    const files = await readDirectory(handle, `${handle.name}/`, []);

    if (!findCabinetHeader(files)) {
        const [marker, core] = findInstallCore(files);
        const path = marker.slice(0, -core.name.length);
        const paths = new Set(files.map(([key]) => key.toLowerCase()));
        const served = getServedAssets().files;
        const missing = systemFiles.filter(name => !paths.has((path + name).toLowerCase()) && !served["system/" + name.toLowerCase()]);

        if (missing.length) {
            const pending = { handle, files, path, core, missing };
            if (cached?.coreSize !== core.size || cached.coreModified !== core.lastModified) return pending;

            const system = missing.map(name => cached.files.find(([key]) => key.startsWith(path) && key.slice(path.length).toLowerCase() === name.toLowerCase()));
            if (system.some(entry => !entry)) return pending;

            await validateAssetFiles(files.concat(system));
            usingSystemCache = true;
            return null;
        }
    }

    await validateAssetFiles(files);
    await saveDirectory(handle);
    return null;
}

async function importSystem({ handle, files, path, core, missing }: SystemImport_T, selected: FileList) {
    const entries = new Map(Array.from(selected, file => [file.webkitRelativePath.toLowerCase(), file]));
    const marker = entries.get("system/core.u");

    if (!marker || marker.size !== core.size || marker.lastModified !== core.lastModified)
        throw new Error(`Choose the '${path}' folder from the same installation.`);

    const system: AssetFiles_T = [];

    for (const name of missing) {
        const file = entries.get("system/" + name.toLowerCase());
        if (!file || !file.size) throw new Error(`Missing or empty file '${path}${name}'.`);

        system.push([path + file.name, new File([await file.arrayBuffer()], file.name, { lastModified: file.lastModified })]);
    }

    await validateAssetFiles(files.concat(system));
    await saveDirectory(handle, { coreSize: core.size, coreModified: core.lastModified, files: system });
    usingSystemCache = true;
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
    if (!url.searchParams.has("diskAssets") && (await fetch("asset-list.json", { method: "HEAD" })).ok) {
        await updateAssetIcon();
        return;
    }

    const hasDirectoryPicker = "showDirectoryPicker" in window;
    const store = hasDirectoryPicker ? await openHandleStore("readonly") : null;
    const [stored, systemCache] = store ? await Promise.all([awaitRequest(store.get("directory")), awaitRequest(store.get("system"))]) : [];
    const refresh = url.searchParams.has("refreshSystem");
    const cached = refresh ? null : systemCache;

    if (refresh) {
        url.searchParams.delete("refreshSystem");
        history.replaceState(history.state, "", url);
    }

    let storedError = "";
    let pending: SystemImport_T = null;

    if (stored && await stored.queryPermission({ mode: "read" }) === "granted") {
        try {
            pending = await selectDirectory(stored, cached);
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
            notice.textContent = `Your browser couldn't read ${pending.missing.join(", ")}. Select '${pending.path}' once to save these files in this browser.`;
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

            return await selectDirectory(stored, cached);
        });

        if (hasDirectoryPicker) choose.onclick = () => select(async () => selectDirectory(await (window as any).showDirectoryPicker({ id: "lineage2", mode: "read" })));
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

async function updateAssetIcon(): Promise<void> {
    const response = await fetchAsset("assets/system/Window.dll");

    if (!response.ok) throw new Error(`Window.dll: ${response.statusText}`);

    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const url = link.href;

    link.href = URL.createObjectURL(new Blob([decodeIcon(await response.arrayBuffer(), 128)], { type: "image/x-icon" }));
    if (url.startsWith("blob:")) URL.revokeObjectURL(url);
}

export default pickAssetSource;
