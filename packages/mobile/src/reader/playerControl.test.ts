import { expect, test } from "vite-plus/test";
import { controlMessageFor } from "./playerControl";

test.each([
    ["background", { messageType: "control", pause: true }],
    ["active", { messageType: "control", resume: true }],
    ["inactive", undefined],
    ["unknown", undefined],
] as const)("when the app becomes %s, Bloom Player is told %j", (state, message) => {
    expect(controlMessageFor(state)).toEqual(message);
});
