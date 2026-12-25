"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FixedWindowStorage = void 0;
const SWEEP_EVERY_MS = 60_000;
class FixedWindowStorage {
    constructor() {
        this.windows = new Map();
        this.nextSweepAt = 0;
    }
    async increment(key, ttl, limit, blockDuration) {
        const now = Date.now();
        this.dropEnded(now);
        let window = this.windows.get(key);
        if (!window || now >= window.endsAt) {
            window = { hits: 0, endsAt: now + ttl, blocked: false };
            this.windows.set(key, window);
        }
        if (!window.blocked && ++window.hits > limit) {
            window.blocked = true;
            window.endsAt = now + blockDuration;
        }
        const seconds = Math.ceil((window.endsAt - now) / 1000);
        return {
            totalHits: window.hits,
            timeToExpire: seconds,
            isBlocked: window.blocked,
            timeToBlockExpire: window.blocked ? seconds : 0,
        };
    }
    get size() {
        return this.windows.size;
    }
    dropEnded(now) {
        if (now < this.nextSweepAt)
            return;
        for (const [key, window] of this.windows)
            if (now >= window.endsAt)
                this.windows.delete(key);
        this.nextSweepAt = now + SWEEP_EVERY_MS;
    }
}
exports.FixedWindowStorage = FixedWindowStorage;
//# sourceMappingURL=fixed-window-storage.js.map