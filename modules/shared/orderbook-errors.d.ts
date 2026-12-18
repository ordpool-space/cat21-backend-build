import { Logger } from '@nestjs/common';
import type { OrdClientService } from '../sync/ord-client.service';
export declare function throwOrdLookupFailed(): never;
export declare function throwCatNotFound(detail: string): never;
export declare function readLiveCatsOrThrow(ordClient: Pick<OrdClientService, 'getCatsAtOutput'>, logger: Logger, txid: string, vout: number, nextStep: string): Promise<number[]>;
