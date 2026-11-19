# Bloom Reader (Android): getting books into the app, storage, analytics, settings, localization, build and release

This document describes what the Android app in `D:\dev\BloomReader` does, as read from its source at commit `1b616ee` (2026-09-22). It covers every way that a book reaches the app other than the in-app Bloom Library browser, and it covers storage, analytics, persisted settings, localization, and the build and release setup.

Source citations are relative to `D:\dev\BloomReader`. Two prefixes are shortened in citations:

- `J/` means `app/src/main/java/org/sil/bloom/reader/`
- `R/` means `app/src/main/res/`

Android version names used below: API 29 is Android 10, API 30 is Android 11, API 31 is Android 12.

## 1. File types

| Extension | Meaning | Source |
|---|---|---|
| `.bloompub` | A book. A zip file. | `J/IOUtilities.java:51` |
| `.bloomd` | The older extension for the same book format. | `J/IOUtilities.java:51` |
| `.bloomshelf` | A bookshelf file. | `J/IOUtilities.java:52` |
| `.bloombundle` | A tar archive that holds books and bookshelf files. | `J/IOUtilities.java:53`, `J/ImportBundleTask.java:87-88` |
| `.enc` | A suffix that some file transfer tools append to the names above. | `J/IOUtilities.java:56-57` |

A `.bloomd` file inside the app's book folder is renamed to `.bloompub` by `BookCollection.fixBloomd`. If a `.bloompub` with the same base name already exists, the file with the later modified time is kept and the other is deleted (`J/models/BookCollection.java:622-638`). This runs for every file in the book folder each time the book list loads (`J/models/BookCollection.java:326-329`) and whenever a book is added (`J/models/BookCollection.java:79-80`, `J/MainActivity.java:844`).

### 1.1 Validity check for a book file

`IOUtilities.isValidZipFile` and `IOUtilities.isValidZipUri` with `CHECK_BLOOMPUB` accept a file when all of these hold (`J/IOUtilities.java:213-307`, `J/IOUtilities.java:310-396`):

- It opens as a zip and every entry can be read to its declared size.
- It contains exactly one `.htm` or `.html` entry at the root of the zip (entry name without `/`), compared in lower case (`J/IOUtilities.java:238-242`, `J/IOUtilities.java:295`).
- It contains at least one `.css` entry anywhere (`J/IOUtilities.java:243-244`, `J/IOUtilities.java:295`).

A successful check is remembered in the SharedPreferences file `org.sil.bloom.reader.checkedfiles`, keyed by absolute path (or URI string) with the file's modified time as the value. When the stored time equals the current modified time, later checks return true without reading the zip (`J/IOUtilities.java:54`, `J/IOUtilities.java:214-225`, `J/IOUtilities.java:298-302`).

## 2. Opening a file from another app (intents)

### 2.1 Intent filters

All filters are on `MainActivity`, which is declared with `android:launchMode="singleTask"` and `android:exported="true"` (`app/src/main/AndroidManifest.xml:37-42`). Besides the launcher filter (`app/src/main/AndroidManifest.xml:43-47`), there are three active filters. Each has action `android.intent.action.VIEW` and categories `BROWSABLE` and `DEFAULT`.

| Filter | Schemes | Host | MIME type | Path patterns | Source |
|---|---|---|---|---|---|
| 1 | `file`, `content` | `*` | none declared | see below | `app/src/main/AndroidManifest.xml:71-125` |
| 2 | `file`, `content` | `*` | `*/*` | same as filter 1 | `app/src/main/AndroidManifest.xml:127-182` |
| 3 | `file`, `content` | none declared | list below | none | `app/src/main/AndroidManifest.xml:185-224` |

Path patterns in filters 1 and 2: for each of the six endings `.bloompub`, `.bloompub.enc`, `.bloomd`, `.bloomd.enc`, `.bloombundle`, `.bloombundle.enc`, there are six patterns, from `.*\\.bloompub` up to `.*\\..*\\..*\\..*\\..*\\..*\\.bloompub`. The extra patterns exist because Android's pattern matcher fails when the path has other periods before the extension (`app/src/main/AndroidManifest.xml:82-124`).

MIME types in filter 3 (`app/src/main/AndroidManifest.xml:201-223`):

- `application/vnd.bloom`, `application/bloom`
- `application/vnd.bloompub`, `application/bloompub`
- `application/vnd.bloomd`, `application/bloomd`
- `application/vnd.bloombundle`, `application/bloombundle`
- `application/octet-stream` (added because Gmail does not put the file name in the path)
- `application/zip` (added for WhatsApp)
- `application/x-zip` (added for Google Drive)

Because of `application/octet-stream`, Android offers Bloom Reader for any file that another app sends with that type (`app/src/main/AndroidManifest.xml:210-216`).

A fourth filter, which would match every `content` URI with MIME type `*/*`, is commented out (`app/src/main/AndroidManifest.xml:243-262`).

There is no `.bloomshelf` path pattern, no `http`/`https` scheme, and no custom URL scheme in the manifest (`app/src/main/AndroidManifest.xml:43-224`).

### 2.2 What happens when the intent arrives

- If the app is not running, `MainActivity.onCreate` calls `createMainActivity`, which calls `processIntentData(getIntent())` (`J/MainActivity.java:115`, `J/MainActivity.java:549-553`).
- If the app is running, Android calls `onNewIntent`. The code comment says that the OS destroys any `ReaderActivity` or other activity above `MainActivity` first. `onNewIntent` sends any pending reading-progress analytics report (section 8.5), clears the flag `alreadyOpenedFileFromIntent`, and calls `processIntentData` (`J/MainActivity.java:503-515`).
- `alreadyOpenedFileFromIntent` is saved in the activity's instance state under the key `alreadyOpenedFileFromIntent`, so that a recreated activity does not process the same intent twice (`J/MainActivity.java:87-90`, `J/MainActivity.java:551-552`, `J/MainActivity.java:1615-1619`).

`processIntentData` (`J/MainActivity.java:688-705`):

1. Returns if the intent has no data URI or the flag is set.
2. Gets the file name. For a `content` URI the name is the `OpenableColumns.DISPLAY_NAME` value from the content resolver; for other URIs it is the URI path. If the resolver is null or the query throws `SecurityException`, the name is null and nothing happens (`J/IOUtilities.java:792-811`).
3. If the name ends with `.bloompub`, `.bloomd`, `.bloompub.enc` or `.bloomd.enc`, it calls `importBookOrShelf(uri, true)` (`J/MainActivity.java:696-697`, `J/IOUtilities.java:81-89`).
4. Otherwise, if the name ends with `.bloombundle`, it calls `importBloomBundle(uri)` (`J/MainActivity.java:698-699`).
5. Otherwise it logs `Couldn't figure out how to open URI: ` plus the URI and shows nothing (`J/MainActivity.java:700-703`).

Consequences of step 3 to 5 as coded:

- A name ending in `.bloombundle.enc` matches the manifest filters but reaches step 5, so nothing is imported and no message is shown (`app/src/main/AndroidManifest.xml:94`, `J/MainActivity.java:698-703`).
- A `.bloomshelf` file that arrives through filter 3 reaches step 5 (`J/MainActivity.java:696-703`).

### 2.3 Importing one book (`importBookOrShelf(uri, true)`)

`BookCollection.ensureBookOrShelfIsInCollection` decides what to do with the URI (`J/models/BookCollection.java:511-555`):

| Case | Result |
|---|---|
| URI or its path is null | returns null (treated as failure) (`J/models/BookCollection.java:512-513`) |
| URI path contains the app's book folder path plus `/` | no copy; reported as not new (`J/models/BookCollection.java:520-521`) |
| URI is inside `BloomExternal` on the SD card | no copy; the URI string is added to the collection if it is not already there (`J/models/BookCollection.java:526-534`) |
| A file with the same name exists in the book folder and its modified time is earlier than the incoming file's | no copy; reported as not new (`J/models/BookCollection.java:540-543`) |
| Otherwise | the file is copied into the book folder under its own name with any `.enc` suffix removed (`J/models/BookCollection.java:537-545`, `J/IOUtilities.java:110-115`) |

After a copy, the new file is validated: a `.bloomshelf` with `BloomShelfFileReader.isValidShelf`, anything else with the book check of section 1.1. An invalid file is deleted and the import fails (`J/IOUtilities.java:567-587`). A valid file then goes through `fixBloomd` and `FixDuplicate` (`J/models/BookCollection.java:546-551`).

`FixDuplicate` handles names of the form `X (n).bloompub`, which browsers produce for a repeated download. If `X.bloompub` exists and both files have the same `bookInstanceId` in `meta.json`, the old `X.bloompub` is deleted and the new file is renamed to `X.bloompub` (`J/models/BookCollection.java:563-593`, `J/models/BookCollection.java:607-616`).

What the user then sees (`J/MainActivity.java:711-748`):

- The book was reported as not new: nothing visible happens. The method returns without opening the book (`J/MainActivity.java:715-717`).
- A new `.bloomshelf`: the book list is reloaded (`J/MainActivity.java:723-726`).
- A new book: the list is refreshed, the book opens in `ReaderActivity`, and `FileCleanupTask` runs on the source URI (section 7.3) (`J/MainActivity.java:727-731`). No toast and no sound are produced on this path.
- Failure: an alert dialog with title `Failed to import book.`, message `Bloom Reader was not able to read the book "%1$s".` with the file name, and an OK button (`J/MainActivity.java:735-746`, `R/values/strings.xml:35-36`).

### 2.4 Opening a file from inside the app

