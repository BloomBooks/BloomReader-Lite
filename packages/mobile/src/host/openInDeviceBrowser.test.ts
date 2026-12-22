import { expect, test, vi } from "vite-plus/test";

const { openURL } = vi.hoisted(() => ({ openURL: vi.fn(async (_url: string) => {}) }));
vi.mock("expo-linking", () => ({ openURL }));

import { openInDeviceBrowser } from "./openInDeviceBrowser";

test("a link that no app can open is logged and does nothing else", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    openURL.mockRejectedValueOnce(new Error("No Activity found to handle Intent"));
    await expect(openInDeviceBrowser("https://example.org/?external=true")).resolves.toBeUndefined();
    expect(openURL).toHaveBeenCalledWith("https://example.org/?external=true");
    expect(warn).toHaveBeenCalledOnce();
});
