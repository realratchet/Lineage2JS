const STORAGE_ERRORS = new Set(["QuotaExceededError", "NoModificationAllowedError", "InvalidModificationError", "InvalidStateError", "NotFoundError", "NotReadableError", "NotAllowedError", "SecurityError", "UnknownError", "TypeMismatchError"]);

let isFull = false;

function isQuotaError(error: any): boolean { return error?.name === "QuotaExceededError" || /^NS_ERROR_(?:DOM_QUOTA_REACHED|FILE_NO_DEVICE_SPACE)$/.test(error?.name); }

export function isStorageError(error: any): boolean {
    return error instanceof DOMException && STORAGE_ERRORS.has(error.name) || /^NS_ERROR_(?:FILE_|DOM_QUOTA|DOM_FILE|DOM_INDEXEDDB)/.test(error?.name) || !!error?.cause && isStorageError(error.cause);
}

export function isStorageFull(): boolean { return isFull; }

export function reportStorageError(text: string, error: any): void {
    if (!isStorageError(error)) throw error;
    if (isQuotaError(error)) isFull = true; // until the page is loaded again
    console.warn(`${text}:`, error);
}
