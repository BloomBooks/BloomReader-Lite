# Electron on Windows

This file is the record of the desktop app, `packages/electron`: what is built, how it will differ from the Android app and why, what has been tested, and what is left to do. A PR that changes a feature updates this file.

The desktop comes after [Android](android.md) and [iOS](ios.md). Windows is first. Electron can also run on macOS and Linux, but they get no builds and no checks until later, and macOS will need a Developer ID certificate and notarization. The app is to replace [BloomPUB Viewer](https://github.com/BloomBooks/bloompub-viewer) in the end.

The [Electron plan](../research/plan-electron.md) has the design and 13 PRs in order. Its seven questions are open, and [decisions.md](../decisions.md#electron) lists them. [The package's README](../../packages/electron/README.md) says how to run and build the app.

## Feature status

| Feature | Status | What is missing, or worth knowing |
|---|---|---|
| A window that shows the frontend | Done | The book list stays empty, because there is no backend. |
| Bloom Library in the app | Done | Back, My Books, the page's title, and links marked `external=true` all work. |
| Installer | Partial | The Windows Build workflow makes an unsigned installer. |
| Books: list, reading, deleting, shelves | Not built | |
| Downloads from Bloom Library | Not built | A download goes nowhere. |
| Opening book files | Not built | What a double-click does is open. |
| Saving a book or a bundle to share it | Not built | |
| Analytics | Not built | How desktop reading is counted is open. |
| Receiving books over WiFi | Not built | Whether to build it is open. |
| Signing and updates | Not built | Whether the app updates itself is open. |
| Moving the shared flows to `packages/shared` | Deferred | Until work on this backend starts. |

## How the desktop will differ from Android, and from the existing Bloom Reader

Only what "Feature status" calls done exists today. The rest of this table is the plan, and can change with the open questions. Android mostly does what the existing Bloom Reader does; [android.md](android.md#how-this-app-differs-from-the-existing-bloom-reader) lists where it does not.

| Feature | Android | Electron on Windows | Why |
|---|---|---|---|
| Opening book files | Another app sends the file, or the user picks it from the drawer. | Double-click, the command line, dragging a file onto the window, and a file dialog. | Windows has these ways instead. |
| Books over USB, the `Bloom` folder, lost books, and the SD card | All work. | Left out. The user opens a file on a USB stick or card as on any drive. | Bloom Editor sends over USB only to a phone, and there is no `Bloom` folder. |
| Books over WiFi | Works. | Late in the order. | Windows Firewall blocks it for a user who is not an administrator. |
| Downloads after the app closes | Android goes on with them. | They stop. | The plan's choice: closing a browser does the same. |
| Sharing books | The share sheet. | A Save dialog. | Electron cannot open a Windows share sheet. |
| "Share Bloom Reader app" | Sends the APK or a link. | Left out. | There is no APK, and a link to the download page is easy to send. |
| Analytics | Events with the location. The Stats ID comes from a file or a dialog. | The same events without the location. The Stats ID comes from the dialog only. | The location would need a Google key and a permission prompt, and there is no `Bloom` folder. |
| Error log | An email with the log attached. | An email, and the log file shown in its folder. | A `mailto:` link cannot attach a file. |
| Orientation and system bars | Turns with the device, and hides the bars while reading. | A full-screen button, F11 and Esc. Bloom Player's bar shows from the start. | A desktop window has no orientation or system bars. |
| The app's origin and the bridge | The app and the open book each have an `https` origin. | Each has an origin under the scheme `bloomreader:`. Today the frontend loads from `file://`. | Electron serves pages through a scheme of the app's own. |
| Links to other sites in Bloom Library | Stay in the app, unless marked `external=true`. | The same; this works. | No difference. |
| WebView version check | At each start. | None. | Electron brings its own Chromium. |
| Links between books | Not followed. | Followed, as in BloomPUB Viewer. | Users of BloomPUB Viewer have it now. |
| Updates | Google Play. | The app updates itself when the user quits. | The desktop app is in no store. |

## What has been run, and what has not

The smoke test runs the packaged app on Windows, by hand and on pull requests that touch it, and checks the frontend and Bloom Library. Nothing beyond the shell can be tested until the backend exists. No installer has been signed, and no update has been tried.

## To do

- **The backend.** [BloomPUB Viewer](https://github.com/BloomBooks/bloompub-viewer) is the model. `packages/shared` should be packaged with the app, so that the Electron code can share the library's address (`constants/libraryUrl.ts`) and title, the rules that `packages/mobile` has for which screen a URL is (`util/Screen.ts`), the bridge's contract (`packages/shared/src/bridge`), and the rules for the books (`packages/shared/src/books`), which the Electron backend calls with its own file reading and writing.
- **Move the shared flows first.** Download, import, sharing, the collection and analytics move from `packages/mobile` to `packages/shared`, so that both backends use them.

### Before a Windows installer is signed or published

- Take the smoke test out of the installer. `electron-builder.json5` packages everything under `src/**`, so `src/smokeTestHarness.mjs` ships with the app, and setting `BRL_SMOKE_TEST_SCREENSHOT` switches it on. The smoke test runs the packaged app, so it then needs a build of its own that includes the harness, made before the build that is signed.
- Keep every window's and view's `webPreferences` stated in full. `main.mjs` and `library.mjs` now state `contextIsolation`, `sandbox` and `nodeIntegration`, which are Electron's defaults; any setting added later should be stated there too.
- Serve the frontend and the books from a custom scheme, registered with `protocol.handle`, instead of `file://`, so that a page can reach only the files that the app chooses to serve.
- Give the library's view a session partition of its own, so that Bloom Library's cookies and storage stay apart from the app's, and a permission handler (`setPermissionRequestHandler`) that refuses what the site does not need.
- Set up a routine that moves Electron to its newest patch release that is at least 7 days old. Electron brings its own Chromium, so users get Chromium's security fixes only through a new Electron, and Dependabot does not cover those fixes.

### Release

- Signing. The installer is not signed, so Windows SmartScreen warns whoever runs it. The plan is for electron-builder to sign with Azure Trusted Signing, because an installer that the shared SIL action `sillsdev/codesign/trusted-signing-action` signs afterwards breaks `electron-updater`. Either way the repository needs the secret `TRUSTED_SIGNING_CREDENTIALS`, and the job must run only on the branches that publish. If the shared action is used after all, it renames the installer, so the steps after it must look for the new name.
- Updates. `electron-updater` needs a place to publish each installer with the `latest.yml` and `.blockmap` files that electron-builder already writes, such as GitHub Releases, and a `publish` setting in `electron-builder.json5`. It comes after signing, because a signed app checks that each update is signed by the same publisher. The alternative is BloomPUB Viewer's check, which asks GitHub for the latest release and sends the user to its download page.
- A place to publish installers, and the workflow that publishes them.
- What every target needs before release: see [android.md](android.md#before-release).
