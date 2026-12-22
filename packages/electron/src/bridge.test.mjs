import { expect, it, vi } from "vite-plus/test";
import { answerTo } from "./bridge.mjs";

it("opens Bloom Library for openLibrary, and answers the request", () => {
    const openLibrary = vi.fn();
    const answer = answerTo(JSON.stringify({ kind: "request", id: "a-1", method: "openLibrary" }), openLibrary);
    expect(openLibrary).toHaveBeenCalledOnce();
    expect(JSON.parse(answer ?? "")).toEqual({ kind: "response", id: "a-1", method: "openLibrary" });
});

it("does nothing for any other message", () => {
    const openLibrary = vi.fn();
    const others = [
        JSON.stringify({ kind: "request", id: "a-2", method: "getBookCollection" }),
        JSON.stringify({ kind: "event", method: "openLibrary" }),
        "null",
        "not JSON",
    ];
    for (const message of others) expect(answerTo(message, openLibrary)).toBeUndefined();
    expect(openLibrary).not.toHaveBeenCalled();
});
