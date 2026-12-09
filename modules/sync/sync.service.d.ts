import { OnModuleInit } from '@nestjs/common';
import { CacheService } from '../shared/cache/cache.service';
import { DrizzleService } from '../shared/drizzle/drizzle.service';
import { ElectrsClientService } from './electrs-client.service';
import { OrdClientService } from './ord-client.service';
export declare class SyncService implements OnModuleInit {
    private readonly drizzle;
    private readonly ordClient;
    private readonly electrsClient;
    private readonly cache;
    private readonly logger;
    private syncing;
    private localMax;
    private lastSuccessAt;
    private lastErrorAt;
    private lastError;
    constructor(drizzle: DrizzleService, ordClient: OrdClientService, electrsClient: ElectrsClientService, cache: CacheService);
    getSyncHealth(): {
        lastSuccessAt: Date | null;
        lastErrorAt: Date | null;
        lastError: string | null;
    };
    onModuleInit(): Promise<void>;
    private readMintOutputValue;
    private fetchCat;
    backfillMintValue(): Promise<void>;
    private backfillDominantColorCategory;
    handleSync(): Promise<void>;
    sync(): Promise<void>;
    private recomputeRarityForAllCategories;
    private recomputeRarityForCategory;
}
