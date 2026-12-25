import { ConfigService } from '@nestjs/config';
export interface OrdCatDetail {
    id: string;
    number: number;
    minted_by: string | null;
    sat: number | null;
    fee: number;
    height: number;
    block_hash: string | null;
    timestamp: number;
    value: number | null;
    weight: number;
    size: number;
}
export interface OrdInscriptionDetail {
    satpoint: string;
    address: string | null;
}
export interface CatCurrentLocation {
    txid: string;
    vout: number;
    ordinalsAddress: string;
}
export declare class OrdClientService {
    private readonly logger;
    private readonly baseUrl;
    constructor(configService: ConfigService);
    getLatestCatNumber(): Promise<number>;
    getCat(catNumberOrId: number | string): Promise<OrdCatDetail | null>;
    getCatCurrentLocation(catNumber: number): Promise<CatCurrentLocation | null>;
    getCatsAtOutput(txid: string, vout: number): Promise<number[] | null>;
    getBlockHeight(): Promise<number | 'unknown'>;
    getBlockHash(height: number): Promise<string | 'unknown'>;
    private readOrUnknown;
    private fetchJson;
}
export declare function parseSatpoint(satpoint: string): {
    txid: string;
    vout: number;
} | null;
