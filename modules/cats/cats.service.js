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
var CatsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CatsService = exports.SEARCH_QUERIES_WAITING = exports.SEARCH_QUERY_SLOTS = exports.RARITY_ORDER = exports.SEARCH_CACHE_MAX_ENTRIES = exports.SEARCH_CACHE_TTL_MS = void 0;
exports.searchFiltersKey = searchFiltersKey;
exports.buildSearchWhere = buildSearchWhere;
const common_1 = require("@nestjs/common");
const drizzle_orm_1 = require("drizzle-orm");
const ordpool_parser_1 = require("ordpool-parser");
const build_commit_1 = require("../../build-commit");
const render_fonts_1 = require("../../render-fonts");
const cache_service_1 = require("../shared/cache/cache.service");
const expiring_cache_1 = require("../shared/cache/expiring-cache");
const categories_1 = require("../shared/categories");
const drizzle_service_1 = require("../shared/drizzle/drizzle.service");
const cats_1 = require("../shared/drizzle/schema/cats");
const query_slots_1 = require("../shared/query-slots");
const sync_service_1 = require("../sync/sync.service");
const RARITY_THRESHOLDS = {
    top10: 10,
    top100: 100,
    top1k: 1000,
};
const SYNC_STALL_SECONDS = 300;
exports.SEARCH_CACHE_TTL_MS = 60_000;
exports.SEARCH_CACHE_MAX_ENTRIES = 1_000;
const SEARCH_FIELDS = [
    'eyes', 'pose', 'expression', 'pattern', 'background', 'crown',
    'glasses', 'category', 'gender', 'color', 'genesis', 'rarity',
];
function searchFiltersKey(filters) {
    return SEARCH_FIELDS
        .map((field) => {
        const values = filters[field];
        return values && values.length > 0 ? `${field}=${[...new Set(values)].sort().join(',')}` : '';
    })
        .filter((part) => part !== '')
        .join('&');
}
exports.RARITY_ORDER = [cats_1.cats.rarityUnranked, cats_1.cats.rarityRank, cats_1.cats.catNumber];
exports.SEARCH_QUERY_SLOTS = 6;
exports.SEARCH_QUERIES_WAITING = 300;
let CatsService = CatsService_1 = class CatsService {
    constructor(drizzle, cache, sync) {
        this.drizzle = drizzle;
        this.cache = cache;
        this.sync = sync;
        this.logger = new common_1.Logger(CatsService_1.name);
        this.startedAt = Date.now();
        this.searchSlots = new query_slots_1.QuerySlots(exports.SEARCH_QUERY_SLOTS, exports.SEARCH_QUERIES_WAITING);
        this.searchSummaries = new expiring_cache_1.ExpiringCache(exports.SEARCH_CACHE_TTL_MS, exports.SEARCH_CACHE_MAX_ENTRIES);
        this.searchPages = new expiring_cache_1.ExpiringCache(exports.SEARCH_CACHE_TTL_MS, exports.SEARCH_CACHE_MAX_ENTRIES);
    }
    getHealth() {
        return {
            status: 'ok',
            timestamp: new Date().toISOString(),
            uptimeSec: Math.floor((Date.now() - this.startedAt) / 1000),
            version: process.env.npm_package_version ?? '0.1.0',
            commit: build_commit_1.BUILD_COMMIT,
            memoryMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
            cache: this.cache.getStats(),
        };
    }
    async getExtendedHealth() {
        const pingStart = Date.now();
        let reachable = false;
        let latencyMs = null;
        let dbError = null;
        try {
            await this.drizzle.db.execute((0, drizzle_orm_1.sql) `SELECT 1`);
            reachable = true;
            latencyMs = Date.now() - pingStart;
        }
        catch (e) {
            dbError = 'database-error';
            this.logger.error('Health check: database ping failed', e);
        }
        const syncHealth = this.sync.getSyncHealth();
        const now = Date.now();
        const secondsSinceLastSuccess = syncHealth.lastSuccessAt
            ? Math.floor((now - syncHealth.lastSuccessAt.getTime()) / 1000)
            : null;
        const stalled = secondsSinceLastSuccess === null || secondsSinceLastSuccess > SYNC_STALL_SECONDS;
        const imageText = (await (0, render_fonts_1.renderFontsReady)()) ? 'ok' : 'boxes';
        let status;
        if (!reachable) {
            status = 'down';
        }
        else if (stalled || imageText === 'boxes') {
            status = 'degraded';
        }
        else {
            status = 'ok';
        }
        return {
            status,
            timestamp: new Date().toISOString(),
            uptimeSec: Math.floor((now - this.startedAt) / 1000),
            version: process.env.npm_package_version ?? '0.1.0',
            memoryMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
            database: { reachable, latencyMs, error: dbError },
            imageText,
            sync: {
                lastSuccessAt: syncHealth.lastSuccessAt?.toISOString() ?? null,
                lastErrorAt: syncHealth.lastErrorAt?.toISOString() ?? null,
                lastError: syncHealth.lastError,
                secondsSinceLastSuccess,
                stalled,
            },
            cache: this.cache.getStats(),
        };
    }
    async getStatus() {
        await this.ensureTotalsPrimed();
        return {
            totalCats: this.cache.getTotalCatCount(),
            lastSyncedCatNumber: this.cache.getLastSyncedCatNumber(),
            proofOfCatWork: this.cache.getProofOfCatWork(),
        };
    }
    async getCatByNumber(catNumber) {
        await this.ensureTotalsPrimed();
        const cached = this.cache.getCachedCat(catNumber);
        if (cached)
            return cached;
        return this.readCat((0, drizzle_orm_1.eq)(cats_1.cats.catNumber, catNumber));
    }
    async getCatByTxHash(txHash) {
        await this.ensureTotalsPrimed();
        const catNumber = this.cache.getCachedCatNumberByTxHash(txHash);
        if (catNumber !== undefined) {
            const cached = this.cache.getCachedCat(catNumber);
            if (cached)
                return cached;
        }
        return this.readCat((0, drizzle_orm_1.eq)(cats_1.cats.txHash, txHash));
    }
    async readCat(where) {
        const [cat] = await this.readCats(where);
        return cat ?? null;
    }
    readCats(where) {
        return this.cache.readAndKeep(async () => (await this.drizzle.db.select().from(cats_1.cats).where(where)).map((row) => this.mapToDto(row)), (found) => found.forEach((cat) => this.cache.setCachedCat(cat)));
    }
    async getCats(itemsPerPage, currentPage) {
        await this.ensureTotalsPrimed();
        const catNumbers = this.cache.computeCatNumbersForPage(itemsPerPage, currentPage);
        const total = this.cache.getTotalCatCount();
        if (catNumbers.length === 0) {
            return { cats: [], total, currentPage, itemsPerPage };
        }
        const catsFromCache = new Map();
        const missingNumbers = [];
        for (const n of catNumbers) {
            const cached = this.cache.getCachedCat(n);
            if (cached) {
                catsFromCache.set(n, cached);
            }
            else {
                missingNumbers.push(n);
            }
        }
        if (missingNumbers.length > 0) {
            for (const cat of await this.readCats((0, drizzle_orm_1.inArray)(cats_1.cats.catNumber, missingNumbers)))
                catsFromCache.set(cat.catNumber, cat);
        }
        const dtos = catNumbers
            .map((n) => catsFromCache.get(n))
            .filter((c) => c !== undefined);
        return {
            cats: dtos,
            total,
            currentPage,
            itemsPerPage,
        };
    }
    async getCatNumbers(itemsPerPage, currentPage, sort = 'newest') {
        await this.ensureTotalsPrimed();
        const total = this.cache.getTotalCatCount();
        if (sort === 'rarity') {
            const offset = (currentPage - 1) * itemsPerPage;
            if (offset >= total) {
                return { catNumbers: [], total, currentPage, itemsPerPage };
            }
            const rows = await this.drizzle.db
                .select({ catNumber: cats_1.cats.catNumber })
                .from(cats_1.cats)
                .orderBy(...exports.RARITY_ORDER)
                .limit(itemsPerPage)
                .offset(offset);
            return {
                catNumbers: rows.map((r) => r.catNumber),
                total,
                currentPage,
                itemsPerPage,
            };
        }
        const catNumbers = this.cache.computeCatNumbersForPage(itemsPerPage, currentPage);
        return {
            catNumbers,
            total,
            currentPage,
            itemsPerPage,
        };
    }
    async searchCatNumbers(filters, itemsPerPage, currentPage, sort = 'newest') {
        await this.ensureTotalsPrimed();
        const where = buildSearchWhere(filters);
        const offset = (currentPage - 1) * itemsPerPage;
        const filtersKey = searchFiltersKey(filters);
        const orderClause = sort === 'rarity'
            ? exports.RARITY_ORDER
            : [(0, drizzle_orm_1.desc)(cats_1.cats.catNumber)];
        const [summary, catNumbers] = await Promise.all([
            this.searchSummaries.getOrLoad(filtersKey, async () => {
                const [[totalRow], facets] = await Promise.all([
                    this.searchSlots.run(() => this.drizzle.db.select({ count: (0, drizzle_orm_1.count)() }).from(cats_1.cats).where(where)),
                    this.searchFacets(filters),
                ]);
                return { total: totalRow.count, facets };
            }),
            this.searchPages.getOrLoad(`${filtersKey}|${sort}|${itemsPerPage}|${currentPage}`, async () => {
                if (offset >= this.cache.getTotalCatCount())
                    return [];
                const rows = await this.searchSlots.run(() => this.drizzle.db
                    .select({ catNumber: cats_1.cats.catNumber })
                    .from(cats_1.cats)
                    .where(where)
                    .orderBy(...orderClause)
                    .limit(itemsPerPage)
                    .offset(offset));
                return rows.map((r) => r.catNumber);
            }),
        ]);
        const single = filters.category?.length === 1 ? filters.category[0] : null;
        const categoryTotal = single ? categoryPopulation(single, this.cache.getLastSyncedCatNumber()) : null;
        return {
            catNumbers,
            total: summary.total,
            currentPage,
            itemsPerPage,
            facets: summary.facets,
            categoryTotal,
        };
    }
    async searchFacets(filters) {
        const columnFacets = [
            { key: 'eyes', column: cats_1.cats.laserEyes },
            { key: 'pose', column: cats_1.cats.designPose },
            { key: 'expression', column: cats_1.cats.designExpression },
            { key: 'pattern', column: cats_1.cats.designPattern },
            { key: 'background', column: cats_1.cats.background },
            { key: 'crown', column: cats_1.cats.crown },
            { key: 'glasses', column: cats_1.cats.glasses },
            { key: 'color', column: cats_1.cats.dominantColorCategory },
            { key: 'gender', column: cats_1.cats.gender },
            { key: 'category', column: cats_1.cats.category },
        ];
        const columnPromises = columnFacets.map(async ({ key, column }) => {
            const where = buildSearchWhere({ ...filters, [key]: undefined });
            const rows = await this.searchSlots.run(() => this.drizzle.db
                .select({ value: column, count: (0, drizzle_orm_1.count)() })
                .from(cats_1.cats)
                .where(where)
                .groupBy(column));
            const counts = {};
            for (const r of rows) {
                if (r.value !== null && r.value !== '')
                    counts[r.value] = r.count;
            }
            return [key, counts];
        });
        const genesisPromise = (async () => {
            const where = buildSearchWhere({ ...filters, genesis: undefined });
            const rows = await this.searchSlots.run(() => this.drizzle.db
                .select({ value: cats_1.cats.genesis, count: (0, drizzle_orm_1.count)() })
                .from(cats_1.cats)
                .where(where)
                .groupBy(cats_1.cats.genesis));
            const counts = {};
            for (const r of rows)
                counts[r.value ? 'genesis' : 'normal'] = r.count;
            return ['genesis', counts];
        })();
        const rarityPromise = (async () => {
            const baseWhere = buildSearchWhere({ ...filters, rarity: undefined });
            const entries = await Promise.all(Object.entries(RARITY_THRESHOLDS).map(async ([label, threshold]) => {
                const clause = baseWhere
                    ? (0, drizzle_orm_1.and)(baseWhere, (0, drizzle_orm_1.lte)(cats_1.cats.rarityRank, threshold))
                    : (0, drizzle_orm_1.lte)(cats_1.cats.rarityRank, threshold);
                const [row] = await this.searchSlots.run(() => this.drizzle.db
                    .select({ count: (0, drizzle_orm_1.count)() })
                    .from(cats_1.cats)
                    .where(clause));
                return [label, row?.count ?? 0];
            }));
            return ['rarity', Object.fromEntries(entries)];
        })();
        const all = await Promise.all([...columnPromises, genesisPromise, rarityPromise]);
        return Object.fromEntries(all);
    }
    async randomCatNumber(filters) {
        const where = buildSearchWhere(filters);
        const [countRow] = await this.searchSlots.run(() => this.drizzle.db
            .select({ count: (0, drizzle_orm_1.count)() })
            .from(cats_1.cats)
            .where(where));
        if (countRow.count === 0)
            return null;
        const offset = Math.floor(Math.random() * countRow.count);
        const [row] = await this.searchSlots.run(() => this.drizzle.db
            .select({ catNumber: cats_1.cats.catNumber })
            .from(cats_1.cats)
            .where(where)
            .limit(1)
            .offset(offset));
        return row?.catNumber ?? null;
    }
    ensureTotalsPrimed() {
        if (this.cache.hasTotals())
            return Promise.resolve();
        this.priming ??= this.primeTotals().finally(() => { this.priming = undefined; });
        return this.priming;
    }
    async primeTotals() {
        await this.cache.readAndKeep(() => this.drizzle.db
            .select({
            totalCats: (0, drizzle_orm_1.count)(),
            lastSyncedCatNumber: (0, drizzle_orm_1.max)(cats_1.cats.catNumber),
            proofOfCatWork: (0, drizzle_orm_1.sum)(cats_1.cats.fee),
        })
            .from(cats_1.cats), ([result]) => {
            this.cache.setTotals(result.totalCats, result.lastSyncedCatNumber ?? -1);
            this.cache.setProofOfCatWork(Number(result.proofOfCatWork ?? 0));
        });
    }
    async findSamplesByFeeRate(rates) {
        if (rates.length === 0)
            return [];
        const tolerance = 0.5;
        const neighbours = rates.flatMap((rate, i) => [
            (0, drizzle_orm_1.sql) `(SELECT ${i} AS i, ${cats_1.cats.catNumber} AS catNumber, ${cats_1.cats.feeRate} AS feeRate FROM ${cats_1.cats}
        WHERE ${cats_1.cats.feeRate} >= ${rate - tolerance} AND ${cats_1.cats.feeRate} <= ${rate} ORDER BY ${cats_1.cats.feeRate} DESC LIMIT 1)`,
            (0, drizzle_orm_1.sql) `(SELECT ${i} AS i, ${cats_1.cats.catNumber} AS catNumber, ${cats_1.cats.feeRate} AS feeRate FROM ${cats_1.cats}
        WHERE ${cats_1.cats.feeRate} > ${rate} AND ${cats_1.cats.feeRate} < ${rate + tolerance} ORDER BY ${cats_1.cats.feeRate} LIMIT 1)`,
        ]);
        const [rows] = (await this.drizzle.db.execute(drizzle_orm_1.sql.join(neighbours, (0, drizzle_orm_1.sql) ` UNION ALL `)));
        const nearest = new Map();
        for (const row of rows) {
            const i = Number(row.i);
            const distance = Math.abs(row.feeRate - rates[i]);
            if (distance < (nearest.get(i)?.distance ?? Infinity))
                nearest.set(i, { catNumber: row.catNumber, distance });
        }
        return rates.map((feeRate, i) => ({ feeRate, catNumber: nearest.get(i)?.catNumber ?? null }));
    }
    async getCatSvg(catNumber, blockHash) {
        const [row] = await this.drizzle.db
            .select({
            txHash: cats_1.cats.txHash,
            weight: cats_1.cats.weight,
            fee: cats_1.cats.fee,
            blockHash: cats_1.cats.blockHash,
        })
            .from(cats_1.cats)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(cats_1.cats.catNumber, catNumber), (0, drizzle_orm_1.eq)(cats_1.cats.blockHash, blockHash)));
        if (!row)
            return null;
        const parsed = ordpool_parser_1.Cat21ParserService.parse({
            txid: row.txHash,
            locktime: 21,
            weight: row.weight,
            fee: row.fee,
            status: { block_hash: row.blockHash },
        });
        return parsed?.getImage() ?? null;
    }
    mapToDto(row) {
        return {
            id: row.id,
            catNumber: row.catNumber,
            txHash: row.txHash,
            blockHash: row.blockHash,
            blockHeight: row.blockHeight,
            mintedAt: row.mintedAt.toISOString(),
            mintedBy: row.mintedBy,
            fee: row.fee,
            weight: row.weight,
            size: row.size,
            feeRate: row.feeRate,
            sat: row.sat,
            value: row.value,
            category: row.category,
            genesis: row.genesis,
            catColors: row.catColors,
            gender: row.gender,
            designIndex: row.designIndex,
            designPose: row.designPose,
            designExpression: row.designExpression,
            designPattern: row.designPattern,
            designFacing: row.designFacing,
            laserEyes: row.laserEyes,
            background: row.background,
            backgroundColors: row.backgroundColors,
            crown: row.crown,
            glasses: row.glasses,
            glassesColors: row.glassesColors,
            rarityBits: row.rarityBits,
            rarityRank: row.rarityRank,
            rarityCategoryTotal: categoryPopulation(row.category, this.cache.getLastSyncedCatNumber()),
        };
    }
};
exports.CatsService = CatsService;
exports.CatsService = CatsService = CatsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [drizzle_service_1.DrizzleService,
        cache_service_1.CacheService,
        sync_service_1.SyncService])
], CatsService);
function categoryPopulation(category, lastSynced) {
    const range = categories_1.CATEGORY_RANGES[category];
    if (!range)
        return null;
    const [min, max, full] = range;
    if (lastSynced < min)
        return 0;
    if (lastSynced >= max)
        return full;
    return lastSynced - min + 1;
}
function buildSearchWhere(filters) {
    const clauses = [];
    if (filters.eyes?.length)
        clauses.push((0, drizzle_orm_1.inArray)(cats_1.cats.laserEyes, filters.eyes));
    if (filters.pose?.length)
        clauses.push((0, drizzle_orm_1.inArray)(cats_1.cats.designPose, filters.pose));
    if (filters.expression?.length)
        clauses.push((0, drizzle_orm_1.inArray)(cats_1.cats.designExpression, filters.expression));
    if (filters.pattern?.length)
        clauses.push((0, drizzle_orm_1.inArray)(cats_1.cats.designPattern, filters.pattern));
    if (filters.background?.length)
        clauses.push((0, drizzle_orm_1.inArray)(cats_1.cats.background, filters.background));
    if (filters.crown?.length)
        clauses.push((0, drizzle_orm_1.inArray)(cats_1.cats.crown, filters.crown));
    if (filters.glasses?.length)
        clauses.push((0, drizzle_orm_1.inArray)(cats_1.cats.glasses, filters.glasses));
    if (filters.color?.length)
        clauses.push((0, drizzle_orm_1.inArray)(cats_1.cats.dominantColorCategory, filters.color));
    if (filters.gender?.length)
        clauses.push((0, drizzle_orm_1.inArray)(cats_1.cats.gender, filters.gender));
    if (filters.category?.length) {
        clauses.push((0, drizzle_orm_1.inArray)(cats_1.cats.category, filters.category));
    }
    if (filters.genesis?.length) {
        const wantsGenesis = filters.genesis.includes('genesis');
        const wantsNormal = filters.genesis.includes('normal');
        if (wantsGenesis && !wantsNormal)
            clauses.push((0, drizzle_orm_1.eq)(cats_1.cats.genesis, true));
        else if (wantsNormal && !wantsGenesis)
            clauses.push((0, drizzle_orm_1.eq)(cats_1.cats.genesis, false));
    }
    if (filters.rarity?.length) {
        const thresholds = filters.rarity
            .map((v) => RARITY_THRESHOLDS[v])
            .filter((t) => t !== undefined);
        if (thresholds.length > 0) {
            clauses.push((0, drizzle_orm_1.lte)(cats_1.cats.rarityRank, Math.max(...thresholds)));
        }
    }
    if (clauses.length === 0)
        return undefined;
    if (clauses.length === 1)
        return clauses[0];
    return (0, drizzle_orm_1.and)(...clauses);
}
//# sourceMappingURL=cats.service.js.map