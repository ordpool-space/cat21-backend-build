import { DrizzleService } from '../shared/drizzle/drizzle.service';
import { OrderbookClosure } from '../shared/drizzle/schema/orderbook-closure';
import { ElectrsClientService } from '../sync/electrs-client.service';
import { OrdClientService } from '../sync/ord-client.service';
import { CreateAskDto } from './dto/create-ask.dto';
import { AskDto, PaginatedAsksDto } from './dto/ask.dto';
export declare class AsksService {
    private readonly drizzle;
    private readonly ordClient;
    private readonly electrsClient;
    private readonly logger;
    private readonly backendNetwork;
    constructor(drizzle: DrizzleService, ordClient: OrdClientService, electrsClient: ElectrsClientService);
    create(dto: CreateAskDto, sellerOrdinalsAddress: string): Promise<AskDto>;
    findByCatNumber(catNumber: number): Promise<AskDto | null>;
    findByOutpoint(network: string, catTxid: string, catVout: number): Promise<AskDto | null>;
    findPaginated(itemsPerPage: number, currentPage: number): Promise<PaginatedAsksDto>;
    archiveByCatNumber(catNumber: number, closure: OrderbookClosure): Promise<boolean>;
    cancelByCatNumberIfOwnedBy(catNumber: number, ordinalsAddress: string): Promise<boolean>;
    archiveByIdIfUnchanged(id: string, signedAt: number, closure: OrderbookClosure): Promise<boolean>;
    private archiveWhere;
    unconfirmedSettleTxids(limit: number): Promise<string[]>;
    recordSettleBlock(txid: string, block: {
        height: number;
        time: number;
    }): Promise<void>;
    private rowToDto;
}
