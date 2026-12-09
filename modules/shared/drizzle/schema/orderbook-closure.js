"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUPERSEDED = exports.CANCELLED = exports.ORDERBOOK_CLOSE_REASONS = void 0;
exports.closureColumns = closureColumns;
exports.closureWithoutSettle = closureWithoutSettle;
exports.closureColumnValues = closureColumnValues;
const mysql_core_1 = require("drizzle-orm/mysql-core");
exports.ORDERBOOK_CLOSE_REASONS = [
    'sold',
    'spent',
    'cats-drift',
    'funding-spent',
    'funding-replaced',
    'invalid-psbt',
    'cancelled',
    'superseded',
    'unknown',
];
function closureColumns() {
    return {
        closeReason: (0, mysql_core_1.varchar)('close_reason', { length: 16, enum: exports.ORDERBOOK_CLOSE_REASONS }).notNull(),
        settleTxid: (0, mysql_core_1.varchar)('settle_txid', { length: 64 }),
        saleSats: (0, mysql_core_1.bigint)('sale_sats', { mode: 'number' }),
        settleBlockHeight: (0, mysql_core_1.int)('settle_block_height'),
        settleBlockTime: (0, mysql_core_1.bigint)('settle_block_time', { mode: 'number' }),
        openedAt: (0, mysql_core_1.datetime)('opened_at', { mode: 'date', fsp: 3 }).notNull(),
        closedAt: (0, mysql_core_1.datetime)('closed_at', { mode: 'date', fsp: 3 })
            .notNull()
            .$defaultFn(() => new Date()),
    };
}
exports.CANCELLED = Object.freeze({ reason: 'cancelled', settleTxid: null, saleSats: null, settleBlock: null });
exports.SUPERSEDED = Object.freeze({ reason: 'superseded', settleTxid: null, saleSats: null, settleBlock: null });
function closureWithoutSettle(reason) {
    return { reason, settleTxid: null, saleSats: null, settleBlock: null };
}
function closureColumnValues(closure) {
    return {
        closeReason: closure.reason,
        settleTxid: closure.settleTxid,
        saleSats: closure.saleSats,
        settleBlockHeight: closure.settleBlock?.height ?? null,
        settleBlockTime: closure.settleBlock?.time ?? null,
    };
}
//# sourceMappingURL=orderbook-closure.js.map