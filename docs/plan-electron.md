# Plan: the desktop app (Electron)

Written 2026-12-22 for [BL-17544](https://issues.bloomlibrary.org/youtrack/issue/BL-17544), from this repository at `851d340`, BloomPUB Viewer 2.3.3 (`3c3a526`) and `differences.md` on the branch `BL-17544-differences-doc`, which was not merged yet. Nothing in this plan is built, and the app was not run for it.

The desktop app will eventually replace [BloomPUB Viewer](https://github.com/BloomBooks/bloompub-viewer). Its features are those of our Android app, as far as they make sense on a desktop. Windows comes first. macOS and Linux come later, and until then they get no builds and no checks.

"The existing Bloom Reader" is the old Android app. "Our Android app" is `packages/mobile`.

## Summary

- **Most of the work is already done.** The frontend, the bridge's contract and the rules for books exist. The desktop needs a backend: the same flows as `packages/mobile`, with Node and Electron in place of Expo. No native code is needed.
- **The flows move to `packages/shared` first**, with their tests. The desktop then supplies a `device` for each.
- **Books open as they do in both older apps**: double-clicking a `.bloompub` opens it at once. The plan also keeps a copy in the book list, as the existing Bloom Reader does. This is the biggest choice to confirm (decision 1).
- **Signing has to happen inside electron-builder** if the app is to update itself. BloomPUB Viewer signs its finished installer in a later step, which would break `electron-updater` (see "Signing").
- **BloomPUB Viewer users can be told about the new app without any new code in the viewer**, because every copy already checks for its latest release and links to a page on Bloom Library.
- There are 13 PRs. After the seventh, the app can read, open and download books.

## 1. Features

### What BloomPUB Viewer does

| BloomPUB Viewer 2.3.3 | On the desktop app |
| --- | --- |
| Opens a book by double-click, or by a path on the command line | **Needed.** |
| Registers `.bloompub`, `.bloomd`, `.bloom` and `.bloomSource` | **Needed** for `.bloompub` and `.bloomd`. The app adds `.bloomshelf` and `.bloombundle`, which our Android app opens. `.bloom` and `.bloomSource` are decision 2. |
| On Windows, a double-click while the viewer runs starts a second copy of it, because it has no single-instance lock | **Adapt.** The running window comes to the front and opens the book. |
| File > Open (Ctrl+O), starting in the folder of the last book opened | **Needed**, as the drawer's "Open BloomPUB file", with Ctrl+O. |
| Drag a book onto the window; only the first file counts | **Needed.** Every dropped file is added. |
| Start screen with the six most recent books | **Replaced** by the book list. The app also calls `app.addRecentDocument`, which fills Windows' own list of recent files. |
| "Get BloomPUB books on BloomLibrary.org" opens the browser | **Replaced** by Bloom Library inside the app, which the shell already has. |
| Follows links from a book to other books, found by `bookInstanceId` in the same folder | **Needed.** Our Android app does not do this (see "Bloom Player"). |
| Full screen with F11 and Esc, and Bloom Player's own full-screen button | **Needed.** The frontend now hides Bloom Player's button (`hideFullScreenButton=true`), which is right only for phones. |
| Shows Bloom Player's bar when a book opens | **Adapt.** Phones start with the bar hidden and show it on a tap. The desktop shows it from the start, so that Back is visible. |
| Remembers the window's size, position and maximized state | **Needed.** |
| Serves Andika and ABeeZee to books that ask for them | **Needed**, under the viewer's names too (see "Bloom Player"). |
| Seeks in video and audio (HTTP ranges) | **Needed.** |
| Opens links to websites in the browser | **Needed.** The shell does this already. |
| Tells the user of a new version, with a link to the download page | **Better**: the app updates itself (see "Updates"). |
| Bloom Player sends its own analytics, as `host=bloompubviewer` | **Adapt**: decision 5. |
| Settings | It has none that a user can see. It stores the recent books and the window's place. |
| Signed NSIS installer for Windows, `.deb` for Linux, on GitHub Releases | **Needed** for Windows. Linux comes later. |

### What our Android app does

| Our Android app | On the desktop app |
| --- | --- |
| Book list, shelves, thumbnails, sorting, delete, sample book, About dialogs | **Needed**, and unchanged in the frontend. |
| Long press to select | **Adapt.** A right-click selects too. A long press with the mouse already works. |
| Android's Back button | **Adapt.** Alt+Left and the mouse's Back button send `backPressed`. The shell uses the same keys in Bloom Library. |
| Reader, with its reading time and progress reports | **Needed.** |
| Orientation lock, system bars, on-screen keyboard | **Does not apply.** The contract already lets a backend ignore these requests. |
| Reopening the book after Android ended the app | **Does not apply.** `takeBookToReopen` is reused to open the file that started the app. |
| Downloads from Bloom Library, with the strip, Cancel, READ NOW and VIEW BOOKS | **Needed.** |
| Downloads that go on after the app closes | **Does not apply.** Closing the app stops its downloads, as closing a browser does. |
| Open BloomPUB file, Open BloomBundle file | **Needed.** |
| Sharing a book, or several as a bundle | **Adapt.** Windows has no share sheet that Electron can open, so Share shows a Save dialog. The user then has a file to email or put on a USB stick. |
| Share Bloom Reader app | **Leave out.** There is no APK, and a link to the download page is easy to send without help. |
| Receive books via WiFi from Bloom Editor | **Adapt**, late in the order (decision 3). |
| Receive books via USB | **Does not apply.** Bloom Editor sends over USB only to a phone. A USB stick works through Open or drag and drop. |
| Find lost books, and the `Bloom` folder | **Does not apply.** The folder is a phone's shared storage from older versions. |
| Show Books on SD Card | **Does not apply.** The user opens files on a card as on any drive. |
| Reading stats line and Stats ID dialog | **Needed** with analytics. The dialog works as it is; `deviceId.json` is not read, since there is no `Bloom` folder. |
| Location in analytics | **Leave out.** Electron's location needs a Google API key and would add a permission prompt. |
| Email error log | **Adapt.** A `mailto:` link cannot attach a file, so the app opens the email and shows the log file in its folder, ready to drag in. |
| WebView version check | **Does not apply.** Electron brings its own Chromium. |
| UI language follows the device | **Needed.** It works already, through `navigator.languages`. |

A drawer item is left out when the backend does not list its feature in `getAppVersion`, so leaving out USB, lost books, Share app and the location check takes no frontend work.

## 2. The backend

### What moves to packages/shared first

These flows take a `device` already, or nearly so. They move to `packages/shared/src/backend`, and each takes its unit tests along. `packages/mobile` keeps only the Expo devices.

| Flow | Today in `packages/mobile/src` | Work |
| --- | --- | --- |
| Add an opened file, bundles included | `storage/openFiles.ts` (`createFileOpener`) | Move. The Expo device stays behind. |
| Download service | `storage/downloads.ts` (`createDownloadService`) | Move. Tracking the event becomes part of its device. `downloadBook.ts` stays, because it is about Android's and iOS's download systems. |
| Collection: store, sync with the folder, delete | `models/BookCollection.ts` | Make it a `createBookCollection(device)` factory, then move. Today it holds module-level state and imports Expo directly. |
| Read a book: unzip, check, thumbnail, features | `storage/BookStorage.ts` | The same. This is the largest change of the group. SD card handling stays in mobile. |
| Sharing: writing the bundle, cancelling it | `storage/sharing.ts` (`createSharing`) | Move. |
| Sample book marker | `storage/sampleBooksMarker.ts` | Move. |
| Bridge handlers that any backend answers the same way | part of `api/api.ts` | Move only the ones that both use: finding a book or shelf by id, delete, share, thumbnails. |
| Analytics client, queue, events, Segment format, Stats ID | `analytics/*` except location, test mode and the devices | Move just before the desktop's analytics PR. |
| WiFi receiver | `storage/wifiReceive.ts` (`createWifiReceiver`) | Move just before the desktop's WiFi PR. Its `AppStateStatus` type becomes a plain one. |

Lost books, the `Bloom` folder, the SD card, USB, location, orientation and `reopenBook.ts` stay in `packages/mobile`.

The flows name files by percent-encoded `file://` URLs. The desktop keeps that, and its devices turn them into Windows paths with Node's `fileURLToPath`. The shared code then needs no second kind of path, and never sees a backslash.

### How the main process is built

`packages/shared/dist` cannot be loaded by Electron as it is: its imports have no file extensions, and only a bundler resolves those. So the main process and the preloads become TypeScript, bundled with `vp pack`, which vite+ brings. The bundle also holds the npm packages that the app uses, so the installer still needs no `node_modules`. Electron 45 is kept, and updated as Dependabot offers.

### Transport

- A preload for the main window exposes two functions through `contextBridge`: one posts a string to the main process, and one registers a callback for strings that come back. `packages/shared/src/bridge` gets an `electron.ts` with the page's half, and `packages/web/src/api/backend.ts` picks it when the preload's object is there.
- The main process gives `createServer` a transport over `ipcMain` and `webContents.send`. It accepts a message only from the main frame of the app's window, on the app's own origin.
- The preload runs only in the main frame, so Bloom Player's frame does not get it.
- "Get more books" now navigates to a website, and `main.mjs` works out from the URL that it means the library. It becomes a contract method, `openLibrary`, which every backend answers. `PLAN.md` asks for this.

### Serving pages and books

One scheme, `bloomreader:`, registered as standard, secure, stream and fetch-capable, has two origins, as on Android (`modules/app-origin`):

- `bloomreader://app/` serves the frontend, Bloom Player, thumbnails and fonts.
- `bloomreader://book/` serves the open book. It is a different origin, so a book's script cannot reach the book list or the bridge.

The rules are those of `AppOrigin.kt`: no path may lead out of its folder, the book's origin sends the CORS header that lets Bloom Player read it, and byte ranges are answered with 206. Electron does not handle ranges for a custom scheme; `bpubProtocolHandler.ts` in BloomPUB Viewer explains why, and its `serveFile` and `parseRangeHeader` can be taken over. Requests for other files get a 403. The `file:` protocol is no longer used.

Bloom Library's view gets a session partition of its own (`persist:library`) and a permission handler that refuses everything.

### Where books live

| What | Where on Windows |
| --- | --- |
| Books and shelves | `%LOCALAPPDATA%\<app>\Books` |
| Thumbnails | `%LOCALAPPDATA%\<app>\thumbs` |
| Collection, window position, analytics queue | JSON files in the same folder |
| The open book, unpacked; imports and downloads in progress | `%LOCALAPPDATA%\<app>\cache`, emptied at each start |

Electron's default is `%APPDATA%`, which some organizations copy across the network at each sign-in, so the app sets its `userData` folder to the local one instead. The uninstaller leaves the books.

### npm packages

| For | Use |
| --- | --- |
| Unzipping | `yauzl` 3. It is maintained, streams each entry to disk, and refuses entries that lead out of the folder. BloomPUB Viewer's `jszip` reads a whole book into memory. |
| Small stored values | `electron-store`, which BloomPUB Viewer uses too, behind the shared `KeyValueStorage` type. |
| Updates | `electron-updater`. |
| Window position | Electron's own support for it, if version 45 has any; check when building. Otherwise about 30 lines, because `electron-window-state` has had no release since 2022. |
| Bundles | Nothing new; `packages/shared/src/books/bundle.ts` reads and writes them. |
| WiFi | Nothing new; Node's `dgram` and `http`. |

### Opening files

Every route ends in the shared `createFileOpener`:

- **Dialog:** `openFileFromDevice` shows `dialog.showOpenDialog`, with a filter for the app's file types, in the folder used last.
- **Drag and drop:** the frontend catches the drop, and the preload gives the path (`webUtils.getPathForFile`). The path goes straight to the main process, so the frontend still never sees one.
- **Double-click and command line:** the path is an argument of the new process. It takes `app.requestSingleInstanceLock`. When another instance holds the lock, the new one hands over its files and quits. The files travel in the lock's `additionalData`, because Electron says that the `argv` of `second-instance` may be reordered and have additions.
- **macOS, later:** the `open-file` event, which can come before the app is ready.

What happens next follows decision 1. As recommended:

- One book opened by double-click, command line or drop is copied into the book list **and opens at once**. At a start, the book list gets it from `takeBookToReopen`, which opens it before the list has loaded. While the app runs, a new backend event says which book to open.
- A book picked with "Open BloomPUB file" does the same on the desktop. Several files, a bundle or a shelf are added and highlighted, as on Android.
- The opened file always replaces the copy in the list. On Android a newer copy stays, but someone who double-clicks a file expects to see that file. This is a new entry for `differences.md`.

### Bloom Player

The frontend's `bloomPlayerUrl` takes the parameters that differ by platform from the backend's description of itself: the desktop shows the full-screen button and the bar.

**Linked books.** When a reader follows a link to another book, Bloom Player asks for `/book/<bookInstanceId>/...` on the book's origin. The scheme handler looks for that id in the collection first, and then in the folder that the open book was copied from, which is where BloomPUB Viewer looks. This needs two new optional fields in the stored book: its `bookInstanceId` and the folder that it came from. The linked book is unpacked beside the open one. Mobile could use the same lookup later.

**Fonts.** Mobile answers eight font names, such as `Andika Bold`. According to comments in BloomPUB Viewer, current versions of Bloom also ask by file name, such as `host/fonts/Andika-Bold.woff2`, relative to the book, and for ABeeZee. In that form the book has no fallback, so a missing file changes how the book looks. The desktop must serve both forms, on both origins. **Our Android app appears to lack the second form.** I read this in the code and did not test it on a phone; it deserves a check of its own.

### Downloads

Electron's `session.on("will-download")` on the library's partition reports each download. The device gives the shared service the download's progress and end, and Cancel. The file goes to the cache folder, is checked, and then moves into the books folder. The strip already works below the library; the desktop's layout must leave the 71 pixels for it, as mobile does with `setDownloadStripShown`.

### Analytics

The desktop uses the same client, queue and events as Android, over Node's `fetch`. It sends no location and no "Install Attributed". "Pause while the app is in the background" means a minimized or hidden window, not one that lost the focus, because people read beside other windows. Until release, everything goes to the test source. What a release build sends is decision 5.

### Localization

Nothing is needed in the frontend. Text that the main process shows (the titles of dialogs, the library bar's two buttons, the update message) comes from the same message table, with the language chosen by the same `matchLocale`, as `packages/mobile/src/l10n/nativeIntl.ts` does. New strings are English until the app's Crowdin file exists.

### WiFi receive

The protocol is the one that Bloom Editor uses today: advertisements on UDP 5913, requests on UDP 5915, and the book by HTTP to port 5914. `WifiBookTransferModule.kt` is 369 lines; the Node version should be about 200. Three things differ from a phone:

- **Windows Firewall** asks the user to allow the app the first time it listens. A user without administrator rights cannot say yes, and then no books arrive. The installer cannot add a rule either, because it installs for one user without administrator rights. The dialog needs a line of help.
- **Bloom Editor on the same computer** also binds port 5913. Whether both can use it must be tried. It matters little, because the user can open the file directly.
- **The network's name** is not available from Node, so the text says "Looking for books" without it. A wired connection counts as a network too.

## 3. Packaging and release

### Signing

BloomPUB Viewer builds an unsigned installer, and then the action `sillsdev/codesign/trusted-signing-action` signs that one file with Azure Trusted Signing. For this app that has two problems:

- The signature changes the installer after electron-builder wrote its hash to `latest.yml`, so `electron-updater` would reject every update.
- electron-builder does not know that the app is signed, so it writes no publisher name into it. `electron-updater` then skips its check of the update's signature, without a warning. The installed `.exe` is also left unsigned.

electron-builder 26 can use Azure Trusted Signing itself (`win.azureSignOptions`; version 27 renames the setting). It signs the app, the uninstaller and the installer, and then writes `latest.yml`. It needs the same account and credentials as the shared action: a workflow step would decode `TRUSTED_SIGNING_CREDENTIALS` into the `AZURE_*` environment variables and the endpoint and account settings. The certificate profile's name is in the shared action.

This repository does not have that secret; it has only `EXPO_TOKEN` and `EXPO_APPLE_ID`. Someone with the rights must add it. Signing runs only in the publishing workflow, never on pull requests. The shared action offers a test certificate, which is right for the first try.

### Updates

Use `electron-updater` with GitHub Releases. It checks at start, downloads in the background and installs when the user quits, after a message such as "A new version will be installed when you close Bloom Reader". It never interrupts a book. A failed check, such as one made offline, is only logged.

- Each release needs three files: the installer, `latest.yml` and the `.blockmap`, which makes later updates smaller.
- Alpha and beta builds use electron-updater's channels.
- BloomReader-Lite is public, so the app can read its releases without a token. It has no releases yet, so the desktop's do not get mixed with another product's. If mobile later releases there too, the desktop needs a repository of its own for its installers, because the updater takes the newest release.

### Installer

Keep NSIS through electron-builder, for x64, installed for one user without administrator rights, as BloomPUB Viewer is. The shell's installer now asks for a folder; `oneClick: true` matches the viewer and makes updates silent.

**File types** need care, because of how electron-builder's installer registers them:

- It uses the association's `name` as the registry key, and uninstalling deletes that key. BloomPUB Viewer's key is "BloomPUB File". The new app must use another name, such as "Bloom Reader Book"; otherwise, uninstalling the viewer would break double-click for the new app.
- Uninstalling does not give the file type back to the app that had it before. A tester who removed a preview build would lose double-click in BloomPUB Viewer. **So preview builds register no file types**; testers use Open or drag and drop.

### Moving BloomPUB Viewer users over

Every BloomPUB Viewer asks GitHub for its latest release when it starts. If that is newer, it shows a message whose click opens https://bloomlibrary.org/bloompub-viewer. The download button on that page offers the first `.exe` of the same latest release. So the move can be:

1. Release the desktop app under its final name, with file types, and let it run beside BloomPUB Viewer for a while. The installer takes over double-click; Windows may still ask the user which app to use.
2. Change the page on Bloom Library to present the new app. That page and its button are in `BloomLibrary2`.
3. Publish a last BloomPUB Viewer release, 3.0.0, whose Windows file is the new app's installer. Every viewer then tells its user about it, with no code change.
4. Archive the BloomPUB Viewer repository after macOS and Linux are settled. Its Linux users keep 2.3.3 until this app has a `.deb`, so step 3 must keep a `.deb` in the release for the Linux button.

The viewer has no books of its own to bring over, only a list of six recent paths, and the plan ignores it. The new app does not uninstall the viewer. The scale is modest: the last five Windows releases before 2.3.3 were downloaded between 22 and 181 times each.

Bloom Player shows the host's name when a book needs a newer app. The desktop sends `host=bloomreader`, so it already says "Bloom Reader". Text elsewhere that names BloomPUB Viewer, such as Bloom Library's "Download BloomPUB for Bloom Reader or BloomPub Viewer", changes at step 2.

## 4. Testing

- **Unit tests** (`vp run test`): the shared flows keep their tests, which move with them. Each desktop device gets tests against a real temporary folder, because Node makes that easy: unzip, thumbnails, a changed file, a name with `%`, `#` or non-Latin letters. The scheme handler's routes and ranges are tested as `AppOriginTest.kt` does. The WiFi receiver is tested over the loopback address.
- **End-to-end tests** use Playwright's Electron driver. Playwright still calls it experimental, but it supports Electron 32 and later. It runs the packaged app, and it can replace `dialog.showOpenDialog` in the main process, so the file dialogs can be tested.
- **The smoke test** becomes the first Playwright test. Its harness then leaves the installer, which `PLAN.md` requires before signing. All its checks are kept.
- **Flows to cover:** first start with the sample book; open and read; open by command line, and by a second start while the app runs; open by dialog; a file that is not a book; download from Bloom Library, cancel, READ NOW; delete; shelves; save a bundle and open it again; a linked book; a video that seeks; UI in another language. A test of "Get more books" that needs the real site stays apart from the rest, so that an outage there does not block pull requests.
- **Data:** each run gets a new data folder through a switch that works only with `--automation`. The single-instance lock belongs to the data folder, so a test run never talks to a developer's open app.
- **Where the window goes:** the tests pass `--automation --dont-disturb`, and local runs set `BLOOM_AUTOMATION_MONITOR=1`. `src/windowPlacement.mjs` does this already. The app's restored window position must give way to it.
- **Updates** are tested by hand once per change to the setup: install version N from a test release and see it become N+1.
- **CI:** the Windows Build workflow runs all of this on pull requests, as it runs the smoke test now.

## 5. The PRs, in order

Each PR is stacked on the one before it and brings its own tests. S is up to about 300 changed lines, M up to about 900 and L more, tests included. Moved lines are counted apart, because they are quick to review.

| # | PR | Size | What works after it |
| --- | --- | --- | --- |
| 1 | Playwright replaces the smoke test's harness; data folder switch | S | The same checks, and no test code in the installer |
| 2 | Storage flows move to `packages/shared/src/backend`: file opener, downloads, collection, book storage, sharing | L (about 1,200 lines and their 1,800 lines of tests move; about 500 change) | Our Android and iOS apps, unchanged. Needs the Maestro scripts on Android |
| 3 | Main process in TypeScript, bundled; `bloomreader:` scheme; transport; `openLibrary`; library's own session | M | The frontend talks to a real backend; the drawer shows the version |
| 4 | Books: folders, unzip, thumbnails, sample book, delete, shelves, window position | M | The book list |
| 5 | Reader: book origin, ranges, fonts, full screen, keys, player parameters | M | Reading a book |
| 6 | Opening files: dialog, Ctrl+O, drag and drop, command line, second instance | M | What most BloomPUB Viewer users do |
| 7 | Downloads from Bloom Library, with the strip | M | **An app worth giving to testers** |
| 8 | Linked books | S | Nothing from BloomPUB Viewer's reader is missing |
| 9 | Save a book or bundle; right-click to select; email the error log | S | |
| 10 | Analytics: shared code moves, desktop device, stats line, Stats ID | M (about 650 lines move) | |
| 11 | Signing, publishing workflow, `electron-updater` | M | Testers get updates by themselves |
| 12 | WiFi receive | M | |
| 13 | Release: name, id, file types, icon, production Bloom Library, page on Bloom Library | S here, S in BloomLibrary2 | BloomPUB Viewer can be retired |

PR 11 depends on no feature, only on the secret. If testers should get signed builds early, it can come straight after PR 7.

Before a public release, some items in `PLAN.md` still apply to the desktop: the right-to-left layout for Dari and Pashto, the Crowdin file, the release notes and bloom-player 2.23.0.

## 6. Risks to check early

- **PR 3:** `vp pack` with Electron's main process and a sandboxed CommonJS preload. If it does not fit, esbuild or vite's own library mode does the same job.
- **PR 5:** Bloom Player in one origin reading a book from another, both on a custom scheme. Android does this over `https`. If Electron needs its `corsEnabled` privilege for it, the scheme registers that too.
- **PR 11:** Azure signing from electron-builder with the shared SIL account. Until it has been tried, updates are not certain. If it fails, the fallback is BloomPUB Viewer's way: sign afterwards, and send users to the download page.

## 7. Decisions to confirm

1. **What does double-clicking a book do?**
   - **Recommended:** copy it into the book list and open it at once. The existing Bloom Reader does this, and the user keeps the book when the file is on a USB stick. It takes disk space twice, and people who check their own books collect copies in the list.
   - Alternative: open it where it lies and add nothing, as BloomPUB Viewer does. The drawer's Open would still add books. This costs about the same to build.
2. **Should the app open `.bloom` and `.bloomSource` files?** BloomPUB Viewer has since April 2024. **Recommended:** yes, open them without adding them to the list, because they are sources for Bloom Editor rather than books to keep. If nobody uses this, leaving it out is simpler.
3. **Is WiFi receive wanted on the desktop?** **Recommended:** keep it, but late, as PR 12. Windows Firewall will get in the way for users without administrator rights, and a file on a USB stick or a shared folder does the same job. Dropping it saves one medium PR.
4. **May the app update itself?** **Recommended:** yes, installing when the user quits. The alternative is BloomPUB Viewer's message with a link, which is simpler and leaves people on old versions. Someone must also add `TRUSTED_SIGNING_CREDENTIALS` to this repository.
5. **How should desktop reading be counted?** Bloom Library's statistics page now shows a count of BloomPUB Viewer users, from `host=bloompubviewer`. **Recommended:** send the same events as our Android app to the same Segment sources, so that desktop reading counts as Bloom Reader's; the app's id and operating system tell it apart. The BloomPUB Viewer count would then fall as people move. If you want desktop reading counted separately, the statistics need a change before release.
6. **What are the desktop app's name and id?** **Recommended:** "Bloom Reader" with `org.sil.bloom.reader`, as on phones, and not BloomPUB Viewer's id. With the viewer's id, the new installer would replace the viewer in place, but the two could not be tried side by side. Previews stay "BR Preview".
7. **When is BloomPUB Viewer retired on Linux?** **Recommended:** it stays at 2.3.3 until this app has a Linux build. The alternative is to do Linux straight after Windows, since the viewer's `.deb` settings can be copied.
