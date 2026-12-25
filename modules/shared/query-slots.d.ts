export declare class DatabaseBusyError extends Error {
    constructor();
}
export declare class QuerySlots {
    private readonly slots;
    private readonly maxWaiting;
    private running;
    private readonly waiting;
    constructor(slots: number, maxWaiting: number);
    run<T>(query: () => PromiseLike<T>): Promise<T>;
}
