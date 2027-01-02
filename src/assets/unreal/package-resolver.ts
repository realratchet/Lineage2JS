import { BufferValue, ObjectFlags_T, UExport, UImport, UName, type APackage } from "@l2js/core";
import type { LoadSettings_T } from "@l2js/engine/contracts/config";
import { canReleasePackageSource } from "./asset-handle";
import { getPackageGuidBytes, isConvertiblePackage, validatePackageResolver } from "./package-metadata";
import { getCacheVersion, loadCachedPackage } from "../decode-worker/cache-storage";
import { hydrateLibraryFile, hydrateLibraryFileSync, type SeekableLibrary_T } from "../decode-worker/library-serializer";

function isPackageFallback(pkg: APackage, entry: any): boolean {
    const kind = pkg.getPackageName(entry.idClass);
    if (kind === "Palette") return true;
    if (kind !== "Package" || entry._flags & ObjectFlags_T.RF_HasStack) return false;
    const cursor = pkg.asReadable();
    cursor.seek(entry.offset, "set");
    const name = cursor.read("compat32");
    return pkg.nameTable[name]?.name === "None" && cursor.tell() === entry.offset + entry.size;
}

export function capturePackageResolver(pkg: APackage, converted: Set<number>): any {
    const header = {
        ...pkg.header,
        generations: pkg.header.generations.map(generation => ({ exportCount: generation.exportCount, nameCount: generation.nameCount })),
        guid: getPackageGuidBytes(pkg)
    };
    const exports = pkg.exports.map(entry => ({ ...entry, object: null as UExport["object"] }));
    const bodies = [];
    const rawSafe = exports.every(entry => !entry.size || converted.has(entry.index) || isPackageFallback(pkg, entry));
    for (const entry of exports) {
        if (!entry.size || converted.has(entry.index) || !isPackageFallback(pkg, entry)) continue;
        const data = new Uint8Array(entry.size + 4);
        const bytes = pkg.readPrimitive(entry.offset, entry.size);
        data.set(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
        bodies.push({ index: entry.index, data });
    }
    return {
        header,
        exports,
        rawSafe,
        converted: [...converted],
        imports: pkg.imports.map(entry => ({ ...entry })),
        names: pkg.nameTable.map(entry => ({ ...entry })),
        size: Math.max(...exports.filter(entry => entry.size > 0).map(entry => entry.offset + entry.size), 0) + 4,
        bodies
    };
}

export async function restorePackageResolver(pkg: APackage, settings: LoadSettings_T): Promise<any> {
    if (!isConvertiblePackage(pkg.path)) return null;
    const cached = await loadCachedPackage(pkg.path, settings);
    if (!cached || !cached.library.complete || !cached.library.resolver) return null;
    const data = cached.library;
    if (data.path !== pkg.path) throw new Error(`Package resolver path mismatch: '${data.path}' / '${pkg.path}'.`);
    if (data.resolver.rawSafe === false) (pkg as any).requiresRawDependencies = true;
    if (!await canReleasePackageSource(data)) return null;
    const resolver = data.resolver;
    validatePackageResolver(data);
    if (typeof (globalThis as any).FileReaderSync !== "function") await hydrateLibraryFile(cached, resolver.bodies);
    const prototype = pkg.loader.getEnginePackage().header;
    if (!prototype) throw new Error(`Engine must be loaded before package resolver '${pkg.path}'.`);
    const header = Object.assign(Object.create(Object.getPrototypeOf(prototype)), resolver.header);
    header.guid = new BufferValue(BufferValue.guid);
    new Uint8Array(header.guid.bytes.buffer, header.guid.bytes.byteOffset, header.guid.bytes.byteLength).set(resolver.header.guid);
    pkg.header = header;
    pkg.exports = resolver.exports.map((entry: UExport) => Object.assign(new UExport(), entry, { object: null }));
    pkg.imports = resolver.imports.map((entry: UImport) => Object.assign(new UImport(), entry));
    pkg.nameTable = resolver.names.map((entry: UName) => Object.assign(new UName(), entry));
    pkg.nameHash = new Map(pkg.nameTable.map((entry, index) => [entry.name, index]));
    pkg.exportGroups = {};
    pkg.exports.forEach((entry, index) => {
        const kind = pkg.getPackageName(entry.idClass) || "Class";
        if (!pkg.exportGroups[kind]) pkg.exportGroups[kind] = [];
        pkg.exportGroups[kind].push({ index, export: entry });
    });
    pkg.importGroups = {};
    pkg.imports.forEach((entry, index) => {
        if (!pkg.importGroups[entry.className]) pkg.importGroups[entry.className] = [];
        pkg.importGroups[entry.className].push({ index: -index - 1, import: entry });
    });
    return { identity: data.identity, version: getCacheVersion(settings), source: new PackageExportSource(pkg, cached), cache: cached };
}

class PackageExportSource {
    public readonly size: number;
    protected readonly pkg: APackage;
    protected readonly cached: SeekableLibrary_T;
    protected readonly bodies: Map<number, any>;

    public constructor(pkg: APackage, cached: SeekableLibrary_T) {
        this.pkg = pkg;
        this.cached = cached;
        this.size = cached.library.resolver.size;
        this.bodies = new Map(cached.library.resolver.bodies.map((body: { index: number }) => [body.index, body]));
    }

    public read(offset: number, length: number): DataView {
        const window = this.readWindow(offset, length);
        return new DataView(window.view.buffer, window.view.byteOffset + offset - window.offset, length);
    }

    public readWindow(offset: number, length: number): { offset: number, view: DataView } {
        const entry = this.pkg.exports.find(entry => entry.size > 0 && offset >= entry.offset && offset < entry.offset + entry.size && offset + length <= entry.offset + entry.size + 4);
        const body = entry ? this.bodies.get(entry.index) : null;
        if (!body) throw new Error(`Unexpected raw read in converted package '${this.pkg.path}', export '${entry?.objectName}', ${offset}+${length}.`);
        if (body.data.isLibraryChunk) hydrateLibraryFileSync(this.cached, body);
        return { offset: entry.offset, view: new DataView(body.data.buffer, body.data.byteOffset, body.data.byteLength) };
    }

    public getMemorySize(): number {
        const buffers = new Set<ArrayBuffer>();
        for (const value of this.cached.values.values()) buffers.add(ArrayBuffer.isView(value) ? value.buffer as ArrayBuffer : value);
        let size = 0;
        for (const buffer of buffers) size += buffer.byteLength;
        return size;
    }

    public decrypt(): void { throw new Error(`Decoded package exports cannot be decrypted.`); }
    public close(): void { }
}

export { canReleasePackageSource };
