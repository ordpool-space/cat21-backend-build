import type { DrizzleService } from '../shared/drizzle/drizzle.service';
import type { OrdClientService } from './ord-client.service';
export declare const CHECKED_HEIGHTS = 20;
export declare const SYNC_ERROR_CODES: readonly ["ord-unavailable", "cat-unreadable", "database-error", "reorg-too-deep", "unexpected"];
export type SyncErrorCode = (typeof SYNC_ERROR_CODES)[number];
export declare class SyncStop extends Error {
    readonly code: SyncErrorCode;
    constructor(code: SyncErrorCode, message: string);
}
export interface ReplacedCats {
    from: number;
    height: number;
    hash: string;
    floor: number;
}
export declare function readBlockHash(ord: Pick<OrdClientService, 'getBlockHash'>, height: number): Promise<string>;
export declare function findReplacedCats(drizzle: Pick<DrizzleService, 'db'>, ord: Pick<OrdClientService, 'getBlockHash' | 'getBlockHeight'>): Promise<ReplacedCats | null>;
