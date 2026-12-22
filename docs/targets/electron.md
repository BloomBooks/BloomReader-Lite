# Electron on Windows

This file is the record of the desktop app, `packages/electron`: what is built, how it will differ from the Android app and why, what has been tested, and what is left to do. A PR that changes a feature updates this file.

The desktop comes after [Android](android.md) and [iOS](ios.md). Windows is first. Electron can also run on macOS and Linux, but they get no builds and no checks until later, and macOS will need a Developer ID certificate and notarization. The app is to replace [BloomPUB Viewer](https://github.com/BloomBooks/bloompub-viewer) in the end. On Linux, BloomPUB Viewer retires only when this app has a Linux build; until then its Linux users keep version 2.3.3.

The [Electron plan](../research/plan-electron.md) has the design and 13 PRs in order. Andrew went through its seven questions on 2026-12-22, and [decisions.md](../decisions.md#electron) has the answers. Two of them change the plan: its PR 12 (books over WiFi) is dropped, and an update installs when the user agrees to it, not silently when the user quits. Four of them are also [questions for the designer](../decisions.md#ux-questions-for-the-designer). [The package's README](../../packages/electron/README.md) says how to run and build the app.

## Feature status

| Feature | Status | What is missing, or worth knowing |
|---|---|---|
| A window that shows the frontend | Done | The book list stays empty, because there is no backend. |
| Bloom Library in the app | Done | Back, My Books, the page's title, and links marked `external=true` all work. |
| Installer | Partial | The Windows Build workflow makes an unsigned installer. |
| Books: list, reading, deleting, shelves | Not built | |
| Downloads from Bloom Library | Not built | A download goes nowhere. |
| Opening book files | Not built | A double-click will copy the book into the book list and open it at once. The app will also open `.bloom` and `.bloomSource` files; whether those join the list is a question for the designer. |
| Saving a book or a bundle to share it | Not built | |
| Analytics | Not built | How desktop reading is counted is [deferred](../decisions.md#electron), as are the other analytics decisions that concern only iOS or the desktop. |
| Receiving books over WiFi | Left out | Decided on 2026-12-22. |
| Signing and updates | Not built | The app will update itself when the user agrees: see [Updates, following lameta](#updates-following-lameta). |
| Moving the shared flows to `packages/shared` | Deferred | Until work on this backend starts. |

## How the desktop will differ from Android, and from the existing Bloom Reader

Only what "Feature status" calls done exists today. The rest of this table is the plan, and can change with the designer's answers. Android mostly does what the existing Bloom Reader does; [android.md](android.md#how-this-app-differs-from-the-existing-bloom-reader) lists where it does not.

| Feature | Android | Electron on Windows | Why |
|---|---|---|---|
| Opening book files | Another app sends the file, or the user picks it from the drawer. | Double-click, the command line, dragging a file onto the window, and a file dialog. A double-clicked book is copied into the book list and opens at once. | Windows has these ways instead. Copying and opening is what the existing Bloom Reader does. |
| `.bloom` and `.bloomSource` files | Not opened. | Opened. | BloomPUB Viewer opens them. |
| Books over USB, the `Bloom` folder, lost books, and the SD card | All work. | Left out. The user opens a file on a USB stick or card as on any drive. | Bloom Editor sends over USB only to a phone, and there is no `Bloom` folder. |
| Books over WiFi | Works. | Left out. | Windows Firewall blocks it for a user who is not an administrator, and a USB stick does the same job. |
| Downloads after the app closes | Android goes on with them. | They stop. | The plan's choice: closing a browser does the same. |
| Sharing books | The share sheet. | A Save dialog. | Electron cannot open a Windows share sheet. |
| "Share Bloom Reader app" | Sends the APK or a link. | Left out. | There is no APK, and a link to the download page is easy to send. |
| Analytics | Events with the location. The Stats ID comes from a file or a dialog. | Deferred. The Electron plan has the same events without the location. The Stats ID comes from the dialog only. | The location would need a Google key and a permission prompt, and there is no `Bloom` folder. |
| Error log | An email with the log attached. | An email, and the log file shown in its folder. | A `mailto:` link cannot attach a file. |
| Orientation and system bars | Turns with the device, and hides the bars while reading. | A full-screen button, F11 and Esc. Bloom Player's bar shows from the start. | A desktop window has no orientation or system bars. |
| The app's origin and the bridge | The app and the open book each have an `https` origin. | Each has an origin under the scheme `bloomreader:`. Today the frontend loads from `file://`. | Electron serves pages through a scheme of the app's own. |
| Links to other sites in Bloom Library | Stay in the app, unless marked `external=true`. | The same; this works. | No difference. |
| WebView version check | At each start. | None. | Electron brings its own Chromium. |
| Links between books | Not followed. | Followed, as in BloomPUB Viewer. | Users of BloomPUB Viewer have it now. |
| Updates | Google Play. | The app offers an update, and installs it when the user agrees. | The desktop app is in no store. |

## Updates, following lameta

Andrew decided on 2026-12-22 that the app updates itself at the user's prompt, starting from how [lameta](https://github.com/onset/lameta) does it. lameta is an Electron app for Windows and macOS, and also uses electron-builder and `electron-updater`. Nothing in this section is built here.

### How lameta does it

This describes lameta's code on 2026-11-18 (`186517a`). It was read, not run. lameta's updater was merged on 2026-11-10, after its newest published release (`3.0.25-beta`, 2026-11-02), so no published beta or full release has shown yet that it works.

- **Channels.** Alpha, beta and release builds each have their own name, app id and settings folder ([`electron-builder.config.js`](https://github.com/onset/lameta/blob/186517a392fada1070be7e84d271bda515e5e240/electron-builder.config.js)), so one computer can have all three. An update therefore always stays within its channel.
- **Checking.** lameta asks GitHub's API for the list of releases at each start, and when the user chooses Help > Check for Updates. [`releaseChannels.ts`](https://github.com/onset/lameta/blob/186517a392fada1070be7e84d271bda515e5e240/src/components/releaseChannels.ts) picks the newest release of the running channel, for a beta or a full release. If the check fails, a small message says so.
- **Offering.** At start, a message "Update available" stays until the user closes it. Its link opens the release notes, which are the descriptions of the GitHub releases, with an Install button ([`ReleasesDialog.tsx`](https://github.com/onset/lameta/blob/186517a392fada1070be7e84d271bda515e5e240/src/components/ReleasesDialog.tsx)). A newer release of a steadier channel gets only a Download link, because it installs as a separate app.
- **Downloading.** Nothing is downloaded until the user clicks Install. `electron-updater` then reads `latest.yml` from that one release, downloads the installer, shows the percentage, and checks the file's SHA-512 hash ([`updater.ts`](https://github.com/onset/lameta/blob/186517a392fada1070be7e84d271bda515e5e240/src/mainProcess/updater.ts)). If the download fails, the dialog points to the Download link.
- **Installing.** The user chooses "Restart and install now" or "Install when I quit lameta". The first is refused while lameta is still copying files. The installer runs silently.
- **Alphas are different.** An alpha downloads a newer alpha without asking, from a folder on Cloudflare R2, and installs it when the user quits. Alpha releases on GitHub stay drafts, which only the maintainers can see.
- **Publishing.** Someone starts the workflow by hand on the channel's branch ([README, "Publishing"](https://github.com/onset/lameta/blob/186517a392fada1070be7e84d271bda515e5e240/README.md#publishing)). It works out the version, builds, and uploads the installers, `latest.yml` and `.blockmap` files to a draft GitHub release. A maintainer writes the release notes and publishes the draft, and only then do users hear of it.
- **Signing.** The macOS app is signed and notarized. The Windows installer is not signed. On Windows the updater also writes a settings file of its own that names no publisher, so `electron-updater` checks the hash of an update but not who signed it.

### What we would take from it

- Check at each start, and when the user asks. Show a message that stays until it is closed, with the release notes behind it.
- Download only after the user clicks Install, show the progress, and then offer "Restart and install now" or "Install when I quit". Installing on quit then happens only because the user chose it.
- Keep a Download link for when the update fails.
- Upload to a draft GitHub release, so that publishing the draft is a separate step that a person takes.
- Do not check in automated tests (`--automation`) or in development.

### Where we would differ

- **We sign on Windows, and check the signature of each update.** electron-builder must do the signing (`win.azureSignOptions`, Azure Trusted Signing), because it writes the installer's hash into `latest.yml`. Signing the finished installer afterwards, as BloomPUB Viewer's workflow does, changes the file, so `electron-updater` would reject every update. The `publish` setting makes electron-builder put an `app-update.yml` with the publisher's name into the app. We would keep that file, and not replace it as lameta does, because `electron-updater` skips the signature check without a warning when no publisher is named.
- **The credentials come from the secret `TRUSTED_SIGNING_CREDENTIALS`**, which this repository does not have yet. The publishing workflow would turn it into the environment variables that electron-builder reads. Only that workflow gets the secret, never a pull request's.
- **Preview builds ask too.** lameta's alphas install without a question; ours would not, because Andrew decided against silent updates. "BR Preview" has its own name and id (`org.sil.bloom.reader.preview`), as lameta's channels do, so a preview updates only to a newer preview. When "Bloom Reader" is released, a preview can offer only a Download link to it. Like lameta, the app must pick the release itself, because `electron-updater`'s own search of GitHub would offer a beta the full release too.
- **Previews need a place that testers can reach.** The simplest is GitHub releases marked as pre-releases, as lameta's betas are, with no second place like lameta's R2 folder.
- **Desktop releases must be told apart from any mobile ones.** This repository has no releases yet. If the mobile app ever publishes some here, the desktop's need a tag of their own, or a repository of their own, as the plan suggests.
- **"Restart and install now" must not interrupt anything.** lameta checks for files that are being copied. We would check for a download from Bloom Library, and never show the offer over an open book.
- **The messages are ours to translate.** They go into the shared message table, like the app's other strings.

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

- Signing. The installer is not signed, so Windows SmartScreen warns whoever runs it. electron-builder is to sign it with Azure Trusted Signing; [Where we would differ](#where-we-would-differ) says why the shared SIL action `sillsdev/codesign/trusted-signing-action` does not fit. Someone with the rights must add the secret `TRUSTED_SIGNING_CREDENTIALS` to this repository, and the job must run only on the branches that publish. Nobody has yet tried electron-builder with SIL's signing account. If it fails, the fallback is BloomPUB Viewer's way: sign afterwards, and send the user to a download page instead of updating.
- Updates, as [Updates, following lameta](#updates-following-lameta) describes. They need a `publish` setting in `electron-builder.json5` and come after signing.
- A place to publish installers, and the workflow that publishes them.
- What every target needs before release: see [android.md](android.md#before-release).
