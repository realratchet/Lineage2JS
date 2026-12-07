import { clientDownloadUrl } from "./build-settings";
import fetchAsset, { selectAssetFiles, setServedAssets, type AssetFiles_T } from "./assets/asset-source";
import DecodeWorkerClient from "./assets/decode-worker/decode-worker-client";
import decodeIcon from "./assets/decoders/icon-decoder";
import type { HTMLViewportElement_T } from "./rendering/render-manager";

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

async function selectDirectory(handle: any) {
    await validateAssetFiles(await readDirectory(handle, `${handle.name}/`, []));
    await awaitRequest((await openHandleStore("readwrite")).put(handle, "directory"));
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

    if (!new URLSearchParams(location.search).has("diskAssets") && (await fetch("asset-list.json", { method: "HEAD" })).ok) {
        await updateAssetIcon();
        return;
    }

    const hasDirectoryPicker = "showDirectoryPicker" in window;
    const stored = hasDirectoryPicker ? await awaitRequest((await openHandleStore("readonly")).get("directory")) : undefined;

    let storedError = "";

    if (stored && await stored.queryPermission({ mode: "read" }) === "granted") {
        try {
            await selectDirectory(stored);
            return;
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
        const controls = viewport.querySelectorAll("button");
        const choose = viewport.querySelector<HTMLButtonElement>("button.choose");
        let selecting = false;

        async function select(selectFiles: () => Promise<void>) {
            if (selecting) return;

            selecting = true;
            controls.forEach(control => control.disabled = true);
            errors.textContent = "";

            try {
                await selectFiles();
                resolve();
            } catch (e) {
                if ((e as Error).name !== "AbortError")
                    errors.textContent = `Could not load the selected game files: ${(e as Error).message}\nChoose another Lineage II client or installer folder.`;
            } finally {
                selecting = false;
                controls.forEach(control => control.disabled = false);
            }
        }

        if (stored) viewport.querySelector<HTMLButtonElement>("button.continue").onclick = () => select(async () => {
            if (await stored.requestPermission({ mode: "read" }) !== "granted") throw new Error(`Read access to '${stored.name}' was denied.`);

            await selectDirectory(stored);
        });

        if (hasDirectoryPicker) choose.onclick = () => select(async () => selectDirectory(await (window as any).showDirectoryPicker({ id: "lineage2", mode: "read" })));
        else {
            const input = document.createElement("input");

            input.type = "file";
            input.webkitdirectory = true;
            input.onchange = () => select(() => validateAssetFiles(Array.from(input.files, file => [file.webkitRelativePath, file])));
            choose.onclick = () => {
                input.value = "";
                input.click();
            };
        }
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