The navigation drawer has two items, `Open BloomPUB file` (`nav_open_bloompub_file`) and `Open BloomBundle file` (`nav_open_bloombundle_file`) (`R/menu/activity_main_drawer.xml:28-37`, `R/values/strings.xml:62-63`). Both call the same method, `ImportBloomReaderFile`, which launches `Intent.ACTION_OPEN_DOCUMENT` with category `OPENABLE` and type `*/*` (`J/MainActivity.java:1203-1208`, `J/MainActivity.java:1258-1263`).

When the user picks a file (`J/MainActivity.java:1266-1320`):

1. If the URI is inside `BloomExternal` on the SD card, the app takes a persistable read permission on it, because that file is read in place and never copied (`J/MainActivity.java:1274-1288`).
2. If the name ends with `.bloombundle`, the bundle is imported (section 5) (`J/MainActivity.java:1292-1295`).
3. Otherwise the file is validated: a name ending in `.bloomshelf` with `BloomShelfFileReader.isValidShelf`, any other name with the book check of section 1.1 (`J/MainActivity.java:1297-1300`).
4. If invalid, this English text is shown and nothing is imported: `This does not appear to be a Bloom Reader file. Try files ending with .bloompub, .bloombundle, .bloomshelf, or .bloomd.` On API 31 and later, when the book list is visible, it is a Snackbar with up to 5 lines; otherwise it is a long Toast (`J/MainActivity.java:1301-1315`).
5. If valid, `importBookOrShelf(uri, true)` runs as in section 2.3 (`J/MainActivity.java:1316`).

## 3. Receive books over WiFi

### 3.1 Entry point and screen

The drawer item `Receive books via WiFi` (`nav_get_wifi`) starts `GetFromWiFiActivity` for a result (`R/menu/activity_main_drawer.xml:6-9`, `R/values/strings.xml:72`, `J/MainActivity.java:1193-1195`).

`GetFromWiFiActivity` is an activity that is styled as a dialog (`WiFiDialogTheme`: no title bar, 80 to 95 percent of screen width, 90 to 95 percent of height) and excluded from recents (`app/src/main/AndroidManifest.xml:272-275`, `R/values/styles.xml:34-41`). Its layout, top to bottom (`R/layout/activity_get_from_wi_fi.xml:12-57`):

- Bold heading `Receive books from Bloom on a computer, over Wifi` (`R/values/strings.xml:20`).
- An image (`@drawable/get_book_from_wifi`) with content description `depiction of a book transferring from a laptop to a mobile device`.
- A scrolling text area (`wifi_progress` inside `wifi_progress_scroller`) to which progress lines are appended. After each append the view scrolls to the bottom (`J/wifi/GetFromWiFiActivity.java:97-105`).
- An `OK` button (`wifiOk`).

The OK button and the back button both close the screen and return the list of received file paths to `MainActivity` in the extra `newBooks` (`J/wifi/GetFromWiFiActivity.java:44-56`, `J/wifi/GetFromWiFiActivity.java:66-72`, `J/MainActivity.java:82`).

Each time the screen resumes (`J/wifi/GetFromWiFiActivity.java:109-128`):

- It gets the WiFi network name: the SSID when WiFi is enabled and the connection state is `CONNECTED` or `OBTAINING_IPADDR`; otherwise the string `Device Hotspot` when the reflection call `isWifiApEnabled` returns true; otherwise null (`J/wifi/GetFromWiFiActivity.java:144-174`, `R/values/strings.xml:33`).
- If null, it appends `The device does not appear to be connected to a WiFi network.` and does not start listening (`J/wifi/GetFromWiFiActivity.java:113-116`, `R/values/strings.xml:34`).
- Otherwise it appends `Looking for book advertisements on WiFi network %1s…` with the name in double quotes, and starts the service `NewBookListenerService` (`J/wifi/GetFromWiFiActivity.java:117-126`, `R/values/strings.xml:32`).

When the screen pauses, the service is stopped (`J/wifi/GetFromWiFiActivity.java:130-135`).

### 3.2 Protocol

Three ports are used.

| Port | Transport | Direction | Purpose | Source |
|---|---|---|---|---|
| 5913 | UDP broadcast | computer to phone | book advertisement | `J/wifi/NewBookListenerService.java:302` |
| 5915 | UDP | phone to computer | request for the book | `J/wifi/NewBookListenerService.java:50`, `J/wifi/NewBookListenerService.java:357` |
| 5914 | HTTP over TCP, server on the phone | computer to phone | the book file | `J/wifi/SyncServer.java:36` |

Step 1, advertisement. The phone opens a `DatagramSocket` on port 5913 with broadcast enabled, acquires a WiFi multicast lock named `lock`, and waits for one packet into a 15000-byte buffer. After each packet it closes the socket, releases the lock, and repeats while the service is running (`J/wifi/NewBookListenerService.java:64-80`, `J/wifi/NewBookListenerService.java:154-157`, `J/wifi/NewBookListenerService.java:298-313`). The packet body is a JSON object (`J/wifi/NewBookListenerService.java:89-100`):

| Field | Required | Use |
|---|---|---|
| `title` | yes | Book title. The phone looks for `<title>.bloompub` or `<title>.bloomd` in its book folder. |
| `version` | yes | An opaque string that is compared with the content of `version.txt` inside the existing book file. |
| `protocolVersion` | no, default `0.0` | Parsed as a float. |
| `sender` | no, default `unknown` | Shown in progress text. |

A packet that is not JSON, or lacks `title` or `version`, is ignored (`J/wifi/NewBookListenerService.java:149-153`). The sender's IP address is taken from the packet (`J/wifi/NewBookListenerService.java:88`).

Step 2, checks on the advertisement (`J/wifi/NewBookListenerService.java:81-148`):

- While a file is being received, advertisements are ignored (`J/wifi/NewBookListenerService.java:81-82`).
- After the phone requests a book, the next 3 advertisements are ignored, to give the transfer time to start (`J/wifi/NewBookListenerService.java:83-87`, `J/wifi/NewBookListenerService.java:146`).
- `protocolVersion` below 2.0: the English line `You need a newer version of Bloom editor to exchange data with this BloomReader` is appended once per service run, and the advertisement is ignored (`J/wifi/NewBookListenerService.java:101-107`).
- `protocolVersion` 3.0 or above: the English line `You need a newer version of BloomReader to exchange data with this sender` is appended once per service run, and the advertisement is ignored (`J/wifi/NewBookListenerService.java:108-116`).
- If the book file exists and its `version.txt` entry (UTF-8, with a leading byte order mark removed from either side) equals `version`, the book is up to date. The line `Found "%1$s", already have this version.` is appended once per title per service run (`J/wifi/NewBookListenerService.java:117-138`, `J/wifi/NewBookListenerService.java:271-292`, `R/values/strings.xml:22`).
- Otherwise the phone appends `Found new version of "%1$s" from "%2$s", requesting…` (book file exists) or `Found "%1$s" from "%2$s", requesting…` (it does not), where `%2$s` is `sender`, and requests the book (`J/wifi/NewBookListenerService.java:139-148`, `R/values/strings.xml:24-26`).

Step 3, request. The phone starts `SyncService`, which acquires a WiFi lock named `file transfer lock` and runs the HTTP server (`J/wifi/NewBookListenerService.java:192-211`, `J/wifi/SyncService.java:24-38`, `J/wifi/SyncService.java:47-52`). It then sends one UDP packet to the advertiser's IP address on port 5915. The body is UTF-8 JSON (`J/wifi/NewBookListenerService.java:343-358`):

| Field | Value |
|---|---|
| `deviceAddress` | The first site-local address found on any network interface of the phone; an empty string when none is found (`J/wifi/NewBookListenerService.java:237-262`). |
| `deviceName` | The system setting `device_name`; `Build.MODEL` is used only if reading that setting throws (`J/BloomReaderApplication.java:338-350`). |

Step 4, transfer. The computer sends an HTTP request to the phone on port 5914. Any request whose URI contains `/putfile` is handled; the HTTP method is not checked (`J/wifi/SyncServer.java:50-58`). The class comment gives the URL form `http://[ipaddress]:5914/putfile?path=bookTitle.bloompub` (`J/wifi/AcceptFileHandler.java:29-34`). Handling (`J/wifi/AcceptFileHandler.java:42-123`):

- The line `Downloading…` is appended to the progress text (`J/wifi/AcceptFileHandler.java:43`, `R/values/strings.xml:30`).
- The request body is written to `<book folder>/<path query parameter>`. Parent folders are created when missing (`J/wifi/AcceptFileHandler.java:44-64`).
- The body is read in blocks of up to 4096 bytes. If any block takes more than 1000 ms to arrive, or an exception occurs, the partial file is deleted (`J/wifi/AcceptFileHandler.java:58`, `J/wifi/AcceptFileHandler.java:87-113`).
- The response body is the text `success` or `failure` (`J/wifi/AcceptFileHandler.java:52`, `J/wifi/AcceptFileHandler.java:114`, `J/wifi/AcceptFileHandler.java:120`).

The received file is not checked with the validity check of section 1.1 at this point.

Step 5, completion (`J/wifi/NewBookListenerService.java:181-189`, `J/wifi/NewBookListenerService.java:222-234`):

- `SyncService` is stopped and the phone listens for advertisements again.
- `Done.` is appended on success; `Something went wrong. If the source is still available, we'll try again soon.` on failure (`R/values/strings.xml:28-29`).
- The sound `R/raw/bookarrival.mp3` is played in both cases.
- On success the title is added to the set of titles that are not announced again, and the file path is recorded for the result that the screen returns.

