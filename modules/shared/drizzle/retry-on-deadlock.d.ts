export declare function retryOnDeadlock<T>(transaction: () => Promise<T>): Promise<T>;
