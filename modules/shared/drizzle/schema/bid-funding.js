"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bidFunding = void 0;
const mysql_core_1 = require("drizzle-orm/mysql-core");
exports.bidFunding = (0, mysql_core_1.mysqlTable)('bid_funding', {
    network: (0, mysql_core_1.varchar)('network', { length: 16 }).notNull(),
    catTxid: (0, mysql_core_1.varchar)('cat_txid', { length: 64 }).notNull(),
    catVout: (0, mysql_core_1.int)('cat_vout').notNull(),
    fundingTxid: (0, mysql_core_1.varchar)('funding_txid', { length: 64 }).notNull(),
    fundingVout: (0, mysql_core_1.int)('funding_vout').notNull(),
    bidId: (0, mysql_core_1.varchar)('bid_id', { length: 36 }).notNull(),
}, (table) => [
    (0, mysql_core_1.primaryKey)({
        name: 'bid_funding_coin',
        columns: [table.network, table.catTxid, table.catVout, table.fundingTxid, table.fundingVout],
    }),
    (0, mysql_core_1.index)('idx_bid_funding_bid').on(table.bidId),
]);
//# sourceMappingURL=bid-funding.js.map