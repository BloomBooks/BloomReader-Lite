import { beforeEach, expect, test, vi } from "vite-plus/test";

const { app, extra } = vi.hoisted(() => ({ app: { id: "" }, extra: { releaseChannel: undefined as string | undefined } }));
vi.mock("./bloomReaderAndroid", () => ({ bloomReaderAndroid: { packageName: () => app.id } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra } } }));

import { publishedChannel } from "./appIdentity";

beforeEach(() => {
    app.id = "org.sil.bloom.reader";
    vi.stubGlobal("__DEV__", false);
});

test.each(["release", "beta", "alpha", undefined])(
    "with the existing Bloom Reader's app id, a build made for channel %s is published there",
    (channel) => {
        extra.releaseChannel = channel;
        expect(publishedChannel()).toBe(channel);
    }
);

test("a preview build is published on no channel, whatever channel it was made for", () => {
    extra.releaseChannel = "release";
    app.id = "org.sil.bloom.reader.preview";
    expect(publishedChannel()).toBeUndefined();
});

test("a development build is published on no channel", () => {
    extra.releaseChannel = "release";
    vi.stubGlobal("__DEV__", true);
    expect(publishedChannel()).toBeUndefined();
});
