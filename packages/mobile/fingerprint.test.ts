import { createFingerprintAsync } from "expo/fingerprint";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

test("the runtime version's fingerprint takes in pnpm's patches, which change packages' native code", async () => {
    const projectRoot = fileURLToPath(new URL(".", import.meta.url));
    // As expo-updates makes it for a build of a project whose android folder is generated.
    const { sources } = await createFingerprintAsync(projectRoot, {
        platforms: ["android"],
        ignorePaths: ["android/**/*", "ios/**/*"],
        silent: true,
    });

    const patches = sources.find((source) => source.type === "dir" && source.filePath === "../../patches");
    expect(patches?.hash).toMatch(/^[0-9a-f]{40}$/);
}, 60_000);
