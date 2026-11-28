import type { ElectrsClientService, TxIo } from '../sync/electrs-client.service';
import type { OrderbookClosure } from './drizzle/schema/orderbook-closure';
export declare function spendSettlesBid(psbtBase64: string, spend: TxIo): boolean;
export declare function listingSaleSats(listing: {
    catTxid: string;
    catVout: number;
    payTo: string;
}, spend: TxIo): number | null;
export declare function readCatUtxoSpend(electrs: Pick<ElectrsClientService, 'getSpendingTx' | 'getTxIo'>, txid: string, vout: number): Promise<{
    kind: 'spent';
    spend: TxIo;
} | {
    kind: 'unspent';
} | 'defer'>;
export declare function settleClosure(spend: TxIo, saleSats: number | null): OrderbookClosure;
export interface SettleConfirmationStore {
    unconfirmedSettleTxids(limit: number): Promise<string[]>;
    recordSettleBlock(txid: string, block: {
        height: number;
        time: number;
    }): Promise<void>;
}
export declare function confirmArchivedSettles(store: SettleConfirmationStore, electrs: Pick<ElectrsClientService, 'getTxIo'>, limit?: number): Promise<number>;
