"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const listings_pruner_1 = require("./listings.pruner");
const REAL_TXID = 'ab49227cce490e2137872f7d08924187ee4f4bc7e8b3bda7ac63d7bba1d897df';
const OTHER_TXID = 'ff'.repeat(32);
const ORD_ADDR = 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxq7pkrz9';
const row = (over = {}) => ({
    id: 'uuid-x',
    catNumber: 42,
    network: 'mainnet',
    askSats: 21_000,
    payTo: 'bc1q-somewhere',
    catTxid: REAL_TXID,
    catVout: 0,
    ordinalsAddress: ORD_ADDR,
    signedAt: 1_784_400_000,
    signature: 'sig',
    createdAt: new Date(),
    ...over,
});
const SPEND_TXID = 'dd'.repeat(32);
const CAT_VALUE = 2_500;
function spendOf(r, sale, price = 30_000) {
    return {
        txid: SPEND_TXID,
        vin: [{ txid: r.catTxid, vout: r.catVout, prevoutValue: CAT_VALUE }],
        vout: sale
            ? [
                { scriptpubkey: '5120' + '11'.repeat(32), address: 'bc1p-buyer', value: CAT_VALUE },
                { scriptpubkey: '0014' + '22'.repeat(20), address: r.payTo, value: price + CAT_VALUE },
            ]
            : [{ scriptpubkey: '5120' + '11'.repeat(32), address: 'bc1p-elsewhere', value: CAT_VALUE }],
        confirmation: { blockHeight: 900_001, blockTime: 1_795_000_000 },
    };
}
function electrsWith(spending, io) {
    return {
        getSpendingTx: jest.fn().mockResolvedValue(spending),
        getTxIo: jest.fn().mockResolvedValue(io),
    };
}
function listingsSvc() {
    return {
        archiveByIdIfUnchanged: jest.fn().mockResolvedValue(true),
        unconfirmedSettleTxids: jest.fn().mockResolvedValue([]),
        recordSettleBlock: jest.fn(),
    };
}
function drizzleWithRows(rows) {
    return {
        db: {
            select: jest.fn().mockReturnValue({ from: jest.fn().mockResolvedValue(rows) }),
        },
    };
}
describe('ListingsPruner.runPrune', () => {
    it('is a no-op when the table is empty', async () => {
        const drizzle = drizzleWithRows([]);
        const ord = { getCatCurrentLocation: jest.fn() };
        const listings = listingsSvc();
        const pruner = new listings_pruner_1.ListingsPruner(drizzle, ord, listings, electrsWith('unknown'));
        await pruner.runPrune();
        expect(ord.getCatCurrentLocation).not.toHaveBeenCalled();
        expect(listings.archiveByIdIfUnchanged).not.toHaveBeenCalled();
    });
    it('keeps a listing whose current outpoint matches, without asking electrs', async () => {
        const drizzle = drizzleWithRows([row()]);
        const ord = {
            getCatCurrentLocation: jest.fn().mockResolvedValue({ txid: REAL_TXID, vout: 0, ordinalsAddress: ORD_ADDR }),
        };
        const listings = listingsSvc();
        const electrs = electrsWith('unknown');
        const pruner = new listings_pruner_1.ListingsPruner(drizzle, ord, listings, electrs);
        await pruner.runPrune();
        expect(listings.archiveByIdIfUnchanged).not.toHaveBeenCalled();
        expect(electrs.getSpendingTx).not.toHaveBeenCalled();
    });
    it('archives a sold listing (cat moved by a sale to payTo) with settle txid, price and block, guarded by id + signedAt', async () => {
        const r = row({ id: 'uuid-1', signedAt: 111 });
        const drizzle = drizzleWithRows([r]);
        const ord = {
            getCatCurrentLocation: jest.fn().mockResolvedValue({ txid: OTHER_TXID, vout: 0, ordinalsAddress: ORD_ADDR }),
        };
        const listings = listingsSvc();
        const electrs = electrsWith({ spent: true, txid: SPEND_TXID }, spendOf(r, true, 30_000));
        const pruner = new listings_pruner_1.ListingsPruner(drizzle, ord, listings, electrs);
        await pruner.runPrune();
        expect(electrs.getSpendingTx).toHaveBeenCalledWith(REAL_TXID, 0);
        expect(listings.archiveByIdIfUnchanged).toHaveBeenCalledWith('uuid-1', 111, {
            reason: 'sold',
            settleTxid: SPEND_TXID,
            saleSats: 30_000,
            settleBlock: { height: 900_001, time: 1_795_000_000 },
        });
    });
    it('archives a listing whose vout drifted by a non-sale spend as `spent`, with the spend but no price', async () => {
        const r = row({ id: 'uuid-2', signedAt: 222 });
        const drizzle = drizzleWithRows([r]);
        const ord = {
            getCatCurrentLocation: jest.fn().mockResolvedValue({ txid: REAL_TXID, vout: 3, ordinalsAddress: ORD_ADDR }),
        };
        const listings = listingsSvc();
        const electrs = electrsWith({ spent: true, txid: SPEND_TXID }, spendOf(r, false));
        const pruner = new listings_pruner_1.ListingsPruner(drizzle, ord, listings, electrs);
        await pruner.runPrune();
        expect(listings.archiveByIdIfUnchanged).toHaveBeenCalledWith('uuid-2', 222, {
            reason: 'spent',
            settleTxid: SPEND_TXID,
            saleSats: null,
            settleBlock: { height: 900_001, time: 1_795_000_000 },
        });
    });
    it('archives as `unknown` when ord has no location for the cat but electrs reports the outpoint unspent', async () => {
        const r = row({ id: 'uuid-3', signedAt: 333 });
        const drizzle = drizzleWithRows([r]);
        const ord = { getCatCurrentLocation: jest.fn().mockResolvedValue(null) };
        const listings = listingsSvc();
        const pruner = new listings_pruner_1.ListingsPruner(drizzle, ord, listings, electrsWith({ spent: false }));
        await pruner.runPrune();
        expect(listings.archiveByIdIfUnchanged).toHaveBeenCalledWith('uuid-3', 333, {
            reason: 'unknown',
            settleTxid: null,
            saleSats: null,
            settleBlock: null,
        });
    });
    it('leaves a moved listing open when electrs cannot say how the outpoint was spent (retry next tick)', async () => {
        const drizzle = drizzleWithRows([row()]);
        const ord = {
            getCatCurrentLocation: jest.fn().mockResolvedValue({ txid: OTHER_TXID, vout: 0, ordinalsAddress: ORD_ADDR }),
        };
        const listings = listingsSvc();
        const pruner = new listings_pruner_1.ListingsPruner(drizzle, ord, listings, electrsWith('unknown'));
        await pruner.runPrune();
        expect(listings.archiveByIdIfUnchanged).not.toHaveBeenCalled();
    });
    it('does NOT close a listing when ord errors (transient — retry next tick)', async () => {
        const drizzle = drizzleWithRows([row()]);
        const ord = { getCatCurrentLocation: jest.fn().mockRejectedValue(new Error('ord flake')) };
        const listings = listingsSvc();
        const pruner = new listings_pruner_1.ListingsPruner(drizzle, ord, listings, electrsWith('unknown'));
        await pruner.runPrune();
        expect(listings.archiveByIdIfUnchanged).not.toHaveBeenCalled();
    });
    it('processes multiple listings independently — ord flake on one does not abort the rest', async () => {
        const c = row({ id: 'uuid-c', catNumber: 3, signedAt: 3_333, catTxid: 'cc'.repeat(32) });
        const drizzle = drizzleWithRows([
            row({ id: 'uuid-a', catNumber: 1, signedAt: 1_111, catTxid: 'aa'.repeat(32) }),
            row({ id: 'uuid-b', catNumber: 2, signedAt: 2_222, catTxid: 'bb'.repeat(32) }),
            c,
        ]);
        const ord = {
            getCatCurrentLocation: jest.fn()
                .mockResolvedValueOnce({ txid: 'aa'.repeat(32), vout: 0, ordinalsAddress: ORD_ADDR })
                .mockRejectedValueOnce(new Error('flake'))
                .mockResolvedValueOnce({ txid: OTHER_TXID, vout: 0, ordinalsAddress: ORD_ADDR }),
        };
        const listings = listingsSvc();
        const electrs = electrsWith({ spent: true, txid: SPEND_TXID }, spendOf(c, false));
        const pruner = new listings_pruner_1.ListingsPruner(drizzle, ord, listings, electrs);
        await pruner.runPrune();
        expect(listings.archiveByIdIfUnchanged.mock.calls).toEqual([
            ['uuid-c', 3_333, { reason: 'spent', settleTxid: SPEND_TXID, saleSats: null, settleBlock: { height: 900_001, time: 1_795_000_000 } }],
        ]);
    });
    it('records the block of an archived settle tx that has confirmed since, before checking the open book', async () => {
        const drizzle = drizzleWithRows([]);
        const listings = listingsSvc();
        listings.unconfirmedSettleTxids.mockResolvedValue([SPEND_TXID]);
        const electrs = electrsWith('unknown', spendOf(row(), true));
        const pruner = new listings_pruner_1.ListingsPruner(drizzle, { getCatCurrentLocation: jest.fn() }, listings, electrs);
        await pruner.runPrune();
        expect(listings.recordSettleBlock).toHaveBeenCalledWith(SPEND_TXID, { height: 900_001, time: 1_795_000_000 });
    });
    it('archives the second listing when archiving the first throws, then fails the run naming the first', async () => {
        const first = row({ id: 'uuid-fail', catNumber: 1, signedAt: 1_111, catTxid: 'aa'.repeat(32) });
        const second = row({ id: 'uuid-ok', catNumber: 2, signedAt: 2_222, catTxid: 'bb'.repeat(32) });
        const drizzle = drizzleWithRows([first, second]);
        const ord = {
            getCatCurrentLocation: jest.fn().mockResolvedValue({ txid: OTHER_TXID, vout: 0, ordinalsAddress: ORD_ADDR }),
        };
        const listings = listingsSvc();
        listings.archiveByIdIfUnchanged
            .mockRejectedValueOnce(new Error('Incorrect datetime value'))
            .mockResolvedValueOnce(true);
        const electrs = electrsWith({ spent: true, txid: SPEND_TXID }, spendOf(second, false));
        const pruner = new listings_pruner_1.ListingsPruner(drizzle, ord, listings, electrs);
        const run = pruner.runPrune();
        await expect(run).rejects.toBeInstanceOf(AggregateError);
        await expect(run).rejects.toThrow('Listings prune: 1 row(s) failed: listing uuid-fail (cat #1)');
        expect(listings.archiveByIdIfUnchanged.mock.calls.map(([id]) => id)).toEqual(['uuid-fail', 'uuid-ok']);
        await expect(listings.archiveByIdIfUnchanged.mock.results[1].value).resolves.toBe(true);
    });
    it('is re-entrancy safe — a second runPrune call while the first is still active is a no-op', async () => {
        let releaseFirst;
        const firstFromPromise = new Promise((resolve) => { releaseFirst = resolve; });
        const fromMock = jest.fn()
            .mockReturnValueOnce(firstFromPromise)
            .mockReturnValueOnce(Promise.resolve([]));
        const drizzle = { db: { select: jest.fn().mockReturnValue({ from: fromMock }) } };
        const ord = { getCatCurrentLocation: jest.fn() };
        const listings = listingsSvc();
        const pruner = new listings_pruner_1.ListingsPruner(drizzle, ord, listings, electrsWith('unknown'));
        const inflight = pruner.runPrune();
        await pruner.runPrune();
        await new Promise((r) => setImmediate(r));
        expect(fromMock).toHaveBeenCalledTimes(1);
        releaseFirst([]);
        await inflight;
        await pruner.runPrune();
        expect(fromMock).toHaveBeenCalledTimes(2);
    });
});
//# sourceMappingURL=listings.pruner.spec.js.map