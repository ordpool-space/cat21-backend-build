"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ArchiveFailures = void 0;
class ArchiveFailures {
    constructor() {
        this.failures = [];
    }
    async attempt(rowId, step) {
        try {
            await step();
        }
        catch (cause) {
            this.failures.push({ rowId, cause });
        }
    }
    get count() {
        return this.failures.length;
    }
    throwIfAny(logger, run) {
        if (this.failures.length === 0)
            return;
        for (const { rowId, cause } of this.failures) {
            logger.error(`${run}: ${rowId} failed and stays open for the next run: ${cause instanceof Error ? cause.message : String(cause)}`, cause instanceof Error ? cause.stack : undefined);
        }
        throw new AggregateError(this.failures.map((f) => f.cause), `${run}: ${this.failures.length} row(s) failed: ${this.failures.map((f) => f.rowId).join(', ')}`);
    }
}
exports.ArchiveFailures = ArchiveFailures;
//# sourceMappingURL=archive-failures.js.map