import type { APackage } from "@l2js/core";

export function isConvertiblePackage(path: string): boolean {
    return /\.(usx|utx|uax)$/i.test(path);
}

export function getPackageGuidBytes(pkg: APackage): number[] {
    const bytes = pkg.header.guid.bytes;
    return Array.from(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
}

export function packageIdentity(packages: APackage[]): string {
    return JSON.stringify(packages.filter(pkg => !!pkg.header).map(pkg => ({
        path: pkg.path,
        version: pkg.header.version,
        guid: getPackageGuidBytes(pkg),
        exports: pkg.header.exportCount,
        imports: pkg.header.importCount,
        generations: pkg.header.generations
    })).sort((a, b) => a.path.localeCompare(b.path)));
}

export function validatePackageResolver(data: any): void {
    const resolver = data.resolver;
    if (!data.complete || !resolver || resolver.exports.length < resolver.header.exportCount || resolver.imports.length < resolver.header.importCount || resolver.names.length < resolver.header.nameCount || resolver.header.guid.length !== 16)
        throw new Error(`Incomplete resolver tables for '${data.path}'.`);
    const converted = new Set(resolver.converted);
    const entries = new Set(Object.keys(data.entries).filter(key => !key.endsWith(":frame")).map(key => key.slice(0, key.lastIndexOf(":"))));
    const bodies = new Map(resolver.bodies.map((body: { index: number }) => [body.index, body]));
    for (const entry of resolver.exports) {
        if (!entry.size) continue;
        if (converted.has(entry.index)) {
            if (!entries.has(`${data.path}:${entry.index}`)) throw new Error(`Missing converted export '${data.path}:${entry.index}'.`);
            if (data.entries[`${data.path}:${entry.index}:material`]?.result.source && !data.entries[`${data.path}:${entry.index}:frame`])
                throw new Error(`Missing physical texture frame '${data.path}:${entry.index}'.`);
        } else if (resolver.rawSafe && (bodies.get(entry.index) as any)?.data?.byteLength !== entry.size + 4)
            throw new Error(`Missing fallback export '${data.path}:${entry.index}'.`);
    }
}
