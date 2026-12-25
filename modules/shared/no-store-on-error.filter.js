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
Object.defineProperty(exports, "__esModule", { value: true });
exports.NoStoreOnErrorFilter = exports.DB_BUSY_RETRY_AFTER_SECONDS = void 0;
exports.isDatabaseBusy = isDatabaseBusy;
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const query_slots_1 = require("./query-slots");
const MARIADB_ER_STATEMENT_TIMEOUT = 1969;
exports.DB_BUSY_RETRY_AFTER_SECONDS = 5;
function isDatabaseBusy(exception) {
    for (let e = exception, depth = 0; e instanceof Error && depth < 3; e = e.cause, depth++) {
        if (e.message === 'Queue limit reached.' || e instanceof query_slots_1.DatabaseBusyError)
            return true;
        if (e.errno === MARIADB_ER_STATEMENT_TIMEOUT)
            return true;
    }
    return false;
}
let NoStoreOnErrorFilter = class NoStoreOnErrorFilter {
    constructor(httpAdapterHost) {
        this.httpAdapterHost = httpAdapterHost;
    }
    catch(exception, host) {
        const { httpAdapter } = this.httpAdapterHost;
        const ctx = host.switchToHttp();
        const response = ctx.getResponse();
        const status = exception instanceof common_1.HttpException ? exception.getStatus() : 500;
        const body = exception instanceof common_1.HttpException
            ? exception.getResponse()
            : { statusCode: 500, message: 'Internal server error' };
        httpAdapter.setHeader(response, 'Cache-Control', 'no-store');
        if (!(exception instanceof common_1.HttpException) && isDatabaseBusy(exception)) {
            httpAdapter.setHeader(response, 'Retry-After', String(exports.DB_BUSY_RETRY_AFTER_SECONDS));
            httpAdapter.reply(response, { statusCode: 503, message: 'Database busy, try again shortly' }, 503);
            return;
        }
        httpAdapter.reply(response, body, status);
    }
};
exports.NoStoreOnErrorFilter = NoStoreOnErrorFilter;
exports.NoStoreOnErrorFilter = NoStoreOnErrorFilter = __decorate([
    (0, common_1.Catch)(),
    __metadata("design:paramtypes", [core_1.HttpAdapterHost])
], NoStoreOnErrorFilter);
//# sourceMappingURL=no-store-on-error.filter.js.map