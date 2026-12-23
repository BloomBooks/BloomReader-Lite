import fs from "node:fs";
import path from "node:path";
import { expect, packageFolder, type RunningApp, SAMPLE_TITLE, sampleBook, test } from "./app";
import { bookOf, zipOf } from "../src/testBooks";
import { readableBook, writeFile } from "./books";

test("turns the pages, and Back returns to the list", async ({ app }) => {
    await app.row(SAMPLE_TITLE).click();
    await app.expectBookShown("The Moon");
    const firstPage = await app.player.locator(".swiper-slide-active .bloom-page").getAttribute("id");
    await app.player.locator("body").press("ArrowRight");
    await expect(app.player.locator(".swiper-slide-active .bloom-page")).not.toHaveAttribute("id", firstPage!);
    await app.pressInWindow("Left", ["alt"]);
    await expect(app.player.locator("body")).toHaveCount(0);
    await expect(app.row(SAMPLE_TITLE)).toBeVisible();
});

test("a sound in a book can be played from its middle", async ({ startApp, dataFolder }) => {
    const app = await startApp(writeFile(`${dataFolder}/files`, "Sound.bloompub", readableBook("Sound")));
    await app.expectBookShown("Sound");
    const time = await app.player.locator("body").evaluate(async (body) => {
        const book = new URL(new URL(body.ownerDocument.URL).searchParams.get("url")!);
        const audio = new Audio(new URL("audio/silence.wav", book).href);
        const heard = (event: string) => new Promise((resolve) => audio.addEventListener(event, resolve, { once: true }));
        const loaded = heard("loadedmetadata");
        audio.load();
        await loaded;
        const sought = heard("seeked");
        audio.currentTime = 50;
        await sought;
        return audio.currentTime;
    });
    expect(time).toBeCloseTo(50);
});

test("a book shows in Andika, which the app has, and gets nothing from the network", async ({ app }) => {
    await app.row(SAMPLE_TITLE).click();
    await app.expectBookShown("The Moon");
    const result = await app.player.locator("body").evaluate(async (body) => {
        await body.ownerDocument.fonts.ready;
        const andika = [...body.ownerDocument.fonts].filter((font) => /Andika/.test(font.family));
        const network = await fetch("https://bloomlibrary.org/").then(
            () => "reached",
            () => "refused"
        );
        return { loaded: andika.some((font) => font.status === "loaded"), network };
    });
    expect(result).toEqual({ loaded: true, network: "refused" });
});

test("a script in Bloom Player's page cannot take the window off the book list", async ({ app }) => {
    await app.row(SAMPLE_TITLE).click();
    await app.expectBookShown("The Moon");
    const listUrl = app.page.url();
    await app.player.locator("body").evaluate(() => {
        const url = new URLSearchParams(location.search).get("url")!;
        window.top!.location.href = url;
    });
    await app.page.waitForTimeout(1000);
    // Playwright goes on waiting for the page that was refused, so the main process says what the window shows.
    const shown = await app.electron.evaluate(async ({ BrowserWindow }) => {
        const { webContents } = BrowserWindow.getAllWindows()[0];
        const code = `!!document.querySelector('iframe[title="Bloom Player"]')`;
        return { url: webContents.getURL(), book: await webContents.executeJavaScript(code) };
    });
    expect(shown).toEqual({ url: listUrl, book: true });
});

test("a script in the HTML of a book's page does not run with the rights of the app's pages", async ({ startApp, dataFolder }) => {
    // Each way in marks the book list's page, which only a page of the app's own origin can reach.
    const mark = (way: string) => `window.top.document.body.setAttribute('data-from-book-${way}', '')`;
    const html = `<img src="missing.png" onerror="${mark("handler")}">
        <iframe srcdoc="<script>${mark("frame")}</script>"></iframe>
        <iframe src="javascript:${mark("address")}"></iframe>
        <iframe id="widget" src="activities/widget.html"></iframe>`;
    // An activity with a frame of its own has the book's origin there, and goes on working.
    const widget = "<body><script>document.body.textContent = 'The widget runs.'</script></body>";
    const book = readableBook("Scripts", [], html, { "activities/widget.html": widget });
    const app = await startApp();
    const stopped: string[] = [];
    app.page.on("console", (m) => stopped.push(...(/^Executing (.*) violates/.exec(m.text())?.slice(1) ?? [])));
    await app.chooseInDialog([writeFile(`${dataFolder}/files`, "Scripts.bloompub", book)]);
    await app.pressInWindow("O", ["control"]);
    await app.expectBookShown("Scripts");
    await expect(app.player.frameLocator("#widget").locator("body")).toHaveText("The widget runs.");
    await app.page.waitForTimeout(1000);
    const marks = await app.page.evaluate(() => document.body.getAttributeNames().filter((n) => /from-book/.test(n)));
    expect(marks).toEqual([]);
    // The scripts did try to run.
    expect(stopped).toEqual(expect.arrayContaining(["inline event handler", "inline script"]));
});

test("a book that Bloom made opens with nothing in the error log", async ({ startApp, dataFolder }) => {
    const app = await startApp(sampleBook);
    await app.expectBookShown(/Writer/);
    await app.page.waitForTimeout(1000);
    expect(fs.existsSync(path.join(dataFolder, "bloomreader-errors.log"))).toBe(false);
});

