const fs = require("fs");
const path = require("path");

function* walkSync(dir) {
    const files = fs.readdirSync(dir, { withFileTypes: true });
    for (const file of files) {
        if (file.isDirectory()) {
            yield* walkSync(path.join(dir, file.name));
        } else {
            yield path.join(dir, file.name);
        }
    }
}

function readServedAssetRules(file) {
    if (!fs.existsSync(file)) return [];

    return fs.readFileSync(file, "utf8").split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
        const fallback = line.startsWith("fallback ");
        const pattern = new RegExp(fallback ? line.slice("fallback ".length).trimStart() : line, "i");
        return { pattern, fallback };
    });
}

function* findServedAssets(dir, rules) {
    if (!rules.length || !fs.existsSync(dir)) return;

    for (const source of Array.from(walkSync(dir)).sort()) {
        const file = path.relative(dir, source).split(path.sep).join("/");
        const fallback = rules.some(rule => rule.fallback && rule.pattern.test(file));

        if (fallback || rules.some(rule => !rule.fallback && rule.pattern.test(file)))
            yield { file, source, fallback };
    }
}

module.exports = { walkSync, readServedAssetRules, findServedAssets };
