"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderWord = renderWord;
exports.textRendersAsGlyphs = textRendersAsGlyphs;
const sharp = require("sharp");
async function renderWord(family) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="32">` +
        `<rect width="160" height="32" fill="#fff"/>` +
        `<text x="4" y="24" font-family="${family}" font-weight="bold" font-size="20" fill="#000">Bitcoin</text></svg>`;
    return sharp(Buffer.from(svg)).raw().toBuffer();
}
async function textRendersAsGlyphs() {
    const [serif, mono] = await Promise.all([renderWord('Times New Roman, Times'), renderWord('Courier New, Courier')]);
    const inked = (buf) => buf.some((byte) => byte < 128);
    return inked(serif) && inked(mono) && !serif.equals(mono);
}
//# sourceMappingURL=render-fonts-check.js.map