"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bidsArchive = exports.asksArchive = void 0;
const node_crypto_1 = require("node:crypto");
const mysql_core_1 = require("drizzle-orm/mysql-core");
const bids_1 = require("./bids");
const asks_1 = require("./asks");
const orderbook_closure_1 = require("./orderbook-closure");
function archiveIndexes(table, t) {
    return [
        (0, mysql_core_1.index)(`idx_${table}_reason_block_time`).on(t.closeReason, t.settleBlockTime),
        (0, mysql_core_1.index)(`idx_${table}_headline_closed`).on(t.headlineCatNumber, t.closedAt),
        (0, mysql_core_1.index)(`idx_${table}_opened_closed`).on(t.openedAt, t.closedAt),
        (0, mysql_core_1.index)(`idx_${table}_block_height`).on(t.settleBlockHeight),
    ];
}
exports.asksArchive = (0, mysql_core_1.mysqlTable)('asks_archive', {
    id: (0, mysql_core_1.varchar)('id', { length: 36 }).primaryKey().$defaultFn(() => (0, node_crypto_1.randomUUID)()),
    askId: (0, mysql_core_1.varchar)('ask_id', { length: 36 }).notNull(),
    ...(0, asks_1.askColumns)(),
    createdAt: (0, mysql_core_1.datetime)('created_at', { mode: 'date', fsp: 3 }).notNull(),
    ...(0, orderbook_closure_1.closureColumns)(),
}, (table) => archiveIndexes('asks_archive', table));
exports.bidsArchive = (0, mysql_core_1.mysqlTable)('bids_archive', {
    id: (0, mysql_core_1.varchar)('id', { length: 36 }).primaryKey().$defaultFn(() => (0, node_crypto_1.randomUUID)()),
    bidId: (0, mysql_core_1.varchar)('bid_id', { length: 36 }).notNull(),
    ...(0, bids_1.bidColumns)(),
    createdAt: (0, mysql_core_1.datetime)('created_at', { mode: 'date', fsp: 3 }).notNull(),
    ...(0, orderbook_closure_1.closureColumns)(),
}, (table) => archiveIndexes('bids_archive', table));
//# sourceMappingURL=orderbook-archive.js.map