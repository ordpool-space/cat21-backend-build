import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MySql2Database } from 'drizzle-orm/mysql2';
import * as schema from './schema';
export declare const DB_CONNECTION_LIMIT = 10;
export declare const DB_QUEUE_LIMIT = 100;
export declare const DB_MAX_STATEMENT_TIME_SECONDS = 10;
export declare class DrizzleService implements OnModuleInit, OnModuleDestroy {
    private readonly logger;
    private readonly pool;
    readonly db: MySql2Database<typeof schema>;
    private readonly databaseUrl;
    constructor(configService: ConfigService);
    onModuleInit(): Promise<void>;
    onModuleDestroy(): Promise<void>;
}
