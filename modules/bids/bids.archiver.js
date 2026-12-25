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
var BidsArchiver_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BidsArchiver = exports.PARENT_LOOKUPS_PER_RUN = void 0;
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const schedule_1 = require("@nestjs/schedule");
const base_1 = require("@scure/base");
const btc = require("@scure/btc-signer");
const cat21_validation_1 = require("ordpool-sdk/cat21-validation");
const drizzle_service_1 = require("../shared/drizzle/drizzle.service");
const bids_1 = require("../shared/drizzle/schema/bids");
const orderbook_closure_1 = require("../shared/drizzle/schema/orderbook-closure");
const orderbook_settle_1 = require("../shared/orderbook-settle");
const electrs_client_service_1 = require("../sync/electrs-client.service");
const ord_client_service_1 = require("../sync/ord-client.service");
const bid_prevouts_1 = require("./bid-prevouts");
const bids_service_1 = require("./bids.service");
exports.PARENT_LOOKUPS_PER_RUN = 25;
const CLOSING_REASONS = new Set(['duplicate-input', 'inputs-below-outputs', 'fee-below-minimum']);
let BidsArchiver = BidsArchiver_1 = class BidsArchiver {
    constructor(drizzle, ordClient, electrsClient, bidsService) {
        this.drizzle = drizzle;
        this.ordClient = ordClient;
        this.electrsClient = electrsClient;
        this.bidsService = bidsService;
        this.logger = new common_1.Logger(BidsArchiver_1.name);
        this.running = false;
        this.bootTimer = null;
        this.nextParent = new Map();
        this.addsUp = new Map();
    }
    onModuleInit() {
        this.bootTimer = setTimeout(() => {
            this.bootTimer = null;
            this.runArchive().catch((err) => {
                this.logger.error('Initial archive run failed', err instanceof Error ? err.stack : err);
            });
        }, 60_000);
    }
    onModuleDestroy() {
        if (this.bootTimer !== null) {
            clearTimeout(this.bootTimer);
            this.bootTimer = null;
        }
    }
    async runArchive() {
        if (this.running) {
            this.logger.debug('Archive: previous run still active, skipping this tick');
            return;
        }
        this.running = true;
        try {
            await this.runArchiveInner();
        }
        finally {
            this.running = false;
        }
    }
    async runArchiveInner() {
        const started = Date.now();
        const failures = await (0, orderbook_settle_1.beginArchiveRun)(this.bidsService, this.electrsClient, this.logger);
        const tip = await this.electrsClient.getTipHeight();
        if (tip === 'unknown') {
            this.logger.warn('Archive: no tip height from electrs, closing nothing this run');
            failures.throwIfAny(this.logger, 'Bids archive');
            return;
        }
        const allBids = await this.drizzle.db.select().from(bids_1.bids);
        if (allBids.length === 0) {
            this.logger.debug('Archive: nothing to check');
            failures.throwIfAny(this.logger, 'Bids archive');
            return;
        }
        const grouped = new Map();
        for (const row of allBids) {
            const key = `${row.catTxid}:${row.catVout}`;
            const arr = grouped.get(key) ?? [];
            arr.push(row);
            grouped.set(key, arr);
        }
        const openIds = new Set(allBids.map((b) => b.id));
        const nextParent = new Map([...this.nextParent].filter(([id]) => openIds.has(id)));
        for (const id of this.addsUp.keys())
            if (!openIds.has(id))
                this.addsUp.delete(id);
        const reads = { tip, outspends: new Map(), deepSpends: new Map(), nextParent };
        let checked = 0;
        let archivedSellerSide = 0;
        let archivedBuyerSide = 0;
        let ordErrors = 0;
        let electrsDeferred = 0;
        let disagreed = 0;
        for (const [outpoint, group] of grouped) {
            const [txid, voutStr] = outpoint.split(':');
            const vout = Number(voutStr);
            let live;
            try {
                live = await this.ordClient.getCatsAtOutput(txid, vout);
            }
            catch (err) {
                ordErrors++;
                this.logger.warn(`Archive: ord /output lookup failed for ${outpoint}: ${err instanceof Error ? err.message : err}`);
                continue;
            }
            if (live === null || live.length === 0) {
                const read = await (0, orderbook_settle_1.readCatUtxoSpend)(this.electrsClient, txid, vout, tip);
                if (read === 'defer') {
                    electrsDeferred += group.length;
                    continue;
                }
                if (read.kind === 'unspent') {
                    disagreed += group.length;
                    this.logger.warn(`Archive: ord lists no cat on ${outpoint}, electrs says it is unspent; bids left open`);
                    continue;
                }
                for (const row of group) {
                    checked++;
                    const closure = (0, orderbook_settle_1.settleClosure)(read.spend, (0, orderbook_settle_1.spendSettlesBid)(row.psbtBase64, read.spend) ? row.bidSats : null);
                    await this.archiveRow(failures, row, closure, `seller-side: signed=[${row.catsOnUtxo.join(',')}], live=[]`);
                    archivedSellerSide++;
                }
                continue;
            }
            for (const row of group) {
                checked++;
                if (!(0, orderbook_settle_1.sameCats)(row.catsOnUtxo, live)) {
                    if ((await this.ordClient.getBlockHeight()) !== tip) {
                        disagreed++;
                        this.logger.warn(`Archive: ord lists other cats on ${outpoint} but is not at electrs' height ${tip}; bid ${row.id} left open`);
                        continue;
                    }
                    await this.archiveRow(failures, row, (0, orderbook_closure_1.closureWithoutSettle)('cats-drift'), `seller-side: signed=[${row.catsOnUtxo.join(',')}], live=[${live.join(',')}]`);
                    archivedSellerSide++;
                    continue;
                }
                let buyerInputsAllLive;
                try {
                    buyerInputsAllLive = await this.checkBuyerInputsLive(row.psbtBase64, reads);
                }
                catch (err) {
                    this.logger.warn(`Archive: failed to parse PSBT for bid ${row.id}: ${err instanceof Error ? err.message : err}`);
                    await this.archiveRow(failures, row, (0, orderbook_closure_1.closureWithoutSettle)('invalid-psbt'), 'PSBT parse failed');
                    archivedBuyerSide++;
                    continue;
                }
                if (buyerInputsAllLive === false) {
                    await this.archiveRow(failures, row, (0, orderbook_closure_1.closureWithoutSettle)('funding-spent'), 'at least one buyer funding UTXO spent');
                    archivedBuyerSide++;
                    continue;
                }
                const replaced = await this.replacedFundingTxid(row, reads);
                if (replaced !== null) {
                    await this.archiveRow(failures, row, (0, orderbook_closure_1.closureWithoutSettle)('funding-replaced'), `funding tx ${replaced} can never confirm: a confirmed tx spent one of its inputs`);
                    archivedBuyerSide++;
                    continue;
                }
                const unconfirmable = await this.whyUnconfirmable(row);
                if (unconfirmable !== null) {
                    await this.archiveRow(failures, row, (0, orderbook_closure_1.closureWithoutSettle)('invalid-psbt'), unconfirmable);
                    archivedBuyerSide++;
                }
            }
        }
        this.nextParent = reads.nextParent;
        this.logger.log(`Archive: checked=${checked} archivedSellerSide=${archivedSellerSide} ` +
            `archivedBuyerSide=${archivedBuyerSide} ordErrors=${ordErrors} ` +
            `electrsDeferred=${electrsDeferred} disagreed=${disagreed} failed=${failures.count} in ${Date.now() - started}ms`);
        failures.throwIfAny(this.logger, 'Bids archive');
    }
    async checkBuyerInputsLive(psbtBase64, reads) {
        const bytes = base_1.base64.decode(psbtBase64);
        const tx = btc.Transaction.fromPSBT(bytes, {
            allowUnknowInput: true,
            allowUnknowOutput: true,
        });
        if (tx.inputsLength < 2)
            return null;
        for (let i = 1; i < tx.inputsLength; i++) {
            const inp = tx.getInput(i);
            if (!inp.txid)
                continue;
            const txid = base_1.hex.encode(inp.txid);
            const vout = inp.index ?? 0;
            const outspend = await this.readOutspend(txid, vout, reads);
            if (outspend === 'unknown' || !outspend.spent)
                continue;
            if (await this.isDeepSpend(outspend.txid, reads))
                return false;
        }
        return true;
    }
    async readOutspend(txid, vout, reads) {
        const key = `${txid}:${vout}`;
        const known = reads.outspends.get(key);
        if (known !== undefined)
            return known;
        const outspend = await this.electrsClient.getSpendingTx(txid, vout);
        reads.outspends.set(key, outspend);
        return outspend;
    }
    async isDeepSpend(txid, reads) {
        const known = reads.deepSpends.get(txid);
        if (known !== undefined)
            return known;
        const spend = await this.electrsClient.getTxIo(txid);
        const deep = spend === 'unknown' || spend === 'not-found' ? null : (0, orderbook_settle_1.closesOrder)(spend, reads.tip);
        reads.deepSpends.set(txid, deep);
        return deep;
    }
    async replacedFundingTxid(row, reads) {
        const parents = (row.unconfirmedFunding ?? []).flatMap((f) => f.parents.map((p) => ({ ...p, funding: f.txid })));
        if (parents.length === 0)
            return null;
        const start = (this.nextParent.get(row.id) ?? 0) % parents.length;
        const standing = new Set();
        let lookups = 0;
        let step = 0;
        for (; step < parents.length && lookups < exports.PARENT_LOOKUPS_PER_RUN; step++) {
            const parent = parents[(start + step) % parents.length];
            if (standing.has(parent.funding))
                continue;
            lookups++;
            const outspend = await this.readOutspend(parent.txid, parent.vout, reads);
            if (outspend === 'unknown' || !outspend.spent)
                continue;
            if (outspend.txid === parent.funding) {
                standing.add(parent.funding);
                continue;
            }
            if (await this.isDeepSpend(outspend.txid, reads))
                return parent.funding;
        }
        reads.nextParent.set(row.id, (start + step) % parents.length);
        return null;
    }
    async whyUnconfirmable(row) {
        const psbtHash = (0, node_crypto_1.createHash)('sha256').update(row.psbtBase64).digest('hex');
        if (this.addsUp.get(row.id) === psbtHash)
            return null;
        const bytes = base_1.base64.decode(row.psbtBase64);
        const tx = btc.Transaction.fromPSBT(bytes, { allowUnknowInput: true, allowUnknowOutput: true });
        const read = await (0, bid_prevouts_1.readBidPrevouts)(this.electrsClient.readingEachTxOnce(), tx);
        if ('missing' in read) {
            this.logger.warn(`Archive: value of ${read.outpoint} is ${read.missing}, sums of bid ${row.id} not checked this run`);
            return null;
        }
        const checked = (0, cat21_validation_1.verifyBidCanConfirm)(bytes, read.prevouts);
        if (!checked.ok) {
            const why = `${checked.reason}: ${checked.detail}`;
            if (CLOSING_REASONS.has(checked.reason))
                return why;
            this.logger.warn(`Archive: sums of bid ${row.id} not checked, bid left open (${why})`);
            return null;
        }
        this.addsUp.set(row.id, psbtHash);
        return null;
    }
    async archiveRow(failures, row, closure, detail) {
        await failures.attempt(`bid ${row.id} on ${row.catTxid}:${row.catVout}`, async () => {
            const closed = await this.bidsService.archiveIfUnchanged(row.id, row.psbtBase64, closure);
            const who = `bid on ${row.catTxid}:${row.catVout} from buyer ${row.buyerOrdinalsAddress}`;
            if (closed) {
                this.logger.log(`Archive: closed ${who} as ${closure.reason} — ${detail}`);
            }
            else {
                this.logger.log(`Archive: ${who} was re-posted since the snapshot, left open`);
            }
        });
    }
};
exports.BidsArchiver = BidsArchiver;
__decorate([
    (0, schedule_1.Cron)(schedule_1.CronExpression.EVERY_HOUR),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], BidsArchiver.prototype, "runArchive", null);
exports.BidsArchiver = BidsArchiver = BidsArchiver_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [drizzle_service_1.DrizzleService,
        ord_client_service_1.OrdClientService,
        electrs_client_service_1.ElectrsClientService,
        bids_service_1.BidsService])
], BidsArchiver);
//# sourceMappingURL=bids.archiver.js.map