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

Decisions 1, 4 and 6 have since been looked at more closely. "Analytics on iOS: which Segment sources", "Receive books
from a computer on iOS" and "Links to other sites on iOS" below replace the recommendations given for them in this list.

## Analytics on iOS: which Segment sources

Added 2026-12-22. Andrew decided that iOS sends analytics to Segment. This section answers the question that was left
open: should iOS use the three Segment sources that Android uses (test, beta and production), or sources of its own?
No analytics service was queried for it (not Segment, Mixpanel or the stats database). Everything here comes from
repositories: `BloomBooks/analytics-postgreSQL` at `bf37026`, `BloomBooks/bloom-analytics-collector` at `4278ed1`,
`BloomBooks/bloom-player` at `36a230a`, `BloomBooks/BloomReader-RN` at its last commit (2019-07-11),
`sillsdev/app-builders` at `968fc42fd`, and the analytics research in `docs/research-analytics.md` on the branch
`BL-17544-analytics-research`.

**Recommendation: iOS uses the same three sources as Android, chosen by the same rule (`writeKeyFor` in
`packages/mobile/src/analytics/segment.ts`).** With the same sources, an iPhone reader counts in Bloom Library's
statistics, in partners' reports and in the LangTech metrics from the first event, and nothing downstream has to
change. With sources of its own, an iPhone reader counts nowhere until the stats database and Mixpanel are changed.

### Is there something iOS-specific to reuse?

No. Nothing that I could read is an iOS Segment source or an iOS analytics set-up that this app could take over.

- **The stats database has no iOS schema.** Segment loads each source into a schema of its own. The schema dump
  (`bloomsegment.schema.backup`) creates `bloomapp`, `bloomlibrary_org`, `bloomlibrary_test`, `bloomreader`,
  `bloomreaderbeta`, `bloomreadertest`, `common`, `hearthis` and `pdfdropletapp`, and none of them is for an iOS app.
  The dump is from 2021 or later and Segment's own list of sources was not read, so a source that was made since and
  never given views is not ruled out.
- **The LangTech collector knows three Mixpanel projects**: `bloomEditor`, `bloomReaderRelease` and `bloomLibrary`
  (`config/mixpanel-projects.json`). None is for iOS.
- **The BloomBooks organization has no iOS app.** Of its 73 repositories, none has Swift or Objective-C as its main
  language. `BloomBooks/BloomReader-RN`, the React Native attempt of 2019, has an `ios` folder and used
  `@segment/analytics-react-native` with one set of three write keys for both platforms; they are the same three keys
  that this app holds (compared by program, not printed). Its code always used the test key, with a "TODO - use the
  appropriate key". So the one earlier Bloom Reader for iOS planned to share Android's sources.
- **Bloom books that are read on iPhones today already arrive without an iOS source.** Apps that Reading App Builder
  builds, for Android and iOS, show Bloom books in Bloom Player, and Bloom Player reports the reading itself to Bloom
  Library's Segment source with `host` set to `readerapp`. `common.process_reading_overview` counts those readers as
  `userAppCount` by `host`, and its comment calls the source name "cruft": "what that actually means is the Android
  sdk vs the js one". So the existing statistics separate products by a property of the event, never by a source per
  operating system.
