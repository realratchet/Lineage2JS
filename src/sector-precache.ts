import { preloadSectors } from "./build-settings";
import { setLoadingProgress, hideLoadingProgress, loadingTexts } from "./loading-progress";
import DecodeWorkerClient from "./assets/decode-worker/decode-worker-client";
import type { HTMLViewportElement_T } from "./rendering/render-manager";
import type { LoadSettings_T } from "@l2js/engine/contracts/config";
import fetchAsset from "./assets/asset-source";

type PrecacheView_T = {
    progress: HTMLProgressElement,
    summary: HTMLElement,
    detail: HTMLElement,
    errors: HTMLElement,
    cancel: HTMLButtonElement
};

function createView(): PrecacheView_T {
    const viewport = document.querySelector("viewport") as HTMLViewportElement_T;
    const viewerUrl = new URL(location.href);

    viewerUrl.searchParams.delete("precacheSectors");
    viewport.classList.add("sector-precache");
    viewport.innerHTML = `<main><h1>Sector cache</h1><p class="precache-summary">Preparing workers...</p><progress value="0" max="1"></progress><p class="precache-detail"></p><pre></pre><div><button type="button">Cancel</button><a>Open viewer</a></div></main>`;
    (viewport.querySelector("a") as HTMLAnchorElement).href = viewerUrl.href;

    return {
        progress: viewport.querySelector("progress"),
        summary: viewport.querySelector(".precache-summary"),
        detail: viewport.querySelector(".precache-detail"),
        errors: viewport.querySelector("pre"),
        cancel: viewport.querySelector("button")
    };
}

function formatDuration(ms: number): string {
    const seconds = Math.round(ms / 1000);
    const minutes = Math.floor(seconds / 60);

    return minutes > 0 ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}

function formatBytes(bytes: number): string {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

type PrecacheProgress_T = { total: number, built: number, cached: number, failures: string[], startTime: number };

function updateProgress(view: PrecacheView_T, progress: PrecacheProgress_T, sector?: string): void {
    const completed = progress.built + progress.cached + progress.failures.length;
    const duration = formatDuration(performance.now() - progress.startTime);
    view.progress.value = completed;
    view.summary.textContent = `${completed} / ${progress.total} · ${progress.built} built · ${progress.cached} cached · ${progress.failures.length} failed`;
    view.detail.textContent = sector ? `Processing ${sector} · ${duration}` : duration;
}

async function buildSectorCache(view: PrecacheView_T, loadSettings: LoadSettings_T): Promise<void> {
    const assetList = await (await fetchAsset("asset-list.json")).json();
    const sectors = Object.keys(assetList.supported)
        .filter(path => /^maps\/\d+_\d+\.unr$/.test(path))
        .map(path => path.slice("maps/".length, -".unr".length))
        .sort();
    const progress: PrecacheProgress_T = { total: sectors.length, built: 0, cached: 0, failures: [], startTime: performance.now() };
    let cursor = 0;
    let writtenBytes = 0;
    let cancelled = false;
    let client: DecodeWorkerClient = null;

    view.progress.max = sectors.length;
    view.cancel.onclick = () => {
        cancelled = true;
        view.cancel.disabled = true;
        view.cancel.textContent = "Stopping...";
    };

    updateProgress(view, progress);

    try {
        while (!cancelled && cursor < sectors.length) {
            const sector = sectors[cursor++];
            let keepWorker = false;

            updateProgress(view, progress, sector);

            try {
                if (!client) {
                    client = new DecodeWorkerClient(1);
                    await client.ready;
                }
                const result = await client.precacheSector(sector, loadSettings);

                if (result.cached) {
                    progress.cached++;
                    keepWorker = true;
                } else {
                    progress.built++;
                    writtenBytes += result.bytes;
                }
            } catch (e) {
                const message = `${sector}: ${(e as Error).message ?? String(e)}`;

                progress.failures.push(message);
                view.errors.textContent = progress.failures.join("\n");
            }

            if (!keepWorker && client) {
                client.terminate();
                client = null;
            }

            updateProgress(view, progress);
        }
    } finally {
        if (client) client.terminate();
    }

    const duration = formatDuration(performance.now() - progress.startTime);

    view.cancel.disabled = true;
    view.cancel.textContent = cancelled ? "Canceled" : "Complete";
    view.detail.textContent = `${duration} · ${formatBytes(writtenBytes)} written this run`;
    document.title = cancelled ? "Sector cache canceled" : "Sector cache complete";
}

export async function runSectorPrecache(loadSettings: LoadSettings_T): Promise<void> {
    const view = createView();

    try {
        await buildSectorCache(view, loadSettings);
    } catch (e) {
        view.summary.textContent = `Sector cache failed: ${(e as Error).message ?? String(e)}`;
        view.cancel.disabled = true;
        document.title = "Sector cache failed";
        console.error("[decode-cache] sector precache failed:", e);
    }
}

export async function preloadStartupSectors(loadSettings: LoadSettings_T): Promise<void> {
    if (!preloadSectors.length) return;

    const assetList = await (await fetchAsset("asset-list.json")).json();
    const sectors = preloadSectors.filter(sector => `maps/${sector.toLowerCase()}.unr` in assetList.supported);
    const missing = preloadSectors.filter(sector => !sectors.includes(sector));

    if (missing.length) console.log(`[preload] Maps absent from selected client: ${missing.join(", ")}`);

    for (let i = 0; i < sectors.length; i++) {
        const worker = new DecodeWorkerClient(1);

        try {
            setLoadingProgress(i / sectors.length, loadingTexts.sector(sectors[i], "preparing", i, sectors.length), true);
            await worker.ready;
            const result = await worker.precacheSector(sectors[i], loadSettings);

            setLoadingProgress((i + 1) / sectors.length, loadingTexts.sector(sectors[i], result.cached ? "loaded" : "built", i + 1, sectors.length), true);
        } finally {
            worker.terminate();
        }
    }

    hideLoadingProgress();
}

export default runSectorPrecache;
