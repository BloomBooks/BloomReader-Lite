import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, type RunningApp } from "./app";
import { readableBook } from "./books";

/** The book that the stand-in for Bloom Library offers. */
export const LIBRARY_BOOK = "A Library Book";

/** Starts a stand-in for Bloom Library. Its slow download sends half of the book, and no more. */
export async function startFakeLibrary() {
    const book = readableBook(LIBRARY_BOOK);
    const server = http.createServer(({ url }, response) => {
        if (url?.startsWith("/book") || url?.startsWith("/slow")) {
            response.writeHead(200, { "Content-Type": "application/bloompub", "Content-Length": book.length });
            if (url.startsWith("/slow")) response.write(book.subarray(0, book.length / 2));
            else response.end(book);
            return;
        }
        const title = url === "/second" ? "Second page" : "Languages";
        response.writeHead(200, { "Content-Type": "text/html" });
        response.end(`<!doctype html><title>${title}</title><h1>${title}</h1>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return {
        origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        stop: () => {
            server.closeAllConnections();
            server.close();
        },
    };
}

/**
 * Bloom Library as it shows over the app's book list. Playwright does not give the views of a window as pages, so these
 * go through the main process.
 */
export class LibraryDriver {
    constructor(private readonly app: RunningApp) {}

    /** Answers the library's requests from an address, or, without one, as if the computer were offline. */
    async answerFrom(origin: string | undefined) {
        await this.app.electron.evaluate(({ session }, from) => {
            const { protocol } = session.fromPartition("persist:library");
            if (protocol.isProtocolHandled("https")) protocol.unhandle("https");
            protocol.handle("https", async ({ url }) => {
                if (!from) return Response.error();
                const { pathname, search } = new URL(url);
                return fetch(from + pathname + search);
            });
        }, origin);
    }

    /** Opens the library with the book list's button, and waits for its first page. */
    async open() {
        await this.app.page.getByRole("button", { name: "Get more books" }).click();
        await expect.poll(() => this.isOpen()).toBe(true);
        await expect.poll(() => this.inBar(`!!window.showBar && document.readyState`)).toBe("complete");
    }

    isOpen(): Promise<boolean> {
        return this.app.electron.evaluate(
            ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.length > 0
        );
    }

    /** Runs a script in one of the library's two pages, as if the user had just clicked there. */
    private run(view: "site" | "bar", script: string): Promise<unknown> {
        return this.app.electron.evaluate(
            ({ BrowserWindow }, { index, code }) => {
                const views = BrowserWindow.getAllWindows()[0].contentView.children as Electron.WebContentsView[];
                return views[index]?.webContents.executeJavaScript(code, true);
            },
            { index: view === "site" ? 0 : 1, code: script }
        );
    }
    inSite = (script: string) => this.run("site", script);
    inBar = (script: string) => this.run("bar", script);

    title = () => this.inBar(`document.getElementById("title").textContent`);
    message = () => this.inBar(`document.getElementById("message").textContent`);
    /** Clicks a button of the bar. A click that closes the library ends the bar's page, so nothing waits for its answer. */
    async clickInBar(label: "Back" | "My Books") {
        await this.inBar(`void setTimeout(() => document.querySelector('[aria-label="${label}"]').click())`);
    }
    follow = (url: string) => this.inSite(`void (location.href = ${JSON.stringify(url)})`);

    /** Presses a key with the keyboard in the library's site. */
    press(keyCode: string, modifiers: "alt"[] = []) {
        return this.app.electron.evaluate(
            ({ BrowserWindow }, key) => {
                const [site] = BrowserWindow.getAllWindows()[0].contentView.children as Electron.WebContentsView[];
                site.webContents.sendInputEvent({ type: "keyDown", ...key });
            },
            { keyCode, modifiers }
        );
    }

    /** Drops a file on the library's site. */
    drop(file: string) {
        return this.app.electron.evaluate(async ({ BrowserWindow }, dropped) => {
            const [site] = BrowserWindow.getAllWindows()[0].contentView.children as Electron.WebContentsView[];
            const devTools = site.webContents.debugger;
            devTools.attach();
            const data = { items: [], files: [dropped], dragOperationsMask: 1 };
            for (const type of ["dragEnter", "dragOver", "drop"]) {
                // The drop closes the library, and with it the answer.
                await devTools.sendCommand("Input.dispatchDragEvent", { type, x: 300, y: 300, data }).catch(() => {});
            }
        }, file);
    }

    /** How much of the window's height the library leaves uncovered, for the download strip. */
    uncovered(): Promise<number> {
        return this.app.electron.evaluate(({ BrowserWindow }) => {
            const [window] = BrowserWindow.getAllWindows();
            const { y, height } = window.contentView.children[0].getBounds();
            return window.getContentBounds().height - y - height;
        });
    }

    /** Which page the app last gave the keyboard to. */
    keyboardIn(): Promise<"site" | "bar" | "book list" | undefined> {
        return this.app.electron.evaluate(({ BrowserWindow }) => {
            const { focusedLast } = globalThis as unknown as { focusedLast?: Electron.WebContents };
            const [window] = BrowserWindow.getAllWindows();
            const [site, bar] = window.contentView.children as Electron.WebContentsView[];
            if (focusedLast === window.webContents) return "book list";
            if (focusedLast && focusedLast === site?.webContents) return "site";
            return focusedLast && focusedLast === bar?.webContents ? "bar" : undefined;
        });
    }
}
