import { ConfigService } from '@nestjs/config';
export interface OutspendStatus {
    spent: boolean;
}
export type OutpointStatus = 'spent' | 'unspent' | 'unknown';
export declare class ElectrsClientService {
    private readonly logger;
    private readonly baseUrl;
    private readonly socketPath;
    constructor(configService: ConfigService);
    readingEachTxOnce(): ElectrsClientService;
    private request;
    getOutpointStatus(txid: string, vout: number): Promise<OutpointStatus>;
    private fetchTx;
    private txExists;
    getSpendingTx(txid: string, vout: number): Promise<{
        spent: true;
        txid: string;
    } | {
        spent: false;
    } | 'unknown'>;
    getTxIo(txid: string): Promise<TxIo | 'not-found' | 'unknown'>;
    private getJson;
    getTipHeight(): Promise<number | 'unknown'>;
    isOutpointSpent(txid: string, vout: number): Promise<boolean>;
    getPrevout(txid: string, vout: number): Promise<{
        script: Uint8Array;
        amountSats: number;
    } | 'not-found' | 'unknown'>;
}
export interface TxIo {
    txid: string;
    vin: {
        txid: string;
        vout: number;
        prevoutValue: number;
    }[];
    vout: {
        scriptpubkey: string;
        address: string | null;
        value: number;
    }[];
    confirmation: {
        blockHeight: number;
        blockTime: number;
    } | null;
}
export declare function parseTxIo(body: unknown): TxIo | null;
