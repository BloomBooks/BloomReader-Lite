import path from "node:path";
import { expect, SAMPLE_TITLE, test as base } from "./app";
import { readableBook, writeFile } from "./books";
import { LIBRARY_BOOK, LibraryDriver, startFakeLibrary } from "./library";

const test = base.extend<{ library: LibraryDriver }>({
    library: async ({ app }, provide) => {
        const server = await startFakeLibrary();
        const library = new LibraryDriver(app);
        await library.answerFrom(server.origin);
        await provide(library);
        server.stop();
    },
});

test("Bloom Library opens over the book list, and each way back closes it and returns the keyboard", async ({
    app,
    library,
}) => {
    const listUrl = app.page.url();
    const leaveBy = {
        Back: () => library.clickInBar("Back"),
        "My Books": () => library.clickInBar("My Books"),
        "the site's go_home": () => library.inSite(`void setTimeout(() => window.ParentProxy.postMessage("go_home"))`),
        "Alt+Left": () => library.press("Left", ["alt"]),
        "Alt+Home": () => library.press("Home", ["alt"]),
        // What Windows sends the window for a keyboard's Back key and a mouse's Back button.
        "the Back app command": () =>
            app.electron.evaluate(({ BrowserWindow }) => {
                const event = { preventDefault() {} } as Electron.Event;
                BrowserWindow.getAllWindows()[0].emit("app-command", event, "browser-backward");
            }),
    };
    for (const [name, leave] of Object.entries(leaveBy)) {
        await test.step(name, async () => {
            await library.open();
            await expect.poll(library.title).toBe("Languages");
            expect(await library.keyboardIn()).toBe("site");
            await leave();
            await expect.poll(() => library.isOpen()).toBe(false);
            expect(await library.keyboardIn()).toBe("book list");
        });
    }
    expect(app.page.url()).toBe(listUrl);
    expect(await app.openedOutside()).toEqual([]);
});

test("Back in Bloom Library returns to the page before, with the keyboard still in the site", async ({ library }) => {
    await library.open();
    await expect.poll(library.title).toBe("Languages");
    await library.follow("/second");
    await expect.poll(library.title).toBe("Second page");
    await library.clickInBar("Back");
    await expect.poll(library.title).toBe("Languages");
    expect(await library.isOpen()).toBe(true);
    expect(await library.keyboardIn()).toBe("site");
});

test("a link marked external=true goes to the browser and leaves the library's page", async ({ app, library }) => {
    await library.open();
    await expect.poll(library.title).toBe("Languages");
    const link = "https://bloomlibrary.org/about?external=true";
    await library.follow(link);
    await expect.poll(() => app.openedOutside()).toEqual([link]);
    expect(await library.title()).toBe("Languages");
});

test("a book from Bloom Library arrives in the list, and READ NOW opens it", async ({ app, library }) => {
    await library.open();
    await library.follow(`/book/${encodeURIComponent(LIBRARY_BOOK)}.bloompub`);
    const readNow = app.page.getByRole("button", { name: "Read now" });
    await expect(readNow).toBeVisible({ timeout: 20_000 });
    expect(await library.isOpen()).toBe(true);
    expect(await library.uncovered()).toBeGreaterThan(0);
    await app.page.screenshot({ path: test.info().outputPath("strip.png") });
    await readNow.click();
    await app.expectBookShown(LIBRARY_BOOK);
    expect(await library.isOpen()).toBe(false);
    await expect(app.row(LIBRARY_BOOK)).toBeAttached();
});

test("a book dropped on Bloom Library leaves the library and opens", async ({ app, library, dataFolder }) => {
    await library.open();
    await expect.poll(library.title).toBe("Languages");
    await library.drop(writeFile(path.join(dataFolder, "files"), "Dropped.bloompub", readableBook("Dropped")));
    await app.expectBookShown("Dropped");
    expect(await library.isOpen()).toBe(false);
});

test("Cancel stops a download, and the library takes the strip's place again", async ({ app, library }) => {
    await library.open();
    await library.follow(`/slow/${encodeURIComponent(LIBRARY_BOOK)}.bloompub`);
    await app.page.getByRole("button", { name: "Cancel" }).click({ timeout: 20_000 });
    await expect.poll(() => library.uncovered()).toBe(0);
    await expect(app.row(LIBRARY_BOOK)).toHaveCount(0);
});

test("without the internet, the library says so under its bar, and My Books leaves it", async ({ app, library }) => {
    await library.answerFrom(undefined);
    await library.open();
    await expect.poll(library.message).toContain("Bloom Library could not be opened");
    await library.clickInBar("My Books");
    await expect.poll(() => library.isOpen()).toBe(false);
    await expect(app.row(SAMPLE_TITLE)).toBeVisible();
});

test("the real Bloom Library shows its page and its title", { tag: "@internet" }, async ({ app }) => {
    const library = new LibraryDriver(app);
    await library.open();
    await expect.poll(library.title, { timeout: 30_000 }).not.toBe("Bloom Reader");
    expect(await library.message()).toBe("");
    expect(await library.inSite("location.host")).toContain("bloomlibrary.org");
});
