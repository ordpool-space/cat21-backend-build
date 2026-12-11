"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ExpiringCache = void 0;
const lru_map_1 = require("./lru-map");
class ExpiringCache {
    constructor(ttlMs, maxEntries, now = () => Date.now()) {
        this.ttlMs = ttlMs;
        this.now = now;
        this.entries = new lru_map_1.LruMap(maxEntries);
    }
    get size() {
        return this.entries.size;
    }
    getOrLoad(key, load) {
        const hit = this.entries.get(key);
        if (hit && hit.expiresAt > this.now())
            return hit.value;
        const value = load();
        const entry = { value, expiresAt: this.now() + this.ttlMs };
        this.entries.set(key, entry);
        value.catch(() => {
            if (this.entries.get(key) === entry)
                this.entries.delete(key);
        });
        return value;
    }
}
exports.ExpiringCache = ExpiringCache;
//# sourceMappingURL=expiring-cache.js.map