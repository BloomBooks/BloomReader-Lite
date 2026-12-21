import { afterEach, describe, expect, test } from "vite-plus/test";
import { installBigIntStandIn } from "./bigIntStandIn";

// Zod is loaded once per test file, so this file loads it only in the last test, and bigIntStandIn.zod.test.ts
// shows that Zod cannot load without the stand-in.
const scope = globalThis as { BigInt?: unknown };
const realBigInt = scope.BigInt;

afterEach(() => {
    scope.BigInt = realBigInt;
});

describe("installBigIntStandIn", () => {
    test("leaves a real BigInt alone", () => {
        const withBigInt = { BigInt: realBigInt };
        installBigIntStandIn(withBigInt);
        expect(withBigInt.BigInt).toBe(realBigInt);
    });

    test("supplies Number where there is no BigInt", () => {
        const withoutBigInt: { BigInt?: unknown } = {};
        installBigIntStandIn(withoutBigInt);
        expect(withoutBigInt.BigInt).toBe(Number);
    });

    test("lets Zod load and check the bridge's messages without BigInt", async () => {
        delete scope.BigInt;
        installBigIntStandIn(scope);
        const { z } = await import("zod");
        const schema = z.object({ id: z.string(), count: z.number().int() });
        expect(schema.safeParse({ id: "a", count: 2 }).success).toBe(true);
        expect(schema.safeParse({ id: "a", count: 2.5 }).success).toBe(false);
    });
});
