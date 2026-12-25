import { OnModuleInit } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { CatsService } from './cats.service';
import { CatDto, CatNumbersPaginatedResultDto, CatSearchQueryDto, CatSearchResultDto, CatsPaginatedResultDto, ExtendedHealthDto, FeeRateSampleDto, HealthDto, StatusDto } from './dto/cat.dto';
export declare const IMAGE_CACHE_ENTRIES: {
    readonly svg: 1000;
    readonly webp: 200;
    readonly social: 200;
};
export declare function redirectToCanonical(request: FastifyRequest, reply: FastifyReply, catNumber: number, file: string): boolean;
export declare const SEARCH_REQUESTS_PER_MINUTE = 120;
export declare const MAX_SAMPLE_RATES = 100;
export declare const SAMPLE_REQUESTS_PER_MINUTE = 30;
export declare class CatsController implements OnModuleInit {
    private readonly catsService;
    private readonly logger;
    constructor(catsService: CatsService);
    onModuleInit(): Promise<void>;
    private assertRenderFonts;
    getHealth(): HealthDto;
    getExtendedHealth(reply: FastifyReply): Promise<ExtendedHealthDto>;
    getStatus(): Promise<StatusDto>;
    getCatByNumber(catNumber: number, reply: FastifyReply): Promise<CatDto>;
    getCatByTxHash(txHash: string, reply: FastifyReply): Promise<CatDto>;
    private readonly svgs;
    private readonly webps;
    private readonly socialCards;
    private imageCat;
    private catSvg;
    getCatSvg(catNumber: number, request: FastifyRequest, reply: FastifyReply): Promise<undefined>;
    getCatWebp(catNumber: number, request: FastifyRequest, reply: FastifyReply): Promise<undefined>;
    getCatSocialCard(catNumber: number, request: FastifyRequest, reply: FastifyReply): Promise<undefined>;
    getCats(itemsPerPage: number, currentPage: number): Promise<CatsPaginatedResultDto>;
    getCatNumbers(itemsPerPage: number, currentPage: number, sort?: string): Promise<CatNumbersPaginatedResultDto>;
    randomCat(query: CatSearchQueryDto, reply: FastifyReply): Promise<{
        catNumber: number;
    }>;
    searchCats(itemsPerPage: number, currentPage: number, query: CatSearchQueryDto): Promise<CatSearchResultDto>;
    sampleCatsByFeeRate(rates?: string): Promise<FeeRateSampleDto[]>;
}
