// Decisions about keys and about where a page goes, kept apart from Electron so that tests can call them.

import type { Input } from "electron";

/** Whether a URL is a website, which the app's main window never shows: its pages are the app's own. */
export function isWebsite(url: string): boolean {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
}

/** In Bloom Library, as in Bloom Reader, a link whose `external` parameter is `true` opens in the user's browser. */
export function opensInBrowser(url: string): boolean {
    return isWebsite(url) && new URL(url).searchParams.get("external") === "true";
}

/** What the app does for a key or a mouse button, whatever the window shows. "home" does something only in Bloom Library. */
export type WindowAction = "back" | "home" | "open-files" | "toggle-full-screen" | "leave-full-screen";

type KeyPress = Pick<Input, "type" | "key"> & Partial<Pick<Input, "alt" | "control" | "shift" | "meta">>;

/**
 * What a key press asks of the app, if anything, from an Electron `before-input-event` input. Back and Home have the keys
 * that web browsers use, because a keyboard cannot Tab from Bloom Library's site into the bar above it. A keyboard's
 * own Back and Home keys reach the window as app commands instead (appCommandAction).
 */
export function keyAction({ type, key, alt, control, shift, meta }: KeyPress): WindowAction | undefined {
    if (type !== "keyDown" || shift || meta) return undefined;
    if (alt && !control && key === "ArrowLeft") return "back";
    if (alt && !control && key === "Home") return "home";
    if (control && !alt && key.toLowerCase() === "o") return "open-files";
    if (alt || control) return undefined;
    if (key === "F11") return "toggle-full-screen";
    if (key === "Escape") return "leave-full-screen";
    return undefined;
}

const appCommands: Record<string, WindowAction> = { "browser-backward": "back", "browser-home": "home" };

/** What a Windows app command asks of the app, if anything: a keyboard's Back and Home keys and a mouse's Back button. */
export function appCommandAction(command: string): WindowAction | undefined {
    return appCommands[command];
}

/**
 * The paths of the files that a command line names, from the arguments after the app's own: every argument but the
 * switches. A relative path starts from the folder that the command ran in, which `resolve` knows.
 */
export function filesInArguments(args: string[], resolve: (path: string) => string): string[] {
    return args.filter((arg) => !arg.startsWith("-")).map(resolve);
}
