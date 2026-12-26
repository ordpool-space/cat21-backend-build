import type { NestFastifyApplication } from '@nestjs/platform-fastify';
export declare const MAX_CATS_PER_COIN = 1000;
export declare const MAX_ENTRIES_PER_CONTAINER = 1000;
export declare const MAX_ENTRIES_PER_BODY: number;
export declare function hasTooManyEntries(body: unknown): boolean;
export declare function limitBodyEntries(app: NestFastifyApplication): void;
