import { describe, expect, test } from "vite-plus/test";
import { shelfCssColor, shelfForegroundColor } from "./shelfColor";

describe("shelfCssColor", () => {
    test("reads six hex digits as RRGGBB", () => {
        expect(shelfCssColor("1d94A4")).toBe("rgba(29, 148, 164, 1)");
    });

    test("reads eight hex digits as AARRGGBB, as Android does", () => {
        expect(shelfCssColor("80ff0000")).toBe(`rgba(255, 0, 0, ${0x80 / 255})`);
    });

    test("gives nothing for a colour that Android cannot read", () => {
        expect(shelfCssColor("#ffffff")).toBeUndefined();
        expect(shelfCssColor("blue")).toBeUndefined();
        expect(shelfCssColor("fff")).toBeUndefined();
    });
});

describe("shelfForegroundColor", () => {
    test("is black when red or green is 255, as the existing Bloom Reader's integer arithmetic makes it", () => {
        expect(shelfForegroundColor("ffffff")).toBe("black");
        expect(shelfForegroundColor("ff0000")).toBe("black");
        expect(shelfForegroundColor("00ff00")).toBe("black");
    });

    test("is white for every other colour, even a light one, and for one that cannot be read", () => {
        expect(shelfForegroundColor("0000ff")).toBe("white");
        expect(shelfForegroundColor("e0e0e0")).toBe("white");
        expect(shelfForegroundColor("1d94a4")).toBe("white");
        expect(shelfForegroundColor("nonsense")).toBe("white");
    });
});
