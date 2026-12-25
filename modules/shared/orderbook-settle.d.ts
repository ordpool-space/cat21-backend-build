import type { ElectrsClientService, TxIo } from '../sync/electrs-client.service';
import type { Logger } from '@nestjs/common';
import type { OrderbookClosure } from './drizzle/schema/orderbook-closure';
import { ArchiveFailures } from './archive-failures';
export declare function spendSettlesBid(psbtBase64: string, spend: TxIo): boolean;
export declare function askSaleSats(ask: {
    catTxid: string;
    catVout: number;
    payTo: string;
}, spend: TxIo): number | null;
export declare const ORDERBOOK_CLOSE_CONFIRMATIONS = 2;
export declare function confirmationsAt(tx: TxIo, tip: number): number;
export declare function closesOrder(tx: TxIo, tip: number): boolean;
export declare function readCatUtxoSpend(electrs: Pick<ElectrsClientService, 'getSpendingTx' | 'getTxIo'>, txid: string, vout: number, tip: number): Promise<{
    kind: 'spent';
    spend: TxIo;
} | {
    kind: 'unspent';
} | 'defer'>;
export declare function sameCats(signed: number[], live: number[]): boolean;
export declare function settleClosure(spend: TxIo, saleSats: number | null): OrderbookClosure;
export interface SettleConfirmationStore {
    unconfirmedSettleTxids(limit: number): Promise<string[]>;
    recordSettleBlock(txid: string, block: {
        height: number;
        time: number;
    }): Promise<void>;
}
export declare function confirmArchivedSettles(store: SettleConfirmationStore, electrs: Pick<ElectrsClientService, 'getTxIo'>, limit?: number): Promise<number>;
export declare function beginArchiveRun(store: SettleConfirmationStore, electrs: Pick<ElectrsClientService, 'getTxIo'>, logger: Logger): Promise<ArchiveFailures>;
