# Spike: serve the app's pages and the open book from an app-owned origin (BL-17544)

This is the report of a spike, done on 2026-12-21 on the branch `BL-17544-spike-app-origin`. The branch holds a
prototype for Android only, and is not meant to merge. Evidence (screenshots, the DevTools probe scripts and their
output) is in [`spike-app-origin/`](spike-app-origin/).

## Short answer

- **Android works with a small patch and a small module of the app's own.** The patch to react-native-webview 14 is
  about 25 lines: it gives `RNCWebViewClient` a static request-interceptor hook. The app's own Expo module (one Kotlin
  file of about 200 lines) installs that hook and serves the app's origin.
- **On the emulator the whole app ran from the app origin with file access turned off.** The book list, a talking
  book, an activity book (ActivePresenter iframes, a Khmer file name, folder names with spaces, book-embedded fonts)
  and a Bloom Games book all worked. Audio played, and the Andika fonts came from the APK by name, with no copies. With
  the web bundle and Bloom Player served from the APK's assets, startup no longer copies anything.
- **`WebViewAssetLoader` alone is not enough, because audio and video then cannot seek.** Its handlers never see the
  `Range` header, so the open book needs a handler that answers Range requests. The prototype has one.
- **The origin is a real, checkable origin, but only if the book is served from an origin of its own.** When the book
  shares the app's origin, an activity's iframe can reach Bloom Player's document and post through the bridge script
  with the token. With the book on `https://book.appassets.androidplatform.net`, the activity can do neither, and the
  host can tell its messages apart by origin alone.
- **Recommendation: do it now, for Android and iOS together, as one PR after the feature stack.** Electron should get
  it when its backend is built. Serving the book straight from its `.bloompub` zip should wait until later. The rough
  cost is 4 to 5 days.

## What the prototype does

On master, the main WebView loads `index.html` and `bloomplayer.htm` from the cache folder as `file://` URLs, with
`allowFileAccess`, `allowFileAccessFromFileURLs` and `originWhitelist={["*"]}`. On this branch, Android serves these
two origins instead and turns file access off (`allowFileAccess={false}`, `allowFileAccessFromFileURLs={false}`):

