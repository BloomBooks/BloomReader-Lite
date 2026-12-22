import { expect, test } from "vite-plus/test";
import { contract, MethodName } from "./contract";
import { noFeatureHandlers } from "./noFeatureHandlers";

test.each(Object.entries(noFeatureHandlers))("the answer to %s without its feature fits the contract", (method, handler) => {
    const result = contract.methods[method as MethodName].result.safeParse((handler as () => unknown)());
    expect(result.success).toBe(true);
});
