import legacy from "@vitejs/plugin-legacy";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import { findPackageJSON } from "node:module";
import path from "node:path";
import { defineConfig, type Plugin } from "vite-plus";
import { androidStringsToIcu } from "./scripts/androidStringsToIcu.mts";

const contentTypes: Record<string, string> = {
    ".css": "text/css",
    ".htm": "text/html",
    ".html": "text/html",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".js": "text/javascript",
    ".json": "application/json",
    ".mp3": "audio/mpeg",
    ".mp4": "video/mp4",
    ".png": "image/png",
    ".svg": "image/svg+xml",
};

/**
 * Serves the books in ./mock-data exactly as they are on disk.
 * Vite's own middleware answers a script's request for a .css file with a JavaScript module,
 * and Bloom Player requests a book's stylesheets from script.
 */
function serveMockData(): Plugin {
    const root = path.resolve(import.meta.dirname, "mock-data");
    return {
        name: "serve-mock-data",
        configureServer(server) {
            server.middlewares.use("/mock-data", (req, res, next) => {
                const urlPath = new URL(req.url ?? "/", "http://localhost")
                    .pathname;
                const filePath = path.join(root, decodeURIComponent(urlPath));
                if (
                    !filePath.startsWith(root + path.sep) ||
                    !fs.statSync(filePath, { throwIfNoEntry: false })?.isFile()
                ) {
                    // Without this, Vite would answer with index.html and a 200 status.
                    res.statusCode = 404;
                    res.end();
                    return;
                }
                res.setHeader(
                    "Content-Type",
                    contentTypes[path.extname(filePath).toLowerCase()] ??
                        "application/octet-stream"
                );
                fs.createReadStream(filePath).on("error", next).pipe(res);
            });
        },
    };
}

/**
 * Turns an import of an Android strings.xml with "?icu" (src/l10n/messages.ts imports the existing Bloom Reader's
 * strings that way) into a module whose default export is the file's react-intl messages.
 */
function androidStringsAsMessages(): Plugin {
    return {
        name: "android-strings-as-messages",
        load(id) {
            const [file, query] = id.split("?");
            if (query !== "icu" || !file.endsWith(".xml")) return null;
            this.addWatchFile(file);
            const messages = androidStringsToIcu(fs.readFileSync(file, "utf8"));
            return `export default ${JSON.stringify(messages)};`;
        },
    };
}

/** The version of the Bloom Player that scripts/postinstall.mts copies into ./public. */
function bloomPlayerVersion(): string {
    const packageJson = findPackageJSON("bloom-player", import.meta.url);
    if (!packageJson) throw new Error("bloom-player is not installed");
    return JSON.parse(fs.readFileSync(packageJson, "utf8")).version;
}

// https://vitejs.dev/config/
export default defineConfig({
    plugins: [
        react(),
        // The oldest browsers that the app supports are browserslist in package.json: Android System WebView Chrome 54,
        // which the existing Bloom Reader accepts, and iOS 12.2, which Bloom Player supports. Chrome 54 cannot run a
        // module script, so this plugin adds a second, nomodule build of the app for the browsers in that list, with
        // the polyfills that its code uses. Only browsers with import.meta.resolve (Chrome 105, Safari 16.4) run the
        // modern build; every older one, iOS 12.2 included, runs the legacy build.
        legacy(),
        serveMockData(),
        androidStringsAsMessages(),
    ],
    define: {
        // The drawer's header shows them, as the existing Bloom Reader shows its build date and Bloom Player's version.
        // This bundle is built into each build of the app, so its build date stands for the app's.
        __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
        __BLOOM_PLAYER_VERSION__: JSON.stringify(bloomPlayerVersion()),
    },
    base: "./", // Generate relative path "./foo.css" instead of absolute path "/foo.css". The absolute path doesn't make sense in the Expo context
    build: {
        assetsDir: "./", // Simpler to generate a flat structure rather than one with subfolders.  But it's okay to delete this if needed. Downstream consumers (e.g. Expo's webBundleAssets) may just need more smarts added to them.
    },
    server: {
        open: "/?booksUrlRoot=..%2Fmock-data%2FBooks&dev=1", // That is, ../mock-data/Books
    },
    test: {
        environment: "happy-dom",
    },
    optimizeDeps: {
        // Pre-bundling would cache this package, so that rebuilding packages/shared had no effect on a running dev server.
        exclude: ["bloom-reader-shared"],
    },
});
