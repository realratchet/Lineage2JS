const fs = require("fs");
const path = require("path");
const { WebpackError } = require("webpack");

const chains = { c4: ["c4"] };
const dirSource = path.resolve(__dirname, "../src");
const clientVersion = process.env.CLIENT_VERSION || "c4";

function getChronicleChain(version = clientVersion) {
    if (!Object.hasOwn(chains, version)) throw new Error(`Unknown client version '${version}'.`);

    return chains[version];
}

function getChronicleFiles(request, version) {
    const file = path.join(dirSource, request.slice("@chronicle/".length));

    return [...getChronicleChain(version).map(name => path.join(path.dirname(file), name, path.basename(file))), file];
}

function getChroniclePaths(version) {
    const chain = getChronicleChain(version), paths = { "@chronicle/*": [path.join(dirSource, "*")] };

    for (const entry of fs.readdirSync(dirSource, { recursive: true, withFileTypes: true })) {
        if (!entry.isDirectory() || !chain.includes(entry.name)) continue;

        const area = path.relative(dirSource, entry.parentPath).split(path.sep).filter(Boolean);

        paths[["@chronicle", ...area, "*"].join("/")] = [...chain.map(name => path.join(entry.parentPath, name, "*")), path.join(entry.parentPath, "*")];
    }

    return paths;
}

class ChronicleResolverPlugin {
    constructor(version = clientVersion) { this.version = version; }

    apply(resolver) {
        const target = resolver.ensureHook("resolve");

        resolver.getHook("resolve").tapAsync("chronicle", (request, context, callback) => {
            if (!request.request || !request.request.startsWith("@chronicle/")) return callback();

            const files = getChronicleFiles(request.request, this.version);

            function next(index) {
                if (index === files.length) return callback(null, null);

                resolver.doResolve(target, { ...request, request: files[index] }, `chronicle file ${files[index]}`, context, (error, result) => error || result ? callback(error, result) : next(index + 1));
            }

            next(0);
        });
    }
}

function getChangedExports(module, files, moduleGraph) { // null when they are not known
    if (!module) return null;

    const names = new Set();

    for (const dependency of module.dependencies) {
        const isPassed = files.includes(moduleGraph.getModule(dependency)?.resource);

        switch (dependency.type) {
            case "harmony export specifier": names.add(dependency.name); break;
            case "harmony export expression": names.add("default"); break;
            case "harmony export imported specifier":
                if (isPassed && (!dependency.name || dependency.ids[0] === dependency.name)) break;
                if (!dependency.name) return null;
                names.add(dependency.name);
                break;
        }
    }

    return names;
}

class ChronicleImportCheckPlugin { // an import that bypasses an override silently drops the feature from the chronicle
    apply(compiler) {
        compiler.hooks.thisCompilation.tap("chronicle-imports", compilation => compilation.hooks.finishModules.tap("chronicle-imports", modules => {
            const chain = getChronicleChain(), lines = new Set(), { moduleGraph } = compilation;
            const loaded = new Map(Array.from(modules, module => [module.resource, module]));

            for (const module of modules) {
                if (!module.resource || !module.resource.startsWith(dirSource + path.sep)) continue;

                const name = path.basename(module.resource), dir = path.dirname(module.resource), area = chain.includes(path.basename(dir)) ? path.dirname(dir) : dir;
                const files = [...chain.map(folder => path.join(area, folder, name)), path.join(area, name)];

                const existing = files.filter(file => fs.existsSync(file));

                for (const { originModule, dependency } of moduleGraph.getIncomingConnections(module)) {
                    const index = originModule ? existing.indexOf(originModule.resource) : -1;

                    if (index < 0 || index === existing.length - 1 || module.resource === existing[index] || module.resource === existing[index + 1] || dependency.type === "harmony side effect evaluation") continue;

                    lines.add(`${path.relative(dirSource, existing[index])}: import ${path.relative(dirSource, existing[index + 1])} instead of ${path.relative(dirSource, module.resource)}`);
                }

                const overrides = files.slice(0, files.indexOf(module.resource)).filter(file => fs.existsSync(file)).map(file => getChangedExports(loaded.get(file), files, moduleGraph));

                if (!overrides.length) continue;

                const defaultName = /export default (\w+);/.exec(module.originalSource().source())?.[1]; // its named import misses an overridden default too

                for (const { originModule, dependency } of moduleGraph.getIncomingConnections(module)) {
                    if (!originModule || files.includes(originModule.resource) || dependency.type === "harmony side effect evaluation") continue;

                    const used = dependency.ids?.[0]; // none when the whole module is used

                    if (!used || overrides.some(names => !names || names.has(used) || used === defaultName && names.has("default")))
                        lines.add(`${path.relative(dirSource, originModule.resource)}: import "@chronicle/${path.relative(dirSource, path.join(area, path.parse(module.resource).name)).split(path.sep).join("/")}" instead of ${path.relative(dirSource, module.resource)}`);
                }
            }

            if (lines.size) compilation.errors.push(new WebpackError(`${lines.size} imports bypass an override of '${clientVersion}':\n${[...lines].sort().join("\n")}`));
        }));
    }
}

const chronicleFiles = new Set([path.join(dirSource, "game-version.ts")]);

for (const entry of fs.readdirSync(dirSource, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !Object.hasOwn(chains, path.basename(entry.parentPath))) continue;

    const area = path.dirname(entry.parentPath);

    chronicleFiles.add(path.join(entry.parentPath, entry.name));

    // A shared fallback must switch with the overrides that replace it.
    if (Object.values(chains).some(chain => !chain.some(name => fs.existsSync(path.join(area, name, entry.name)))))
        chronicleFiles.add(path.join(area, entry.name));
}

function isChronicleModule({ resource, rawRequest }) { return rawRequest === "@generated/classes" || chronicleFiles.has(resource); }

class ChronicleBundlePlugin {
    constructor(isWorker) { this.isWorker = isWorker; }

    apply(compiler) {
        compiler.hooks.thisCompilation.tap("chronicle", compilation => {
            compilation.hooks.moduleIds.tap("chronicle", modules => {
                for (const module of modules) {
                    if (!isChronicleModule(module.rootModule || module)) continue;

                    for (const { dependency } of compilation.moduleGraph.getIncomingConnections(module)) {
                        const name = dependency?.request;

                        if (name !== "@generated/classes" && !name?.startsWith("@chronicle/")) continue;
                        compilation.chunkGraph.setModuleId(module, name);
                        break;
                    }
                }
            });

            if (!this.isWorker) return;

            // The client chunk includes the main-thread decoder, so both runtimes can use it.
            compilation.hooks.processAssets.tap({ name: "chronicle", stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL }, () => {
                compilation.deleteAsset("chronicle.bundle.js");
            });
        });
    }
}

getChronicleChain();

module.exports = { chains, clientVersion, getChronicleFiles, getChroniclePaths, ChronicleResolverPlugin, ChronicleImportCheckPlugin, ChronicleBundlePlugin, isChronicleModule };
