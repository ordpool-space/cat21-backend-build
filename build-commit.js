"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BUILD_COMMIT = exports.BUILD_COMMIT_FILE = void 0;
exports.readBuildCommit = readBuildCommit;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
exports.BUILD_COMMIT_FILE = 'commit.txt';
function readBuildCommit(dir) {
    const file = (0, node_path_1.join)(dir, exports.BUILD_COMMIT_FILE);
    return (0, node_fs_1.existsSync)(file) ? (0, node_fs_1.readFileSync)(file, 'utf8').trim() : null;
}
exports.BUILD_COMMIT = readBuildCommit(__dirname);
//# sourceMappingURL=build-commit.js.map