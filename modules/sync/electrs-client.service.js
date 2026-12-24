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
var ElectrsClientService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ElectrsClientService = void 0;
exports.parseTxIo = parseTxIo;
const node_http_1 = require("node:http");
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const FETCH_TIMEOUT_MS = 15_000;
let ElectrsClientService = ElectrsClientService_1 = class ElectrsClientService {
    constructor(configService) {
        this.logger = new common_1.Logger(ElectrsClientService_1.name);
        this.socketPath = configService.get('ELECTRS_SOCKET_PATH') || undefined;
        this.baseUrl = this.socketPath ? undefined : configService.getOrThrow('ELECTRS_API_URL');
    }
    readingEachTxOnce() {
        const view = Object.create(this);
        const bodies = new Map();
        view.request = async (path) => {
            const known = bodies.get(path);
            if (known)
                return known;
            const res = await this.request(path);
            if (!res.ok || !/^\/tx\/[0-9a-f]{64}$/.test(path))
                return res;
            const body = await res.text();
            const read = {
                status: res.status,
                ok: true,
                json: async () => JSON.parse(body),
                text: async () => body,
            };
            bodies.set(path, read);
            return read;
        };
        return view;
    }
    request(path) {
        const socketPath = this.socketPath;
        if (!socketPath) {
            return fetch(`${String(this.baseUrl)}${path}`, {
                headers: { Accept: 'application/json' },
                signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            });
        }
        return new Promise((resolve, reject) => {
            const req = (0, node_http_1.request)({ socketPath, path, method: 'GET', headers: { Accept: 'application/json', Host: 'localhost' }, timeout: FETCH_TIMEOUT_MS }, (res) => {
                const chunks = [];
                res.on('data', (chunk) => chunks.push(chunk));
                res.on('error', reject);
                res.on('end', () => {
                    const status = res.statusCode ?? 0;
                    const body = Buffer.concat(chunks).toString('utf8');
                    resolve({
                        status,
                        ok: status >= 200 && status < 300,
                        json: async () => JSON.parse(body),
                        text: async () => body,
                    });
                });
            });
            req.on('timeout', () => req.destroy(new Error(`timed out after ${FETCH_TIMEOUT_MS} ms`)));
            req.on('error', reject);
            req.end();
        });
    }
    async getOutpointStatus(txid, vout) {
        let res;
        try {
            res = await this.request(`/tx/${txid}/outspend/${vout}`);
        }
        catch (err) {
            this.logger.warn(`electrs outspend fetch failed for ${txid}:${vout}: ${err instanceof Error ? err.message : err}`);
            return 'unknown';
        }
        if (res.status === 404)
            return 'spent';
        if (!res.ok) {
            this.logger.warn(`electrs outspend returned ${res.status} for ${txid}:${vout}`);
            return 'unknown';
        }
        let body;
        try {
            body = await res.json();
        }
        catch (err) {
            this.logger.warn(`electrs outspend malformed JSON for ${txid}:${vout}: ${err instanceof Error ? err.message : err}`);
            return 'unknown';
        }
        if (typeof body === 'object' &&
            body !== null &&
            'spent' in body &&
            typeof body.spent === 'boolean') {
            if (body.spent)
                return 'spent';
            const exists = await this.txExists(txid);
            if (exists === 'missing')
                return 'spent';
            if (exists === 'unknown')
                return 'unknown';
            return 'unspent';
        }
        this.logger.warn(`electrs outspend unexpected shape for ${txid}:${vout}: ${JSON.stringify(body)}`);
        return 'unknown';
    }
    async fetchTx(txid) {
        try {
            return await this.request(`/tx/${txid}`);
        }
        catch (err) {
            this.logger.warn(`electrs /tx fetch failed for ${txid}: ${err instanceof Error ? err.message : err}`);
            return 'unknown';
        }
    }
    async txExists(txid) {
        const res = await this.fetchTx(txid);
        if (res === 'unknown')
            return 'unknown';
        if (res.status === 404)
            return 'missing';
        if (!res.ok) {
            this.logger.warn(`electrs /tx returned ${res.status} for ${txid}`);
            return 'unknown';
        }
        return 'exists';
    }
    async getSpendingTx(txid, vout) {
        const body = await this.getJson(`/tx/${txid}/outspend/${vout}`, `outspend ${txid}:${vout}`);
        if (body === 'unknown' || body === 'not-found')
            return 'unknown';
        const b = body;
        if (b.spent === false)
            return { spent: false };
        if (b.spent === true && typeof b.txid === 'string' && /^[0-9a-f]{64}$/.test(b.txid)) {
            return { spent: true, txid: b.txid };
        }
        this.logger.warn(`electrs outspend unexpected shape for ${txid}:${vout}: ${JSON.stringify(body)}`);
        return 'unknown';
    }
    async getTxIo(txid) {
        const body = await this.getJson(`/tx/${txid}`, `/tx ${txid}`);
        if (body === 'unknown' || body === 'not-found')
            return body;
        const parsed = parseTxIo(body);
        if (!parsed) {
            this.logger.warn(`electrs /tx unexpected shape for ${txid}`);
            return 'unknown';
        }
        return parsed;
    }
    async getJson(path, label) {
        let res;
        try {
            res = await this.request(path);
        }
        catch (err) {
            this.logger.warn(`electrs ${label} fetch failed: ${err instanceof Error ? err.message : err}`);
            return 'unknown';
        }
        if (res.status === 404)
            return 'not-found';
        if (!res.ok) {
            this.logger.warn(`electrs ${label} returned ${res.status}`);
            return 'unknown';
        }
        try {
            return await res.json();
        }
        catch (err) {
            this.logger.warn(`electrs ${label} malformed JSON: ${err instanceof Error ? err.message : err}`);
            return 'unknown';
        }
    }
    async getTipHeight() {
        let res;
        try {
            res = await this.request('/blocks/tip/height');
        }
        catch (err) {
            this.logger.warn(`electrs tip height fetch failed: ${err instanceof Error ? err.message : err}`);
            return 'unknown';
        }
        if (!res.ok) {
            this.logger.warn(`electrs tip height returned ${res.status}`);
            return 'unknown';
        }
        const height = Number((await res.text()).trim());
        if (!Number.isSafeInteger(height) || height < 0) {
            this.logger.warn('electrs tip height is not a block height');
            return 'unknown';
        }
        return height;
    }
    async isOutpointSpent(txid, vout) {
        return (await this.getOutpointStatus(txid, vout)) === 'spent';
    }
    async getPrevout(txid, vout) {
        const res = await this.fetchTx(txid);
        if (res === 'unknown')
            return 'unknown';
        if (res.status === 404)
            return 'not-found';
        if (!res.ok) {
            this.logger.warn(`electrs /tx returned ${res.status} for ${txid}`);
            return 'unknown';
        }
        let body;
        try {
            body = await res.json();
        }
        catch (err) {
            this.logger.warn(`electrs /tx malformed JSON for ${txid}: ${err instanceof Error ? err.message : err}`);
            return 'unknown';
        }
        const vouts = body.vout;
        if (!Array.isArray(vouts) || vout < 0 || vout >= vouts.length)
            return 'not-found';
        const out = vouts[vout];
        if (typeof out?.scriptpubkey !== 'string' || typeof out?.value !== 'number') {
            this.logger.warn(`electrs /tx vout ${vout} unexpected shape for ${txid}`);
            return 'unknown';
        }
        let script;
        try {
            script = hexToBytes(out.scriptpubkey);
        }
        catch {
            return 'unknown';
        }
        return { script, amountSats: out.value };
    }
};
exports.ElectrsClientService = ElectrsClientService;
exports.ElectrsClientService = ElectrsClientService = ElectrsClientService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], ElectrsClientService);
function parseTxIo(body) {
    if (typeof body !== 'object' || body === null)
        return null;
    const b = body;
    if (typeof b.txid !== 'string' || !Array.isArray(b.vin) || !Array.isArray(b.vout))
        return null;
    const vin = [];
    for (const raw of b.vin) {
        const i = raw;
        if (typeof i?.txid !== 'string' || typeof i.vout !== 'number' || typeof i.prevout?.value !== 'number')
            return null;
        vin.push({ txid: i.txid, vout: i.vout, prevoutValue: i.prevout.value });
    }
    const vout = [];
    for (const raw of b.vout) {
        const o = raw;
        if (typeof o?.scriptpubkey !== 'string' || typeof o.value !== 'number')
            return null;
        const address = typeof o.scriptpubkey_address === 'string' ? o.scriptpubkey_address : null;
        vout.push({ scriptpubkey: o.scriptpubkey, address, value: o.value });
    }
    const status = b.status;
    let confirmation;
    if (status?.confirmed === false) {
        confirmation = null;
    }
    else if (status?.confirmed === true && typeof status.block_height === 'number' && typeof status.block_time === 'number') {
        confirmation = { blockHeight: status.block_height, blockTime: status.block_time };
    }
    else {
        return null;
    }
    return { txid: b.txid, vin, vout, confirmation };
}
function hexToBytes(h) {
    if (h.length % 2 !== 0)
        throw new Error('odd-length hex');
    const out = new Uint8Array(h.length / 2);
    for (let i = 0; i < out.length; i++) {
        const byte = Number.parseInt(h.slice(i * 2, i * 2 + 2), 16);
        if (Number.isNaN(byte))
            throw new Error('invalid hex');
        out[i] = byte;
    }
    return out;
}
//# sourceMappingURL=electrs-client.service.js.map