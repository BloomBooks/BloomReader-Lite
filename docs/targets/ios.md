# iOS

This file is the record of the iOS app: what is built, how it differs from the Android app and why, what nobody has run yet, and what is left to do. A PR that changes a feature updates this file.

iOS comes after [Android](android.md) is close to feature complete, and before [Electron on Windows](electron.md). The existing Bloom Reader (https://github.com/BloomBooks/BloomReader) runs only on Android, so iPhones have no Bloom Reader at all until this app ships. [decisions.md](../decisions.md#ios) has the decisions for iOS, made and pending, and the [iOS audit](../research/research-ios-audit.md) has the evidence for most of what is said here.

## Feature status

The table describes the app on 2026-12-22, with [PR 84](https://github.com/BloomBooks/BloomReader-Lite/pull/84). "Done" means seen working on an iPhone or in the iPhone simulator; [What has been run](#what-has-been-run-and-what-has-not) says which. "Built" means that the code was written for iOS but nobody has seen it work there. "Untried" means that the code is there and nothing in it keeps it from working on iOS, but nobody has tried it there.

| Feature | Status | What is missing, or worth knowing |
|---|---|---|
| Book list, thumbnails, sample book | Done | |
| Shelves; selecting and deleting books | Untried | |
| Navigation drawer and About dialogs | Done | The drawer leaves out the items that iOS does not have. |
| Reading a book, turning pages, returning to the list | Done | |
| Landscape books, and hiding the status bar while reading | Done | On an iPad, iOS treats the lock to a book's own orientation as a wish. See "Reading and Bloom Library" below. |
| Bloom Library in the app | Done | Links to other sites open in Safari. |
| Downloads | Done | A download that ends in the background shows its message and highlight when the app comes back. The failure message after a force-quit is built, but nobody has seen it. See "Downloads" below. |
| Opening files that other apps send | Done | Not `.bloompub.enc` and its like: see "Receiving books" below. |
| "Open BloomPUB file" and "Open BloomBundle file" in the drawer | Done | A bundle has not been tried. |
| Receiving books from a computer | Not built | The design is tentative. |
| Receiving books over WiFi from Bloom Editor | Not built | How to find Bloom Editor is a research question. |
| Sharing books | Untried | An iPhone that receives the file now offers this app for it. |
| "Share Bloom Reader app" | Not built | Decided: it will share the link to the App Store. |
| Analytics, location and the Stats ID | Not built | Decided: iOS will send to Segment. Whether to the same sources as Android is [deferred](../decisions.md#ios). |
| Error log that the user can email | Untried | |
| The app's own origin, so that a book's script cannot reach the book list or the bridge | Done | A Swift module (`packages/mobile/modules/app-origin/ios`) answers the requests, as the Kotlin one does on Android. |
| iPad | Untried | The app declares support for the iPad, in every orientation. Its layout is the phone's. |
| UI in the device's language | Done | |
| Right-to-left layout, and translations of the app's name | Deferred | Until before release, as on Android. |
| Automatic alpha builds | Done | Each merge to master builds iOS as well as Android. |

## How iOS differs from Android, and from the existing Bloom Reader

Each row compares the iOS app with this app on Android. Except where a row says otherwise, Android does what the existing Bloom Reader does; [android.md](android.md#how-this-app-differs-from-the-existing-bloom-reader) lists where it does not. "Platform rule" means that iOS does not allow the same thing or has nothing like it. "Not yet built" means that iOS should do the same as Android, or have an equivalent.

### Receiving books

| Feature | Android | iOS | Why |
|---|---|---|---|
| Book files sent from another app | Opens `.bloompub`, `.bloomd`, `.bloomshelf` and `.bloombundle` files from a file manager, a chat app or email, and the same names with `.enc` at the end. | Opens the first four, from the share sheet, Files, AirDrop or Mail. iOS never offers the app for a name that ends in `.enc`; the drawer's "Open BloomPUB file" takes such a file. | Platform rule: iOS knows a file's type by its last extension only, and `.enc` belongs to files of many apps. |
| Books from a computer over USB | Bloom Editor copies books to the phone's `Bloom` folder, and the app adds them. | Nothing; the drawer leaves the item out. The tentative design is an item "Receive books from a computer": the user saves the book from Bloom Editor as a file, and then drags it onto the app in Finder or Apple Devices, or sends it to the phone and taps it. | Platform rule: iOS has no public folder that a computer can write to, and Bloom Editor cannot send to an iPhone over a cable. |
| The `Bloom` folder, and finding lost books | "Find lost books" searches the folder that the user picks. | Left out of the drawer. | Platform rule: without a `Bloom` folder, no books are lost in it. |
| Books on an SD card | Reads books in place from the card. | Left out. | Platform rule: an iPhone has no SD card slot. |
| Books over WiFi from Bloom Editor | Works, through a Kotlin module. | Nothing; the drawer leaves the item out. | Not yet built. There is also a platform rule: an app hears Bloom Editor's broadcasts only with the multicast entitlement, which Apple grants on request. |
| Where the app keeps its books | In the app's private files folder. | In `Library/Application Support`, which goes into the user's iCloud backup. `Documents` stays empty. Books of earlier alpha builds are not moved there. | Decided by Andrew: a later import through the Files app or a cable will show all of `Documents` to the user, and no TestFlight build has existed yet. |

### Downloads

| Feature | Android | iOS | Why |
|---|---|---|---|
| A download in the background | Android's DownloadManager runs it, with a notification. | A background URLSession runs it, with no notification. | Platform rule: each system has its own download service. |
| The user ends the app during a download | Swiping the app away does not stop the download; the book is added at the next start. | Force-quitting the app cancels the download. At the next start the app says "A problem occurred while downloading that book.", and the book must be downloaded again. | Platform rule; the message is decided. |
| Being told that a download ended while the app was away | "Book download is complete" and the highlight show at the next start. | The same. iOS wakes the app to add the book and may then end it, so the app keeps the message on disk until the book list is in front. | Same. |
| A download that ends after the app was updated | No fault is known. | The same. iOS can move the app's folder in an update, so the app's patch to react-native-blob-util keeps the file's path relative to that folder. | Same. |

### Reading and Bloom Library

| Feature | Android | iOS | Why |
|---|---|---|---|
| Orientation | The app turns with the device, and a book that cannot rotate is locked to its own orientation, turning also to the reverse. | The same on an iPhone, except that a portrait book does not turn upside down. On an iPad the lock is only a wish, which iOS ignores while the app shares the screen, and iOS 27 may ignore it at any time. After a landscape book the book list comes back upright if it was upright before, also when the user holds the phone sideways, and follows the phone from its next turn. | Platform rule: Apple advises against upside down on iPhones, and lets the user size an app's window on an iPad. iOS also keeps the screen as a lock left it until the phone moves. |
| System bars while reading | The status bar is hidden, and the navigation bar shows and hides with Bloom Player's controls. | The status bar is hidden. There is no navigation bar. | Platform rule for the navigation bar. |
| Video in a book | Plays in the page. | The same, by a setting of the WebView. | Same. |
| Message for an error in a book's activity | Shows "There might be a problem with an activity on this page or the next: ...". | Does not show. | Not yet built: react-native-webview on iOS reaches only the page's main frame. |
| The open book after the system ended the app | Opens again at its first page. | The app starts at the book list. | Not yet built, and of little value: iOS rarely ends an app in use. |
| WebView version check | Asks the user to update a WebView older than Chrome 54. | None. | Platform rule: the WebView comes with iOS. |
| A link in Bloom Library to another site | Stays in the app, as in the existing Bloom Reader, unless Bloom Library marks it `external=true`. | Opens in Safari, unless its host is `bloomlibrary.org` or a subdomain of it. So does any other page that would take the place of Bloom Library, such as a redirect; a book from another site is still a download. | Decision: Safari is standard practice on iOS, and it keeps "Unrestricted Web Access" out of the age rating. |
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
| Where the app's pages and the open book come from | Each has an `https` origin of its own. | Each has an origin of its own under the scheme `bloomreader:`. | Platform rule: WebKit lets no app answer for `https`. |
| Requests for files outside the book and the player | Refused with a 403. | The same for the app's own scheme; WebKit's content blocker refuses the requests to servers, and a book is served only once the blocker is in place. | Same result; WebKit does not let an app answer a request to a server. |
| Scripts in a book | Bloom Player's page runs a `.js` file that a book brings for an activity, and no script that is written into a book's HTML, such as an `onerror`. | The same, so such a file can still delete and open books. An activity in a frame of its own, as Bloom's widgets are, cannot. | Decision: books keep their own activities, even though that leaves a security hole. |

## What has been run, and what has not

On 2026-12-22, for [PR 84](https://github.com/BloomBooks/BloomReader-Lite/pull/84), a real iPhone 17 with iOS 26 on BrowserStack ran an alpha build, and showed these working:

- Reading the sample book, and returning to the list.
- A 20.6 MB download that ended while the app was in the background: "Book download is complete" and the highlighted book showed when the app came back.
- A download that went on after the test tool had ended the app: the next start showed it on its way, and then added and highlighted the book. That is not a force-quit, which cancels the download.
- A landscape book that cannot rotate: the screen turned, and the status bar hid.

The iPhone simulator, in the iOS Simulator workflow, ran the scripts in `packages/mobile/e2e` on the PR's final code, and showed these working:

- `read-sample-book` and `download-book`.
- In `open-sent-file`, a book file that the system opened with the app was added and highlighted. The book's activity could not reach the player, the book list, the bridge, the app's page, the app's folder or a server, and could read its own files, part of a file and a sound. No script in the book's HTML ran, and its activity's own `.js` file did. This landscape book filled the turned screen, and the book list was upright after it.
- In `pick-file`, the drawer's "Open BloomPUB file" added a book from the Files app, and the share sheet offered the book under its own name.

The same scripts passed in the simulator with [PR 89](https://github.com/BloomBooks/BloomReader-Lite/pull/89), which reads each book from its zip without unzipping all of it. `open-sent-file` failed once there: the simulator took 5.5 seconds to turn the screen upright after the landscape book, the app waits 2, and so the book list stayed sideways. It passed when it ran again.

Nobody has run these. An item leaves the list when someone has run it on a device or simulator, or when Andrew accepts leaving it untested:

- Force-quitting the app from the app switcher during a download, to see whether the failure message shows. The test tool cannot open the app switcher on an iPhone, so it needs a person.
- Updating the app during a download.
- Sending a book to the app by AirDrop, from Mail or from a chat app.
- Shelves, selecting and deleting books, and sending a shared book on to another device.
- The drawer's "Open BloomBundle file" and "Email error log".
- Links that open in the browser: one marked `external=true`, one in a book, and one from Bloom Library to another site, which opens in Safari.
- Video in a book.
- The app on an iPad.

## To do

The order below is the [iOS audit's](../research/research-ios-audit.md#everything-else-in-order), which Andrew accepted on 2026-12-22. The audit's first five items were what a first TestFlight build needs; what is left of them is item 1.

1. The App Store's requirements that are not in the app itself: the App Store record for `org.sil.bloom.reader.preview`, and then its number as `ascAppId` in the iOS submit section of `eas.json`; the privacy labels, the age rating, screenshots and the remaining metadata. "Unrestricted Web Access" can be answered "no", because links from Bloom Library to other sites open in Safari. `store.config.json` has the temporary name "BR Preview". Each upload also needs a higher build number than the last, and `app.config.js` always gives "1".
2. Analytics, with location and the Stats ID. The build number must stay a whole number, because the stats database stores it as one. Check one real event from an iPhone for its time zone, which Bloom Library's statistics need. The privacy manifest in `app.config.js` must then declare what is collected.
3. "Share Bloom Reader app", once the app has an App Store id.
4. "Receive books from a computer". The cable route will show the app's whole `Documents` folder to the user, so the app keeps its own files in `Library/Application Support` instead.
5. Receiving books over WiFi.
6. Close the hole that a book's activity script leaves open. Bloom Player runs the `.js` file that a book brings for an activity of its own in its own page, so until this is done such a file has the rights of the book list, which can delete and open books. The fix is a change to Bloom Player: it shows each book in a frame of the book's own origin. [decisions.md](../decisions.md#architecture-and-tooling) has the decision to accept the hole until then.

### Later

- The message for an error in a book's activity, which needs a native change to react-native-webview.
- Leave the thumbnails and partly downloaded files out of the user's iCloud backup, because the app can make them again. Today they go into it with the books, which stay in it (decided by Andrew).
- Opening the same book again after iOS ended the app.
- `CFBundleDisplayName` in the languages that have a translation of the app's name, with the change of name.
