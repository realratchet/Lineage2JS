import { reportStorageError } from "./storage-error";

let cacheDatabase: Promise<IDBDatabase> = null;

function getCacheDatabase(): Promise<IDBDatabase> {
    if (cacheDatabase) return cacheDatabase;

    const request = indexedDB.open("asset-cache-access", 1);
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
        request.onupgradeneeded = () => request.result.createObjectStore("files");
        request.onerror = () => {
            invalidate();
            reject(request.error);
        };
        request.onsuccess = () => {
            const database = request.result;

            database.onclose = invalidate;
            database.onversionchange = () => {
                database.close();
                invalidate();
            };
            resolve(database);
        };
    });

    function invalidate() {
        if (cacheDatabase === opening) cacheDatabase = null;
    }

    return cacheDatabase = opening;
}

async function openCacheTransaction(mode: IDBTransactionMode = "readonly"): Promise<IDBTransaction> {
    const opening = getCacheDatabase();
    const database = await opening;

    try {
        return database.transaction("files", mode);
    } catch (error) {
        if (!(error instanceof DOMException) || error.name !== "InvalidStateError") throw error;

        if (cacheDatabase === opening) cacheDatabase = null;
        return (await getCacheDatabase()).transaction("files", mode);
    }
}

export async function getCachedFileAccess(path: string): Promise<number | undefined> {
    const transaction = await openCacheTransaction();
    return new Promise((resolve, reject) => {
        const request = transaction.objectStore("files").get(path);
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(transaction.error);
    });
}

export async function touchCachedFile(path: string, touched: number = Date.now()): Promise<void> {
    try {
        const transaction = await openCacheTransaction("readwrite");

        await new Promise<void>((resolve, reject) => {
            const store = transaction.objectStore("files");

            if (touched === null) store.delete(path);
            else store.put(touched, path);
            transaction.oncomplete = () => resolve();
            transaction.onabort = () => reject(transaction.error);
        });
    } catch (error) {
        reportStorageError(`[asset-cache] failed to record the use of '${path}'`, error);
    }
}

export async function getCacheAccess(prefix: string = ""): Promise<Map<string, number>> {
    const transaction = await openCacheTransaction();

    return new Promise((resolve, reject) => {
        const store = transaction.objectStore("files");
        const range = prefix ? IDBKeyRange.bound(prefix, prefix + "\uffff") : undefined;
        const keys = store.getAllKeys(range), values = store.getAll(range);

        transaction.oncomplete = () => resolve(new Map(keys.result.map((key, index) => [key as string, values.result[index]])));
        transaction.onabort = () => reject(transaction.error);
    });
}
