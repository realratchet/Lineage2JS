// import * as _path from "path";

import { AAssetLoader, APackage, UField, UObject, LazyPropertyValue, type ANativePackage, type AssetListInfo_T, type CorePackageConstructor_T, type EnginePackageConstructor_T, type NativePackageConstructor_T, type PackageConstructor_T } from "@l2js/core";
import { queueConvertedAssetRelease, retainAssetSource } from "./unreal/asset-handle";
import type { LoadSettings_T } from "@l2js/engine/contracts/config";
import type DecodeLibraryBuilder from "./unreal/decode-library-builder";
import type { UCorePackage, UEnginePackage } from "@l2js/engine/un-package";

// type SupportedExtensions_T = "UNR" | "UTX" | "USX" | "UAX" | "U" | "UKX" | "USK" | "NATIVE";

// // const extToType = Object.freeze(
// //     new Map([
// //         ["UNR", "LEVEL"],
// //         ["UTX", "TEXTURE"],
// //         ["USX", "STATIC_MESH"],
// //         ["UAX", "SOUND"],
// //         ["U", "SCRIPT"],
// //         ["UKX", "ANIMATION"],
// //         ["USK", "EFFECT"]
// //     ]) as Map<SupportedExtensions_T, SupportedPackages_T>
// // );

// // function getImpExtension(ext: SupportedExtensions_T, ...classList: string[]) {
// //     return classList.map(v => ([v, extToType.get(ext)] as [SupportedImports_T, SupportedPackages_T]))
// // }


// const impProperties = ["ObjectProperty", "StructProperty", "ByteProperty", "BoolProperty", "NameProperty", "FloatProperty", "ArrayProperty", "IntProperty", "ClassProperty", "StrProperty"];

// // const impToType = Object.freeze(
// //     new Map([
// //         ...getImpExtension("UNR", "Level"),
// //         ...getImpExtension("UTX", "Texture", "TexOscillator", "Shader", "ColorModifier", "FinalBlend", "TexEnvMap"),
// //         ...getImpExtension("UAX", "Sound"),
// //         ...getImpExtension("USX", "StaticMesh"),
// //         ...getImpExtension("UKX", "Animation", "SkeletalMesh", "VertMesh"),
// //         ...getImpExtension("USK", "Effect"),
// //         ...getImpExtension("U", "Script", "State", "Class", "Struct", "Function", "Enum", ...impProperties, "Texture")
// //     ]) as Map<SupportedImports_T, SupportedPackages_T>
// // );

// const packageTypes = new Set<SupportedExtensions_T>(["UNR", "UTX", "USX", "UAX", "U", "UKX", "USK", "NATIVE"]);
// const extToTypes = new Map<SupportedExtensions_T, Set<SupportedImports_T>>([...packageTypes].map(v => {
//     return [v, new Set<SupportedImports_T>()] as [SupportedExtensions_T, Set<SupportedImports_T>];
// }));

// const impToTypes = new Map<SupportedImports_T, Set<SupportedExtensions_T>>();

// function addImpExtension(ext: SupportedExtensions_T, ...classList: string[]) {
//     for (const cls of classList) {
//         const impName = cls as SupportedImports_T

//         extToTypes.get(ext).add(impName);

//         if (!impToTypes.has(impName))
//             impToTypes.set(impName, new Set());

//         impToTypes.get(impName).add(ext);
//     }
// }

// addImpExtension("UNR", "Level");
// addImpExtension("UTX", "Texture", "TexOscillator", "Shader", "ColorModifier", "FinalBlend", "TexEnvMap", "Combiner", "TexCoordSource", "TexPanner");
// addImpExtension("UAX", "Sound");
// addImpExtension("USX", "StaticMesh");
// addImpExtension("UKX", "Animation", "SkeletalMesh", "VertMesh");
// addImpExtension("USK", "Effect");
// addImpExtension("U", "Script", "State", "Class", "Struct", "Function", "Enum", ...impProperties, "Texture");

// export class AssetLoader {
//     // private packages = new Map<string, Map<SupportedExtensions_T, UPackage>>();
//     // // private packageByName = new Map<string, UPackage>();

//     // static async Instantiate(assetList: IAssetListInfo) {
//     //     const Library = await import(/* webpackChunkName: "modules/unreal" */ "@l2js/engine/un-package");

//     //     return new AssetLoader(assetList, Library);
//     // }

//     // private constructor(assetList: IAssetListInfo, { UPackage, UNativePackage }: typeof import("@l2js/engine/un-package")) {
//     //     this.packages.set("native", new Map([["U", new UNativePackage(this)]]))

