"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.retryOnDeadlock = retryOnDeadlock;
const ATTEMPTS = 3;
function isDeadlock(err) {
    if (!(err instanceof Error))
        return false;
    const { code, cause } = err;
    return code === 'ER_LOCK_DEADLOCK' || isDeadlock(cause);
}
async function retryOnDeadlock(transaction) {
    for (let attempt = 1;; attempt++) {
        try {
            return await transaction();
        }
        catch (err) {
            if (attempt === ATTEMPTS || !isDeadlock(err))
                throw err;
        }
    }
}
//# sourceMappingURL=retry-on-deadlock.js.map