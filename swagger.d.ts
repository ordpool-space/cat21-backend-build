import { INestApplication } from '@nestjs/common';
import { OpenAPIObject } from '@nestjs/swagger';
export declare function createSwaggerDocument(app: INestApplication): OpenAPIObject;
export declare function setupSwagger(app: INestApplication): void;
