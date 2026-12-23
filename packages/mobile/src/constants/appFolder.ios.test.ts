import { expect, test, vi } from "vite-plus/test";

const container = "file:///var/mobile/Containers/Data/Application/0C6A1B2E-0000-4000-8000-000000000000";

test.each([`${container}/Documents/`, `${container}/Documents`])(
    "on iOS the app keeps its files in Library/Application Support, whether Expo gives Documents as %s",
    async (uri) => {
        vi.resetModules();
        vi.doMock("expo-file-system", () => ({ Paths: { document: { uri } } }));
        const { appFolder } = await import("./appFolder.ios");
        expect(appFolder).toBe(`${container}/Library/Application%20Support/BloomReader`);
    }
);
