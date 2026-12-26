"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasUniqueItems = hasUniqueItems;
exports.UniqueItems = UniqueItems;
const class_validator_1 = require("class-validator");
function hasUniqueItems(value) {
    return Array.isArray(value) && new Set(value).size === value.length;
}
function UniqueItems(options) {
    return (0, class_validator_1.ValidateBy)({
        name: 'uniqueItems',
        validator: {
            validate: hasUniqueItems,
            defaultMessage: (0, class_validator_1.buildMessage)((eachPrefix) => `${eachPrefix}All $property's elements must be unique`, options),
        },
    }, options);
}
//# sourceMappingURL=unique-items.js.map