- **SIL's App Builders have nothing shared to reuse.** Apps built with Scripture App Builder, Reading App Builder and
  Dictionary App Builder send analytics to accounts that each publisher sets up. The providers in the code are
  Firebase, Amplitude, Matomo, an S3 digest, a Faith Comes By Hearing digest and Facebook
  (`AnalyticsProviderType.java`); Segment is not one of them. The public resource pages name only Firebase
  (https://software.sil.org/readingappbuilder/resources/). Which of those providers the iOS apps support was not
  confirmed: the builder has build messages for a Firebase configuration file for iOS, and the other providers' iOS
  code was not found in the checkout.

### What each choice means

| | The same sources as Android | Separate iOS sources |
|---|---|---|
| Stats database | iOS events land in the tables of `bloomreader`, `bloomreaderbeta` and `bloomreadertest`, which already have the insert triggers that work out the city and country. No view changes | Segment makes a new schema for each new source. Each needs the triggers (`bloomreaderbeta` has 13), and `v_pages_read_raw`, `v_book_or_shelf_opened_raw`, `v_comprehension_raw` and `v_request_gps_raw` each need another `UNION ALL` branch. The repository's README says that changing these views means dropping and recreating every view that depends on them, with their indexes and grants |
| Bloom Library's statistics | `common.mv_pages_read` takes the rows as source `bloomreader`, so `userBloomReaderCount` and `readsBloomReaderCount` include iPhone readers, as do the reading locations and the per-book events | iPhone readers are missing until the views above are changed. After that, the same as the other choice |
| Partners' reports | The partner slices (`v_pages_read_covicef`, `v_pages_read_yrt`, `v_pages_read_rise` and the others) select from the same view, so a project's iPhones appear beside its Android phones, with the Stats ID in `device_project_hardware_code` | Missing until the views are changed |
| LangTech metrics | The collector counts every event in the Mixpanel project `bloomReaderRelease` as Bloom Reader (bucket `all`), so iPhone users count as Bloom Reader's active users and their countries and languages count too. This holds if Segment forwards the production source to that project, which the analytics research presumed and nobody has checked | A new source needs its own connection to Mixpanel. Connected to the same project, the result is the same as the other choice. Connected to a new project, `mixpanel-projects.json` and `src/metrics.ts` need a fourth project, and a person who uses both an iPhone and an Android phone is still two users either way |
| Telling iOS from Android | By `context.os.name` ("iOS") and `context.device.type` ("ios"). The tables have the columns `context_os_name` and `context_device_type`, and Mixpanel records the operating system. No current view selects or filters on either column, so a split by platform in Bloom Library's statistics needs one column added to the raw views when somebody asks for it | By schema, and the views would have to carry that through as a new column anyway |
| Cost in Segment | None expected: the analytics research notes that Segment bills mainly by monthly tracked users, and the users are the same people under either choice. The plan itself was not read | The same, with three more write keys to keep |

No view filters by operating system or by source type today. `v_pages_read_raw` separates only `release` from `beta`
(the `channel` column), and `common.mv_pages_read` separates only `bloomreader` from `bloomlibrary`. So neither choice
breaks a filter, and the same sources need no change at all.

### What iOS has to send for the shared views to work

These come from the analytics research and hold for iOS as for Android. Check them on one real event from an iPhone,
in Segment's debugger for the test source.

- `context.timezone` must be an IANA name. `v_pages_read` computes `date_local` from it, and every statistics function
  of Bloom Library filters by `date_local`; an event without it drops out.
- `context.app.build` must be a number, because `context_app_build` is a `bigint` column. The iOS build number in
  `app.config.js` is "1" today; a build number such as "1.2" would not load.
- `context.traits.userId` must carry the Stats ID, or partners lose their per-device column (issue 1 of the analytics
  research; the fix is shared code).
- `context.os.name` and `context.device.type` must be right, because they are the only fields that tell the platforms
  apart. `context.library` is `analytics-android` `4.11.3` on Android on purpose; nothing reads it, so iOS can send the
  same value or `analytics-ios`. Sending the truth costs nothing.
- Before this app replaces the existing Bloom Reader, the analytics research recommends that every preview build sends
  to the test source. The same holds for iOS preview and TestFlight builds, so that testers do not count as readers.

Bloom Reader's installs in the LangTech metrics come from the Play Console, not from Segment. iOS installs would come
from App Store Connect, which the collector does not read; that is the same under either choice.

### Where I could not confirm

- Whether Segment's workspace already holds a source for iOS. Segment was not queried, by instruction. The schema dump
  and the repositories show none.
- Whether the production source is forwarded to the Mixpanel project `bloomReaderRelease`, and whether a second source
  can be attached to that project with no other change. Both are settings in Segment.
- Which analytics providers the App Builders' iOS apps support. This does not change the recommendation, because none
  of them is Segment or shared with Bloom.

## Receive books from a computer on iOS (tentative decision)

Added 2026-12-22. **Tentative decision: Andrew treats the design below as "we will do that, but might change our
minds".** It replaces item 4 of "Decisions to confirm" and the row "The Files app..." of "Getting books in: the iOS
ways". Nothing here was tried on a device; the statements about iOS come from Apple's documentation and support pages,
and the ones that I could not confirm there are marked.

### What the existing Bloom Reader and Bloom Editor do

The existing Bloom Reader has no USB code. Bloom Editor's "Send over USB Cable" finds an Android device that is set up
for file transfer (MTP), and copies the book into a folder named `Bloom` in the phone's shared storage
(`AndroidDeviceUsbConnection.cs`). The drawer item "Receive books via USB" only gets the app permission for that
folder and then says "Bloom Reader is ready to receive books via USB cable from the Bloom Editor program". "Find lost
books" exists because books can sit in that folder while the app has no permission to read it.

Bloom Editor cannot send to an iPhone over a cable. To a Windows computer without Apple's software, an iPhone on a
cable shows only its photos, never an app's files, and Bloom Editor's progress message says that it is "Looking for an
Android device connected by USB cable and set up for file transfer (MTP)". Bloom Editor even
warns its users, under the heading "USB is Difficult", that they "may need to get the right cable, install phone
drivers on your computer, or modify settings on your phone". So for an iPhone, the Bloom Editor user's starting point
is the third choice in Publish > BloomPUB, "Save BloomPUB File", which puts a `.bloompub` file on the computer. Bloom
Editor runs on Windows, so the computer is nearly always a Windows one. The question is then how that file gets from
the computer to the app.

### The ways a file gets from a computer to an iPhone, and what the app must declare for each

| Way | Works from | Needs internet | What the user does | What the app must declare |
|---|---|---|---|---|
| A cable, with Apple's file sharing | A Mac with macOS Catalina or later (Finder); Windows with the Apple Devices app from the Microsoft Store (older set-ups: iTunes) | No | Connects the phone, selects it, opens the Files tab (Finder) or Files in the sidebar (Apple Devices), and drags the file onto the app's name. Apple: "The files are immediately transferred to the device and are available using the app" | `UIFileSharingEnabled` true. The file arrives in the top of the app's `Documents` folder with no word to the app, so the app has to look there |
| AirDrop | A Mac only | No | Shares the file to the phone; the iPhone offers the apps that take that type | The document types of the "Open in" row of "Getting books in: the iOS ways": `CFBundleDocumentTypes` and `UTExportedTypeDeclarations`. Without them the iPhone does not offer this app |
| A cloud drive (iCloud Drive, OneDrive, Google Drive, Dropbox) | Windows and Mac | Yes, on both | Puts the file in the drive on the computer. On the phone, taps it in the Files app or in the drive's app and chooses this app; or uses this app's "Open BloomPUB file" and picks it | For the tap: the document types. For "Open BloomPUB file": nothing, since the drawer item already opens the system's document picker (`File.pickFileAsync` in `openFiles.ts`) |
| Email, WhatsApp or another chat app, sent to oneself | Windows and Mac | Yes, on both | Taps the attachment on the phone and chooses this app | The document types |
| A USB drive plugged into the phone | Windows and Mac | No | Copies the file to the drive, plugs the drive into the phone, and picks the file with "Open BloomPUB file" or taps it in the Files app | Nothing for the picker; the document types for the tap. An iPhone with USB-C takes a drive directly and one with Lightning needs an adapter; I did not confirm Apple's requirements for this |
| WiFi from Bloom Editor | Windows | No (a shared WiFi network) | As on Android | The native module and Apple's multicast entitlement of "Getting books in: the iOS ways" |
| The Files app's own folder for this app ("On My iPhone > Bloom Reader") | The phone itself, as a place to save into | No | Saves or moves a file into that folder from another app | `UIFileSharingEnabled` and `LSSupportsOpeningDocumentsInPlace` both true. This pairing is what developers report; Apple's reference pages for the two keys do not state it, so I could not confirm it from Apple |

Two facts about these keys decide the design.

- **`LSSupportsOpeningDocumentsInPlace` cannot be false for one route and true for another.** Apple describes it as
  "whether the app may open the original document from a file provider, rather than a copy of the document". When it
  is false, iOS hands the app a copy of a tapped file in `Documents/Inbox`, which the app's JavaScript can read like
  any file. When it is true, iOS hands the app the original, where it lies in iCloud Drive or another app's storage,
  behind a permission that the app must open and close around its reading. Whether React Native's `Linking` and
  expo-file-system can read such a file has not been tried. The audit's table above asked for false in its first row
  and true in its second without saying that they conflict.
- **`UIFileSharingEnabled` shows the whole `Documents` folder.** Apple: "If you set this key to YES, your app can
  share files with the user. Place the files in a Documents folder located in the app's home directory." This app
  keeps its collection there on iOS: `Books`, `thumbs`, `bl-downloads` and `bloomreader-errors.log` are all under
  `Paths.document` (`packages/mobile/src/constants/Locations.ts`, `util/ErrorLog.ts`). With the key on and nothing
  else changed, a person looking at the phone from Finder or Apple Devices sees those folders and can delete them.

### The design

1. **Declare the document types, with `LSSupportsOpeningDocumentsInPlace` false.** This is item 2 of "Everything
   else, in order" (S), unchanged. It makes AirDrop, cloud drives, email, chat apps and a tap in the Files app work,
   and it is the route that most iPhone users will find by themselves, because it is how every other file reaches an
   app on an iPhone.
2. **Keep "Open BloomPUB file" and "Open BloomBundle file" as they are.** They already reach everything that the
   Files app shows, a USB drive and the cloud drives included. Try them once on an iPhone, as the audit said.
3. **Set `UIFileSharingEnabled` true, and treat the top of `Documents` as the existing Bloom Reader treats the `Bloom`
   folder.** At each start, and each time the app returns to the front, the app looks at the top level of `Documents`
   for `.bloompub`, `.bloomd`, `.bloomshelf` and `.bloombundle` files, adds each one through the import that "Open
   BloomPUB file" uses, and highlights the newest, as a book received over USB is highlighted on Android. A
   `deviceId.json` put there gives the Stats ID, as the one in the `Bloom` folder does on Android. This is the only
   route that works from a Windows computer with no internet and no extra hardware, which is the situation that
   "Receive books via USB" serves on Android. Size: S to M.
4. **On iOS, keep the app's own files out of `Documents`**, in the folder that Apple gives for an app's support files
   (`Library/Application Support`, which iOS backs up like `Documents`; whether expo-file-system gives its path
   directly was not checked), so that file sharing shows only what the user put there. Do
   this before the first build that testers keep books in, because after that it needs a step that moves each
   tester's books. Size: S now.
5. **One drawer item on iOS, "Receive books from a computer", in the place of "Receive books via USB".** It looks in
   `Documents` at once, and then shows a short dialog: save the book from Bloom Editor with "Save BloomPUB File";
   then either connect the phone by cable and drag the file onto Bloom Reader in Finder (Mac) or Apple Devices
   (Windows), or send the file to the phone and tap it. The strings are new, so they go to Crowdin for the seven
   languages. Size: S.
6. **No "Find lost books" on iOS.** A book cannot be lost in the way that the item repairs: the app needs no
   permission to read its own `Documents` folder, and it looks there at every start.

Not in the design: showing this app's folder in the Files app ("On My iPhone > Bloom Reader"). It needs
`LSSupportsOpeningDocumentsInPlace` true, which puts step 1 at risk for no route that a user needs, since a file that
is already in the Files app can be tapped. Also not in the design: any change to Bloom Editor. Its "Send over USB
Cable" stays an Android feature, and "Save BloomPUB File" needs no change.

Steps 1 and 2 are the first TestFlight build's share. Steps 3 to 6 are one piece of work of about a week, and they
replace item 8 ("The Files route") of "Everything else, in order".

### Alternatives

- **No cable route at all: steps 1 and 2 only, and no drawer item.** This is the least work, and it is how most iOS
  apps take files. A user with a Windows computer and no internet is then left with a USB drive or with WiFi from
  Bloom Editor once that exists. Choose this if iPhone users turn out to have internet where Android users do not;
  nobody has measured that.
- **The audit's first proposal: both keys true, with the folder visible in the Files app.** It adds a place to save
  into on the phone. It costs the risk described above for every "Open in", and it needs a check on an iPhone that
  the app can read a file in place before anything else is built on it.
- **Let Bloom Editor send to an iPhone itself.** A cable needs Apple's device protocol on Windows, which is far more
  than the existing Bloom Reader's USB support ever was. WiFi from Bloom Editor (item 9) is the route that serves
  this, and Bloom Editor's users already know it.
- **Leave the collection in `Documents`** and accept that file sharing shows `Books`, `thumbs`, `bl-downloads` and
  the error log. It saves step 4 and lets a user copy books off the phone, but one deleted folder loses the
  collection.

### What would change this decision

- A trial on an iPhone showing that a tapped file does not reach the app with `LSSupportsOpeningDocumentsInPlace`
  false, or that "Open BloomPUB file" cannot pick a `.bloompub`.
- Testers who do not find or cannot install Apple Devices on Windows, which would make the cable route as hard as
  Bloom Editor says USB is on Android. Then the first alternative is the better one.
- Apple granting the multicast entitlement quickly, which would make WiFi from Bloom Editor the offline route and the
  cable route less needed.

## Links to other sites on iOS

Added 2026-12-22. Andrew decided: on iOS, links from Bloom Library to other sites open outside the app only if that is
standard practice; on Android they never do, as in the existing Bloom Reader. This section replaces item 6 of
"Decisions to confirm".

**It is standard practice, so on iOS they open outside the app. Recommendation: open them in Safari.**

### Is it standard practice?

Yes, as a convention that Apple's own documentation describes, though no rule of App Review requires it.

- Apple's documentation splits the two jobs. `SFSafariViewController` is what an app presents "to let people view
  websites from anywhere on the internet without leaving your app", and "if you need to customize the controls of the
  web interface, or you want to interact with content in that interface, display the content using a WKWebView object
  instead" (https://developer.apple.com/documentation/safariservices/sfsafariviewcontroller). An app's own site, which
  it talks to, belongs in a `WKWebView`; other people's sites belong in Safari's interface. This app's Bloom Library
  screen is the first kind: the app listens to it for downloads and titles.
- The App Review Guidelines do not say where a link must open. The sentences that touch it are 2.5.6, "Apps that
  browse the web must use the appropriate WebKit framework and WebKit JavaScript", and the rule that a
  `SafariViewController` must be visible and must not be used to track people
  (https://developer.apple.com/app-store/review/guidelines/). I found no guideline that forbids other sites in an
  app's own `WKWebView`.
- What pushes apps to the convention is the age rating, below, together with what a bare `WKWebView` lacks: this app's
  Bloom Library screen has no address field, so a user who has followed a link to another site cannot see where they
  are, and has only the app's Back button.

### What "Unrestricted Web Access" requires

It is a question in App Store Connect's age-rating form, and it requires nothing of the code; it asks what the app
lets a user do. Apple's page of rating values
(https://developer.apple.com/help/app-store-connect/reference/age-ratings-values-and-definitions/) defines it, as the
page was read for this report through a summarizing tool, as: users can navigate to any webpage within the app or
freely browse the web, which may include an embedded browser or a browser app. Check the exact words on the page
before answering the form.

- An app that answers yes is rated 16+ under the ratings that Apple brought in with its version 26 systems, and 17+
  on earlier systems ("Unrestricted web access, such as with an embedded browser"). Bloom Reader is an app of
  children's books, so either rating would be wrong for it, and parental controls that limit apps by age would hide
  it from the children it is for.
- While the Bloom Library screen keeps every link in the app, a user can leave Bloom Library by a link (a publisher's
  site, a licence page) and go on from there to anywhere. That is navigating to any webpage within the app, so the
  honest answer is yes.
- When the screen loads only Bloom Library's pages and passes every other link to Safari, the answer is no. Safari is
  a separate app with its own rating and its own parental controls.

### Safari or SFSafariViewController?

Safari.

- **The app already does it.** Links with `external=true` go to the device's browser through `opensInDeviceBrowser`.
  Sending links to other hosts the same way is a rule about hosts in `onShouldStartLoadWithRequest`, with no new
  library. `SFSafariViewController` would need expo-web-browser added to the app.
- **It makes the age-rating answer plainly no.** A page in `SFSafariViewController` is shown inside the app, and its
  links lead anywhere. Whether Apple counts that as web access within the app is not stated on the pages read here, so
  it is a question that Safari avoids.
- **Parental controls and the user's own settings apply in full** in Safari. Apple says that
  `SFSafariViewController` supports "Reader, AutoFill, Fraudulent Website Warning, and content blocking"; I did not
  confirm how Screen Time's website limits treat it.
- **What Safari costs**: the user leaves the app, and returns by the "Bloom Reader" link that iOS shows at the top
  left of Safari, or by the app switcher. `SFSafariViewController` keeps the user in the app with a Done button, which
  is smoother. If testers lose their way, changing to `SFSafariViewController` later is a small change, once the
  age-rating question about it is settled.

The rule to build, on iOS only: a link whose host is `bloomlibrary.org` or one of its subdomains (the alpha and
development sites included) loads in the app; any other `http` or `https` link opens in Safari and the screen stays
where it was. A page of Bloom Library that needs another host inside the app, such as a sign-in page, would need an
exception; the pages under `app-hosted-v1` were not checked for one. Record the rule under "Deliberate differences" in
`docs/android-reference/README.md` when it is built, since Android keeps every link in the app. Size: S.
