import { _electron, type ElectronApplication, expect, type Page, test as base } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const packageFolder = path.resolve(import.meta.dirname, "..");
export const sampleBook = path.resolve(packageFolder, "../mobile/assets/books/The_Moon_and_the_Cap.bloompub");
const SAMPLE_TITLE = "The Moon and the Cap";

/** What the tests keep in the app's main process. */
export type MainGlobals = {
    /** The addresses that the app would have opened in the browser. */
    openedOutside: string[];
    /** The page that the app last gave the keyboard to. An inactive window has no focus to look at. */
    focusedLast?: Electron.WebContents;
};

/** The packaged app, running with a data folder of its own. */
export class RunningApp {
    constructor(
        readonly electron: ElectronApplication,
        /** The book list's page. */
        readonly page: Page
    ) {}

    row(title: string) {
        return this.page.locator("[data-item-key]", { hasText: title });
    }

    /** Bloom Player's frame, with a book open. */
    get player() {
        return this.page.frameLocator('iframe[title="Bloom Player"]');
    }

    /** Waits until Bloom Player shows a page of the book with this text. */
    async expectBookShown(text: string | RegExp) {
        await expect(this.player.locator(".swiper-slide-active .bloom-page")).toContainText(text, { timeout: 20_000 });
    }

    openedOutside(): Promise<string[]> {
        return this.electron.evaluate(() => (globalThis as unknown as MainGlobals).openedOutside);
    }

    /** Makes the next file dialog give these files, as if the user chose them. */
    chooseInDialog(files: string[]) {
        return this.electron.evaluate(({ dialog }, filePaths) => {
            dialog.showOpenDialog = async () => ({ canceled: filePaths.length === 0, filePaths });
        }, files);
    }

    /** Presses a key as the user's keyboard sends it to the window, which the app may act on before the page. */
    pressInWindow(keyCode: string, modifiers: ("alt" | "control")[] = []) {
        return this.electron.evaluate(
            ({ BrowserWindow }, press) =>
                BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: "keyDown", ...press }),
            { keyCode, modifiers }
        );
    }
}

type Fixtures = {
    /** A new folder for the app's data, which goes after the test. */
    dataFolder: string;
    /** Starts the app. Tests that need no arguments use `app`. */
    startApp: (...args: string[]) => Promise<RunningApp>;
    app: RunningApp;
};

export const exePath = path.join(packageFolder, "release", "win-unpacked", "BR Preview.exe");

export function appArguments(dataFolder: string, args: string[] = []): string[] {
    // As in any automation run, the app keeps the focus off its window, and BLOOM_AUTOMATION_MONITOR places it.
    return ["--automation", "--dont-disturb", `--data-folder=${dataFolder}`, ...args];
}

/** The environment for the app. An editor's terminal may ask Electron to run as Node.js. */
export function appEnvironment(): Record<string, string> {
    const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
    return env as Record<string, string>;
}

export const test = base.extend<Fixtures>({
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads which fixtures a fixture needs from this pattern.
    dataFolder: async ({}, provide) => {
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), "bloom-reader-e2e-"));
        await provide(folder);
        fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
    startApp: async ({ dataFolder }, provide, testInfo) => {
        let running: ElectronApplication | undefined;
        await provide(async (...args) => {
            await running?.close();
            const electron = await _electron.launch({
                executablePath: exePath,
                args: appArguments(dataFolder, args),
                env: appEnvironment(),
            });
            running = electron;
            const log = fs.createWriteStream(testInfo.outputPath("app.log"), { flags: "a" });
            electron.process().stdout?.pipe(log, { end: false });
            electron.process().stderr?.pipe(log, { end: false });
            await electron.evaluate(({ app, shell, webContents }) => {
                const main = globalThis as unknown as MainGlobals;
                main.openedOutside = [];
                shell.openExternal = async (url) => void main.openedOutside.push(url);
                const watchFocus = (contents: Electron.WebContents) => {
                    const focus = contents.focus;
                    contents.focus = () => {
                        main.focusedLast = contents;
                        focus.call(contents);
                    };
                };
                webContents.getAllWebContents().forEach(watchFocus);
                app.on("web-contents-created", (_event, contents) => watchFocus(contents));
            });
            const page = await electron.firstWindow();
            page.on("response", (response) => {
                if (response.status() >= 400) log.write(`[${response.status()}] ${response.url()}\n`);
            });
            page.on("console", (message) => log.write(`[page ${message.type()}] ${message.text()}\n`));
            return new RunningApp(electron, page);
        });
        if (running && testInfo.status !== testInfo.expectedStatus) {
            // A picture of the window as the test left it.
            const page = await running.firstWindow();
            await page.screenshot({ path: testInfo.outputPath("failed.png") }).catch(() => {});
        }
        await running?.close();
        // The bridge reports there a message that does not fit its contract, which may leave the app looking right.
        const log = testInfo.outputPath("app.log");
        if (fs.existsSync(log)) expect(fs.readFileSync(log, "utf8")).not.toContain("[bridge server]");
    },
    app: async ({ startApp }, provide) => {
        const app = await startApp();
        await expect(app.row(SAMPLE_TITLE)).toBeVisible({ timeout: 30_000 });
        await provide(app);
    },
});
export { expect, SAMPLE_TITLE };
