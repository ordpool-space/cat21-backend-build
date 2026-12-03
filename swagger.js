"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSwaggerDocument = createSwaggerDocument;
exports.setupSwagger = setupSwagger;
const swagger_1 = require("@nestjs/swagger");
function createSwaggerDocument(app) {
    const config = new swagger_1.DocumentBuilder()
        .setTitle('CAT-21 Backend')
        .setDescription('REST API for CAT-21 cat data with traits. Expand responses and click "Schema" to see full type information.')
        .setVersion('0.1.0')
        .build();
    return swagger_1.SwaggerModule.createDocument(app, config);
}
function setupSwagger(app) {
    swagger_1.SwaggerModule.setup('docs', app, createSwaggerDocument(app), {
        swaggerOptions: {
            defaultModelsExpandDepth: -1,
            defaultModelExpandDepth: 1,
            docExpansion: 'list',
            tryItOutEnabled: true,
        },
    });
}
//# sourceMappingURL=swagger.js.map