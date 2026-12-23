Papercuts for BloomReader-Lite — small dev/agent/tooling friction points, captured now and fixed
later. See the "papercut" skill for the procedure.

Note: when resolving a git merge conflict here, keep both sides' entries unless they merge cleanly.

---

## 2026-12-17 — The Android build fails in an Orca worktree on Windows
- **Cut:** `expo run:android` from `C:\dev\_worktrees\BloomReader-Lite\<branch>` fails in `:expo-updates:buildCMakeRelWithDebInfo` with `ninja: error: mkdir(...vendor/bspatch): No such file or directory`, because the worktree path makes the object paths of library modules too long. `withShortObjectPaths` only shortens the app module's. A `subst` drive does not help: codegen then fails with "this and base files have different roots".
- **Idea:** apply `CMAKE_OBJECT_PATH_MAX` to every native library module too (a `subprojects` block in the root `build.gradle` from the plugin), or document building from a short detached worktree such as `C:\w\<name>`.
- **Context:** BL-17544-android-download; worked around with `git worktree add --detach C:\w\bra`.

## 2026-12-21 — The release APK's R8 step runs out of Metaspace
- **Cut:** `./gradlew assembleRelease` in `packages/mobile/android` failed in R8 (`minifyReleaseWithR8`) with `java.lang.OutOfMemoryError: Metaspace`. The Gradle daemon's default JVM arguments from `expo prebuild` are too small for this app.
- **Idea:** have the config plugin write `org.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1536m` into the generated `gradle.properties`.
- **Context:** BL-17544-rest-serving; worked around by passing `"-Dorg.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1536m"` to gradlew.

## 2026-12-21 — The emulator hangs while loading its quick-boot snapshot
- **Cut:** `vp run emulator` in `packages/mobile` sometimes never prints its "has booted" line: the emulator hangs while it loads the AVD's quick-boot snapshot, and adb shows it `offline`.
- **Idea:** give the emulator script a `--cold` option, or pass `-no-snapshot-load` when the last boot did not finish.
- **Context:** BL-17544-rest-serving; worked around with `vp run emulator --avd <name> -- -no-snapshot-load`.

## 2026-12-21 — The first release build after `expo prebuild --clean` cannot delete a jar
- **Cut:** `./gradlew assembleRelease` right after `npx expo prebuild --platform android --clean` failed three times in `:expo-modules-core:bundleLibCompileToJarRelease` with `Unable to delete file '...expo-modules-core\android\build\intermediates\compile_library_classes_jar\release\bundleLibCompileToJarRelease\classes.jar'`. The Gradle daemon of the previous build in the same checkout still held the file open. Stopping that daemon (its `~/.gradle/daemon/<version>/daemon-<pid>.out.log` names the checkout) and running Gradle again built the APK each time.
- **Idea:** have the APK build script run `./gradlew --stop` (or pass `--no-daemon`) before `assembleRelease`, or build with `--no-daemon` on Windows.
- **Context:** BL-17544-rest-serving, building release APKs from the scratch worktree `C:\w\rs`.

## 2026-12-23 — Playwright's own process sometimes crashes in the desktop's tests
- **Cut:** a full run of `vp run e2e` in `packages/electron` sometimes fails one test with `worker process exited unexpectedly (code=3221226505, signal=null)`: the Node.js process that runs the tests ends as the test starts the app, with no message and no entry in Windows' event log. It hit different tests, and the next runs pass. It also leaves a `BR Preview.exe` running, which locks `release/win-unpacked`, so the next `vp run package` fails with `EPERM`.
- **Idea:** try another Node.js release (seen on 24.15.0), or have Windows keep a dump of `node.exe` to learn the cause. Until then, run again, and stop the leftover app by the `bloom-reader-e2e-` folder in its command line.
- **Context:** BL-17544-electron-m1, PR 85.

## 2026-12-23 — The emulator waits forever at "Showing crashdialog"
- **Cut:** after an emulator crashed, each later `vp run emulator` in `packages/mobile` never printed its "has booted" line. Its log ended with `Showing crashdialog`: the emulator asks whether to send the crash report that it left in the temporary folder, and the script keeps that dialog off the screen. The folder is shared, so it stops the emulators of other agents too.
- **Idea:** have the emulator script give each run a temporary folder of its own (`TEMP` and `TMP`), or stop with a clear message when the log says `Showing crashdialog`.
- **Context:** BL-17544-zip-lazy; worked around by running it with `TEMP` and `TMP` set to a new folder.