//     //     for (let [path, downloadPath] of Object.entries(assetList)) {
//     //         const [pkgName, pkgExt] = pathToPkgName(path);

//     //         if (!this.packages.has(pkgName))
//     //             this.packages.set(pkgName, new Map());

//     //         const packages = this.packages.get(pkgName);

//     //         if (packages.has(pkgExt))
//     //             throw new Error(`Package already registered: ${pkgName}`);

//     //         packages.set(pkgExt, new UPackage(this, `assets/${downloadPath}`));

//     //     }
//     // }

//     // public getPackage(pkgName: string, impType: SupportedImports_T): UPackage {
//     //     const pkg = getPackage(this.packages, pkgName, impType);

//     //     if (pkg === null)
//     //         throw new Error(`Package '${pkgName}[${impType}]' not found!`);

//     //     return pkg;
//     // }

//     // public hasPackage(pkgName: string, impType: SupportedImports_T) {
//     //     return getPackage(this.packages, pkgName, impType) !== null;
//     // }

//     // public getPackageByPath(path: string): UPackage {
//     //     debugger;
//     //     return this.packages.get(pathToPkgName(path).toLowerCase());
//     // }
//     // public hasPackageByPath(path: string) {
//     //     debugger;
//     //     return this.packages.has(pathToPkgName(path).toLowerCase());
//     // }

//     // public async load(pkg: UPackage): Promise<UPackage> {
//     //     const pkgsToLoad = [pkg];

//     //     while (pkgsToLoad.length > 0) {
//     //         const pkg = pkgsToLoad.shift();

//     //         if (pkg.isDecoded()) continue;

//     //         await pkg.decode();

//     //         for (const entry of pkg.imports.filter(imp => imp.className !== "Package")) {
//     //             let entrypackage = pkg.getImportEntry(entry.idPackage);

//     //             while (entrypackage.idPackage !== 0)
//     //                 entrypackage = pkg.getImportEntry(entrypackage.idPackage);

//     //             const packageName = entrypackage.objectName;
//     //             const className = entry.className;

//     //             // if (packageName === "LineageEffectsTextures" && className === "Texture")
//     //             //     debugger;

//     //             // if (packageName === "Native" && className === "Class")
//     //             //     debugger;


//     //             if (!this.hasPackage(packageName, className as SupportedImports_T))
//     //                 throw new Error(`Package '${packageName}' for type '${className}' does not exist.`);

//     //             const dependency = this.getPackage(packageName, className as SupportedImports_T);

//     //             if (!dependency)
//     //                 debugger;

//     //             if (pkgsToLoad.includes(dependency)) continue;

//     //             pkgsToLoad.push(dependency);
//     //         }
//     //     }

//     //     return pkg;
//     // }
// }

// export default AssetLoader;

// function importToPkgName(pkgName: string, impType: SupportedImports_T) {
//     if (!impToType.has(impType))
//         throw new Error(`Unsupported package type '${impType}' for package '${pkgName}'`);

//     const type = impToType.get(impType);
//     const fullName = `${pkgName}/${type}`.toLowerCase();

//     return fullName;
// }

// function pathToPkgName(path: string): [string, SupportedExtensions_T] {
//     const ext = _path.extname(path);
//     const extUpper = ext.slice(1).toUpperCase() as SupportedExtensions_T;

//     if (!packageTypes.has(extUpper))
//         throw new Error(`Unsupported package type '${ext}' for package '${_path.basename(path)}'`);

//     return [_path.basename(path, ext), extUpper];
// };

// function getPackage(allPackages: Map<string, Map<SupportedExtensions_T, UPackage>>, pkgName: string, impType: SupportedImports_T): UPackage {
//     const packages = allPackages.get(pkgName.toLowerCase());
//     const validExts = impToTypes.get(impType);

//     let pkg: UPackage = null;

//     for (const ext of validExts) {
//         if (!packages.has(ext)) continue;

//         pkg = packages.get(ext);
//         break;
//     }

//     return pkg;
// }


export class AssetLoader extends AAssetLoader<APackage, UCorePackage, UEnginePackage, ANativePackage> {

    public decodeLibraryBuilder: DecodeLibraryBuilder = null;
    public packageCacheSettings: LoadSettings_T = {};
    protected readonly incompleteLoads = new Set<APackage>();

