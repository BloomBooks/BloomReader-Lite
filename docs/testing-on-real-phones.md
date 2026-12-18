# Testing on real phones

The team's BrowserStack App Automate account runs the Maestro flows in `packages/mobile/e2e` on real Android phones.
It is a shared account, so run only the phones and repeats that the question needs, and say how many device-minutes
you used.

## Build an APK

Build a release APK on your own machine; do not use EAS cloud builds for this.

1. In the repo root: `vp install`, then `vp run build`.
2. In `packages/mobile`: `npx expo prebuild --platform android --no-install`.
3. In `packages/mobile/android`, with `JAVA_HOME` set to Android Studio's `jbr` folder and `ANDROID_HOME` to the
   Android SDK: `gradlew assembleRelease`. The APK is `app/build/outputs/apk/release/app-release.apk`.

On Windows the Gradle build fails in a long path such as an Orca worktree. Make a short-path worktree for it
(`git worktree add --detach C:\w\<name> HEAD`), build there, and remove it afterwards.

## Run a flow on BrowserStack

The login is in the environment variables `BROWSERSTACK_USERNAME` and `BROWSERSTACK_ACCESS_KEY`. Never print, log or
commit them. Pass them to curl in a config file that only the call can read (`user = "<name>:<key>"` given with
`curl -K <file>`), and delete it afterwards, so they never appear on a command line or in a log. On Windows they may
be missing from a process started before they were set; read them with
`[Environment]::GetEnvironmentVariable('<name>', 'User')`.

The API is at `https://api-cloud.browserstack.com/app-automate/maestro/v2/`:

1. Upload the APK: `POST app` with the form field `file=@app-release.apk`. The reply's `app_url` is `bs://...`.
2. Zip the flows inside one parent folder, such as `flows/first-launch.yaml`, and upload the zip:
   `POST test-suite` with `file=@suite.zip`. Make the zip with `tar -a -c -f suite.zip flows`; Windows PowerShell's
   `Compress-Archive` writes backslashes into the paths, and the upload then fails.
3. Start a run: `POST android/build` with a JSON body such as
   `{"app": "bs://...", "testSuite": "bs://...", "devices": ["Samsung Galaxy M32-11.0"], "execute": ["first-launch.yaml"], "deviceLogs": "true", "project": "BloomReader-Lite"}`.
   The paths in `execute` are relative to the parent folder, so they do not start with `flows/`. A flow that uses
   `repeat` with `runFlow` runs the same check several times in one session, which is how to catch a bug that comes
   and goes.
4. Read the result: `GET builds/<build_id>` gives each session's status, and
   `GET builds/<build_id>/sessions/<session_id>` gives the links to the session's screenshots, device log (logcat),
   Maestro log and video.

`GET https://api-cloud.browserstack.com/app-automate/devices.json` lists the phones. It has no phones with Android 7,
8 or 9, so those versions cannot be checked there.

## Bugs that show only when expo-updates does not serve the assets

A release build normally gets its assets from expo-updates, which hides bugs that appear when it does not, for
example when expo-updates is disabled or fails to copy its embedded assets. In that state, expo-asset gives an
Android image as the name of its drawable resource instead of a file. To reproduce such a bug, build as above, but
after `expo prebuild` change `expo.modules.updates.ENABLED` to `false` in
`packages/mobile/android/app/src/main/AndroidManifest.xml`. The device log then says "The expo-updates system is
explicitly disabled".
