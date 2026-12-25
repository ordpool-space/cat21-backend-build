import * as btc from '@scure/btc-signer';
import type { BidPrevouts } from "ordpool-sdk/cat21-validation";
import { ElectrsClientService } from '../sync/electrs-client.service';
export declare function inputOutpoint(tx: btc.Transaction, i: number): {
    txid: string;
    vout: number;
} | null;
export declare function readBidPrevouts(chain: Pick<ElectrsClientService, 'getPrevout'>, tx: btc.Transaction): Promise<{
    prevouts: BidPrevouts;
} | {
    missing: 'not-found' | 'unknown';
    input: number;
    outpoint: string;
}>;
