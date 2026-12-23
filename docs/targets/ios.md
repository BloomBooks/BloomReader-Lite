# iOS

This file is the record of the iOS app: what is built, how it differs from the Android app and why, what nobody has run yet, and what is left to do. A PR that changes a feature updates this file.

iOS comes after [Android](android.md) is close to feature complete, and before [Electron on Windows](electron.md). The existing Bloom Reader (https://github.com/BloomBooks/BloomReader) runs only on Android, so iPhones have no Bloom Reader at all until this app ships. [decisions.md](../decisions.md#ios) has the decisions for iOS, made and pending, and the [iOS audit](../research/research-ios-audit.md) has the evidence for most of what is said here.

## Feature status

The table describes master on 2026-12-22, after [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76). "Done" means seen working on an iPhone. "Untried" means that the code is there and nothing in it keeps it from working on iOS, but nobody has tried it there.

| Feature | Status | What is missing, or worth knowing |
|---|---|---|
| Book list, thumbnails, sample book | Done | |
| Shelves; selecting and deleting books | Untried | |
| Navigation drawer and About dialogs | Done | The drawer leaves out the items that iOS does not have. |
| Reading a book, turning pages, returning to the list | Done | |
| Landscape books, and hiding the status bar while reading | Not built | The app is always portrait. |
| Bloom Library in the app | Partial | Links to other sites still open in the app, and are to open in Safari (decided). It also ignores the site's request to hide the on-screen keyboard. |
| Downloads | Partial | They work in the front and in the background. However, the user is not always told that a book arrived, and an app update can break a download. See "Downloads" below. |
| Opening files that other apps send | Not built | |
| "Open BloomPUB file" and "Open BloomBundle file" in the drawer | Untried | |
| Receiving books from a computer | Not built | The design is tentative. |
| Receiving books over WiFi from Bloom Editor | Not built | How to find Bloom Editor is a research question. |
| Sharing books | Untried | An iPhone that receives the file does not offer this app for it. |
| "Share Bloom Reader app" | Not built | Decided: it will share the link to the App Store. |
| Analytics, location and the Stats ID | Not built | Decided: iOS will send to Segment. Whether to the same sources as Android is [deferred](../decisions.md#ios). |
| Error log that the user can email | Untried | |
| The app's own origin, so that a book's script cannot reach the book list or the bridge | Not built | |
| iPad | Partial | The app declares support for the iPad, but only in portrait. |
| UI in the device's language | Done | |
| Right-to-left layout, and translations of the app's name | Deferred | Until before release, as on Android. |
| Automatic alpha builds | Deferred | Only the beta and release branches build iOS automatically. |

## How iOS differs from Android, and from the existing Bloom Reader

Each row compares the iOS app with this app on Android. Except where a row says otherwise, Android does what the existing Bloom Reader does; [android.md](android.md#how-this-app-differs-from-the-existing-bloom-reader) lists where it does not. "Platform rule" means that iOS does not allow the same thing or has nothing like it. "Not yet built" means that iOS should do the same as Android, or have an equivalent.

### Receiving books

| Feature | Android | iOS | Why |
|---|---|---|---|
| Book files sent from another app | Opens `.bloompub`, `.bloomd`, `.bloomshelf` and `.bloombundle` files from a file manager, a chat app or email. | iOS never offers this app for a book file, because the app does not declare the file types. The JavaScript that would add the file is there. | Not yet built. |
| Books from a computer over USB | Bloom Editor copies books to the phone's `Bloom` folder, and the app adds them. | Nothing; the drawer leaves the item out. The tentative design is an item "Receive books from a computer": the user saves the book from Bloom Editor as a file, and then drags it onto the app in Finder or Apple Devices, or sends it to the phone and taps it. | Platform rule: iOS has no public folder that a computer can write to, and Bloom Editor cannot send to an iPhone over a cable. |
| The `Bloom` folder, and finding lost books | "Find lost books" searches the folder that the user picks. | Left out of the drawer. | Platform rule: without a `Bloom` folder, no books are lost in it. |
| Books on an SD card | Reads books in place from the card. | Left out. | Platform rule: an iPhone has no SD card slot. |
| Books over WiFi from Bloom Editor | Works, through a Kotlin module. | Nothing; the drawer leaves the item out. | Not yet built. There is also a platform rule: an app hears Bloom Editor's broadcasts only with the multicast entitlement, which Apple grants on request. |
| Reading a book's title and picture as it is added | Reads single files straight from the zip, through Kotlin code. | Unzips the whole book into a temporary folder, so a downloaded book is unzipped twice. | Not yet built: iOS has no native code for it. |

### Downloads

| Feature | Android | iOS | Why |
|---|---|---|---|
| A download in the background | Android's DownloadManager runs it, with a notification. | A background URLSession runs it, with no notification. | Platform rule: each system has its own download service. |
| The user ends the app during a download | Swiping the app away does not stop the download; the book is added at the next start. | Force-quitting the app cancels the download, and the book is lost. The app is to say "A problem occurred while downloading that book." at the next start (decided). | Platform rule. |
| Being told that a download ended while the app was away | "Book download is complete" and the highlight show at the next start. | On the iPhone the book was in the list, but no message or highlight showed. The likely cause is that iOS woke the app to add the book and then ended it, and the message, held only in memory, was lost. | Not yet built: the message has to be kept on disk. |
| A download that ends after the app was updated | No fault is known. | The download can fail, because react-native-blob-util keeps the file's full path, and iOS can move the app's folder in an update. This comes from reading the code. | Not yet built: a patch of about ten lines to the library. |

### Reading and Bloom Library

| Feature | Android | iOS | Why |
|---|---|---|---|
| Orientation | The app turns with the device, and a book that cannot rotate is locked to its own orientation. | Always portrait, so a landscape book shows small. | Not yet built. |
| System bars while reading | The status bar is hidden, and the navigation bar shows and hides with Bloom Player's controls. | The status bar stays. There is no navigation bar. | Not yet built for the status bar; platform rule for the navigation bar. |
| Video in a book | Plays in the page. | Probably opens in iOS's full-screen player, because the setting for playing in the page is not on. Nobody has tried it. | Not yet built. |
| Message for an error in a book's activity | Shows "There might be a problem with an activity on this page or the next: ...". | Does not show. | Not yet built: react-native-webview on iOS reaches only the page's main frame. |
| The open book after the system ended the app | Opens again at its first page. | The app starts at the book list. | Not yet built, and of little value: iOS rarely ends an app in use. |
| WebView version check | Asks the user to update a WebView older than Chrome 54. | None. | Platform rule: the WebView comes with iOS. |
| A link in Bloom Library to another site | Stays in the app, as in the existing Bloom Reader, unless Bloom Library marks it `external=true`. | Today the same. It is to open in Safari, unless its host is `bloomlibrary.org` or a subdomain of it. | Decision: Safari is standard practice on iOS, and it keeps "Unrestricted Web Access" out of the age rating. Not yet built. |
| Hiding the on-screen keyboard when Bloom Library asks | Works. | The request is ignored. | Not yet built. |
| The library screen's title | Follows every change that the site makes. | Changes only when the site goes to another page. | Not yet built: the patch that reports each title is for Android only. |

### Sharing, analytics and updates

| Feature | Android | iOS | Why |
|---|---|---|---|
| "Share Bloom Reader app" | Sends the app's own APK, or a link to Google Play. | Left out of the drawer. It will share the link to the App Store. | Platform rule: an iPhone app cannot be passed on as a file. |
| Reading and app events | Sent to Segment, and kept in a file while the phone is offline. | Nothing is sent, so reading on iOS counts nowhere. | Not yet built. |
| Location in events | Asks for the permission, and adds the location. | Neither. | Not yet built. It comes with analytics. |
| Stats ID | Read from `deviceId.json` in the `Bloom` folder, or typed into a dialog in the drawer. | None; the drawer shows neither the Stats ID nor the reading-stats line. | Not yet built. There is also no `Bloom` folder to read the file from. |
| Crash reports | Google Play reports them. | Apple's App Store Connect will report them, for users who agree to share. | Platform rule. |

### Security: the app's origin and the bridge

The bridge is the channel through which the app's pages ask the native code to do things, such as delete a book.

| Feature | Android | iOS | Why |
|---|---|---|---|
| Where the app's pages and the open book come from | Each has an origin of its own. | Both are `file://` pages. | Not yet built. |
| What a book's script can reach | Only the book. | Also the book list's objects and the bridge. | Not yet built; it comes with the origins. |
| Requests for files outside the book and the player | Refused with a 403. | The WebView may read any file in the app's cache. | Not yet built; it comes with the origins. |

## What has been run, and what has not

One real iPhone on BrowserStack, an iPhone 17 with iOS 26.6, has run an alpha build of master: the sample book, Bloom Library, and downloads in the front and in the background.

Nobody has run these. An item leaves the list when someone has run it on a device or simulator, or when Andrew accepts leaving it untested:

- Force-quitting the app from the app switcher during a download, to see whether the failure message shows. The test on the iPhone ended the app in another way, and showed no message.
- Updating the app during a download.
- The iOS Simulator workflow's two Maestro scripts on the current code. They last passed on 2026-12-22, before [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71); later that day the workflow hung or got no machine.
- Shelves, selecting and deleting books, and sharing.
- The drawer's "Open BloomPUB file", "Open BloomBundle file" and "Email error log".
- Links that open in the browser: one marked `external=true`, and one in a book.
- Video in a book.
- The app on an iPad.

## To do

The order below is the [iOS audit's](../research/research-ios-audit.md#everything-else-in-order), which Andrew has not confirmed. The audit expects the first five to make a TestFlight build. "Before release" in [android.md](android.md#before-release) lists what every target needs as well.

1. The App Store's requirements: a privacy manifest and privacy labels, the export-compliance key, the age rating, screenshots and the remaining metadata. Links in Bloom Library to other sites must open in Safari before the age rating can say "no" to "Unrestricted Web Access". `store.config.json` has the temporary name "BR Preview". `eas.json` must get an `ascAppId` in its iOS submit section once the App Store record for the current bundle identifier, `org.sil.bloom.reader.preview`, exists.
2. Opening files that other apps send: declare the file types, so that AirDrop and the share sheet offer this app too, with `LSSupportsOpeningDocumentsInPlace` false, so that iOS gives the app a copy that it can read.
3. The two download fixes: keep the "complete" message on disk, and patch react-native-blob-util's full path.
4. Landscape books, the hidden status bar, video in the page, and hiding the on-screen keyboard. The iPad's layout belongs here: keep the iPad unless it adds complexity now and can be added later (decided).
5. The app's own origin, through a `WKURLSchemeHandler` registered by a patch to react-native-webview, with a custom scheme such as `bloomreader://`, since WebKit refuses handlers for `https`. With it, the app can refuse the reader's requests for files outside the book and Bloom Player. The handler must also send Bloom Player's page the content security policy that Android and the desktop send (see `AppOrigin.kt`). Until then, a script in a book's HTML runs with the rights of the book list on iOS.
6. Analytics, with location and the Stats ID. The build number must stay a whole number, because the stats database stores it as one. Check one real event from an iPhone for its time zone, which Bloom Library's statistics need.
7. "Share Bloom Reader app", once the app has an App Store id.
8. "Receive books from a computer". One part cannot wait: the app's own files must move out of its `Documents` folder before the first build in which testers keep books, because the cable route shows that whole folder to the user.
9. Receiving books over WiFi.

### Later

- The message for an error in a book's activity, which needs a native change to react-native-webview.
- Opening the same book again after iOS ended the app.
- Reading a book without unzipping all of it, through native code or react-native-zip-archive.
- `CFBundleDisplayName` in the languages that have a translation of the app's name, with the change of name.
- Automatic alpha builds: remove the `platforms` line in `.github/workflows/build.yml`.
