import { BackendNetworkString } from '../shared/backend-network';
import { DrizzleService } from '../shared/drizzle/drizzle.service';
import { OrderbookClosure } from '../shared/drizzle/schema/orderbook-closure';
import { ElectrsClientService } from '../sync/electrs-client.service';
import { OrdClientService } from '../sync/ord-client.service';
import { BidDto, PaginatedBidsDto } from './dto/bid.dto';
import { CreateBidDto } from './dto/create-bid.dto';
export declare const MAX_BUYER_INPUTS = 20;
export declare const MAX_TRACKED_PARENTS = 100;
export declare const MAX_BIDS_PER_OUTPOINT = 100;
export declare class BidsService {
    private readonly drizzle;
    private readonly ordClient;
    private readonly electrsClient;
    private readonly logger;
    private readonly backendNetwork;
    constructor(drizzle: DrizzleService, ordClient: OrdClientService, electrsClient: ElectrsClientService);
    get network(): BackendNetworkString;
    create(dto: CreateBidDto): Promise<BidDto>;
    private replaceAndStore;
    private outpointPredicates;
    private buyerCoins;
    findByOutpoint(network: string, catTxid: string, catVout: number): Promise<BidDto[]>;
    findByOutpointAndBuyer(network: string, catTxid: string, catVout: number, buyerOrdinalsAddress: string): Promise<BidDto | null>;
    findPaginated(itemsPerPage: number, currentPage: number): Promise<PaginatedBidsDto>;
    cancelByOutpointAndBuyer(network: string, catTxid: string, catVout: number, buyerOrdinalsAddress: string): Promise<boolean>;
    private readUnconfirmedFunding;
    archiveIfUnchanged(id: string, psbtBase64: string, closure: OrderbookClosure): Promise<boolean>;
    private archiveWhere;
    unconfirmedSettleTxids(limit: number): Promise<string[]>;
    recordSettleBlock(txid: string, block: {
        height: number;
        time: number;
    }): Promise<void>;
    private rowToDto;
}
