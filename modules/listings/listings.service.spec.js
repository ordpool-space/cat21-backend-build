"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const common_1 = require("@nestjs/common");
const mysql_core_1 = require("drizzle-orm/mysql-core");
const listings_1 = require("../shared/drizzle/schema/listings");
const orderbook_archive_1 = require("../shared/drizzle/schema/orderbook-archive");
const orderbook_closure_1 = require("../shared/drizzle/schema/orderbook-closure");
const listings_service_1 = require("./listings.service");
const REAL_TXID = 'ab49227cce490e2137872f7d08924187ee4f4bc7e8b3bda7ac63d7bba1d897df';
const OTHER_TXID = 'ff'.repeat(32);
const ORD_ADDR = 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxq7pkrz9';
const OTHER_ORD_ADDR = 'bc1p85ra9kv6a48yvk4mq4hx08wxk6t32tdjw9ylahergexkymsc3uwsdrx6sh';
const PAY_ADDR = 'bc1qz69ej270c3q9qvgt822t6pm3zdksk2x35j2jlm';
const NOW_S = 1_784_419_200;
const validDto = (over = {}) => ({
    catNumber: 42,
    cats: [42],
    network: 'mainnet',
    askSats: 21_000,
    payTo: PAY_ADDR,
    catTxid: REAL_TXID,
    catVout: 0,
    ordinalsAddress: ORD_ADDR,
    ...over,
});
const persistedRow = (over = {}) => ({
    id: 'uuid-1',
    catNumber: 42,
    catsOnUtxo: [42],
    headlineCatNumber: 42,
    network: 'mainnet',
    askSats: 21_000,
    payTo: PAY_ADDR,
    catTxid: REAL_TXID,
    catVout: 0,
    ordinalsAddress: ORD_ADDR,
    signedAt: NOW_S,
    signature: 'sig',
    createdAt: new Date(NOW_S * 1000),
    ...over,
});
function createDrizzleMock(overrides = {}) {
    const chain = {
        select: jest.fn().mockReturnThis(),
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue([]),
        offset: jest.fn().mockResolvedValue([]),
        insert: jest.fn().mockReturnThis(),
        values: jest.fn().mockReturnThis(),
        onDuplicateKeyUpdate: jest.fn().mockResolvedValue(undefined),
        delete: jest.fn().mockReturnThis(),
        for: jest.fn().mockResolvedValue([]),
        ...overrides,
    };
    chain.transaction = jest.fn((cb) => cb(chain));
    return { db: chain };
}
function createOrdMock(opts = {}) {
    const { catsAtOutput = [42], location = { txid: REAL_TXID, vout: 0, ordinalsAddress: ORD_ADDR }, throwOnLookup = false, throwOnCatsAtOutput = false, } = opts;
    return {
        getCatsAtOutput: jest.fn().mockImplementation(() => {
            if (throwOnCatsAtOutput)
                throw new Error('ord /output unreachable');
            return Promise.resolve(catsAtOutput);
        }),
        getCatCurrentLocation: jest.fn().mockImplementation(() => {
            if (throwOnLookup)
                throw new Error('ord unreachable');
            return Promise.resolve(location);
        }),
    };
}
function createElectrsMock(opts = {}) {
    const tx = opts.tx ?? {
        txid: REAL_TXID,
        vin: [],
        vout: [{ scriptpubkey: '5120' + '00'.repeat(32), address: ORD_ADDR, value: 546 }],
        confirmation: { blockHeight: 840_000, blockTime: 1_713_571_767 },
    };
    return { getTxIo: jest.fn().mockResolvedValue(tx) };
}
describe('ListingsService.create — session-address match', () => {
    it('rejects session-address-mismatch when dto.ordinalsAddress differs from the session address', async () => {
        const service = new listings_service_1.ListingsService(createDrizzleMock(), createOrdMock(), createElectrsMock());
        await expect(service.create(validDto(), OTHER_ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'session-address-mismatch' }),
        });
    });
});
describe('ListingsService.create — network + headline pre-checks (v3)', () => {
    it('rejects network-mismatch when the DTO network is not the backend deployment', async () => {
        const service = new listings_service_1.ListingsService(createDrizzleMock(), createOrdMock(), createElectrsMock());
        await expect(service.create(validDto({ network: 'testnet3' }), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'network-mismatch' }),
        });
    });
    it('rejects headline-not-in-bundle when catNumber is not a member of cats', async () => {
        const service = new listings_service_1.ListingsService(createDrizzleMock(), createOrdMock(), createElectrsMock());
        await expect(service.create(validDto({ catNumber: 999, cats: [42, 100] }), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'headline-not-in-bundle' }),
        });
    });
    it('accepts a bundle where headline is min(cats) — the canonical case', async () => {
        const ord = createOrdMock({ catsAtOutput: [0, 42, 100] });
        const drizzle = createDrizzleMock({
            limit: jest.fn().mockResolvedValue([persistedRow({ catNumber: 0, catsOnUtxo: [0, 42, 100], headlineCatNumber: 0 })]),
        });
        const service = new listings_service_1.ListingsService(drizzle, ord, createElectrsMock());
        await expect(service.create(validDto({ catNumber: 0, cats: [0, 42, 100] }), ORD_ADDR)).resolves.toBeDefined();
    });
    it('accepts a bundle where headline is a non-minimum member (presentational choice)', async () => {
        const ord = createOrdMock({ catsAtOutput: [0, 42, 100] });
        const drizzle = createDrizzleMock({
            limit: jest.fn().mockResolvedValue([persistedRow({ catsOnUtxo: [0, 42, 100] })]),
        });
        const service = new listings_service_1.ListingsService(drizzle, ord, createElectrsMock());
        await expect(service.create(validDto({ catNumber: 42, cats: [0, 42, 100] }), ORD_ADDR)).resolves.toBeDefined();
    });
});
describe('ListingsService.create — on-chain cross-check', () => {
    beforeEach(() => {
        jest.spyOn(Date, 'now').mockReturnValue(NOW_S * 1000);
    });
    afterEach(() => {
        jest.restoreAllMocks();
    });
    it('rejects ord-lookup-failed when the /output call throws', async () => {
        const ord = createOrdMock({ throwOnCatsAtOutput: true });
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock());
        await expect(service.create(validDto(), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'ord-lookup-failed' }),
        });
        expect(ord.getCatCurrentLocation).not.toHaveBeenCalled();
    });
    it('rejects cat-not-found when /output returns null (UTXO unknown / spent)', async () => {
        const ord = createOrdMock({ catsAtOutput: null });
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock());
        await expect(service.create(validDto(), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'cat-not-found' }),
        });
    });
    it('rejects cat-not-found when /output returns an empty cats array (UTXO exists, no cats)', async () => {
        const ord = createOrdMock({ catsAtOutput: [] });
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock());
        await expect(service.create(validDto(), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'cat-not-found' }),
        });
    });
    it('rejects cats-bundle-drift when the live bundle differs from what was signed (extra cat)', async () => {
        const ord = createOrdMock({ catsAtOutput: [42, 99] });
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock());
        await expect(service.create(validDto({ cats: [42] }), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'cats-bundle-drift' }),
        });
    });
    it('rejects cats-bundle-drift when the live bundle differs (missing cat)', async () => {
        const ord = createOrdMock({ catsAtOutput: [42, 100] });
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock());
        await expect(service.create(validDto({ catNumber: 42, cats: [0, 42, 100] }), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'cats-bundle-drift' }),
        });
    });
    it('rejects ord-lookup-failed when the /cat lookup throws (after /output passed)', async () => {
        const ord = createOrdMock({ throwOnLookup: true });
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock());
        await expect(service.create(validDto(), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'ord-lookup-failed' }),
        });
    });
    it('rejects cat-not-found when the headline-owner lookup returns null', async () => {
        const ord = createOrdMock({ location: null });
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock());
        await expect(service.create(validDto(), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'cat-not-found' }),
        });
    });
    it('rejects not-current-owner when the signature is valid but the address does not own the cat right now', async () => {
        const ord = createOrdMock({ location: { txid: REAL_TXID, vout: 0, ordinalsAddress: OTHER_ORD_ADDR } });
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock());
        await expect(service.create(validDto(), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'not-current-owner' }),
        });
    });
    it('rejects outpoint-mismatch when the cat has moved since signing', async () => {
        const ord = createOrdMock({
            catsAtOutput: [42],
            location: { txid: OTHER_TXID, vout: 0, ordinalsAddress: ORD_ADDR },
        });
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock());
        await expect(service.create(validDto(), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'outpoint-mismatch' }),
        });
    });
});
describe('ListingsService.create — the seller holds the UTXO before any ord request', () => {
    beforeEach(() => {
        jest.spyOn(Date, 'now').mockReturnValue(NOW_S * 1000);
    });
    afterEach(() => {
        jest.restoreAllMocks();
    });
    const foreignTx = {
        txid: REAL_TXID,
        vin: [],
        vout: [{ scriptpubkey: '5120' + '11'.repeat(32), address: OTHER_ORD_ADDR, value: 546 }],
        confirmation: { blockHeight: 840_000, blockTime: 1_713_571_767 },
    };
    it('a UTXO paying another address is not-current-owner, and ord is never asked (no /output, no /inscription fan-out)', async () => {
        const ord = createOrdMock();
        const electrs = createElectrsMock({ tx: foreignTx });
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, electrs);
        await expect(service.create(validDto(), ORD_ADDR)).rejects.toMatchObject({
            status: 400,
            response: { code: 'not-current-owner', detail: `${ORD_ADDR} does not hold the UTXO ${REAL_TXID}:0.` },
        });
        expect(electrs.getTxIo.mock.calls).toEqual([[REAL_TXID]]);
        expect([ord.getCatsAtOutput.mock.calls.length, ord.getCatCurrentLocation.mock.calls.length]).toEqual([0, 0]);
    });
    it('an output index past the tx\'s outputs, or a txid electrs does not know, is cat-not-found before ord', async () => {
        for (const tx of [foreignTx, 'not-found']) {
            const ord = createOrdMock();
            const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock({ tx }));
            const dto = tx === 'not-found' ? validDto() : { ...validDto(), catVout: 1 };
            await expect(service.create(dto, ORD_ADDR)).rejects.toMatchObject({
                response: { code: 'cat-not-found', detail: `UTXO ${REAL_TXID}:${dto.catVout} does not exist on chain.` },
            });
            expect(ord.getCatsAtOutput.mock.calls.length).toBe(0);
        }
    });
    it('electrs not answering is outpoint-lookup-failed, and ord is never asked', async () => {
        const ord = createOrdMock();
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock({ tx: 'unknown' }));
        await expect(service.create(validDto(), ORD_ADDR)).rejects.toMatchObject({
            response: { code: 'outpoint-lookup-failed', detail: 'The coin could not be checked right now. Please try again in a moment.' },
        });
        expect(ord.getCatsAtOutput.mock.calls.length).toBe(0);
    });
    it('the holder\'s own UTXO goes on to ord: one bundle read for the outpoint', async () => {
        const ord = createOrdMock();
        const service = new listings_service_1.ListingsService(createDrizzleMock(), ord, createElectrsMock());
        await service.create(validDto(), ORD_ADDR).catch(() => undefined);
        expect(ord.getCatsAtOutput.mock.calls).toEqual([[REAL_TXID, 0]]);
    });
});
describe('ListingsService.create — happy path + upsert', () => {
    beforeEach(() => {
        jest.spyOn(Date, 'now').mockReturnValue(NOW_S * 1000);
    });
    afterEach(() => {
        jest.restoreAllMocks();
    });
    it('inserts on ok + on-chain match + within-window and reads back the DTO', async () => {
        const ord = createOrdMock();
        const drizzle = createDrizzleMock({
            limit: jest.fn().mockResolvedValue([persistedRow()]),
        });
        const service = new listings_service_1.ListingsService(drizzle, ord, createElectrsMock());
        const result = await service.create(validDto(), ORD_ADDR);
        expect(result).toMatchObject({
            catNumber: 42,
            cats: [42],
            askSats: 21_000,
            payTo: PAY_ADDR,
            catTxid: REAL_TXID,
            catVout: 0,
            ordinalsAddress: ORD_ADDR,
            network: 'mainnet',
        });
        expect(result.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        expect(drizzle.db.insert).toHaveBeenCalled();
        expect(drizzle.db.onDuplicateKeyUpdate).toHaveBeenCalled();
    });
    it('archives the listing a re-listing replaces as `superseded`, opened at its signedAt, before the upsert', async () => {
        const replaced = persistedRow({ id: 'uuid-old', askSats: 18_000, signedAt: NOW_S - 600 });
        const values = jest.fn().mockReturnThis();
        const drizzle = createDrizzleMock({
            for: jest.fn().mockResolvedValue([replaced]),
            values,
            limit: jest.fn().mockResolvedValue([persistedRow()]),
        });
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        await service.create(validDto(), ORD_ADDR);
        expect(drizzle.db.insert.mock.calls.map(([table]) => table)).toEqual([orderbook_archive_1.listingsArchive, listings_1.listings]);
        const { id: _replacedId, ...replacedColumns } = replaced;
        expect(values.mock.calls[0][0]).toEqual([
            {
                ...replacedColumns,
                listingId: 'uuid-old',
                openedAt: new Date((NOW_S - 600) * 1000),
                closeReason: 'superseded',
                settleTxid: null,
                saleSats: null,
                settleBlockHeight: null,
                settleBlockTime: null,
            },
        ]);
    });
    it('read-back DTO carries the multi-cat bundle exactly as persisted (v3 UI needs the full array)', async () => {
        const ord = createOrdMock({ catsAtOutput: [0, 42, 100] });
        const drizzle = createDrizzleMock({
            limit: jest.fn().mockResolvedValue([persistedRow({ catNumber: 0, catsOnUtxo: [0, 42, 100], headlineCatNumber: 0 })]),
        });
        const service = new listings_service_1.ListingsService(drizzle, ord, createElectrsMock());
        const result = await service.create(validDto({ catNumber: 0, cats: [0, 42, 100] }), ORD_ADDR);
        expect(result.cats).toEqual([0, 42, 100]);
        expect(result.catNumber).toBe(0);
    });
    it('throws persist-race when readback returns nothing (concurrent prune)', async () => {
        const ord = createOrdMock();
        const drizzle = createDrizzleMock({ limit: jest.fn().mockResolvedValue([]) });
        const service = new listings_service_1.ListingsService(drizzle, ord, createElectrsMock());
        await expect(service.create(validDto(), ORD_ADDR)).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'persist-race' }),
        });
    });
});
describe('ListingsService.findByCatNumber', () => {
    it('returns the DTO (including the cats bundle) when the row exists', async () => {
        const drizzle = createDrizzleMock({
            limit: jest.fn().mockResolvedValue([persistedRow({ catsOnUtxo: [42, 100] })]),
        });
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        const result = await service.findByCatNumber(42);
        expect(result?.catNumber).toBe(42);
        expect(result?.cats).toEqual([42, 100]);
    });
    it('returns null when the row does not exist', async () => {
        const drizzle = createDrizzleMock({ limit: jest.fn().mockResolvedValue([]) });
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        expect(await service.findByCatNumber(999)).toBeNull();
    });
});
describe('ListingsService.findByOutpoint (v3 UTXO lookup)', () => {
    it('returns the DTO for the UTXO when it exists', async () => {
        const drizzle = createDrizzleMock({
            limit: jest.fn().mockResolvedValue([persistedRow()]),
        });
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        const result = await service.findByOutpoint('mainnet', REAL_TXID, 0);
        expect(result?.catNumber).toBe(42);
    });
    it('returns null when no listing pins this UTXO', async () => {
        const drizzle = createDrizzleMock({ limit: jest.fn().mockResolvedValue([]) });
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        expect(await service.findByOutpoint('mainnet', OTHER_TXID, 0)).toBeNull();
    });
});
describe('ListingsService.findPaginated — bounds', () => {
    const service = () => new listings_service_1.ListingsService(createDrizzleMock(), createOrdMock(), createElectrsMock());
    it('rejects itemsPerPage=0', async () => {
        await expect(service().findPaginated(0, 1)).rejects.toBeInstanceOf(common_1.BadRequestException);
    });
    it('rejects itemsPerPage>100', async () => {
        await expect(service().findPaginated(101, 1)).rejects.toBeInstanceOf(common_1.BadRequestException);
    });
    it('rejects currentPage=0', async () => {
        await expect(service().findPaginated(25, 0)).rejects.toBeInstanceOf(common_1.BadRequestException);
    });
    it('rejects non-integer itemsPerPage', async () => {
        await expect(service().findPaginated(2.5, 1)).rejects.toBeInstanceOf(common_1.BadRequestException);
    });
});
describe('ListingsService.archiveByCatNumber', () => {
    it('moves the cat\'s listing into the archive with the given closure and removes it from the open book', async () => {
        const open = persistedRow({ id: 'row-7' });
        const values = jest.fn().mockReturnThis();
        const deleteWhere = jest.fn().mockResolvedValue(undefined);
        const drizzle = createDrizzleMock({
            for: jest.fn().mockResolvedValue([open]),
            values,
            delete: jest.fn().mockReturnValue({ where: deleteWhere }),
        });
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        const closure = { reason: 'spent', settleTxid: OTHER_TXID, saleSats: null, settleBlock: { height: 900_000, time: 1_795_000_000 } };
        expect(await service.archiveByCatNumber(42, closure)).toBe(true);
        expect(drizzle.db.insert).toHaveBeenCalledWith(orderbook_archive_1.listingsArchive);
        expect(values.mock.calls[0][0]).toEqual([
            expect.objectContaining({
                listingId: 'row-7',
                closeReason: 'spent',
                settleTxid: OTHER_TXID,
                saleSats: null,
                settleBlockHeight: 900_000,
                settleBlockTime: 1_795_000_000,
            }),
        ]);
        expect(drizzle.db.delete).toHaveBeenCalledWith(listings_1.listings);
        const { params } = new mysql_core_1.MySqlDialect().sqlToQuery(deleteWhere.mock.calls[0][0]);
        expect(params).toEqual(['row-7']);
    });
    it('archives and deletes nothing when no listing matches', async () => {
        const drizzle = createDrizzleMock();
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        expect(await service.archiveByCatNumber(42, orderbook_closure_1.CANCELLED)).toBe(false);
        expect(drizzle.db.insert).not.toHaveBeenCalled();
        expect(drizzle.db.delete).not.toHaveBeenCalled();
    });
});
function paginatedDrizzle(rows, total) {
    const offset = jest.fn().mockResolvedValue(rows);
    const rowsChain = {
        from: jest.fn(() => rowsChain),
        orderBy: jest.fn(() => rowsChain),
        limit: jest.fn(() => rowsChain),
        offset,
    };
    const countChain = { from: jest.fn().mockResolvedValue([{ total }]) };
    return { db: { select: jest.fn((arg) => (arg === undefined ? rowsChain : countChain)) }, offset };
}
describe('ListingsService.findPaginated — happy path', () => {
    it('maps rows to DTOs, passes through total, applies (page-1)*perPage offset', async () => {
        const rows = [persistedRow({ id: 'p1', catNumber: 7 }), persistedRow({ id: 'p2', catNumber: 8 })];
        const mock = paginatedDrizzle(rows, 33);
        const service = new listings_service_1.ListingsService(mock, createOrdMock(), createElectrsMock());
        const res = await service.findPaginated(25, 2);
        expect(res).toMatchObject({ total: 33, currentPage: 2, itemsPerPage: 25 });
        expect(res.items).toHaveLength(2);
        expect(res.items[0]).toMatchObject({ catNumber: 7 });
        expect(mock.offset).toHaveBeenCalledWith(25);
    });
});
describe('ListingsService.cancelByCatNumberIfOwnedBy (ownership-scoped withdraw)', () => {
    it('returns false and archives nothing when no row exists for the cat', async () => {
        const drizzle = createDrizzleMock({ limit: jest.fn().mockResolvedValue([]) });
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        expect(await service.cancelByCatNumberIfOwnedBy(42, ORD_ADDR)).toBe(false);
        expect(drizzle.db.transaction).not.toHaveBeenCalled();
    });
    it('returns false and archives nothing when the row is owned by a different address', async () => {
        const drizzle = createDrizzleMock({
            limit: jest.fn().mockResolvedValue([{ id: 'row-x', ordinalsAddress: 'bc1p-a-different-owner' }]),
        });
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        expect(await service.cancelByCatNumberIfOwnedBy(42, ORD_ADDR)).toBe(false);
        expect(drizzle.db.transaction).not.toHaveBeenCalled();
        expect(drizzle.db.delete).not.toHaveBeenCalled();
    });
    it('archives the owner\'s listing as `cancelled`, locked by row id AND owner, and returns true', async () => {
        const lockWhere = jest.fn().mockReturnThis();
        const values = jest.fn().mockReturnThis();
        const drizzle = createDrizzleMock({
            limit: jest.fn().mockResolvedValue([{ id: 'row-1', ordinalsAddress: ORD_ADDR }]),
            for: jest.fn().mockResolvedValue([persistedRow({ id: 'row-1' })]),
            values,
            delete: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) }),
        });
        drizzle.db.where = lockWhere;
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        expect(await service.cancelByCatNumberIfOwnedBy(42, ORD_ADDR)).toBe(true);
        const lockParams = lockWhere.mock.calls.map(([w]) => new mysql_core_1.MySqlDialect().sqlToQuery(w).params);
        expect(lockParams).toContainEqual(['row-1', ORD_ADDR]);
        expect(values.mock.calls[0][0]).toEqual([expect.objectContaining({ listingId: 'row-1', closeReason: 'cancelled' })]);
        expect(drizzle.db.delete).toHaveBeenCalledWith(listings_1.listings);
    });
});
describe('ListingsService.archiveByIdIfUnchanged (pruner close)', () => {
    it('locks the row by both id AND signedAt before archiving it', async () => {
        const lockWhere = jest.fn().mockReturnThis();
        const drizzle = createDrizzleMock({
            for: jest.fn().mockResolvedValue([persistedRow({ id: 'row-1' })]),
            delete: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) }),
        });
        drizzle.db.where = lockWhere;
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        expect(await service.archiveByIdIfUnchanged('row-1', NOW_S, orderbook_closure_1.CANCELLED)).toBe(true);
        const { params } = new mysql_core_1.MySqlDialect().sqlToQuery(lockWhere.mock.calls[0][0]);
        expect(params).toEqual(['row-1', NOW_S]);
    });
    it('closes nothing when the row was re-listed since the snapshot (signedAt moved)', async () => {
        const drizzle = createDrizzleMock();
        const service = new listings_service_1.ListingsService(drizzle, createOrdMock(), createElectrsMock());
        expect(await service.archiveByIdIfUnchanged('row-1', NOW_S, orderbook_closure_1.CANCELLED)).toBe(false);
        expect(drizzle.db.delete).not.toHaveBeenCalled();
    });
});
//# sourceMappingURL=listings.service.spec.js.map