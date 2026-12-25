import type { ThrottlerStorage } from '@nestjs/throttler';
export declare class FixedWindowStorage implements ThrottlerStorage {
    private readonly windows;
    private nextSweepAt;
    increment(key: string, ttl: number, limit: number, blockDuration: number): Promise<{
        totalHits: number;
        timeToExpire: number;
        isBlocked: boolean;
        timeToBlockExpire: number;
    }>;
    get size(): number;
    private dropEnded;
}
