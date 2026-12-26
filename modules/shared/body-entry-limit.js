"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_ENTRIES_PER_BODY = exports.MAX_ENTRIES_PER_CONTAINER = exports.MAX_CATS_PER_COIN = void 0;
exports.hasTooManyEntries = hasTooManyEntries;
exports.limitBodyEntries = limitBodyEntries;
const common_1 = require("@nestjs/common");
exports.MAX_CATS_PER_COIN = 1_000;
exports.MAX_ENTRIES_PER_CONTAINER = exports.MAX_CATS_PER_COIN;
exports.MAX_ENTRIES_PER_BODY = 2 * exports.MAX_ENTRIES_PER_CONTAINER;
function hasTooManyEntries(body) {
    let total = 0;
    const open = [body];
    while (open.length > 0) {
        const value = open.pop();
        if (typeof value !== 'object' || value === null)
            continue;
        const entries = Array.isArray(value) ? value : Object.values(value);
        total += entries.length;
        if (entries.length > exports.MAX_ENTRIES_PER_CONTAINER || total > exports.MAX_ENTRIES_PER_BODY)
            return true;
        for (const entry of entries)
            open.push(entry);
    }
    return false;
}
function limitBodyEntries(app) {
    app.getHttpAdapter().getInstance().addHook('preHandler', async (request) => {
        if (hasTooManyEntries(request.body))
            throw new common_1.PayloadTooLargeException('The request body has too many entries');
    });
}
//# sourceMappingURL=body-entry-limit.js.map