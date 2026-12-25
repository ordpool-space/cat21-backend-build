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
var AsksArchiver_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AsksArchiver = void 0;
const common_1 = require("@nestjs/common");
const schedule_1 = require("@nestjs/schedule");
const drizzle_service_1 = require("../shared/drizzle/drizzle.service");
const asks_1 = require("../shared/drizzle/schema/asks");
const orderbook_closure_1 = require("../shared/drizzle/schema/orderbook-closure");
const orderbook_settle_1 = require("../shared/orderbook-settle");
const electrs_client_service_1 = require("../sync/electrs-client.service");
const ord_client_service_1 = require("../sync/ord-client.service");
const asks_service_1 = require("./asks.service");
let AsksArchiver = AsksArchiver_1 = class AsksArchiver {
    constructor(drizzle, ordClient, asksService, electrsClient) {
        this.drizzle = drizzle;
        this.ordClient = ordClient;
        this.asksService = asksService;
        this.electrsClient = electrsClient;
        this.logger = new common_1.Logger(AsksArchiver_1.name);
        this.running = false;
        this.bootTimer = null;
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
        const failures = await (0, orderbook_settle_1.beginArchiveRun)(this.asksService, this.electrsClient, this.logger);
        const tip = await this.electrsClient.getTipHeight();
        if (tip === 'unknown') {
            this.logger.warn('Archive: no tip height from electrs, closing nothing this run');
            failures.throwIfAny(this.logger, 'Asks archive');
            return;
        }
        const allAsks = await this.drizzle.db.select().from(asks_1.asks);
        if (allAsks.length === 0) {
            this.logger.debug('Archive: nothing to check');
            failures.throwIfAny(this.logger, 'Asks archive');
            return;
        }
        let checked = 0;
        let archived = 0;
        let ordErrors = 0;
        let electrsDeferred = 0;
        let disagreed = 0;
        for (const row of allAsks) {
            checked++;
            let current;
            try {
                current = await this.ordClient.getCatCurrentLocation(row.catNumber);
            }
            catch (err) {
                ordErrors++;
                this.logger.warn(`Archive: ord lookup failed for cat #${row.catNumber}: ${err instanceof Error ? err.message : err}`);
                continue;
            }
            if (current && current.txid === row.catTxid && current.vout === row.catVout)
                continue;
            await failures.attempt(`ask ${row.id} (cat #${row.catNumber})`, async () => {
                const closure = await this.closureFor(row, tip);
                if (closure === 'defer') {
                    electrsDeferred++;
                    return;
                }
                if (closure === 'disagree') {
                    if (await this.holdsOtherCats(row, tip)) {
                        await this.archiveIfUnchanged(row, (0, orderbook_closure_1.closureWithoutSettle)('cats-drift'), `other cats on ${row.catTxid}:${row.catVout}`);
                        archived++;
                        return;
                    }
                    disagreed++;
                    this.logger.warn(`Archive: ord says cat #${row.catNumber} left ${row.catTxid}:${row.catVout}, electrs says it is unspent; left open`);
                    return;
                }
                const where = current ? `${current.txid}:${current.vout}` : 'no current location on ord';
                await this.archiveIfUnchanged(row, closure, `cat left ${row.catTxid}:${row.catVout} (${where})`);
                archived++;
            });
        }
        this.logger.log(`Archive: checked=${checked} archived=${archived} ordErrors=${ordErrors} ` +
            `electrsDeferred=${electrsDeferred} disagreed=${disagreed} failed=${failures.count} in ${Date.now() - started}ms`);
        failures.throwIfAny(this.logger, 'Asks archive');
    }
    async closureFor(row, tip) {
        const read = await (0, orderbook_settle_1.readCatUtxoSpend)(this.electrsClient, row.catTxid, row.catVout, tip);
        if (read === 'defer')
            return 'defer';
        if (read.kind === 'unspent')
            return 'disagree';
        return (0, orderbook_settle_1.settleClosure)(read.spend, (0, orderbook_settle_1.askSaleSats)(row, read.spend));
    }
    async holdsOtherCats(row, tip) {
        if ((await this.ordClient.getBlockHeight()) !== tip)
            return false;
        const live = await this.ordClient.getCatsAtOutput(row.catTxid, row.catVout);
        return live !== null && live.length > 0 && !(0, orderbook_settle_1.sameCats)(row.catsOnUtxo, live);
    }
    async archiveIfUnchanged(row, closure, detail) {
        const closed = await this.asksService.archiveByIdIfUnchanged(row.id, row.signedAt, closure);
        if (closed) {
            this.logger.log(`Archive: closed cat #${row.catNumber} as ${closure.reason} — ${detail}`);
        }
        else {
            this.logger.log(`Archive: cat #${row.catNumber} was asked again since the snapshot, left open`);
        }
    }
};
exports.AsksArchiver = AsksArchiver;
__decorate([
    (0, schedule_1.Cron)(schedule_1.CronExpression.EVERY_HOUR),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AsksArchiver.prototype, "runArchive", null);
exports.AsksArchiver = AsksArchiver = AsksArchiver_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [drizzle_service_1.DrizzleService,
        ord_client_service_1.OrdClientService,
        asks_service_1.AsksService,
        electrs_client_service_1.ElectrsClientService])
], AsksArchiver);
//# sourceMappingURL=asks.archiver.js.map