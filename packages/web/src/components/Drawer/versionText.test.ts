import { expect, test } from "vite-plus/test";
import { formatVersionText } from "./versionText";

// Noon, so that the date is the same in every time zone that a test machine may be in.
const buildDate = new Date(2026, 10, 9, 12);

test.each([
    ["en", "3.4.0, 09 Nov 2026"],
    // US English writes the month first, but the existing Bloom Reader's "dd MMM yyyy" keeps the day first.
    ["en-US", "3.4.0, 09 Nov 2026"],
    ["fr", "3.4.0, 09 nov. 2026"],
])("in %s the version and build date read %s", (locale, text) => {
    expect(formatVersionText("3.4.0", buildDate, locale)).toBe(text);
});
