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
var SyncService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SyncService = void 0;
const common_1 = require("@nestjs/common");
const schedule_1 = require("@nestjs/schedule");
const drizzle_orm_1 = require("drizzle-orm");
const ordpool_parser_1 = require("ordpool-parser");
const cache_service_1 = require("../shared/cache/cache.service");
const categories_1 = require("../shared/categories");
const drizzle_service_1 = require("../shared/drizzle/drizzle.service");
const cats_1 = require("../shared/drizzle/schema/cats");
const electrs_client_service_1 = require("./electrs-client.service");
const ord_client_service_1 = require("./ord-client.service");
const replaced_blocks_1 = require("./replaced-blocks");
const sync_interval_1 = require("./sync-interval");
const BATCH_SIZE = 50;
const MINT_VALUE_BACKFILL_PAGE = 200;
const MINT_VALUE_BACKFILL_CONCURRENCY = 8;
function mintTxidOf(detail) {
    return detail.id.replace(/i\d+$/, '');
}
let SyncService = SyncService_1 = class SyncService {
    constructor(drizzle, ordClient, electrsClient, cache) {
        this.drizzle = drizzle;
        this.ordClient = ordClient;
        this.electrsClient = electrsClient;
        this.cache = cache;
        this.logger = new common_1.Logger(SyncService_1.name);
        this.syncing = false;
        this.localMax = -1;
        this.lastSuccessAt = null;
        this.lastErrorAt = null;
        this.lastError = null;
    }
    getSyncHealth() {
        return {
            lastSuccessAt: this.lastSuccessAt,
            lastErrorAt: this.lastErrorAt,
            lastError: this.lastError,
        };
    }
    async onModuleInit() {
        this.backfillDominantColorCategory()
            .then(() => this.recomputeRarityForAllCategories())
            .catch((e) => {
            this.logger.warn(`Boot-time backfill failed: ${e instanceof Error ? e.message : String(e)}`);
        });
        this.backfillMintValue().catch((e) => {
            this.logger.warn(`Mint-value backfill failed: ${e instanceof Error ? e.message : String(e)}`);
        });
    }
    async readMintOutputValue(txid) {
        const tx = await this.electrsClient.getTxIo(txid);
        if (tx === 'not-found' || tx === 'unknown') {
            throw new Error(`electrs could not read mint tx ${txid} (${tx})`);
        }
        const first = tx.vout[0];
        if (!first) {
            throw new Error(`mint tx ${txid} has no outputs`);
        }
        return first.value;
    }
    async fetchCat(n) {
        const detail = await this.ordClient.getCat(n);
        if (!detail)
            return null;
        return { detail, mintValue: await this.readMintOutputValue(mintTxidOf(detail)) };
    }
    toRow({ detail, mintValue }) {
        const blockHash = detail.block_hash;
        if (!blockHash) {
            throw new Error(`Cat #${detail.number} has no block_hash`);
        }
        const txid = mintTxidOf(detail);
        const parsed = ordpool_parser_1.Cat21ParserService.parse({
            txid,
            locktime: 21,
            weight: detail.weight,
            fee: detail.fee,
            status: { block_hash: blockHash },
        });
        const traits = parsed?.getTraits();
        const feeRate = detail.fee / (detail.weight / 4);
        const dominantColorCategory = (0, ordpool_parser_1.getCatColorCategory)(txid, blockHash, feeRate);
        return {
            catNumber: detail.number,
            txHash: txid,
            blockHash,
            blockHeight: detail.height,
            mintedAt: new Date(detail.timestamp * 1000),
            mintedBy: detail.minted_by,
            fee: detail.fee,
            weight: detail.weight,
            size: detail.size,
            feeRate,
            sat: detail.sat,
            value: mintValue,
            category: (0, categories_1.deriveCategory)(detail.number),
            genesis: traits?.genesis ?? false,
            catColors: traits?.catColors ?? [],
            gender: traits?.gender ?? '',
            designIndex: traits?.designIndex,
            designPose: traits?.designPose,
            designExpression: traits?.designExpression,
            designPattern: traits?.designPattern,
            designFacing: traits?.designFacing,
            laserEyes: traits?.laserEyes,
            background: traits?.background,
            backgroundColors: traits?.backgroundColors ?? [],
            crown: traits?.crown,
            glasses: traits?.glasses,
            glassesColors: traits?.glassesColors ?? [],
            dominantColorCategory,
        };
    }
    async backfillMintValue() {
        let after = -1;
        let filled = 0;
        let failed = 0;
        while (true) {
            const rows = await this.drizzle.db
                .select({ catNumber: cats_1.cats.catNumber, txHash: cats_1.cats.txHash })
                .from(cats_1.cats)
                .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.isNull)(cats_1.cats.value), (0, drizzle_orm_1.gt)(cats_1.cats.catNumber, after)))
                .orderBy((0, drizzle_orm_1.asc)(cats_1.cats.catNumber))
                .limit(MINT_VALUE_BACKFILL_PAGE);
            if (rows.length === 0)
                break;
            for (let i = 0; i < rows.length; i += MINT_VALUE_BACKFILL_CONCURRENCY) {
                const chunk = rows.slice(i, i + MINT_VALUE_BACKFILL_CONCURRENCY);
                const results = await Promise.allSettled(chunk.map((r) => this.readMintOutputValue(r.txHash)));
                for (let j = 0; j < chunk.length; j++) {
                    const r = results[j];
                    if (r.status === 'rejected') {
                        failed++;
                        this.logger.warn(`Mint-value backfill: cat #${chunk[j].catNumber} left NULL: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
                        continue;
                    }
                    await this.drizzle.db
                        .update(cats_1.cats)
                        .set({ value: r.value })
                        .where((0, drizzle_orm_1.eq)(cats_1.cats.catNumber, chunk[j].catNumber));
                    filled++;
                }
            }
            after = rows[rows.length - 1].catNumber;
            this.logger.log(`Mint-value backfill: ${filled} filled, ${failed} left NULL (up to #${after})`);
            if (rows.length < MINT_VALUE_BACKFILL_PAGE)
                break;
        }
        if (filled > 0 || failed > 0) {
            this.logger.log(`Mint-value backfill complete: ${filled} filled, ${failed} left NULL`);
        }
    }
    async backfillDominantColorCategory() {
        const BACKFILL_BATCH = 500;
        let total = 0;
        while (true) {
            const rows = await this.drizzle.db
                .select({
                catNumber: cats_1.cats.catNumber,
                txHash: cats_1.cats.txHash,
                blockHash: cats_1.cats.blockHash,
                feeRate: cats_1.cats.feeRate,
            })
                .from(cats_1.cats)
                .where((0, drizzle_orm_1.isNull)(cats_1.cats.dominantColorCategory))
                .limit(BACKFILL_BATCH);
            if (rows.length === 0)
                break;
            const byCategory = new Map();
            for (const row of rows) {
                const category = (0, ordpool_parser_1.getCatColorCategory)(row.txHash, row.blockHash, row.feeRate);
                const bucket = byCategory.get(category) ?? [];
                bucket.push(row.catNumber);
                byCategory.set(category, bucket);
            }
            for (const [category, catNumbers] of byCategory) {
                await this.drizzle.db
                    .update(cats_1.cats)
                    .set({ dominantColorCategory: category })
                    .where((0, drizzle_orm_1.inArray)(cats_1.cats.catNumber, catNumbers));
            }
            total += rows.length;
            this.logger.log(`Dominant-color backfill: updated ${total} cats so far`);
            if (rows.length < BACKFILL_BATCH)
                break;
        }
        if (total > 0) {
            this.logger.log(`Dominant-color backfill complete: ${total} cats updated`);
        }
    }
    async handleSync() {
        await this.sync();
    }
    async sync() {
        if (this.syncing) {
            this.logger.debug('Sync already in progress, skipping');
            return;
        }
        this.syncing = true;
        let failsWith = 'database-error';
        try {
            if (this.localMax < 0) {
                const [result] = await this.drizzle.db
                    .select({ maxCatNumber: (0, drizzle_orm_1.max)(cats_1.cats.catNumber) })
                    .from(cats_1.cats);
                this.localMax = result.maxCatNumber ?? -1;
            }
            await this.repairReplacedCats();
            failsWith = 'ord-unavailable';
            const remoteMax = await this.ordClient.getLatestCatNumber();
            failsWith = 'unexpected';
            if (remoteMax <= this.localMax) {
                this.logger.debug(`Already up to date (local: #${this.localMax}, remote: #${remoteMax})`);
                this.lastSuccessAt = new Date();
                return;
            }
            const totalToSync = remoteMax - this.localMax;
            this.logger.log(`Syncing cats #${this.localMax + 1} to #${remoteMax} (${totalToSync} cats)`);
            let nextCatNumber = this.localMax + 1;
            let insertedCount = 0;
            let firstMissing = null;
            while (nextCatNumber <= remoteMax) {
                const batchEnd = Math.min(nextCatNumber + BATCH_SIZE, remoteMax + 1);
                const numbers = Array.from({ length: batchEnd - nextCatNumber }, (_, i) => nextCatNumber + i);
                const settled = await Promise.allSettled(numbers.map((n) => this.fetchCat(n)));
                const details = [];
                for (let i = 0; i < settled.length; i++) {
                    const r = settled[i];
                    const detail = r.status === 'fulfilled' ? r.value : null;
                    if (detail === null) {
                        firstMissing = numbers[i];
                        const reason = r.status === 'rejected'
                            ? (r.reason instanceof Error ? r.reason.message : String(r.reason))
                            : 'null (ord 404)';
                        this.logger.error(`sync: ord could not resolve cat #${firstMissing} (${reason}). ` +
                            `CAT-21 numbering is contiguous — refusing to advance past this gap. ` +
                            `Will retry next tick; if this persists, check ord health.`);
                        break;
                    }
                    details.push(detail);
                }
                if (details.length === 0)
                    break;
                const rows = details.map((cat) => this.toRow(cat));
                failsWith = 'database-error';
                await this.drizzle.db.insert(cats_1.cats).values(rows);
                failsWith = 'unexpected';
                const batchMax = rows[rows.length - 1].catNumber;
                this.cache.onNewCatsSynced(batchMax);
                insertedCount += details.length;
                nextCatNumber += details.length;
                if (insertedCount % 100 < BATCH_SIZE) {
                    this.logger.log(`Synced ${insertedCount}/${totalToSync} cats (up to #${nextCatNumber - 1})`);
                }
                if (firstMissing !== null)
                    break;
            }
            this.localMax = nextCatNumber - 1;
            this.cache.onNewCatsSynced(this.localMax);
            failsWith = 'database-error';
            await this.refreshProofOfCatWork();
            failsWith = 'unexpected';
            if (firstMissing !== null) {
                this.logger.warn(`Sync partial: ${insertedCount} new cats (synced up to #${this.localMax}, ` +
                    `stopped at #${firstMissing}; remote tip is #${remoteMax}). Retrying next tick.`);
                this.lastErrorAt = new Date();
                this.lastError = 'cat-unreadable';
            }
            else {
                this.logger.log(`Sync complete: ${insertedCount} new cats (synced up to #${remoteMax})`);
                this.lastSuccessAt = new Date();
            }
            if (insertedCount > 0)
                await this.rerankAfterSync();
        }
        catch (error) {
            this.lastErrorAt = new Date();
            this.lastError = error instanceof replaced_blocks_1.SyncStop ? error.code : failsWith;
            this.localMax = -1;
            this.logger.error('Sync failed', error);
        }
        finally {
            this.syncing = false;
        }
    }
    async repairReplacedCats() {
        const replaced = await (0, replaced_blocks_1.findReplacedCats)(this.drizzle, this.ordClient);
        if (!replaced)
            return;
        const { from, height, hash, floor } = replaced;
        const tip = await this.ordClient.getBlockHeight();
        if (tip === 'unknown')
            throw new replaced_blocks_1.SyncStop('ord-unavailable', 'cat21-ord names no block height');
        const tipHash = await (0, replaced_blocks_1.readBlockHash)(this.ordClient, tip);
        const newMax = await this.readFromOrd(() => this.ordClient.getLatestCatNumber());
        if (newMax < from - 1)
            throw new replaced_blocks_1.SyncStop('ord-unavailable', `cat21-ord lists cats up to #${newMax}, expected at least #${from - 1}`);
        const rows = [];
        for (let first = from; first <= newMax; first += BATCH_SIZE) {
            const numbers = Array.from({ length: Math.min(BATCH_SIZE, newMax - first + 1) }, (_, i) => first + i);
            for (const cat of await this.readFromOrd(() => Promise.all(numbers.map((n) => this.fetchCat(n))))) {
                if (!cat)
                    throw new replaced_blocks_1.SyncStop('ord-unavailable', `cat21-ord lists cats up to #${newMax} but not every one from #${from}`);
                rows.push(this.toRow(cat));
            }
        }
        if ((await (0, replaced_blocks_1.readBlockHash)(this.ordClient, height)) !== hash || (await (0, replaced_blocks_1.readBlockHash)(this.ordClient, tip)) !== tipHash) {
            throw new replaced_blocks_1.SyncStop('ord-unavailable', 'the chain changed while the replaced cats were read');
        }
        const removed = await this.drizzle.db.transaction(async (tx) => {
            const [result] = await tx.delete(cats_1.cats).where((0, drizzle_orm_1.and)((0, drizzle_orm_1.gte)(cats_1.cats.catNumber, from), (0, drizzle_orm_1.gt)(cats_1.cats.blockHeight, floor)));
            for (let i = 0; i < rows.length; i += BATCH_SIZE)
                await tx.insert(cats_1.cats).values(rows.slice(i, i + BATCH_SIZE));
            return result.affectedRows;
        });
        this.localMax = newMax;
        this.cache.onCatsReplaced(from, this.localMax);
        this.logger.warn(`Blocks from height ${height} on were replaced: ${removed} stored cats from #${from} on removed, ${rows.length} stored anew`);
        await this.refreshProofOfCatWork();
        await this.rerankAfterSync();
    }
    async readFromOrd(read) {
        try {
            return await read();
        }
        catch (err) {
            throw new replaced_blocks_1.SyncStop('ord-unavailable', err instanceof Error ? err.message : String(err));
        }
    }
    async refreshProofOfCatWork() {
        const [sumResult] = await this.drizzle.db
            .select({ proofOfCatWork: (0, drizzle_orm_1.sum)(cats_1.cats.fee) })
            .from(cats_1.cats);
        this.cache.setProofOfCatWork(Number(sumResult.proofOfCatWork ?? 0));
    }
    async rerankAfterSync() {
        await this.recomputeRarityForAllCategories().catch((e) => {
            this.logger.warn(`Rarity recompute after sync failed: ${e instanceof Error ? e.message : String(e)}`);
        });
    }
    async recomputeRarityForAllCategories() {
        for (const category of categories_1.CATEGORIES) {
            await this.recomputeRarityForCategory(category);
        }
    }
    async recomputeRarityForCategory(category) {
        const rows = await this.drizzle.db
            .select({
            catNumber: cats_1.cats.catNumber,
            genesis: cats_1.cats.genesis,
            gender: cats_1.cats.gender,
            designPose: cats_1.cats.designPose,
            designExpression: cats_1.cats.designExpression,
            designPattern: cats_1.cats.designPattern,
            designFacing: cats_1.cats.designFacing,
            laserEyes: cats_1.cats.laserEyes,
            background: cats_1.cats.background,
            crown: cats_1.cats.crown,
            glasses: cats_1.cats.glasses,
            dominantColorCategory: cats_1.cats.dominantColorCategory,
        })
            .from(cats_1.cats)
            .where((0, drizzle_orm_1.eq)(cats_1.cats.category, category));
        if (rows.length === 0)
            return;
        const tokens = rows.map((r) => ({
            id: r.catNumber,
            attrs: {
                genesis: r.genesis ? 'true' : 'false',
                gender: r.gender,
                pose: r.designPose,
                expression: r.designExpression,
                pattern: r.designPattern,
                facing: r.designFacing,
                eyes: r.laserEyes,
                background: r.background,
                crown: r.crown,
                glasses: r.glasses,
                color: r.dominantColorCategory ?? 'none',
            },
        }));
        const ranked = (0, ordpool_parser_1.scoreAndRank)(tokens, { tiebreaker: (a, b) => a - b });
        for (const r of ranked) {
            await this.drizzle.db
                .update(cats_1.cats)
                .set({ rarityBits: r.bits, rarityRank: r.rank })
                .where((0, drizzle_orm_1.eq)(cats_1.cats.catNumber, r.id));
            this.cache.invalidateCat(r.id);
        }
        this.logger.log(`Rarity recomputed for category ${category}: ${ranked.length} cats ranked`);
    }
};
exports.SyncService = SyncService;
__decorate([
    (0, schedule_1.Interval)((0, sync_interval_1.readSyncIntervalMsFromEnv)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], SyncService.prototype, "handleSync", null);
exports.SyncService = SyncService = SyncService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [drizzle_service_1.DrizzleService,
        ord_client_service_1.OrdClientService,
        electrs_client_service_1.ElectrsClientService,
        cache_service_1.CacheService])
], SyncService);
//# sourceMappingURL=sync.service.js.map