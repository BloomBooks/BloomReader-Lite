# Research: what the iOS app does, and what it should do (BL-17544)

Written 2026-12-22. Research and testing only; no product code, Expo, Apple or BrowserStack setting was changed for it.
It compares the iOS build of master (`244a594`, which includes the background downloads of PR 71) with the existing
Bloom Reader (source at commit `1b616ee`, described in `docs/android-reference/`) and with this app on Android.

"The existing Bloom Reader" is the Android app at https://github.com/BloomBooks/BloomReader. "This app" is the code in
`packages/web`, `packages/shared` and `packages/mobile`.

## Summary

- On iOS, everything that is shared already works or should: the book list, shelves, selection and delete, the
  reader, Bloom Library, downloads in the front, the drawer, and the UI in the device's language. On a
  real iPhone 17 with iOS 26.6, the sample book opened and its pages turned, and a 20.6 MB book downloaded from Bloom
  Library, was listed and opened (see "Evidence").
- Every way of getting a book in that is not Bloom Library is missing on iOS. That matters most, because the existing
  Bloom Reader's users get most of their books from Bloom Editor over WiFi, from a computer over USB, or from another
  phone. The iOS equivalents are "Open in" from the Files app, Mail and chat apps, AirDrop and the share sheet, which
  need only an Info.plist change (the JavaScript side already accepts `file://` URLs); and WiFi from Bloom Editor,
  which needs a native module and an entitlement that Apple must grant.
- The drawer shows three items on iOS that have never been tried there: "Open BloomPUB file", "Open BloomBundle file"
  and "Email error log". Share in the selection bar is also shown. Nothing in the code keeps them from working.
- iOS sends no analytics, so readers on iPhones do not count in Bloom Library's statistics or in partners' reports.
- Background downloads on the iPhone: a download went on while the app was in the background and the book was in
  the list when the app was opened again, but without the "Book download is complete" bar or the highlight. A download
  whose app was terminated mid-way was lost; whether the failure message showed is not settled by the screenshots. The
  library that this app uses keeps
  each download's absolute destination path, so a download that ends after an app update can fail if iOS moves the
  app's data container; BrowserStack cannot install an update during a session, so that case is from the code only.
- Before the first App Store submission: privacy labels and a privacy manifest, the export-compliance key, the iPad
  layout question (the app is portrait-only on a device family that expects every orientation), and the
  "Unrestricted Web Access" answer, because the Bloom Library WebView follows links to any site.

## How this was checked

1. Reading the code of master, `docs/android-reference/` (with `differences.md` from PR 74's branch
   `BL-17544-differences-doc`), and the research reports on the branches `BL-17544-analytics-research`,
   `BL-17544-app-sharing-research` and `BL-17544-ota-research`.
