"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.throwOrdLookupFailed = throwOrdLookupFailed;
exports.throwCatNotFound = throwCatNotFound;
exports.readLiveCatsOrThrow = readLiveCatsOrThrow;
const common_1 = require("@nestjs/common");
function throwOrdLookupFailed() {
    throw new common_1.BadRequestException({
        code: 'ord-lookup-failed',
        detail: 'On-chain cats-bundle check could not complete. Try again in a moment.',
    });
}
function throwCatNotFound(detail) {
    throw new common_1.BadRequestException({ code: 'cat-not-found', detail });
}
async function readLiveCatsOrThrow(ordClient, logger, txid, vout, nextStep) {
    let liveCats;
    try {
        liveCats = await ordClient.getCatsAtOutput(txid, vout);
    }
    catch (err) {
        logger.warn(`ord /output lookup failed for ${txid}:${vout}: ${err instanceof Error ? err.message : err}`);
        throwOrdLookupFailed();
    }
    if (liveCats === null || liveCats.length === 0) {
        throwCatNotFound(`UTXO ${txid}:${vout} carries no cats on ord (already spent, unknown, or never held a cat).` +
            (nextStep ? ` ${nextStep}` : ''));
    }
    return liveCats;
}
//# sourceMappingURL=orderbook-errors.js.map