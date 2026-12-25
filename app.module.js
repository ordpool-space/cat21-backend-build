"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const schedule_1 = require("@nestjs/schedule");
const throttler_1 = require("@nestjs/throttler");
const app_controller_1 = require("./app.controller");
const env_config_1 = require("./env.config");
const drizzle_module_1 = require("./modules/shared/drizzle/drizzle.module");
const bids_module_1 = require("./modules/bids/bids.module");
const cats_module_1 = require("./modules/cats/cats.module");
const asks_module_1 = require("./modules/asks/asks.module");
const sync_module_1 = require("./modules/sync/sync.module");
const fixed_window_storage_1 = require("./modules/shared/fixed-window-storage");
const throttle_tracker_1 = require("./modules/shared/throttle-tracker");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [
            config_1.ConfigModule.forRoot({ isGlobal: true, validate: env_config_1.validate }),
            schedule_1.ScheduleModule.forRoot(),
            throttler_1.ThrottlerModule.forRoot({ ...throttle_tracker_1.THROTTLER_OPTIONS, storage: new fixed_window_storage_1.FixedWindowStorage() }),
            drizzle_module_1.DrizzleModule,
            cats_module_1.CatsModule,
            sync_module_1.SyncModule,
            asks_module_1.AsksModule,
            bids_module_1.BidsModule,
        ],
        controllers: [app_controller_1.AppController],
    })
], AppModule);
//# sourceMappingURL=app.module.js.map