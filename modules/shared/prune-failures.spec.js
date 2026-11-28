"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const prune_failures_1 = require("./prune-failures");
describe('PruneFailures', () => {
    const logger = () => ({ error: jest.fn() });
    it('records a throwing step, runs the next one, and fails the run with every cause', async () => {
        const failures = new prune_failures_1.PruneFailures();
        const first = new Error('first broke');
        const ran = [];
        await failures.attempt('row-1', async () => {
            ran.push('row-1');
            throw first;
        });
        await failures.attempt('row-2', async () => {
            ran.push('row-2');
        });
        expect(ran).toEqual(['row-1', 'row-2']);
        expect(failures.count).toBe(1);
        const log = logger();
        let thrown;
        try {
            failures.throwIfAny(log, 'Test prune');
        }
        catch (e) {
            thrown = e;
        }
        expect(thrown).toBeInstanceOf(AggregateError);
        expect(thrown.errors).toEqual([first]);
        expect(thrown.message).toBe('Test prune: 1 row(s) failed: row-1');
        expect(log.error.mock.calls[0][0]).toBe('Test prune: row-1 failed and stays open for the next run: first broke');
    });
    it('does not throw or log when every step succeeded', async () => {
        const failures = new prune_failures_1.PruneFailures();
        await failures.attempt('row-1', async () => undefined);
        const log = logger();
        expect(() => failures.throwIfAny(log, 'Test prune')).not.toThrow();
        expect(log.error).not.toHaveBeenCalled();
    });
});
//# sourceMappingURL=prune-failures.spec.js.map