"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SyncStop = exports.SYNC_ERROR_CODES = exports.CHECKED_HEIGHTS = void 0;
exports.readBlockHash = readBlockHash;
exports.findReplacedCats = findReplacedCats;
const drizzle_orm_1 = require("drizzle-orm");
const cats_1 = require("../shared/drizzle/schema/cats");
exports.CHECKED_HEIGHTS = 20;
exports.SYNC_ERROR_CODES = ['ord-unavailable', 'cat-unreadable', 'database-error', 'reorg-too-deep', 'unexpected'];
class SyncStop extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}
exports.SyncStop = SyncStop;
async function readBlockHash(ord, height) {
    const hash = await ord.getBlockHash(height);
    if (hash === 'unknown')
        throw new SyncStop('ord-unavailable', `cat21-ord names no block hash for height ${height}`);
    return hash;
}
async function findReplacedCats(drizzle, ord) {
    const [newest] = await drizzle.db.select({ height: (0, drizzle_orm_1.max)(cats_1.cats.blockHeight) }).from(cats_1.cats);
    if (newest.height === null)
        return null;
    const floor = newest.height - exports.CHECKED_HEIGHTS;
    const blocks = await drizzle.db
        .select({ height: cats_1.cats.blockHeight, hash: cats_1.cats.blockHash, from: (0, drizzle_orm_1.min)(cats_1.cats.catNumber), cats: (0, drizzle_orm_1.count)() })
        .from(cats_1.cats)
        .where((0, drizzle_orm_1.gt)(cats_1.cats.blockHeight, floor))
        .groupBy(cats_1.cats.blockHeight, cats_1.cats.blockHash);
    const [below] = await drizzle.db
        .select({ height: cats_1.cats.blockHeight, hash: cats_1.cats.blockHash })
        .from(cats_1.cats)
        .where((0, drizzle_orm_1.lte)(cats_1.cats.blockHeight, floor))
        .orderBy((0, drizzle_orm_1.desc)(cats_1.cats.blockHeight))
        .limit(1);
    const ordHeight = await ord.getBlockHeight();
    if (ordHeight === 'unknown' || ordHeight < newest.height) {
        throw new SyncStop('ord-unavailable', `cat21-ord is at height ${ordHeight}, the newest stored cat at ${newest.height}`);
    }
    const heights = [...new Set([...blocks, ...(below ? [below] : [])].map((b) => b.height))];
    const now = new Map(await Promise.all(heights.map(async (h) => [h, await readBlockHash(ord, h)])));
    const replaced = blocks.filter((b) => b.hash !== now.get(b.height));
    if (below && below.hash !== now.get(below.height)) {
        throw new SyncStop('reorg-too-deep', `the block of the stored cats at height ${below.height} was replaced, deeper than ${exports.CHECKED_HEIGHTS} heights`);
    }
    if (replaced.length === 0)
        return null;
    const height = Math.min(...replaced.map((b) => b.height));
    return { from: Math.min(...replaced.map((b) => b.from ?? 0)), height, hash: now.get(height), floor };
}
//# sourceMappingURL=replaced-blocks.js.map