"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var BidsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BidsService = exports.MAX_TRACKED_PARENTS = exports.MAX_BUYER_INPUTS = void 0;
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const base_1 = require("@scure/base");
const btc = require("@scure/btc-signer");
const drizzle_orm_1 = require("drizzle-orm");
const cat21_validation_1 = require("ordpool-sdk/cat21-validation");
const array_utils_1 = require("../shared/array-utils");
const backend_network_1 = require("../shared/backend-network");
const drizzle_service_1 = require("../shared/drizzle/drizzle.service");
const orderbook_errors_1 = require("../shared/orderbook-errors");
const pagination_1 = require("../shared/pagination");
const retry_on_deadlock_1 = require("../shared/drizzle/retry-on-deadlock");
const bid_funding_1 = require("../shared/drizzle/schema/bid-funding");
const bids_1 = require("../shared/drizzle/schema/bids");
const orderbook_archive_1 = require("../shared/drizzle/schema/orderbook-archive");
const orderbook_closure_1 = require("../shared/drizzle/schema/orderbook-closure");
const electrs_client_service_1 = require("../sync/electrs-client.service");
const ord_client_service_1 = require("../sync/ord-client.service");
const bid_psbt_1 = require("./bid-psbt");
const ORDERBOOK_FLOOR_SATS = 1_000;
exports.MAX_BUYER_INPUTS = 20;
exports.MAX_TRACKED_PARENTS = 100;
const { unconfirmedFunding: _archiverOnly, ...LISTED_BID_COLUMNS } = (0, drizzle_orm_1.getTableColumns)(bids_1.bids);
let BidsService = BidsService_1 = class BidsService {
    constructor(drizzle, ordClient, electrsClient) {
        this.drizzle = drizzle;
        this.ordClient = ordClient;
        this.electrsClient = electrsClient;
        this.logger = new common_1.Logger(BidsService_1.name);
        this.backendNetwork = (0, backend_network_1.readBackendNetworkFromEnv)();
        this.logger.log(`BidsService: BACKEND_NETWORK = ${this.backendNetwork}`);
    }
    get network() {
        return this.backendNetwork;
    }
    async create(dto) {
        if (dto.network !== this.backendNetwork) {
            throw new common_1.BadRequestException({
                code: 'network-mismatch',
                detail: `Bid targets network=${dto.network}; this backend serves ${this.backendNetwork}.`,
            });
        }
        if (!dto.cats.includes(dto.headlineCatNumber)) {
            throw new common_1.BadRequestException({
                code: 'headline-not-in-bundle',
                detail: `headlineCatNumber ${dto.headlineCatNumber} is not a member of cats [${dto.cats.join(',')}]`,
            });
        }
        if (dto.bidSats < ORDERBOOK_FLOOR_SATS) {
            throw new common_1.BadRequestException({
                code: 'bid-below-orderbook-floor',
                detail: `bidSats=${dto.bidSats} is below the orderbook floor of ${ORDERBOOK_FLOOR_SATS} sats. ` +
                    'Very-low-price bids are rejected as spam.',
            });
        }
        let psbtBytes;
        try {
            psbtBytes = base_1.base64.decode(dto.psbtBase64);
        }
        catch (err) {
            throw new common_1.BadRequestException({
                code: 'psbt-malformed',
                detail: `PSBT base64 decode failed: ${err instanceof Error ? err.message : String(err)}`,
            });
        }
        let tx;
        try {
            psbtBytes = (0, bid_psbt_1.publishablePsbt)(psbtBytes);
            tx = btc.Transaction.fromPSBT(psbtBytes, {
                allowUnknowInput: true,
                allowUnknowOutput: true,
            });
        }
        catch (err) {
            throw new common_1.BadRequestException({
                code: 'psbt-malformed',
                detail: `PSBT parse failed: ${err instanceof Error ? err.message : String(err)}`,
            });
        }
        if (tx.inputsLength < 2) {
            throw new common_1.BadRequestException({
                code: 'psbt-shape-invalid',
                detail: 'PSBT must have input 0 = seller cat UTXO plus at least one buyer funding input',
            });
        }
        if (tx.inputsLength > 1 + exports.MAX_BUYER_INPUTS) {
            throw new common_1.BadRequestException({
                code: 'psbt-shape-invalid',
                detail: `PSBT may have at most ${exports.MAX_BUYER_INPUTS} buyer funding inputs`,
            });
        }
        const buyerCoins = this.buyerCoins(tx);
        if (new Set([`${dto.catTxid}:${dto.catVout}`, ...buyerCoins.map((c) => `${c.txid}:${c.vout}`)]).size !== tx.inputsLength) {
            throw new common_1.BadRequestException({
                code: 'psbt-shape-invalid',
                detail: 'PSBT must spend each coin once',
            });
        }
        if (tx.outputsLength < 2 || tx.outputsLength > 3) {
            throw new common_1.BadRequestException({
                code: 'psbt-shape-invalid',
                detail: 'PSBT must have 2 or 3 outputs (cat, seller-payment, optional buyer-change)',
            });
        }
        const sdkNetwork = (0, backend_network_1.toSdkNetwork)(dto.network);
        const sdkResult = (0, cat21_validation_1.validateCat21BidPsbt)({
            psbt: psbtBytes,
            expectedSellerUtxo: { txid: dto.catTxid, vout: dto.catVout },
            floorPriceSats: 0,
            expectedSellerPaymentAddress: dto.sellerPaymentAddress,
            expectedBuyerReceiveAddress: dto.buyerOrdinalsAddress,
            expectedBuyerChangeAddress: dto.buyerPaymentAddress,
            expectedExactPrice: dto.bidSats,
            network: sdkNetwork,
        });
        if (!sdkResult.ok) {
            throw new common_1.BadRequestException({
                code: `psbt-${sdkResult.reason}`,
                detail: sdkResult.detail ?? `SDK validator rejected: ${sdkResult.reason}`,
            });
        }
        const chain = this.electrsClient.readingEachTxOnce();
        const prevouts = new Map();
        for (let i = 0; i < tx.inputsLength; i++) {
            const op = this.inputOutpoint(tx, i);
            if (!op)
                continue;
            const { txid: inpTxid, vout: inpVout } = op;
            const pv = await chain.getPrevout(inpTxid, inpVout);
            if (pv === 'not-found') {
                throw new common_1.BadRequestException({
                    code: 'psbt-buyer-input-unspendable',
                    detail: `PSBT input ${i} (${inpTxid}:${inpVout}) is unspendable — the txid is unknown to ` +
                        'electrs (never broadcast / orphaned) or the vout is out of range.',
                });
            }
            if (pv === 'unknown') {
                throw new common_1.BadRequestException({
                    code: 'prevout-fetch-failed',
                    detail: `Could not read input ${i} (${inpTxid}:${inpVout}) from the chain to verify the ` +
                        'bid signatures. Transient; retry in a moment.',
                });
            }
            prevouts.set(`${inpTxid}:${inpVout}`, pv);
        }
        const sigResult = (0, cat21_validation_1.verifyBidInputSignatures)(psbtBytes, prevouts);
        if (!sigResult.ok) {
            throw new common_1.BadRequestException({
                code: `psbt-${sigResult.reason}`,
                detail: `input ${sigResult.inputIndex}: ${sigResult.detail}`,
            });
        }
        for (let i = 1; i < tx.inputsLength; i++) {
            const op = this.inputOutpoint(tx, i);
            if (!op)
                continue;
            const { txid: inpTxid, vout: inpVout } = op;
            const status = await chain.getOutpointStatus(inpTxid, inpVout);
            if (status === 'spent') {
                throw new common_1.BadRequestException({
                    code: 'psbt-buyer-input-unspendable',
                    detail: `PSBT input ${i} (${inpTxid}:${inpVout}) is unspendable — either the txid is ` +
                        `unknown to electrs (never broadcast / orphaned) or the vout was already spent.`,
                });
            }
        }
        const unconfirmedFunding = await this.readUnconfirmedFunding(chain, tx);
        const liveCats = await (0, orderbook_errors_1.readLiveCatsOrThrow)(this.ordClient, this.logger, dto.catTxid, dto.catVout, '');
        if (!(0, array_utils_1.catsArraysEqual)(liveCats, dto.cats)) {
            throw new common_1.BadRequestException({
                code: 'cats-bundle-drift',
                detail: `Buyer signed for cats=[${dto.cats.join(',')}] but the UTXO now carries ` +
                    `[${liveCats.join(',')}]. Re-bid against the current bundle.`,
            });
        }
        const catsSorted = [...new Set(dto.cats)].sort((a, b) => a - b);
        const bid = {
            network: dto.network,
            catTxid: dto.catTxid,
            catVout: dto.catVout,
            catsOnUtxo: catsSorted,
            headlineCatNumber: dto.headlineCatNumber,
            bidSats: dto.bidSats,
            buyerOrdinalsAddress: dto.buyerOrdinalsAddress,
            buyerPaymentAddress: dto.buyerPaymentAddress,
            sellerPaymentAddress: dto.sellerPaymentAddress,
            psbtBase64: base_1.base64.encode(psbtBytes),
            unconfirmedFunding,
        };
        await (0, retry_on_deadlock_1.retryOnDeadlock)(() => this.replaceAndStore(bid, buyerCoins));
        const persisted = await this.findByOutpointAndBuyer(dto.network, dto.catTxid, dto.catVout, dto.buyerOrdinalsAddress);
        if (!persisted) {
            throw new common_1.BadRequestException({
                code: 'persist-race',
                detail: 'Bid was accepted but disappeared before read-back. Retry.',
            });
        }
        return persisted;
    }
    async replaceAndStore(bid, coins) {
        const newId = (0, node_crypto_1.randomUUID)();
        const claims = coins
            .map((c) => ({ network: bid.network, catTxid: bid.catTxid, catVout: bid.catVout, fundingTxid: c.txid, fundingVout: c.vout, bidId: newId }))
            .sort((a, b) => (a.fundingTxid === b.fundingTxid ? a.fundingVout - b.fundingVout : a.fundingTxid < b.fundingTxid ? -1 : 1));
        const claimed = (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(bid_funding_1.bidFunding.network, bid.network), (0, drizzle_orm_1.eq)(bid_funding_1.bidFunding.catTxid, bid.catTxid), (0, drizzle_orm_1.eq)(bid_funding_1.bidFunding.catVout, bid.catVout), (0, drizzle_orm_1.or)(...coins.map((c) => (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(bid_funding_1.bidFunding.fundingTxid, c.txid), (0, drizzle_orm_1.eq)(bid_funding_1.bidFunding.fundingVout, c.vout)))));
        await this.drizzle.db.transaction(async (tx) => {
            await tx.insert(bid_funding_1.bidFunding).values(claims).onDuplicateKeyUpdate({ set: { bidId: (0, drizzle_orm_1.sql) `${bid_funding_1.bidFunding.bidId}` } });
            const holders = await tx.select({ bidId: bid_funding_1.bidFunding.bidId }).from(bid_funding_1.bidFunding).where(claimed).for('update');
            const replaced = await tx
                .select()
                .from(bids_1.bids)
                .where((0, drizzle_orm_1.and)(...this.outpointPredicates(bid.network, bid.catTxid, bid.catVout), (0, drizzle_orm_1.or)((0, drizzle_orm_1.eq)(bids_1.bids.buyerOrdinalsAddress, bid.buyerOrdinalsAddress), (0, drizzle_orm_1.inArray)(bids_1.bids.id, holders.map((h) => h.bidId)))))
                .for('update');
            if (replaced.length > 0) {
                await tx.insert(orderbook_archive_1.bidsArchive).values(replaced.map((r) => toBidArchiveRow(r, orderbook_closure_1.SUPERSEDED)));
            }
            const others = replaced.filter((r) => r.buyerOrdinalsAddress !== bid.buyerOrdinalsAddress);
            if (others.length > 0)
                await tx.delete(bids_1.bids).where((0, drizzle_orm_1.inArray)(bids_1.bids.id, others.map((r) => r.id)));
            const id = replaced.find((r) => r.buyerOrdinalsAddress === bid.buyerOrdinalsAddress)?.id ?? newId;
            await tx.insert(bids_1.bids).values({ ...bid, id }).onDuplicateKeyUpdate({ set: { ...bid, createdAt: new Date() } });
            const released = [...new Set([...holders.map((h) => h.bidId), ...replaced.map((r) => r.id)])];
            await tx.delete(bid_funding_1.bidFunding).where((0, drizzle_orm_1.inArray)(bid_funding_1.bidFunding.bidId, released));
            await tx.insert(bid_funding_1.bidFunding).values(claims.map((c) => ({ ...c, bidId: id })));
        });
    }
    outpointPredicates(network, catTxid, catVout) {
        return [(0, drizzle_orm_1.eq)(bids_1.bids.network, network), (0, drizzle_orm_1.eq)(bids_1.bids.catTxid, catTxid), (0, drizzle_orm_1.eq)(bids_1.bids.catVout, catVout)];
    }
    inputOutpoint(tx, i) {
        const inp = tx.getInput(i);
        if (!inp.txid)
            return null;
        return { txid: base_1.hex.encode(inp.txid), vout: inp.index ?? 0 };
    }
    buyerCoins(tx) {
        return Array.from({ length: tx.inputsLength - 1 }, (_, i) => this.inputOutpoint(tx, i + 1)).filter((op) => op !== null);
    }
    async findByOutpoint(network, catTxid, catVout) {
        const rows = await this.drizzle.db
            .select(LISTED_BID_COLUMNS)
            .from(bids_1.bids)
            .where((0, drizzle_orm_1.and)(...this.outpointPredicates(network, catTxid, catVout)))
            .orderBy((0, drizzle_orm_1.desc)(bids_1.bids.bidSats), (0, drizzle_orm_1.desc)(bids_1.bids.createdAt), (0, drizzle_orm_1.asc)(bids_1.bids.id));
        return rows.map((r) => this.rowToDto(r));
    }
    async findByOutpointAndBuyer(network, catTxid, catVout, buyerOrdinalsAddress) {
        const rows = await this.drizzle.db
            .select()
            .from(bids_1.bids)
            .where((0, drizzle_orm_1.and)(...this.outpointPredicates(network, catTxid, catVout), (0, drizzle_orm_1.eq)(bids_1.bids.buyerOrdinalsAddress, buyerOrdinalsAddress)))
            .limit(1);
        if (rows.length === 0)
            return null;
        return this.rowToDto(rows[0]);
    }
    async findPaginated(itemsPerPage, currentPage) {
        const offset = (0, pagination_1.paginationOffset)(itemsPerPage, currentPage);
        const [rows, [{ total }]] = await Promise.all([
            this.drizzle.db
                .select()
                .from(bids_1.bids)
                .orderBy((0, drizzle_orm_1.desc)(bids_1.bids.createdAt))
                .limit(itemsPerPage)
                .offset(offset),
            this.drizzle.db.select({ total: (0, drizzle_orm_1.count)() }).from(bids_1.bids),
        ]);
        return {
            total,
            currentPage,
            itemsPerPage,
            items: rows.map((r) => this.rowToDto(r)),
        };
    }
    async cancelByOutpointAndBuyer(network, catTxid, catVout, buyerOrdinalsAddress) {
        return this.archiveWhere((0, drizzle_orm_1.and)(...this.outpointPredicates(network, catTxid, catVout), (0, drizzle_orm_1.eq)(bids_1.bids.buyerOrdinalsAddress, buyerOrdinalsAddress)), orderbook_closure_1.CANCELLED);
    }
    async readUnconfirmedFunding(chain, tx) {
        const found = [];
        const seen = new Set();
        let parentCount = 0;
        for (let i = 1; i < tx.inputsLength; i++) {
            const op = this.inputOutpoint(tx, i);
            if (!op || seen.has(op.txid))
                continue;
            seen.add(op.txid);
            const io = await chain.getTxIo(op.txid);
            if (io === 'unknown' || io === 'not-found') {
                this.logger.warn(`bid funding tx ${op.txid} unreadable, its replacement cannot be tracked`);
                continue;
            }
            if (io.confirmation !== null)
                continue;
            parentCount += io.vin.length;
            if (parentCount > exports.MAX_TRACKED_PARENTS) {
                throw new common_1.BadRequestException({
                    code: 'funding-too-many-inputs',
                    detail: 'The unconfirmed funding has too many inputs. Bid again once it is confirmed.',
                });
            }
            found.push({ txid: op.txid, parents: io.vin.map((v) => ({ txid: v.txid, vout: v.vout })) });
        }
        return found.length > 0 ? found : null;
    }
    async archiveIfUnchanged(id, psbtBase64, closure) {
        return this.archiveWhere((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(bids_1.bids.id, id), (0, drizzle_orm_1.eq)(bids_1.bids.psbtBase64, psbtBase64)), closure);
    }
    async archiveWhere(where, closure) {
        return this.drizzle.db.transaction(async (tx) => {
            const rows = await tx.select().from(bids_1.bids).where(where).for('update');
            if (rows.length === 0)
                return false;
            await tx.insert(orderbook_archive_1.bidsArchive).values(rows.map((r) => toBidArchiveRow(r, closure)));
            const ids = rows.map((r) => r.id);
            await tx.delete(bid_funding_1.bidFunding).where((0, drizzle_orm_1.inArray)(bid_funding_1.bidFunding.bidId, ids));
            await tx.delete(bids_1.bids).where((0, drizzle_orm_1.inArray)(bids_1.bids.id, ids));
            return true;
        });
    }
    async unconfirmedSettleTxids(limit) {
        const rows = await this.drizzle.db
            .selectDistinct({ txid: orderbook_archive_1.bidsArchive.settleTxid })
            .from(orderbook_archive_1.bidsArchive)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.isNotNull)(orderbook_archive_1.bidsArchive.settleTxid), (0, drizzle_orm_1.isNull)(orderbook_archive_1.bidsArchive.settleBlockHeight)))
            .limit(limit);
        return rows.flatMap((r) => (r.txid === null ? [] : [r.txid]));
    }
    async recordSettleBlock(txid, block) {
        await this.drizzle.db
            .update(orderbook_archive_1.bidsArchive)
            .set({ settleBlockHeight: block.height, settleBlockTime: block.time })
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(orderbook_archive_1.bidsArchive.settleTxid, txid), (0, drizzle_orm_1.isNull)(orderbook_archive_1.bidsArchive.settleBlockHeight)));
    }
    rowToDto(row) {
        return {
            id: row.id,
            network: row.network,
            catTxid: row.catTxid,
            catVout: row.catVout,
            cats: row.catsOnUtxo,
            headlineCatNumber: row.headlineCatNumber,
            bidSats: row.bidSats,
            buyerOrdinalsAddress: row.buyerOrdinalsAddress,
            buyerPaymentAddress: row.buyerPaymentAddress,
            sellerPaymentAddress: row.sellerPaymentAddress,
            psbtBase64: row.psbtBase64,
            createdAt: row.createdAt.toISOString(),
        };
    }
};
exports.BidsService = BidsService;
exports.BidsService = BidsService = BidsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [drizzle_service_1.DrizzleService,
        ord_client_service_1.OrdClientService,
        electrs_client_service_1.ElectrsClientService])
], BidsService);
function toBidArchiveRow(row, closure) {
    const { id, ...rest } = row;
    return {
        ...rest,
        bidId: id,
        openedAt: row.createdAt,
        ...(0, orderbook_closure_1.closureColumnValues)(closure),
    };
}
//# sourceMappingURL=bids.service.js.map