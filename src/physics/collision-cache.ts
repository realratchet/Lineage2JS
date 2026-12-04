export class CollisionCache<Key extends object, Source, Collision extends { dispose(): void }> {
    protected readonly cache = new WeakMap<Key, Collision | number>();
    protected readonly create: (source: Source) => Collision | null;
    protected readonly getGeneration: () => number;

    public constructor(create: (source: Source) => Collision | null, getGeneration: () => number) {
        this.create = create;
        this.getGeneration = getGeneration;
    }

    public get(key: Key, source: Source): Collision | null {
        let collision = this.cache.get(key);

        if (collision === undefined || typeof collision === "number" && collision !== this.getGeneration()) {
            collision = this.create(source) ?? this.getGeneration();
            this.cache.set(key, collision);
        }

        return typeof collision === "number" ? null : collision;
    }

    public release(key: Key): void {
        const collision = this.cache.get(key);

        if (typeof collision === "object") collision.dispose();
        this.cache.delete(key);
    }
}
