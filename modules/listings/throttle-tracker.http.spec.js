"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const common_1 = require("@nestjs/common");
const platform_fastify_1 = require("@nestjs/platform-fastify");
const testing_1 = require("@nestjs/testing");
const throttler_1 = require("@nestjs/throttler");
const cat21_session_guard_1 = require("../shared/cat21-session.guard");
const listings_controller_1 = require("./listings.controller");
const listings_service_1 = require("./listings.service");
describe('ThrottlerGuard on POST /api/v1/listings: one bucket per client IP', () => {
    let app;
    beforeEach(async () => {
        const module = await testing_1.Test.createTestingModule({
            imports: [throttler_1.ThrottlerModule.forRoot([{ ttl: 60_000, limit: 30 }])],
            controllers: [listings_controller_1.ListingsController],
            providers: [{ provide: listings_service_1.ListingsService, useValue: { create: jest.fn().mockResolvedValue({ id: 'x' }) } }],
        })
            .overrideGuard(cat21_session_guard_1.Cat21SessionGuard)
            .useValue({ canActivate: (ctx) => { ctx.switchToHttp().getRequest().cat21SessionAddress = 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxq7pkrz9'; return true; } })
            .compile();
        app = module.createNestApplication(new platform_fastify_1.FastifyAdapter({ logger: false, trustProxy: '127.0.0.1' }));
        app.useGlobalPipes(new common_1.ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
        await app.init();
        await app.getHttpAdapter().getInstance().ready();
    });
    afterEach(async () => { await app?.close(); });
    const body = {
        catNumber: 42, cats: [42], network: 'mainnet', askSats: 21_000,
        payTo: 'bc1qz69ej270c3q9qvgt822t6pm3zdksk2x35j2jlm',
        catTxid: 'ab49227cce490e2137872f7d08924187ee4f4bc7e8b3bda7ac63d7bba1d897df', catVout: 0,
        ordinalsAddress: 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxq7pkrz9',
    };
    async function statuses(headersFor) {
        const out = [];
        for (let i = 0; i < 6; i++) {
            out.push((await app.inject({ method: 'POST', url: '/api/v1/listings', payload: body, headers: headersFor(i) })).statusCode);
        }
        return out;
    }
    it('a different Authorization: Bearer per request shares the bucket: the 6th is 429', async () => {
        expect(await statuses((i) => ({ authorization: `Bearer token-${i}` }))).toEqual([201, 201, 201, 201, 201, 429]);
    });
    it('a forged X-Forwarded-For entry left of the proxy-appended client IP shares the bucket: the 6th is 429', async () => {
        expect(await statuses((i) => ({ 'x-forwarded-for': `10.0.0.${i}, 203.0.113.7` }))).toEqual([201, 201, 201, 201, 201, 429]);
    });
    it('two client IPs as the proxy reports them get two buckets (the control: the tracker is the IP)', async () => {
        await statuses(() => ({ 'x-forwarded-for': '203.0.113.7' }));
        const other = await app.inject({ method: 'POST', url: '/api/v1/listings', payload: body, headers: { 'x-forwarded-for': '203.0.113.8' } });
        expect(other.statusCode).toBe(201);
    });
});
//# sourceMappingURL=throttle-tracker.http.spec.js.map