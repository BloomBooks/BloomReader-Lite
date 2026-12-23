# Electron on Windows

This file is the record of the desktop app, `packages/electron`: what is built, how it will differ from the Android app and why, what has been tested, and what is left to do. A PR that changes a feature updates this file.

The desktop comes after [Android](android.md) and [iOS](ios.md). Windows is first. Electron can also run on macOS and Linux, but they get no builds and no checks until later, and macOS will need a Developer ID certificate and notarization. The app is to replace [BloomPUB Viewer](https://github.com/BloomBooks/bloompub-viewer) in the end. On Linux, BloomPUB Viewer retires only when this app has a Linux build; until then its Linux users keep version 2.3.3.

The [Electron plan](../research/plan-electron.md) has the design and 13 PRs in order. Andrew went through its seven questions on 2026-12-22, and [decisions.md](../decisions.md#electron) has the answers. Two of them change the plan: its PR 12 (books over WiFi) is dropped, and an update installs when the user agrees to it, not silently when the user quits. Four of them are also [questions for the designer](../decisions.md#ux-questions-for-the-designer). [The package's README](../../packages/electron/README.md) says how to run and build the app.

## Feature status

| Feature | Status | What is missing, or worth knowing |
|---|---|---|
| Books: the list, thumbnails, shelves, deleting, the sample book | Done | The app runs the same code as our Android app (`packages/shared/src/backend`) with Node.js's files. The books are in `%LOCALAPPDATA%\BR Preview\Books`. |
| Reading | Done | Sound and video that can be played from any point, the fonts Andika and ABeeZee, full screen, and Back. A book opens without being unzipped, and each of its files is extracted when the page asks for it. A new version of the open book takes its place in the list at once, and the user goes on reading the old one until the book closes. |
| Opening book files | Done | The command line, a second start of the app, a file dropped on the window, Ctrl+O, and "Open BloomPUB file" in the drawer. No preview build registers the file types: Windows offers the app for a double-click only after the user has chosen it with "Open with". |
| Bloom Library and downloads | Done | Back, My Books, the page's title, links marked `external=true`, and the download strip with Cancel and READ NOW. |
| The window | Done | It opens where the user left it. A second start of the app shows the first one. |
| Error log | Partial | The app writes `bloomreader-errors.log` in its data folder. "Email error log" is left out of the drawer until the desktop can send it. |
| Installer | Partial | The Windows Build workflow makes an unsigned installer. |
| Links between books | Not built | |
| Saving a book or a bundle to share it, and the right-click menu | Not built | A selection offers Delete, and no Share. |
| Analytics | Not built | How desktop reading is counted is [deferred](../decisions.md#electron), as are the other analytics decisions that concern only iOS or the desktop. |
| Receiving books over WiFi | Left out | Decided on 2026-12-22. |
| Signing and updates | Not built | The app will update itself when the user agrees: see [Updates, following lameta](#updates-following-lameta). |

## How the desktop differs from Android, and from the existing Bloom Reader

A row that says "will" is planned, and can change with the designer's answers. Android mostly does what the existing Bloom Reader does; [android.md](android.md#how-this-app-differs-from-the-existing-bloom-reader) lists where it does not.

| Feature | Android | Electron on Windows | Why |
|---|---|---|---|
| Opening book files | Another app sends the file, or the user picks it from the drawer. The book is highlighted in the list. | Double-click, the command line, dragging a file onto the window, and a file dialog that takes several files. The book is copied into the book list and opens at once. Of several files, the last book opens. | Windows has these ways instead. Copying and opening is what the existing Bloom Reader does. |
| `.bloom` and `.bloomSource` files | Not opened. | Opened where they lie, and not added to the list. | BloomPUB Viewer opens them, and they are not books to keep. |
| Books over USB, the `Bloom` folder, lost books, and the SD card | All work. | Left out. The user opens a file on a USB stick or card as on any drive. | Bloom Editor sends over USB only to a phone, and there is no `Bloom` folder. |
| Books over WiFi | Works. | Left out. | Windows Firewall blocks it for a user who is not an administrator, and a USB stick does the same job. |
| Downloads after the app closes | Android goes on with them. | They stop, and leave nothing behind. | Closing a browser does the same. |
| A download that breaks while the app is open | Android's DownloadManager tries again. | The app tries again after 1, 5 and 15 seconds, and then the download fails. | The desktop has no system service that does it. |
| Sharing books | The share sheet. | None yet. It will be a Save dialog. | Electron cannot open a Windows share sheet. |
| "Share Bloom Reader app" | Sends the APK or a link. | Left out. | There is no APK, and a link to the download page is easy to send. |
| Analytics | Events with the location. The Stats ID comes from a file or a dialog. | Deferred. The Electron plan has the same events without the location. The Stats ID will come from the dialog only. | The location would need a Google key and a permission prompt, and there is no `Bloom` folder. |
| Error log | An email with the log attached. | The log is written. It will go with an email, and the log file shown in its folder. | A `mailto:` link cannot attach a file. |
| Orientation and system bars | Turns with the device, and hides the bars while reading. | A full-screen button, F11 and Esc. Bloom Player's bar shows from the start. | A desktop window has no orientation or system bars. BloomPUB Viewer shows the bar too. |
| Back | Android's Back button. | Alt+Left, a keyboard's Back key and a mouse's Back button. On the book list with nothing open they do nothing. | These are what a browser uses. The user closes a window with its own button. |
| When an open book pauses | When the app is no longer in front. | When the window is minimized or another window covers all of it. | People read in one window while they work in another. |
| The app's origin and the bridge | The app and the open book each have an `https` origin. | Each has an origin under the scheme `bloomreader:`, and Bloom Player's page runs script files but no script written in a book's HTML, as on Android. | Electron serves pages through a scheme of the app's own. |
| Names of book files | Kept. | A character that Windows forbids, or a dot or space at the name's end, becomes `_`; a name that Windows keeps for a device, such as `CON`, gets a `_` before it. A changed name gets a code at its end, so that two books stay two. Names that differ only in capitals are one book. | Windows cannot save the name, and it takes names that differ only in capitals as one file. |
| WebView version check | At each start. | None. | Electron brings its own Chromium. |
| Links between books | Not followed. | They will be followed, as in BloomPUB Viewer. | Users of BloomPUB Viewer have it now. |
| Updates | Google Play. | The app will offer an update, and install it when the user agrees. | The desktop app is in no store. |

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

Playwright runs the packaged app on Windows (`packages/electron/e2e`), by hand and on pull requests that touch it. The tests open books in each of the ways above and download from a stand-in for Bloom Library. One more, which the workflow leaves out, opens the real site. Files are opened there with the command line, with a drop that Playwright makes, and with a stand-in for the file dialog.

Nobody has yet:

- double-clicked a book file in File Explorer, or dragged one from it by hand;
- used the app on a monitor with another scale, or moved it between two such monitors;
- downloaded a real book from Bloom Library over a slow or broken connection;
- used the app with a screen reader;
- signed an installer, or tried an update.

## To do

- **Links between books**, which open another book of the list, as in BloomPUB Viewer.
- **Saving a book or a bundle, the right-click menu, and "Email error log".**
- **Analytics**, once it is decided how desktop reading is counted. The analytics code in `packages/mobile` moves to `packages/shared` then.
- **Bloom Library's bar in the user's language.** Its buttons "Back" and "My Books" are English on the desktop, where our Android app translates them; so is its offline message, on every platform. Drawing the bar in the shared page, above the library's view, would give it the page's translations.
- **Keep the open book when a file fails to open.** Today the open book and Bloom Library close before the app knows whether it can open the file, as on Android. Andrew keeps this for now because it is convenient; we will likely want to fix it on both.
- **Close the hole that a book's activity script leaves open.** Bloom Player runs the `.js` file that a book brings for an activity of its own in its own page, so until this is done such a file has the rights of the book list, which can delete and open books. The fix is a change to Bloom Player: it shows each book in a frame of the book's own origin. [decisions.md](../decisions.md#architecture-and-tooling) has the decision to accept the hole until then.
- **Change to Electron's `windowStatePersistence`** once it is no longer experimental. It would then remember the window's place instead of our own code in `windowPlacement.ts`.
- **An error in place of a book that Windows would not delete.** When another program holds the file open, the book leaves the list and comes back at the next start.
- **A routine that moves Electron to its newest patch release** that is at least 7 days old. Electron brings its own Chromium, so users get Chromium's security fixes only through a new Electron, and Dependabot does not cover those fixes.

### Release

- Recent files in the taskbar's menu (`app.addRecentDocument`), which Windows shows only for file types that the app has registered.
- Electron's fuses, so that the released program does not run as Node.js or open a debugger when it is told to.
- The release name and id ("Bloom Reader", `org.sil.bloom.reader`), and with them the file types: `.bloompub`, `.bloomd`, `.bloombundle`, `.bloomshelf`, `.bloom` and `.bloomSource`. A preview must not register them, because it would take them from BloomPUB Viewer.

- Signing. The installer is not signed, so Windows SmartScreen warns whoever runs it. electron-builder is to sign it with Azure Trusted Signing; [Where we would differ](#where-we-would-differ) says why the shared SIL action `sillsdev/codesign/trusted-signing-action` does not fit. Someone with the rights must add the secret `TRUSTED_SIGNING_CREDENTIALS` to this repository, and the job must run only on the branches that publish. Nobody has yet tried electron-builder with SIL's signing account. If it fails, the fallback is BloomPUB Viewer's way: sign afterwards, and send the user to a download page instead of updating.
- Updates, as [Updates, following lameta](#updates-following-lameta) describes. They need a `publish` setting in `electron-builder.json5` and come after signing.
- A place to publish installers, and the workflow that publishes them.
- What every target needs before release: see [android.md](android.md#before-release).