When the screen closes, `MainActivity` adds each returned path to the book collection, then for the last path it highlights and scrolls to the book and shows the Toast `<book name> added or updated` (the words ` added or updated` are hard-coded English). The arrival sound is not played a second time (`J/MainActivity.java:1621-1635`, `J/MainActivity.java:838-854`, `J/wifi/NewBookListenerService.java:230-233`).

### 3.3 Permissions used

`ACCESS_WIFI_STATE`, `WAKE_LOCK`, `INTERNET`, `ACCESS_NETWORK_STATE`, `CHANGE_WIFI_MULTICAST_STATE` (`app/src/main/AndroidManifest.xml:309-317`). The HTTP server library is `cz.msebera.android:httpclient:4.5.8` (`app/build.gradle:215-216`).

## 4. Receive books over USB

There is no USB code in the app. The computer copies a book file into a folder named `Bloom` at the root of the phone's shared internal storage, and the app picks it up from there. The computer also rewrites a small file named `something.modified` in that folder to signal a change (`J/BaseActivity.java:149-166`, `J/BloomReaderApplication.java:37`).

### 4.1 The menu item

The drawer item `Receive books via USB` (`nav_get_usb`) calls `GetFromBloomFolder(KindOfPermissionRequest.Usb)` (`R/menu/activity_main_drawer.xml:10-13`, `R/values/strings.xml:74`, `J/MainActivity.java:1196-1197`). Its purpose is to obtain access to the `Bloom` folder. Steps, in order (`J/MainActivity.java:1322-1353`):

1. The app has the legacy storage permission (section 6.1): it creates the `Bloom` folder if missing and shows the dialog of section 4.2.
2. The app has a persisted Storage Access Framework permission for the `Bloom` folder: it shows the dialog of section 4.2. It cannot create the folder in this case.
3. The `Bloom` folder does not exist: Toast `Please send a book from Bloom Editor and then choose this command again` (`R/values/strings.xml:76`).
4. API 29 or lower: it requests `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE` with request code `STORAGE_PERMISSION_USB` (2) (`J/MainActivity.java:321-324`, `J/MainActivity.java:1181`, `J/MainActivity.java:1344-1349`).
   - Granted: create the `Bloom` folder, move books from it (section 6.3), show the dialog of section 4.2, reload the book list, and retry the device identity setup (section 8.6) (`J/MainActivity.java:354-371`).
   - Denied: continue with step 5 (`J/MainActivity.java:372-377`).
5. API 30 or higher, or permission denied: an alert with title `Select Bloom directory`, message `To receive books via USB, you will need to give Bloom Reader permission to use the "Bloom" folder at the root of Internal Storage. Touch "USE THIS FOLDER"`, a picture of the system button (`ic_use_this_folder`), and an OK button. When the alert is dismissed in any way (OK, touching the picture, or touching outside), the system folder picker opens (`Intent.ACTION_OPEN_DOCUMENT_TREE`), positioned at the `Bloom` folder on API 26 and later (`J/MainActivity.java:1371-1423`, `J/SAFUtilities.java:37-39`, `J/SAFUtilities.java:180-196`, `R/values/strings.xml:88-89`).
6. When the picker returns a folder, the app takes persistable read and write permission on it, moves books from the `Bloom` folder (section 6.3), reloads the list, and shows the dialog of section 4.2 (`J/MainActivity.java:1640-1676`).

### 4.2 What the user is told

An alert with title `Receive books via USB`, message `Bloom Reader is ready to receive books via USB cable from the Bloom Editor program`, and an OK button (`J/MainActivity.java:1355-1362`, `R/values/strings.xml:74-75`).

### 4.3 How an arriving book is noticed

While `MainActivity` (or `ShelfActivity`, which extends it) is resumed, a task runs every 1000 ms (`J/MainActivity.java:784`, `J/MainActivity.java:816`, `J/BaseActivity.java:167-210`, `J/ShelfActivity.java:27`):

1. It reads the modified time of `Bloom/something.modified`, directly when the app has the legacy permission, or through the Storage Access Framework when it has permission for the `Bloom` folder. Without either permission it does nothing (`J/BaseActivity.java:180-201`).
2. If that time is unchanged, it stops (`J/BaseActivity.java:187-188`, `J/BaseActivity.java:197-198`).
3. Otherwise it finds the most recently modified book file in the `Bloom` folder. If that file is newer than the newest one seen before, the file is copied into the app's book folder and deleted from the `Bloom` folder, in every build flavor (`J/BaseActivity.java:215-246`, `J/BaseActivity.java:95-128`).
4. `MainActivity` then adds the book to the list, highlights it, scrolls to it, plays `bookarrival.mp3` and shows the Toast `<book name> added or updated` (`J/MainActivity.java:821-854`).

Books that arrived while the app was paused are picked up on resume by the move described in section 6.3 (`J/MainActivity.java:769-780`).

## 5. Bloom bundles

### 5.1 Format

A `.bloombundle` is an uncompressed tar archive read with `TarArchiveInputStream` (`J/ImportBundleTask.java:87-88`). When the app itself creates a bundle for sharing, it writes one tar entry per book or shelf file, uses GNU long file names, and renames each `.bloompub` entry to `.bloomd` so that older versions of the app can read it (`J/IOUtilities.java:637-664`). The bundle created for sharing is named `<device name>.bloombundle`, or `my.bloombundle` when the device name is empty (`J/SharingManager.java:183-188`). With no file list, the bundle contains every book and shelf file at the top level of the book folder (`J/BundleTask.java:24-28`, `J/IOUtilities.java:666-672`).

### 5.2 Import steps

`ImportBundleTask` runs in the background for one or more bundle URIs (`J/MainActivity.java:750-752`, `J/ImportBundleTask.java:38-50`). For each bundle (`J/ImportBundleTask.java:79-108`):

1. Open the URI through the content resolver and read tar entries in order.
2. For each entry, show the Toast `Adding %1$s...` with the entry name. One Toast object is reused so that the text changes at once (`J/ImportBundleTask.java:52-61`, `J/ImportBundleTask.java:93`, `R/values/strings.xml:56`).
3. Write the entry to `<book folder>/<entry name>`, replacing any existing file. A directory entry is created as a directory. Entry names are not validated (`J/IOUtilities.java:674-698`).
4. If the archive had no entries, record an error for the bundle (`J/ImportBundleTask.java:97-99`).
5. If an `IOException` occurs, the entry being written is deleted and an error is recorded for the bundle. Entries extracted earlier remain (`J/IOUtilities.java:687-692`, `J/ImportBundleTask.java:100-107`).

Afterwards, on the UI thread (`J/ImportBundleTask.java:63-77`):

- If at least one entry was extracted, the whole book list is reloaded. No book is highlighted and no book is opened (`J/MainActivity.java:754-761`).
- Each recorded error produces a long Toast (`J/ImportBundleTask.java:136-163`, `R/values/strings.xml:57-59`):
  - exception message contains `ENOSPC`: `Not enough space on the device for all the books in this bundle.`
  - any other error, or an empty archive: `There was a problem reading %1$s. Try downloading it again.` with the last segment of the bundle URI path.
- `FileCleanupTask` runs on every bundle URI (section 7.3) (`J/ImportBundleTask.java:76`, `J/ImportBundleTask.java:156-157`).

Extracted `.bloomd` files are renamed to `.bloompub` during the reload (section 1). Extracted books that fail the validity check are renamed with the suffix `-BAD` during the reload, with the Toast `Renaming invalid book to %1$s` (`J/models/BookCollection.java:373-389`, `R/values/strings.xml:82`).

## 6. The legacy `Bloom` folder, lost books, and searching storage

### 6.1 Storage permissions by Android version

| Function | True when | Source |
|---|---|---|
| `osAllowsGeneralStorageAccess()` | API 29 or lower. Only then does the app request `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE`. | `J/BaseActivity.java:44-49` |
| `haveLegacyStoragePermission()` | API 30 or lower and both permissions are granted. On API 30 this happens only for an install that was upgraded with the permission already granted. On API 31 and higher it is always false. | `J/BaseActivity.java:54-64` |
| `SAFUtilities.hasPermissionToBloomDirectory()` | The list of persisted URI permissions contains exactly `content://com.android.externalstorage.documents/tree/primary%3ABloom`. | `J/SAFUtilities.java:40-51`, `J/SAFUtilities.java:68-70` |

The manifest declares both storage permissions, `requestLegacyExternalStorage="true"` and `preserveLegacyExternalStorage="true"` (`app/src/main/AndroidManifest.xml:12-13`, `app/src/main/AndroidManifest.xml:319-321`).

Whenever the legacy permission is granted through a request, the app creates the `Bloom` folder, because older versions of the Bloom desktop editor expect it (`J/MainActivity.java:360`, `J/MainActivity.java:385`, `J/MainActivity.java:395`, `J/IOUtilities.java:433-438`).

### 6.2 Storage Access Framework use

| Use | Intent | After the user chooses | Source |
|---|---|---|---|
| Pick one file to open | `ACTION_OPEN_DOCUMENT`, `*/*` | Read permission is persisted only for files in `BloomExternal` | `J/MainActivity.java:1258-1288` |
| Access the `Bloom` folder | `ACTION_OPEN_DOCUMENT_TREE`, initial URI `content://com.android.externalstorage.documents/document/primary%3ABloom` (API 26+) | Read and write permission persisted | `J/MainActivity.java:1406-1408`, `J/MainActivity.java:1648-1650` |
| Access `BloomExternal` on an SD card | `ACTION_OPEN_DOCUMENT_TREE`, initial URI `content://com.android.externalstorage.documents/document/<volume id>%3ABloomExternal` | Read and write permission persisted; book list reloaded | `J/MainActivity.java:1152-1157`, `J/MainActivity.java:1679-1695`, `J/SAFUtilities.java:153-178` |

