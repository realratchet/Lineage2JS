export function characterBundleCacheName(charIndex: number, name: string): string {
    return `character_${charIndex}_${name}`.replace(/[^\w.-]/g, "_");
}

export default characterBundleCacheName;
