/**
 * What Expo's fingerprint of the native code takes in beyond its own sources. The fingerprint is the app's runtime
 * version (see `runtimeVersion` in app.config.js): an update over the air reaches only the builds whose fingerprint is
 * that of the code it was made from.
 * Documentation: https://docs.expo.dev/versions/latest/sdk/fingerprint/#config
 */
module.exports = {
    extraSources: [
        // pnpm's patches, which change the native code of packages (see patchedDependencies in pnpm-workspace.yaml).
        // The fingerprint takes a package in node_modules by its name and version, which a patch leaves as they were,
        // and it looks for patches only in this folder, not at the root of the workspace.
        { type: "dir", filePath: "../../patches", reasons: ["pnpmPatches"] },
    ],
};