The app does not check which folder the user chose in the folder picker. If the user chooses a folder other than `Bloom`, the permission is persisted but `hasPermissionToBloomDirectory()` stays false, so no books are moved; for the USB request the dialog of section 4.2 is still shown (`J/MainActivity.java:1640-1676`, `J/SAFUtilities.java:68-70`).

Folder contents are listed through `DocumentsContract` child-document queries, including subfolders. Files whose names end in `.bloombundle` or `.bloombundle.enc` are reported as bundles; names ending in `.bloompub`, `.bloomd`, those two plus `.enc`, `.bloomshelf` or `.bloomshelf.enc` are reported as books or shelves (`J/SAFUtilities.java:265-320`).

### 6.3 Moving books out of the `Bloom` folder

`MainActivity.moveOrCopyFromTopLevelBloomDirectory` moves files from `<shared storage>/Bloom` into the app's book folder (`J/MainActivity.java:418-501`). It runs:

- at the start of `MainActivity.onCreate`, before the book list loads (`J/MainActivity.java:113-114`);
- on every resume of `MainActivity` after the first; the most recently modified new book is then highlighted with sound and Toast as in section 4.3 (`J/MainActivity.java:773-780`);
- after the legacy permission is granted (`J/MainActivity.java:361-363`);
- after a folder is chosen in the folder picker, and from `Find lost books` (`J/MainActivity.java:1662-1664`).

If the `Bloom` folder does not exist, nothing happens (`J/MainActivity.java:435-437`).

With the legacy permission (`J/MainActivity.java:443-468`):

- Every top-level entry of the folder is considered, whatever its extension.
- Skipped: `.thumbs`; and, compared without regard to case, `usetestanalytics`, `deviceId.json`, `something.modified` (`J/MainActivity.java:404-416`, `J/MainActivity.java:449-456`).
- Skipped: any entry whose name already exists in the book folder (`J/MainActivity.java:457-460`).
- Each remaining file is copied. The original is then deleted, except in debug builds and in the `alpha` and `beta` flavors, which leave it in place (`J/BaseActivity.java:95-121`, `J/BloomReaderApplication.java:273-275`).

Without the legacy permission but with Storage Access Framework permission for the folder (`J/MainActivity.java:469-495`):

- Only books and shelves are considered, in the folder and its subfolders (section 6.2).
- A file is skipped when the book folder already has a file of the same name (after `.bloomd` is changed to `.bloompub`) whose modified time is the same or later.
- Each remaining file is copied, and the original is deleted under the same flavor rule (`J/BaseActivity.java:123-128`).

With neither permission, nothing is moved.

### 6.4 The `Check for Lost Books` entry in the book list

When the `Bloom` folder exists and the app has neither kind of access to it, the book list contains an extra shelf-like entry labelled `Check for Lost Books` (`J/models/BookCollection.java:268-273`, `J/models/BookCollection.java:336-342`, `R/values/strings.xml:86`). Tapping it calls `GetFromBloomFolder(KindOfPermissionRequest.LostBooksWithoutReport)` (`J/MainActivity.java:1074-1077`). That follows the steps of section 4.1 with these differences:

- The permission request code is `STORAGE_PERMISSION_CHECK_OLD_BLOOM` (5) (`J/MainActivity.java:1184`, `J/MainActivity.java:1345-1348`).
- The alert message is `To find lost books, you will need to give Bloom Reader permission to use the "Bloom" folder at the root of Internal Storage. Touch "USE THIS FOLDER"` (`J/MainActivity.java:1387-1389`, `R/values/strings.xml:90`).
- The USB dialog of section 4.2 is not shown after access is gained (`J/MainActivity.java:364-366`, `J/MainActivity.java:1666-1672`).

After access is gained the list is reloaded, which removes the entry (`J/MainActivity.java:367`, `J/MainActivity.java:1665`).

### 6.5 The `Find lost books` menu item

The drawer item `Find lost books` (`nav_find_lost_books`) (`R/menu/activity_main_drawer.xml:38-42`, `R/values/strings.xml:105`, `J/MainActivity.java:1209-1214`):

- With Storage Access Framework permission for the `Bloom` folder: runs `completeSAFMoveOrCopyWithPermission` at once.
- Otherwise: shows the alert of section 6.4 and the folder picker with request kind `LostBooksWithReport`. This path does not check the legacy permission and does not check whether the folder exists.

`completeSAFMoveOrCopyWithPermission` moves books using the Storage Access Framework branch only, reloads the list, and highlights the most recently modified new book. For request kind `LostBooksWithReport`, if no book was moved it shows the Toast `No lost books found.` (`J/MainActivity.java:1662-1676`, `R/values/strings.xml:106`).

### 6.6 Books on an SD card

At load time the app looks for books in these places besides its own book folder (`J/models/BookCollection.java:217-266`):

- `<SD card>/Android/data/<application id>/files/Books`, when that folder exists (`J/models/BookCollection.java:203-215`).
- Otherwise `<SD card>/BloomExternal`, when that folder exists.

Books there are read in place and are not copied. If the app cannot list `BloomExternal` and has no Storage Access Framework permission for it, the book list shows an entry labelled `Show Books on SD Card` (`J/models/BookCollection.java:398-415`, `R/values/strings.xml:84`). Tapping it (`J/MainActivity.java:1070-1073`, `J/MainActivity.java:1111-1157`):

- API 29 or lower: requests the storage permissions with code `STORAGE_PERMISSION_BLOOMEXTERNAL` (4). If granted, the list reloads. If denied, continue as for API 30 (`J/MainActivity.java:390-400`).
- API 30 or higher: an alert with title `Show Books on SD Card`, message `Bloom Reader will need your permission to show the books on your SD Card. After you touch "OK", Android will open a window. Touch the button that looks like this:`, the `ic_use_this_folder` picture and an OK button; when it is dismissed the folder picker opens at `BloomExternal` (`R/values/strings.xml:84-85`).

The search listener that is used by the unused device search (section 6.7) refuses to import any file whose path contains `/BloomExternal/` or `:BloomExternal/` (`J/MainActivity.java:1551-1554`).

### 6.7 Searching the whole device (code present, not reachable)

The source contains a search of all storage, but nothing in the app starts it:

- `searchForBloomBooks_preAndroid11` has no caller (`J/MainActivity.java:1585-1591`).
- `searchForBloomBooksUsingSaf` is called only from the `STORAGE_PERMISSION_SEARCH` (3) permission result, and no code requests permissions with that code (`J/MainActivity.java:379-389`, `J/MainActivity.java:1182`, `J/MainActivity.java:1593-1613`).

What the unreachable code would do: `BookFinderTask` walks the removable and non-removable storage roots recursively, reporting books, shelves and bundles (`J/BookFinderTask.java:27-68`); a black bar with a spinner and the text `Searching...` is shown (`R/layout/content_main.xml:15-32`, `R/values/strings.xml:64`); each found book that is not in the collection is imported without being opened; at the end, found bundles are imported and `FileCleanupTask` runs on the imported book files; if nothing was found the Toast is `No new Bloom books or bundles found on the device.` (`J/MainActivity.java:1546-1583`, `J/FileSearchState.java:12-30`, `R/values/strings.xml:65`).

## 7. Storage

### 7.1 Directories that the app uses

| Location | Contents | Source |
|---|---|---|
| `<filesDir>/books` | Every imported `.bloompub` and `.bloomshelf`. Called the local books directory in the code. | `J/models/BookCollection.java:181-185` |
| `<filesDir>/books/.thumbs` | Book thumbnails, one file per book name; an empty file `.nomedia`; a subfolder `no-thumbs` with one empty file per book that has no thumbnail. | `J/models/BookCollection.java:38-39`, `J/models/BookCollection.java:704-747`, `J/BloomFileReader.java:137-140` |
| `<filesDir>/tempForSharing` | `BloomReader.apk` (a copy of the installed APK made for sharing) and `<device name>.bloombundle`. | `J/SharingManager.java:161-188` |
| `<cacheDir>` | Copies of single books staged for sharing. | `J/SharingManager.java:45-52` |
| `context.getDir("currentbook", MODE_PRIVATE)` | The unzipped content of the book that is open. Emptied before each book is opened. | `J/BloomFileReader.java:26`, `J/BloomFileReader.java:223`, `J/BloomFileReader.java:261-264` |
| `<externalFilesDir>/bl-downloads` | Target of Android `DownloadManager` for Bloom Library downloads. A finished file is copied to the local books directory and deleted here. | `J/DownloadsView.java:43`, `J/DownloadsView.java:231-233`, `J/DownloadsView.java:486-496` |
| `<shared storage>/Bloom` | The legacy book folder and USB target. Holds incoming books, `something.modified`, optionally `deviceId.json` and `UseTestAnalytics`, and possibly an old `.thumbs` folder. | `J/models/BookCollection.java:187-189`, `J/MainActivity.java:404-416` |
| `<SD card>/BloomExternal` | Books read in place. | `J/models/BookCollection.java:259-262` |
| `<SD card>/Android/data/<application id>/files/Books` | Books read in place. | `J/models/BookCollection.java:203-215` |
| APK assets `sample books/The Moon and the Cap.bloompub` | Copied into the local books directory on the first run after each install or update; a file `The Moon and the Cap.bloomd` there is deleted. | `J/models/BookCollection.java:173-175`, `J/models/SampleBookLoader.java:14-35` |
| APK assets `bloom-player/` | The bloom-player files, copied in at build time from `app/node_modules/bloom-player`. | `app/build.gradle:237-241`, `J/ReaderActivity.java:180` |

