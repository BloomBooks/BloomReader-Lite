# Spike: downloads that outlive the app, with react-native-blob-util (BL-17544)

Branch `BL-17544-spike-bg-downloads`, 2026-12-21. A prototype, Android only, to decide whether to build option A of the
research in `BL-17544-download-manager-research/REPORT-downloads.md` (section 5). It is not meant to merge as it stands.

## The question

On master, the app downloads a book from Bloom Library with `expo-file-system`, inside the app's own process. On
Android, the download therefore stops when the app is frozen, killed or swiped away. The existing Bloom Reader hands its
downloads to Android's DownloadManager, so they go on without the app, and a download that finished while the app was not
running is added the next time the app starts. The question is whether react-native-blob-util 1.2.0's background
downloads (`config({path, background: {id}})`, run by the DownloadManager on Android) give this app the same behaviour,
on Android 16, 14 and 10.

## What was built

- `react-native-blob-util` 1.2.0 in `packages/mobile`. It was released on 2026-11-26, so it passes the workspace's
  7-day `minimumReleaseAge` rule, which is unchanged. `vp add` installed it without complaint.
- `packages/mobile/src/storage/backgroundDownload.ts` (117 lines), a new `download` for the existing `DownloadDevice`:
  - Each download gets an id, a folder `bl-downloads/<id>/` that receives the file under the book's own name (the
    DownloadManager's notification shows that name), and a note `bl-downloads/<id>.json` with the URL, the book's path
    and the Bloom Library page that asked for it. A later start of the app needs the note, because the JS closure that
    held those values is gone by then.
  - The library's task gives the progress, which feeds the existing bar. Cancel calls the task's `cancel()`, which
    makes the library forget the download, and the DownloadManager then removes it.
  - When the file arrives, it is moved over the book's path, as on master, and the folder and note are deleted.
  - `resumeBackgroundDownloads()` runs at start: `background.list()`, then `background.attach(id)` for each download
    that has a note. A download that is still running shows in the bar again; one that ended while the app was not
    running settles at once and is added. It then deletes everything else in `bl-downloads`, which `emptyDownloadsFolder()`
    did on master.
- `downloads.ts`: the service's `start` and a new `resume` share one `follow` step, which shows the bar, adds the book,
  sends "Download Book" with the page from the note, and handles Cancel. On Android the device uses the background
  download; on other platforms it keeps `downloadBookFile` and empties the folder at start as before.
- `StartupTasks.ts` calls `downloads.resume()` (not awaited) in place of `emptyDownloadsFolder()`.
- Unit tests: two new tests in `downloads.test.ts` (a download found at start is shown, added, and sends Download Book
  with its page; Cancel stops a download found at start), and the startup tests now expect `resume`. All 409 mobile
  tests pass. `backgroundDownload.ts` itself has no unit test yet; it was checked on the emulators below.
- No config plugin was added. On Android the library's own manifest brings the receiver; the plugin is for iOS.

The diff is 266 lines added and 25 removed, in 8 files, counting the lockfile.

## How it was tested

A release APK (x86_64) built locally, on new Google APIs emulators (`BGDL_api36`, `BGDL_api34`, `BGDL_api29`), on
monitor 1. The books were "60 De Himmel, Gott sien wundaboaret Tus" (1.7 MB), "54 De ieeschte Oostren" (2.1 MB) and
"40 Jesus siene Wunda" (2.2 MB) from alpha.bloomlibrary.org.

The emulator's own throttles did not slow anything: `-netspeed 40:40` at launch and `adb emu network speed` both left
the download at full speed. So the downloads ran through a small proxy on the host that sends 8 KB a second, set as
Android's global HTTP proxy (`settings put global http_proxy 10.0.2.2:8899`) just before Download was tapped. A 2 MB book
then took about 4–5 minutes. The DownloadManager honours that proxy. The proxy and the helper that drove the screens
with `adb` and `uiautomator` are in `%TEMP%\bgdl-spike\tools`; each run's logcat, screenshots and key log lines are in
`%TEMP%\bgdl-spike\run-api36`, `run-api34` and `run-api29`.

## Results

### Android 16 (API 36): the DownloadManager accepts the destination

The research's option B quotes a comment saying that on Android 16 the DownloadManager "throws SecurityException for
app-specific external storage paths". That did not happen. The DownloadManager accepted
`/storage/emulated/0/Android/data/org.sil.bloom.reader.preview/files/rnbu-background/<id>`, finished
(`[12] Finished with status SUCCESS`), the library moved the file into the app, and the book appeared in the list. Only
this first question was asked on Android 16; the scenarios below were run on 14 and 10. (The first Android 16 download
was not slowed, because the proxy was not yet in use.)

