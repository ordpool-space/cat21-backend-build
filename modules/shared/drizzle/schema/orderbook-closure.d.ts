export declare const ORDERBOOK_CLOSE_REASONS: readonly ["sold", "spent", "cats-drift", "funding-spent", "funding-replaced", "invalid-psbt", "cancelled", "superseded", "unknown"];
export type OrderbookCloseReason = (typeof ORDERBOOK_CLOSE_REASONS)[number];
export interface OrderbookClosure {
    reason: OrderbookCloseReason;
    settleTxid: string | null;
    saleSats: number | null;
    settleBlock: {
        height: number;
        time: number;
    } | null;
}
export declare function closureColumns(): {
    closeReason: import("drizzle-orm").NotNull<import("drizzle-orm/mysql-core").MySqlVarCharBuilderInitial<"close_reason", ["sold", "spent", "cats-drift", "funding-spent", "funding-replaced", "invalid-psbt", "cancelled", "superseded", "unknown"], 16>>;
    settleTxid: import("drizzle-orm/mysql-core").MySqlVarCharBuilderInitial<"settle_txid", [string, ...string[]], 64>;
    saleSats: import("drizzle-orm/mysql-core").MySqlBigInt53BuilderInitial<"sale_sats">;
    settleBlockHeight: import("drizzle-orm/mysql-core").MySqlIntBuilderInitial<"settle_block_height">;
    settleBlockTime: import("drizzle-orm/mysql-core").MySqlBigInt53BuilderInitial<"settle_block_time">;
    openedAt: import("drizzle-orm").NotNull<import("drizzle-orm/mysql-core").MySqlDateTimeBuilderInitial<"opened_at">>;
    closedAt: import("drizzle-orm").HasRuntimeDefault<import("drizzle-orm").HasDefault<import("drizzle-orm").NotNull<import("drizzle-orm/mysql-core").MySqlDateTimeBuilderInitial<"closed_at">>>>;
};
export declare const CANCELLED: OrderbookClosure;
export declare const SUPERSEDED: OrderbookClosure;
export declare function closureWithoutSettle(reason: OrderbookCloseReason): OrderbookClosure;
export declare function closureColumnValues(closure: OrderbookClosure): {
    closeReason: "sold" | "spent" | "cats-drift" | "funding-spent" | "funding-replaced" | "invalid-psbt" | "cancelled" | "superseded" | "unknown";
    settleTxid: string | null;
    saleSats: number | null;
    settleBlockHeight: number | null;
    settleBlockTime: number | null;
};
