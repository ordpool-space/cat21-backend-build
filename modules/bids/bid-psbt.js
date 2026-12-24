"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.publishablePsbt = publishablePsbt;
const psbt_1 = require("@scure/btc-signer/psbt");
const DROPPED_FIELDS = ['unknown', 'proprietary', 'xpub', 'bip32Derivation', 'tapBip32Derivation'];
function withoutDropped(map) {
    return Object.fromEntries(Object.entries(map).filter(([name]) => !DROPPED_FIELDS.includes(name)));
}
function publishablePsbt(psbt) {
    let v0;
    try {
        v0 = psbt_1.RawPSBTV0.decode(psbt);
    }
    catch (v0Error) {
        let v2;
        try {
            v2 = psbt_1.RawPSBTV2.decode(psbt);
        }
        catch {
            throw v0Error;
        }
        return psbt_1.RawPSBTV2.encode({
            ...v2,
            global: withoutDropped(v2.global),
            inputs: v2.inputs.map(withoutDropped),
            outputs: v2.outputs.map(withoutDropped),
        });
    }
    return psbt_1.RawPSBTV0.encode({
        ...v0,
        global: withoutDropped(v0.global),
        inputs: v0.inputs.map(withoutDropped),
        outputs: v0.outputs.map(withoutDropped),
    });
}
//# sourceMappingURL=bid-psbt.js.map