| URL | What answers it |
| --- | --- |
| `https://appassets.androidplatform.net/www/bloom-player/host/fonts/<name>` | The Andika fonts in the APK's assets, under the eight names that the existing Bloom Reader's `ReaderWebViewClient` maps |
| `https://appassets.androidplatform.net/www/...` | The web bundle and Bloom Player from the APK's assets (`www/`, which Gradle copies from `packages/web/dist`). The cache's `www` folder is the fallback, for builds that lack them |
| `https://appassets.androidplatform.net/thumbs/<name>` | The thumbnails in the documents folder, so thumbnails no longer cross the bridge as `data:` URLs |
| `https://book.appassets.androidplatform.net/...` | The open book (the cache's `currentbook` folder). Range requests get 206 with `Content-Range`, and each response carries `Access-Control-Allow-Origin: https://appassets.androidplatform.net` |
| anything else on either host | 404, so a request to these hosts never reaches the network |

`appassets.androidplatform.net` is `WebViewAssetLoader`'s default domain, which Google keeps for this use. Its
`book.` subdomain is this spike's choice.

The code that does this:

- `patches/react-native-webview@14.0.1.patch`: the existing download patch, with the interceptor hook
  (`RNCWebViewClient.setRequestInterceptor`) added. Without an interceptor, the WebView behaves as before.
- `packages/mobile/modules/app-origin/`: the Expo module. `AppOriginModule.kt` holds the whole policy, the Andika fonts
  are under `android/src/main/assets/fonts/Andika/`, and `build.gradle` copies the web bundle into the APK.
- `packages/mobile/src/util/appOrigin.ts`: the URLs that the JavaScript side uses, which are the app origin on Android
  and `file://` elsewhere.
- In `WebviewHost.tsx`, `Screen.ts`, `bridgeAccess.ts`, `WebviewUtil.ts` and `shared/src/bridge/webView.ts`, the
  places that tested for `file:` now also accept the app origin. `api.ts` gives the book's and thumbnails' URLs on the
  origins, and `StartupTasks.ts` skips the two copies when the APK holds the web bundle.
- Spike-only items: `webviewDebuggingEnabled={true}`, so that DevTools could probe a release build; a log line in
  `receiveMessage.ts` that shows each sender URL; and mocks of the new module in two tests. The build worktree also
  added three of Andrew's books as sample books, which are not committed.

## 1. A patch to react-native-webview 14, or a WebView module of the app's own?

**A patch plus a small module of the app's own.** react-native-webview 14 does not override `shouldInterceptRequest`
at all, and it gives an app no other way to answer requests:

- `RNCWebViewConfig` exists, but `RNCWebViewManagerImpl` keeps a private no-op instance of it, and the package builds
  its manager without one.
- The manager creates the `RNCWebViewClient` in `createViewInstance` (both the old and new architecture), so an app
  cannot supply its own client without reaching into the view after it exists, which races with the first page load.

These are the options, from simplest to maintain to hardest:

1. **A static hook in the patch, with the policy in the app's own Expo module (chosen).** The patch adds an interface,
   a static setter and a `shouldInterceptRequest` override that asks the hook first, about 25 lines in one file that
   both architectures share. Everything specific to Bloom Reader (paths, fonts, MIME types, Range, CORS) lives in the
   app's Kotlin file, which the app owns and tests. The hook is generic enough to offer upstream, and if upstream takes
   it, the patch goes away. The module's `build.gradle` depends on `project(':react-native-webview')`, which autolinking
   provides.
2. **The whole policy inside the patch.** This puts app code into a diff of a vendored library. It would also need a
   new prop, which means changing the codegen spec (`RNCWebViewNativeComponent.ts`) and both managers. Every upgrade of
   react-native-webview would then mean re-applying a large patch.
3. **A WebView component of the app's own.** This means re-doing what react-native-webview does for the app:
   messaging, script injection before content loads, navigation and Back, file downloads (the existing patch), and the
   old-WebView fallback. It is far larger for no gain here.

One thing to know about option 1: the hook is static, so it serves every react-native-webview WebView in the app. The
app has one, and requests to other hosts pass straight through, so this does not matter now.

## 2. The Android prototype: what ran and what was seen

**How it ran:** release APK (`gradlew assembleRelease -PreactNativeArchitectures=x86_64`, built in a short-path
worktree because Gradle fails in the Orca path), installed on the `SP_playstore_api33` emulator on monitor 1 (Android
13), app data cleared before each run. Test books: the sample "The Moon and the Cap"; "235 One Grateful Leper"
(talking book, no embedded fonts); "Learn to Read Kachok Unit 1 Book 6" (Khmer file name, Khmer embedded fonts, 11
ActivePresenter activities in folders whose names contain spaces); "game targets" (Bloom Games). I read logcat, took
screenshots, and probed the pages through the WebView's DevTools socket (`adb forward` plus `probe.mjs`, which runs
`Runtime.evaluate`).

**The book list loads**, from `https://appassets.androidplatform.net/www/index.html`, with every thumbnail from
`/thumbs/` (`booklist.png`, `security-booklist.txt`).

**Books open and play:**

- The talking book opened, and an AAudio player for the app's process was in state `started` (`dumpsys audio`).
- The activity book opened; Bloom Player logged `iframe activity constructed` for each activity, the ActivePresenter
  activity rendered, and its Play button switched to Pause when pressed (`activity-on-book-origin.png`).