    public async load<T extends APackage = APackage>(pkg: T): Promise<T> {
        const packages = await this.loadPackageDependencies(pkg);
        for (const entry of packages as any[]) if (entry.requiresRawDependencies) await this.retainPackageSources(entry);
        const restored = packages.filter((entry: any) => !!entry.cachedResolver);
        if (!restored.length) return pkg;
        const { packageIdentity } = await import("./unreal/package-resolver");
        const { isCacheEnabled } = await import("./decode-worker/cache-storage");
        const stale = restored.filter((entry: any) => (
            entry.cachedResolver.version !== (this.packageCacheSettings.cache === false ? 0 : this.packageCacheSettings.cache?.version ?? 0)
            || !isCacheEnabled(this.packageCacheSettings)
            || this.packageCacheSettings._packageCache === false
            || entry.cachedResolver.identity !== packageIdentity(this.getDependencies(entry).filter(path => path !== this.getNativePackage().path).map(path => this.getPackage(path)))
        ));
        if (!stale.length) {
            for (const entry of packages as any[]) if (entry.cachedResolver) queueConvertedAssetRelease(entry.path, this.packageCacheSettings, entry.cachedResolver.identity);
            return pkg;
        }
        for (const entry of stale as any[]) {
            entry.resetRawPackage();
            this.pkgDependencies.delete(entry.path);
            await this.loadPackageDependencies(entry);
        }
        return this.load(pkg);
    }

    protected async loadPackageDependencies(pkg: APackage): Promise<APackage[]> {
        try {
            if (this.incompleteLoads.has(pkg)) await this.preparePackages(pkg, 1, null);
            else await super.load(pkg);

            const paths = this.getDependencies(pkg);
            this.incompleteLoads.delete(pkg);
            return paths.filter(path => path !== this.getNativePackage().path).map(path => this.getPackage(path));
        } catch (error) {
            this.incompleteLoads.add(pkg);
            throw error;
        }
    }

    public async preparePackages(pkg: APackage, concurrency: number, ready: (packages: APackage[]) => Promise<void>, meshPackages: APackage[] = null): Promise<void> {
        const queue = meshPackages ? [pkg, ...meshPackages] : [pkg], discovered = new Set(queue), pending = new Map<APackage, Promise<void>>(), waiting = new Set<APackage>();
        const loader = this, nativePath = this.getNativePackage().path;

        async function prepare(entry: APackage): Promise<void> {
            await entry.decode();
            if (!loader.pkgDependencies.has(entry.path)) {
                const dependencies: string[] = [];
                for (const imp of entry.imports.filter(imp => imp.className !== "Package")) {
                    if (entry === pkg && meshPackages && imp.className === "SkeletalMesh") continue;

                    let root = entry.getImportEntry(imp.idPackage);
                    while (root.idPackage !== 0) root = entry.getImportEntry(root.idPackage);
                    if (!loader.hasPackage(root.objectName, imp.className)) {
                        console.warn(`Package '${root.objectName}' for type '${imp.className}' does not exist, skipping dependency.`);
                        continue;
                    }
                    const dependency = loader.getPackage(root.objectName, imp.className);
                    if (!dependencies.includes(dependency.path)) dependencies.push(dependency.path);
                }
                loader.pkgDependencies.set(entry.path, dependencies);
            }
            for (const path of loader.pkgDependencies.get(entry.path)) {
                if (path === nativePath) continue;
                const dependency = loader.getPackage(path);
                if (discovered.has(dependency)) continue;
                discovered.add(dependency);
                queue.push(dependency);
            }
            if (ready) waiting.add(entry);
        }

        function isReady(entry: APackage): boolean {
            const paths = [entry.path], checked = new Set<string>();
            while (paths.length) {
                const path = paths.pop();
                if (path === nativePath || checked.has(path)) continue;
                checked.add(path);
                if (!loader.getPackage(path).isDecoded() || !loader.pkgDependencies.has(path)) return false;
                paths.push(...loader.pkgDependencies.get(path));
            }
            return true;
        }

        try {
            while (queue.length || pending.size) {
                while (queue.length && pending.size < concurrency) {
                    const entry = queue.shift();
                    pending.set(entry, prepare(entry));
                }
                const entries = [...pending.keys()];
                const entry = entries[await Promise.race(entries.map(async (entry, index) => {
                    await pending.get(entry);
                    return index;
                }))];
                pending.delete(entry);
                const packages = [...waiting].filter(isReady);
                packages.forEach(entry => waiting.delete(entry));
                if (packages.length) await ready(packages);
            }
        } finally {
            await Promise.allSettled(pending.values());
        }
    }

