import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DrizzleService } from '../shared/drizzle/drizzle.service';
import { ElectrsClientService } from '../sync/electrs-client.service';
import { OrdClientService } from '../sync/ord-client.service';
import { ListingsService } from './listings.service';
export declare class ListingsArchiver implements OnModuleInit, OnModuleDestroy {
    private readonly drizzle;
    private readonly ordClient;
    private readonly listingsService;
    private readonly electrsClient;
    private readonly logger;
    private running;
    private bootTimer;
    constructor(drizzle: DrizzleService, ordClient: OrdClientService, listingsService: ListingsService, electrsClient: ElectrsClientService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    runArchive(): Promise<void>;
    private runArchiveInner;
    private closureFor;
    private archiveIfUnchanged;
}
