// Tests the helper in packages/shared, which has no test runner of its own.
import { expect, test, vi } from "vite-plus/test";

const useEffect = vi.fn();
vi.mock("react", () => ({ useEffect }));

const { useMountEffect } = await import("bloom-reader-shared/util/useMountEffect");

test("gives React the effect with no dependencies, so it runs only on mount", () => {
    const effect = () => {};

    useMountEffect(effect);

    expect(useEffect).toHaveBeenCalledWith(effect, []);
});
