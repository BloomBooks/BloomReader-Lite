import { defineConfig } from "@playwright/test";

// The tests run the packaged app (e2e/app.ts), so run `vp run package` first.
export default defineConfig({
    testDir: "e2e",
    testMatch: "*.e2e.ts",
    outputDir: "release/e2e",
    // Each test has an app with a data folder of its own, but the apps would cover each other's windows, and Chromium
    // stops a page that nothing shows.
    workers: 1,
    timeout: 60_000,
    forbidOnly: !!process.env.CI,
    reporter: "list",
});
