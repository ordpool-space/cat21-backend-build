import type { NestFastifyApplication } from '@nestjs/platform-fastify';
export declare const MAX_ENTRIES_PER_CONTAINER = 5000;
export declare const MAX_ENTRIES_PER_BODY = 10000;
export declare function hasTooManyEntries(body: unknown): boolean;
export declare function limitBodyEntries(app: NestFastifyApplication): void;
