const { withAppBuildGradle } = require("expo/config-plugins");

/**
 * Lets the Android app be built on Windows, where a path may have at most 260 characters.
 *
 * The object files of autolinked native modules get longer paths than that. CMake shortens the paths that exceed
 * CMAKE_OBJECT_PATH_MAX, but its limit for an Android build is too high for Windows unless it is set here.
 */
module.exports = function withShortObjectPaths(config) {
    if (process.platform !== "win32") return config;

    return withAppBuildGradle(config, (config) => {
        const anchor = /^(\s*)versionName .*$/m;
        if (!anchor.test(config.modResults.contents)) {
            throw new Error(
                "withShortObjectPaths: no versionName line in android/app/build.gradle"
            );
        }
        const setting = `externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=250" } }`;
        if (!config.modResults.contents.includes(setting)) {
            config.modResults.contents = config.modResults.contents.replace(
                anchor,
                (line, indent) => `${line}\n${indent.replace(/\n/g, "")}${setting}`
            );
        }
        return config;
    });
};
