import { expect, test, vi } from "vite-plus/test";

vi.mock("../util/FileUtil", () => ({ findHtmFile: () => "" }));
vi.mock("./BookStorage", () => ({ openBookForReading: async () => "" }));

import { createBookOpener } from "./openBook";

/** A device with the one folder that every book is unpacked into, a file at a time. */
function fakeDevice() {
    const files = new Set<string>();
    return {
        files,
        unpack: async (bookPath: string) => {
            files.clear();
            for (const file of ["meta.json", `${bookPath}.htm`, "audio.mp3"]) {
                if (bookPath === "damaged" && file === "audio.mp3") throw new Error("The zip is damaged.");
                await Promise.resolve();
                files.add(`${bookPath}: ${file}`);
            }
            return "/open";
        },
        htmlFileIn: () => [...files].find((name) => name.endsWith(".htm"))!,
    };
}

test("two books asked for at once are unpacked one after the other, each request gets its own book, and the last stays", async () => {
    const device = fakeDevice();
    const openBook = createBookOpener(device);
    const [moon, owl] = await Promise.all([openBook("Moon"), openBook("Owl")]);
    expect(moon).toEqual({ folder: "/open", htmlFile: "Moon: Moon.htm" });
    expect(owl).toEqual({ folder: "/open", htmlFile: "Owl: Owl.htm" });
    expect([...device.files]).toEqual(["Owl: meta.json", "Owl: Owl.htm", "Owl: audio.mp3"]);
});

test("a book that cannot be unpacked does not stop the next", async () => {
    const openBook = createBookOpener(fakeDevice());
    const damaged = openBook("damaged");
    const owl = openBook("Owl");
    await expect(damaged).rejects.toThrow("damaged");
    await expect(owl).resolves.toMatchObject({ htmlFile: "Owl: Owl.htm" });
});
