"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var Cat21SessionGuard_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.Cat21SessionAddress = exports.Cat21SessionGuard = void 0;
exports.ApiSessionHeaders = ApiSessionHeaders;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const cat21_session_1 = require("ordpool-sdk/cat21-session");
const cat21_validation_1 = require("ordpool-sdk/cat21-validation");
const TEXT_CODES = {
    'not-a-session-message': 'session-not-a-session-message',
    'malformed-address': 'session-malformed-address',
    'malformed-timestamp': 'session-malformed-timestamp',
    'session-expired': 'session-expired',
    'session-too-far-in-future': 'session-too-far-in-future',
};
const SESSION_TEXTS = [
    { build: cat21_session_1.buildCat21SessionMessage, read: cat21_session_1.readCat21SessionMessage },
    { build: cat21_session_1.buildCat21SessionMessageV1, read: cat21_session_1.readCat21SessionMessageV1 },
];
let Cat21SessionGuard = Cat21SessionGuard_1 = class Cat21SessionGuard {
    constructor() {
        this.logger = new common_1.Logger(Cat21SessionGuard_1.name);
    }
    canActivate(context) {
        const req = context.switchToHttp().getRequest();
        const address = readHeader(req, 'x-cat21-session-address');
        const validUntilIso = readHeader(req, 'x-cat21-session-valid-until');
        const signatureBase64 = readHeader(req, 'x-cat21-session-signature');
        if (!address || !validUntilIso || !signatureBase64) {
            throw new common_1.UnauthorizedException({
                code: 'session-headers-missing',
                detail: 'Requires X-Cat21-Session-Address, X-Cat21-Session-Valid-Until, and X-Cat21-Session-Signature headers.',
            });
        }
        const nowMs = Date.now();
        let refusal;
        for (const { build, read } of SESSION_TEXTS) {
            const message = build({ address, validUntilIso });
            const session = read(message, nowMs);
            if (!session.ok) {
                throw new common_1.UnauthorizedException({
                    code: TEXT_CODES[session.reason],
                    detail: `X-Cat21-Session-Address or X-Cat21-Session-Valid-Until: ${session.reason} (${address}, ${validUntilIso}).`,
                });
            }
            const result = (0, cat21_validation_1.verifyBip322Signature)({ address, message, signatureBase64 });
            if (result.ok) {
                req.cat21SessionAddress = address;
                return true;
            }
            refusal ??= result;
        }
        throw new common_1.UnauthorizedException({
            code: `session-${refusal?.reason}`,
            detail: refusal?.detail ?? `BIP-322 verify rejected: ${refusal?.reason}`,
        });
    }
};
exports.Cat21SessionGuard = Cat21SessionGuard;
exports.Cat21SessionGuard = Cat21SessionGuard = Cat21SessionGuard_1 = __decorate([
    (0, common_1.Injectable)()
], Cat21SessionGuard);
exports.Cat21SessionAddress = (0, common_1.createParamDecorator)((_data, ctx) => {
    const req = ctx.switchToHttp().getRequest();
    const addr = req.cat21SessionAddress;
    if (!addr) {
        throw new Error('@Cat21SessionAddress() used on a route without @UseGuards(Cat21SessionGuard)');
    }
    return addr;
});
function ApiSessionHeaders() {
    return (0, common_1.applyDecorators)((0, swagger_1.ApiHeader)({ name: 'X-Cat21-Session-Address', required: true, description: 'Ordinals address the caller controls (the BIP-322 signer).' }), (0, swagger_1.ApiHeader)({ name: 'X-Cat21-Session-Valid-Until', required: true, description: 'ISO-8601 expiry the signature commits to (at most 24 hours and 5 minutes ahead).' }), (0, swagger_1.ApiHeader)({ name: 'X-Cat21-Session-Signature', required: true, description: 'base64 BIP-322 signature over the canonical session message.' }));
}
function readHeader(req, name) {
    const v = req.headers[name];
    if (typeof v === 'string' && v.length > 0)
        return v;
    if (Array.isArray(v) && v.length > 0 && typeof v[0] === 'string')
        return v[0];
    return null;
}
//# sourceMappingURL=cat21-session.guard.js.map