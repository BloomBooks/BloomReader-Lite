// The app's entry point. scripts/smokeTest.mjs sets BRL_SMOKE_TEST_SCREENSHOT to run the app under its harness.

if (process.env.BRL_SMOKE_TEST_SCREENSHOT) {
    await import("./smokeTestHarness.mjs");
}
await import("./main.mjs");