The `FileProvider` with authority `<application id>.fileprovider` exposes: external storage root (`Bloom`), cache dir (`Bloom-Cache`), `<filesDir>/tempForSharing/` (`Shareable`), `<filesDir>/books/` (`Books`) (`app/src/main/AndroidManifest.xml:280-288`, `R/xml/filepaths.xml:2-7`).

The manifest sets `android:allowBackup="true"`, `android:hasFragileUserData="true"` and `android:installLocation="auto"` (`app/src/main/AndroidManifest.xml:4`, `app/src/main/AndroidManifest.xml:8-9`).

### 7.2 Network security configuration

Cleartext HTTP is permitted only for `localhost` and `10.0.2.2`, for running a local Bloom Library during development (`R/xml/network_security_config.xml:3-14`).

### 7.3 Cleanup tasks

`FileCleanupTask` deletes the source file after an import (`J/FileCleanupTask.java:15-85`). It is run on the source of a single opened book, on imported bundles, and on bundles whose import failed (`J/MainActivity.java:730`, `J/ImportBundleTask.java:76`, `J/ImportBundleTask.java:157`).

- `file` URI: the file is deleted unless it is on removable storage, or it is a non-bundle file inside the local books directory, or it is inside the `Bloom` folder and the build is debug, `alpha` or `beta` (`J/FileCleanupTask.java:49-54`, `J/FileCleanupTask.java:91-118`).
- Other URIs: nothing is deleted when the URI is on the SD card, or when the URI path contains `/primary:Bloom/` and the build is debug, `alpha` or `beta`. Otherwise `DocumentsContract.deleteDocument` is called (`J/FileCleanupTask.java:56-70`, `J/SAFUtilities.java:61-66`, `J/SAFUtilities.java:114-120`).
- Any exception is logged and ignored (`J/FileCleanupTask.java:72-84`).

`SharingManager.fileCleanup` runs on every resume of `MainActivity`. It deletes `tempForSharing/BloomReader.apk` and the sharing bundle when they are more than 24 hours old, and deletes `.bloompub`/`.bloomd` files in the cache directory that are more than 24 hours old (`J/MainActivity.java:804-805`, `J/SharingManager.java:128-148`).

`ThumbnailCleanup` runs once per install. It deletes every `.png` file in `.thumbs` and then sets the preference `didThumbCleanupRight` (`J/MainActivity.java:570-571`, `J/ThumbnailCleanup.java:19-48`).

Other cleanup that happens during loading: the `.bloomd` rename (section 1), the `-BAD` rename (section 5.2), and thumbnails that are older than their book are regenerated (`J/models/BookCollection.java:709-722`).

## 8. Analytics

### 8.1 Provider and endpoints

The app uses the Segment Android library `com.segment.analytics.android:analytics:4.11.3` (`app/build.gradle:218`). The client is built in `BloomReaderApplication.setupAnalytics`, called from `Application.onCreate` (`J/BloomReaderApplication.java:48-53`, `J/BloomReaderApplication.java:55-135`).

All Segment HTTP calls are redirected. The host of each URL that the library wants to call is replaced and the path is kept (`J/BloomReaderApplication.java:81-104`):

| Segment host | Replaced by |
|---|---|
| `cdn-settings.segment.com` | `https://analytics-cdn-settings.bloomlibrary.org` |
| `mobile-service.segment.com` | `https://analytics-mobile-service.bloomlibrary.org` |
| `api.segment.io` and any other host | `https://analytics.bloomlibrary.org` |

Client options: `trackApplicationLifecycleEvents()` is on; `recordScreenViews()` is commented out (`J/BloomReaderApplication.java:107-114`). The value `majorMinor` (the first two parts of the version name, for example `3.4`) is put into the Segment context of every event (`J/BloomReaderApplication.java:118-124`).

### 8.2 Which write key is used

Three Segment write keys are string literals in `J/BloomReaderApplication.java` at lines 56, 62 and 64. Their values are not reproduced here. The comments beside them name the Segment sources `BloomReaderTest`, `BloomReader` and `BloomReaderBeta`.

| Condition | Source named in the comment | Source |
|---|---|---|
| `InTestModeForAnalytics()` is true | `BloomReaderTest` | `J/BloomReaderApplication.java:56-59` |
| Otherwise, flavor is `production` | `BloomReader` | `J/BloomReaderApplication.java:61-62` |
| Otherwise | `BloomReaderBeta` | `J/BloomReaderApplication.java:63-65` |

`InTestModeForAnalytics()` is true when any of these holds (`J/BloomReaderApplication.java:277-304`):

- the build is a debug build or the flavor is `alpha`;
- the device is running in Firebase Test Lab (system setting `firebase.test.lab` equals `true`) (`J/BloomReaderApplication.java:306-314`);
- a file named `UseTestAnalytics`, `useTestAnalytics` or `usetestanalytics` exists in the `Bloom` folder at the root of the storage that holds the app's external files directory. Only existence is tested (`J/BloomReaderApplication.java:285-298`, `J/IOUtilities.java:419-431`).

In test mode the Toast `Using Test Analytics` is shown at startup (`J/BloomReaderApplication.java:58-59`, `J/BloomReaderApplication.java:316-320`).

### 8.3 Events

