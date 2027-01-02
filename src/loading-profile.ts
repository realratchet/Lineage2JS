import { isPackageFile } from "@l2js/core/supported-extensions";

export type LoadingStep_T = "read" | "cache" | "convert" | "build" | "load" | "dependencies" | "lock";
export type LoadingPackage_T = { kind: LoadingStep_T, name: string };

type LoadingProfile_T = { name: string, worker: string, queued: number, started: number, finished: number, active: string, packages: LoadingPackage_T[], steps: Record<string, { ms: number, count: number }>, reported: boolean };

enum PackageStage_T { Fetching, Saving, Building, Loading, Preparing, Queued }
const packageStages: Record<Exclude<LoadingStep_T, "lock">, PackageStage_T> = { read: PackageStage_T.Fetching, cache: PackageStage_T.Saving, convert: PackageStage_T.Building, build: PackageStage_T.Building, load: PackageStage_T.Loading, dependencies: PackageStage_T.Preparing };
const displayOrder = [PackageStage_T.Fetching, PackageStage_T.Building, PackageStage_T.Saving, PackageStage_T.Loading, PackageStage_T.Preparing, PackageStage_T.Queued];

const active = new Map<number, LoadingProfile_T>();
const completed: LoadingProfile_T[] = [];
let nextId = 1;
let stepHandler: (id: number, kind: LoadingStep_T, name: string, start: number, elapsed: number) => void = null;
let nextStepId = 1;

function now(): number { return performance.timeOrigin + performance.now(); }
function finishEmptyStep(): void { }

export function startLoadingStep(kind: LoadingStep_T, name: string): () => void {
    if (!stepHandler) return finishEmptyStep;

    const handler = stepHandler, id = nextStepId++, start = now();

    handler(id, kind, name, start, -1);
    return function () { handler(id, kind, name, start, now() - start); };
}

export function setLoadingStepHandler(handler: typeof stepHandler): void { stepHandler = handler; }

export function beginLoadingProfile(name: string, worker: string): number {
    const id = nextId++;

    active.set(id, { name, worker, queued: now(), started: 0, finished: 0, active: "Queued", packages: [], steps: {}, reported: false });
    return id;
}

export function assignLoadingProfile(id: number, worker: string): void {
    const row = active.get(id);
    if (row) row.worker = worker;
}

export function updateLoadingProfile(id: number, started: number, detail: string, steps: LoadingProfile_T["steps"], packages: LoadingProfile_T["packages"] = []): void {
    const row = active.get(id);
    if (!row) return;

    row.started = started;
    row.active = detail;
    row.steps = steps;
    row.packages = packages;
}

export function finishLoadingProfile(id: number): void {
    const row = active.get(id);
    if (!row) return;

    row.finished = now();
    row.active = "Done";
    active.delete(id);
    completed.push(row);
    if (completed.length > 200) completed.shift();
}

export function getLoadingDetail(): string {
    const packages = new Map<string, PackageStage_T>();
    const counts = new Map<PackageStage_T, number>();

    for (const row of active.values()) {
        const path = row.name.match(/^precachePackage (.+)$/)?.[1];
        if (path) packages.set(path.replace(/^\/?assets\//i, "").toLowerCase(), PackageStage_T.Queued);
    }
    for (const row of active.values()) for (const step of row.packages) {
        if (step.kind === "lock" || !isPackageFile(step.name)) continue;
        const stage = packageStages[step.kind], path = step.name.replace(/^\/?assets\//i, "").toLowerCase();

        if (stage !== undefined && (!packages.has(path) || stage < packages.get(path))) packages.set(path, stage);
    }
    for (const stage of packages.values()) counts.set(stage, (counts.get(stage) || 0) + 1);

    return displayOrder.filter(stage => counts.has(stage)).map(stage => `${PackageStage_T[stage]} ${counts.get(stage)}`).join(", ");
}

function getLoadingLock(row: LoadingProfile_T): string {
    const locks = Object.entries(row.steps).filter(([kind]) => kind.startsWith("lock:")).sort((a, b) => b[1].ms - a[1].ms);
    if (!locks.length) return "";
    return `${locks[0][0].slice(5).replace(/^(package-conversion:)[^:]+:/, "$1")} (${(locks[0][1].ms / 1000).toFixed(2)}s)`;
}

export function printLoadingProfile(sinceLast: boolean = false): LoadingProfile_T[] {
    const rows = [...completed, ...active.values()];
    const visible = rows.filter(row => !sinceLast || !row.reported).sort((a, b) => (b.finished || now()) - b.queued - ((a.finished || now()) - a.queued));

    console.groupCollapsed(`[loading] ${visible.length} tasks · queue, work and phase timings`);
    console.table(visible.slice(0, 30).map(row => ({
        task: row.name,
        worker: row.worker,
        state: row.active,
        queue_s: row.started ? +((row.started - row.queued) / 1000).toFixed(2) : +((now() - row.queued) / 1000).toFixed(2),
        work_s: row.started ? +(((row.finished || now()) - row.started) / 1000).toFixed(2) : 0,
        dependencies_s: +((row.steps.dependencies?.ms || 0) / 1000).toFixed(2),
        read_s: +((row.steps.read?.ms || 0) / 1000).toFixed(2),
        convert_s: +((row.steps.convert?.ms || 0) / 1000).toFixed(2),
        cache_s: +((row.steps.cache?.ms || 0) / 1000).toFixed(2),
        lock_wait_s: +((row.steps.lock?.ms || 0) / 1000).toFixed(2),
        top_lock: getLoadingLock(row)
    })));
    console.log(`[loading] Phase times overlap; loadingProfile() returns the last 200 completed tasks and all pending tasks.`);
    console.groupEnd();

    for (const row of visible) if (row.finished) row.reported = true;
    return rows;
}

if (typeof document !== "undefined") (globalThis as any).loadingProfile = printLoadingProfile;
