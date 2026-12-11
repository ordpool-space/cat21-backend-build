import { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
export declare const DB_BUSY_RETRY_AFTER_SECONDS = 5;
export declare function isDatabaseBusy(exception: unknown): boolean;
export declare class NoStoreOnErrorFilter implements ExceptionFilter {
    private readonly httpAdapterHost;
    constructor(httpAdapterHost: HttpAdapterHost);
    catch(exception: unknown, host: ArgumentsHost): void;
}