    public async retainPackageSources(pkg: APackage): Promise<void> {
        for (const path of this.getDependencies(pkg)) {
            if (!/\.(usx|utx|uax)$/i.test(path)) continue;
            const dependency = this.getPackage(path) as any;
            dependency.keepRawSource = true;
            dependency.rawOnly = true;
            await retainAssetSource(path);
            if (!dependency.cachedResolver) continue;
            dependency.resetRawPackage();
            this.pkgDependencies.delete(path);
            await super.load(dependency);
        }
    }

    protected pkgRefCounts = new Map<string, number>();

    static async Instantiate(assetList: AssetListInfo_T) {
        const Library = await import(/* webpackChunkName: "modules/unreal" */ "@chronicle/assets/unreal/un-package");

        return new AssetLoader().init(assetList, Library);
    }

    protected createNativePackage(UNativePackage: NativePackageConstructor_T<ANativePackage>): ANativePackage {
        return new UNativePackage(this);
    }

    protected createPackage(UPackage: PackageConstructor_T<APackage> | CorePackageConstructor_T<UCorePackage> | EnginePackageConstructor_T<UEnginePackage>, downloadPath: string): APackage {
        return new UPackage(this, `assets/${downloadPath}`);
    }

    public async using<T extends APackage = APackage>(pkg: T, props?: { neverUnload?: boolean }): Promise<T> {
        const _pkg = await this.load(pkg);
        const w = (props?.neverUnload ?? false) ? Infinity : 1;

        for (const dep of this.getDependencies(pkg)) {
            if (!this.pkgRefCounts.has(dep))
                this.pkgRefCounts.set(dep, 0);

            this.pkgRefCounts.set(dep, this.pkgRefCounts.get(dep) + w);
        }

        return _pkg;
    }

    public free<T extends APackage = APackage>(pkg: T) {
        const deref = new Array<string>();

        for (const dep of this.getDependencies(pkg)) {
            if (!this.pkgRefCounts.has(dep))
                continue

            const c = this.pkgRefCounts.get(dep);
            const nc = Math.max(0, this.pkgRefCounts.get(dep) - 1);

            if (c > 0 && nc === 0 && !deref.includes(dep))
                deref.push(dep);

            this.pkgRefCounts.set(dep, nc);
        }

        for (const path of deref) {
            const freed = this.getPackage(path);

            freed.free();

            // script structure stays pinned, other packages resolve their imports against it
            for (const entry of freed.exports) {
                if (!(entry.object instanceof UField)) {
                    entry.object = null;
                    continue;
                }

                unresolveDefaults(this, entry.object);
            }
        }
    }
}

class ExportRef extends LazyPropertyValue {
    protected readonly loader: AssetLoader;
    protected readonly path: string;
    protected readonly index: number;

    public constructor(loader: AssetLoader, object: UObject) {
        super();

        this.loader = loader;
        this.path = (object as any).pkg.path;
        this.index = object.exp.index;
    }

    public resolve() { return this.loader.getPackage(this.path).fetchObject(this.index + 1); }
}

class ExportRefArray extends LazyPropertyValue {
    protected readonly items: any[];
    protected readonly template: any[];

    public constructor(loader: AssetLoader, value: any[]) {
        super();

        this.items = Array.from(value, item => isDataExport(item) ? new ExportRef(loader, item) : item);
        this.template = typeof (value as any).nativeClone === "function" ? (value as any).nativeClone() : null;
        if (this.template) this.template.length = 0;
    }

    public resolve() {
        const items = this.template ? (this.template as any).nativeClone() : [];

        for (const item of this.items) items.push(item instanceof ExportRef ? item.resolve() : item);

        return items;
    }
}

function isDataExport(value: any): value is UObject {
    return value instanceof UObject && !(value instanceof UField) && value.exp !== null && !value.exp.isFake && value.exp.index >= 0;
}

// class defaults resolve eagerly to mesh and texture instances, which would keep every mesh of a freed package alive through its pinned script class
function unresolveDefaults(loader: AssetLoader, field: UField) {
    const dict = Object.getOwnPropertyDescriptor(field, "propertyDict");

    if (dict)
        for (const [key, value] of Map.prototype.entries.call(dict.value))
            Map.prototype.set.call(dict.value, key, unresolveDefaultValue(loader, value));

    const defaults = (field as any).kls?.defaultNamedProperties;

    if (defaults)
        for (const key of Object.keys(defaults)) defaults[key] = unresolveDefaultValue(loader, defaults[key]);
}

function unresolveDefaultValue(loader: AssetLoader, value: any): any {
    if (Array.isArray(value) && value.some(isDataExport))
        return new ExportRefArray(loader, value);

    return isDataExport(value) ? new ExportRef(loader, value) : value;
}

export default AssetLoader;
