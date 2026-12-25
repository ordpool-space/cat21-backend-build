"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ORDERBOOK_CLOSE_CONFIRMATIONS = void 0;
exports.spendSettlesBid = spendSettlesBid;
exports.askSaleSats = askSaleSats;
exports.confirmationsAt = confirmationsAt;
exports.closesOrder = closesOrder;
exports.readCatUtxoSpend = readCatUtxoSpend;
exports.sameCats = sameCats;
exports.settleClosure = settleClosure;
exports.confirmArchivedSettles = confirmArchivedSettles;
exports.beginArchiveRun = beginArchiveRun;
const base_1 = require("@scure/base");
const btc = require("@scure/btc-signer");
const archive_failures_1 = require("./archive-failures");
function spendSettlesBid(psbtBase64, spend) {
    let tx;
    try {
        tx = btc.Transaction.fromPSBT(base_1.base64.decode(psbtBase64), {
            allowUnknowInput: true,
            allowUnknowOutput: true,
        });
    }
    catch {
        return false;
    }
    if (tx.inputsLength !== spend.vin.length || tx.outputsLength !== spend.vout.length)
        return false;
    for (let i = 0; i < tx.inputsLength; i++) {
        const inp = tx.getInput(i);
        if (!inp.txid)
            return false;
        if (base_1.hex.encode(inp.txid) !== spend.vin[i].txid || (inp.index ?? 0) !== spend.vin[i].vout)
            return false;
    }
    for (let i = 0; i < tx.outputsLength; i++) {
        const out = tx.getOutput(i);
        if (!out.script || out.amount === undefined)
            return false;
        if (base_1.hex.encode(out.script) !== spend.vout[i].scriptpubkey)
            return false;
        if (out.amount !== BigInt(spend.vout[i].value))
            return false;
    }
    return true;
}
function askSaleSats(ask, spend) {
    const catInput = spend.vin[0];
    if (!catInput || catInput.txid !== ask.catTxid || catInput.vout !== ask.catVout)
        return null;
    const [catOut, sellerOut] = spend.vout;
    if (!catOut || !sellerOut)
        return null;
    if (catOut.value !== catInput.prevoutValue)
        return null;
    if (sellerOut.address !== ask.payTo)
        return null;
    const price = sellerOut.value - catInput.prevoutValue;
    return price > 0 ? price : null;
}
exports.ORDERBOOK_CLOSE_CONFIRMATIONS = 2;
function confirmationsAt(tx, tip) {
    return tx.confirmation ? tip - tx.confirmation.blockHeight + 1 : 0;
}
function closesOrder(tx, tip) {
    return confirmationsAt(tx, tip) >= exports.ORDERBOOK_CLOSE_CONFIRMATIONS;
}
async function readCatUtxoSpend(electrs, txid, vout, tip) {
    const outspend = await electrs.getSpendingTx(txid, vout);
    if (outspend === 'unknown')
        return 'defer';
    if (!outspend.spent)
        return { kind: 'unspent' };
    const spend = await electrs.getTxIo(outspend.txid);
    if (spend === 'unknown' || spend === 'not-found')
        return 'defer';
    if (!closesOrder(spend, tip))
        return 'defer';
    return { kind: 'spent', spend };
}
function sameCats(signed, live) {
    if (signed.length !== live.length)
        return false;
    const listed = new Set(live);
    return signed.every((n) => listed.has(n));
}
function settleClosure(spend, saleSats) {
    const settleBlock = spend.confirmation
        ? { height: spend.confirmation.blockHeight, time: spend.confirmation.blockTime }
        : null;
    return saleSats === null
        ? { reason: 'spent', settleTxid: spend.txid, saleSats: null, settleBlock }
        : { reason: 'sold', settleTxid: spend.txid, saleSats, settleBlock };
}
async function confirmArchivedSettles(store, electrs, limit = 100) {
    let confirmed = 0;
    for (const txid of await store.unconfirmedSettleTxids(limit)) {
        const io = await electrs.getTxIo(txid);
        if (io === 'unknown' || io === 'not-found' || io.confirmation === null)
            continue;
        await store.recordSettleBlock(txid, { height: io.confirmation.blockHeight, time: io.confirmation.blockTime });
        confirmed++;
    }
    return confirmed;
}
async function beginArchiveRun(store, electrs, logger) {
    const failures = new archive_failures_1.ArchiveFailures();
    await failures.attempt('settle confirmation pass', async () => {
        const confirmed = await confirmArchivedSettles(store, electrs);
        if (confirmed > 0)
            logger.log(`Archive: recorded the block of ${confirmed} archived settle tx(s)`);
    });
    return failures;
}
//# sourceMappingURL=orderbook-settle.js.map