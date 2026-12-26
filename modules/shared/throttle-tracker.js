"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.THROTTLER_OPTIONS = void 0;
exports.addressBucket = addressBucket;
exports.throttleTracker = throttleTracker;
const node_net_1 = require("node:net");
function isLoopback(address) {
    return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}
function ipv6Groups(address) {
    const inHex = address.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c, d) => `${(+a * 256 + +b).toString(16)}:${(+c * 256 + +d).toString(16)}`);
    const [head, tail, extra] = inHex.split('::');
    if (extra !== undefined)
        return null;
    const left = head ? head.split(':') : [];
    const right = tail !== undefined && tail !== '' ? tail.split(':') : [];
    const fill = tail === undefined ? 0 : 8 - left.length - right.length;
    if (fill < 0)
        return null;
    const groups = [...left, ...Array(fill).fill('0'), ...right];
    return groups.length === 8 ? groups.map((g) => g.toLowerCase().replace(/^0+(?=.)/, '')) : null;
}
function addressBucket(address) {
    if ((0, node_net_1.isIP)(address) !== 6)
        return address;
    const groups = ipv6Groups(address);
    if (!groups)
        return address;
    if (groups.slice(0, 6).join(':') === '0:0:0:0:0:ffff') {
        return groups.slice(6).flatMap((g) => [parseInt(g, 16) >> 8, parseInt(g, 16) & 255]).join('.');
    }
    return `${groups.slice(0, 4).join(':')}::/64`;
}
function throttleTracker(req) {
    const header = req.headers?.['cf-connecting-ip'];
    const cf = typeof header === 'string' ? header.trim() : undefined;
    const address = isLoopback(req.socket?.remoteAddress) && cf && (0, node_net_1.isIP)(cf) ? cf : req.ip ?? 'unknown';
    return addressBucket(address);
}
exports.THROTTLER_OPTIONS = {
    throttlers: [{ ttl: 60_000, limit: 30 }],
    getTracker: (req) => throttleTracker(req),
};
//# sourceMappingURL=throttle-tracker.js.map