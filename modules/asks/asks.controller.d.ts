import type { FastifyReply } from 'fastify';
import { CreateAskDto } from './dto/create-ask.dto';
import { AskDto, PaginatedAsksDto } from './dto/ask.dto';
import { AsksService } from './asks.service';
export declare class AsksController {
    private readonly asks;
    constructor(asks: AsksService);
    create(dto: CreateAskDto, sessionAddress: string, reply: FastifyReply): Promise<AskDto>;
    findByCatNumber(catNumber: number, reply: FastifyReply): Promise<AskDto | null>;
    findPaginated(itemsPerPage: number, currentPage: number): Promise<PaginatedAsksDto>;
    delete(catNumber: number, sessionAddress: string, reply: FastifyReply): Promise<void>;
}
