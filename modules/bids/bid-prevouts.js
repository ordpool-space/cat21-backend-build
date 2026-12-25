"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inputOutpoint = inputOutpoint;
exports.readBidPrevouts = readBidPrevouts;
const base_1 = require("@scure/base");
function inputOutpoint(tx, i) {
    const inp = tx.getInput(i);
    if (!inp.txid)
        return null;
    return { txid: base_1.hex.encode(inp.txid), vout: inp.index ?? 0 };
}
async function readBidPrevouts(chain, tx) {
    const prevouts = new Map();
    for (let input = 0; input < tx.inputsLength; input++) {
        const coin = inputOutpoint(tx, input);
        if (!coin)
            continue;
        const outpoint = `${coin.txid}:${coin.vout}`;
        const prevout = await chain.getPrevout(coin.txid, coin.vout);
        if (typeof prevout === 'string')
            return { missing: prevout, input, outpoint };
        prevouts.set(outpoint, prevout);
    }
    return { prevouts };
}
//# sourceMappingURL=bid-prevouts.js.map