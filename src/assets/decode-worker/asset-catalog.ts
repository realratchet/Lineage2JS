import { readBlob, type SeekableLibrary_T } from "./library-serializer";
import { CATALOG_HEADER_SIZE, CATALOG_SLOT_SIZE, readCatalogSlot, decodeCatalogIndex, encodeCatalogIndex, type CatalogEntry_T } from "./asset-catalog-format";

const WRITE_SIZE = 256 * 1024;

type Catalog_T = SeekableLibrary_T & { generation: number, end: number, header: Uint8Array };

export function getCatalogEntry(catalog: SeekableLibrary_T, key: string) {
    if (!catalog || !Object.hasOwn(catalog.library.entries, key)) return null;

    return catalog.entries[catalog.library.entries[key].index];
}

export async function openAssetCatalog(file: Blob, previous: SeekableLibrary_T = null): Promise<Catalog_T | null> {
    if (file.size < CATALOG_HEADER_SIZE) return null;

    const header = new Uint8Array(await readBlob(file.slice(0, CATALOG_HEADER_SIZE)));
    const cached = previous as Catalog_T;

    if (cached && cached.end <= file.size && cached.header.every((value, i) => value === header[i])) {
        cached.file = file;
        return cached;
    }

    let selected: Catalog_T = null;

    for (let slot = 0; slot < CATALOG_HEADER_SIZE; slot += CATALOG_SLOT_SIZE) {
        const commit = readCatalogSlot(header, slot, file.size);
        if (!commit || (selected && commit.generation <= selected.generation)) continue;

        const { generation, offset, length } = commit;
        const bytes = new Uint8Array(await readBlob(file.slice(offset, offset + length)));
        const index = decodeCatalogIndex(commit, bytes);
        if (!index) continue;

        const library = { entries: {} }, entries = [];

        for (const [key, position, size] of index) {
            Object.defineProperty(library.entries, key, { value: { isLibraryChunk: true, index: entries.length, kind: 0xff, byteLength: size }, enumerable: true, writable: true, configurable: true });
            entries.push({ offset: position, length: size });
        }
        selected = { file, library, entries, values: new Map(), generation, end: offset + length, header };
    }

    return selected;
}

export async function storeAssetCatalog(handle: FileSystemFileHandle, entries: Record<string, any>, seekable: SeekableLibrary_T = null, replace: Set<string> = null): Promise<number> {
    const previous = seekable as Catalog_T;
    const file = await handle.getFile();
    const current = file.size ? await openAssetCatalog(file) : null;
    const access = await (handle as any).createSyncAccessHandle();
    let written = 0;

    function write(bytes: Uint8Array, offset: number) {
        let position = 0;

        while (position < bytes.length) {
            const count = access.write(bytes.subarray(position), { at: offset + position });

            if (!Number.isInteger(count) || count <= 0 || count > bytes.length - position) throw new DOMException(`Incomplete asset catalog write.`, "QuotaExceededError");

            position += count;
            written += count;
        }
    }

    try {
        if (!current) write(new Uint8Array(CATALOG_HEADER_SIZE), 0);

        let offset = current ? current.end : CATALOG_HEADER_SIZE;
        const index: CatalogEntry_T[] = current ? Object.entries(current.library.entries).map(([key, value]: [string, any]) => [key, current.entries[value.index].offset, current.entries[value.index].length]) : [];

        for (const [key, value] of Object.entries(entries)) {
            if (value.isLibraryChunk) {
                const entry = previous && previous.entries[value.index];
                const stored = getCatalogEntry(current, key);

                if (!entry || entry.length !== value.byteLength || !stored || stored.offset !== entry.offset || stored.length !== entry.length) throw new Error(`Invalid retained asset '${key}'.`);

                continue;
            }
            if (!(value instanceof Blob) || value.size > 0xffffffff) throw new Error(`Invalid asset catalog data '${key}'.`);
            if (getCatalogEntry(current, key)) {
                if (!replace?.has(key)) continue;
                index.splice(index.findIndex(entry => entry[0] === key), 1);
            }

            index.push([key, offset, value.size]);
            for (let start = 0; start < value.size; start += WRITE_SIZE) {
                const bytes = new Uint8Array(await value.slice(start, start + WRITE_SIZE).arrayBuffer());

                write(bytes, offset);
                offset += bytes.length;
            }
        }

        if (current && offset === current.end && index.length === current.entries.length) return 0;

        const { bytes, slot, slotOffset } = encodeCatalogIndex(index, current ? current.generation + 1 : 1, offset);

        write(bytes, offset);
        access.flush();
        write(slot, slotOffset);
        access.flush();
        access.truncate(offset + bytes.length);
        return written;
    } catch (error) {
        try { access.truncate(current ? current.end : 0); } catch { }
        throw error;
    } finally {
        access.close();
    }
}
