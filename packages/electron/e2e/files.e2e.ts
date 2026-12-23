import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { bundleOf } from "../src/testBooks";
import { appArguments, appEnvironment, exePath, expect, SAMPLE_TITLE, test as base } from "./app";
import { readableBook, writeFile } from "./books";

const test = base.extend<{ downloads: string }>({
    /** A folder for the files that the user opens, outside the app's own. */
    downloads: async ({ dataFolder }, provide) => {
        const folder = `${dataFolder}-files`;
        await provide(folder);
        fs.rmSync(folder, { recursive: true, force: true });
    },
});

test("the app starts with the sample book, and reads it", async ({ app }) => {
    await app.page.screenshot({ path: test.info().outputPath("list.png") });
    await app.row(SAMPLE_TITLE).click();
    await app.expectBookShown("The Moon");
    await app.page.screenshot({ path: test.info().outputPath("book.png") });
});

test("a book on the command line is added and opens, and is still in the list at the next start", async ({
    startApp,
    downloads,
}) => {
    const file = writeFile(downloads, "From a Double Click.bloompub", readableBook("From a Double Click"));
    const first = await startApp(file);
    await first.expectBookShown("From a Double Click");
    const second = await startApp();
    await expect(second.row("From a Double Click")).toBeVisible();
    await expect(second.row(SAMPLE_TITLE)).toBeVisible();
});

test("a second start gives its book to the app that runs, and ends", async ({ app, dataFolder, downloads }) => {
    const file = writeFile(downloads, "From a Second Start.bloompub", readableBook("From a Second Start"));
    await app.row(SAMPLE_TITLE).click();
    await app.expectBookShown("The Moon");
    const second = spawn(exePath, appArguments(dataFolder, [path.basename(file)]), {
        cwd: downloads,
        env: appEnvironment(),
    });
    const code = await new Promise((resolve) => second.once("exit", resolve));
    expect(code).toBe(0);
    await app.expectBookShown("From a Second Start");
    expect(app.electron.windows()).toHaveLength(1);
});

test("Ctrl+O opens the books chosen in the dialog", async ({ app, downloads }) => {
    const files = ["One", "Two"].map((title) => writeFile(downloads, `${title}.bloomd`, readableBook(title)));
    await app.chooseInDialog(files);
    await app.pressInWindow("O", ["control"]);
    await app.expectBookShown("Two");
    await expect(app.row("One")).toBeAttached();
});

test("a book dropped on another book opens", async ({ app, downloads }) => {
    await app.row(SAMPLE_TITLE).click();
    await app.expectBookShown("The Moon");
    const file = writeFile(downloads, "Dropped.bloompub", readableBook("Dropped"));
    const devTools = await app.page.context().newCDPSession(app.page);
    for (const type of ["dragEnter", "dragOver", "drop"] as const) {
        const data = { items: [], files: [file], dragOperationsMask: 1 };
        await devTools.send("Input.dispatchDragEvent", { type, x: 400, y: 300, data });
    }
    await app.expectBookShown("Dropped");
});

test("a .bloomSource file opens without joining the list", async ({ startApp, downloads }) => {
    const file = writeFile(downloads, "A Source.bloomSource", readableBook("A Source"));
    const app = await startApp(file);
    await app.expectBookShown("A Source");
    await expect(app.row(SAMPLE_TITLE)).toBeAttached();
    await expect(app.row("A Source")).toHaveCount(0);
});

test("a file that is not a book says so", async ({ startApp, downloads }) => {
    const app = await startApp(writeFile(downloads, "Notes.txt", "notes"));
    await expect(app.page.getByText("This does not appear to be a Bloom Reader file.")).toBeVisible();
});

test("a bundle fills a shelf, and the list deletes a book for good", async ({ startApp, downloads, dataFolder }) => {
    const shelf = { id: "animals", label: [{ en: "Animals" }], color: "FF0000" };
    const bundle = await bundleOf({
        "Animals.bloomshelf": Buffer.from(JSON.stringify(shelf)),
        "Cats.bloompub": readableBook("Cats", ["bookshelf:animals"]),
        "Dogs.bloompub": readableBook("Dogs"),
    });
    const app = await startApp(writeFile(downloads, "Pets.bloombundle", bundle));
    await app.row("Animals").click();
    await expect(app.row("Cats")).toBeVisible();
    await app.page.getByRole("button", { name: "Navigate up" }).click();
    const dogs = app.row("Dogs");
    await dogs.click({ delay: 1000 });
    await app.page.getByRole("button", { name: "Delete" }).click();
    await app.page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(dogs).toHaveCount(0);
    expect(fs.readdirSync(path.join(dataFolder, "Books"))).not.toContain("Dogs.bloompub");
});
