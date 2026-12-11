"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.textRendersAsGlyphs = void 0;
exports.renderFontsDir = renderFontsDir;
exports.renderFontsReady = renderFontsReady;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const render_fonts_check_1 = require("./render-fonts-check");
Object.defineProperty(exports, "textRendersAsGlyphs", { enumerable: true, get: function () { return render_fonts_check_1.textRendersAsGlyphs; } });
function renderFontsDir() {
    const candidates = [(0, node_path_1.join)(__dirname, 'fonts'), (0, node_path_1.join)(__dirname, '..', 'fonts')];
    return candidates.find((dir) => (0, node_fs_1.existsSync)((0, node_path_1.join)(dir, 'fonts.conf'))) ?? null;
}
const fontsDir = renderFontsDir();
if (fontsDir)
    process.env['FONTCONFIG_FILE'] = (0, node_path_1.join)(fontsDir, 'fonts.conf');
let check = null;
function renderFontsReady() {
    check ??= (0, render_fonts_check_1.textRendersAsGlyphs)().catch(() => false);
    return check;
}
//# sourceMappingURL=render-fonts.js.map