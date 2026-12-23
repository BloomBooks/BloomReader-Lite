import { expect, test, vi } from "vite-plus/test";

vi.mock("bloom-reader-shared/backend/sharing", () => ({ createSharing: () => ({}) }));
vi.mock("expo-file-system", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("react-native", () => ({}));
vi.mock("../constants/Locations", () => ({ Locations: {} }));
vi.mock("../util/bloomReaderAndroid", () => ({}));
vi.mock("../util/deviceDetails", () => ({ bundleDeviceName: () => "" }));
vi.mock("../util/ErrorLog", () => ({ logError: () => {} }));
vi.mock("../util/FileUtil", () => ({ ensureFolder: () => {}, safeUnlink: () => {} }));

import { sharingOptions } from "./sharing";

test("on iOS a book is shared without a MIME type, which would add .zip to its name; Android gets the type", () => {
    const options = { mimeType: "application/zip", dialogTitle: "Share" };
    expect(sharingOptions("ios", options)).toEqual({ dialogTitle: "Share" });
    expect(sharingOptions("android", options)).toEqual(options);
});