2. The iOS Simulator workflow on master: run [51135400187](https://github.com/BloomBooks/BloomReader-Lite/actions/runs/51135400187)
   got a machine but hung for an hour at "Install the app in the simulator" and was cancelled, so it ran no script.
   The retry, [51152807574](https://github.com/BloomBooks/BloomReader-Lite/actions/runs/51152807574), was cancelled
   after 5 minutes, when another run on master took its place:
   [51153898382](https://github.com/BloomBooks/BloomReader-Lite/actions/runs/51153898382) was sent to the macos-26
   fallback, whose job was cancelled after 15 minutes without starting. So the simulator ran nothing on master today,
   and every "Works" below comes from the iPhone. The last run that passed on master was
   [50977338635](https://github.com/BloomBooks/BloomReader-Lite/actions/runs/50977338635), earlier on 2026-12-22,
   before PR 71: the sample book and the download script.
3. One BrowserStack real iPhone, an iPhone 17 with iOS 26.6, running the alpha `.ipa` that the Local Build workflow
   made from master (run [51135801535](https://github.com/BloomBooks/BloomReader-Lite/actions/runs/51135801535), artifact `BloomReader-ios-alpha`; no EAS cloud build, and the workflow only
   read the stored ad-hoc profile). Three Maestro sessions, 31 device-minutes in all:
   - Build `ce1c41f4` (873 s, passed): `read-sample-book` and `download-book` from `packages/mobile/e2e`, then three
     downloads that the app left in different ways. Its network setting (`customNetwork`) had no effect, so each of
     those downloads had finished before the app left, and that half answers nothing.
   - Build `1e0c1b99` (267 s, failed): with BrowserStack's `3g-umts-good` network profile, the search for the
     language Adele typed before Bloom Library's page was ready. A test problem, not the app's.
   - Build `71c4b697` (737 s, passed): the same profile. A download of the 20.6 MB book "Ɛfɩya Ɛfɩya" was ended at
     about 30% by `stopApp`, and another was left at about 45% by going to the home screen; each time the app was
     away 5 minutes and was then started again.

   The flows are not in the repository; they were the two scripts above plus about 60 lines that start a download,
   leave the app and screenshot the book list after it is opened again.

### Evidence

| What | Where it was seen |
|---|---|
| Book list with the sample book; logo, button and row as on Android | iPhone, `1-book-list` |
| Sample book opens, two page turns, the top bar, Back to the list | iPhone, `2-cover` to `4c-back-at-book-list` |
| Bloom Library: languages, search, a language's books, a book's page | iPhone, `5-library-languages` to `7-library-book` |
| Download in the front: progress bar with Cancel, "Book download is complete" with READ NOW, the book in the list with the talking-book icon, the book opens | iPhone, `k1-terminate-a-downloading`, `8-after-download` to `10-downloaded-book-open` |
| App terminated during a download | iPhone, build `71c4b697`, `s1-terminate-*` |
| App in the background during a download | iPhone, build `71c4b697`, `s3-home-*` |
| iOS Simulator workflow | No run reached the scripts today (see "How this was checked") |

## Feature by feature

"Works" means seen working on iOS, in the simulator or on the iPhone. "Should work" means the code has no iOS gate
and uses only cross-platform libraries, but nobody has tried it on iOS. "Missing" means iOS lacks something that the
existing Bloom Reader has and that iOS could have. "Does not apply" means iOS has no such thing.

### Book list and shelves

| Feature | Existing Bloom Reader | This app on Android | This app on iOS | Evidence |
|---|---|---|---|---|
| Book list, sort, thumbnails, talking-book icon | Yes | Yes | Works | Simulator screenshot `1-book-list` |
| Sample book "The Moon and the Cap" on first run | Yes | Yes | Works | Simulator, iPhone |
| Shelves (`.bloomshelf`), shelf screen in the shelf's colour | Yes | Yes | Should work (shared web code) | None on iOS |
| Long press to select, Delete | Yes | Yes | Should work | None on iOS |
| Share one book (`.bloompub`) or several as a `.bloombundle` | Yes | Yes | Shown, should work: `expo-sharing` opens the iOS share sheet. But iOS has no type for `.bloompub` (no exported UTI), so a receiving iPhone does not offer this app for it | Code: `packages/mobile/src/storage/sharing.ts`; `app.config.js` has no `UTExportedTypeDeclarations` |
| Highlight, sound and message for a new book | Yes | Yes | Works for a download | iPhone screenshot |
| "Check for Lost Books" row, `Bloom` folder | Yes | First-run dialog | Does not apply (no shared public folder on iOS) | `appCapabilities.ts` |
| "Show Books on SD Card" | Yes | Yes | Does not apply | |

### Reader

| Feature | Existing Bloom Reader | This app on Android | This app on iOS | Evidence |
|---|---|---|---|---|
| Open a book, turn pages, back to the list | Yes | Yes | Works | Simulator `2-cover` to `4c-back-at-book-list`; iPhone |
| Analytics from Bloom Player (`sendAnalytics`, progress report) | Yes | Yes | Missing: received and dropped, because analytics do not start on iOS | `appAnalytics.ts:51` |
| Landscape books turn the screen; lock for books that cannot rotate | Yes | Yes | Missing: the app is locked to portrait, so a landscape book shows small | `app.config.js` `UISupportedInterfaceOrientations`; `readerScreenDevice.ts` does nothing |
| Hide the status bar while reading | Yes | Yes | Missing (the navigation bar does not apply) | `readerScreenDevice.ts` |
| Pause and resume when the app leaves and returns | Yes | Yes | Should work (shared) | |
| Andika fonts under `/host/fonts/` | Yes | Yes, from the app origin | Yes, copied beside Bloom Player | `hostFonts.ts` |
| Refuse requests for files outside the book | Yes | Yes | Missing: the WebView may read any file in the cache, and a book's script can reach the book list and the bridge (`file://` pages) | `PLAN.md`, "Behind the scenes" |
| Message for a console error in a book's activity | Yes | Yes | Missing: react-native-webview on iOS reaches only the main frame | `PLAN.md` |
| Video in a book plays in the page | Yes | Yes | Not checked. `allowsInlineMediaPlayback` is not set, so on an iPhone a video is likely to open in the full-screen player | `WebviewHost.tsx` |
| WebView version check | Yes | Yes | Does not apply (WKWebView comes with iOS) | `NativeScreens.tsx` |
| Reopen the book after the system ended the app | Yes | Yes | Missing on iOS; low value | `reopenBook.ts`, `withActivityRecreated` is Android only |

### Bloom Library and downloads

| Feature | Existing Bloom Reader | This app on Android | This app on iOS | Evidence |
|---|---|---|---|---|
| Bloom Library screen, Back, My Books, title | Yes | Yes | Works; the title changes only on navigation | Simulator `5-library-languages` to `7-library-book` |
| `close_keyboard` | Yes | Yes | Missing: taken and ignored | README, "Bloom Library and downloads" |
| Links with `external=true` open in Safari | Yes | Yes | Should work (shared host code) | |
| Other links stay in the app's WebView | Yes | Yes | Yes. This decides the App Store's "Unrestricted Web Access" answer (see "App Store") | `WebviewHost.tsx` `onShouldStartLoadWithRequest` |
| Download, progress bar, Cancel, "Book download is complete" | Yes | Yes | Works in the front | Simulator `8-after-download` to `10-downloaded-book-open`; iPhone |
| Download goes on in the background | Yes | Yes | See "Background downloads on a real iPhone" | iPhone |
| Production site for beta and release builds | Yes | No (alpha site in every build) | No | `PLAN.md` |

### Getting books in by other routes

| Feature | Existing Bloom Reader | This app on Android | This app on iOS | Evidence |
|---|---|---|---|---|
| Open `.bloompub`, `.bloomd`, `.bloomshelf`, `.bloombundle` sent from another app | Yes | Yes | Missing: no `CFBundleDocumentTypes` or UTI declarations, so iOS never offers this app. The JavaScript side is ready: `sentFiles.ts` accepts `file://` URLs and `WebviewHost.tsx` listens to `Linking` | `app.config.js` |
| Drawer: Open BloomPUB file, Open BloomBundle file | Yes | Yes | Shown; should work through `File.pickFileAsync` (the iOS document picker) | `openFiles.ts` |
| Receive books via WiFi from Bloom Editor | Yes | Yes | Missing, and left out of the drawer. Needs a native module (UDP listener on 5913, UDP request to 5915, HTTP server on 5914), the Local Network permission and Apple's multicast entitlement | `modules/wifi-book-transfer` is Kotlin only |
| Receive books via USB into the `Bloom` folder | Yes | Yes | Does not apply as such; the iOS equivalent is file sharing from a computer (see "Recommended iOS feature set") | |
| Find lost books | Yes | Yes | Does not apply | |
| Bloom bundles | Yes | Yes | Should work once a bundle can reach the app (shared tar reader) | `packages/shared/src/books/bundle.ts` |

### Drawer, analytics, sharing the app, errors

| Feature | Existing Bloom Reader | This app on Android | This app on iOS | Evidence |
|---|---|---|---|---|
| Drawer header, version, About dialogs, Release notes | Yes | Yes | Works | Simulator, iPhone |
| Share Bloom Reader app (APK) | Yes | Yes (fails for Play installs, see the app-sharing research) | Does not apply as an APK; a link to the App Store is the equivalent, once the app has an App Store id | `appCapabilities.ts` gives iOS no `storeUrl` |
| Segment analytics, location, Stats ID, reading stats lines | Yes | Yes | Missing | `appAnalytics.ts:51` |
| Check Location Analytics (alpha) | Yes | Yes | Missing (goes with analytics) | |
| Email error log | No | Yes | Shown; should work where the Mail app has an account, else "Could not email the error log." | `expo-mail-composer` |
| Crash reports | Google Play console | Google Play console | App Store Connect's crash reports, from users who share analytics with developers | |
| UI in the device's language | Yes | Yes | Works; `CFBundleLocalizations` lists the shipped languages | `app.config.js` |
| App name in the device's language | Yes | Not yet ("BR Preview") | Not yet; needs `CFBundleDisplayName` per language | `PLAN.md`, "Release" |

## Background downloads on a real iPhone

PR 71's "Review by Fable" left three iOS cases for a device. Here is what the iPhone showed, and what the code of
react-native-blob-util 1.2.0 (`ios/ReactNativeBlobUtilBackground.swift`) says about each.

**1. A download that the user ended by force-quitting.** Maestro could not open the app switcher (its swipe from the
bottom edge left the app in front), so the user's own force-quit was not reproduced. What was reproduced is the
nearest thing: Maestro's `stopApp`, which terminates the app from the test runner, at about 30% of a 20.6 MB book.
iOS treated it as a force-quit: the download did not go on, and when the app started 5 minutes later the list held
only the sample book. No "A problem occurred while downloading that book." showed, either at once or 8 seconds later
(`s1-terminate-c-reopened`, `s1-terminate-d-reopened-later`); since the message shows for 3.5 seconds, a message
between those two screenshots cannot be ruled out, but none was seen. The library's code explains the outcome: iOS
reports a force-quit as a cancelled task, `didCompleteWithError` returns at once for a cancel ("A cancel is forget()'s
doing"), and the record stays "running" until the next `listTasks` marks it failed with "The background download is no
longer running". `resume` in `downloadBook.ts` lists that record, attaches to it and follows it into failure, so the
message should show for 3.5 seconds once the strip listens; the first screenshot was taken as soon as the list
appeared, probably just before that. So the iPhone confirms that the book is lost, and neither confirms nor rules out
the message. The session's video (BrowserStack build `71c4b697`, about 19:19:45 UTC) would settle it.

**2. Whether iOS marks failed a download that finished while the app was not running.** It did not. With the app
sent to the home screen at about 45%, the download went on in the system, and when Maestro started the app again 5
minutes later the book was in the list (`s3-home-c-reopened`). Maestro's `launchApp` ends the app before starting it,
so the app that saw the book in was a new process, as after a termination. But the strip showed nothing: no "Book
download is complete" bar, no READ NOW, and the row was not highlighted. On Android, PR 71's live checks show that bar
in the same situation. The likeliest cause: iOS woke the suspended app in the background when the download ended (the
library sets `sessionSendsLaunchEvents`), the app followed the download to its end and added the book there, and the
bar and highlight, held only in that process's memory, went with it when the process ended. The reader then has the
book but is not told. Holding the "complete" state on disk until the list has shown it would fix both platforms.

**3. A download that ends across an app update.** Not tested: a Maestro session on BrowserStack cannot install a
second build. From the code: the library stores each download's destination as an absolute path in
`Application Support/ReactNativeBlobUtil_background.json` (`record["path"]`), and on completion moves the file to that
path. Apple documents that an app's container path can change between launches and updates, and in practice the
container's UUID changes when an app is updated. Then `createDirectory` or `moveItem` fails, the record becomes
`failed`, the temporary file is deleted when the delegate method returns, and the book is lost with the failure
message. The fix is in the library: store the path relative to `NSHomeDirectory()` and resolve it when the download
ends, a patch of about ten lines (through `patches/`, as react-native-webview's is), with the same treatment wherever
it reads `record["path"]`. This app's own note in `bl-downloads` is already found by relative path at each start.

## Recommended iOS feature set

The existing Bloom Reader is a small app: a list, a reader, Bloom Library, and several ways to get books from people
who have no internet. iOS should offer the same, by the ways that an iPhone already has. Sizes: S is up to two days,
M up to a week, L up to two weeks, each with its tests and one BrowserStack or simulator check.

### Getting books in: the iOS ways

| Route on iOS | Stands in for | What it takes | Size |
|---|---|---|---|
| "Open in" from Files, Mail, WhatsApp and other apps; AirDrop; the share sheet | Opening a file sent from another app; sharing books phone to phone | `CFBundleDocumentTypes` and `UTExportedTypeDeclarations` in `app.config.js` for `.bloompub`, `.bloomd`, `.bloomshelf` and `.bloombundle` (each with its own identifier, such as `org.sil.bloom.bloompub`, conforming to `public.zip-archive` or `public.data`), `LSSupportsOpeningDocumentsInPlace` false so that iOS hands the app a copy, and emptying `Documents/Inbox` after the import. The JavaScript is ready. The same types make the share sheet of one iPhone offer this app on another, and AirDrop open the book in it | S |
| The Files app ("On My iPhone > Bloom Reader"), and a Mac's Finder or Windows' Apple Devices app over a USB cable | Receive books via USB; Find lost books | `UIFileSharingEnabled` and `LSSupportsOpeningDocumentsInPlace` true make the app's `Documents` folder visible there. The app then adds the books and shelves that appear in it at each start and return to the front, with the rules already in `packages/shared/src/books/lostBooks.ts`. The drawer item could keep its name and give iOS instructions | M |
| WiFi from Bloom Editor | Receive books via WiFi | A Swift version of `modules/wifi-book-transfer`: listen for UDP broadcasts on 5913, send the request to 5915, and answer HTTP on 5914 (Network.framework's `NWListener`), only while the screen is open. Needs `NSLocalNetworkUsageDescription` (iOS asks the user once) and Apple's multicast entitlement `com.apple.developer.networking.multicast`, without which iOS 14 and later deliver no broadcasts to the app. Apple grants that entitlement on request, through a form on the developer site, which can take days or weeks. The protocol rules and messages in `packages/shared` and `wifiReceive.ts` are reused | L, plus Apple's wait |
| The drawer's Open BloomPUB/BloomBundle file | The same | Already shown; try it once on the iPhone | - |

### Everything else, in order

1. **App Store basics** (M). A privacy manifest (`ios.privacyManifests` in `app.config.js`; Expo's own modules bring
   theirs, and the app's file-timestamp and `UserDefaults` reasons must be declared), `ITSAppUsesNonExemptEncryption`
   false, the privacy labels (below), and the age-rating answer for "Unrestricted Web Access", which is "yes" while the
   Bloom Library WebView keeps every non-`external=true` link in the app. Sending links to hosts other than
   `bloomlibrary.org` to Safari, as `opensInDeviceBrowser` already does for `external=true`, makes it "no" (S). Decide
   iPad (see "Decisions to confirm"). Real screenshots and the name "Bloom Reader", with `CFBundleDisplayName` in the
   seven translated languages (S, with the rename in `PLAN.md`).
2. **Getting books in by "Open in", AirDrop and the share sheet** (S), as above. The biggest gain for the least work.
3. **Download fixes found here** (S each): the library patch for the absolute path (case 3 above), and keeping the
   "complete" bar and highlight across a process that ends (case 2), which Android shares.
4. **Reader on iOS** (S to M): landscape books (allow every orientation and lock per book with
   expo-screen-orientation, as `readerScreenDevice.android.ts` does), the status bar hidden while reading, and
   `allowsInlineMediaPlayback` so that a book's video plays in the page (check with a book that has video). Also
   `close_keyboard` (blur the page's focused element by injected script).
5. **The app's origin on iOS** (L): the `WKURLSchemeHandler` that `PLAN.md` describes, so that a book's script can
   reach neither the book list nor the bridge, and the reader refuses files outside the book. This is the one
   security gap that iOS has and Android does not; do it before a public release.
6. **Analytics on iOS** (M), if decided: start `startAnalytics` on iOS, give `locationDevice.ts` an iOS device through
   expo-location (with `NSLocationWhenInUseUsageDescription`), show the reading stats lines and the Stats ID dialog
   (`readingStats` in `appCapabilities.ts`). The Stats ID's `deviceId.json` can arrive by the Files route above. The
   events and queue are shared and need no change. Apple's App Tracking Transparency prompt is not needed: the data
   is not used for advertising nor joined with other companies' data.
7. **Share Bloom Reader app** (S): on iOS the link to the App Store page alone, in the same dialog without the Share
   button, once the app has an App Store id. The app cannot pass itself to another iPhone; there is no iOS equivalent
   of the APK.
8. **The Files route** (M), as above.
9. **WiFi from Bloom Editor** (L). Ask Apple for the multicast entitlement at the start of this list, because of the wait.
10. Later, if wanted: the message for a console error in a book's activity (a native change to react-native-webview;
    M), and reopening the book after iOS ended the app (S; iOS rarely does that to an app in use).

Items 1 to 5 make a first TestFlight build that reads, downloads and receives books as an iPhone user expects: about
four to five weeks. Items 6 to 9 bring it to the existing Bloom Reader's set: about four weeks more, plus Apple's wait
for the entitlement.

### Privacy labels

With analytics as on Android: Location (precise, or coarse if chosen) and Identifiers (the Stats ID and the random
installation id) and Usage Data (reading events, downloads), each "used for analytics" and "linked to the user"
because of the Stats ID, not "used for tracking". Diagnostics: none collected automatically; the error log goes only
when the user emails it. Without analytics: "Data not collected". The analytics research (`BL-17544-analytics-research`,
issue 10) reaches the same list.

## Decisions to confirm

1. **Analytics on iOS: yes, to the same Segment sources?** Recommendation: yes, so that iPhone readers count in Bloom
   Library's statistics and partners' reports, with `context.os.name` telling them apart. With it: ask for the
   location as Android does, but accept the approximate location that iOS lets the user choose; Bloom's statistics
   use the city.
2. **Ask Apple for the multicast entitlement now?** Andrew would have to send the request from the team's Apple
   account. Recommendation: yes, early, because WiFi from Bloom Editor is how many readers get books, and the wait is
   Apple's. The alternative is a change to Bloom Editor so that a phone can find it without broadcasts (Bonjour, or a
   code to type), which iOS allows with the Local Network permission alone.
3. **iPad: keep `supportsTablet`?** iPadOS expects an app to support every orientation, and the App Store then wants
   iPad screenshots. Recommendation: keep it, and allow landscape (item 4 above), since books are often landscape.
4. **"Receive books via USB" and "Find lost books" on iOS: replace them with the Files route?** Recommendation: one
   drawer item, "Receive books from a computer", with instructions for the Files app and for Finder or Apple Devices;
   no "Find lost books", since iOS has no `Bloom` folder.
5. **"Share Bloom Reader app" on iOS: the App Store link only?** Recommendation: yes, once the app has an App Store id.
6. **Links in Bloom Library to other sites: open them in Safari?** Recommendation: yes; it keeps the age rating free of
   "Unrestricted Web Access", and the existing Bloom Reader's Bloom Library screen is meant only for Bloom Library.
   It would be a deliberate difference on Android too, or an iOS-only rule.
7. **A download ended by a force-quit**: this is an iOS rule and the book is lost. Recommendation: keep showing the
   failure message (confirm on the video that it shows), so the reader knows to download it again.
