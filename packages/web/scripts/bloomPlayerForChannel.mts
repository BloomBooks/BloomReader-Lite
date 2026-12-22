import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/**
 * The bloom-player version that a build for a release channel installs in place of the "alpha" dist-tag that
 * package.json names, or undefined when the build keeps floating on that tag. As in the existing Bloom Reader, beta and
 * release builds ship a chosen version, and alpha, developer and local builds take the newest alpha.
 * @param pinned The version that package.json chooses for beta and release builds (`bloomPlayerForBetaAndRelease`).
 */
export function bloomPlayerForChannel(channel: string, pinned: string): string | undefined {
    return /^(beta|release)(-internal)?$/.test(channel) ? pinned : undefined;
}

// Run by the build workflows: prints the version for the channel given, or nothing.
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    process.stdout.write(bloomPlayerForChannel(process.argv[2] ?? "", packageJson.bloomPlayerForBetaAndRelease) ?? "");
}
