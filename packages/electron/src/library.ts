// Bloom Library inside the app, as in Bloom Reader: the site fills the window below a bar with Back, the page's title and
// "My Books". The book list stays loaded underneath, so closing the library shows it as it was.

import { DOWNLOAD_BAR_HEIGHT } from "bloom-reader-shared/constants/Size";
import { LIBRARY_URL } from "bloom-reader-shared/constants/libraryUrl";
import { libraryTitle } from "bloom-reader-shared/util/libraryTitle";
import { type BrowserWindow, type Session, session, shell, type WebContents, WebContentsView } from "electron";
import path from "node:path";
import strings from "../../web/src/l10n/strings.en.json";
import { APP_ORIGIN } from "./appScheme";
import { isWebsite, opensInBrowser } from "./navigation";

// The height of the bar in packages/mobile/src/components/LibraryBar.tsx, which follows Android's app bar.
const BAR_HEIGHT = 56;
// For the bar and the site. Apart from the preload, these are Electron's defaults, stated so that a change to them shows
// in a review.
const webPreferences = {
    preload: path.join(import.meta.dirname, "libraryPreload.cjs"),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
};
// Chromium's code for a page load that something else took the place of, such as another page or a download.
const ERR_ABORTED = -3;

/** The session of Bloom Library's site, whose cookies and storage stay apart from the app's own, and last between runs. */
export const librarySession = () => session.fromPartition("persist:library");

/** Refuses a session's pages everything that needs the user's permission, such as the camera, except the full screen. */
export function allowOnlyFullScreen(pages: Session) {
    pages.setPermissionRequestHandler((_contents, permission, answer) => answer(permission === "fullscreen"));
    pages.setPermissionCheckHandler((_contents, permission) => permission === "fullscreen");
}

/**
 * Bloom Library over the book list of a window, which has at most one open.
 * @param watchPage Called with each of the library's pages, whose keys and dropped files do what the window's own do.
 */
export function createLibrary(window: BrowserWindow, watchPage: (contents: WebContents) => void) {
    let views: { bar: WebContentsView; site: WebContentsView } | undefined;
    /** Whether the site could not be loaded, which the bar's page says in the site's place. */
    let offline = false;
    /** Whether the book list's download strip shows, which the library leaves uncovered. */
    let stripShown = false;

    function layout() {
        if (!views) return;
        const { width, height } = window.getContentBounds();
        const shownHeight = Math.max(0, height - (stripShown ? DOWNLOAD_BAR_HEIGHT : 0));
        views.bar.setBounds({ x: 0, y: 0, width, height: offline ? shownHeight : BAR_HEIGHT });
        views.site.setBounds({ x: 0, y: BAR_HEIGHT, width, height: Math.max(0, shownHeight - BAR_HEIGHT) });
        views.site.setVisible(!offline);
    }
    window.on("resize", layout);

    /** Shows the title of the site's page in the bar, and, when the site cannot be loaded, why. */
    function updateBar() {
        if (!views) return;
        const { bar, site } = views;
        const title = libraryTitle(site.webContents.getTitle(), site.webContents.getURL());
        const message = offline ? strings["app.library.offline"].message : "";
        bar.webContents
            .executeJavaScript(`showBar(${JSON.stringify({ title, message })})`)
            .catch((e) => console.warn("Could not update the library's bar.", e));
    }
    function setOffline(isOffline: boolean) {
        if (offline === isOffline) return;
        offline = isOffline;
        layout();
        updateBar();
    }

    function close() {
        if (!views) return;
        const { bar, site } = views;
        views = undefined;
        window.contentView.removeChildView(site);
        window.contentView.removeChildView(bar);
        site.webContents.close();
        bar.webContents.close();
        // The keyboard goes back to the book list, which kept its own focus.
        window.webContents.focus();
    }

    // Back goes to the site's page before, and from the first page to the book list, as in Bloom Reader.
    function goBack() {
        if (!views) return;
        const history = views.site.webContents.navigationHistory;
        if (history.canGoBack()) history.goBack();
        else close();
    }

    function open() {
        close();
        offline = false;
        const bar = new WebContentsView({ webPreferences });
        const site = new WebContentsView({ webPreferences: { ...webPreferences, session: librarySession() } });
        views = { bar, site };

        // As in Bloom Reader, every link loads in the library, except one marked external=true, which goes to the browser.
        site.webContents.setWindowOpenHandler(({ url }) => {
            if (opensInBrowser(url)) void shell.openExternal(url);
            else if (isWebsite(url)) void site.webContents.loadURL(url).catch(() => {});
            return { action: "deny" };
        });
        site.webContents.on("will-navigate", (event) => {
            if (opensInBrowser(event.url)) void shell.openExternal(event.url);
            else if (isWebsite(event.url)) return;
            event.preventDefault();
        });
        site.webContents.on("page-title-updated", updateBar);
        site.webContents.on("did-start-navigation", (event) => {
            if (event.isMainFrame && !event.isSameDocument) setOffline(false);
        });
        site.webContents.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
            if (isMainFrame && code !== ERR_ABORTED) setOffline(true);
        });
        bar.webContents.on("did-finish-load", updateBar);

        // Messages from the bar's buttons and from the site, through window.ParentProxy (libraryPreload.ts).
        // The site sends go_home, as it does in Bloom Reader. Only the bar sends library-back.
        bar.webContents.ipc.on("library-message", (_event, message: string) => {
            if (message === "library-back") goBack();
            else if (message === "go_home") close();
            // A click in the bar takes the keyboard there; it goes back to the site, which is what the keys are for.
            views?.site.webContents.focus();
        });
        site.webContents.ipc.on("library-message", (_event, message: string) => {
            if (message === "go_home") close();
        });
        for (const view of [site, bar]) watchPage(view.webContents);

        window.contentView.addChildView(site);
        window.contentView.addChildView(bar);
        layout();
        void bar.webContents.loadURL(`${APP_ORIGIN}/library-bar/index.html`);
        // did-fail-load deals with a page that does not load.
        site.webContents.loadURL(LIBRARY_URL).catch(() => {});
        // The keyboard goes to the library, not to the book list hidden under it.
        site.webContents.focus();
    }

    return {
        open,
        close,
        goBack,
        isOpen: () => views !== undefined,
        setDownloadStripShown(shown: boolean) {
            stripShown = shown;
            layout();
        },
    };
}
