import { defineConfig } from "vite-plus";

const common = {
    outDir: "dist",
    platform: "node" as const,
    // The Node.js in Electron 45.
    target: "node24",
    // The app is packaged without node_modules, so everything but Electron's own module goes into the bundle.
    deps: { neverBundle: ["electron"], alwaysBundle: [/^(?!electron$|node:)/] },
    dts: false,
    // The builds run at the same time, and one that emptied dist could delete what another wrote.
    clean: false,
};

export default defineConfig({
    pack: [
        { ...common, entry: { main: "src/main.ts" }, format: "esm" },
        // A sandboxed preload must be a CommonJS file that requires nothing but Electron.
        { ...common, entry: { preload: "src/preload.ts" }, format: "cjs" },
        { ...common, entry: { libraryPreload: "src/libraryPreload.ts" }, format: "cjs" },
    ],
    test: {
        include: ["src/**/*.test.ts"],
    },
});
