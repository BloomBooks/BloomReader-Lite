import { describe, expect, test, vi } from "vite-plus/test";
import { readBloomPlayerMessage } from "./bloomPlayerMessages";

describe("readBloomPlayerMessage", () => {
    test("reads the JSON text that Bloom Player posts", () => {
        expect(readBloomPlayerMessage(JSON.stringify({ messageType: "backButtonClicked" }))).toEqual({
            messageType: "backButtonClicked",
        });
    });

    test("reads sendAnalytics as an event to send now", () => {
        const params = { title: "Moon", possiblePoints: 2 };
        expect(readBloomPlayerMessage({ messageType: "sendAnalytics", event: "comprehension", params })).toEqual({
            messageType: "sendAnalytics",
            event: "comprehension",
            params,
        });
    });

    test("reads updateBookProgressReport as the progress report", () => {
        expect(
            readBloomPlayerMessage({
                messageType: "updateBookProgressReport",
                event: "Pages Read",
                params: { audioPages: 3 },
            })
        ).toEqual({ messageType: "updateBookProgressReport", event: "Pages Read", params: { audioPages: 3 } });
    });

    test("gives a copy of the params, which the app may change", () => {
        const params = { a: 1 };
        const read = readBloomPlayerMessage({ messageType: "sendAnalytics", event: "e", params });
        expect(read?.messageType === "sendAnalytics" && read.params).not.toBe(params);
    });

    test("reads storePageData's key and value, and logError's message", () => {
        expect(readBloomPlayerMessage({ messageType: "storePageData", key: "p2.answer", value: { a: 1 } })).toEqual({
            messageType: "storePageData",
            key: "p2.answer",
            value: { a: 1 },
        });
        expect(readBloomPlayerMessage({ messageType: "logError", message: "oops" })).toEqual({
            messageType: "logError",
            message: "oops",
        });
    });

    test("reads reportBookProperties' canRotate and landscape from its params", () => {
        expect(
            readBloomPlayerMessage({ messageType: "reportBookProperties", params: { canRotate: false, landscape: true } })
        ).toEqual({ messageType: "reportBookProperties", canRotate: false, landscape: true });
    });

    test.each(["showNavBar", "hideNavBar"])("reads %s", (messageType) => {
        expect(readBloomPlayerMessage(JSON.stringify({ messageType }))).toEqual({ messageType });
    });

    test.each([
        [{ messageType: "reportBookProperties" }],
        [{ messageType: "reportBookProperties", params: null }],
        [{ messageType: "reportBookProperties", params: { canRotate: true } }],
        [{ messageType: "reportBookProperties", params: { landscape: false } }],
        [{ messageType: "sendAnalytics", params: {} }],
        [{ messageType: "sendAnalytics", event: "e" }],
        [{ messageType: "updateBookProgressReport", event: "e", params: null }],
        [{ messageType: "updateBookProgressReport", event: "e", params: [1] }],
    ])("logs and drops %j", (data) => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        expect(readBloomPlayerMessage(data)).toBeUndefined();
        expect(warn).toHaveBeenCalledOnce();
        warn.mockRestore();
    });

    test.each([
        [{ messageType: "playbackComplete", params: {} }],
        [{ messageType: "storePageData", value: 1 }],
        ["not JSON"],
        ["7"],
        [null],
    ])("ignores %j", (data) => {
        expect(readBloomPlayerMessage(data)).toBeUndefined();
    });
});
