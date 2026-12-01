"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_child_process_1 = require("node:child_process");
const drizzle_orm_1 = require("drizzle-orm");
const stack_1 = require("ordpool-sdk/e2e/stack");
const listings_pruner_1 = require("../listings/listings.pruner");
const listings_service_1 = require("../listings/listings.service");
const drizzle_service_1 = require("../shared/drizzle/drizzle.service");
const bids_1 = require("../shared/drizzle/schema/bids");
const listings_1 = require("../shared/drizzle/schema/listings");
const orderbook_archive_1 = require("../shared/drizzle/schema/orderbook-archive");
const electrs_client_service_1 = require("../sync/electrs-client.service");
const ord_client_service_1 = require("../sync/ord-client.service");
const bids_pruner_1 = require("./bids.pruner");
const bids_service_1 = require("./bids.service");
const CAT_SATS = 2_500;
const PRICE_SATS = 40_000;
const MINT_FEE_SATS = 5_000;
const SETTLE_FEE_SATS = 5_000;
const BUYER_FUNDING_SATS = 1_000_000;
const WALLET = process.env.REGTEST_WALLET || 'ordpool-e2e';
const BITCOIND = process.env.REGTEST_BITCOIND_CONTAINER;
const NETWORK = 'regtest';
function bcli(...args) {
    if (!BITCOIND)
        throw new Error('REGTEST_BITCOIND_CONTAINER is not set; run inside the regtest lane');
    return (0, node_child_process_1.execFileSync)('docker', ['exec', BITCOIND, 'bitcoin-cli', '-regtest', '-rpcuser=ordpool', '-rpcpassword=ordpool', ...args], { encoding: 'utf8' }).trim();
}
function bcliJson(...args) {
    return JSON.parse(bcli(...args));
}
function satsToBtc(sats) {
    const s = String(sats).padStart(9, '0');
    return `${s.slice(0, -8)}.${s.slice(-8)}`;
}
function mine(blocks = 1) {
    const addr = bcli(`-rpcwallet=${WALLET}`, 'getnewaddress');
    bcli('generatetoaddress', String(blocks), addr);
}
async function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}
async function poll(fn, label, tries = 90, delayMs = 2_000) {
    for (let i = 0; i < tries; i++) {
        const v = await fn();
        if (v !== null && v !== undefined)
            return v;
        await sleep(delayMs);
    }
    throw new Error(`timed out waiting for: ${label}`);
}
const ORD_API_URL = process.env.ORD_API_URL ?? (0, stack_1.stackUrl)('ord');
const ELECTRS_API_URL = process.env.ELECTRS_API_URL ?? (0, stack_1.stackUrl)('electrs');
const DATABASE_URL = process.env.DATABASE_URL ?? `mysql://cat21:cat21@127.0.0.1:${(0, stack_1.stackPort)('mariadb')}/cat21`;
function configStub(value) {
    return { getOrThrow: () => value };
}
describe('Orderbook archive records a real PSBT sale (regtest, no mock)', () => {
    let drizzle;
    let ordClient;
    let electrsClient;
    let listingsService;
    let bidsService;
    let listingsPruner;
    let bidsPruner;
    const buyerWallet = `archive-buyer-${Date.now()}`;
    const buyer = (...args) => bcli(`-rpcwallet=${buyerWallet}`, ...args);
    const seller = (...args) => bcli(`-rpcwallet=${WALLET}`, ...args);
    let catNumber;
    let mintTxid;
    let sellerPayAddr;
    let buyerSignedPsbt;
    beforeAll(async () => {
        process.env.BACKEND_NETWORK = NETWORK;
        drizzle = new drizzle_service_1.DrizzleService(configStub(DATABASE_URL));
        await drizzle.onModuleInit();
        ordClient = new ord_client_service_1.OrdClientService(configStub(ORD_API_URL));
        electrsClient = new electrs_client_service_1.ElectrsClientService(configStub(ELECTRS_API_URL));
        listingsService = new listings_service_1.ListingsService(drizzle, ordClient, electrsClient);
        bidsService = new bids_service_1.BidsService(drizzle, ordClient, electrsClient);
        listingsPruner = new listings_pruner_1.ListingsPruner(drizzle, ordClient, listingsService, electrsClient);
        bidsPruner = new bids_pruner_1.BidsPruner(drizzle, ordClient, electrsClient, bidsService);
        const funding = bcliJson(`-rpcwallet=${WALLET}`, 'listunspent', '1')
            .find((u) => Math.round(u.amount * 1e8) >= 1_000_000);
        if (!funding)
            throw new Error(`no confirmed UTXO >= 1_000_000 sats in wallet ${WALLET}`);
        const catAddr = seller('getnewaddress', '', 'bech32');
        const mintChangeAddr = seller('getnewaddress', '', 'bech32');
        const mintChangeSats = Math.round(funding.amount * 1e8) - CAT_SATS - MINT_FEE_SATS;
        const mintRaw = bcli('createrawtransaction', JSON.stringify([{ txid: funding.txid, vout: funding.vout }]), `[{"${catAddr}":${satsToBtc(CAT_SATS)}},{"${mintChangeAddr}":${satsToBtc(mintChangeSats)}}]`, '21');
        mintTxid = bcli('sendrawtransaction', bcliJson(`-rpcwallet=${WALLET}`, 'signrawtransactionwithwallet', mintRaw).hex);
        bcli('-named', 'createwallet', `wallet_name=${buyerWallet}`);
        const buyerFundAddr = buyer('getnewaddress', '', 'bech32');
        seller('sendtoaddress', buyerFundAddr, satsToBtc(BUYER_FUNDING_SATS));
        mine(1);
        const cat = await poll(() => ordClient.getCat(`${mintTxid}i0`), `cat21-ord to index mint ${mintTxid}`);
        catNumber = cat.number;
        sellerPayAddr = seller('getnewaddress', '', 'bech32');
        await drizzle.db.insert(listings_1.listings).values({
            network: NETWORK,
            catNumber,
            catsOnUtxo: [catNumber],
            headlineCatNumber: catNumber,
            askSats: PRICE_SATS,
            payTo: sellerPayAddr,
            catTxid: mintTxid,
            catVout: 0,
            ordinalsAddress: catAddr,
            signedAt: Math.floor(Date.now() / 1000),
            signature: '',
        });
        const buyerUtxo = bcliJson(`-rpcwallet=${buyerWallet}`, 'listunspent', '1')[0];
        const buyerCatAddr = buyer('getnewaddress', '', 'bech32');
        const buyerChangeAddr = buyer('getnewaddress', '', 'bech32');
        const buyerChangeSats = BUYER_FUNDING_SATS - PRICE_SATS - CAT_SATS - SETTLE_FEE_SATS;
        const unsigned = bcli('createpsbt', JSON.stringify([
            { txid: mintTxid, vout: 0, sequence: 0xfffffffd },
            { txid: buyerUtxo.txid, vout: buyerUtxo.vout, sequence: 0xfffffffd },
        ]), `[{"${buyerCatAddr}":${satsToBtc(CAT_SATS)}},` +
            `{"${sellerPayAddr}":${satsToBtc(PRICE_SATS + CAT_SATS)}},` +
            `{"${buyerChangeAddr}":${satsToBtc(buyerChangeSats)}}]`, '21');
        const buyerSigned = bcliJson(`-rpcwallet=${buyerWallet}`, 'walletprocesspsbt', unsigned, 'true', 'ALL');
        expect(buyerSigned.complete).toBe(false);
        buyerSignedPsbt = buyerSigned.psbt;
        await drizzle.db.insert(bids_1.bids).values({
            network: NETWORK,
            catTxid: mintTxid,
            catVout: 0,
            catsOnUtxo: [catNumber],
            headlineCatNumber: catNumber,
            bidSats: PRICE_SATS,
            buyerOrdinalsAddress: buyerCatAddr,
            buyerPaymentAddress: buyerChangeAddr,
            sellerPaymentAddress: sellerPayAddr,
            psbtBase64: buyerSignedPsbt,
        });
    }, 300_000);
    afterAll(async () => {
        if (drizzle?.db && mintTxid) {
            const at = (t) => (0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(t.catTxid, mintTxid), (0, drizzle_orm_1.eq)(t.catVout, 0));
            await drizzle.db.delete(listings_1.listings).where(at(listings_1.listings));
            await drizzle.db.delete(bids_1.bids).where(at(bids_1.bids));
            await drizzle.db.delete(orderbook_archive_1.listingsArchive).where(at(orderbook_archive_1.listingsArchive));
            await drizzle.db.delete(orderbook_archive_1.bidsArchive).where(at(orderbook_archive_1.bidsArchive));
        }
        await drizzle?.onModuleDestroy();
    });
    it('archives the accepted bid and the listing as `sold` with settle txid, price and the confirming block', async () => {
        const sellerSigned = bcliJson(`-rpcwallet=${WALLET}`, 'walletprocesspsbt', buyerSignedPsbt, 'true', 'ALL');
        expect(sellerSigned.complete).toBe(true);
        const settleHex = bcliJson('finalizepsbt', sellerSigned.psbt).hex;
        const settleTxid = bcli('sendrawtransaction', settleHex);
        mine(1);
        const block = bcliJson('getblock', bcliJson('getrawtransaction', settleTxid, 'true').blockhash);
        await poll(async () => {
            const loc = await ordClient.getCatCurrentLocation(catNumber);
            return loc && loc.txid === settleTxid ? loc : null;
        }, `cat21-ord to track cat #${catNumber} to the settle tx`);
        await poll(async () => {
            const io = await electrsClient.getTxIo(settleTxid);
            return typeof io === 'object' && io.confirmation ? io : null;
        }, `electrs to report ${settleTxid} confirmed`);
        await listingsPruner.runPrune();
        await bidsPruner.runPrune();
        expect(await listingsService.findByCatNumber(catNumber)).toBeNull();
        expect(await bidsService.findByOutpoint(NETWORK, mintTxid, 0)).toEqual([]);
        const [bidRow, ...moreBids] = await drizzle.db
            .select()
            .from(orderbook_archive_1.bidsArchive)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(orderbook_archive_1.bidsArchive.catTxid, mintTxid), (0, drizzle_orm_1.eq)(orderbook_archive_1.bidsArchive.catVout, 0)));
        expect(moreBids).toHaveLength(0);
        expect(bidRow).toMatchObject({
            headlineCatNumber: catNumber,
            closeReason: 'sold',
            settleTxid,
            saleSats: PRICE_SATS,
            settleBlockHeight: block.height,
            settleBlockTime: block.time,
            psbtBase64: buyerSignedPsbt,
        });
        const [listingRow, ...moreListings] = await drizzle.db
            .select()
            .from(orderbook_archive_1.listingsArchive)
            .where((0, drizzle_orm_1.and)((0, drizzle_orm_1.eq)(orderbook_archive_1.listingsArchive.catTxid, mintTxid), (0, drizzle_orm_1.eq)(orderbook_archive_1.listingsArchive.catVout, 0)));
        expect(moreListings).toHaveLength(0);
        expect(listingRow).toMatchObject({
            catNumber,
            askSats: PRICE_SATS,
            payTo: sellerPayAddr,
            closeReason: 'sold',
            settleTxid,
            saleSats: PRICE_SATS,
            settleBlockHeight: block.height,
            settleBlockTime: block.time,
        });
        expect(listingRow.openedAt.getTime()).toBeLessThanOrEqual(listingRow.closedAt.getTime());
    }, 300_000);
});
//# sourceMappingURL=orderbook-archive-sale.regtest.spec.js.map