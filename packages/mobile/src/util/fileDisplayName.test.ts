import { beforeEach, expect, test, vi } from "vite-plus/test";
import { fileDisplayName } from "./fileDisplayName";

const { displayName } = vi.hoisted(() => ({ displayName: vi.fn<(uri: string) => string | null>() }));
vi.mock("./bloomReaderAndroid", () => ({ bloomReaderAndroid: { displayName } }));

beforeEach(() => void displayName.mockReset().mockReturnValue(null));

test("a content:// file has the name that the app owning it gives", () => {
    displayName.mockReturnValue("The Moon.bloompub");
    expect(fileDisplayName("content://chat/17")).toBe("The Moon.bloompub");
});

test.each([
    "content://com.android.externalstorage.documents/document/1DE5-2C02%3ABloomExternal%2FThe%20Moon.bloompub",
    "file:///sdcard/Download/The%20Moon.bloompub",
])("a file with no name given has the name at the end of its decoded path (%s)", (uri) => {
    expect(fileDisplayName(uri)).toBe("The Moon.bloompub");
});