/** Opens a book of two pages, the second with an activity, and turns to it, which is when Bloom Player starts it. */
async function openActivity(
    startApp: (...args: string[]) => Promise<RunningApp>,
    folder: string,
    activity: { name: string; html: string; files?: Record<string, string> }
) {
    const page = (id: string, attributes: string, content: string) =>
        `<div id="${id}" ${attributes}><div class="marginBox">${content}</div></div>`;
    const attributes = `class="bloom-page Device16x9Portrait bloom-interactive-page" data-activity="${activity.name}"`;
    const pages = page("page1", 'class="bloom-page Device16x9Portrait"', "Start") + page("page2", attributes, activity.html);
    const html = `<!doctype html><html><body>${pages}</body></html>`;
    const app = await startApp(writeFile(folder, "Activity.bloompub", bookOf("Activity", { "Activity.htm": html, ...activity.files })));
    await app.expectBookShown("Start");
    await app.player.locator("body").press("ArrowRight");
    return app;
}

test("an activity whose script the book brings runs", async ({ startApp, dataFolder }) => {
    const script = `export const activityRequirements = () => ({});
        export default class {
            initializePageHtml() {}
            showingPage(context) { context.pageElement.querySelector("#state").textContent = "The activity runs."; }
            stop() {}
        }`;
    const html = '<p id="state">The activity waits.</p>';
    const app = await openActivity(startApp, dataFolder + "/files", { name: "own", html, files: { "own.js": script } });
    await app.expectBookShown("The activity runs.");
});

test("Bloom Player's own quiz runs", async ({ startApp, dataFolder }) => {
    const text = (words: string) => `<div class="bloom-translationGroup">
        <div class="bloom-editable bloom-content1 bloom-visibility-code-on" lang="en"><p>${words}</p></div></div>`;
    const choice = `<div class="checkbox-and-textbox-choice correct-answer">
        <input class="styled-check-box" type="checkbox">${text("Right")}</div>`;
    const app = await openActivity(startApp, dataFolder + "/files", { name: "simple-checkbox-quiz", html: choice });
    await app.expectBookShown("Right");
    const answer = app.player.locator(".swiper-slide-active .checkbox-and-textbox-choice");
    await expect(async () => {
        await answer.click();
        await expect(answer.locator("input")).toBeChecked({ timeout: 300 });
    }).toPass({ timeout: 10_000 });
});

test("a frame of a book cannot show the app's pages", async ({ startApp, dataFolder }) => {
    // The book's frame tries to go to the app's page itself, and to show it in a frame of its own.
    const appPage = "bloomreader://app/index.html";
    const files = {
        "activities/inner.html": `<body>The widget runs.<iframe src="${appPage}"></iframe></body>`,
        "activities/goes.html": `<body><script>location.href = "${appPage}"</script></body>`,
    };
    const html = Object.keys(files).map((file) => `<iframe src="${file}"></iframe>`).join("");
    const app = await startApp(writeFile(`${dataFolder}/files`, "Frames.bloompub", readableBook("Frames", [], html, files)));
    await app.expectBookShown("Frames");
    await expect(app.player.frameLocator('iframe[src*="inner"]').locator("body")).toContainText("The widget runs.");
    await app.page.waitForTimeout(1000);
    const shown = await app.electron.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].webContents.mainFrame.framesInSubtree.map((frame) => frame.url)
    );
    expect(shown.filter((url) => url.startsWith(appPage))).toHaveLength(1);
});

test("an activity reaches its own files, and nothing of the app, the player or the network", async ({ startApp, dataFolder }) => {
    // The book that the iOS Simulator workflow opens too, so the phones and the desktop answer to the same probe.
    const folder = path.join(packageFolder, "../mobile/e2e/books/origin-probe");
    const files = fs
        .readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.join(entry.parentPath, entry.name))
        .map((file) => [path.relative(folder, file).replaceAll("\\", "/"), fs.readFileSync(file)]);
    const app = await startApp(writeFile(`${dataFolder}/files`, "Probe.bloompub", zipOf(Object.fromEntries(files))));
    await expect(app.player.frameLocator('iframe[src*="probe"]').locator("#results")).toHaveText(
        "Found: player blocked, list blocked, bridge blocked, page blocked, folder blocked, server blocked, file ok, " +
            "range ok, sound ok, handler blocked, frame blocked, activity ok.",
        { timeout: 30_000 }
    );
});

test("F11 fills the screen, and Escape leaves it", async ({ app }) => {
    const isFullScreen = () =>
        app.electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
    await app.pressInWindow("F11");
    await expect.poll(isFullScreen).toBe(true);
    await app.pressInWindow("Escape");
    await expect.poll(isFullScreen).toBe(false);
});

test("the app speaks the computer's language", async ({ startApp }) => {
    const app = await startApp("--lang=fr");
    await expect(app.row(SAMPLE_TITLE)).toBeVisible();
    await expect(app.page.getByRole("button", { name: "Get more books" })).toHaveCount(0);
    expect(await app.page.evaluate(() => navigator.language)).toMatch(/^fr/);
});
