"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const base_1 = require("@scure/base");
const btc = require("@scure/btc-signer");
const orderbook_settle_1 = require("./orderbook-settle");
const P2TR_SCRIPT = '5120e98eb40e0da410a1b74f5b2626208b2fa0a59b9b723edfb4afffe368a3191723';
const P2TR_ADDR = 'bc1pax8tgrsd5sg2rd60tvnzvgyt97s2txumwgldld90ll3k3gcezu3ss6wd4x';
const P2SH_SCRIPT = 'a9140bb02c6c1c044b49c48bcfce489529871b2970c587';
const P2SH_ADDR = '32kpQQSats8JNBtD931rZYmQKE3NiDCsdb';
const CAT_TXID = '484b0fee5a450f29e0fb2f38115624a0952b6341a4498bd02718ec17dfd1e2a2';
const FUND_TXID = '8d1b996a2cd77bf105a7ed970d186514fa448e7f761386a0dfe83531b5b76079';
const SETTLE_TXID = '2b2a24a9cd1892c9a0ae3dbfa8b01017c3ff6a9cb9083e34ff7061777d8658a7';
const CAT_VALUE = 2_500;
const PRICE = 30_000;
function offerPsbt() {
    const tx = new btc.Transaction({ allowUnknownOutputs: true, allowUnknownInputs: true });
    tx.addInput({ txid: CAT_TXID, index: 0, witnessUtxo: { script: base_1.hex.decode(P2TR_SCRIPT), amount: BigInt(CAT_VALUE) } });
    tx.addInput({ txid: FUND_TXID, index: 1, witnessUtxo: { script: base_1.hex.decode(P2SH_SCRIPT), amount: 57522n } });
    tx.addOutput({ script: base_1.hex.decode(P2TR_SCRIPT), amount: BigInt(CAT_VALUE) });
    tx.addOutput({ script: base_1.hex.decode(P2SH_SCRIPT), amount: BigInt(PRICE + CAT_VALUE) });
    tx.addOutput({ script: base_1.hex.decode(P2TR_SCRIPT), amount: 20000n });
    return base_1.base64.encode(tx.toPSBT());
}
function settleIo() {
    return {
        txid: SETTLE_TXID,
        vin: [
            { txid: CAT_TXID, vout: 0, prevoutValue: CAT_VALUE },
            { txid: FUND_TXID, vout: 1, prevoutValue: 57_522 },
        ],
        vout: [
            { scriptpubkey: P2TR_SCRIPT, address: P2TR_ADDR, value: CAT_VALUE },
            { scriptpubkey: P2SH_SCRIPT, address: P2SH_ADDR, value: PRICE + CAT_VALUE },
            { scriptpubkey: P2TR_SCRIPT, address: P2TR_ADDR, value: 20_000 },
        ],
        confirmation: { blockHeight: 838_656, blockTime: 1_712_783_853 },
    };
}
describe('spendSettlesBid', () => {
    it('is true for the broadcast of exactly this PSBT', () => {
        expect((0, orderbook_settle_1.spendSettlesBid)(offerPsbt(), settleIo())).toBe(true);
    });
    it('is false when one output amount differs', () => {
        const io = settleIo();
        io.vout[1].value -= 1;
        expect((0, orderbook_settle_1.spendSettlesBid)(offerPsbt(), io)).toBe(false);
    });
    it('is false when one output script differs', () => {
        const io = settleIo();
        io.vout[1].scriptpubkey = P2TR_SCRIPT;
        expect((0, orderbook_settle_1.spendSettlesBid)(offerPsbt(), io)).toBe(false);
    });
    it('is false when the inputs are in another order', () => {
        const io = settleIo();
        io.vin.reverse();
        expect((0, orderbook_settle_1.spendSettlesBid)(offerPsbt(), io)).toBe(false);
    });
    it('is false for an extra output', () => {
        const io = settleIo();
        io.vout.push({ scriptpubkey: P2TR_SCRIPT, address: P2TR_ADDR, value: 1_000 });
        expect((0, orderbook_settle_1.spendSettlesBid)(offerPsbt(), io)).toBe(false);
    });
    it('is false for a PSBT that does not parse', () => {
        expect((0, orderbook_settle_1.spendSettlesBid)('bm90LWEtcHNidA==', settleIo())).toBe(false);
    });
});
describe('listingSaleSats', () => {
    const listing = { catTxid: CAT_TXID, catVout: 0, payTo: P2SH_ADDR };
    it('is output 1 minus the cat value for an ord-offer spend paying payTo', () => {
        expect((0, orderbook_settle_1.listingSaleSats)(listing, settleIo())).toBe(PRICE);
    });
    it('is null when output 1 pays another address', () => {
        expect((0, orderbook_settle_1.listingSaleSats)({ ...listing, payTo: P2TR_ADDR }, settleIo())).toBeNull();
    });
    it('is null when output 0 does not keep the cat value', () => {
        const io = settleIo();
        io.vout[0].value = 546;
        expect((0, orderbook_settle_1.listingSaleSats)(listing, io)).toBeNull();
    });
    it('is null when input 0 is not the listed outpoint', () => {
        expect((0, orderbook_settle_1.listingSaleSats)({ ...listing, catVout: 1 }, settleIo())).toBeNull();
    });
    it('is null for a plain transfer with a single output', () => {
        const io = settleIo();
        io.vout = [io.vout[0]];
        expect((0, orderbook_settle_1.listingSaleSats)(listing, io)).toBeNull();
    });
});
describe('readCatUtxoSpend', () => {
    const electrs = (spending, io) => ({
        getSpendingTx: jest.fn().mockResolvedValue(spending),
        getTxIo: jest.fn().mockResolvedValue(io),
    });
    it('returns the spending tx read in full', async () => {
        const e = electrs({ spent: true, txid: SETTLE_TXID }, settleIo());
        expect(await (0, orderbook_settle_1.readCatUtxoSpend)(e, CAT_TXID, 0)).toEqual({ kind: 'spent', spend: settleIo() });
        expect(e.getTxIo).toHaveBeenCalledWith(SETTLE_TXID);
    });
    it('returns unspent when electrs reports the outpoint unspent', async () => {
        expect(await (0, orderbook_settle_1.readCatUtxoSpend)(electrs({ spent: false }, null), CAT_TXID, 0)).toEqual({ kind: 'unspent' });
    });
    it('defers on an outspend blip, and on a spending tx electrs cannot read yet', async () => {
        expect(await (0, orderbook_settle_1.readCatUtxoSpend)(electrs('unknown', null), CAT_TXID, 0)).toBe('defer');
        expect(await (0, orderbook_settle_1.readCatUtxoSpend)(electrs({ spent: true, txid: SETTLE_TXID }, 'unknown'), CAT_TXID, 0)).toBe('defer');
        expect(await (0, orderbook_settle_1.readCatUtxoSpend)(electrs({ spent: true, txid: SETTLE_TXID }, 'not-found'), CAT_TXID, 0)).toBe('defer');
    });
});
describe('settleClosure', () => {
    it('is `sold` with the price, the settle tx and its block when the caller matched the spend', () => {
        expect((0, orderbook_settle_1.settleClosure)(settleIo(), PRICE)).toEqual({
            reason: 'sold',
            settleTxid: SETTLE_TXID,
            saleSats: PRICE,
            settleBlock: { height: 838_656, time: 1_712_783_853 },
        });
    });
    it('is `spent` without a price for an unmatched spend, and has no block while unconfirmed', () => {
        expect((0, orderbook_settle_1.settleClosure)({ ...settleIo(), confirmation: null }, null)).toEqual({
            reason: 'spent',
            settleTxid: SETTLE_TXID,
            saleSats: null,
            settleBlock: null,
        });
    });
});
describe('confirmArchivedSettles', () => {
    it('records the block of a settle tx that has confirmed and leaves the others for the next run', async () => {
        const pendingTxids = ['aa'.repeat(32), 'bb'.repeat(32), 'cc'.repeat(32), 'dd'.repeat(32)];
        const store = {
            unconfirmedSettleTxids: jest.fn().mockResolvedValue(pendingTxids),
            recordSettleBlock: jest.fn().mockResolvedValue(undefined),
        };
        const electrs = {
            getTxIo: jest.fn()
                .mockResolvedValueOnce({ ...settleIo(), txid: pendingTxids[0] })
                .mockResolvedValueOnce({ ...settleIo(), txid: pendingTxids[1], confirmation: null })
                .mockResolvedValueOnce('unknown')
                .mockResolvedValueOnce('not-found'),
        };
        expect(await (0, orderbook_settle_1.confirmArchivedSettles)(store, electrs)).toBe(1);
        expect(store.recordSettleBlock.mock.calls).toEqual([[pendingTxids[0], { height: 838_656, time: 1_712_783_853 }]]);
    });
});
//# sourceMappingURL=orderbook-settle.spec.js.map