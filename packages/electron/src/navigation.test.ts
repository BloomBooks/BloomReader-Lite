import { describe, expect, it } from "vite-plus/test";
import { appCommandAction, filesInArguments, isWebsite, keyAction, opensInBrowser } from "./navigation";

const library = "https://alpha.bloomlibrary.org/app-hosted-v1/langs";

describe("isWebsite", () => {
    it("tells a website from the app's own pages", () => {
        expect(isWebsite("https://example.org/")).toBe(true);
        expect(isWebsite("http://example.org/")).toBe(true);
        expect(isWebsite("bloomreader://app/bloom-player/bloomplayer.htm?url=x")).toBe(false);
    });
});

describe("opensInBrowser", () => {
    it("is true only for a website whose external parameter is true", () => {
        expect(opensInBrowser("https://bloomlibrary.org/about?external=true")).toBe(true);
        expect(opensInBrowser("https://bloomlibrary.org/about?external=false")).toBe(false);
        expect(opensInBrowser(library)).toBe(false);
    });
});

describe("keyAction", () => {
    const key = (key: string, modifiers: { alt?: boolean; control?: boolean; shift?: boolean } = {}) =>
        ({ type: "keyDown", key, ...modifiers }) as const;
    it("reads the browsers' Back and Home keys", () => {
        expect(keyAction(key("ArrowLeft", { alt: true }))).toBe("back");
        expect(keyAction(key("Home", { alt: true }))).toBe("home");
    });
    it("reads Ctrl+O, F11 and Escape", () => {
        expect(keyAction(key("o", { control: true }))).toBe("open-files");
        expect(keyAction(key("O", { control: true }))).toBe("open-files");
        expect(keyAction(key("F11"))).toBe("toggle-full-screen");
        expect(keyAction(key("Escape"))).toBe("leave-full-screen");
    });
    it("leaves a keyboard's own Back and Home keys to the app commands they also send", () => {
        expect(keyAction(key("BrowserBack"))).toBeUndefined();
        expect(keyAction(key("BrowserHome"))).toBeUndefined();
    });
    it("leaves other keys to the page", () => {
        expect(keyAction(key("ArrowLeft"))).toBeUndefined();
        expect(keyAction(key("Home"))).toBeUndefined();
        expect(keyAction(key("ArrowLeft", { alt: true, control: true }))).toBeUndefined();
        expect(keyAction(key("Tab"))).toBeUndefined();
        expect(keyAction(key("o"))).toBeUndefined();
        expect(keyAction(key("o", { control: true, shift: true }))).toBeUndefined();
        // AltGr, which types a letter on some keyboards, arrives as Ctrl and Alt.
        expect(keyAction(key("o", { control: true, alt: true }))).toBeUndefined();
        expect(keyAction({ ...key("ArrowLeft", { alt: true }), type: "keyUp" })).toBeUndefined();
    });
});

describe("appCommandAction", () => {
    it("reads the Back and Home app commands", () => {
        expect(appCommandAction("browser-backward")).toBe("back");
        expect(appCommandAction("browser-home")).toBe("home");
        expect(appCommandAction("browser-forward")).toBeUndefined();
    });
});

describe("filesInArguments", () => {
    it("takes every argument but the switches, from the folder that the command ran in", () => {
        const args = ["--automation", "Moon.bloompub", "--data-folder=C:\\x", "D:\\Books\\-a b.bloompub"];
        const inFolder = (file: string) => (file.includes(":") ? file : `C:\\here\\${file}`);
        expect(filesInArguments(args, inFolder)).toEqual(["C:\\here\\Moon.bloompub", "D:\\Books\\-a b.bloompub"]);
    });
});