- The Bloom Games book rendered, and pressing Check showed the feedback face and played its sound (`requestAudioFocus`
  from the app's Chromium) (`game-on-book-origin.png`).
- "Get more books" opened Bloom Library as the library screen, and its Home button went back to the book list.

**Audio could not seek until the book had its own handler.** With `WebViewAssetLoader.InternalStoragePathHandler`
serving the book, a Range request came back as 200 with the whole file, and an `<audio>` element on
`narration2.mp3` reported `seekable` as [0, 0]; setting `currentTime = 3` left it at 0 (`player-leper.txt`). Talking
books that play one recording for a whole text box, and any video, need seeking. With the Range-aware handler, the same
element reported `seekable` [0, 19.67] and `currentTime` became 3 (`player-leper-2.txt`). On master the book is a
`file://` URL, which seeks without help.

**The fonts load without the font copies.** In the reader, Bloom Player's resource timing showed `200` for
`host/fonts/Andika` and `host/fonts/Andika Bold`, and the talking book, which embeds no font, renders in Andika
(`talking-book.png`). A request for an unknown name (`Comic Sans`) gets 404. PR 52 (BL-17544-f04-reader) instead
copies each Andika font under eight names into the cache at every start; this replaces that copy.

**The web bundle needs no copy either.** When the APK holds `www/`, `startupTasks()` logged
`web bundle in the APK: true`, made no copies, and finished in about 0.9 s, most of it importing the four sample
books.

**With file access off, the pages cannot read app files.** From the book list page, a `fetch` of a `file://` URL
failed, and so did `XMLHttpRequest` on a book and on `shared_prefs`. Every traversal that I tried returned 404, with
`..` written plainly, as `%2e%2e`, or as `..%2F` (which survives the WebView's own normalizing), on `/book/`, `/www/`
and `/thumbs/` (`security-booklist.txt`). The page is a secure context (`isSecureContext: true`).

## 3. Is the origin a real, checkable origin for the bridge?

**Yes, on Android with `WEB_MESSAGE_LISTENER`, as long as the book has an origin of its own.** react-native-webview
registers its bridge with `WebViewCompat.addWebMessageListener`, and the `sourceOrigin` it reports is filled in by
Chromium, not by the page. The prototype logged `https://appassets.androidplatform.net` for the app's pages, where
master gets the string `"null"`, the same as for a sandboxed iframe or a `data:` page.

**When the book shares the app's origin, the origin is no boundary.** In an ActivePresenter activity's iframe served
from `https://appassets.androidplatform.net/book/...` (`iframe-khmer.txt`), the probe found the following:

- The iframe could read Bloom Player's document (`window.parent.document`).
- It could fetch the app's pages.
- `window.ReactNativeWebView.postMessage` without the token arrived with the app's origin and was dropped, but only
  because the token was missing.
- `window.parent.postMessage(...)` went through the player's bridge script, which wraps it with the token, and arrived
  with **full access**.

The same hole exists today: `bridgeToken.ts` already says that the token "does not tell the app's code from other
script in those pages, such as a book's".

**With the book on `https://book.appassets.androidplatform.net`, the origin is the boundary.** The same probe
(`iframe-khmer-2.txt`) found the following:

- Reading `parent.document` threw "Blocked a frame ... from accessing a cross-origin frame".
- Fetching the app's pages failed, because the app origin sends no CORS header.
- The direct post arrived with sender `https://book.appassets.androidplatform.net` and was dropped.
- `parent.postMessage` no longer reached the native side; it now goes to Bloom Player as an ordinary `message` event,
  which is where an activity's messages belong.
- Bloom Player still fetched the book (the CORS header allows the app origin), the book's Khmer fonts still loaded,
  and the activity still ran.

**What the origin can replace and what it cannot:**

- On a WebView that has `WEB_MESSAGE_LISTENER`, "sender is the app origin" means "the message came from the web
  bundle or Bloom Player". The token adds nothing there.
- On an old WebView without it (PR 54, BL-17544-old-webview, keeps the app running on such WebViews), react-native-webview falls back to
  `addJavascriptInterface` and reports the top page's URL for every frame. There the token is still what keeps a
  cross-origin frame out.
- So the origin can **back** the token now: require the app origin *and* the token. It can **replace** the token only
  if the app stops supporting WebViews without `WEB_MESSAGE_LISTENER`.

**One gap is left, which I did not check:** Bloom Player inserts each book page's markup into its own document. If it
does so without removing event-handler attributes (`<img onerror=...>`), a crafted book could run script in the app's
origin, whatever the hosting. That question is for bloom-player, and it is the same on master.

## 4. iOS and Electron (from docs and code; not built)

**iOS needs the same two pieces: a small patch and a module of the app's own.** WebKit serves custom origins through
`WKURLSchemeHandler`, which must be registered on the `WKWebViewConfiguration` before the `WKWebView` exists
(`setURLSchemeHandler:forURLScheme:`). react-native-webview 14 builds that configuration in
`RNCWebViewImpl.m`'s `setUpWkWebViewConfig` and offers no way to add a handler. Therefore:

- A patch adds a class-level registry (for example `+[RNCWebViewImpl setURLSchemeHandler:forScheme:]`) that
  `setUpWkWebViewConfig` applies. This is about 20 lines, like the Android hook.
- A Swift Expo module implements `WKURLSchemeHandler`. It serves `www` straight from the app bundle (readable, so no
  copy), the open book from the cache folder, thumbnails from the Documents folder, and the fonts.
- On iOS today the WebView may read only the cache folder (`allowingReadAccessToURL`), which is why thumbnails cross as
  `data:` URLs. The scheme handler removes both limits.
- WebKit refuses handlers for `http`, `https` and `file`, so the origin must be a custom scheme, such as
  `bloomreader://app` and `bloomreader://book`.
- The handler must answer `Range` with 206 and `Content-Range` itself, and media playback depends on that.
- The book responses need `Access-Control-Allow-Origin` for the app origin, as on Android.
- react-native-webview on iOS reports `message.frameInfo.request.URL`, the posting frame's URL, which WebKit fills in.
  So the bridge can check the origin on iOS too.
- Whether a custom-scheme page counts as a secure context in WKWebView should be checked on the simulator.

**Electron needs only its own API.** In the main process, before `ready`, register the scheme with
`protocol.registerSchemesAsPrivileged([{ scheme: "bloomreader", privileges: { standard: true, secure: true,
supportFetchAPI: true, corsEnabled: true, stream: true } }])`. Then `protocol.handle("bloomreader", ...)` maps host
`app` to the web bundle (`resources/web`) and host `book` to the open book. It confines paths the same way, and
returns `net.fetch(pathToFileURL(file))` or a `Response` that it builds itself.

- `stream: true` is needed for media. Seeking should be checked; if `net.fetch` of a file URL does not honour `Range`,
  the handler answers it as the Android one does.
- The window then loads `bloomreader://app/index.html` instead of `loadFile`.
- The bridge in Electron will be IPC, where `event.senderFrame` gives the frame's origin.
- The Electron shell (branch `BL-17544-electron-shell`) has no backend yet, so this costs least if the backend starts
  out this way.

## 5. Serving the open book straight from its .bloompub zip

**It can be done, and on Android it is cheap; it is worth doing later, mainly for big audio and video books.**

**How it would work on Android:** `java.util.zip.ZipFile` reads entries at random.
- Bloom stores images, audio and video uncompressed ("Stored") and compresses only the HTML, CSS and similar files. I
  checked three books, including a 365 MB video book. So a Range request for media is a seek and a read inside the zip.
- The book handler would open the `.bloompub` when the book opens and stream entries. That is about 50 more lines in
  the module, plus a native call that lists the entries in place of `findHtmFile`.
- The existing Bloom Reader already avoids unzipping the whole book: `ZipFileOrUri.tryGetFile` extracts each file when
  it is first asked for.

**What it would save:**
- On the emulator, opening the 22 MB, 600-file activity book took about 390 ms from the open request to Bloom Player,
  and the 6 MB talking book took 58 ms. The emulator runs at the PC's disk speed; a low-end phone is several times
  slower.
- A video book needs as much free space again as its size, and seconds to unzip.
- It would also remove `withPathWithoutPercent`, the copy that works around react-native-zip-archive's trouble with
  `%`.

**What it would cost:**
- On iOS it needs a zip reader with random access (for example ZIPFoundation), and in Electron a package such as yauzl.
- The open zip must stay open while the book is read.
- For ordinary books the gain is small.

## Recommendation

**Do it now, for Android and iOS together, as one PR stacked after the feature stack (after PR 62).** Do not edit
PRs 49 to 62 for it. The reasons:

- It removes several workarounds at once: file access for every page, the startup recopy of the web bundle and Bloom
  Player, the eight font copies, and the `data:` thumbnails. On iOS it also removes the cache-only read limit.
- It closes the hole in which a book's script can read any app file.
- With the book on its own origin, it also stops a book's script from posting to the bridge with full access.
- The Android side is proven here, and iOS is the first platform, so the iOS half should not wait.
- A PR after the stack keeps the 14 reviewed PRs as they are. The cost is that PR 52's font copy merges and is then
  removed.

Electron should be built this way from the start when its backend is written. The zip serving should come later, in
its own PR.

**Rough cost:**

| Part | Days |
| --- | --- |
| Android: the spike's module made production-ready (tests of the policy, dev builds served from the cache copy so Metro's live web bundle wins, logging and errors) | 1 to 1.5 |
| iOS: patch, Swift scheme handler with Range and CORS, simulator checks with the same four books | 1.5 to 2 |
| Bridge: origin plus token, tests in `bridgeAccess.test.ts` and `receiveMessage.test.ts` for the new senders | 0.5 |
| Changes that the stack's code needs (below), and a Maestro flow that opens a talking book and an activity book | 0.5 to 1 |
| **Total** | **about 4 to 5** |

## What it would change in PRs 49 to 62

The changes would be made in the new PR on top of the stack, not in these PRs. These are the parts of the stack that
it touches:

- **PR 49 (BL-17544-f01-downloads):** `WebviewHost.tsx` passes `Locations.WebRootFolder` to `receiveMessage`, and its
  link check treats `url.protocol === "file:"` as the app's own page. Both would use the app origins. `bridgeAccess.ts`'s
  `isUnderFolder` stops requiring `file:`. The downloads themselves do not change.
- **PR 51 (BL-17544-f03-book-list):** `BookListItem.tsx` shows `thumbnailUrl` as it is, so it needs no change. The host
  would send an origin URL in place of a `data:` URL.
- **PR 52 (BL-17544-f04-reader):** `hostFonts.ts` and the font loop in `StartupTasks.ts` go, along with
  `assets/fonts/Andika` as expo-assets; the fonts become native assets of the module, as here.
  `shared/src/bridge/webView.ts`'s `location.protocol === "file:"` check becomes the app-origin check. Its reader code
  that calls `screenAt(...) === "book"` keeps working once `screenAt` knows the origins.
- **PR 54 (BL-17544-old-webview):** the old-WebView fallback is the reason to keep the token (see question 3). Nothing
  in it changes, but the decision about it does.
- **PR 57 (BL-17544-f07-open-files):** its check that a `content:` or `file:` URL opens as a file is about intents, not
  about pages, so it stays.
- **PR 63 (BL-17544-bridge-hardening, based on master, outside the numbered stack):** it changes `bridgeAccess.ts`,
  `receiveMessage.ts` and their tests, which the origin PR would then change again so that they accept the app origin
  as the sender in place of `"null"`.
- **PRs 50, 53, 55, 56, 58 to 62:** no change. Their `file://` URLs are storage paths, which the native side keeps
  using.

## Things I did that you should know about

- I first ran `pm clear` on the emulator for `org.sil.bloomreaderlite.preview`, an older developer build of this
  project under its old package name, before I noticed that this build's package is `org.sil.bloom.reader.preview`.
  The older build's data on `SP_playstore_api33` was lost.
- A cross-origin `fetch` with a `Range` header got 206 but an empty body, and its `Content-Range` was not visible.
  `<audio>` seeking works, and nothing in the app fetches ranges itself, so I did not chase it. A production version
  would also send `Access-Control-Expose-Headers`.
- I did not build or run master's APK for comparison; every observation above is from this branch.

## Decisions to confirm

1. Do this now, as one PR after PR 62 covering Android and iOS, or later, or not at all?
2. Hosting model: a small static hook in the react-native-webview patch, with the policy in the app's own Expo module
   (and later the same on iOS). Should the hook also be offered upstream?
3. Serve the open book from an origin of its own (`book.appassets.androidplatform.net` on Android,
   `bloomreader://book` on iOS and Electron), with CORS for the app origin?
4. Keep the per-launch token and require origin *and* token, as long as the app supports WebViews without
   `WEB_MESSAGE_LISTENER` (PR 54)? Or drop that support and let the origin replace the token?
5. Origin names: Android on Google's reserved `appassets.androidplatform.net`, and a custom scheme such as
   `bloomreader://app` on iOS and Electron (where `https` is not allowed)?
6. In release builds, serve the web bundle and Bloom Player from the APK (and the iOS app bundle), with no startup
   copy, while developer builds keep the cache copy so that Metro's live bundle wins?
7. Ship the Andika fonts as native assets of the module rather than as expo-assets (this changes what PR 52 adds)?
8. Leave serving the book straight from its zip for a later PR?
9. Make a card to check whether Bloom Player removes event-handler attributes from a book's page markup?
