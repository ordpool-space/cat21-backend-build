import type { Logger } from '@nestjs/common';
export declare class ArchiveFailures {
    private readonly failures;
    attempt(rowId: string, step: () => Promise<void>): Promise<void>;
    get count(): number;
    throwIfAny(logger: Logger, run: string): void;
}