| Event name | Properties | When it is sent | Location added | Source |
|---|---|---|---|---|
| Segment lifecycle events (the code comment lists `Application Opened`, `Application Installed`, `Application Updated`) | set by the Segment library | by the Segment library | no | `J/BloomReaderApplication.java:107-108` |
| `Install Attributed` | `provider` = `getInstallerPackageName`; `installer` = the installer package name, or `unknown` when empty | once, on the first run in which the preference `lastRunBuildCode` is absent, during `MainActivity` creation | yes | `J/BloomReaderApplication.java:142-167`, `J/MainActivity.java:519` |
| `requestGps` | `granted` (boolean): true when the user pressed OK | when the `Turn on Location` alert (section 8.7) is dismissed | no | `J/MainActivity.java:235-254` |
| `Download Book` | `bookInstanceId`, `title`, `originalTitle`, `brandingProjectName`, `publisher`, `originalPublisher` (each from the book's `meta.json`, empty string when absent); `bookDbId` (text between the last `/` and the `?` of the download description); `lang` (text after the last `lang=`); `downloadSourceUrl` (the download description, which is the URL of the Bloom Library page that requested the download) | when a Bloom Library download finishes and has been copied into the local books directory | yes | `J/DownloadsView.java:486-490`, `J/DownloadsView.java:506-538` |
| `Check For Sending Events` | none | by the check of section 8.8, only when needed | no | `J/EnsureStatsSentAsyncTask.java:59-65` |
| Any event name supplied by bloom-player | every field of the message's `params` object | see section 8.4 | yes | `J/BaseActivity.java:71-93` |

### 8.4 Forwarding bloom-player analytics messages

The book is shown by bloom-player in a WebView. The app registers a JavaScript object named `ParentProxy` with methods `receiveMessage(String)` and `postMessage(String)`; both deliver the string to `ReaderActivity.receiveMessage` (`J/ReaderActivity.java:122-126`, `J/WebAppInterface.java:37-49`). The player is loaded with the query parameters `independent=false&host=bloomreader`, among others (`J/ReaderActivity.java:180-182`).

The string is parsed as JSON and dispatched on its `messageType` (`J/ReaderActivity.java:301-339`). Two types concern analytics:

- `sendAnalytics`: the message must have a string `event` and an object `params`. The app calls Segment `track(event, properties)` where the properties are all fields of `params`, plus the location properties of section 8.7. A message without `event` or `params` is logged and dropped (`J/ReaderActivity.java:309-312`, `J/BaseActivity.java:71-93`).
- `updateBookProgressReport`: the message has the same shape. It is not sent at once. The app keeps it as the current progress report, sets `params.readDuration` (see below), and saves the whole message as JSON text in the setting `pendingProgressReport` (`J/ReaderActivity.java:313-320`). The code comment says that this report is typically `PagesRead` (`J/ReaderActivity.java:241-243`).

`readDuration` is computed by the app, because the code comment says that the player's own timing does not work in the Android WebView. It is the number of whole seconds since the reader screen was created, written as a string. The app sets it when a progress report message arrives and each time `ReaderActivity` pauses. The elapsed time and the book path are saved on pause (`bookReadDuration`, `bookBeingRead`) and, on resume, the timer continues from the saved value when the same book is being read (`J/ReaderActivity.java:91`, `J/ReaderActivity.java:198-204`, `J/ReaderActivity.java:219-226`, `J/ReaderActivity.java:259-273`).

`addNonPlayerAnalyticsInfo` is called on every forwarded message and currently adds nothing (`J/ReaderActivity.java:343-352`).

### 8.5 When the progress report is sent

- When `ReaderActivity` is destroyed, the current progress report is sent as in `sendAnalytics`, and the settings `pendingProgressReport` and `bookReadDuration` are cleared (`J/ReaderActivity.java:233-257`).
- If the app or device stopped before that, the report remains in settings. `MainActivity.checkForPendingReadBookAnalyticsEvent` sends it and clears it at the start of `MainActivity.onCreate` and in `onNewIntent` (`J/MainActivity.java:111`, `J/MainActivity.java:153-168`, `J/MainActivity.java:512`).

`MainActivity` is `singleTask` so that two instances cannot both write `pendingProgressReport` (`app/src/main/AndroidManifest.xml:27-36`).

### 8.6 Device and project identification

A project can tie analytics to a named device. Two strings, a project and a device ID, are stored in the SharedPreferences file `org.sil.bloom.reader.prefs` under the keys `analyticsDeviceGroup` (project) and `analyticsDeviceId` (device) (`J/BloomReaderApplication.java:32-35`, `J/BloomReaderApplication.java:236-243`).

When both are available, `setUpDeviceIdentityForAnalytics` calls Segment `identify("<project>-<device>")` and `group("<project>")` (`J/BloomReaderApplication.java:179-195`). It runs at app start, after the storage permission is granted, after a folder is chosen in the folder picker, and after the dialog below is saved (`J/BloomReaderApplication.java:129-130`, `J/MainActivity.java:369-371`, `J/MainActivity.java:1654-1656`, `J/AnalyticsDeviceInfoEntryDialogFragment.java:60-61`).

The file `deviceId.json`. When the preference `analyticsDeviceId` is absent, the app looks for a file named `deviceId.json` (`J/BloomReaderApplication.java:36`, `J/BloomReaderApplication.java:197-208`, `J/BloomReaderApplication.java:245-265`):

1. in the `Bloom` folder, read directly when the app has the legacy permission;
2. otherwise in the `Bloom` folder through the Storage Access Framework, when the app has that permission;
3. when neither permission is held, or the file is missing in case 1, in the local books directory (some earlier releases moved it there).

The file is JSON with string fields `project` and `device` (`J/BloomReaderApplication.java:216-218`). On success the values are stored and the Toast `Device Metadata Loaded\nProject: <project>\nDevice: <device>` is shown (`J/BloomReaderApplication.java:220`, `J/BloomReaderApplication.java:267-271`). On a JSON error the Toast is `Unable to load device metadata. JSON formatting error.` (`J/BloomReaderApplication.java:227-230`). The file is not read again once the preference exists. The file is never moved out of the `Bloom` folder (`J/MainActivity.java:409-413`).

At the end of `MainActivity.onCreate`, if the app has neither kind of access to the `Bloom` folder and `Bloom/deviceId.json` exists, the app asks for access as in section 4.1 with request kind `DeviceIdInfo`: permission request code `STORAGE_PERMISSION_DEVICE_ID` (6) on API 29 or lower, otherwise the alert with message `To finish setting up stats reporting, you will need to give Bloom Reader permission to use the "Bloom" folder at the root of Internal Storage. Touch "USE THIS FOLDER"` (`J/MainActivity.java:119`, `J/MainActivity.java:143-151`, `J/MainActivity.java:1185`, `J/MainActivity.java:1384-1386`, `R/values/strings.xml:91`).

The device info dialog. The last group of the drawer has two items: `analytics_status` and `analytics_device_id_info` (`R/menu/activity_main_drawer.xml:63-74`). Tapping either of them three times while the drawer stays open opens `AnalyticsDeviceInfoEntryDialogFragment`; the first two taps do nothing and leave the drawer open; the count resets when the drawer closes (`J/MainActivity.java:629`, `J/MainActivity.java:1187`, `J/MainActivity.java:1231-1256`). The dialog has no title and contains (`R/layout/dialog_device_info.xml:20-62`, `J/AnalyticsDeviceInfoEntryDialogFragment.java:24-72`):

- the English text `Enter project and device ID to record stats specific to this device`;
- a text field with hint `project` and a text field with hint `device ID`, filled with the stored values when there are any;
- a `Save` button. Both fields are trimmed and must be non-empty; the field errors are `project is required` and `device ID is required`. On success the values are stored (with the `Device Metadata Loaded` Toast), `identify` and `group` are called, and the dialog closes;
- a `Cancel` button. Touching outside the dialog also closes it.

The code comment states that a stored identity cannot be cleared except by uninstalling the app (`J/AnalyticsDeviceInfoEntryDialogFragment.java:40-46`).

When the drawer opens and a project and device ID exist, the `analytics_device_id_info` item shows `Stats ID: <device> (<project>)` in the de-emphasized text colour; otherwise its title is empty (`J/MainActivity.java:596-604`, `R/menu/activity_main_drawer.xml:70-73`).

### 8.7 Location

Permissions declared: `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` (`app/src/main/AndroidManifest.xml:323-324`).

Asking the user, in `MainActivity.onCreate` (`J/MainActivity.java:116`, `J/MainActivity.java:172-258`):

- Once per install (setting `requestedLocation`), when `ACCESS_FINE_LOCATION` is not granted: an alert with title `Share location`, message `We would like to record your city because the people who share these books for free like to know where their books are being read.`, buttons `Allow` and `Don't Allow`. Unless `Don't Allow` was pressed, dismissing the alert in any way triggers the system permission request for `ACCESS_FINE_LOCATION` (`R/values/strings.xml:93-97`, `J/MainActivity.java:1492-1497`).
- Once per install (setting `requestedTurnOnGps`), when the permission is granted but the device location mode is off: an alert with title `Turn on Location`, message `Authors & Illustrators like to know where their free books are being read. But we need you to turn on your device's ability to use its GPS Location Service`, buttons `OK` and `Cancel`. OK opens the system location settings screen. The event `requestGps` is sent on dismissal (`R/values/strings.xml:100-101`, `J/MainActivity.java:1502-1504`).

The system permission request is made with request code 0. `onRequestPermissionsResult` handles location under `LOCATION_PERMISSION`, which is 1, so the follow-up code in that case (open location settings when location is off, start location updates, show the location message) does not run for this request (`J/MainActivity.java:1496`, `J/MainActivity.java:1180`, `J/MainActivity.java:332-348`).

Keeping the location current: when the permission is granted at `MainActivity.onCreate`, the app requests location updates once per hour, with no minimum distance, from the first available of the GPS, network and passive providers. The updates themselves are ignored; the purpose is to keep the last known location recent (`J/MainActivity.java:117`, `J/MainActivity.java:260-319`).

Properties added to an event by `ReportAnalyticsTask` (`J/BloomReaderApplication.java:169-177`, `J/ReportAnalyticsTask.java:25-95`):

- Permission not granted: `locationSource` = `denied`.
- Permission granted but no provider has a last known location: `locationSource` = `failed`.
- For each of the providers `gps`, `network`, `passive` that has a last known location: `<provider>_latitude`, `<provider>_longitude`, `<provider>_locationAgeDays`, `<provider>_locationAccuracy`.
- For the chosen location: `latitude`, `longitude`, `locationSource` (the provider name), `locationAgeDays` (whole days), `locationAccuracy` (metres).

Choosing between two locations (`J/ReportAnalyticsTask.java:110-131`): a location older than 100 minutes loses to one that is not; if both are older, the later one wins; if neither is older, the one with the smaller accuracy value wins.

The drawer item `Check Location Analytics` (`nav_test_location_analytics`) exists only in debug builds and in the `alpha` flavor (`R/menu/activity_main_drawer.xml:43-46`, `J/MainActivity.java:532-535`). It shows an alert titled `Share location` with the English text `Bloom Reader will include location information in analytics reports. Current location is ` followed by `unknown` or `(<lat>, <long>) from provider <p> with age <n> days and accuracy <a>m`. If the permission is missing it requests it; if location is off it opens the location settings (`J/MainActivity.java:1425-1465`).

### 8.8 Offline queuing and the `Attempting to send reading stats...` item

Queuing of events while offline is done by the Segment library; the app has no queue of its own. Comments in the app state that the library's queue holds at most 1000 events, which is the reason given for turning screen view events off (`J/BloomReaderApplication.java:110-114`, `J/EnsureStatsSentAsyncTask.java:53-54`).

The manifest registers `ConnectivityReceiver` for `android.net.conn.CONNECTIVITY_CHANGE`. Its `onReceive` is empty; the comment says that receiving the broadcast starts the application object if the app is not running (`app/src/main/AndroidManifest.xml:290-297`, `J/ConnectivityReceiver.java:12-18`).

The drawer item `analytics_status` (`R/menu/activity_main_drawer.xml:64-66`):

- Initial text and text after the drawer closes: `Attempting to send reading stats...` in the de-emphasized colour (`R/values/strings.xml:102`, `J/MainActivity.java:619-627`).
- Each time the drawer opens, `EnsureStatsSentAsyncTask` starts; when the drawer closes it is cancelled (`J/MainActivity.java:593-622`).
- The task reads the Segment statistic `flushEventCount`, calls `flush()`, then loops: wait 1 second, read `flushEventCount` again, and finish with success when it has changed. On the fourth pass, if the task cannot be sure that an event is waiting, it tracks `Check For Sending Events` and flushes again. It is sure when the count was 0 at the start, or when it already sent such an event in this process and the count has not changed since. The loop has no time limit (`J/EnsureStatsSentAsyncTask.java:26-75`).
- Success: the item text becomes `✓ All reading stats sent.` in the colour `colorBloomRed` (`J/MainActivity.java:606-613`, `R/values/strings.xml:103`).
- Failure (exception, or cancelled): `Failed to check if stats were sent.` (English only) (`J/MainActivity.java:609-610`).

### 8.9 Opt-outs

- There is no setting in the app that turns analytics off.
- In Firebase Test Lab the app calls Segment `optOut(true)` (`J/BloomReaderApplication.java:132-134`).
- A user who does not grant location permission gets events with `locationSource` = `denied` and no coordinates (`J/ReportAnalyticsTask.java:29-30`).
- Placing a `UseTestAnalytics` file in the `Bloom` folder sends a production build's events to the test source (section 8.2).

## 9. Settings (everything that the app persists outside book files)

SharedPreferences file `BloomReaderSettings` (`J/Settings.java:52-86`):

| Key | Type | Use |
|---|---|---|
| `requestedLocation` | boolean | The `Share location` alert has been shown once (`J/MainActivity.java:174-179`). |
| `requestedTurnOnGps` | boolean | The `Turn on Location` alert has been shown once (`J/MainActivity.java:202-214`). |
| `bookReadDuration` | long, milliseconds | Reading time of the current book at the last pause of the reader (`J/ReaderActivity.java:199-202`). |
| `bookBeingRead` | string | Path of the book that was open at the last pause of the reader (`J/ReaderActivity.java:201`, `J/ReaderActivity.java:223-225`). |
| `pendingProgressReport` | string (JSON) | The progress report that has not been sent yet (section 8.5). |

SharedPreferences file `org.sil.bloom.reader.prefs` (`J/BloomReaderApplication.java:32`):

| Key | Type | Use |
|---|---|---|
| `lastRunBuildCode` | int | The highest `versionCode` that has run. A higher current code marks this run as the first after an install or update, which re-copies the sample book. Absence triggers `Install Attributed` (`J/BloomReaderApplication.java:142-167`, `J/models/BookCollection.java:173-175`). |
| `analyticsDeviceGroup` | string | Project for analytics (section 8.6). |
| `analyticsDeviceId` | string | Device ID for analytics (section 8.6). |
| `didThumbCleanupRight` | boolean | The one-time thumbnail cleanup has run (`J/ThumbnailCleanup.java:21`, `J/ThumbnailCleanup.java:33-45`). |
| `<path or URI> - <modified time>` | string (JSON) | Cached `meta.json` content of a book (`J/models/BookOrShelf.java:93-98`, `J/models/BookOrShelf.java:116-119`). |

SharedPreferences file `org.sil.bloom.reader.checkedfiles`: one long per validated book, as described in section 1.1 (`J/IOUtilities.java:54`).

Persisted URI permissions held by the system for the app: the `Bloom` folder tree, the `BloomExternal` folder tree, and individual book files in `BloomExternal`. At load time, persisted URIs whose path ends in `.bloomd` or `.bloompub` are added to the book list, unless the app has permission for the whole `BloomExternal` folder (`J/SAFUtilities.java:44-47`, `J/SAFUtilities.java:103-110`, `J/models/BookCollection.java:280`, `J/models/BookCollection.java:333-335`).

The Segment library keeps its own data (queue, identity); the app does not manage it.

There is no settings screen in the code covered here.

## 10. Localization

### 10.1 Source strings and Crowdin

- English strings are in `app/src/main/res/values/strings.xml`: 87 strings, of which one (`bloomReaderUrl`) is marked `translatable="false"` (`R/values/strings.xml:1-115`, `R/values/strings.xml:78`).
- The file is part of the Crowdin project `SIL-Bloom` (project id `261564`), where it is titled `Bloom Reader` and stored as `/master/strings.xml` (file id 67) (`l10n/README.md:3`, `crowdin.yml:1`, `l10n/downloadFromCrowdin.sh:15-16`).
- `crowdin.yml` maps the source `app/src/main/res/values/strings.xml` to translations at `app/src/main/res/values-%two_letters_code%/strings.xml`, branch `master`, with the API token read from the environment variable `BLOOM_CROWDIN_TOKEN` (`crowdin.yml:1-13`).

Sending English strings to Crowdin: on the `master` branch, upload `strings.xml` with the Crowdin plugin for Android Studio (`Upload Sources`). Strings that are no longer in the file are deleted from Crowdin (`l10n/README.md:27-32`, `l10n/README.md:54-57`).

Getting translations from Crowdin (`l10n/README.md:5-25`):

1. Run `l10n/downloadFromCrowdin.sh` (needs `BLOOM_CROWDIN_TOKEN`, `curl`, Python 3). It asks the Crowdin REST API for the project's target languages, exports the Bloom Reader file for each language, and writes it to `values-<code>/strings.xml`, where `<code>` is the language id up to the first `-`. It converts line endings to CRLF, then runs `processLocalizations.sh`, and exits with a non-zero status when any language failed (`l10n/downloadFromCrowdin.sh:13-75`). Alternatively use `Download Translations` in the plugin and then run `processLocalizations.sh` (`l10n/README.md:59-62`).
2. `l10n/processLocalizations.sh` adjusts folder names (`l10n/processLocalizations.sh:15-43`):
   - moves `values-bn-rBD`, `-es-rES`, `-fr-rFR`, `-hi-rIN`, `-my-rMM`, `-pt-rPT`, `-quc-rGT`, `-sw-rKE` to the same name without the region;
   - moves `values-id` to `values-in`;
   - copies `values-pbu` to `values-ps-rAF`, `values-prs` to `values-fa-rAF`, `values-zh` to `values-zh-rCN`;
   - deletes `values-qaa-rx-rtest` and `values-qaa` (a test pseudo-locale).
3. Folders for languages that the repo did not already have are deleted by hand unless the team decides to add the language (`l10n/README.md:18-20`).

Notes from the README: Crowdin exports untranslated strings as copies of the English, and the export includes unapproved translations (`l10n/README.md:16-17`, `l10n/README.md:25`). The standalone Crowdin CLI does not work with this `crowdin.yml` (`l10n/README.md:22-23`).

Lint treats `MissingTranslation` and `ExtraTranslation` as warnings (`app/build.gradle:152-154`).

### 10.2 Languages that ship

Besides the default English, the repo has a `strings.xml` in these resource folders, each with 86 strings (`app/src/main/res/values-*/strings.xml`):

`values-bn`, `values-es`, `values-fa-rAF`, `values-fr`, `values-hi`, `values-in`, `values-mam`, `values-my`, `values-pbu`, `values-prs`, `values-ps-rAF`, `values-pt`, `values-quc`, `values-ru`, `values-sw`, `values-vi`, `values-zh`, `values-zh-rCN`.

`values-ps-rAF`, `values-fa-rAF` and `values-zh-rCN` are copies of `values-pbu`, `values-prs` and `values-zh` (`l10n/processLocalizations.sh:38-40`).

### 10.3 How the UI language is chosen

The app has no language setting and no code that sets a locale. Strings are loaded with `getString` from Android resources, so Android picks the `values-*` folder that matches the device language and falls back to English. Bookshelf labels are chosen with `Locale.getDefault().getLanguage()` (`J/BloomShelfFileReader.java:54-58`).

### 10.4 Text that is not localized

These are English literals in code or layout:

- `<book name> added or updated` (`J/MainActivity.java:853`)
- `This does not appear to be a Bloom Reader file. Try files ending with .bloompub, .bloombundle, .bloomshelf, or .bloomd.` (`J/MainActivity.java:1303`)
- The two WiFi protocol version messages (`J/wifi/NewBookListenerService.java:104`, `J/wifi/NewBookListenerService.java:112`)
- `Failed to check if stats were sent.` and `Stats ID: ` (`J/MainActivity.java:601`, `J/MainActivity.java:610`)
- The location analytics message and its `OK` button (`J/MainActivity.java:1429-1441`)
- `Using Test Analytics`, `Device Metadata Loaded...`, `Unable to load device metadata. JSON formatting error.` (`J/BloomReaderApplication.java:59`, `J/BloomReaderApplication.java:228`, `J/BloomReaderApplication.java:268`)
- The device info dialog text, hints, `Save` button and field errors (`R/layout/dialog_device_info.xml:27-50`, `J/AnalyticsDeviceInfoEntryDialogFragment.java:51-56`)
- The drawer item `Check Location Analytics` (`R/menu/activity_main_drawer.xml:45`)
- The version line `<versionName>, <dd MMM yyyy>` and `Bloom Player <version>` in the drawer header (`J/MainActivity.java:567`, `J/MainActivity.java:639-653`)
- The texts behind `Release Notes`, `About Bloom Reader`, `About Bloom`, `About SIL`, which are files in `app/src/main/res/raw/`; there is no `raw-*` folder for other languages (`J/MainActivity.java:1201-1230`).

## 11. Build and release

### 11.1 Toolchain and SDK levels

| Item | Value | Source |
|---|---|---|
| Android Gradle plugin | 8.11.0 | `build.gradle:9` |
| Gradle wrapper | 8.13 | `gradle/wrapper/gradle-wrapper.properties:6` |
| `compileSdk` | 36 | `app/build.gradle:37` |
| `minSdkVersion` | 21 | `app/build.gradle:41` |
| `targetSdkVersion` | 36 | `app/build.gradle:42` |
| Java source and target level | 1.8, with core library desugaring | `app/build.gradle:49-55` |
| Namespace | `org.sil.bloom.reader` | `app/build.gradle:155` |
| JDK for local development | OpenJDK 21 | `README.md:66-70` |
| JDK in CI | Temurin 17 | `.github/workflows/play-publish.yml:155-158` |
| Node and yarn (for bloom-player) | Node 20.15.1 and yarn 1.22.22 through volta | `app/package.json:10-13` |

bloom-player is an npm dependency, `"bloom-player": "^2.20.1"` in `app/package.json`. The Gradle task `copyBloomPlayerAssets` copies `node_modules/bloom-player/dist` and its `package.json` into `src/main/assets/bloom-player`, excluding `*.map` and `bloomPlayer.js`; asset merging and lint tasks depend on it (`app/package.json:5-8`, `app/build.gradle:237-260`). Local setup is `yarn` in `app/` followed by `./gradlew copyBloomPlayerAssets` (`README.md:80-86`).

### 11.2 Flavors, build types and application ids

Product flavors (one dimension, `default`) (`app/build.gradle:79-101`):

| Flavor | Application id | Version name suffix |
|---|---|---|
| `alpha` | `org.sil.bloom.reader.alpha` | `-alpha` |
| `production` | `org.sil.bloom.reader` | none |
| `beta` (commented out; the Play Store shut down that app) | `org.sil.bloom.reader.beta` | `-beta` |

Build types (`app/build.gradle:68-77`):

| Build type | Effect |
|---|---|
| `release` | `minifyEnabled true` with `proguard-android.txt` and `app/proguard-rules.pro`; signed with the `release` signing config |
| `debug` | application id suffix `.debug` |

So a debug build of the alpha flavor has the id `org.sil.bloom.reader.alpha.debug`. The README says that the `.debug` suffix keeps debug builds out of crash reports (`README.md:130-133`).

Runtime behaviour that depends on flavor or build type:

| Behaviour | Condition | Source |
|---|---|---|
| Test analytics source | debug build or `alpha` | `J/BloomReaderApplication.java:277-280` |
| Analytics source `BloomReader` | `production`, not in test mode | `J/BloomReaderApplication.java:61-62` |
| Files in the `Bloom` folder are kept after being copied | debug build, `alpha` or `beta` | `J/BloomReaderApplication.java:273-275` |
| `Check Location Analytics` menu item | debug build or `alpha` | `J/MainActivity.java:532-535` |

`BuildConfig.TIMESTAMP` holds the build time in milliseconds and is shown as the build date in the drawer header (`app/build.gradle:47`, `J/MainActivity.java:645-647`).

### 11.3 Version scheme

- `versionMajor = 3` and `versionMinor = 4` are defined in `app/build.gradle` (`app/build.gradle:12-13`).
- The third number is the last dot-separated part of the Gradle property `build.number`, default `0` (`app/build.gradle:16-20`).
- `versionCode = versionMajor * 100000 + versionMinor * 1000 + third number`; `versionName = "<major>.<minor>.<third>"` (`app/build.gradle:43-44`).
- In CI the third number is the count of commits since the last commit that changed the `def versionMajor` or `def versionMinor` line, or a manually entered number. The workflow fails when it exceeds 999 (`.github/workflows/play-publish.yml:110-129`). The `master` and `release` branches therefore count separately (`README.md:189-200`).
- For the alpha flavor with publishing credentials present, the gradle-play-publisher resolution strategy is `AUTO`: the published code is the larger of the derived code and the highest code on Play plus 1, and the version name is recomputed from the final code as `<code/100000>.<(code%100000)/1000>.<code%1000>-alpha` (`app/build.gradle:126-138`, `app/build.gradle:165-175`).

### 11.4 Signing

The `release` signing config reads `storeFile`, `storePassword`, `keyAlias` and `keyPassword` from `<user home>/keystore/keystore_bloom_reader.properties`, when that file exists. Both flavors use this config (`app/build.gradle:22-29`, `app/build.gradle:57-66`, `app/build.gradle:85`, `app/build.gradle:98`). The keystore file is `keystore_bloom_reader.keystore`, which is not in the repository (`README.md:135-148`).

### 11.5 Publishing

- Plugin: `com.github.triplet.play` version 3.13.0 (`app/build.gradle:3`).
- Credentials: `serviceAccountJsonFile` in the same properties file (`app/build.gradle:104-106`, `README.md:152`).
- Uploads go to the `internal` track. The promote tasks move a release from `internal` to `beta` (`app/build.gradle:114-118`).
- The Gradle property `playDryRun=true` uploads to a Play edit without committing it (`app/build.gradle:120-122`).
- Every production publish retains the APK with versionCode `104001` (the legacy 1.4 build) for devices below the current `minSdkVersion`. A guard fails any `publishProduction*` task that would not retain it (`app/build.gradle:139-146`, `app/build.gradle:177-200`).
- Play listing files exist under `app/src/alpha/play`, `app/src/beta/play` and `app/src/main/play`. The workflow comment says that the production listing is managed in the Play Console and that the files in `app/src/main/play` are stale (`.github/workflows/play-publish.yml:140-145`).
- The production APK is also offered for direct download from the Bloom Library website (`README.md:13-18`).

### 11.6 CI

One GitHub Actions workflow, `Publish to Play Console` (`.github/workflows/play-publish.yml:37`):

- Triggers: push to `master` or `release`; manual dispatch with inputs `flavor` (`Alpha` or `Production`, default `Alpha`) and `patch` (optional number) (`.github/workflows/play-publish.yml:39-53`).
- One run at a time (concurrency group `play-publish`, no cancellation); permission `contents: write`; runner `ubuntu-latest` (`.github/workflows/play-publish.yml:56-66`).
- Flavor: the dispatch input, or `Production` for the `release` branch, otherwise `Alpha` (`.github/workflows/play-publish.yml:78-84`).
- Repository variable `PLAY_DRY_RUN` = `true` turns on the dry run. Without it, a Production publish must run from `release` and an Alpha publish from `master`, or the job fails (`.github/workflows/play-publish.yml:88-104`).
- Gradle tasks for Alpha: `build publishAlphaReleaseApps promoteAlphaReleaseArtifact` (`.github/workflows/play-publish.yml:135-139`).
- Gradle tasks for Production: `lintProductionRelease testProductionReleaseUnitTest publishProductionReleaseApk` (APK only, no listing) (`.github/workflows/play-publish.yml:140-145`).
- bloom-player: `yarn install --frozen-lockfile` in `app/`; for Alpha, then `yarn upgrade bloom-player@alpha`; then `./gradlew copyBloomPlayerAssets` (`.github/workflows/play-publish.yml:168-177`, `.github/workflows/play-publish.yml:198-199`).
- Signing and Play credentials are written to `$HOME/keystore` from the repository secrets `KEYSTORE_BASE64`, `KEYSTORE_STORE_PASSWORD`, `KEYSTORE_KEY_ALIAS`, `KEYSTORE_KEY_PASSWORD`, `PLAY_SERVICE_ACCOUNT_JSON`, and removed at the end of the job (`.github/workflows/play-publish.yml:179-197`, `.github/workflows/play-publish.yml:255-257`).
- The build runs with `-Pbuild.number=<number>` and `-PplayDryRun=<true|false>` (`.github/workflows/play-publish.yml:201-205`).
- Production only, real publish from `release`: the APK `app/build/outputs/apk/production/release/app-production-release.apk` is copied to `s3://bloomlibrary.org/bloomReader/apks/release/latest/BloomReader.apk`, and a file that contains the version name is copied to `s3://bloomlibrary.org/assets/bloomReaderVersionNumber.txt`, using the secrets `BLOOMLIBRARY_AWS_ACCESS_KEY_ID` and `BLOOMLIBRARY_AWS_SECRET_ACCESS_KEY` in region `us-east-1`. The commit is then tagged `v<version name>` and the tag is pushed (`.github/workflows/play-publish.yml:225-253`).
- The published APK is uploaded as a workflow artifact named `bloomreader-<version name>` (`.github/workflows/play-publish.yml:259-264`).
- Moving a production release from the internal track to the production track is done by hand in the Play Console (`README.md:178-184`).

The workflow comments mention earlier TeamCity builds; no TeamCity configuration is in the repository (`.github/workflows/play-publish.yml:130-134`).

## Not determined from the code

- The names and properties of the events that bloom-player sends (`sendAnalytics` and `updateBookProgressReport` messages). They are defined in the bloom-player package, which is not in this repository. A comment names `PagesRead` as the usual progress report (`J/ReaderActivity.java:241-243`).
- The exact names and properties of the Segment lifecycle events, and how the Segment library stores, limits and retries queued events while offline. The app only turns the feature on and refers to a limit of 1000 in comments (`J/BloomReaderApplication.java:107-112`).
- The computer's side of the WiFi protocol: how often it advertises, how it reacts to the request packet, which HTTP method and headers it uses for `/putfile`, and whether it reads the `success`/`failure` response. The comments refer to Bloom desktop classes `WiFiAdvertiser`, `UDPListener` and `BloomReaderPublisher` (`J/wifi/NewBookListenerService.java:46-49`, `J/wifi/NewBookListenerService.java:302`, `J/wifi/SyncServer.java:36`).
- The computer's side of the USB transfer (MTP), including when the `Bloom` folder is created on the device. A comment refers to `AndroidDeviceUsbConnection.SendFile` (`J/BaseActivity.java:181`).
- Whether the comparison in `ensureBookOrShelfIsInCollection` is intended. As written, an incoming file is not copied when the existing file of the same name is older than it, and is copied over the existing file when the existing one is the same age or newer (`J/models/BookCollection.java:541-543`). The comment at the call site says `We already had this book (or a newer version of it)` (`J/MainActivity.java:717`).
- Whether `ConnectivityReceiver` is ever invoked on current Android versions. It is declared only in the manifest and its body is empty (`app/src/main/AndroidManifest.xml:290-297`).
- Whether the reflection call `isWifiApEnabled` works on current Android versions; on failure the code treats the hotspot as off (`J/wifi/GetFromWiFiActivity.java:164-173`).
- Whether the drawer items `Open BloomPUB file` and `Open BloomBundle file` are meant to appear in production. A comment in the menu file says they are displayed only for alpha, but no code removes them in other flavors (`R/menu/activity_main_drawer.xml:26-37`, `J/MainActivity.java:532-535`).
- Which `KindOfPermissionRequest` applies when `Find lost books` is chosen while the app already has folder permission. `completeSAFMoveOrCopyWithPermission` reads the field `mKindOfPermissionRequest`, which that path does not set, so the `No lost books found.` Toast and the USB dialog depend on whichever request came before (`J/MainActivity.java:1210-1211`, `J/MainActivity.java:1637`, `J/MainActivity.java:1666-1672`).
- How many of the 86 strings in each language folder are real translations. Crowdin exports untranslated strings as English copies (`l10n/README.md:16`).
- The contents of the keystore, the Play service account, and the Crowdin and AWS credentials. They are supplied from outside the repository.
- The colours named `colorDeemphasizeText` and `colorBloomRed`, and the drawables named above, were not read for this document.
