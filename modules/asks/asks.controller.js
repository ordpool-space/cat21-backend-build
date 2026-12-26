"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AsksController = void 0;
const openapi = require("@nestjs/swagger");
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const throttler_1 = require("@nestjs/throttler");
const cat21_session_guard_1 = require("../shared/cat21-session.guard");
const create_ask_dto_1 = require("./dto/create-ask.dto");
const ask_dto_1 = require("./dto/ask.dto");
const asks_service_1 = require("./asks.service");
const SINGLE_ASK_CACHE_CONTROL = 'public, max-age=60, s-maxage=60';
const NO_STORE = 'no-store';
let AsksController = class AsksController {
    constructor(asks) {
        this.asks = asks;
    }
    async create(dto, sessionAddress, reply) {
        try {
            const created = await this.asks.create(dto, sessionAddress);
            reply.header('Cache-Control', NO_STORE);
            return created;
        }
        catch (err) {
            reply.header('Cache-Control', NO_STORE);
            throw err;
        }
    }
    async findByCatNumber(catNumber, reply) {
        const ask = await this.asks.findByCatNumber(catNumber);
        if (!ask) {
            reply.header('Cache-Control', NO_STORE);
            return null;
        }
        reply.header('Cache-Control', SINGLE_ASK_CACHE_CONTROL);
        return ask;
    }
    async findPaginated(itemsPerPage, currentPage) {
        return this.asks.findPaginated(itemsPerPage, currentPage);
    }
    async delete(catNumber, sessionAddress, reply) {
        await this.asks.cancelByCatNumberIfOwnedBy(catNumber, sessionAddress);
        reply.header('Cache-Control', NO_STORE);
    }
};
exports.AsksController = AsksController;
__decorate([
    (0, common_1.Post)(),
    (0, common_1.HttpCode)(201),
    (0, throttler_1.Throttle)({ default: { limit: 5, ttl: 60_000 } }),
    (0, common_1.UseGuards)(throttler_1.ThrottlerGuard, cat21_session_guard_1.Cat21SessionGuard),
    (0, swagger_1.ApiOperation)({
        summary: 'Create or overwrite a cat ask',
        description: "Publishes a sell intent to the CAT-21 orderbook. Authentication is header-based " +
            "via the Cat21SessionGuard (X-Cat21-Session-Address / -Valid-Until / -Signature). " +
            "The session address must match `dto.ordinalsAddress`. The server cross-checks " +
            "with ord that the address really owns cat #`catNumber` at outpoint `catTxid:catVout` " +
            "RIGHT NOW. Any tamper is rejected with a specific error code. cat_number is unique " +
            "(re-POSTing for a cat OVERWRITES the previous ask, the price change flow). " +
            "Rate-limited to 5/min/IP.",
    }),
    (0, swagger_1.ApiPayloadTooLargeResponse)({ description: 'The body is over 1 MiB, or has too many keys and list items.' }),
    (0, swagger_1.ApiTooManyRequestsResponse)({ description: 'Exceeded 5 ask publishes per minute per IP.' }),
    (0, swagger_1.ApiCreatedResponse)({ type: ask_dto_1.AskDto }),
    (0, swagger_1.ApiBadRequestResponse)({
        description: 'Rejection with a code:\n' +
            '- `network-mismatch`: DTO network doesn\'t match this backend\'s deployment\n' +
            '- `session-address-mismatch`: session address ≠ dto.ordinalsAddress\n' +
            '- `headline-not-in-bundle`: catNumber not in cats[]\n' +
            '- `outpoint-lookup-failed`: electrs could not answer for the UTXO\n' +
            '- `ord-lookup-failed`: upstream ord unreachable\n' +
            '- `cat-not-found`: ord does not know this cat (or it sits at an unspendable output)\n' +
            '- `invalid-pay-to`: payTo is not an address of this network\n' +
            '- `cats-bundle-drift`: signed cats bundle no longer matches the UTXO\n' +
            '- `not-current-owner`: session address is not the current on-chain owner\n' +
            '- `outpoint-mismatch`: cat has moved; re-submit against the current UTXO',
    }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, cat21_session_guard_1.Cat21SessionAddress)()),
    __param(2, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [create_ask_dto_1.CreateAskDto, String, Object]),
    __metadata("design:returntype", Promise)
], AsksController.prototype, "create", null);
__decorate([
    (0, common_1.Get)('cat/:catNumber'),
    (0, swagger_1.ApiOperation)({
        summary: 'Get the active ask for a cat',
        description: 'Returns the active ask for cat #catNumber, or null if the cat is not currently ' +
            'listed. "Not listed" is a normal state, so it answers 200, not an error. ' +
            'The seller is authenticated by the Cat21 session token (a BIP-322 signature over the session message, not over this ask). At insert the server checks that the session address holds the UTXO (electrs) and that ord lists the submitted cats on it. `askSats` and `payTo` are what the seller submitted under that session; no signature covers them, so a client trusts cat21-indexer for them.',
    }),
    (0, swagger_1.ApiParam)({
        name: 'catNumber',
        description: 'Cat number (0 = Genesis Cat).',
        example: 42,
        schema: { type: 'integer', minimum: 0 },
    }),
    (0, swagger_1.ApiExtraModels)(ask_dto_1.AskDto),
    (0, swagger_1.ApiOkResponse)({
        description: 'The active ask, or null when the cat is not listed.',
        schema: { allOf: [{ $ref: (0, swagger_1.getSchemaPath)(ask_dto_1.AskDto) }], nullable: true },
    }),
    __param(0, (0, common_1.Param)('catNumber', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], AsksController.prototype, "findByCatNumber", null);
__decorate([
    (0, common_1.Get)(':itemsPerPage/:currentPage'),
    (0, swagger_1.ApiOperation)({
        summary: 'Browse the CAT-21 orderbook',
        description: 'Paginated feed of all active asks, most recently listed first. Bounded at ' +
            '100 items per page. No Cache-Control set, so the edge bypasses the cache (orderbook changes ' +
            'per ask/archive).',
    }),
    (0, swagger_1.ApiParam)({
        name: 'itemsPerPage',
        description: 'Page size, 1..100.',
        example: 25,
        schema: { type: 'integer', minimum: 1, maximum: 100 },
    }),
    (0, swagger_1.ApiParam)({
        name: 'currentPage',
        description: 'Page number, 1-indexed.',
        example: 1,
        schema: { type: 'integer', minimum: 1 },
    }),
    (0, swagger_1.ApiOkResponse)({ type: ask_dto_1.PaginatedAsksDto }),
    __param(0, (0, common_1.Param)('itemsPerPage', common_1.ParseIntPipe)),
    __param(1, (0, common_1.Param)('currentPage', common_1.ParseIntPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number]),
    __metadata("design:returntype", Promise)
], AsksController.prototype, "findPaginated", null);
__decorate([
    (0, common_1.Delete)('cat/:catNumber'),
    (0, common_1.HttpCode)(204),
    (0, common_1.UseGuards)(throttler_1.ThrottlerGuard, cat21_session_guard_1.Cat21SessionGuard),
    (0, throttler_1.Throttle)({ default: { limit: 30, ttl: 60_000 } }),
    (0, swagger_1.ApiOperation)({
        summary: 'Withdraw an ask (seller unlists)',
        description: 'Removes the ask for cat #catNumber from the open orderbook iff the session token ' +
            "proves control of the ask's `ordinalsAddress`; the row is kept in the orderbook " +
            'archive as `cancelled`. The archiver uses AsksService directly and is ' +
            "unaffected by this route's auth.",
    }),
    (0, swagger_1.ApiNoContentResponse)({ description: 'Withdrawn (or already absent; a wrong-owner request also 204s without leaking whether the row existed).' }),
    __param(0, (0, common_1.Param)('catNumber', common_1.ParseIntPipe)),
    __param(1, (0, cat21_session_guard_1.Cat21SessionAddress)()),
    __param(2, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", Promise)
], AsksController.prototype, "delete", null);
exports.AsksController = AsksController = __decorate([
    (0, swagger_1.ApiTags)('asks'),
    (0, common_1.Controller)('api/v1/asks'),
    __metadata("design:paramtypes", [asks_service_1.AsksService])
], AsksController);
//# sourceMappingURL=asks.controller.js.map