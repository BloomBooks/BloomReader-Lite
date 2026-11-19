# Bloom Reader (Android): book reader screen and Bloom Library browser

This document describes what the Android app does on two screens: the screen that shows a book (`ReaderActivity`) and the screen that shows bloomlibrary.org and downloads books (`BloomLibraryActivity`).

## Citation conventions

All paths are relative to `D:\dev\BloomReader`. Two prefixes are shortened:

- `java/` stands for `app/src/main/java/org/sil/bloom/reader/`
- `res/` stands for `app/src/main/res/`

Other files (`app/build.gradle`, `app/package.json`, `app/yarn.lock`, `app/src/main/AndroidManifest.xml`, `.gitignore`) are cited with their full relative path.

A statement marked "(Android platform behaviour)" describes what the Android API does and has no line in the app's source.

Colours used below, from `res/values/colors.xml`:

| Name | Value | Source |
| --- | --- | --- |
| `colorPrimary` | `#4E4E4E` | `res/values/colors.xml:3` |
| `colorPrimaryDark` | `#4E4E4E` | `res/values/colors.xml:4` |
| `colorAccent` | `#DDDDDD` | `res/values/colors.xml:5` |
| `colorBloomRed` | `#D65649` | `res/values/colors.xml:6` |
| `colorDownloadButtons` | `#4DF63E` | `res/values/colors.xml:9` |
| `new_book_highlight` | `#80D8FF` | `res/values/colors.xml:13` |

---

# Part 1. The book reader screen (`ReaderActivity`)

## 1.1 How the screen is reached

- `MainActivity.launchReader(context, path, bookOrShelf)` starts `ReaderActivity` with these intent extras (`java/MainActivity.java:1098-1109`):
  - `bookPath`: the path string of the book (always set, `java/MainActivity.java:1100`).
  - `bookUri`: `bookOrShelf.uri.toString()`, set only when `bookOrShelf` is not null and has a `uri` (`java/MainActivity.java:1101-1104`).
  - `brandingProjectName`: set when `bookOrShelf` is not null. A source comment says that this is thought to be obsolete (`java/MainActivity.java:1105-1106`). `ReaderActivity` never reads it.
- Callers of `launchReader`: `MainActivity.openBook` for a book that is not a shelf (`java/MainActivity.java:1093-1094`), and the "Read Now" button of `BookReadyView`, which passes `null` for `bookOrShelf` (`java/DownloadsView.java:550-551`).
- Manifest entry: `android:configChanges="keyboardHidden|orientation|screenSize|screenLayout"` and theme `@style/AppTheme.NoActionBar` (`app/src/main/AndroidManifest.xml:264-267`). The activity has no `screenOrientation` attribute and no `launchMode`.
- `AppTheme.NoActionBar` sets `windowActionBar=false`, `windowNoTitle=true`, `windowActionModeOverlay=true` (`res/values/styles.xml:12-16`); on API 21 and later it also sets `android:windowDrawsSystemBarBackgrounds=true` (`res/values-v21/styles.xml:3-8`).

## 1.2 Layout

`res/layout/activity_reader.xml`:

- Root is a `CoordinatorLayout` that fills the screen (`res/layout/activity_reader.xml:2-7`).
- First child: a `RelativeLayout` with id `loadingPanel`, full size, `gravity="center"`, containing one indeterminate `ProgressBar` with `wrap_content` size (`res/layout/activity_reader.xml:9-19`).
- Second child: a `WebView` with id `bloom_player`, full size (`res/layout/activity_reader.xml:21-24`). It is declared after `loadingPanel`, so it is drawn over it.
- No Java code refers to `loadingPanel`; the only occurrence of that id in `app/src/main` is `res/layout/activity_reader.xml:10`. The app never hides or shows it.
- There is no native toolbar, title, or button on this screen. Everything that the user sees other than the spinner is drawn by bloom-player inside the WebView.

## 1.3 How bloom-player gets into the app, and its version

- `app/package.json:7` declares the dependency `"bloom-player": "^2.20.1"`.
- `app/yarn.lock:5-8` resolves it to version `2.20.2`.
- The Gradle task `copyBloomPlayerAssets` copies `node_modules/bloom-player/dist` and `node_modules/bloom-player/package.json` into `src/main/assets/bloom-player`, excluding `*.map` and `bloomPlayer.js` (`app/build.gradle:237-241`).
- Tasks whose names match `^merge.*?Assets$`, `^generate.*?Lint.*?ReportModel$` or `^lint.*?Analyze.*?` depend on `copyBloomPlayerAssets` (`app/build.gradle:250-260`).
- Running `yarn` to fetch bloom-player is a separate manual or CI step; the Gradle build does not run it (`app/build.gradle:262-275`). A comment in `app/package.json:6` says that CI alpha builds run `yarn upgrade bloom-player` automatically.
- `app/src/main/assets/bloom-player/*` is ignored by git (`.gitignore:55`). In the checkout that was examined, `app/src/main/assets` contains only `BloomIcon.png`, `BloomIcon.svg`, `bloomReaderNavbarLogo.svg`, `bloomReaderNavbarLogoReaderAsPath.svg`, `fonts/Andika/` and `sample books/The Moon and the Cap.bloompub`; there is no `bloom-player` folder and no `app/node_modules`.

## 1.4 WebView configuration

Set in `ReaderActivity.onCreate`:

| Setting | Value | Source |
| --- | --- | --- |
| `WebView.setWebContentsDebuggingEnabled` | `true`, in every build | `java/ReaderActivity.java:95` |
| `clearCache(false)` | called once before loading | `java/ReaderActivity.java:121` |
| JavaScript interface | a `WebAppInterface` registered under the name `ParentProxy` | `java/ReaderActivity.java:122-126` |
| `setJavaScriptEnabled` | `true` | `java/ReaderActivity.java:128` |
| `setMediaPlaybackRequiresUserGesture` | `false` | `java/ReaderActivity.java:129` |
| `setTextZoom` | `100` (the device font-size setting does not scale book text) | `java/ReaderActivity.java:131-132` |
| `setAllowFileAccess` | `true` | `java/ReaderActivity.java:140` |
| `setAllowFileAccessFromFileURLs` | `true` | `java/ReaderActivity.java:141` |
| `setAllowUniversalAccessFromFileURLs` | `true` | `java/ReaderActivity.java:142` |
| `setDomStorageEnabled` | `true` | `java/ReaderActivity.java:144` |
| `setDatabaseEnabled` | `true` | `java/ReaderActivity.java:145` |
| `setLayerType` | `View.LAYER_TYPE_HARDWARE` (added for jerky video, BL-9727) | `java/ReaderActivity.java:184-189` |
| `WebViewClient` | `new ReaderWebViewClient(bookFolder, fileReader)` | `java/ReaderActivity.java:173` |
| `WebChromeClient` | `new ReaderWebChromeClient(this)` | `java/ReaderActivity.java:174` |

## 1.5 Opening a book

### 1.5.1 Sequence

1. `onCreate` records the start time in `mTimeStarted` (`java/ReaderActivity.java:91`).
2. It reads the extras `bookPath` and `bookUri`; `bookUri` is parsed to a `Uri` when present (`java/ReaderActivity.java:163-165`).
3. It creates `new BloomFileReader(getApplicationContext(), path, uri)` and calls `getHtmlFile()` (`java/ReaderActivity.java:170-171`). This runs on the UI thread; source comments note that it could be made asynchronous (`java/ReaderActivity.java:167-169`).
4. `bookFolder` is the parent folder of the canonical path of the HTML file (`java/ReaderActivity.java:172`).
5. The URL is built and loaded (`java/ReaderActivity.java:180-191`).
6. Any exception in steps 2 to 5 is caught and logged with tag `"Load"`; nothing else happens (`java/ReaderActivity.java:192-194`). The activity stays open with whatever the WebView shows. No message is shown to the user.

### 1.5.2 Where the book is unzipped

