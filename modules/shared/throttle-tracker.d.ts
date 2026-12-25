interface TrackedRequest {
    ip?: string;
    headers?: Record<string, string | string[] | undefined>;
    socket?: {
        remoteAddress?: string;
    };
}
export declare function addressBucket(address: string): string;
export declare function throttleTracker(req: TrackedRequest): string;
export declare const THROTTLER_OPTIONS: {
    throttlers: {
        ttl: number;
        limit: number;
    }[];
    getTracker: (req: Record<string, any>) => string;
};
export {};
