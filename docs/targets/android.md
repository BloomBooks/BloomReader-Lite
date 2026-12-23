# Android

This file is the record of the Android app: what is built, how it differs from the existing Bloom Reader, what nobody has run yet, and what is left to do. A PR that changes a feature updates this file. "The existing Bloom Reader" is the Android app that this app is to replace (https://github.com/BloomBooks/BloomReader); "Android" here means only the platform.

Android comes first: it is brought close to feature complete, which means matching the existing Bloom Reader, before the work on [iOS](ios.md) and then [Electron on Windows](electron.md). [PLAN.md](../../PLAN.md) has the order, and [decisions.md](../decisions.md) has the decisions, made and pending.

Work that every target needs, such as localization and the rules for beta and release builds, is listed here, because Android needs it first.

## Feature status

The table describes master on 2026-12-22, after [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76) and [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77). "Done" means that the feature matches the existing Bloom Reader, except where "How this app differs from the existing Bloom Reader" below has a row about it.

| Feature | Status | What is missing, or worth knowing |
|---|---|---|
| Book list, thumbnails, sorting, sample book | Done | |
| Shelves | Done | |
| Selecting and deleting books | Done | |
| Navigation drawer and About dialogs | Partial | The Release Notes are still the existing Bloom Reader's. |
| Reading a book | Done | |
| Orientation while reading | Done | The app turns with the device, and a book that cannot rotate is locked to its own orientation. |
| System bars | Done | On Android 9 and 10, a book goes under a camera cutout. |
| Opening the same book again after Android ended the app | Done | The book opens at its first page. Bloom Library does not open again. |
| Bloom Library in the app | Partial | Every build opens the alpha site. A link to another site stays in the app, unless Bloom Library marks it `external=true`, which opens it in the browser. |
| Downloads, also in the background | Done | Android's DownloadManager runs them, so they go on when the app is swiped away. |
| Opening files that other apps send, and Bloom bundles | Done | An opened file always replaces the list's copy of the book. |
| Receiving books over WiFi from Bloom Editor | Done | |
| Receiving books over USB, the `Bloom` folder, and finding lost books | Done | The app uses the storage permission on Android 10 and earlier, and the folder picker from Android 11. |
| Books on an SD card | Done | Books in `BloomExternal` are read in place, but each is unzipped into a temporary folder to be read. |
| Sharing books | Done | |
| Sharing the app itself | Partial | On a preview copy that came from Google Play, sharing the APK fails, because the app is then in several parts; Andrew accepts this for now. The link works, and gives the existing Bloom Reader's page until the preview has a public one. |
| Analytics, location and the Stats ID | Done | Every build sends to the test source until this app replaces the existing Bloom Reader. |
| Error log that the user can email | Done | |
| The app's own origin, so that a script in a book's HTML or in a widget cannot reach the book list or the bridge | Done | A Kotlin module (`packages/mobile/modules/app-origin`) answers the requests. Bloom Player's page, which is on the app's origin and takes in the book's HTML, runs script files but no script written in the HTML. Known hole: the `.js` file that a book brings for an activity of its own runs there, so it can reach both (see [decisions.md](../decisions.md#architecture-and-tooling)). |
| UI in the device's language | Partial | The few strings that only this app has are in English only. |
| Right-to-left layout for Dari and Pashto | Deferred | Until before release. |
| Translations of the app's name | Deferred | Until before release, with the real name. |
| Moving the books and the analytics state that the existing Bloom Reader holds on a phone into this app | Deferred | Until this app is about to replace it. One native step at the first start after the upgrade will do both. |
| Updates over the air | Not built | `expo-updates` is configured, but the app does not check for updates. Andrew postponed the feature on 2026-12-23. A build's runtime version is a fingerprint of its native code, so a later update could reach only the builds that it fits. |
| Crash reports of the app's own | Deferred | Google Play reports crashes. |

## How this app differs from the existing Bloom Reader

"The existing Bloom Reader" is the Android app that this app is to replace (https://github.com/BloomBooks/BloomReader). This file lists every known difference between the two, grouped by area, with the decision made about each. The documents in [android-reference](../android-reference/README.md) describe what the existing Bloom Reader does; the README's comparison tables there say, feature by feature, what this app does, and its "Deliberate differences" give the detail of each difference that this app keeps.

The tables describe master after [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76) and [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77). A row that names a PR without saying "open" describes merged code.

### What each decision means

- **Matched**: this app now does what the existing Bloom Reader does. The row stays so that nobody brings the difference back by accident.
- **Kept**: this app keeps its own behavior, for the reason given:
  - *better*: the difference serves users or the team better;
  - *convenience*: matching would cost more than the difference is worth;
  - *simplicity*: the difference makes the code simpler and loses nothing that users notice;
  - *no real choice*: Android, iOS, Google Play or a library leaves no practical way to match.
- **Postponed**: decided later, either *before release* or once it *needs research*.
- **Open**: no decision is recorded yet. An agent chose the behavior when it built the feature, and the developer has not ruled on it.

When this app is made to differ from the existing Bloom Reader on purpose, add a row here, and give the detail under "Deliberate differences" in [android-reference/README.md](../android-reference/README.md). When a gap closes, change the row's decision to Matched.

### Book list

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Reads the books folders at every load; there is no stored list. | Stores the list, and at each start makes it agree with the books folders. The stored list has no format version yet; it gets one when its shape first changes. | Kept: simplicity and speed; the list shows at once. | [PR 50](https://github.com/BloomBooks/BloomReader-Lite/pull/50), [PR 63](https://github.com/BloomBooks/BloomReader-Lite/pull/63); `packages/shared/src/books/storedCollection.ts` |
| Books with the same name are ordered by path. | The same. | Matched. | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `collectionForFrontend` |
| A shelf and a book of the same name are ordered by path. | The shelf comes first. | Kept (decided 2026-12-23). | `packages/shared/src/models/BookOrShelf.ts` |
| A book whose `meta.json` is missing or unreadable is listed, named by its file. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| A book with no thumbnail shows the Bloom icon outline. | Shows the Material icon `LocalFloristOutlined` in the same colour. | Kept: simplicity; this project adds no image files for icons, and the repository has no SVG of the Bloom icon. | [PR 51](https://github.com/BloomBooks/BloomReader-Lite/pull/51); `BookListItem.tsx` |
| "Get more books" has a 1dp `#D65649` border with a 7dp radius. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| The status bar is `#4E4E4E`, like the app bar. | The same on Android. | Matched. | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77); `SystemBarsLayout.tsx` |
| The sample book is copied in again after every update to a higher version code, so a user who deleted it gets it back with each update. | Copied in on the first start, and again only when the sample book itself has changed (the hash of the bundled file), whether by a store update or over the air. | Kept: better; a user who deleted it keeps it deleted. | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `packages/mobile/src/storage/SampleBooks.ts` |
| Deleting a book leaves its cached thumbnail. | Also deletes the thumbnail and the unpacked copy of the book opened last. | Kept: better; nothing uses them once the book is gone. | [PR 50](https://github.com/BloomBooks/BloomReader-Lite/pull/50) |

### Selection and delete

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Selection ends through Back, the close control or removing the last item. | The same; a tap outside the rows no longer ends it. | Matched. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70) |
| Dialog buttons are not forced to capitals. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| A long press lasts the system's long-press time (400 ms from Android 12, and a user's accessibility setting can change it). | 500 ms. | Kept: no real choice; a page in a WebView cannot read the system's setting. | [PR 50](https://github.com/BloomBooks/BloomReader-Lite/pull/50) |

### Shelves

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Going back to a parent shelf keeps its scroll position. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| The shelf app bar's text colour comes from an integer rule that makes light grey shelves white. | The same rule. | Matched. | [PR 55](https://github.com/BloomBooks/BloomReader-Lite/pull/55) |

### Navigation drawer

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| The header shows the version with `-alpha` in alpha builds. | The version from `app.config.js`, without the suffix. | Kept: simplicity. | [PR 53](https://github.com/BloomBooks/BloomReader-Lite/pull/53) |
| Every item works, on the one platform it runs on. | An item whose feature the backend lacks is left out (iOS has no WiFi, USB, Find lost books, Share app or reading-stats lines); an item whose feature is not built yet is shown disabled. | Kept: better than items that do nothing. | [PR 53](https://github.com/BloomBooks/BloomReader-Lite/pull/53), [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69), [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70); `NavigationDrawer.tsx` |
| About Bloom Reader credits the libraries that it uses; Release Notes are its history. | About Bloom Reader names this repository and leaves out credits for parts that it does not use; Release Notes are still the existing Bloom Reader's history. | Postponed to before release: write this app's own Release Notes. | [PR 53](https://github.com/BloomBooks/BloomReader-Lite/pull/53); `packages/web/src/about` |
| No error log. | "Email error log" sends the app's error log to issues@bloomlibrary.org. | Kept: better; the team cannot otherwise hear of caught JavaScript errors. | [PR 61](https://github.com/BloomBooks/BloomReader-Lite/pull/61) |
| The drawer stays open after its bloomlibrary.org link opens the browser. | The link closes the drawer, as every item does. | Kept: better, decided by Andrew; the user who comes back from the browser finds the book list, not the drawer over it. | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77); `DrawerHeader.tsx` |
| The reading-stats line polls every second. | Tries again every 5 seconds while the drawer is open and the service cannot be reached. | Kept: simplicity; this app's queue always knows whether events wait. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60) |
| "Check Location Analytics" in alpha and debug builds; its alert's OK is on the left. | The same item in the builds that send to the test source, which until this app replaces the existing Bloom Reader is every build; OK is on the right. | Matched; the button's side is kept, no real choice: React Native's alert puts a single button on the right. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69), [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70) |

### Reader

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| The reader is a screen of its own. | Bloom Player shows in a frame over the book list, which stays loaded. | Kept: better; the list keeps its place and never reloads. | [PR 68](https://github.com/BloomBooks/BloomReader-Lite/pull/68); `ReaderFrame.tsx` |
| Quiz answers and other page data are not kept; each opening starts empty. | The same. | Matched. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70) |
| Rotates, and locks the orientation for books that ask (`reportBookProperties`). | The same. On iOS a portrait book does not turn upside down, and an iPad may ignore the lock. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69), [PR 84](https://github.com/BloomBooks/BloomReader-Lite/pull/84); `packages/mobile/src/reader/readerScreen.ts` |
| `showNavBar` and `hideNavBar` switch the system bars; the status bar is hidden while reading, and the book gets its area, below any camera cutout. | The same on Android; Android 9 and 10 do not tell the app a cutout from the status bar, so the book goes under the cutout there. | Kept on Android 9 and 10, for simplicity (decided 2026-12-22); matched on later versions. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69), [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77) |
| Narration pauses in `onPause`, also for split screen and a dialog over the app. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| After Android ends the app's process, the reader is recreated and opens the book at its first page; it saves no page. | The same: the open book opens again at its first page, over the shelves that were open. | Matched. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70), [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `packages/mobile/src/reader/reopenBook.ts` |
| After Android ends the app's process, a Bloom Library screen that was open comes back, with its history. | The user comes back to the book list. | Kept: convenience; Bloom Library lies over the list in the same screen, so restoring it means keeping its history outside the process, which is not easy. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70) |
| A book that cannot be opened leaves an empty reader. | Says "Unable to open book" and stays on the book list. | Kept: better. | [PR 52](https://github.com/BloomBooks/BloomReader-Lite/pull/52) |
| Writes the console errors of Bloom Player to the system log from the moment its page loads. | Logs Bloom Player's console errors from when its page has loaded; Bloom Library's are not logged. | Kept: no real choice; the book list reaches the frame's console only then, and the app injects nothing into a remote page. | [PR 61](https://github.com/BloomBooks/BloomReader-Lite/pull/61), [PR 68](https://github.com/BloomBooks/BloomReader-Lite/pull/68) |
| A toast for a console error from a book's activity. | The same message on Android, in the snackbar. Not on iOS, where react-native-webview reaches only the main frame. | Matched on Android; iOS postponed (needs a native change; [ios.md](ios.md)). | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `modules/app-origin` |
| A separate screen, so TalkBack and a keyboard cannot reach the book list under a book or under the download bar. | The list is `aria-hidden` under a book, but its controls stay in a hardware keyboard's Tab order; while a download runs, TalkBack can reach the covered rows. | Kept: as is, unless a later change makes fixing it simpler. | [PR 49](https://github.com/BloomBooks/BloomReader-Lite/pull/49), [PR 68](https://github.com/BloomBooks/BloomReader-Lite/pull/68) |

### Bloom Library and downloads

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Bloom Library is a screen of its own. | Bloom Library opens in its own WebView over the book list, which stays loaded; the download strip shows below the library. | Kept: better; the list keeps its download strip and highlight. | [PR 49](https://github.com/BloomBooks/BloomReader-Lite/pull/49) |
| The library screen's title follows the page. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| Beta and release builds use bloomlibrary.org; alpha and debug builds use alpha.bloomlibrary.org. | Every build uses alpha.bloomlibrary.org. | Postponed to before release (see "Before release"). | `packages/shared/src/constants/libraryUrl.ts` |
| When Bloom Library cannot be loaded, the WebView shows its own "Webpage not available" page, with the technical error. | Says "Bloom Library could not be opened. Please connect to the internet and try again.", under the same bar, whose Back works. | Kept (decided 2026-12-22). | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77); `NativeScreens.tsx` |
| A download runs in Android's DownloadManager and goes on after the app stops. | The same, through react-native-blob-util: the DownloadManager on Android, a background URLSession on iOS. | Matched. | [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71); `packages/mobile/src/storage/downloadBook.ts` |
| The download's notification is titled "Downloading <name>", and its description is the Bloom Library page; the request carries no cookies. | Titled with the book's file name, such as `Spider.bloompub`, with no description; the request carries the WebView's cookies for the book's host, which Bloom Library's books do not need. | Kept: convenience; the library has no title option, so matching needs a change to it or native code of our own. | [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71) |
| Looks for finished downloads each time its book list or library screen comes back to the front. | Looks once per start; while the app runs it follows its own downloads to their end. | Kept: simplicity; nothing is missed. | [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71) |
| A download that failed while the app was away is ignored. | Shows "A problem occurred while downloading that book." once the app is in front; the app keeps the message on disk until then, as it does for a download that is complete. | Kept: better, and it was simple. | [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71), [PR 84](https://github.com/BloomBooks/BloomReader-Lite/pull/84) |
| On iOS: no app. | A user who force-quits the app from the app switcher cancels its downloads. | Kept: no real choice; an iOS rule. | [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71) |
| A download that fails says nothing. | Shows "A problem occurred while downloading that book." in the download strip, and leaves no file. | Kept: better; otherwise the progress bar vanishes with no reason given. | [PR 49](https://github.com/BloomBooks/BloomReader-Lite/pull/49) |
| Saves a download under its decoded file name. | The same; a name that holds `%` or `#` is not refused. | Matched; keeping such names is kept, simplicity. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| Saves every download as `<name>.bloompub`, so a shelf from Bloom Library is not a shelf. | A `.bloomshelf` download is saved and listed as a shelf. | Kept: better; the card asked for downloaded shelves. | [PR 55](https://github.com/BloomBooks/BloomReader-Lite/pull/55) |
| Moves a downloaded file into place without a check. | Checks it first, so a broken download leaves the earlier copy as it was. | Kept: better. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| "Book download is complete" with READ NOW; "Book downloads are complete" with VIEW BOOKS. | The same bar, in the download strip. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `DownloadBar.tsx` |
| READ NOW opens the reader over the library, so Back returns to the library. | READ NOW leaves Bloom Library and opens the book over the book list, so Back goes to the book list. | Kept: no real choice; Bloom Player shows in a frame of the book list, which the library covers. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| A download that ends while a book is open is announced with a sound, a toast and a highlight. | The same. | Matched. | [PR 68](https://github.com/BloomBooks/BloomReader-Lite/pull/68), [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |

### Messages

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Android toasts, drawn over whatever screen is in front. | A 2-second snackbar at the bottom of the book list, on every platform; a download's messages show in the download strip; the message for a book found in the `Bloom` folder waits until the list shows. | Kept: better; iOS, the web and the desktop have no system toasts, and one look serves every platform. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `UserMessages.tsx` |
| A "Failed to import book." dialog for a book sent from another app, toasts for other failures, and an "Adding…" toast for each entry of a bundle. | A dialog with OK for every file that cannot be added; no "Adding…" toasts. | Kept: better; the user must act on the failure. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |

### Opening files that other apps send, and bundles

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Opens a single book that another app sends. | Highlights it in the list with a download's sound and message. | Kept: better; the card asked for the highlight. | [PR 57](https://github.com/BloomBooks/BloomReader-Lite/pull/57) |
| A sent file replaces a same-named file unless the sent file is the newer one: its comment says that a newer copy stays, but its code compares the other way round. Then nothing opens. | A file that the user opens always replaces the list's copy, whatever the date of either. | Kept (decided 2026-12-23): better; it is the file that the user asked to see. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69), [PR 86](https://github.com/BloomBooks/BloomReader-Lite/pull/86); `packages/shared/src/backend/openFiles.ts` |
| `FixDuplicate` merges `Book (1).bloompub` into `Book.bloompub` when both are the same book. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| A file sent after Android ended the app in the background is added. | The same. | Matched. | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77); `plugins/withActivityStart.js`, `sentFiles.ts` |
| Has no `.bloomshelf` intent patterns, so ignores a shelf sent by name; copies a `.bloombundle.enc` without unpacking it. | Adds a sent `.bloomshelf`; unpacks `.bloombundle.enc`. | Kept: better; a shelf or an encoded bundle that is sent is added rather than ignored. | [PR 57](https://github.com/BloomBooks/BloomReader-Lite/pull/57); `app.config.js` |
| A bad bundle entry is renamed `-BAD`, and the good books are added. | The same, one entry at a time, so an entry cut off under the name of an earlier entry keeps the earlier one. | Matched. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70), [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `packages/shared/src/books/bundle.ts` |
| Writes each entry of a bundle straight over the book of the same name, so a bundle that is cut off can lose a book that was on the phone. | Puts an entry in the books folder only once it is whole and can be read, so the entry that a bundle was cut off in replaces nothing. | Kept (decided 2026-12-23): better; no book is lost. | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `packages/shared/src/backend/openFiles.ts` |
| Does not add the file that started the app again when Android recreates the activity. | The same. | Matched. | [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76); `packages/mobile/src/host/sentFiles.ts` |
| Applies `FixDuplicate` only to a single book, so a bundle that holds `Book (1).bloompub` beside `Book.bloompub` with the same `bookInstanceId` leaves both. | Applies it to a bundle's books too, whichever of the two comes first in the bundle: the later download stays. | Kept: better; a bundle does not list the same book twice. | [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75) |
| Checks a book's zip by the size of each file in it, so a book with a changed byte is listed. | Compares each file's checksum too, and refuses the book. | Kept: better; unzipping such a book to open it fails. | [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76) |
| Renames only books `-BAD`, so an unreadable shelf is tried again at every start. | Renames unreadable shelves `-BAD` too. | Kept: better; the existing Bloom Reader probably missed it. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70) |
| Writes each bundle entry under its full path. | Saves each entry by its own name, without a folder, and skips entries that are not books or shelves. | Kept: better; a bundle cannot write outside the books folder. | [PR 57](https://github.com/BloomBooks/BloomReader-Lite/pull/57) |
| Unzips each sent book once. | Copies a bundle into the cache before unpacking it. | Kept: simplicity. | [PR 57](https://github.com/BloomBooks/BloomReader-Lite/pull/57) |

### Receiving books over WiFi

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Saves a WiFi book without a check, and adds the books when the screen closes. | Checks and adds each book as it arrives; an unreadable one counts as failed. | Kept: better. | [PR 58](https://github.com/BloomBooks/BloomReader-Lite/pull/58) |
| Writes the book to whatever path the request names. | Writes only plain file names, in a folder of its own. | Kept: better; a security fix, and Bloom Editor sends only a file name. | [PR 58](https://github.com/BloomBooks/BloomReader-Lite/pull/58) |
| A `protocolVersion` that is not a number stops the listener. | Such an advertisement is ignored. | Kept: better. | [PR 58](https://github.com/BloomBooks/BloomReader-Lite/pull/58) |
| Sends no phone name when Android has no `device_name`. | Falls back to the phone's model. | Kept: better. | [PR 58](https://github.com/BloomBooks/BloomReader-Lite/pull/58) |
| Names the WiFi network, because it holds the location permission. | The same, once the user allows location as the app starts. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| Does not handle a book still arriving when the screen closes. | Closing the screen, or the app going to the background, stops receiving, so such a book fails. | Kept: as in the existing Bloom Reader, which does not handle it either. | [PR 58](https://github.com/BloomBooks/BloomReader-Lite/pull/58) |
| Only OK closes the WiFi screen. | A tap outside the dialog closes it, as OK does. | Kept: convenience; MUI dialogs close on such a tap. | [PR 58](https://github.com/BloomBooks/BloomReader-Lite/pull/58) |
| The screen shows the picture `get_book_from_wifi.png`. | Four Material icons, with the same description for screen readers. | Kept: simplicity; this project adds no image files for icons. | [PR 58](https://github.com/BloomBooks/BloomReader-Lite/pull/58) |

### The `Bloom` folder, USB, lost books and the SD card

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Asks for the storage permission on Android 10 and earlier, and uses the folder picker from Android 11. | The same for the `Bloom` folder. | Matched. | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `packages/mobile/src/storage/bloomFolder.ts`, `plugins/withLegacyStorage.js` |
| Whatever folder the user picks, searches only the `Bloom` folder (`MainActivity.completeSAFMoveOrCopyWithPermission` uses `getBloomDirectoryTreeUri`). | "Find lost books" searches the folder the user picks, so it reaches a USB drive or an SD card. | Kept: better; it searches where the user chose. | [PR 62](https://github.com/BloomBooks/BloomReader-Lite/pull/62); `packages/mobile/src/storage/lostBooks.ts` |
| A "Check for Lost Books" row comes before all books, at the top level only, while the `Bloom` folder exists and the app may not read it. When "Show Books on SD Card" shows too, the two are sorted by their translated names. | The same row, always before "Show Books on SD Card". | Kept (decided 2026-12-23): simplicity; only the order of the two rows can differ. | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `LostBooksRow.tsx` |
| Release builds delete each book they copy in from the `Bloom` folder. | No build deletes them until this app has the existing Bloom Reader's id; from then on, release builds do. A file that Bloom Editor replaces while it is being added is added again at once; one that cannot be read yet stays in the folder for a later search. | Kept until release (decided 2026-12-23): the existing Bloom Reader on the same phone still finds the books. The rule for a replaced file is kept, better: the app does not lose a version that it has not added. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69), [PR 86](https://github.com/BloomBooks/BloomReader-Lite/pull/86), [PR 88](https://github.com/BloomBooks/BloomReader-Lite/pull/88); `packages/mobile/src/util/appIdentity.ts` |
| Checks `Bloom/something.modified` every second while the book list shows. | The same, while the app is in front and the book list shows uncovered; without access to the folder, neither app looks. | Matched. | [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75), [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76); `watchUsb` in `packages/mobile/src/storage/lostBooks.ts` |
| When `something.modified` changes, adds only the most recently changed file, so of two books copied within one second it adds one until the app next comes to the front. | Adds every book and shelf in the `Bloom` folder that the books folder lacks or has older, as the check at start does, and highlights the newest. | Kept: simplicity; one rule for both checks, and no book is missed. | [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75) |
| "Show Books on SD Card" reads books in place from `BloomExternal`, through the storage permission before Android 11. | Reads them in place too, through the folder picker on every Android version. | Matched, except the permission, which is kept: the Storage Access Framework works on every version. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `packages/mobile/src/storage/sdCard.ts` |
| Reads the Stats ID's `deviceId.json` from the `Bloom` folder and from its own books folder, and sends one read as the drawer opens only at the next start. | Reads it only from the `Bloom` folder, and sends it at once wherever it was read. | Kept: simplicity; this app never moved the file into its own folder. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `packages/mobile/src/analytics/statsId.ts` |
| Its books in its private folder (`<filesDir>/books`) are its own. | This app cannot read them while its id differs from the existing Bloom Reader's, because Android lets no other app read that folder. As an upgrade, with the same id and signing key, it will read them. | Postponed to before release: a native step at the first start after the upgrade will move the books and the analytics state (decided 2026-12-23). | [PR 62](https://github.com/BloomBooks/BloomReader-Lite/pull/62); "Release" |

### Sharing

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Shares any selected book, one read in place on an SD card too. | The same; it copies a book from the card first, because expo-sharing takes only the app's own files. | Matched. | [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76) |
| The share sheet's title for one book uses its file name. | Uses its title. | Kept: simplicity; the frontend knows a book by its title, and Android 10 and later show no title. | [PR 59](https://github.com/BloomBooks/BloomReader-Lite/pull/59) |
| Deletes temporary share files when a list screen resumes and they are a day old. | Deletes them at the next start. | Kept: simplicity. | [PR 59](https://github.com/BloomBooks/BloomReader-Lite/pull/59) |
| Shares the APK from any install. | An install from Google Play is split into several APKs, so sharing the APK there fails with "Failed to share app file."; the store link works. | Kept for the preview, for now (decided 2026-12-23): convenience. When this app replaces the existing Bloom Reader it is published as one APK, as that app is, and the difference ends. | [PR 59](https://github.com/BloomBooks/BloomReader-Lite/pull/59); [decisions.md](../decisions.md#app-sharing) |
| The share dialogs show the PNG pictures `share_apk` and `share_books`. | Material icons. | Kept: simplicity; this project adds no image files for icons. | [PR 59](https://github.com/BloomBooks/BloomReader-Lite/pull/59) |
| Bundles books under their own names. | Two books whose names differ only in the case of `.bloompub` go into a bundle as `Moon.bloomd` and `Moon (2).bloomd`, so a receiver that has another `Moon (2).bloompub` loses it. | Matched: a bundle's numbered name takes the place of the book with the same `bookInstanceId`, as `FixDuplicate` does, and goes back to its own name when the book of that name is another book. An unrelated `Moon (2).bloompub` on the receiving phone is still replaced, as in the existing Bloom Reader. | [PR 59](https://github.com/BloomBooks/BloomReader-Lite/pull/59), [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75) |

### Analytics

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Segment's Android library. | Its own client and queue in Segment's message format, keeping the library's limit of 1000 events. | Kept (decided 2026-12-23): better; one TypeScript implementation serves every target and the app controls the offline queue, while the library drops events after 12 hours offline and cannot follow the rule for "Application Updated" below. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60), [PR 65](https://github.com/BloomBooks/BloomReader-Lite/pull/65); `packages/mobile/src/analytics` |
| Segment's library keeps a queue per write key, so events queued by one channel are lost after an update to another. | One queue; such events go to the new channel's source. | Kept: simplicity. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60) |
| Event context carries a device id, the network and the carrier. | None of those; an anonymous id per installation. | Kept (decided 2026-12-23): better; no report reads them. No device id, for good; the network and the carrier only if a report needs them. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60); `appAnalytics.ts` |
| Events name Segment's library, `analytics-android` 4.11.3, as their sender (`context.library`). | They name this app and its version. | Kept (decided 2026-12-23): better; it is the true sender, and no report reads the field. | [PR 86](https://github.com/BloomBooks/BloomReader-Lite/pull/86); `appAnalytics.ts` |
| Release builds send to the production source, and alpha and debug builds to the test source. | Every build sends to the test source until this app has the existing Bloom Reader's id; from then on, the same as there, and beta builds to the beta source. | Kept until release (decided 2026-12-23): better; testers do not count in the published statistics. | [PR 86](https://github.com/BloomBooks/BloomReader-Lite/pull/86); `segment.ts` |
| "Application Opened" and "Application Backgrounded" follow whether the app is on the screen, so a dialog of Android's over it sends neither. | The same. | Matched. | [PR 86](https://github.com/BloomBooks/BloomReader-Lite/pull/86); `AppVisibility.kt` in `modules/bloom-reader-android` |
| Location, the Stats ID, and the identify and group calls. | The same on Android. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| Keeps the location current through Android's location manager. | Through expo-location, which needs Google Play services. | Kept: simplicity; Expo modules before native code. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `location.ts` |
| "Using Test Analytics" toast, the `UseTestAnalytics` file and the Firebase Test Lab opt-out. | The same. | Matched. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70); `testMode.ts` |
| "Application Updated" when the build number changes. | When the version or the build number changes. | Kept: better; it also covers an update over the air. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60) |
| Saves the reading report only when Bloom Player sends one. | Also saves it, with its reading time, when the app goes to the background. | Kept: better; a book that never closed still has its time read. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60) |

### Start-up, the WebView and serving

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Checks the WebView version as each book opens. | Checks once, at start, in a hidden WebView. | Kept: simplicity; on the same WebView the answer cannot differ. | [PR 52](https://github.com/BloomBooks/BloomReader-Lite/pull/52), [PR 67](https://github.com/BloomBooks/BloomReader-Lite/pull/67) |
| The minimum WebView is Chrome 54. | The same. | Matched. | [PR 54](https://github.com/BloomBooks/BloomReader-Lite/pull/54) |
| The WebView warning shows "Android System WebView" as a blue link, in the device's languages. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `NativeScreens.tsx` |
| Restart ends the process and schedules a new start. | The same. | Matched. | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `packages/mobile/src/util/restartApp.ts` |
| (No such step.) | "Bloom Reader could not start…" when the app cannot prepare its pages. | Kept: better; the WebView would otherwise show an empty page. | [PR 52](https://github.com/BloomBooks/BloomReader-Lite/pull/52) |
| Serves the Andika fonts, and refuses requests for files outside the book and the player. | The same, from the app's own origin. On iOS the fonts are copied beside Bloom Player once per app version, and WebKit's content blocker refuses the requests to servers. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69), [PR 84](https://github.com/BloomBooks/BloomReader-Lite/pull/84); `modules/app-origin` |
| No updates over the air. | `expo-updates` is configured, but builds do not check for an update as they start; Andrew postponed updates over the air. The runtime version is a fingerprint of the native code. | Postponed, needs research. | [decisions.md](../decisions.md#over-the-air-updates) |

### How it is built

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| A native Android app in Java. | A web UI in a WebView over an Expo app; Expo packages and maintained libraries first, and native code (`modules/bloom-reader-android`, `modules/wifi-book-transfer`, `modules/app-origin`) only where nothing else does the job. | Kept: better; the same UI serves iOS, desktop and the web. | [PR 65](https://github.com/BloomBooks/BloomReader-Lite/pull/65), [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| The library's WebView has only `ParentProxy`. | Two WebViews, each with its own message handler; the app's pages carry a per-launch secret, checked by one gate. | Kept: better; a book's script cannot reach the bridge. | [PR 49](https://github.com/BloomBooks/BloomReader-Lite/pull/49), [PR 63](https://github.com/BloomBooks/BloomReader-Lite/pull/63) |
| Bloom Player's page runs a script that a book has in its HTML. | It does not, on any platform. The `.js` file that a book brings for an activity of its own runs, and so does an activity in a frame of its own, as Bloom's widgets are. | Kept: safer; such a script would have the rights of the book list, and no activity needs one. | [PR 84](https://github.com/BloomBooks/BloomReader-Lite/pull/84), [PR 85](https://github.com/BloomBooks/BloomReader-Lite/pull/85) |
| Errors go to the system log; Google Play reports crashes. | Errors, and a crash of the process that draws a WebView, also go to the app's error log; the app's own crashes still reach the team only through Google Play. | Kept: better (see "Email error log"); a crash-reporting service such as Sentry may be considered later (see "Later"). | [PR 61](https://github.com/BloomBooks/BloomReader-Lite/pull/61) |
| Release builds ship the bloom-player that its lockfile pins. | Alpha builds take the newest `bloom-player@alpha`; beta and release builds take bloom-player's newest release, as BloomDesktop and Bloom Library do. The log and the summary of each build say which version it took. | Kept: simplicity; one rule for every Bloom app. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70), [PR 80](https://github.com/BloomBooks/BloomReader-Lite/pull/80); "Before release" |

### Localization

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| 15 languages besides English, with all their translations, not only approved ones. | The same strings and languages. | Matched. | [PR 48](https://github.com/BloomBooks/BloomReader-Lite/pull/48) |
| Pashto strings only for `ps-AF`. | For any `ps` tag. | Kept: better; a Pashto reader is better served by Pashto than English. | [PR 48](https://github.com/BloomBooks/BloomReader-Lite/pull/48) |
| Android lays out right-to-left for Dari and Pashto. | MUI does not mirror its components yet. | Postponed to before release (see "Localization through Crowdin"). | "Localization through Crowdin" |
| The app's name is translated for bn, hi, my, pbu, prs, ru and zh. | "BR Preview" in every language. | Postponed to before release, with the real name. | "Release" |
| Its strings are translated in Crowdin. | The few strings that only this app has are in English only, until the app gets a Crowdin file of its own. | Postponed to before release (see "Localization through Crowdin"). | `packages/web/src/l10n/strings.en.json` |

### Identity and release

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| "Bloom Reader", `org.sil.bloom.reader`, on Google Play. | "BR Preview", `org.sil.bloom.reader.preview`, which installs beside the existing Bloom Reader; nothing is published to a store yet. | Kept until release, when this app takes the existing Bloom Reader's name and id (see "Release"). | `packages/mobile/app.config.js` |

### Other platforms

The existing Bloom Reader runs only on Android, so each of its Android-only features needs a decision for iOS, the desktop and the web: build an equivalent, or leave it out. Those are listed under "Decisions needed" in [android-reference/README.md](../android-reference/README.md), and they are postponed until each platform's turn (see [PLAN.md](../../PLAN.md), [ios.md](ios.md) and [electron.md](electron.md)). Until then the drawer leaves out the items that a platform's backend lacks.

## What has been run, and what has not

The app has run on Android emulators, as release builds and as a developer build. A release build has also run on ten real phones on BrowserStack, Android 10 to 17 from Samsung, Google, Motorola, Huawei and OnePlus, where the logo and the sample book appeared on every launch (`first-launch.yaml`).

Nobody has run these. An item leaves the list when someone has run it on a device or emulator, or when Andrew accepts leaving it untested:

- The Restart screen for a WebView older than the minimum.
- Deleting the books that a release build adds from the `Bloom` folder, which only a build with the existing Bloom Reader's app id does.
- Several downloads at once.
- A download that fails with an error from the server, rather than a lost connection.
- "Email error log" with its attachment.
- Installing a shared APK on a phone that is offline. This needs two real phones.
- What Files by Google and Quick Share send when Google Play installed the app in several parts. This needs two real phones.
- Whether a book gets the Andika font when it asks for it by file name, such as `Andika-Bold.woff2`. The author of the [Electron plan](../research/plan-electron.md#bloom-player) read the code and believes that Android does not serve it.
- A tap on a book just after Android recreated the app, before the book that was open has opened again. Unit tests cover it; the moment is too short to hit by hand.
- A book on Android 9 or 10 with a camera cutout.
- A developer build on a physical phone, checking book unzip and the safe-area layout.

## To do

### Next, to match the existing Bloom Reader

- Close the hole that a book's activity script leaves open. Bloom Player runs the `.js` file that a book brings for an activity of its own in its own page, so until this is done such a file has the rights of the book list, which can delete and open books. The fix is a change to Bloom Player: it shows each book in a frame of the book's own origin. [decisions.md](../decisions.md#architecture-and-tooling) has the decision to accept the hole until then.
- Run what the section above lists.

### The stored list of books, and receiving

These came out of the reviews of [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76). None of them holds up a release.

- A possible performance improvement, not planned (decided 2026-12-23): keep the list of books in memory after the app has started. Today each change to the list reads the stored list again. Keeping it in memory removes that read, and changes about ten tests.
- Do not leave out a newer version of a book that the search of the `Bloom` folder or "Find lost books" finds, when it was made before the older one was added. The search compares the found file's time with the time when the app's own copy was added (`packages/shared/src/books/lostBooks.ts`), because Expo's file API cannot set a file's time. An opened file is not affected: it always replaces the list's copy.
- Group the changes to the list of books by import, not for the whole app. Today a book that arrives while a long "Find lost books" search runs shows in the list only when the search ends, because `asOneChange` (`packages/shared/src/backend/addToCollection.ts`) holds back every change until then.
- Keep the open book when a file that another app sends cannot be opened. Today the open book and Bloom Library close before the app knows whether it can open the file. Andrew keeps this for now because it is convenient; we will likely want to fix it here and on the desktop.
- Low priority: keep both updates when two files of the same shelf are imported at the same moment. Today one can be lost, because `moveToBooksFolder` (`packages/shared/src/backend/openFiles.ts`) runs outside the queue that orders the changes to the list of books.
- Low priority: end a WiFi upload that is too slow. Today a sender that keeps sending a little at a time can hold the receiver on "Downloading", because the only limit while a book arrives is one second without any data. The existing Bloom Reader behaves the same. The fix is a minimum transfer rate.

### Before release

These apply to every target's beta and release builds, except where an item names Android.

- Open Bloom Library's production site, https://bloomlibrary.org/app-hosted-v1/langs, in beta and release builds, as the existing Bloom Reader does. Its alpha and debug builds use https://alpha.bloomlibrary.org/app-hosted-v1/langs, which this app uses in every build (`packages/shared/src/constants/libraryUrl.ts`).
- Wait for bloom-player 2.23.0 before the first beta. Beta and release builds take bloom-player's newest release (the `latest` dist-tag), and the web build's `check-browser-support` refuses one that does not parse in Chrome 54. No release does yet (2.22.0 does not), so a beta or release build fails until 2.23.0 is released. Alpha, developer and local builds take the newest alpha.
- Run the cloud build and publish workflows, which have not been run since they were updated.
- Set a real version number, and decide how build numbers increase.
- Write this app's own Release Notes.
- Android: make an adaptive icon. The current icon is cropped.

### Localization through Crowdin

The web UI's strings are react-intl messages, and the UI language follows the device; `packages/web/src/l10n/README.md` describes how. The app is set up for Crowdin, but nothing is pushed to Crowdin yet.

- The existing Bloom Reader's strings are only read: a script exports its Crowdin file (id 67) for each shipped language, and a converter turns that Android `strings.xml` into react-intl messages at build time. Nothing is added to the existing Bloom Reader or to its repository.
- New strings live in this repo as ICU messages in `packages/web/src/l10n/strings.en.json`, English only, and are not uploaded anywhere.
- Close to publishing, the app gets a Crowdin file of its own. That cutover means: a Crowdin manager creates the file (such as `BloomReader/strings.json`); the strings that the app uses from file 67 move, with their ids, into `strings.en.json` beside the new strings, which then becomes the one English source file uploaded to Crowdin; its translations are seeded from file 67 by translation-memory pre-translation; the download writes `strings.<language>.json` beside it; upload and download scripts replace the export script and the converter; and the shipped languages and the approved-only question are decided again from the translators' progress.
- MUI does not mirror its own components for Dari and Pashto yet (in the "Get more books" button the icon touches the text, because MUI puts the icon's margin on its left side). That needs MUI's right-to-left setup, a theme direction and an Emotion cache with `stylis-plugin-rtl`.

### Release

- Switch the app identifier from `org.sil.bloom.reader.preview` to `org.sil.bloom.reader`, the existing Bloom Reader's, and generate credentials. To reach its users as an update, this app needs that same identifier, the same signing key, a higher version code, and a way to pick up the books that they already have.
- In one native step at the first start after the upgrade, take over what the existing Bloom Reader holds in its private storage: move its books, and take over its analytics state, which is the anonymous id, the build number, the Stats ID and the pending reading report ([decisions.md](../decisions.md#analytics)). Only an upgrade, with the same id and signing key, can read that storage; until then this app can add only the books still in the `Bloom` folder. The existing Bloom Reader's unsent events are not carried over: say so in the release notes for partners.
- Check that analytics switch to the production source: a `release` build does so by itself once the app has the existing Bloom Reader's id (`writeKeyFor` in `packages/mobile/src/analytics/segment.ts`).
- Check that a `release` build deletes from the `Bloom` folder the books that it adds: it does so by itself once the app has the existing Bloom Reader's id (`publishedChannel` in `packages/mobile/src/util/appIdentity.ts`).
- Weigh the pros and cons of the two ways in which alpha and beta builds can reach testers once the preview goes away: Google Play's testing tracks within one app, or separate apps that install side by side, as the existing Bloom Reader does with `org.sil.bloom.reader.alpha`, and did with `org.sil.bloom.reader.beta` until Google Play shut that app down. Nothing is decided ([decisions.md](../decisions.md#android)).
- Decide whether to enroll in Play App Signing. The existing Bloom Reader is not enrolled.
- Publish one universal APK for each release, to Google Play and to Bloom Library, in place of the existing Bloom Reader's `BloomReader.apk`.
- Shrink that APK from 73.8 MB to 20.3 MB: compress the native libraries (`expo.useLegacyPackaging=true`), and leave out `x86` and `x86_64`. Only the published builds may leave them out, because the Android emulator runs the `x86_64` version.
- Test on two phones how Android's developer verification treats a shared APK on a phone that is offline, before asking Google. Andrew will find the phones, and will check that the app is registered for developer verification.
- Point the link of "Share Bloom Reader app" at this app's own store page once it has a public one.
- Google Play: the whole submission, which has not been started.
- Rename the app: set `baseAppName` in `packages/mobile/app.config.js` to "Bloom Reader", and give Android the existing Bloom Reader's translations of the name for bn, hi, my, pbu, prs, ru and zh, with Expo's `locales` (`android.app_name`), read from the `app_name` strings in `packages/web/src/l10n/existing-bloom-reader` for each shipped language and its aliases in `packages/web/src/l10n/languages.json`, with the build's suffix, such as " (Dev)". Until then the app is "BR Preview" in every language.

### Testing

- Unit tests for each backend's handlers of the bridge's methods, beyond mobile's.
- End-to-end tests on each platform that cover the same flows: first launch with the sample book, open and read, download from Bloom Library, delete, bookshelves, language switch.
- Choose a tool for each target: a browser driver for web, an Electron driver for desktop, and a device-level tool for iOS and Android that can see inside the WebView.
- Run them in CI, and decide which checks run on pull requests for all platforms together.
- The Maestro flows in `packages/mobile/e2e` each hard-code the app id, so renaming the app can miss one (PR 31 did). Read the id from one place, such as a Maestro environment variable that the runner sets from `app.config.js`.

### Later

- Crash reports. The app sends none of its own, so its crashes and their stack traces reach the team only through the stores' crash reports. Consider Sentry, which would report them from every phone, with its DSN in the app config.
- Try react-native-zip-archive for reading single files from a book, in place of our Kotlin code.
- The WebView's `originWhitelist` is `*`. This is safe enough, because the app checks which page posted each message, the per-launch token of its own pages and, for those pages, whether the book list is the page shown (`bridgeAccess.ts`), and checks each message against the bridge's contract (`packages/shared/src/bridge`). The app's pages and the open book also have origins of their own.
- The WebView version check (`WebViewVersionCheck` in `packages/mobile/src/components/NativeScreens.tsx`) mounts a hidden 1-pixel WebView at each start only to read the WebView's user agent. `Constants.getWebViewUserAgentAsync()` from expo-constants cannot stand in for it: on Android (expo-constants 58) it returns `System.getProperty("http.agent")`, the Dalvik HTTP agent, which has neither `; wv)` nor a Chrome version, so every phone would fail the check. Revisit when expo-constants returns the WebView's own user agent on Android (`WebSettings.getDefaultUserAgent`), or when the app drops the check.
- Reevaluate oxlint versus ESLint once typescript-eslint supports TypeScript 7 and higher. Oxlint comes with vite+ and works with TypeScript 7, but ESLint has more rules and plugins, and Expo provides a ready-made config for it.
