"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QuerySlots = exports.DatabaseBusyError = void 0;
class DatabaseBusyError extends Error {
    constructor() {
        super('Too many queries of this kind are waiting');
    }
}
exports.DatabaseBusyError = DatabaseBusyError;
class QuerySlots {
    constructor(slots, maxWaiting) {
        this.slots = slots;
        this.maxWaiting = maxWaiting;
        this.running = 0;
        this.waiting = [];
    }
    async run(query) {
        if (this.running < this.slots) {
            this.running++;
        }
        else {
            if (this.waiting.length >= this.maxWaiting)
                throw new DatabaseBusyError();
            await new Promise((resolve) => this.waiting.push(resolve));
        }
        try {
            return await query();
        }
        finally {
            const next = this.waiting.shift();
            if (next)
                next();
            else
                this.running--;
        }
    }
}
exports.QuerySlots = QuerySlots;
//# sourceMappingURL=query-slots.js.map