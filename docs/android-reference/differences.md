# How this app differs from the existing Bloom Reader

"The existing Bloom Reader" is the Android app that this app is to replace (https://github.com/BloomBooks/BloomReader). This file lists every known difference between the two, grouped by area, with the decision made about each. The other documents in this folder describe what the existing Bloom Reader does; the README's comparison tables say, feature by feature, what this app does, and its "Deliberate differences" give the detail of each difference that this app keeps.

The table describes the code with the PR of branch `BL-17544-audit-fixes` (the fixes from the code audits) on master at `ac06a06`, which has [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75) (USB arrivals while the list shows, and a bundle's repeated downloads) and the whole BL-17544 stack, including [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71) (background downloads) and [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72), the follow-up to PR 70. A row that names a PR without saying "open" describes merged code.

## What each decision means

- **Matched**: this app now does what the existing Bloom Reader does. The row stays so that nobody brings the difference back by accident.
- **Kept**: this app keeps its own behavior, for the reason given:
  - *better*: the difference serves users or the team better;
  - *convenience*: matching would cost more than the difference is worth;
  - *simplicity*: the difference makes the code simpler and loses nothing that users notice;
  - *no real choice*: Android, iOS, Google Play or a library leaves no practical way to match.
- **Postponed**: decided later, either *before release* or once it *needs research*.
- **Open**: no decision is recorded yet. An agent chose the behavior when it built the feature, and the developer has not ruled on it.

When this app is made to differ from the existing Bloom Reader on purpose, add a row here, and give the detail under "Deliberate differences" in [README.md](README.md). When a gap closes, change the row's decision to Matched.

## Book list

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Reads the books folders at every load; there is no stored list. | Stores the list, and at each start makes it agree with the books folders. The stored list has no format version yet; it gets one when its shape first changes. | Kept: simplicity and speed; the list shows at once. | [PR 50](https://github.com/BloomBooks/BloomReader-Lite/pull/50), [PR 63](https://github.com/BloomBooks/BloomReader-Lite/pull/63); `packages/shared/src/books/storedCollection.ts` |
| Books with the same name are ordered by path. | The same. | Matched. | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `collectionForFrontend` |
| A book whose `meta.json` is missing or unreadable is listed, named by its file. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| A book with no thumbnail shows the Bloom icon outline. | Shows the Material icon `LocalFloristOutlined` in the same colour. | Kept: simplicity; this project adds no image files for icons, and the repository has no SVG of the Bloom icon. | [PR 51](https://github.com/BloomBooks/BloomReader-Lite/pull/51); `BookListItem.tsx` |
| "Get more books" has a 1dp `#D65649` border with a 7dp radius. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| The status bar is `#4E4E4E`, like the app bar. | The same on Android. | Matched. | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77); `SystemBarsLayout.tsx` |
| The sample book is copied in again after every update to a higher version code, so a user who deleted it gets it back with each update. | Copied in on the first start, and again only when the sample book itself has changed (the hash of the bundled file), whether by a store update or over the air. | Kept: better; a user who deleted it keeps it deleted. | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `packages/mobile/src/storage/SampleBooks.ts` |
| Deleting a book leaves its cached thumbnail. | Also deletes the thumbnail and the unpacked copy of the book opened last. | Kept: better; nothing uses them once the book is gone. | [PR 50](https://github.com/BloomBooks/BloomReader-Lite/pull/50) |

## Selection and delete

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Selection ends through Back, the close control or removing the last item. | The same; a tap outside the rows no longer ends it. | Matched. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70) |
| Dialog buttons are not forced to capitals. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| A long press lasts the system's long-press time (400 ms from Android 12, and a user's accessibility setting can change it). | 500 ms. | Kept: no real choice; a page in a WebView cannot read the system's setting. | [PR 50](https://github.com/BloomBooks/BloomReader-Lite/pull/50) |

## Shelves

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Going back to a parent shelf keeps its scroll position. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| The shelf app bar's text colour comes from an integer rule that makes light grey shelves white. | The same rule. | Matched. | [PR 55](https://github.com/BloomBooks/BloomReader-Lite/pull/55) |

## Navigation drawer

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| The header shows the version with `-alpha` in alpha builds. | The version from `app.config.js`, without the suffix. | Kept: simplicity. | [PR 53](https://github.com/BloomBooks/BloomReader-Lite/pull/53) |
| Every item works, on the one platform it runs on. | An item whose feature the backend lacks is left out (iOS has no WiFi, USB, Find lost books, Share app or reading-stats lines); an item whose feature is not built yet is shown disabled. | Kept: better than items that do nothing. | [PR 53](https://github.com/BloomBooks/BloomReader-Lite/pull/53), [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69), [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70); `NavigationDrawer.tsx` |
| About Bloom Reader credits the libraries that it uses; Release Notes are its history. | About Bloom Reader names this repository and leaves out credits for parts that it does not use; Release Notes are still the existing Bloom Reader's history. | Postponed to before release: write this app's own Release Notes. | [PR 53](https://github.com/BloomBooks/BloomReader-Lite/pull/53); `packages/web/src/about` |
| No error log. | "Email error log" sends the app's error log to issues@bloomlibrary.org. | Kept: better; the team cannot otherwise hear of caught JavaScript errors. | [PR 61](https://github.com/BloomBooks/BloomReader-Lite/pull/61) |
| The drawer stays open after its bloomlibrary.org link opens the browser. | The link closes the drawer, as every item does. | Open. | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77); `DrawerHeader.tsx` |
| The reading-stats line polls every second. | Tries again every 5 seconds while the drawer is open and the service cannot be reached. | Kept: simplicity; this app's queue always knows whether events wait. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60) |
| "Check Location Analytics" in alpha and debug builds; its alert's OK is on the left. | The same item in the builds that send to the test source; OK is on the right. | Matched; the button's side is kept, no real choice: React Native's alert puts a single button on the right. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69), [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70) |

## Reader

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| The reader is a screen of its own. | Bloom Player shows in a frame over the book list, which stays loaded. | Kept: better; the list keeps its place and never reloads. | [PR 68](https://github.com/BloomBooks/BloomReader-Lite/pull/68); `ReaderFrame.tsx` |
| Quiz answers and other page data are not kept; each opening starts empty. | The same. | Matched. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70) |
| Rotates, and locks the orientation for books that ask (`reportBookProperties`). | The same on Android. iOS stays in portrait. | Matched on Android. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `packages/mobile/src/reader/readerScreen.ts` |
| `showNavBar` and `hideNavBar` switch the system bars; the status bar is hidden while reading, and the book gets its area, below any camera cutout. | The same on Android; Android 9 and 10 do not tell the app a cutout from the status bar. | Matched on Android. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69), [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77) |
| Narration pauses in `onPause`, also for split screen and a dialog over the app. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| After Android ends the app's process, the reader is recreated and opens the book at its first page; it saves no page. | The same: the open book opens again at its first page, over the shelves that were open. | Matched. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70), [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `packages/mobile/src/reader/reopenBook.ts` |
| After Android ends the app's process, a Bloom Library screen that was open comes back, with its history. | The user comes back to the book list. | Kept: convenience; Bloom Library lies over the list in the same screen, so restoring it means keeping its history outside the process, which is not easy. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70) |
| A book that cannot be opened leaves an empty reader. | Says "Unable to open book" and stays on the book list. | Kept: better. | [PR 52](https://github.com/BloomBooks/BloomReader-Lite/pull/52) |
| Writes the console errors of Bloom Player to the system log from the moment its page loads. | Logs Bloom Player's console errors from when its page has loaded; Bloom Library's are not logged. | Kept: no real choice; the book list reaches the frame's console only then, and the app injects nothing into a remote page. | [PR 61](https://github.com/BloomBooks/BloomReader-Lite/pull/61), [PR 68](https://github.com/BloomBooks/BloomReader-Lite/pull/68) |
| A toast for a console error from a book's activity. | The same message on Android, in the snackbar. Not on iOS, where react-native-webview reaches only the main frame. | Matched on Android; iOS postponed (needs a native change; `PLAN.md`). | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `modules/app-origin` |
| A separate screen, so TalkBack and a keyboard cannot reach the book list under a book or under the download bar. | The list is `aria-hidden` under a book, but its controls stay in a hardware keyboard's Tab order; while a download runs, TalkBack can reach the covered rows. | Kept: as is, unless a later change makes fixing it simpler. | [PR 49](https://github.com/BloomBooks/BloomReader-Lite/pull/49), [PR 68](https://github.com/BloomBooks/BloomReader-Lite/pull/68) |

## Bloom Library and downloads

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Bloom Library is a screen of its own. | Bloom Library opens in its own WebView over the book list, which stays loaded; the download strip shows below the library. | Kept: better; the list keeps its download strip and highlight. | [PR 49](https://github.com/BloomBooks/BloomReader-Lite/pull/49) |
| The library screen's title follows the page. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| When Bloom Library cannot be loaded, the WebView shows its own "Webpage not available" page, with the technical error. | Says "Bloom Library could not be opened. Please connect to the internet and try again.", under the same bar, whose Back works. | Open. | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77); `NativeScreens.tsx` |
| Beta and release builds use bloomlibrary.org; alpha and debug builds use alpha.bloomlibrary.org. | Every build uses alpha.bloomlibrary.org. | Postponed to before release (`PLAN.md`). | `packages/shared/src/constants/libraryUrl.ts` |
| A download runs in Android's DownloadManager and goes on after the app stops. | The same, through react-native-blob-util: the DownloadManager on Android, a background URLSession on iOS. | Matched. | [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71); `packages/mobile/src/storage/downloadBook.ts` |
| The download's notification is titled "Downloading <name>", and its description is the Bloom Library page; the request carries no cookies. | Titled with the book's file name, such as `Spider.bloompub`, with no description; the request carries the WebView's cookies for the book's host, which Bloom Library's books do not need. | Kept: convenience; the library has no title option, so matching needs a change to it or native code of our own. | [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71) |
| Looks for finished downloads each time its book list or library screen comes back to the front. | Looks once per start; while the app runs it follows its own downloads to their end. | Kept: simplicity; nothing is missed. | [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71) |
| A download that failed while the app was away is ignored. | Shows "A problem occurred while downloading that book." once the app starts. | Kept: better, and it was simple. | [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71) |
| On iOS: no app. | A user who force-quits the app from the app switcher cancels its downloads. | Kept: no real choice; an iOS rule. | [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71) |
| A download that fails says nothing. | Shows "A problem occurred while downloading that book." in the download strip, and leaves no file. | Kept: better; otherwise the progress bar vanishes with no reason given. | [PR 49](https://github.com/BloomBooks/BloomReader-Lite/pull/49) |
| Saves a download under its decoded file name. | The same; a name that holds `%` or `#` is not refused. | Matched; keeping such names is kept, simplicity. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| Saves every download as `<name>.bloompub`, so a shelf from Bloom Library is not a shelf. | A `.bloomshelf` download is saved and listed as a shelf. | Kept: better; the card asked for downloaded shelves. | [PR 55](https://github.com/BloomBooks/BloomReader-Lite/pull/55) |
| Moves a downloaded file into place without a check. | Checks it first, so a broken download leaves the earlier copy as it was. | Kept: better. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| "Book download is complete" with READ NOW; "Book downloads are complete" with VIEW BOOKS. | The same bar, in the download strip. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `DownloadBar.tsx` |
| READ NOW opens the reader over the library, so Back returns to the library. | READ NOW leaves Bloom Library and opens the book over the book list, so Back goes to the book list. | Kept: no real choice; Bloom Player shows in a frame of the book list, which the library covers. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| A download that ends while a book is open is announced with a sound, a toast and a highlight. | The same. | Matched. | [PR 68](https://github.com/BloomBooks/BloomReader-Lite/pull/68), [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |

## Messages

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Android toasts, drawn over whatever screen is in front. | A 2-second snackbar at the bottom of the book list, on every platform; a download's messages show in the download strip; the message for a book found in the `Bloom` folder waits until the list shows. | Kept: better; iOS, the web and the desktop have no system toasts, and one look serves every platform. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `UserMessages.tsx` |
| A "Failed to import book." dialog for a book sent from another app, toasts for other failures, and an "Adding…" toast for each entry of a bundle. | A dialog with OK for every file that cannot be added; no "Adding…" toasts. | Kept: better; the user must act on the failure. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |

## Opening files that other apps send, and bundles

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Opens a single book that another app sends. | Highlights it in the list with a download's sound and message. | Kept: better; the card asked for the highlight. | [PR 57](https://github.com/BloomBooks/BloomReader-Lite/pull/57) |
| A sent file replaces a same-named file; `FixDuplicate` merges `Book (1).bloompub` into `Book.bloompub`. Its comment says that a newer file stays, but its code keeps the file it has when that is older. | The same, with `FixDuplicate`; a newer file stays, as the comment says. | Matched; following the comment rather than the code is kept, better. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| A file sent after Android ended the app in the background is added. | The same. | Matched. | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77); `plugins/withActivityStart.js`, `sentFiles.ts` |
| Has no `.bloomshelf` intent patterns, so ignores a shelf sent by name; copies a `.bloombundle.enc` without unpacking it. | Adds a sent `.bloomshelf`; unpacks `.bloombundle.enc`. | Kept: better; a shelf or an encoded bundle that is sent is added rather than ignored. | [PR 57](https://github.com/BloomBooks/BloomReader-Lite/pull/57); `app.config.js` |
| A bad bundle entry is renamed `-BAD`, and the good books are added. | The same, one entry at a time, so an entry cut off under the name of an earlier entry keeps the earlier one. | Matched. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70), [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `packages/shared/src/books/bundle.ts` |
| Does not add the file that started the app again when Android recreates the activity. | The same. | Matched. | [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76); `packages/mobile/src/host/sentFiles.ts` |
| Applies `FixDuplicate` only to a single book, so a bundle that holds `Book (1).bloompub` beside `Book.bloompub` with the same `bookInstanceId` leaves both. | Applies it to a bundle's books too, whichever of the two comes first in the bundle: the later download stays. | Kept: better; a bundle does not list the same book twice. | [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75) |
| Checks a book's zip by the size of each file in it, so a book with a changed byte is listed. | Compares each file's checksum too, and refuses the book. | Kept: better; unzipping such a book to open it fails. | [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76) |
| Renames only books `-BAD`, so an unreadable shelf is tried again at every start. | Renames unreadable shelves `-BAD` too. | Kept: better; the existing Bloom Reader probably missed it. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70) |
| Writes each bundle entry under its full path. | Saves each entry by its own name, without a folder, and skips entries that are not books or shelves. | Kept: better; a bundle cannot write outside the books folder. | [PR 57](https://github.com/BloomBooks/BloomReader-Lite/pull/57) |
| Unzips each sent book once. | Copies a bundle into the cache before unpacking it. | Kept: simplicity. | [PR 57](https://github.com/BloomBooks/BloomReader-Lite/pull/57) |

## Receiving books over WiFi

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

## The `Bloom` folder, USB, lost books and the SD card

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Asks for the storage permission on Android 10 and earlier, and uses the folder picker from Android 11. | The same for the `Bloom` folder. | Matched. | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `packages/mobile/src/storage/bloomFolder.ts`, `plugins/withLegacyStorage.js` |
| Whatever folder the user picks, searches only the `Bloom` folder (`MainActivity.completeSAFMoveOrCopyWithPermission` uses `getBloomDirectoryTreeUri`). | "Find lost books" searches the folder the user picks, so it reaches a USB drive or an SD card. | Kept: better; it searches where the user chose. | [PR 62](https://github.com/BloomBooks/BloomReader-Lite/pull/62); `packages/mobile/src/storage/lostBooks.ts` |
| A "Check for Lost Books" row heads the list while the `Bloom` folder exists and the app may not read it. | The same row. | Matched. | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `LostBooksRow.tsx` |
| Release builds delete each book they copy in from the `Bloom` folder. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| Checks `Bloom/something.modified` every second while the book list shows. | The same, while the app is in front and the book list shows uncovered; without access to the folder, neither app looks. | Matched. | [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75), [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76); `packages/mobile/src/storage/usbArrivalPoll.ts` |
| When `something.modified` changes, adds only the most recently changed file, so of two books copied within one second it adds one until the app next comes to the front. | Adds every book and shelf in the `Bloom` folder that the books folder lacks or has older, as the check at start does, and highlights the newest. | Kept: simplicity; one rule for both checks, and no book is missed. | [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75) |
| "Show Books on SD Card" reads books in place from `BloomExternal`, through the storage permission before Android 11. | Reads them in place too, through the folder picker on every Android version. | Matched, except the permission, which is kept: the Storage Access Framework works on every version. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `packages/mobile/src/storage/sdCard.ts` |
| Reads the Stats ID's `deviceId.json` from the `Bloom` folder and from its own books folder, and sends one read as the drawer opens only at the next start. | Reads it only from the `Bloom` folder, and sends it at once wherever it was read. | Kept: simplicity; this app never moved the file into its own folder. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `packages/mobile/src/analytics/statsId.ts` |
| Its books in its private folder (`<filesDir>/books`) are its own. | This app cannot read them: Android lets no other app read that folder. | Postponed to before release: moving books from the existing Bloom Reader when this app replaces it. | [PR 62](https://github.com/BloomBooks/BloomReader-Lite/pull/62); README "Decisions needed" |

## Sharing

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Shares any selected book, one read in place on an SD card too. | The same; it copies a book from the card first, because expo-sharing takes only the app's own files. | Matched. | [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76) |
| The share sheet's title for one book uses its file name. | Uses its title. | Kept: simplicity; the frontend knows a book by its title, and Android 10 and later show no title. | [PR 59](https://github.com/BloomBooks/BloomReader-Lite/pull/59) |
| Deletes temporary share files when a list screen resumes and they are a day old. | Deletes them at the next start. | Kept: simplicity. | [PR 59](https://github.com/BloomBooks/BloomReader-Lite/pull/59) |
| Shares the APK from any install. | An install from Google Play is split into several APKs, so sharing the APK there fails with "Failed to share app file."; the store link works. | Postponed, needs research. | [PR 59](https://github.com/BloomBooks/BloomReader-Lite/pull/59) |
| The share dialogs show the PNG pictures `share_apk` and `share_books`. | Material icons. | Kept: simplicity; this project adds no image files for icons. | [PR 59](https://github.com/BloomBooks/BloomReader-Lite/pull/59) |
| Bundles books under their own names. | Two books whose names differ only in the case of `.bloompub` go into a bundle as `Moon.bloomd` and `Moon (2).bloomd`, so a receiver that has another `Moon (2).bloompub` loses it. | Matched: a bundle's numbered name takes the place of the book with the same `bookInstanceId`, as `FixDuplicate` does, and goes back to its own name when the book of that name is another book. An unrelated `Moon (2).bloompub` on the receiving phone is still replaced, as in the existing Bloom Reader. | [PR 59](https://github.com/BloomBooks/BloomReader-Lite/pull/59), [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75) |

## Analytics

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Segment's Android library. | Its own client and queue in Segment's message format, keeping the library's limit of 1000 events. | Kept: better; the library drops events after 12 hours offline and cannot follow the rule for "Application Updated" below. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60), [PR 65](https://github.com/BloomBooks/BloomReader-Lite/pull/65); `packages/mobile/src/analytics` |
| Segment's library keeps a queue per write key, so events queued by one channel are lost after an update to another. | One queue; such events go to the new channel's source. | Kept: simplicity. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60) |
| Event context carries a device id, the network and the carrier. | None of those; an anonymous id per installation. | Postponed, needs research. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60); `appAnalytics.ts` |
| Location, the Stats ID, and the identify and group calls. | The same on Android. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| Keeps the location current through Android's location manager. | Through expo-location, which needs Google Play services. | Kept: simplicity; Expo modules before native code. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `location.ts` |
| "Using Test Analytics" toast, the `UseTestAnalytics` file and the Firebase Test Lab opt-out. | The same. | Matched. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70); `testMode.ts` |
| "Application Updated" when the build number changes. | When the version or the build number changes. | Kept: better; it also covers an update over the air. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60) |
| Saves the reading report only when Bloom Player sends one. | Also saves it, with its reading time, when the app goes to the background. | Kept: better; a book that never closed still has its time read. | [PR 60](https://github.com/BloomBooks/BloomReader-Lite/pull/60) |

## Start-up, the WebView and serving

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| Checks the WebView version as each book opens. | Checks once, at start, in a hidden WebView. | Kept: simplicity; on the same WebView the answer cannot differ. | [PR 52](https://github.com/BloomBooks/BloomReader-Lite/pull/52), [PR 67](https://github.com/BloomBooks/BloomReader-Lite/pull/67) |
| The minimum WebView is Chrome 54. | The same. | Matched. | [PR 54](https://github.com/BloomBooks/BloomReader-Lite/pull/54) |
| The WebView warning shows "Android System WebView" as a blue link, in the device's languages. | The same. | Matched. | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `NativeScreens.tsx` |
| Restart ends the process and schedules a new start. | The same. | Matched. | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72); `packages/mobile/src/util/restartApp.ts` |
| (No such step.) | "Bloom Reader could not start…" when the app cannot prepare its pages. | Kept: better; the WebView would otherwise show an empty page. | [PR 52](https://github.com/BloomBooks/BloomReader-Lite/pull/52) |
| Serves the Andika fonts, and refuses requests for files outside the book and the player. | The same on Android, from the app's own origin. On iOS the fonts are copied beside Bloom Player once per app version, and the WebView may read any file in the cache. | Matched on Android; iOS postponed (needs a scheme handler; `PLAN.md`). | [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69); `modules/app-origin` |
| No updates over the air. | `expo-updates` is configured, but builds do not check for an update as they start; whether to ship updates over the air, and the runtime version policy, are not decided. | Postponed, needs research. | `PLAN.md` "Open decision" |

## How it is built

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| A native Android app in Java. | A web UI in a WebView over an Expo app; Expo packages and maintained libraries first, and native code (`modules/bloom-reader-android`, `modules/wifi-book-transfer`, `modules/app-origin`) only where nothing else does the job. | Kept: better; the same UI serves iOS, desktop and the web. | [PR 65](https://github.com/BloomBooks/BloomReader-Lite/pull/65), [PR 69](https://github.com/BloomBooks/BloomReader-Lite/pull/69) |
| The library's WebView has only `ParentProxy`. | Two WebViews, each with its own message handler; the app's pages carry a per-launch secret, checked by one gate. | Kept: better; a book's script cannot reach the bridge. | [PR 49](https://github.com/BloomBooks/BloomReader-Lite/pull/49), [PR 63](https://github.com/BloomBooks/BloomReader-Lite/pull/63) |
| Errors go to the system log; Google Play reports crashes. | Errors also go to the app's error log; crashes still reach the team only through Google Play. | Kept: better (see "Email error log"); a crash-reporting service such as Sentry may be considered later (`PLAN.md`). | [PR 61](https://github.com/BloomBooks/BloomReader-Lite/pull/61) |
| Release builds ship the bloom-player that its lockfile pins. | Alpha builds take the newest `bloom-player@alpha`; beta and release builds take bloom-player's newest release, as BloomDesktop and Bloom Library do. | Kept: simplicity; one rule for every Bloom app. | [PR 70](https://github.com/BloomBooks/BloomReader-Lite/pull/70); `PLAN.md` "Release" |

## Localization

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| 15 languages besides English, with all their translations, not only approved ones. | The same strings and languages. | Matched. | [PR 48](https://github.com/BloomBooks/BloomReader-Lite/pull/48) |
| Pashto strings only for `ps-AF`. | For any `ps` tag. | Kept: better; a Pashto reader is better served by Pashto than English. | [PR 48](https://github.com/BloomBooks/BloomReader-Lite/pull/48) |
| Android lays out right-to-left for Dari and Pashto. | MUI does not mirror its components yet. | Postponed to before release (`PLAN.md` "Localization"). | `PLAN.md` |
| The app's name is translated for bn, hi, my, pbu, prs, ru and zh. | "BR Preview" in every language. | Postponed to before release, with the real name. | `PLAN.md` "Release" |
| Its strings are translated in Crowdin. | The few strings that only this app has are in English only, until the app gets a Crowdin file of its own. | Postponed to before release (`PLAN.md` "Localization"). | `packages/web/src/l10n/strings.en.json` |

## Identity and release

| The existing Bloom Reader | This app | Decision | Where |
|---|---|---|---|
| "Bloom Reader", `org.sil.bloom.reader`, on Google Play. | "BR Preview", `org.sil.bloom.reader.preview`, which installs beside the existing Bloom Reader; nothing is published to a store yet. | Kept until release, when this app takes the existing Bloom Reader's name and id (`PLAN.md` "Release"). | `packages/mobile/app.config.js` |

## Other platforms

The existing Bloom Reader runs only on Android, so each of its Android-only features needs a decision for iOS, the desktop and the web: build an equivalent, or leave it out. Those are listed under "Decisions needed" in [README.md](README.md), and they are postponed until each platform's turn (see `PLAN.md`). Until then the drawer leaves out the items that a platform's backend lacks.
