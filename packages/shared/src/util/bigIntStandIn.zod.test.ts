import { afterEach, expect, test } from "vite-plus/test";

// Zod is loaded once per test file, so this test has a file of its own. When it fails, Zod no longer needs BigInt to
// load, and bigIntStandIn.ts can go.
const scope = globalThis as { BigInt?: unknown };
const realBigInt = scope.BigInt;

afterEach(() => {
    scope.BigInt = realBigInt;
});

test("Zod cannot load without BigInt", async () => {
    delete scope.BigInt;
    await expect(import("zod")).rejects.toThrow(/BigInt/);
});
