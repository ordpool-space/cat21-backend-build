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
var OrdClientService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrdClientService = void 0;
exports.parseSatpoint = parseSatpoint;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const cat21_validation_1 = require("ordpool-sdk/cat21-validation");
const FETCH_TIMEOUT_MS = 30_000;
let OrdClientService = OrdClientService_1 = class OrdClientService {
    constructor(configService) {
        this.logger = new common_1.Logger(OrdClientService_1.name);
        this.baseUrl = configService.getOrThrow('ORD_API_URL');
    }
    async getLatestCatNumber() {
        const data = await this.fetchJson(`${this.baseUrl}/cats`);
        if (data.ids.length === 0)
            return -1;
        const newest = await this.getCat(data.ids[0]);
        return newest?.number ?? -1;
    }
    async getCat(catNumberOrId) {
        return this.fetchJson(`${this.baseUrl}/cat/${catNumberOrId}`, true);
    }
    async getCatCurrentLocation(catNumber) {
        const cat = await this.getCat(catNumber);
        if (!cat)
            return null;
        const insc = await this.fetchJson(`${this.baseUrl}/inscription/${cat.id}`, true);
        if (!insc || !insc.address)
            return null;
        const parsed = parseSatpoint(insc.satpoint);
        if (!parsed)
            return null;
        return {
            txid: parsed.txid,
            vout: parsed.vout,
            ordinalsAddress: insc.address,
        };
    }
    async getCatsAtOutput(txid, vout) {
        const reader = (0, cat21_validation_1.cat21OrdFetchReader)(this.baseUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
        return (0, cat21_validation_1.getCatsAtOutput)(reader, txid, vout);
    }
    async getBlockHeight() {
        const height = await this.readOrUnknown('/r/blockheight');
        return typeof height === 'number' && Number.isSafeInteger(height) ? height : 'unknown';
    }
    async getBlockHash(height) {
        const hash = await this.readOrUnknown(`/r/blockhash/${height}`);
        return typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash) ? hash : 'unknown';
    }
    async readOrUnknown(path) {
        try {
            return await this.fetchJson(`${this.baseUrl}${path}`);
        }
        catch (err) {
            this.logger.warn(`cat21-ord ${path} could not be read: ${err instanceof Error ? err.message : err}`);
            return 'unknown';
        }
    }
    async fetchJson(url, allow404 = false) {
        const res = await fetch(url, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (allow404 && res.status === 404) {
            return null;
        }
        if (!res.ok) {
            throw new Error(`ord API error: ${res.status} ${res.statusText} for ${url}`);
        }
        return res.json();
    }
};
exports.OrdClientService = OrdClientService;
exports.OrdClientService = OrdClientService = OrdClientService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], OrdClientService);
function parseSatpoint(satpoint) {
    const parts = satpoint.split(':');
    if (parts.length !== 3)
        return null;
    const [txid, voutRaw] = parts;
    if (!/^[0-9a-f]{64}$/i.test(txid))
        return null;
    const vout = Number.parseInt(voutRaw, 10);
    if (!Number.isInteger(vout) || vout < 0)
        return null;
    return { txid: txid.toLowerCase(), vout };
}
//# sourceMappingURL=ord-client.service.js.map