- If `bloomFilePath` is not null and is a directory, that directory is used as the book folder and nothing is unzipped (`java/BloomFileReader.java:214-222`).
- Otherwise the book folder is `context.getDir("currentbook", Context.MODE_PRIVATE)` (`java/BloomFileReader.java:26`, `java/BloomFileReader.java:223`, `java/BloomFileReader.java:261-262`). (Android platform behaviour: `getDir(name)` returns a folder named `app_<name>` inside the app's private data directory.)
- That folder is emptied before use: `IOUtilities.emptyDirectory(bookDirectory)` deletes every file and subfolder in it (`java/BloomFileReader.java:263`, `java/IOUtilities.java:68-77`, `java/IOUtilities.java:121-126`).
- Book given by file path (`bookUri` is null): a `java.util.zip.ZipFile` is opened on the file and nothing is extracted yet (`java/BloomFileReader.java:254-255`, `java/ZipFileOrUri.java:29-36`). A file is extracted into the book folder each time it is asked for by name (`java/ZipFileOrUri.java:52-63`, `java/ZipFileOrUri.java:74-79`). Extraction creates parent folders and overwrites an existing file (`java/IOUtilities.java:535-555`).
- Book given by `Uri`: the whole zip is extracted into the book folder immediately (`java/BloomFileReader.java:256-258`, `java/ZipFileOrUri.java:37-50`, `java/IOUtilities.java:179-183`). The unzip code rejects an entry whose canonical path is outside the target folder (`java/IOUtilities.java:137-141`) and throws `IOException("Invalid zip file")` on a zero-length read (`java/IOUtilities.java:151-156`). `IOException` and `SecurityException` from this step are caught and only printed (`java/ZipFileOrUri.java:47-49`).

### 1.5.3 Which HTML file

`BloomFileReader.getHtmlFile()` (`java/BloomFileReader.java:58-70`) and `findHtmlFile()` (`java/BloomFileReader.java:226-241`) try in this order:

1. `index.htm` at the root of the zip (`java/BloomFileReader.java:60-63`).
2. A file named `<name of the book folder with ".bloompub" and ".bloomd" removed>.htm` (`java/BloomFileReader.java:229-233`, `java/IOUtilities.java:94-98`). Note that the name comes from `bookDirectory.getName()`, which is the unzip folder, not the `.bloompub` file.
3. The first entry at the top level of the zip (no `/` in its name) whose name ends in `.htm`. It is extracted under the name `index.htm` (`java/BloomFileReader.java:236`, `java/ZipFileOrUri.java:93-95`, `java/ZipFileOrUri.java:107-121`). When the book came from a `Uri` and is already unzipped, the first matching file in the folder is renamed to `index.htm` (`java/ZipFileOrUri.java:122-133`).
4. If none is found: `IOException("No HTML file found inside bloomPUB zip file.")` (`java/BloomFileReader.java:237-239`), which is handled as in step 6 of 1.5.1.

### 1.5.4 Cleanup

- `ReaderActivity` never deletes the unzipped book. `onDestroy` destroys the WebView, sets `mBrowser` to null and calls `MakeFinalReport()` (`java/ReaderActivity.java:233-239`).
- The `currentbook` folder is emptied the next time a `BloomFileReader` prepares it, which is when the next book is opened (`java/BloomFileReader.java:261-264`).
- `BloomFileReader.closeFile()` empties the folder and closes the zip, but only `hasAudio()` and `getThumbnail()` call it, and those use the folders `tempAudioPath` and `tempBookPath` (`java/BloomFileReader.java:110-112`, `java/BloomFileReader.java:118-120`, `java/BloomFileReader.java:128`, `java/BloomFileReader.java:142`, `java/BloomFileReader.java:243-248`).
- `mBrowser.clearCache(false)` is called at the start of each open, to stop images of one book appearing in another (BL-7567) (`java/ReaderActivity.java:121`).

## 1.6 The URL loaded into the WebView

Exact construction (`java/ReaderActivity.java:180-182`):

```
"file:///android_asset/bloom-player/bloomplayer.htm?url=file:///"
    + bookHtmlFile.getAbsolutePath()
    + "&showBackButton=true&allowToggleAppBar=true&initiallyShowAppBar=false"
    + "&centerVertically=true&hideFullScreenButton=true&independent=false&host=bloomreader"
```

The absolute path is concatenated without URL encoding. Because the absolute path starts with `/`, the `url` value begins `file:////`.

| Parameter | Value | What decides it |
| --- | --- | --- |
| `url` | `file:///` + absolute path of the HTML file found in 1.5.3 | the book that was opened (`java/ReaderActivity.java:171`, `java/ReaderActivity.java:180-181`) |
| `showBackButton` | `true` | constant (`java/ReaderActivity.java:181`) |
| `allowToggleAppBar` | `true` | constant (`java/ReaderActivity.java:181`) |
| `initiallyShowAppBar` | `false` | constant (`java/ReaderActivity.java:181`) |
| `centerVertically` | `true` | constant (`java/ReaderActivity.java:182`) |
| `hideFullScreenButton` | `true` | constant (`java/ReaderActivity.java:182`) |
| `independent` | `false` | constant (`java/ReaderActivity.java:182`) |
| `host` | `bloomreader` | constant (`java/ReaderActivity.java:182`) |

No other parameter is passed. None of the values depends on build flavor, Android version, language or settings.

## 1.7 Which requests the WebView may make

`ReaderWebViewClient.shouldInterceptRequest` sees every request (`java/ReaderWebViewClient.java:43-58`):

1. **Fonts.** If the URL contains `/host/fonts/`, the last path segment is URL-decoded and mapped to a bundled font (`java/ReaderWebViewClient.java:86-111`). A match returns HTTP 200 `"OK"`, MIME type `font/ttf`, encoding `utf-8`, with the bytes of asset `fonts/Andika/<file>` (`java/ReaderWebViewClient.java:113-117`). Any exception, or no match, falls through to step 2 (`java/ReaderWebViewClient.java:118-122`).

   | Requested name | Asset file |
   | --- | --- |
   | `Andika New Basic`, `Andika` | `Andika-Regular.ttf` |
   | `Andika New Basic Bold`, `Andika Bold` | `Andika-Bold.ttf` |
   | `Andika New Basic Italic`, `Andika Italic` | `Andika-Italic.ttf` |
   | `Andika New Basic Bold Italic`, `Andika Bold Italic` | `Andika-BoldItalic.ttf` |

   Source: `java/ReaderWebViewClient.java:94-111`.

2. **Allowed file URLs.** `urlIsAllowed(url)` (`java/ReaderWebViewClient.java:127-155`):
   - A URL that does not start with `file://` is not allowed (`java/ReaderWebViewClient.java:128-129`).
   - The rest of the URL is URL-decoded and converted to a canonical path, so `../` sequences are resolved (`java/ReaderWebViewClient.java:132-138`).
   - If `file://` + canonical path starts with `file://` + book folder, the request is allowed. Before returning, the part of the path after the book folder (with anything from `?` onward removed) is passed to `mFileReader.tryGetFile`, which extracts that file from the zip if needed (`java/ReaderWebViewClient.java:139-148`, `java/ReaderWebViewClient.java:35-40`).
   - Otherwise the request is allowed only if `file://` + canonical path starts with `file:///android_asset/bloom-player/` (`java/ReaderWebViewClient.java:149-151`).
   - An `IOException` means not allowed (`java/ReaderWebViewClient.java:152-154`).
   - Allowed requests are passed to the default handling (`java/ReaderWebViewClient.java:52-53`).

3. **Everything else** gets a response with status 403, reason phrase `request for file not part of book`, MIME type `text`, encoding `utf-8`, no headers and an empty body (`java/ReaderWebViewClient.java:55-57`). This includes every `http://` and `https://` request for a resource made from inside the book or the player.

## 1.8 Links inside a book

`ReaderWebViewClient.shouldOverrideUrlLoading(WebView, WebResourceRequest)` (`java/ReaderWebViewClient.java:60-70`):

- A navigation to a URL that starts with `http://` or `https://` starts an `Intent.ACTION_VIEW` activity for that URL (the device's default browser or other handler) and the WebView does not navigate (`java/ReaderWebViewClient.java:64-68`). Added for BL-13801 (`java/ReaderWebViewClient.java:60`).
- Any other URL gets the default behaviour (`java/ReaderWebViewClient.java:69`); the WebView loads it, subject to the request rules in 1.7.

## 1.9 Messages from bloom-player to the app

### 1.9.1 Transport

- The object `ParentProxy` exposed to JavaScript has three methods annotated `@JavascriptInterface` (`java/WebAppInterface.java:28-49`):
  - `receiveMessage(String message)`: forwards the string to `ReaderActivity.receiveMessage` (`java/WebAppInterface.java:37-40`).
  - `postMessage(String message)`: does the same (`java/WebAppInterface.java:46-49`).
  - `showToast(String toast)`: shows a short Toast with that text. A comment says that it is for debugging and not used in production (`java/WebAppInterface.java:27-31`).
- `ReaderActivity.receiveMessage` parses the string as a JSON object and reads the string field `messageType` (`java/ReaderActivity.java:301-304`). A `JSONException` anywhere in the handler is logged with tag `"receiveMessage"` and otherwise ignored (`java/ReaderActivity.java:336-338`).

### 1.9.2 Message types

| `messageType` | Other fields read | What the app does | Source |
| --- | --- | --- | --- |
| `backButtonClicked` | none | `finish()`: closes the reader and returns to the previous activity. | `java/ReaderActivity.java:306-308` |
| `sendAnalytics` | `event` (string), `params` (object) | Calls `addNonPlayerAnalyticsInfo(data)`, which currently does nothing (`java/ReaderActivity.java:343-352`), then `sendAnalytics(data)`. | `java/ReaderActivity.java:309-312` |
| `updateBookProgressReport` | `event`, `params` | Stores the whole message object in `mBookProgressReport`; writes `params.readDuration` (see 1.9.4); saves the object in settings as `pendingProgressReport`. It is not sent yet. | `java/ReaderActivity.java:313-320` |
| `reportBookProperties` | `params.canRotate` (boolean), `params.landscape` (boolean) | Sets the screen orientation (see 1.11). | `java/ReaderActivity.java:321-323` |
| `showNavBar` | none | `hideSystemUI(true)` (see 1.12). | `java/ReaderActivity.java:324-326` |
| `hideNavBar` | none | `hideSystemUI(false)` (see 1.12). | `java/ReaderActivity.java:327-329` |
| `logError` | `message` (string) | `Log.e("Error message received", message)`. Nothing is shown to the user. | `java/ReaderActivity.java:330-332` |
| any other value | | `Log.e("receiveMessage", "Unexpected message: " + messageType)`. | `java/ReaderActivity.java:333-334` |

The app handles no message about capabilities and no message that stores or retrieves page data. The only data from the player that the app stores is the `updateBookProgressReport` object.

### 1.9.3 `sendAnalytics(JSONObject data)`

Defined in `BaseActivity` (`java/BaseActivity.java:71-93`):

- Reads `event` and `params`; if either is missing it logs `"analytics event missing event or params"` and returns (`java/BaseActivity.java:74-80`).
- Copies every key of `params` into a Segment `Properties` object (`java/BaseActivity.java:82-91`).
- Calls `BloomReaderApplication.ReportAnalyticsWithLocationIfPossible(this, event, p)` (`java/BaseActivity.java:92`), which runs a `ReportAnalyticsTask` in the background; the task receives a `LocationManager` only if the app has location permission (`java/BloomReaderApplication.java:169-177`).
- The task adds `locationSource="denied"` when there is no `LocationManager`, or location properties when there is one, or `locationSource="failed"` when no location was found, and then calls `Analytics.with(context).track(event, properties)` (`java/ReportAnalyticsTask.java:25-46`, `java/ReportAnalyticsTask.java:87-93`).

### 1.9.4 The book progress report

- `updateReadDuration()` sets `params.readDuration` of `mBookProgressReport` to the whole number of seconds since `mTimeStarted`, as a string (`java/ReaderActivity.java:263-273`). A comment explains that bloom-player's own duration tracking does not work in the Android WebView because blur and focus events do not occur (`java/ReaderActivity.java:259-262`).
- It is called when a report arrives (`java/ReaderActivity.java:315`) and in `onPause` (`java/ReaderActivity.java:204`).
- In `onDestroy`, `MakeFinalReport()` sends `mBookProgressReport` through `sendAnalytics` if it is not null, then sets `bookReadDuration` to 0 and `pendingProgressReport` to null in settings (`java/ReaderActivity.java:237`, `java/ReaderActivity.java:245-257`).
- If the report was saved but never sent (for example the process was killed), `MainActivity.checkForPendingReadBookAnalyticsEvent()` sends it and clears it. This runs in `MainActivity.onCreate` and `MainActivity.onNewIntent` (`java/MainActivity.java:111`, `java/MainActivity.java:153-168`, `java/MainActivity.java:509-512`).

## 1.10 Messages from the app to bloom-player

`postMessageToPlayer(json)` runs on the UI thread and evaluates this JavaScript, with every `"` in `json` replaced by `\"` (`java/ReaderActivity.java:379-387`):

```
window.BloomPlayer.receiveMessage("<json>")
```

The app sends two messages:

| When | Exact JSON text | Source |
| --- | --- | --- |
| `onPause` | `{"messageType":"control", "pause":true}` | `java/ReaderActivity.java:206` |
| `onResume` (including the first resume after `onCreate`) | `{"messageType":"control", "resume":true}` | `java/ReaderActivity.java:230` |

No other call into the player exists in the app.

## 1.11 Orientation

- The activity declares `configChanges="keyboardHidden|orientation|screenSize|screenLayout"`, so it is not destroyed and recreated when the device rotates (`app/src/main/AndroidManifest.xml:266`).
- Until bloom-player sends `reportBookProperties`, the app requests no orientation.
- On `reportBookProperties` (`java/ReaderActivity.java:358-377`):
  - If `params` or either boolean is missing, it logs `"reportBookProperties message missing params"` and does nothing (`java/ReaderActivity.java:362-369`).
  - If `canRotate` is true, it does nothing; the screen follows the device (`java/ReaderActivity.java:370`).
  - If `canRotate` is false and `landscape` is true: `setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE)` (`java/ReaderActivity.java:372-373`).
  - If `canRotate` is false and `landscape` is false: `setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT)` (`java/ReaderActivity.java:374-376`).
- The request applies to this activity instance only; the code never resets it.

## 1.12 Full screen and system bars

- Two flag sets are defined (`java/ReaderActivity.java:275-284`):
  - `flagsForShowingNavBar` = `View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN` (status bar hidden, navigation bar shown).
  - `flagsForHidingNavBar` = the above `| View.SYSTEM_UI_FLAG_HIDE_NAVIGATION` (status bar and navigation bar hidden).
- `hideSystemUI(showNavBar)` applies one of the sets to the window's decor view on the UI thread and stores the argument in the static field `isNavBarShowing` (`java/ReaderActivity.java:286-294`).
- `isNavBarShowing` is `private static` and starts `false` (`java/ReaderActivity.java:25`). Because it is static, the value from the last book read in the same process carries over to the next book.
- `onResume` calls `hideSystemUI(isNavBarShowing)` (`java/ReaderActivity.java:228`).
- The `showNavBar` and `hideNavBar` messages from bloom-player call `hideSystemUI(true)` and `hideSystemUI(false)` (`java/ReaderActivity.java:324-329`).
- The status bar is hidden in both states. The code has no `onWindowFocusChanged` override and does not reapply the flags at any other time.

## 1.13 Keeping the screen on

Neither `FLAG_KEEP_SCREEN_ON` nor `keepScreenOn` appears anywhere in `app/src/main` (Java or XML). The manifest declares `android.permission.WAKE_LOCK`, with a comment that ties it to WiFi transfer and UDP broadcasts (`app/src/main/AndroidManifest.xml:5`, `app/src/main/AndroidManifest.xml:310`). The app's own code does nothing to keep the screen on while a book is open.

## 1.14 Hardware back button

`ReaderActivity` has no `onBackPressed`, `OnBackPressedCallback` or `onKeyDown` (`java/ReaderActivity.java:1-399`). The system default applies: the activity finishes and the previous activity is shown. The WebView's history is not consulted. bloom-player's own back button has the same effect through the `backButtonClicked` message (`java/ReaderActivity.java:306-308`).

## 1.15 Audio, video and permissions

- Media can start without a user gesture (`java/ReaderActivity.java:129`).
- The manifest requests no `RECORD_AUDIO` and no `CAMERA` permission (`app/src/main/AndroidManifest.xml:309-324`).
- `ReaderWebChromeClient` overrides only `onConsoleMessage` (`java/ReaderWebChromeClient.java:13-42`). It has no `onPermissionRequest`, no `getDefaultVideoPoster` and no `onShowCustomView`. A commented-out `getDefaultVideoPoster` that would replace the video placeholder with one transparent pixel is in `java/ReaderActivity.java:147-160`.
- When the activity pauses, the app asks the player to pause, and on resume to resume (see 1.10).

## 1.16 JavaScript console errors

`ReaderWebChromeClient.onConsoleMessage` (`java/ReaderWebChromeClient.java:20-41`):

- Every console message of level `ERROR` is logged with tag `"ReaderConsoleError"` as `<message> in line #<line> of <sourceId>` (`java/ReaderWebChromeClient.java:23-24`).
- If the `sourceId` contains `/activities/`, a long Toast is shown with this text, which is not localized (`java/ReaderWebChromeClient.java:33-38`):
  `There might be a problem with an activity on this page or the next: <message> at line <line> in <sourceId from "activities/" onward>`

## 1.17 When the WebView is too old

### 1.17.1 The test

`ReaderActivity.haveCurrentWebView(WebView browser)` returns true only when both of these hold for the WebView's user-agent string (`java/ReaderActivity.java:33-85`):

- it contains the text `; wv)` (`java/ReaderActivity.java:49-50`);
- it matches the regular expression `Chrome/(\d+)\.` and the captured number is at least `54` (`java/ReaderActivity.java:79-84`).

### 1.17.2 Where the test runs

- `MainActivity.onAttachedToWindow` runs it on a new `WebView` at app start. On failure it starts `NeedNewerWebViewActivity` and the main screen continues to load underneath (`java/MainActivity.java:128-141`).
- `ReaderActivity.onCreate` runs it on the reader's WebView. On failure it starts `NeedNewerWebViewActivity` and then continues to load the book as usual (`java/ReaderActivity.java:101-119`). If the user presses Back on the warning, the reader screen is underneath.
- `BloomLibraryActivity` does not run the test (`java/BloomLibraryActivity.java:28-110`).

### 1.17.3 `NeedNewerWebViewActivity`

- Manifest: label `Missing web view`, theme `@style/AppTheme.NoActionBar`, not exported (`app/src/main/AndroidManifest.xml:17-21`).
- Layout `res/layout/activity_need_newer_web_view2.xml`:
  - A `TextView` (id `need_newer_webview_link`) centred in the screen: text centred, colour `#000000`, size `18sp`, padding `12dp` (`res/layout/activity_need_newer_web_view2.xml:10-22`).
  - Text (`res/values/strings.xml:39`): "In order to use this app, you will need to update the Android System WebView from the Google Play Store and then restart the app." The words "Android System WebView" are an `<a>` element with `href="https://play.google.com/store/apps/details?id=com.google.android.webview"`.
  - Link text colour is set in code to `#0000EE` (`java/NeedNewerWebViewActivity.java:30`).
  - A `Button` with text "Restart" (`res/values/strings.xml:107`), horizontally centred, vertically constrained between the bottom of the text and the bottom of the screen (`res/layout/activity_need_newer_web_view2.xml:24-33`).
- Tapping anywhere on the text view (the whole view has the click listener; the link movement method is commented out) starts `Intent.ACTION_VIEW` for `market://details?id=com.google.android.webview` (`java/NeedNewerWebViewActivity.java:28-38`). If no activity can handle it, the exception is printed and nothing happens (`java/NeedNewerWebViewActivity.java:39-44`).
- Tapping "Restart" schedules an `AlarmManager.RTC` alarm 100 ms in the future with a `PendingIntent` that starts `MainActivity` (request code `123456`, `FLAG_CANCEL_CURRENT`, plus `FLAG_IMMUTABLE` on API 23 and later), then calls `System.exit(0)` (`java/NeedNewerWebViewActivity.java:49-66`).
- Back is not overridden; it returns to the activity underneath.

## 1.18 State that is saved and restored

- `ReaderActivity` has no `onSaveInstanceState` or `onRestoreInstanceState`, and `onCreate` ignores `savedInstanceState` apart from passing it to `super` (`java/ReaderActivity.java:87-89`). The app does not save or restore the current page.
- Values kept in the `SharedPreferences` file `BloomReaderSettings` (`java/Settings.java:52-86`):

  | Key | Type | Written | Read |
  | --- | --- | --- | --- |
  | `bookReadDuration` | long, milliseconds | `onPause`: now minus `mTimeStarted` (`java/ReaderActivity.java:199-200`); set to 0 after the final report is sent (`java/ReaderActivity.java:253`, `java/MainActivity.java:165`) | `onResume` (`java/ReaderActivity.java:222-226`) |
  | `bookBeingRead` | string | `onPause`: the `bookPath` extra (`java/ReaderActivity.java:201`) | `onResume` (`java/ReaderActivity.java:223-224`) |
  | `pendingProgressReport` | string (JSON) | on each `updateBookProgressReport` (`java/ReaderActivity.java:317-319`); cleared after sending (`java/ReaderActivity.java:254`, `java/MainActivity.java:166`) | `MainActivity.checkForPendingReadBookAnalyticsEvent` (`java/MainActivity.java:157-163`) |

- On `onResume`, if `bookBeingRead` equals this activity's `bookPath` extra, `mTimeStarted` is set to now minus `bookReadDuration`. The time that the activity spent paused is therefore not counted in the read duration (`java/ReaderActivity.java:222-226`).
- DOM storage and the WebView database are enabled (`java/ReaderActivity.java:144-145`), so bloom-player can keep its own data.

## 1.19 A book arriving while the reader is open

`ReaderActivity.onNewOrUpdatedBook(pathOrUri)` stores the path with `BloomReaderApplication.setBookToHighlight`, starts `MainActivity` with `FLAG_ACTIVITY_CLEAR_TOP | FLAG_ACTIVITY_NEW_TASK`, and finishes the reader (`java/ReaderActivity.java:389-398`). `BaseActivity` calls this method only from `handleNewFileChanges`, which runs from the polling task that `startObserving()` starts (`java/BaseActivity.java:133-135`, `java/BaseActivity.java:215-246`). `ReaderActivity` does not call `startObserving()` (`java/ReaderActivity.java:1-399`). A Bloom Library download does not go through this method; it calls `MainActivity.noteNewBookInPrivateDirectory` (see 2.11).

---

# Part 2. The Bloom Library browser (`BloomLibraryActivity`)

## 2.1 How the screen is reached

- The main screen has a button with id `get_more_books` (`res/layout/content_main.xml:62-71`). Tapping it starts `BloomLibraryActivity` with no extras (`java/MainActivity.java:537-544`).
- Appearance of that button: full width, text "Get more books from our library" (`res/values/strings.xml:87`), text colour `colorBloomRed` `#D65649`, padding `6dp` with `paddingStart` `12dp`, left drawable `@drawable/ic_search`, background `@drawable/red_border` (`res/layout/content_main.xml:62-71`). `red_border` is a shape with corner radius `7dp` and a `1dp` stroke of `#D65649` (`res/drawable/red_border.xml:1-6`). It sits in a wrapper with `6dp` padding, placed below the book list and directly above the main screen's own `DownloadsView` (`res/layout/content_main.xml:53-61`, `res/layout/content_main.xml:73-80`).
- No check for connectivity, WebView version or anything else is made before the activity starts (`java/MainActivity.java:538-544`).
- Manifest entry: `configChanges="keyboardHidden|orientation|screenSize|screenLayout"` and theme `@style/AppTheme` (`app/src/main/AndroidManifest.xml:268-271`). Rotation does not recreate the activity, so the web page is not reloaded on rotation.

## 2.2 Layout

`res/layout/activity_bloom_library.xml`:

- Root: `CoordinatorLayout`, id `bloom_library_layout`, full size, `fitsSystemWindows="true"` (`res/layout/activity_bloom_library.xml:8-14`). A comment says that this wrapper was added so that the status bar is not white on white on Android 15 (API 35) and later (`res/layout/activity_bloom_library.xml:2-7`).
- Inside it, a full-size `ConstraintLayout` (`res/layout/activity_bloom_library.xml:16-18`) with two children:
  - `WebView`, id `browser`, constrained to the top, start and end of the parent and to the top of `download_books`; it fills all the space above the downloads view (`res/layout/activity_bloom_library.xml:20-27`).
  - `org.sil.bloom.reader.DownloadsView`, id `download_books`, full width, `wrap_content` height, vertical orientation, pinned to the bottom (`res/layout/activity_bloom_library.xml:29-37`).
- `DownloadsView` inflates `res/layout/downloads.xml`, which is an empty vertical `LinearLayout` (`java/DownloadsView.java:250-252`, `res/layout/downloads.xml:1-11`). With no child it has zero height and the WebView reaches the bottom of the screen (`java/DownloadsView.java:30-31`).

## 2.3 App bar

- Theme `AppTheme` has parent `Theme.AppCompat.Light.DarkActionBar` with `colorPrimary` `#4E4E4E`, `colorPrimaryDark` `#4E4E4E`, `colorAccent` `#DDDDDD`, `android:textAllCaps=false`, and `statusBarBackground` `#4E4E4E` (`res/values/styles.xml:4-10`). The activity therefore has the standard AppCompat action bar.
- Left: the Up arrow, turned on by `actionBar.setDisplayHomeAsUpEnabled(true)` (`java/BloomLibraryActivity.java:32-35`). Tapping it calls `handleBack()` (`java/BloomLibraryActivity.java:134-139`); see 2.6.
- Title: the title of the web page. It is set from `WebChromeClient.onReceivedTitle` (`java/BloomLibraryWebChromeClient.java:44-49`) and again from `WebViewClient.onPageFinished` using `view.getTitle()` (`java/BloomLibraryWebViewClient.java:211-215`). The manifest gives the activity no label of its own (`app/src/main/AndroidManifest.xml:268-271`), so until the first page title arrives the title is the application label `@string/app_name`, "Bloom Reader" (`app/src/main/AndroidManifest.xml:11`, `res/values/strings.xml:2`).
- Right: one menu item from `res/menu/bloom_library_menu.xml` (`java/BloomLibraryActivity.java:119-123`):
  - id `bloom_library_home`, icon `@drawable/ic_baseline_home_24`, title `My Books` (a literal in the XML, not a string resource), `showAsAction="always"` (`res/menu/bloom_library_menu.xml:5-9`).
  - The icon is a `24dp` vector of a house, white (`res/drawable/ic_baseline_home_24.xml:1-5`).
  - Tapping it calls `finish()`, which closes the library screen and returns to the main screen whatever the WebView history is (`java/BloomLibraryActivity.java:125-132`).

## 2.4 WebView configuration

| Setting | Value | Source |
| --- | --- | --- |
| `WebView.setWebContentsDebuggingEnabled` | `true`, in every build | `java/BloomLibraryActivity.java:37-38` |
| `clearCache(false)` | called once in `onCreate` | `java/BloomLibraryActivity.java:43-46` |
| User-agent string | unchanged; the line that appended `;sil-bloom` is commented out | `java/BloomLibraryActivity.java:48-51` |
| JavaScript interface | a `WebAppInterface` registered as `ParentProxy` | `java/BloomLibraryActivity.java:53-56` |
| `setJavaScriptEnabled` | `true` | `java/BloomLibraryActivity.java:58` |
| `setMediaPlaybackRequiresUserGesture` | `false` | `java/BloomLibraryActivity.java:59` |
| Download listener | forwards to `DownloadsView.onDownloadStart` | `java/BloomLibraryActivity.java:66-74` |
| `WebViewClient` | `new BloomLibraryWebViewClient(this)` | `java/BloomLibraryActivity.java:77` |
| `WebChromeClient` | `new BloomLibraryWebChromeClient(this)` | `java/BloomLibraryActivity.java:78` |
| `setLayerType` | `View.LAYER_TYPE_HARDWARE` | `java/BloomLibraryActivity.java:86` |

The activity does not call `setDomStorageEnabled`, `setDatabaseEnabled`, `setTextZoom` or any of the file-access setters (`java/BloomLibraryActivity.java:57-59`).

`BloomLibraryWebViewClient.shouldInterceptRequest` and `onReceivedSslError` only call `super` (`java/BloomLibraryWebViewClient.java:61-74`, `java/BloomLibraryWebViewClient.java:206-209`). The app adds no headers and does no caching of its own.

## 2.5 Start URL

`mBrowser.loadUrl(host + "/app-hosted-v1/langs")` (`java/BloomLibraryActivity.java:104-105`).

| Condition | `host` | Full start URL | Source |
| --- | --- | --- | --- |
| `BuildConfig.DEBUG` is true, or `BuildConfig.FLAVOR` equals `"alpha"` | `https://alpha.bloomlibrary.org` | `https://alpha.bloomlibrary.org/app-hosted-v1/langs` | `java/BloomLibraryActivity.java:89-90` |
| otherwise (a release build of the `production` flavor) | `https://bloomlibrary.org` | `https://bloomlibrary.org/app-hosted-v1/langs` | `java/BloomLibraryActivity.java:88` |

- The URL has no query parameters. The app passes no language list, no device information and no host parameter; the page under `/app-hosted-v1/langs` decides what to show.
- The flavors that exist are `alpha` and `production`; `beta` is commented out (`app/build.gradle:81-101`).
- The class comment says that URLs with the leading `app-hosted-v1` element give a layout designed for downloading books to a device (`java/BloomLibraryActivity.java:18-21`).
- Commented-out hosts for local development: `http://10.0.2.2:3000` and `http://192.168.0.246:3000` (`java/BloomLibraryActivity.java:95-102`). Cleartext HTTP is permitted only for `localhost` and `10.0.2.2` (`res/xml/network_security_config.xml:5-14`).
- An exception from this block is logged with tag `"Load"` and nothing else happens (`java/BloomLibraryActivity.java:107-109`).

## 2.6 Which URLs stay in the WebView, and Back

`BloomLibraryWebViewClient.shouldOverrideUrlLoadingInternal` (`java/BloomLibraryWebViewClient.java:36-49`), called from both overloads of `shouldOverrideUrlLoading` (the `String` overload is kept for Android 6) (`java/BloomLibraryWebViewClient.java:25-34`):

- If the URL has a query parameter `external` whose value is exactly `true`, the app starts `Intent.ACTION_VIEW` for that URL (the external browser or other handler) and the WebView does not navigate (`java/BloomLibraryWebViewClient.java:39-44`).
- Every other URL loads in the WebView, whatever its host (`java/BloomLibraryWebViewClient.java:45-48`).
- A comment notes that the WebView never sees links that the site's own router handles (`java/BloomLibraryWebViewClient.java:37`).

Back (`java/BloomLibraryActivity.java:141-156`):

- The system Back button (through an `OnBackPressedCallback`) and the Up arrow both call `handleBack()` (`java/BloomLibraryActivity.java:134-148`).
- `handleBack()`: if `mBrowser.canGoBack()`, call `mBrowser.goBack()`; otherwise `finish()` (`java/BloomLibraryActivity.java:150-156`).

## 2.7 Messages from the web page to the app

The page calls `ParentProxy.postMessage(...)` or `ParentProxy.receiveMessage(...)` (`java/WebAppInterface.java:37-49`). `BloomLibraryActivity.receiveMessage` compares the whole string; these messages are plain strings and not JSON (`java/BloomLibraryActivity.java:166-177`):

| Message | Action | Source |
| --- | --- | --- |
| `go_home` | `finish()`: return to the main screen. | `java/BloomLibraryActivity.java:168-172` |
| `close_keyboard` | Hide the soft keyboard: `InputMethodManager.hideSoftInputFromWindow(mBrowser.getWindowToken(), 0)`. | `java/BloomLibraryActivity.java:173-176` |
| anything else | ignored | `java/BloomLibraryActivity.java:167-177` |

The app sends no messages into the page.

Console errors: `BloomLibraryWebChromeClient.onConsoleMessage` first calls the inherited handler of `ReaderWebChromeClient` and then repeats the same logging and the same Toast for sources that contain `/activities/` (`java/BloomLibraryWebChromeClient.java:18-42`). An error from such a source is therefore logged twice and the Toast is requested twice.

## 2.8 How a download is detected and started

### 2.8.1 Detection

- The app does not match any URL pattern. It relies on the WebView's `DownloadListener`, which the WebView calls when it is asked to load content that it will not display (Android platform behaviour). The listener passes `url`, `userAgent`, `contentDisposition`, `mimetype`, `contentLength`, and additionally `mBrowser.getUrl()` (the address of the page that is showing) to `DownloadsView.onDownloadStart` (`java/BloomLibraryActivity.java:66-74`).
- `onDownloadStart` uses only `url` and the page address; `userAgent`, `contentDisposition`, `mimetype` and `contentLength` are ignored (`java/DownloadsView.java:356-381`).

### 2.8.2 File name

- `fileName` = the decoded path of the download URL, with everything up to and including the last `/` removed, and then the last `.` and everything after it removed (`java/DownloadsView.java:238-246`, `java/DownloadsView.java:360-361`). Example: a URL whose path ends in `/My+Book.bloompub` gives `My+Book`.
- If `fileName` is null or empty, a long Toast shows "A problem occurred while downloading that book." (not localized) and nothing else happens (`java/DownloadsView.java:362-371`).

### 2.8.3 The request

The download is done by the Android system `DownloadManager` (`java/DownloadsView.java:254`, `java/DownloadsView.java:372-380`):

| Property | Value | Source |
| --- | --- | --- |
| URI | the download URL | `java/DownloadsView.java:372` |
| Title | string `downloading_file` ("Downloading %s", `res/values/strings.xml:112`) formatted with `fileName` | `java/DownloadsView.java:373-374` |
| Destination | `Uri.fromFile(new File(getDownloadDir(), fileName + ".bloompub"))` | `java/DownloadsView.java:375-377` |
| Description | the address of the page that was showing in the WebView | `java/DownloadsView.java:378` |

- `getDownloadDir()` is the folder `bl-downloads` inside `getContext().getExternalFilesDir(null)`, created if missing (`java/DownloadsView.java:43`, `java/DownloadsView.java:231-233`).
- The request sets nothing else: no notification visibility, no allowed network types, no headers and no cookies (`java/DownloadsView.java:372-379`). The `DownloadManager` defaults apply.
- After `enqueue`, `showDownloadProgress(downloadId, downloadDest)` is called (`java/DownloadsView.java:379-380`).

## 2.9 Download progress UI

### 2.9.1 When it appears

`showDownloadProgress` (`java/DownloadsView.java:404-433`):

- If the id is already tracked, nothing happens (`java/DownloadsView.java:409-414`).
- If no download is being tracked: a new `DownloadProgressView` is created, given the destination path, and added to the `DownloadsView`. Any existing child (for example a `BookReadyView` from an earlier download) is removed first (`java/DownloadsView.java:419-428`).
- If at least one download is already being tracked: the existing progress view is switched to its multiple-books text by `mProgressView.setBook("")`, and `mRecentMultipleDownloads` is set to true (`java/DownloadsView.java:415-418`).
- The download is recorded in `mDownloadsInProgress` (`java/DownloadsView.java:429`). When this is the first one, the monitoring task starts (`java/DownloadsView.java:430-432`).

### 2.9.2 Appearance

`res/layout/download_progress_layout.xml`:

- A bar across the full width, `70dp` high, background `colorPrimaryDark` `#4E4E4E`, with a `1dp` top margin (`res/layout/download_progress_layout.xml:9-13`).
- Message `TextView` (id `book_ready_message`): top left; margins start `16dp`, top `8dp`, end `16dp`; text size `16sp`; text colour `#FFF`; its end is constrained to the start of the Cancel button with horizontal bias 0 (`res/layout/download_progress_layout.xml:15-27`).
- Cancel `Button` (id `download_close`): borderless style, bottom right, end margin `8dp`, text `@string/cancel` "Cancel" (`res/values/strings.xml:15`) with `textAllCaps="true"`, text colour `colorDownloadButtons` `#4DF63E`, transparent background tint (`res/layout/download_progress_layout.xml:29-40`).
- `ProgressBar` (id `download_progressBar`): horizontal style, height `5dp`, width from the left edge (start margin `16dp`) to the start of the Cancel button (end margin `16dp`), vertically constrained between the bottom of the message and the bottom of the bar (`res/layout/download_progress_layout.xml:42-56`).
- Progress drawable `res/drawable/progress_bar_appearance.xml`: track `#FFF` with `5dp` corner radius; filled part `colorDownloadButtons` `#4DF63E` with `5dp` corner radius (`res/drawable/progress_bar_appearance.xml:2-22`).

### 2.9.3 Texts

`DownloadProgressView.updateMessage` (`java/DownloadProgressView.java:78-93`):

- One download: "Downloading %s" (`res/values/strings.xml:112`), where `%s` is `titleFromName(<file name of the destination>)` (`java/DownloadProgressView.java:88-92`).
- `titleFromName` replaces every `+` with a space, collapses runs of spaces to one space, and removes `.bloompub` and `.bloomd` (`java/DownloadProgressView.java:62-76`).
- More than one download at once: "Downloading books" (`res/values/strings.xml:113`, `java/DownloadProgressView.java:83-87`).

### 2.9.4 Progress value

- A single background thread polls `DownloadManager` for each tracked download, then sleeps 500 ms, and repeats while any download is tracked (`java/DownloadsView.java:145-206`).
- For `STATUS_RUNNING` with a known total size and more than 0 bytes downloaded, progress = `downloadedBytes * 100 / totalBytes`. For `STATUS_SUCCESSFUL`, progress = 100. For `STATUS_PAUSED`, `STATUS_PENDING` and `STATUS_FAILED` the value is left unchanged (`java/DownloadsView.java:158-178`).
- The local variable `progress` is shared by all downloads in the loop and starts at 0, so a download whose status does not set it receives the value last computed for another download (`java/DownloadsView.java:151`, `java/DownloadsView.java:185-187`).
- The bar shows the integer average of the progress of the downloads still being tracked, on a scale of 0 to 100 (`java/DownloadsView.java:128-143`, `java/DownloadProgressView.java:95-100`). A source comment calls this an approximation (`java/DownloadsView.java:128-131`).

### 2.9.5 Cancel

Tapping Cancel calls `DownloadsView.cancelDownloads()` (`java/DownloadProgressView.java:41-47`), which (`java/DownloadsView.java:97-113`):

- for every tracked download: `mDownloadManager.remove(downloadId)` and deletes the partly downloaded file at its destination;
- clears `mDownloadsInProgress`;
- removes the progress view, so the `DownloadsView` returns to zero height.

All downloads in progress are cancelled together. No confirmation is asked for and no message is shown.

## 2.10 When a download finishes

### 2.10.1 Notification

Each `DownloadsView` registers a `BroadcastReceiver` for `DownloadManager.ACTION_DOWNLOAD_COMPLETE` when it is constructed, with `ContextCompat.RECEIVER_EXPORTED` (`java/DownloadsView.java:256-258`), and unregisters it in `onDetachedFromWindow` (`java/DownloadsView.java:384-389`).

On a broadcast (`java/DownloadsView.java:435-467`):

1. The download id is read; if this view is not tracking it, the broadcast is ignored (`java/DownloadsView.java:444-446`).
2. The description (the page address saved in 2.8.3) is read back from `DownloadManager` (`java/DownloadsView.java:449-451`).
3. The id is removed from `mDownloadsInProgress` (`java/DownloadsView.java:452`).
4. `handleDownloadComplete(destPath, downloadId, description)` is called (`java/DownloadsView.java:453`).
5. If nothing else is being tracked: the download folder is emptied and `mRecentMultipleDownloads` is set to false (`java/DownloadsView.java:454-460`, `java/DownloadsView.java:391-402`).

The receiver does not read the download's status column; success is judged only by whether the destination file exists (`java/DownloadsView.java:447-453`, `java/DownloadsView.java:470-471`).

### 2.10.2 `handleDownloadComplete`

`java/DownloadsView.java:469-504`:

- If the destination file does not exist: `mDownloadManager.remove(downloadId)` and return. Nothing is shown (`java/DownloadsView.java:470-484`).
- Otherwise:
  1. The file is copied to `BookCollection.getLocalBooksDirectory()` under the name `<fileName>.bloompub`, where `fileName` is derived from the destination path as in 2.8.2 (`java/DownloadsView.java:486-488`). The local books directory is the folder `books` inside the app's internal `getFilesDir()` (`java/models/BookCollection.java:181-185`). An existing file with the same name is overwritten (`java/IOUtilities.java:524-565`). The result of the copy is not checked (`java/DownloadsView.java:488`).
  2. The analytics event `Download Book` is reported (see 2.10.3) (`java/DownloadsView.java:490`).
  3. The downloaded file in `bl-downloads` is deleted (`java/DownloadsView.java:492`).
  4. `mDownloadManager.remove(downloadId)` (`java/DownloadsView.java:493-496`).
  5. `MainActivity.noteNewBookInPrivateDirectory(dest.getPath())` (`java/DownloadsView.java:497`); see 2.11.
  6. `updateUiForNewInstance(dest.getPath())` is called on every existing `DownloadsView` (the static list `sInstances` holds the one in `BloomLibraryActivity` and the one in `MainActivity`) (`java/DownloadsView.java:45`, `java/DownloadsView.java:249`, `java/DownloadsView.java:498-503`).

### 2.10.3 Analytics event `Download Book`

`ReportDownloadAnalytics` (`java/DownloadsView.java:506-538`) sends these properties:

| Property | Value | Source |
| --- | --- | --- |
| `bookInstanceId`, `title`, `originalTitle`, `brandingProjectName`, `publisher`, `originalPublisher` | the fields of the same names in the book's `meta.json`, or `""` | `java/DownloadsView.java:527-533` |
| `bookDbId` | the part of the page address between its last `/` and its last `?` (or the end) | `java/DownloadsView.java:512-519` |
| `lang` | the part of the page address after its last `lang=` | `java/DownloadsView.java:520-523` |
| `downloadSourceUrl` | the page address | `java/DownloadsView.java:536` |

A source comment gives an example page address: `https://alpha.bloomlibrary.org/app-hosted-v1/language:af/book/FONq0aa85h?lang=af` (`java/DownloadsView.java:510-511`). Location properties are added as in 1.9.3 (`java/DownloadsView.java:537`).

### 2.10.4 The "book ready" UI

`updateUiForNewInstance(bookPath)`, per `DownloadsView` (`java/DownloadsView.java:559-571`):

- If this view is still tracking any download, nothing changes; the progress bar stays (`java/DownloadsView.java:560-562`).
- Otherwise the first child (the progress view, or an earlier `BookReadyView`) is removed and a new `BookReadyView` is added (`java/DownloadsView.java:563-570`).
- The `BookReadyView` gets `bookPath`, or `""` when this view's `mRecentMultipleDownloads` is true (`java/DownloadsView.java:568`).

Appearance, `res/layout/book_ready_layout.xml`:

- The same bar as the progress UI: full width, `70dp` high, background `#4E4E4E`, `1dp` top margin (`res/layout/book_ready_layout.xml:10-14`).
- Message `TextView`: top left; margins start `16dp`, top `8dp`, end `16dp`; `16sp`; colour `#FFF` (`res/layout/book_ready_layout.xml:16-28`).
- `Button` (id `book_ready_read_now`): borderless, bottom right, end margin `16dp`, `textAllCaps="true"`, text colour `#4DF63E`, transparent background tint (`res/layout/book_ready_layout.xml:30-41`).

Texts (`java/BookReadyView.java:46-54`):

| Case | Message | Button |
| --- | --- | --- |
| one book (`mBookPath` is a path) | "Book download is complete" (`res/values/strings.xml:110`) | "Read Now" (`res/values/strings.xml:109`) |
| several books (`mBookPath` is `""`) | "Book downloads are complete" (`res/values/strings.xml:111`) | "View books" (`res/values/strings.xml:114`) |

Both button texts are displayed in capitals because of `textAllCaps`.

The button calls `DownloadsView.viewBooks(mBookPath)` (`java/BookReadyView.java:36`), which (`java/DownloadsView.java:542-557`):

1. removes the first child from every `DownloadsView` instance, so the bar disappears from both the library screen and the main screen (`java/DownloadsView.java:545-549`);
2. if the path is not `""`: calls `MainActivity.launchReader(getContext(), bookPath, null)`, which opens the book in `ReaderActivity` (`java/DownloadsView.java:550-551`). `BloomLibraryActivity` is not finished, so Back from the reader returns to the library page;
3. if the path is `""` and the view is inside `BloomLibraryActivity`: finishes `BloomLibraryActivity`, returning to the main screen (`java/DownloadsView.java:552-556`);
4. if the path is `""` and the view is inside `MainActivity`: nothing more happens.

The `BookReadyView` has no close button and no timeout. It stays until its button is tapped, another download starts (`java/DownloadsView.java:423-425`), or another download finishes and replaces it (`java/DownloadsView.java:563-565`).

## 2.11 How the downloaded book gets into the collection

- `MainActivity.noteNewBookInPrivateDirectory(path)` calls `onNewOrUpdatedBook(path)` on the current `MainActivity` instance, or does nothing if there is none (`java/MainActivity.java:109`, `java/MainActivity.java:122-126`).
- `onNewOrUpdatedBook` runs `updateForNewBook(path)` on the UI thread (`java/MainActivity.java:821-825`).
- `updateForNewBook` (`java/MainActivity.java:838-854`):
  1. returns if the book collection is not loaded yet (`java/MainActivity.java:839-843`);
  2. adds the book to the collection unless an entry with that path is already there (`java/MainActivity.java:844-845`, `java/models/BookCollection.java:79-85`);
  3. highlights the book and scrolls to it (`java/MainActivity.java:846`);
  4. plays the sound `R.raw.bookarrival`, unless `sSkipNextNewFileSound` is set, in which case it clears that flag (`java/MainActivity.java:847-852`, `java/MainActivity.java:831-836`);
  5. shows a short Toast: `<book name> added or updated` (not localized), where the name is the `title` from the book's `meta.json`, or the file name with `+` replaced by spaces when there is no title (`java/MainActivity.java:853`, `java/models/BookOrShelf.java:80-86`).
- These steps run at the moment that the download completes. If the library screen is in front at that time, the sound and the Toast occur while the user is on the library screen.
- Highlight: any earlier highlight is cleared, the book's `highlighted` flag is set, and the row's background becomes `new_book_highlight` `#80D8FF` (`java/BookListAdapter.java:215-239`, `java/BookListAdapter.java:81-82`). The code sets no timer to clear the highlight; it is cleared when another highlight is applied or when the selection is cleared (`java/BookListAdapter.java:178-182`, `java/BookListAdapter.java:222-223`, `java/BookListAdapter.java:249-262`).
- Scroll: a `LinearSmoothScroller` with `SNAP_TO_START` scrolls the list so that the book's row is at the top (`java/MainActivity.java:856-864`, `java/MainActivity.java:874-889`).

## 2.12 Several downloads at once

- A second download can be started while the first is running; nothing prevents it (`java/DownloadsView.java:356-381`).
- There is always at most one bar. With two or more downloads it shows "Downloading books" and the average progress (2.9.3, 2.9.4), and Cancel cancels all of them (2.9.5).
- Each book is copied into the collection, reported to analytics, and announced with the sound and Toast as it finishes (2.10.2, 2.11). The highlight moves to the most recently finished book (`java/BookListAdapter.java:222-223`).
- In the `DownloadsView` that started the downloads, the progress bar stays until the last one finishes; then one `BookReadyView` appears with "Book downloads are complete" and "View books" (`java/DownloadsView.java:560-568`). `mRecentMultipleDownloads` is reset to false after that, so a later single download is reported as a single one (`java/DownloadsView.java:454-460`).
- The other `DownloadsView` (the one on the main screen, when the downloads were started from the library screen) is not tracking those downloads and its `mRecentMultipleDownloads` is false. Each time a book finishes, it replaces its child with a `BookReadyView` for that one book ("Book download is complete", "Read Now") (`java/DownloadsView.java:498-503`, `java/DownloadsView.java:559-570`). Tapping the button in either view removes the bar from both (`java/DownloadsView.java:545-549`).

## 2.13 Leaving and returning while a download runs

`updateUItoCurrentState()` runs in `BloomLibraryActivity.onResume` and in `MainActivity` on resume (`java/BloomLibraryActivity.java:112-117`, `java/MainActivity.java:801-802`). It (`java/DownloadsView.java:261-336`):

1. removes every child that is not a `BookReadyView`, and clears `mDownloadsInProgress` (`java/DownloadsView.java:277-284`);
2. queries `DownloadManager` for all downloads; if the query throws `IllegalStateException`, it obtains the `DownloadManager` again and retries once (`java/DownloadsView.java:286`, `java/DownloadsView.java:338-354`);
3. skips every download whose local path does not contain `/bl-downloads/` (`java/DownloadsView.java:289-302`);
4. for a download with status `STATUS_RUNNING`, `STATUS_PAUSED` or `STATUS_PENDING`: calls `showDownloadProgress`, so the progress bar appears on whichever of the two screens has just resumed (`java/DownloadsView.java:316-320`);
5. for `STATUS_SUCCESSFUL`: calls `handleDownloadComplete`, so a download that finished while the app was not running is copied into the collection and announced now (`java/DownloadsView.java:321-326`);
6. ignores any other status, including failed (`java/DownloadsView.java:312-314`);
7. if nothing is being tracked afterwards, deletes every file in `bl-downloads` (`java/DownloadsView.java:335`, `java/DownloadsView.java:391-402`).

Consequences that follow from this code:

- A download continues after the user leaves the library screen or the app, because the system `DownloadManager` runs it (`java/DownloadsView.java:379`).
- After the user presses "My Books" during a download, the main screen shows the progress bar at its bottom when it resumes (step 4).
- A `BookReadyView` that is already showing is kept across a resume (step 1; the reasoning is in the comment at `java/DownloadsView.java:262-275`).
- If a completed download is found while `MainActivity` has not yet loaded its collection, `updateForNewBook` returns without highlighting; the file is already in the `books` folder (`java/MainActivity.java:839-843`, `java/DownloadsView.java:487-488`).

## 2.14 Failure and no connectivity

- The app never checks connectivity. `ConnectivityReceiver.onReceive` is empty (`java/ConnectivityReceiver.java:12-18`).
- `BloomLibraryWebViewClient` does not override `onReceivedError` or `onReceivedHttpError` (`java/BloomLibraryWebViewClient.java:18-216`). When the start page or a later page cannot be loaded, the user sees whatever the WebView shows by default. The app shows no message and offers no retry.
- The download URL has no usable file name: Toast "A problem occurred while downloading that book." (2.8.2).
- `STATUS_FAILED` during polling: no action; both the monitoring loop and the resume scan carry "todo" or "ignore" comments (`java/DownloadsView.java:175-177`, `java/DownloadsView.java:312-314`).
- A completion broadcast for a download whose destination file does not exist: the download is removed from tracking and from `DownloadManager`; no `BookReadyView` is created and no error is shown (`java/DownloadsView.java:452-453`, `java/DownloadsView.java:470-484`). `updateUiForNewInstance` is not called on this path, so the progress view is not removed by this code; it is removed the next time `updateUItoCurrentState` runs (on the next resume) or when another download starts and finishes (`java/DownloadsView.java:277-282`).
- Exceptions inside the polling loop are caught and printed (`java/DownloadsView.java:190-192`).
- The copy into the `books` folder returns false on failure and deletes the partial copy (`java/IOUtilities.java:524-534`), but `handleDownloadComplete` ignores the result and continues with analytics, deletion of the source, and the "book ready" UI (`java/DownloadsView.java:488-503`).

---

# Not determined from the code

1. **The files of bloom-player.** `app/src/main/assets/bloom-player` is git-ignored and absent from the checkout, and `app/node_modules` is absent, so the list of files that ship (including the exact casing of `bloomplayer.htm` on disk) was not verified. Only the version (`^2.20.1`, locked to `2.20.2`) and the copy rule are known.
2. **What bloom-player does with each URL parameter** (`showBackButton`, `allowToggleAppBar`, `initiallyShowAppBar`, `centerVertically`, `hideFullScreenButton`, `independent`, `host`), and when it sends each message type. That is defined in the bloom-player package, not in this repository.
3. **Whether bloom-player sends message types that the app does not handle.** The app logs unknown types; the full list that the player can send is in bloom-player.
4. **Whether the reading position in a book is remembered.** The app stores none. DOM storage is enabled, so bloom-player could store it; this was not examined.
5. **Whether anything keeps the screen on while reading.** The app's code does not. Whether bloom-player does (for example with the Screen Wake Lock API or media playback) was not examined.
6. **Which URLs on bloomlibrary.org lead to a download, and what the download URL looks like.** The app has no URL pattern; it reacts to the WebView's download listener. The link format, and the use of the `external=true` parameter and of the `go_home` and `close_keyboard` messages, are decided by the bloomlibrary.org site under `/app-hosted-v1/`.
7. **How the library page chooses its languages.** The start URL carries no parameters, so any language choice is made by the site.
8. **What the user sees when the library page fails to load without connectivity.** The app does not handle the error; the appearance is the WebView's default error page, which varies by WebView version.
9. **Whether the system shows a download notification, and what `DownloadManager` does on a network failure** (retry, pause, leave a partial file at the destination). The request sets no notification or network options; the result is `DownloadManager` default behaviour.
10. **Whether `DownloadManager` sends `ACTION_DOWNLOAD_COMPLETE` for a failed download in all supported Android versions (API 21 to 36).** The behaviour described in 2.14 for a failed download depends on that broadcast arriving.
11. **Whether the `loadingPanel` spinner is ever visible to the user.** The WebView is drawn over it and the app never hides it; whether it shows through depends on whether the WebView and the player page paint an opaque background before the book appears.
12. **The appearance of `@drawable/ic_search`** on the "Get more books from our library" button, and the rest of the main screen. Those belong to the main screen and were not read for this document.
13. **Whether `MainActivity.sCurrentInstance` can refer to a `ShelfActivity`** at the time a download completes, and how highlighting behaves in that case. `ShelfActivity` was not read.
