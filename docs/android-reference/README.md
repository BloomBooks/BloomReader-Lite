# Android Bloom Reader: the reference for this project

This project exists to take the Android app [Bloom Reader](https://github.com/BloomBooks/BloomReader) to iOS, web and desktop. The Android app is the specification. Where this project and the Android app differ, the Android app is right unless a decision recorded in this folder says otherwise.

## What is in this folder

Three documents describe what the Android app does, written from its source at commit `1b616ee` (2026-09-22). Every statement cites a file and line in that repository.

| Document | Covers |
|---|---|
| [book-list.md](book-list.md) | Main screen, shelf screen, list rows, sort order, selection, delete, sharing, navigation drawer, About dialogs, startup, sample book |
| [reader-and-library.md](reader-and-library.md) | The reader screen and its conversation with bloom-player; the Bloom Library browser, downloads, the progress bar and the "book ready" bar |
| [import-analytics-localization.md](import-analytics-localization.md) | Opening files from other apps, WiFi, USB, bundles, lost books, storage, analytics, settings, Crowdin, build and release |

Each document ends with a list headed "Not determined from the code". Those items need the running app.

## How to use it

1. Before building or changing a feature, read the section for that feature and copy its values: sizes, colours, strings, URL parameters, message names.
2. When the documents do not answer a question, read the Android source. Clone it beside this repository: `git clone https://github.com/BloomBooks/BloomReader ../BloomReader`.
3. When the source does not answer it either (anything the Android theme decides, such as the app bar height and the title text size), look at the running app. See "Seeing the running app" below.
4. When this project deliberately differs from the Android app, add the difference to "Deliberate differences" below, with the reason.
5. When the Android app changes, update the documents and the commit id above.

## Seeing the running app

Nothing in this project has been compared with the Android app on a screen yet. Two ways to do that:

- An Android emulator or a phone connected with `adb`. `adb exec-out screencap -p` gives a screenshot of any state of the real app, and the same command works for a build of this project, so the two can be compared image against image. This needs Android Studio or the Android command-line tools.
- The [Google Play listing](https://play.google.com/store/apps/details?id=org.sil.bloom.reader) has four screenshots (book list, a cover, a story page, a quiz). They are small and predate the "Get more books from our library" button.

## Where this project stands against the Android app

Checked against this repository on 2026-11-19. "This app" means the code in `packages/web` and `packages/mobile`; "the existing Bloom Reader" means the Android app that this project takes to other platforms.

### Book list

| The existing Bloom Reader | This app |
|---|---|
| App bar `#4E4E4E` with the drawer toggle and the Bloom Reader logo, no title text | The same, with the logo at its own size, 179px by 46px. |
| Row: 64dp thumbnail with 16dp start margin, 16dp top margin between rows, no divider, title wraps | The same, in CSS pixels for dp, with the title at 16px (`textAppearanceListItem`). |
| A book with no thumbnail shows the Bloom icon outline in `#D65649` | Shows the Material icon `LocalFloristOutlined` in `#D65649`, also while the thumbnail loads |
| Speaker icon, 10dp high, `#4E4E4E` at 48% opacity, for books with audio | The same, with the Material icon `VolumeUp`. It keeps its place, hidden, in the rows of other books. |
| Title is the `title` string in `meta.json`; file name when that is missing | The same. A book whose `meta.json` has no `allTitles` is still left out. |
| Sorted with a natural-number, case-insensitive comparison ("Book 2" before "Book 10"); books and shelves mixed | The same comparison (`naturalCompare` in `packages/shared`). Items with the same name keep the backend's order, not the order of their paths. |
| Two files with the same title both appear | The same. Two spellings of one file's path, percent-encoded differently, make one entry. |
| "Get more books from our library": full width, 1dp `#D65649` border with 7dp radius, search icon, opens the library screen | Button exists with the same label, icon and width, but with MUI's border. It opens the library site over the book list, which stays loaded underneath. |
| Tap opens the book; long press starts selection with Share and Delete; selected row `#DDDDDD` | The same for books and shelves: a long press (500 ms) selects a book or a shelf, a bar with a back arrow, Share and Delete covers the app bar, a tap adds or removes an item, and Delete shows only while one item is selected. Back, the bar's arrow, a tap outside the rows, or removing the last item ends the selection. |
| Delete asks "Delete from device?" with "Delete now" | The same, with the button "Cancel" (the English of `android.R.string.no`), and the existing Bloom Reader's two messages for a shelf: one for an empty shelf, and one that counts the shelf and everything in it at any depth. The mobile backend deletes the book's file, its thumbnail, and the unpacked copy of the book opened last; for a shelf, the shelf's file and every book and shelf in it at any depth, as the existing Bloom Reader does. |
| Newly arrived book: row highlighted `#80D8FF`, list scrolls to it, a sound plays, toast "<title> added or updated" | The same for a book downloaded from Bloom Library: the row keeps `#80D8FF` until another book arrives, the list scrolls it to the top, `bookarrival.mp3` plays, and the toast shows over whatever screen is in front. The highlight is lost when the book list loads again after a book is read. The toast is Android's own; iOS shows none. |
| Shelves: `.bloomshelf` files, coloured thumbnail, shelf screen with coloured app bar, nesting through `bookshelf:` tags | The same. A shelf row shows the Material icon `Shelves` in black on the shelf's colour. Tapping it shows the shelf's books and shelves in the same list, under an app bar in the shelf's colour with an up arrow, the `Shelves` icon and the shelf's name, in black or white by the existing Bloom Reader's rule. Back and the up arrow go to the parent shelf or the top level, which shows from its top rather than where it was scrolled. The book list keeps the open shelves in the page's `sessionStorage`, so closing a book returns to the shelf that it was opened from. A shelf is named in the device's language, else English, else by its file name, and its row shows a `title` from its file in place of that name. Tags that put two shelves inside each other list each once. |
| "Check for Lost Books" and "Show Books on SD Card" rows | None. Both are specific to Android storage; see "Decisions needed". |
| First run copies in the sample book The Moon and the Cap | Mobile copies the same book in on the first start after an install or an update, keyed on the app version from the Expo config rather than the build number |
| The list is read from the books folders at every load; there is no stored list | Mobile stores the list, and at every start makes it agree with the books folders: it drops the books whose files are gone and reads the files that it lacks or that have changed. A file that cannot be read is left out and logged. |

### Navigation drawer

| The existing Bloom Reader | This app |
|---|---|
| 350dp wide; closes after an item is chosen | 350px wide, leaving at least 64px of the screen uncovered as Android's `DrawerLayout` does. It closes after an item is chosen, on a tap outside it, on a swipe, and on Android's Back button. |
| Header 200dp high with a dark gradient, the logo, version and build date, bloom-player version, the link bloomlibrary.org, the SIL logo | The same. The version is `version` in `app.config.js`, without the existing Bloom Reader's `-alpha` suffix. The build date is the date that the web bundle was built, which goes into every build of the app. The link opens the device's browser. The SIL logo is the existing Bloom Reader's vector, converted to `sil-logo.svg`. |
| Receive books via WiFi | On Android, opens the screen that receives books from Bloom Editor (see "Getting books in by other routes"). Not done on iOS. |
| Receive books via USB | Listed, disabled |
| Share Bloom Reader app | On Android, the same dialog, text and buttons, with Material icons in place of its picture. Share sends a copy of the installed APK, and the link sends the existing Bloom Reader's text with the Google Play page of `org.sil.bloom.reader`, as the existing Bloom Reader sends in every flavor. The APK's path comes from `modules/app-sharing`, a small Kotlin module. Not done on iOS, where Share shows "Failed to share app file." |
| Open BloomPUB file | On Android, shows the system's file picker, of every kind of file, and adds the file picked as one sent from another app is added (see "Getting books in by other routes"). Not done on iOS. |
| Open BloomBundle file | The same as Open BloomPUB file, as in the existing Bloom Reader. |
| Find lost books | Listed, disabled |
| "Check Location Analytics", in alpha and debug builds only | Missing |
| Release Notes, About Bloom Reader, About Bloom, About SIL: dialogs showing text files | The same dialogs, with the texts in `packages/web/src/about`. Web addresses and email addresses in them are links that open outside the app. About Bloom Reader's text names this app's repository and leaves out the credits for parts that only the existing Bloom Reader uses. |
| No item for errors | On Android, "Email error log", after About SIL and like it without an icon: it opens an email app with the error log attached (see "Analytics, localization, release" and "Deliberate differences"). If the phone has no email app, it shows "Could not email the error log." |
| Two analytics lines: "Attempting to send reading stats..." and "Stats ID: ..." | The first, in the same colours: each time the drawer opens it sends the events that wait, sending "Check For Sending Events" when none do, and then says "✓ All reading stats sent.". While the service cannot be reached it tries again every 5 seconds (see "Deliberate differences"). "Stats ID" is missing, with the device and project id. |

### Reader

| The existing Bloom Reader | This app |
|---|---|
| bloom-player `^2.20.1` | bloom-player `^2.22.0` |
| URL parameters: `showBackButton=true`, `allowToggleAppBar=true`, `initiallyShowAppBar=false`, `centerVertically=true`, `hideFullScreenButton=true`, `independent=false`, `host=bloomreader` | The same |
| `backButtonClicked` closes the reader | Shows the book list again, as does Android's Back button |
| `sendAnalytics` and `updateBookProgressReport` go to Segment, with the read duration measured by the app | The same (`packages/mobile/src/analytics/readingReport.ts`): `sendAnalytics` is queued as it arrives; the last `updateBookProgressReport` ("Pages Read") goes when the book is no longer shown, with `readDuration`, the whole seconds the book was open with the app in front, as text. A report whose book never closed is sent when the app next starts. |
| `reportBookProperties` locks the orientation for books that cannot rotate | Not handled. The app is locked to portrait in `app.config.js`. |
| `showNavBar` and `hideNavBar` switch the system bars; the status bar is always hidden while reading | Not handled |
| Sends `control` messages with `pause` and `resume` when the app leaves and returns | The same, when the app goes to the background and when it becomes active again |
| Serves the Andika fonts for requests under `/host/fonts/` | The same four Andika files. Android's WebView in this app cannot answer a request from code, so when the app starts it copies each file beside Bloom Player, to `bloom-player/host/fonts/`, under each of the eight names that the player asks for. |
| Refuses requests for files outside the book and the player | The WebView may read any file. react-native-webview gives no hook for the requests of a page's images, scripts and fonts. |
| `http` and `https` links in a book open in the device's browser | Done in `WebviewHost.tsx` |
| Checks that the WebView is new enough, and shows a screen with instructions when it is not | The same test (`; wv)` and Chrome 54) and the same screen, with its text in the same languages. The app runs the test once, when it starts; the existing Bloom Reader also runs it as each book opens, on the same WebView. The app runs in Chrome 54 and later, as the existing Bloom Reader does: `browserslist` in `packages/web/package.json` holds the versions, and the web build's `check-browser-support` step checks its output against them. |
| Stores no page data for bloom-player | Keeps what bloom-player stores for each book's pages, and gives it back when the book opens again (see "Deliberate differences") |
| A book that cannot be opened shows nothing, and the reader stays open | Says "Unable to open book" and stays on the book list (see "Deliberate differences") |
| Writes each console error of Bloom Player and Bloom Library to Android's system log, and shows the toast "There might be a problem with an activity on this page or the next: ..." for one from a book's `activities/` folder | On Android, the console errors of the book list and of Bloom Player's page, and the errors that those pages do not catch, go to the error log (see "Analytics, localization, release"). No toast: a book's activities run in frames, and react-native-webview injects scripts only into a page's main frame and gives no hook for a frame's console. Bloom Library's errors are not logged, because the app injects no logging into a remote page. |

### Bloom Library and downloads

| The existing Bloom Reader | This app |
|---|---|
| Its own screen with an app bar and a "My Books" home action | On iOS and Android the library site opens in a WebView of its own over the book list, under a bar with the same Back and "My Books" actions. The title is that of the page first opened; it does not follow the reader through the site. In the desktop app the bar belongs to the app and sits above the site; its title follows the page, as on Android. Alt+Left and Alt+Home, a keyboard's Back and Home keys and a mouse's Back button stand in for Android's Back button and the home action, since a keyboard cannot Tab into the bar. |
| Starts at `https://bloomlibrary.org/app-hosted-v1/langs`; alpha and debug builds use `alpha.bloomlibrary.org` | Always `alpha.bloomlibrary.org` |
| Back goes back within the site, then leaves the screen | The same |
| Handles the page's `go_home` and `close_keyboard` messages | Handles `go_home` only. The desktop app has no on-screen keyboard to close. |
| The site has a WebView of its own, whose `ParentProxy` handles only the site's messages | The same on iOS and Android: the site's WebView gets only `ParentProxy` (`WebviewUtil.libraryScript`), and each WebView has a message handler of its own. The app's own pages send a secret made at each launch with every message (`bridgeToken.ts`), which only the app's WebView is given. The app checks each message against the WebView it came from, the secret and the page that posted it (`receiveMessage.ts`, `bridgeAccess.ts`): from the library's WebView it takes only `go_home`, from a Bloom Library page, and from the app's WebView only messages with the secret from the app's own pages, of which it takes only Bloom Player's own messages, `consoleLog` and `showBookList` while Bloom Player is shown (because a book's script runs there too). Replies to the app's pages run only in a `file://` page. |
| Links with `external=true` open in the device's browser | The same: on iOS and Android in `WebviewHost.tsx`, on the desktop in `packages/electron/src/library.mjs`. |
| A download is whatever the WebView's `DownloadListener` reports; the file goes to the books folder | iOS and Android, through `onFileDownload`; on Android this needs the patch to react-native-webview in `patches/`. The app's download service (`packages/mobile/src/storage/downloads.ts`) downloads the file into `bl-downloads` with `expo-file-system` and moves it into the books folder once it is whole, not through a system download manager, so a download stops when the app stops. A download that fails or is cancelled leaves no file. Nothing on web or desktop. |
| Progress bar, 70dp high, "Downloading <title>", CANCEL in `#4DF63E` | The same, drawn by the book list (`DownloadBar.tsx`). While a download runs, the library's WebView stops 71dp short of the bottom, so the bar shows below the library too. Several downloads share the bar, with "Downloading books" and their average progress, and Cancel stops all of them. |
| "Book download is complete" with READ NOW; "Book downloads are complete" with VIEW BOOKS | Not built. The progress bar goes when the last download ends. |
| Analytics event `Download Book` | The same properties, from the book's `meta.json` and the Bloom Library page that the library's WebView showed when the download started, sent once the book is in the collection. Not for a shelf. |

### Getting books in by other routes

| The existing Bloom Reader | This app |
|---|---|
| Opens `.bloompub`, `.bloomd`, `.bloomshelf` and `.bloombundle` files sent from other apps | On Android, the same three intent filters, in `app.config.js`, with `.bloomshelf` patterns added. The name of the file chooses what to do with it, as in the existing Bloom Reader; `modules/file-display-name` reads the name of a `content://` file. A book or shelf is copied into the books folder in place of a file of the same name, checked, added and highlighted with a download's sound and message. A file that cannot be added says so in one message and leaves nothing behind. Not done on iOS. |
| Receive over WiFi from Bloom Editor (UDP advertisement, then HTTP) | On Android, the same protocol, ports, messages and progress text, in a dialog of the same size with the same heading and OK button. The sockets are in `modules/wifi-book-transfer`, a small Kotlin module; the decisions are in `packages/mobile/src/storage/wifiReceive.ts` and the messages in `packages/shared/src/books/wifiTransfer.ts`. A book that arrives is added as a file sent from another app is added, and when the screen closes the last book to arrive is highlighted with the message "<title> added or updated", without a second sound. The phone stops listening while the app is in the background, and starts again, with a new "Looking for…" line, when it returns. It declares the existing Bloom Reader's WiFi permissions and asks for no location permission, so Android names the network `"<unknown ssid>"`, as it does for the existing Bloom Reader without that permission. Not done on iOS. |
| Receive over USB into the `Bloom` folder | Not done |
| Bloom bundles (a tar archive of books and shelves) | On Android, every book and shelf in a bundle is added, read by the short tar reader in `packages/shared/src/books/bundle.ts`. No book is highlighted, as in the existing Bloom Reader. Not done on iOS. |
| Sharing a book, a shelf, or the app itself | On Android, the same: Share in the selection bar sends one book's `.bloompub` file as `application/zip`, and a shelf or several items as `<device name>.bloombundle` (each book as `.bloomd`, written by `packBundle` in `packages/shared/src/books/bundle.ts`) while a dialog with a spinner and Cancel shows. Sharing uses expo-sharing for files and React Native's `Share` for the link. The bundle and the APK copy are kept in the cache's `tempForSharing` folder, which the app empties as it starts, where the existing Bloom Reader deletes them when they are a day old. The share sheet's title for one book uses its title, not its file name. Not done on iOS. |

### Analytics, localization, release

| The existing Bloom Reader | This app |
|---|---|
| Segment analytics with location, a device and project id, and queuing while offline | The same events with the same names and properties (`packages/mobile/src/analytics`), to the same Segment sources through `analytics.bloomlibrary.org`: Segment's lifecycle events, "Install Attributed", "Download Book", Bloom Player's events and "Check For Sending Events". The app id in each event's context tells this app's events apart. Development builds and every channel but `beta` and `release` go to the test source, as the existing Bloom Reader's debug builds and alpha flavor do. Events wait in a queue of at most 1000 in AsyncStorage while the phone is offline. No location, and no device or project id. Android only. |
| Errors go to Android's system log (logcat), which only a developer with the phone can read. Google Play reports crashes in its console. No crash-reporting service. | On Android, errors and the first start of each version also go to the app's error log, `bloomreader-errors.log` in the app's documents folder, which keeps about the last 100 KB, dropping the oldest entries (`packages/mobile/src/util/ErrorLog.ts`). The book list's and Bloom Player's console errors arrive through the bridge's `consoleLog` event. A JavaScript error that no code catches is written to the log and then handed to React Native's handler, which crashes the app on a fatal error, so Google Play reports it as it reports the existing Bloom Reader's crashes. No crash-reporting service. "Email error log" in the drawer sends the log to issues@bloomlibrary.org with expo-mail-composer, which uses Android's email intent. |
| 86 strings, translated through Crowdin, in 15 languages besides English | The same strings in the same 15 languages, read from the existing Bloom Reader's Crowdin file and converted to react-intl messages (`packages/web/src/l10n`). The few strings that only this app has are English only. |
| UI language follows the device | Follows the device. Shelf names follow the device's language, as in the existing Bloom Reader; book titles are still chosen in English. |
| Alpha and production flavors with separate application ids; published to Google Play | EAS channels exist. Nothing has been published. |

## Decisions needed

These Android features depend on Android itself. Each needs a decision for iOS, web and desktop: build an equivalent, or leave it out.

- Receive books via WiFi, which Android has. It needs UDP broadcast and a small HTTP server on the device.
- Receive books via USB and "Find lost books". Both depend on a public `Bloom` folder that a computer can write to.
- "Show Books on SD Card".
- Share Bloom Reader app on iOS, which has no APK to send. The dialog is shown there too, and its Share fails.
- Location in analytics.
- The device and project id for analytics ("Stats ID"), which the existing Bloom Reader reads from `deviceId.json` in the `Bloom` folder or from a dialog that a triple tap in the drawer opens.
- Whether a book that the existing Bloom Reader already holds on a phone should appear in this app when this app replaces it on that phone.

## Deliberate differences

- On iOS and Android, Bloom Library's WebView lies over the book list's WebView on one screen, whereas the existing Bloom Reader gives the library a screen of its own. The book list stays loaded underneath, so it keeps its download progress bar and the book it highlights, and the bar shows in the strip that the library leaves at the bottom while a download runs. Messages from both WebViews go through one gate, which checks the page that posted each and a per-launch secret (see "Bloom Library and downloads" above).
- A download from Bloom Library whose file name ends in `.bloomshelf` is saved as a shelf and appears in the list as one, highlighted like a new book. The existing Bloom Reader saves every download under the name `<fileName>.bloompub`, so a shelf from Bloom Library would not appear as a shelf there. The card for this work asked for downloaded shelves.
- A download that fails shows the toast "A problem occurred while downloading that book.", and leaves no file. The existing Bloom Reader shows that text only for a download URL with no file name, and says nothing when a download fails. Without the message, the progress bar would vanish with no reason given.
- Any Pashto device language (`ps`, `ps-AF`, `ps-PK`) shows the Pashto (`pbu`) strings, where the existing Bloom Reader shows them only for `ps-AF` (its `values-ps-rAF` copy) and English for the rest. A Pashto reader is better served by Pashto than by English.
- The phone app is called "BR Preview" and its identifier is `org.sil.bloom.reader.preview`, where the Android app is "Bloom Reader", `org.sil.bloom.reader`. A phone build of this project therefore installs beside the Android app and cannot replace or touch it. The web app, which no store lists, already has the title "Bloom Reader". Both change when this app is ready to replace the Android one; "Release" in `PLAN.md` lists what that takes.
- The drawer items whose features this app does not have yet are shown disabled, where the existing Bloom Reader's work. Each is enabled when its feature is built.
- A book that arrives over WiFi is checked, and added to the collection, as soon as it arrives, as a file sent from another app is; a book that cannot be read counts as a failed transfer. The existing Bloom Reader saves the file without a check, and adds the books to its list only when the WiFi screen closes. The highlight and the message still wait for the screen to close.
- The WiFi server writes a book only under a plain file name, in a folder of its own, and refuses a name with a folder in it, such as `../x`. The existing Bloom Reader writes the body to whatever path the request names below its books folder. Bloom Editor sends only a file name.
- An advertisement whose `protocolVersion` is not a number is ignored. On such a packet the existing Bloom Reader's listener thread stops, and the phone hears no more books until the screen opens again.
- The phone's name in the request falls back to its model when Android has no `device_name` setting, where the existing Bloom Reader sends none.
- The picture on the WiFi screen is four Material icons (a laptop, a book, an arrow and a phone), with the existing Bloom Reader's description for screen readers, in place of its `get_book_from_wifi.png`. This project adds no icon image files.
- A tap outside the rows ends a selection, as Back does. The existing Bloom Reader ends its action mode only through Back, the bar's close control, or by removing the last selected item. A tap on the empty part of the list does nothing there.
- A book or shelf that another app sends, or that the user picks, is highlighted in the book list with a download's sound and message. The existing Bloom Reader opens a book that another app sends, with no sound or message, and shows nothing for a book that it already has. The card for this work asked for the highlight.
- An opened book or shelf always takes the place of a file of the same name, as a download does. The existing Bloom Reader keeps the file that it has when that file is older than the one sent. The card for this work asked for the replacement.
- A `.bloomshelf` file that another app sends is added, and the intent filters have `.bloomshelf` patterns. The existing Bloom Reader has no such patterns, and ignores a shelf that reaches it through its MIME type filter. A `.bloombundle.enc` file is unpacked, where the existing Bloom Reader ignores it.
- A file that cannot be added is checked before anything is replaced, and leaves nothing behind. In a bundle, a book or shelf that cannot be read stops the whole bundle. The existing Bloom Reader keeps the entries that it unpacked before a bundle failed, and renames a book that cannot be read with the suffix `-BAD`. A bundle's entries are each saved by their own name without any folder, and an entry that is not a book or shelf is skipped; the existing Bloom Reader writes every entry under its full path.
- The messages for a file that cannot be added are toasts. The existing Bloom Reader shows a dialog, "Failed to import book.", for a file sent from another app, and the toast "Adding %1$s..." for each entry of a bundle as it unpacks; this app has neither.
- A book whose name is that of a book the app has plus a number, such as `The Moon (1).bloompub`, which a browser gives a repeated download, is added as a book of its own. The existing Bloom Reader's `FixDuplicate` puts it in place of `The Moon.bloompub` when both have the same `bookInstanceId`.
- Deleting a book also deletes its thumbnail and the unpacked copy of the book opened last, which is made again when a book is opened. The existing Bloom Reader leaves the cached thumbnail in `.thumbs`. Nothing else uses them once the book is gone.
- A book with no thumbnail shows the Material icon `LocalFloristOutlined`, where the existing Bloom Reader draws its own Bloom icon outline. This project adds no icon image files, and the repository holds no SVG of the Bloom icon.
- The app keeps, for each book, what bloom-player's activities store for their pages (`storePageData`, such as a quiz's answers), and gives it back in `restorePageData` when the book opens again, also after the app restarts. The existing Bloom Reader handles neither message, so its quizzes start empty each time. bloom-player sends the data for its host to keep, and the card for this work asked for it.
- A book that cannot be opened says "Unable to open book" (the existing Bloom Reader's `failed_to_open_book`, which that app never shows) and the book list stays. The existing Bloom Reader logs the error and leaves an empty reader open.
- When the app cannot prepare the book list or bloom-player as it starts, it says "Bloom Reader could not start. Close it and open it again." in place of the book list. The existing Bloom Reader has no such step; this app's WebView would otherwise show an empty page.
- The "Share Bloom Reader app" dialog and the dialog shown while a bundle is written show Material icons of phones, a book and an arrow, where the existing Bloom Reader shows its PNG pictures `share_apk` and `share_books`. The project adds no image files for icons.
- The files that sharing writes, the bundle and the copy of the APK, are deleted when the app next starts, and each is replaced by the next of its kind. The existing Bloom Reader deletes them when a list screen resumes and they are more than a day old. Both leave the file in place long enough for the app that the user chose to read it.
- The share sheet's title for one book, "Share <name>", uses the book's title, because the frontend knows a book by its id and title, not its file. The existing Bloom Reader uses the name of the book's file. Android 10 and later show no title on the share sheet.
- Analytics events are queued and sent by the app's own code (`packages/mobile/src/analytics`) in Segment's message format, not by Segment's Android library, which a React Native app cannot use. The queue keeps the library's limit of 1000 events, dropping the oldest, and is sent as the library sends it by default: once 20 events wait, or 30 seconds after an event arrives. Each event's context names the app, the operating system, the device's make and model, the screen, the locale and time zone, and `majorMinor`; unlike the library's, it has no device id, network or carrier, and its `library.name` is `bloom-reader-lite`. Each installation has a random id of its own, as the library gives one.
- "Application Updated" is sent when the version or the build number changes; Segment's library looks at the build number only. A phone that had a build of this app from before analytics sends "Application Installed" and "Install Attributed" on its first start with analytics.
- The reading report is saved again, with its reading time, when the app goes to the background, not only when Bloom Player sends a new one. A report whose book never closed then has the time read before the app stopped.
- The drawer's "Attempting to send reading stats..." line tries to send every 5 seconds while the drawer is open and the service cannot be reached. The existing Bloom Reader polls its library's counter every second, with no end, and sends "Check For Sending Events" only when it cannot tell whether an event waits; this app's queue always knows, so it sends that event exactly when nothing waits.
- Analytics show no "Using Test Analytics" message in test builds, read no `UseTestAnalytics` file and do not turn themselves off in Firebase Test Lab. This app's builds have no `Bloom` folder to read the file from and are not run in Test Lab, and nearly all of them use the test source, so the message would show at every start.
- The drawer has the item "Email error log", and the app keeps a log of errors in a file to send with it. The existing Bloom Reader writes its errors only to Android's system log, which the team cannot get from a user's phone, and learns of crashes from Google Play's console. This app's errors happen mostly in JavaScript, where an error that the app catches never reaches Google Play, so without the log the team would not hear of them. The email goes to issues@bloomlibrary.org with the subject "Bloom Reader Error Log", the address and subject of the earlier React Native Bloom Reader, from which this project grew.
