/**
 * Launches the packaged app from release/win-unpacked under src/smokeTestHarness.mjs, which checks that its window shows
 * the frontend and that the library button opens Bloom Library in the app and its bar closes it again.
 * Run `vp run package` first. The app saves a picture of its window to the path given as the first argument,
 * or to release/smoke-test.png.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const packageFolder = path.resolve(import.meta.dirname, "..");
const exePath = path.join(packageFolder, "release", "win-unpacked", "BR Preview.exe");
const screenshotPath = path.resolve(process.argv[2] ?? path.join(packageFolder, "release", "smoke-test.png"));

if (!fs.existsSync(exePath)) {
    console.error(`${exePath} does not exist. Run "vp run package" first.`);
    process.exit(1);
}
fs.rmSync(screenshotPath, { force: true });

// Like any automation run, it keeps the focus off the app's window, and puts the window where BLOOM_AUTOMATION_MONITOR
// says (src/windowPlacement.mjs).
const result = spawnSync(exePath, ["--automation", "--dont-disturb"], {
    env: { ...process.env, BRL_SMOKE_TEST_SCREENSHOT: screenshotPath },
    stdio: "inherit",
    // src/smokeTestHarness.mjs fails the test itself after 80 seconds, so that its reason is printed.
    timeout: 90_000,
});

if (result.error) {
    console.error(`Could not run the app: ${result.error.message}`);
    process.exit(1);
}
if (result.status !== 0) {
    console.error(`The app exited with code ${result.status}.`);
    process.exit(1);
}
