import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, test } from "vite-plus/test";
import { rangeOf, serveFile } from "./serveFile";
import { newTestFolder } from "./testBooks";

// The cases of rangeOf in AppOriginTest.kt, the same rule on Android.
test.each([
    [null, undefined],
    ["bytes=0-", { start: 0, end: 99 }],
    ["bytes=10-19", { start: 10, end: 19 }],
    ["bytes=90-500", { start: 90, end: 99 }],
    ["bytes=-10", { start: 90, end: 99 }],
    ["bytes=-500", { start: 0, end: 99 }],
    [" bytes=5-5 ", { start: 5, end: 5 }],
    ["bytes=100-", "unsatisfiable"],
    ["bytes=20-10", "unsatisfiable"],
    ["bytes=-0", "unsatisfiable"],
    ["bytes=-", undefined],
    ["bytes=0-1,5-6", undefined],
    ["items=0-1", undefined],
])("the Range header %s of a file of 100 bytes asks for %o", (header, range) => {
    expect(rangeOf(header, 100)).toEqual(range);
});

describe("serveFile", () => {
    const folder = newTestFolder();
    const file = path.join(folder, "Sound.MP3");
    fs.writeFileSync(file, "0123456789");
    const empty = path.join(folder, "empty.css");
    fs.writeFileSync(empty, "");
    afterAll(() => fs.rmSync(folder, { recursive: true }));
    const ask = (filePath: string, init?: RequestInit) =>
        serveFile(filePath, new Request("http://book/x", init), { "X-Test": "yes" });

    test("gives a whole file, with its type and size", async () => {
        const response = await ask(file);
        expect(response.status).toBe(200);
        expect(Object.fromEntries(response.headers)).toEqual({
            "accept-ranges": "bytes",
            "content-length": "10",
            "content-type": "audio/mpeg",
            "x-test": "yes",
        });
        expect(await response.text()).toBe("0123456789");
    });

    test("gives the part that a Range header asks for, as audio and video need to seek", async () => {
        const response = await ask(file, { headers: { Range: "bytes=3-5" } });
        expect(response.status).toBe(206);
        expect(response.headers.get("content-range")).toBe("bytes 3-5/10");
        expect(response.headers.get("content-length")).toBe("3");
        expect(await response.text()).toBe("345");
    });

    test("refuses a range past the end, and says how long the file is", async () => {
        const response = await ask(file, { headers: { Range: "bytes=10-" } });
        expect([response.status, response.headers.get("content-range")]).toEqual([416, "bytes */10"]);
    });

    test("gives an empty file, and only the headers for HEAD", async () => {
        expect(await (await ask(empty)).text()).toBe("");
        const head = await ask(file, { method: "HEAD" });
        expect([head.headers.get("content-length"), await head.text()]).toEqual(["10", ""]);
    });

    test("answers 404 for a missing file and for a folder", async () => {
        expect((await ask(path.join(folder, "none.png"))).status).toBe(404);
        expect((await ask(folder)).status).toBe(404);
    });
});
