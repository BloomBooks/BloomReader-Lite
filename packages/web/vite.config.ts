import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite-plus";

/**
 * The oldest browsers that the app supports, from browserslist in package.json, in the form build.target takes:
 * "chrome >= 80" becomes "chrome80". The reasons for these versions are under "Deliberate differences" in
 * docs/android-reference/README.md.
 */
function buildTarget(): string[] {
    const { browserslist } = JSON.parse(
        fs.readFileSync(
            path.join(import.meta.dirname, "package.json"),
            "utf8"
        )
    ) as { browserslist: string[] };
    return browserslist.map((query) => {
        const match = /^(\w+) >= ([\d.]+)$/.exec(query);
        if (!match) {
            throw new Error(
                `browserslist entry "${query}" is not of the form "<browser> >= <version>".`
            );
        }
        return match[1] + match[2];
    });
}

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

// https://vitejs.dev/config/
export default defineConfig({
    plugins: [react(), serveMockData()],
    base: "./", // Generate relative path "./foo.css" instead of absolute path "/foo.css". The absolute path doesn't make sense in the Expo context
    build: {
        // Lowers syntax only. The build script's es-check step catches an API that these browsers lack.
        target: buildTarget(),
        assetsDir: "./", // Simpler to generate a flat structure rather than one with subfolders.  But it's okay to delete this if needed. Downstream consumers (e.g. Expo's webBundleAssets) may just need more smarts added to them.
    },
    server: {
        open: "/?booksUrlRoot=..%2Fmock-data%2FBooks&dev=1", // That is, ../mock-data/Books
    },
    optimizeDeps: {
        // Pre-bundling would cache this package, so that rebuilding packages/shared had no effect on a running dev server.
        exclude: ["bloom-reader-lite-shared"],
    },
});
