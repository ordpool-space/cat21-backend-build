export declare class ExpiringCache<K, V> {
    private readonly ttlMs;
    private readonly now;
    private readonly entries;
    constructor(ttlMs: number, maxEntries: number, now?: () => number);
    get size(): number;
    getOrLoad(key: K, load: () => Promise<V>): Promise<V>;
}
