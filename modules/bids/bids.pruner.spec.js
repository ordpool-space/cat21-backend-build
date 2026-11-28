"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const base_1 = require("@scure/base");
const btc = require("@scure/btc-signer");
const testing_1 = require("ordpool-sdk/testing");
const bids_pruner_1 = require("./bids.pruner");
const REAL_TXID = 'ab49227cce490e2137872f7d08924187ee4f4bc7e8b3bda7ac63d7bba1d897df';
const BUYER_A = 'bc1p-buyer-a';
const BUYER_B = 'bc1p-buyer-b';
const FUND_TXID_LIVE = 'aa'.repeat(32);
const FUND_TXID_SPENT = 'bb'.repeat(32);
let rowPsbt = '';
const row = (over = {}) => ({
    id: 'uuid-x',
    network: 'mainnet',
    catTxid: REAL_TXID,
    catVout: 0,
    catsOnUtxo: [42],
    headlineCatNumber: 42,
    bidSats: 21_000,
    buyerOrdinalsAddress: BUYER_A,
    buyerPaymentAddress: 'bc1q-pay',
    sellerPaymentAddress: 'bc1q-seller-pay',
    psbtBase64: rowPsbt,
    createdAt: new Date(),
    ...over,
});
function drizzleWithRows(rows) {
    return {
        db: {
            select: jest.fn().mockReturnValue({ from: jest.fn().mockResolvedValue(rows) }),
        },
    };
}
function stubPsbt(buyerFundingTxids) {
    rowPsbt = (0, testing_1.buildSignedTestBuyOffer)({
        sellerUtxo: { txid: REAL_TXID, vout: 0, value: 546 },
        buyerFunding: buyerFundingTxids.map((txid, i) => ({ txid, vout: i, value: 50_000 })),
    }).base64;
}
const SETTLE_TXID = 'dd'.repeat(32);
const SETTLE_BLOCK = { blockHeight: 900_003, blockTime: 1_795_001_200 };
function ioOf(psbt) {
    const tx = btc.Transaction.fromPSBT(base_1.base64.decode(psbt), { allowUnknowInput: true, allowUnknowOutput: true });
    const vin = Array.from({ length: tx.inputsLength }, (_, i) => {
        const inp = tx.getInput(i);
        return { txid: base_1.hex.encode(inp.txid ?? new Uint8Array()), vout: inp.index ?? 0, prevoutValue: Number(inp.witnessUtxo?.amount ?? 0n) };
    });
    const vout = Array.from({ length: tx.outputsLength }, (_, i) => {
        const out = tx.getOutput(i);
        return { scriptpubkey: base_1.hex.encode(out.script ?? new Uint8Array()), address: null, value: Number(out.amount ?? 0n) };
    });
    return { txid: SETTLE_TXID, vin, vout, confirmation: SETTLE_BLOCK };
}
function foreignMove() {
    return {
        txid: SETTLE_TXID,
        vin: [{ txid: REAL_TXID, vout: 0, prevoutValue: 546 }],
        vout: [{ scriptpubkey: '5120' + '11'.repeat(32), address: 'bc1p-elsewhere', value: 546 }],
        confirmation: SETTLE_BLOCK,
    };
}
function createElectrsMock(status = {}, catSpend = { spending: { spent: true, txid: SETTLE_TXID }, io: foreignMove() }) {
    const resolve = (txid) => status[txid] ?? 'unspent';
    return {
        getOutpointStatus: jest.fn().mockImplementation((txid, _vout) => {
            return Promise.resolve(resolve(txid));
        }),
        isOutpointSpent: jest.fn().mockImplementation((txid, _vout) => {
            return Promise.resolve(resolve(txid) === 'spent');
        }),
        getSpendingTx: jest.fn().mockResolvedValue(catSpend.spending),
        getTxIo: jest.fn().mockResolvedValue(catSpend.io),
    };
}
function createBidsSvc() {
    return {
        archiveIfUnchanged: jest.fn().mockResolvedValue(true),
        unconfirmedSettleTxids: jest.fn().mockResolvedValue([]),
        recordSettleBlock: jest.fn(),
    };
}
const archived = (svc) => svc.archiveIfUnchanged.mock.calls.map(([id, , closure]) => [id, closure.reason]);
describe('BidsPruner.runPrune — seller-side (cat UTXO drift)', () => {
    beforeEach(() => {
        stubPsbt([FUND_TXID_LIVE]);
    });
    afterEach(() => {
        jest.restoreAllMocks();
    });
    it('is a no-op when the table is empty', async () => {
        const drizzle = drizzleWithRows([]);
        const ord = { getCatsAtOutput: jest.fn() };
        const electrs = createElectrsMock();
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(ord.getCatsAtOutput).not.toHaveBeenCalled();
        expect(electrs.getOutpointStatus).not.toHaveBeenCalled();
        expect(bidsSvc.archiveIfUnchanged).not.toHaveBeenCalled();
    });
    it('keeps a bid whose UTXO still carries the signed cats bundle AND all buyer inputs are live', async () => {
        const drizzle = drizzleWithRows([row()]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue([42]) };
        const electrs = createElectrsMock();
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(bidsSvc.archiveIfUnchanged).not.toHaveBeenCalled();
        expect(ord.getCatsAtOutput).toHaveBeenCalledTimes(1);
        expect(electrs.getOutpointStatus).toHaveBeenCalledTimes(1);
    });
    it('archives as `spent` with the settle tx and block when the UTXO no longer holds cats after a foreign move (skips buyer-side check)', async () => {
        const drizzle = drizzleWithRows([row()]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue(null) };
        const electrs = createElectrsMock();
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(electrs.getSpendingTx).toHaveBeenCalledWith(REAL_TXID, 0);
        expect(bidsSvc.archiveIfUnchanged).toHaveBeenCalledWith('uuid-x', rowPsbt, {
            reason: 'spent',
            settleTxid: SETTLE_TXID,
            saleSats: null,
            settleBlock: { height: 900_003, time: 1_795_001_200 },
        });
        expect(electrs.getOutpointStatus).not.toHaveBeenCalled();
    });
    it('archives as `sold` with the bid as price when the cat UTXO was spent by exactly this PSBT', async () => {
        const drizzle = drizzleWithRows([row({ id: 'bid-sold', bidSats: 21_000 })]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue(null) };
        const electrs = createElectrsMock({}, { spending: { spent: true, txid: SETTLE_TXID }, io: ioOf(rowPsbt) });
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(bidsSvc.archiveIfUnchanged).toHaveBeenCalledWith('bid-sold', rowPsbt, {
            reason: 'sold',
            settleTxid: SETTLE_TXID,
            saleSats: 21_000,
            settleBlock: { height: 900_003, time: 1_795_001_200 },
        });
    });
    it('archives the accepted bid as `sold` and a competing bid on the same UTXO as `spent`', async () => {
        const acceptedPsbt = rowPsbt;
        stubPsbt([FUND_TXID_SPENT]);
        const competingPsbt = rowPsbt;
        const drizzle = drizzleWithRows([
            row({ id: 'accepted', psbtBase64: acceptedPsbt, buyerOrdinalsAddress: BUYER_A }),
            row({ id: 'competing', psbtBase64: competingPsbt, buyerOrdinalsAddress: BUYER_B }),
        ]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue(null) };
        const electrs = createElectrsMock({}, { spending: { spent: true, txid: SETTLE_TXID }, io: ioOf(acceptedPsbt) });
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(archived(bidsSvc)).toEqual([['accepted', 'sold'], ['competing', 'spent']]);
        expect(electrs.getSpendingTx).toHaveBeenCalledTimes(1);
    });
    it('leaves the bids on a spent UTXO open when electrs cannot say how it was spent (retry next tick)', async () => {
        const drizzle = drizzleWithRows([row()]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue(null) };
        const electrs = createElectrsMock({}, { spending: 'unknown' });
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(bidsSvc.archiveIfUnchanged).not.toHaveBeenCalled();
    });
    it('archives as `cats-drift` when the live cats bundle differs from the signed one', async () => {
        const drizzle = drizzleWithRows([row({ catsOnUtxo: [42] })]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue([42, 99]) };
        const electrs = createElectrsMock();
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(archived(bidsSvc)).toEqual([['uuid-x', 'cats-drift']]);
        expect(electrs.getOutpointStatus).not.toHaveBeenCalled();
    });
    it('does NOT close a bid when the ord lookup errors (transient — retry next tick)', async () => {
        const drizzle = drizzleWithRows([row()]);
        const ord = { getCatsAtOutput: jest.fn().mockRejectedValue(new Error('ord flake')) };
        const electrs = createElectrsMock();
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(bidsSvc.archiveIfUnchanged).not.toHaveBeenCalled();
    });
});
describe('BidsPruner.runPrune — buyer-side (funding UTXO liveness)', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });
    it('archives as `funding-spent` a bid whose buyer funding UTXO has been spent elsewhere', async () => {
        stubPsbt([FUND_TXID_SPENT]);
        const drizzle = drizzleWithRows([row()]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue([42]) };
        const electrs = createElectrsMock({ [FUND_TXID_SPENT]: 'spent' });
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(bidsSvc.archiveIfUnchanged).toHaveBeenCalledWith('uuid-x', rowPsbt, {
            reason: 'funding-spent',
            settleTxid: null,
            saleSats: null,
            settleBlock: null,
        });
    });
    it('closes a bid where ANY of multiple buyer funding UTXOs is spent (all-live gate)', async () => {
        stubPsbt([FUND_TXID_LIVE, FUND_TXID_SPENT, FUND_TXID_LIVE]);
        const drizzle = drizzleWithRows([row()]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue([42]) };
        const electrs = createElectrsMock({ [FUND_TXID_SPENT]: 'spent' });
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(archived(bidsSvc)).toEqual([['uuid-x', 'funding-spent']]);
    });
    it('keeps a bid when all buyer funding UTXOs are still live', async () => {
        stubPsbt([FUND_TXID_LIVE, FUND_TXID_LIVE]);
        const drizzle = drizzleWithRows([row()]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue([42]) };
        const electrs = createElectrsMock();
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(bidsSvc.archiveIfUnchanged).not.toHaveBeenCalled();
        expect(electrs.getOutpointStatus.mock.calls).toEqual([[FUND_TXID_LIVE, 0], [FUND_TXID_LIVE, 1]]);
    });
    it('archives as `invalid-psbt` a bid whose PSBT no longer parses (corrupt row)', async () => {
        const drizzle = drizzleWithRows([row({ psbtBase64: 'AAECAw==' })]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue([42]) };
        const electrs = createElectrsMock();
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(archived(bidsSvc)).toEqual([['uuid-x', 'invalid-psbt']]);
    });
    it('electrs flake keeps the bid (fail-safe: unknown → live, no destructive drop on transient error)', async () => {
        stubPsbt([FUND_TXID_LIVE]);
        const drizzle = drizzleWithRows([row()]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue([42]) };
        const electrs = createElectrsMock({ [FUND_TXID_LIVE]: 'unknown' });
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(bidsSvc.archiveIfUnchanged).not.toHaveBeenCalled();
    });
});
describe('BidsPruner.runPrune — batching + re-entrancy', () => {
    beforeEach(() => {
        stubPsbt([FUND_TXID_LIVE]);
    });
    afterEach(() => {
        jest.restoreAllMocks();
    });
    it('shares ONE ord lookup across multiple bids on the same UTXO', async () => {
        const drizzle = drizzleWithRows([
            row({ id: 'a', buyerOrdinalsAddress: BUYER_A }),
            row({ id: 'b', buyerOrdinalsAddress: BUYER_B }),
        ]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue(null) };
        const electrs = createElectrsMock();
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(ord.getCatsAtOutput).toHaveBeenCalledTimes(1);
        expect(archived(bidsSvc)).toEqual([['a', 'spent'], ['b', 'spent']]);
    });
    it('processes multiple UTXOs independently — a stale one is closed without hurting the live one', async () => {
        const OTHER_TXID = 'cc'.repeat(32);
        const drizzle = drizzleWithRows([
            row({ id: 'a', catTxid: REAL_TXID }),
            row({ id: 'b', catTxid: OTHER_TXID }),
        ]);
        const ord = {
            getCatsAtOutput: jest.fn()
                .mockResolvedValueOnce([42])
                .mockResolvedValueOnce(null),
        };
        const electrs = createElectrsMock();
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        await pruner.runPrune();
        expect(archived(bidsSvc)).toEqual([['b', 'spent']]);
        expect(electrs.getSpendingTx).toHaveBeenCalledWith(OTHER_TXID, 0);
    });
    it('archives the second bid when archiving the first throws, then fails the run naming the first', async () => {
        const OTHER_TXID = 'cc'.repeat(32);
        const drizzle = drizzleWithRows([
            row({ id: 'bid-fail', catTxid: REAL_TXID }),
            row({ id: 'bid-ok', catTxid: OTHER_TXID }),
        ]);
        const ord = { getCatsAtOutput: jest.fn().mockResolvedValue(null) };
        const electrs = createElectrsMock();
        const bidsSvc = createBidsSvc();
        bidsSvc.archiveIfUnchanged
            .mockRejectedValueOnce(new Error('Lock wait timeout exceeded'))
            .mockResolvedValueOnce(true);
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
        const run = pruner.runPrune();
        await expect(run).rejects.toBeInstanceOf(AggregateError);
        await expect(run).rejects.toThrow(`Bids prune: 1 row(s) failed: bid bid-fail on ${REAL_TXID}:0`);
        expect(archived(bidsSvc)).toEqual([['bid-fail', 'spent'], ['bid-ok', 'spent']]);
        await expect(bidsSvc.archiveIfUnchanged.mock.results[1].value).resolves.toBe(true);
    });
    it('is re-entrancy safe — a second runPrune call while the first is still active is a no-op', async () => {
        let releaseFirst;
        const firstFromPromise = new Promise((resolve) => { releaseFirst = resolve; });
        const fromMock = jest.fn()
            .mockReturnValueOnce(firstFromPromise)
            .mockReturnValueOnce(Promise.resolve([]));
        const drizzle = { db: { select: jest.fn().mockReturnValue({ from: fromMock }) } };
        const ord = { getCatsAtOutput: jest.fn() };
        const electrs = createElectrsMock();
        const bidsSvc = createBidsSvc();
        const pruner = new bids_pruner_1.BidsPruner(drizzle, ord, electrs, bidsSvc);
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
//# sourceMappingURL=bids.pruner.spec.js.map