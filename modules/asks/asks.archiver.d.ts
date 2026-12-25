import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DrizzleService } from '../shared/drizzle/drizzle.service';
import { ElectrsClientService } from '../sync/electrs-client.service';
import { OrdClientService } from '../sync/ord-client.service';
import { AsksService } from './asks.service';
export declare class AsksArchiver implements OnModuleInit, OnModuleDestroy {
    private readonly drizzle;
    private readonly ordClient;
    private readonly asksService;
    private readonly electrsClient;
    private readonly logger;
    private running;
    private bootTimer;
    constructor(drizzle: DrizzleService, ordClient: OrdClientService, asksService: AsksService, electrsClient: ElectrsClientService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    runArchive(): Promise<void>;
    private runArchiveInner;
    private closureFor;
    private holdsOtherCats;
    private archiveIfUnchanged;
}
