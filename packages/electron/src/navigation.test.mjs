import { describe, expect, it } from "vite-plus/test";
import { destinationOf, libraryAppCommand, libraryKeyAction, libraryTitle, opensInBrowser } from "./navigation.mjs";

const bookList = "file:///C:/app/resources/web/index.html";
const book = "file:///C:/app/resources/web/bloom-player/bloomplayer.htm?url=x";
const library = "https://alpha.bloomlibrary.org/app-hosted-v1/langs";

describe("destinationOf", () => {
    it("shows Bloom Library in the app when the book list goes to a website", () => {
        expect(destinationOf(bookList, library)).toBe("library");
    });
    it("sends a website linked from a book to the browser", () => {
        expect(destinationOf(book, "https://example.org/")).toBe("browser");
    });
    it("lets the app's own pages load in the window", () => {
        expect(destinationOf(bookList, book)).toBe("app");
        expect(destinationOf(book, bookList)).toBe("app");
    });
});

describe("opensInBrowser", () => {
    it("is true only for a website whose external parameter is true", () => {
        expect(opensInBrowser("https://bloomlibrary.org/about?external=true")).toBe(true);
        expect(opensInBrowser("https://bloomlibrary.org/about?external=false")).toBe(false);
        expect(opensInBrowser(library)).toBe(false);
    });
});

describe("libraryTitle", () => {
    it("shows the page's title", () => {
        expect(libraryTitle("Bloom Library", library)).toBe("Bloom Library");
    });
    it("shows Bloom Reader until the page has a title of its own", () => {
        expect(libraryTitle("", library)).toBe("Bloom Reader");
        expect(libraryTitle("alpha.bloomlibrary.org/app-hosted-v1/langs", library)).toBe("Bloom Reader");
    });
});

describe("libraryKeyAction", () => {
    /**
     * @param {string} key
     * @param {{ alt?: boolean, control?: boolean }} [modifiers]
     */
    const key = (key, modifiers = {}) => ({ type: "keyDown", key, ...modifiers });
    it("reads the browsers' Back and Home keys", () => {
        expect(libraryKeyAction(key("ArrowLeft", { alt: true }))).toBe("library-back");
        expect(libraryKeyAction(key("Home", { alt: true }))).toBe("go_home");
    });
    it("leaves a keyboard's own Back and Home keys to the app commands they also send", () => {
        expect(libraryKeyAction(key("BrowserBack"))).toBeUndefined();
        expect(libraryKeyAction(key("BrowserHome"))).toBeUndefined();
    });
    it("leaves other keys to the page", () => {
        expect(libraryKeyAction(key("ArrowLeft"))).toBeUndefined();
        expect(libraryKeyAction(key("Home"))).toBeUndefined();
        expect(libraryKeyAction(key("ArrowLeft", { alt: true, control: true }))).toBeUndefined();
        expect(libraryKeyAction(key("Tab"))).toBeUndefined();
        expect(libraryKeyAction({ ...key("ArrowLeft", { alt: true }), type: "keyUp" })).toBeUndefined();
    });
});

describe("libraryAppCommand", () => {
    it("reads the Back and Home app commands", () => {
        expect(libraryAppCommand("browser-backward")).toBe("library-back");
        expect(libraryAppCommand("browser-home")).toBe("go_home");
        expect(libraryAppCommand("browser-forward")).toBeUndefined();
    });
});