### Android 14 (API 34) and Android 10 (API 29)

| Scenario | Android 14 | Android 10 |
|---|---|---|
| Progress bar while the app is in front | Works ("Downloading … 8%", CANCEL) | Works |
| Switch away (Home) mid-download, then screen off | Works. Android 14 froze the app's process 1 minute after it left the screen (`freezing … org.sil.bloom.reader.preview`); the download went on. The connection through the proxy broke once (`HTTP_DATA_ERROR … unexpected end of stream`, very likely the test proxy); the DownloadManager retried a minute later, continued from where it stopped, and finished with the screen still off. On return, the book was in the list. | Works. Finished with the screen off; the book was in the list on return. |
| Swipe the app away mid-download | Works. Android killed the process (`Killing … remove task`); the download went on. | Works, the same. |
| Download that completes while the app is not running | Works. On completion Android started the app's process for the library's receiver (`Start proc … for broadcast {…ReactNativeBlobUtilBackgroundReceiver}`), which moved the file. At the next start the app logged `found background download … (completed)` and the book was in the list. | Works, the same. |
| App restarted while a download still runs | The bar came back, at 18%. | The bar came back. |
| Cancel (of the download found at restart) | Works: the bar went, no book was added, and the DownloadManager deleted its file and stopped the download. | Works, the same. |
| Download Book analytics | After the first download was added, the app connected to `analytics.bloomlibrary.org`, which is when the event would be sent. The event's contents were not read; the unit test checks that the page from the note reaches it. | Not checked on the device; the same code. |

On Android 10, the move from external storage into the app logged `Recovering failed rename`: a rename cannot cross
volumes, so the library copied the file, which worked. Android 14 and 16 renamed it.

### Not tested

- Force stop. The library's documentation says the app then gets no broadcast until it starts again, and `list()` or
  `attach()` moves the file at that start, which the resume step would do.
- Doze proper (`dumpsys deviceidle force-idle`). The screen was off and the device dozing during the Android 14 and 10
  runs, but not in deep idle.
- Android 16 swipe-away, screen-off and Cancel; only the destination question was asked there.
- A real phone, a real slow network, and a large book (tens of MB). The throttle made 2 MB books take minutes.
- The notification's look. The DownloadManager showed its notification icon in the status bar, titled with the file's
  name; it was not compared with the existing Bloom Reader's.
- iOS, which the spike leaves on `expo-file-system`.

## Recommendation

**Build it** with react-native-blob-util's background downloads. Every scenario that the task asked about worked on
Android 14 and 10, and Android 16 accepted the destination that the research doubted. The behaviour matches the existing
Bloom Reader's: the DownloadManager runs the download, a swipe-away or a frozen process does not stop it, and a download
that ended while the app was away is added at the next start. Neither fallback is needed on this evidence: option B
(`@kesha-antonov/react-native-background-downloader`) exists to work around an Android 16 refusal that did not happen,
and our own native code (option F) would repeat the library's 400 lines of Kotlin.

Size of the real change, from this prototype:

- Keep `backgroundDownload.ts` and the `follow`/`resume` split in `downloads.ts` much as they are (about 190 lines).
- Unit tests for `backgroundDownload.ts` with a fake library and file system: the note's round trip, the folder that
  start keeps or deletes, a note that is missing, a failed download. About 150 lines, half a day.
- iOS: the same code with the library's config plugin (for the AppDelegate method), tested on the simulator. About a
  day, because a background `URLSession` and a terminated app need their own checks.
- The check that commit 986afb2 on another branch adds before a file replaces a book (`checkBookFile`) belongs in
  `follow`, before the move. The prototype already downloads to a staging file, so it slots in.
- Record in `docs/android-reference/README.md` that the download gap is closed.
- In all, about 2 days, as the research estimated.

## Decisions to confirm

1. **Use react-native-blob-util 1.2.0's background downloads**, a feature that is 25 days old, mostly from one
   maintainer, which worked in every case tried here. The alternative is to wait for more field use, or to go to option B.
2. **Android only first, or Android and iOS together?** The prototype changes only Android. On iOS, master's
   `expo-file-system` already downloads in the background and loses the book only when iOS terminates the app.
3. **The notification** is the DownloadManager's default, titled with the book's file name, as in the existing Bloom
   Reader. Keep it, or set a title such as "Downloading %s"? The library does not offer a title option now.
4. **The library adds `DOWNLOAD_WITHOUT_NOTIFICATION`** to the app's manifest (seen in the merged manifest of the
   release build). It is a normal permission that the app does not use. Leave it, or remove it with `tools:node="remove"`?
5. **A download started before an update to this version** is lost, because master's downloads are not in the
   DownloadManager. That is the same as today; no migration is planned.
