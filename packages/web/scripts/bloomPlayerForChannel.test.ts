import { expect, test } from "vite-plus/test";
import { bloomPlayerForChannel } from "./bloomPlayerForChannel.mts";

test.each(["beta-internal", "beta", "release-internal", "release"])(
    "a %s build installs the bloom-player that package.json chooses",
    (channel) => {
        expect(bloomPlayerForChannel(channel, "2.23.0")).toBe("2.23.0");
    }
);

test.each(["alpha", "developer", ""])("a build for %j keeps floating on bloom-player's alpha", (channel) => {
    expect(bloomPlayerForChannel(channel, "2.23.0")).toBeUndefined();
});

