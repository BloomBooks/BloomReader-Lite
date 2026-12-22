import { beforeEach, expect, test, vi } from "vite-plus/test";

const { native, exitApp } = vi.hoisted(() => ({
    native: { current: undefined as { restartApp: () => void } | undefined },
    exitApp: vi.fn(),
}));
vi.mock("react-native", () => ({ BackHandler: { exitApp } }));
vi.mock("./bloomReaderAndroid", () => ({
    get bloomReaderAndroid() {
        return native.current;
    },
}));

import { restartApp } from "./restartApp";

beforeEach(() => {
    exitApp.mockClear();
});

test("on Android, the app starts again in a new process, as the existing Bloom Reader's Restart does", () => {
    native.current = { restartApp: vi.fn() };
    restartApp();
    expect(native.current.restartApp).toHaveBeenCalledOnce();
    expect(exitApp).not.toHaveBeenCalled();
});

test("where the app cannot start again, it ends", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    native.current = {
        restartApp: () => {
            throw new Error("The app has no launch intent.");
        },
    };
    restartApp();
    expect(exitApp).toHaveBeenCalledOnce();
    native.current = undefined;
    restartApp();
    expect(exitApp).toHaveBeenCalledTimes(2);
});
