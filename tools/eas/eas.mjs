// Runs the copy of eas-cli that this folder locks, in the current folder: node <path to this file> build --platform ios
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const modules = join(import.meta.dirname, "node_modules");
const eas = join(modules, "eas-cli", "bin", "run");
if (!existsSync(eas)) {
    console.error("eas-cli is not installed. Run `vp install` in tools/eas.");
    process.exit(1);
}

const result = spawnSync(process.execPath, [eas, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: {
        ...process.env,
        // Without this, `eas build --local` downloads the plugin with npx, which ignores our lockfile.
        EAS_LOCAL_BUILD_PLUGIN_PATH: join(
            modules,
            ".bin",
            "eas-cli-local-build-plugin",
        ),
    },
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
