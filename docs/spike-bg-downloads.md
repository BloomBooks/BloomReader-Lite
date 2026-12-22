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

# Part 2: react-native-blob-util compared with react-native-background-downloader

Branch `BL-17544-spike-bg-downloads-2`, 2026-12-21, which starts from the branch above. Andrew asked for a comparison
before deciding, with iOS covered too. The other library is `@kesha-antonov/react-native-background-downloader` 5.1.1,
the maintained fork of the original, which was last released in 2019. Part 1's recommendation stands only until the
decisions at the end of this part are made.

## What was built and run

- `@kesha-antonov/react-native-background-downloader` 5.1.1 in `packages/mobile`, with its config plugin in
  `app.config.js`. It was released on 2026-12-04, so it passes the 7-day `minimumReleaseAge` rule, which is unchanged.
- `packages/mobile/src/storage/backgroundDownloader.ts` (106 lines), the same device as Part 1's
  `backgroundDownload.ts`, but built on this library. The library keeps a metadata object with each download, so this
  version needs no note file. A constant in `downloads.ts` (`useBgDownloader`) picks it, so both versions are on the
  branch.
- A release APK, on the Android 14 emulator only, through the same 8 KB/s proxy as Part 1. The four runs covered only
  what differs between the two libraries on Android 14. Evidence is in `%TEMP%\bgdl-spike\run2-api34`.
- iOS was not built. Instead, the iOS code of both libraries was read. The repo's iOS Simulator workflow runs the
  Maestro scripts, which download while the app is in front, and this branch still downloads with `expo-file-system`
  on iOS. So a single run of that workflow could not show whether a download outlives iOS ending the app, and it was
  not run.

## Maintenance

| | react-native-blob-util 1.2.0 | react-native-background-downloader 5.1.1 |
|---|---|---|
| Released | 2026-11-26 (25 days old) | 2026-12-04 (17 days old) |
| The background feature's age | New in 1.2.0, 25 days old | Its purpose since the original library of 2018; the Android 14+ UIDT path and the re-attach after a restart were reworked through 2026, and 5.0.0 came out on 2026-11-16 |
| Maintainers | Mostly Ron Radtke (525 commits; the original author wkh237 left in 2018) | Mostly kesha-antonov (455 commits), then Copilot (87) and one other contributor (49) |
| Releases | 1.0.0 in September 2026, then 1.1.x and 1.2.0 in November | Eleven releases from 2026-09-05 to 2026-12-04, about one a week |
| Size and use | 924 stars, 35 open issues, a general file library | 226 stars, 1 open issue, made only for background transfers |
| Open issues about lost or stuck downloads | None about background downloads. #320, "support downloading file in background on iOS", is still open, though 1.2.0 added it. #424 (iOS files of 0 KB with the older `IOSBackgroundTask`) is a different feature. | None open. Closed ones show the hard cases being worked through: #155 (download stops when force-killed), #156 (tracking doesn't resume after termination on Android), #195 (a download cancelled from its notification while the app isn't running comes back as PAUSED, fixed 2026-12-02) |
| React Native 0.88, New Architecture, Expo SDK 58 | Peer `react-native >= 0.84`, New Architecture only. Built and ran in this app's release build. | Peer `react-native >= 0.57` (README: 0.70+), TurboModules. Built and ran in this app's release build. |
| Config plugin | Needed only for iOS (the AppDelegate method). Android needs none. | Needed on both platforms: it adds MMKV on Android and the AppDelegate method on iOS. Both plugins handle a Swift AppDelegate, which Expo SDK 58 has. |
| Native dependencies it brings | None | MMKV, on Android and iOS |
| Android permissions it adds | `DOWNLOAD_WITHOUT_NOTIFICATION` | `DOWNLOAD_WITHOUT_NOTIFICATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC`, `RUN_USER_INITIATED_JOBS`, plus a foreground service, a job service, a receiver and a file provider |

## Android

| | react-native-blob-util | react-native-background-downloader |
|---|---|---|
| What runs the download | The DownloadManager, on every Android version, as in the existing Bloom Reader | Its own HTTP downloader, in a User-Initiated Data Transfer (UIDT) job on Android 14 and later, and in a `dataSync` foreground service below 14. It uses the DownloadManager only below 14, and only for a destination in external storage. Our books are in internal storage, so in this app it never uses the DownloadManager. |
| Writing to our folder | The DownloadManager writes to external storage; the library moves the file into the app when the download ends | Writes straight to the destination, internal storage included |
| Android 16 | The DownloadManager accepted the destination (Part 1) | Not tested; it uses a UIDT job there, as on 14 |
| Notification | The DownloadManager's own, titled with the file name | The library's own while a UIDT job runs, with a Cancel action, texts that can be set, and an optional "complete" notification; below 14, the foreground service's notification. On Android 14 and later, a UIDT job must show one. |
| Progress | Polls the DownloadManager every 500 ms | Reported by its own downloader |
| Cancel | `cancel()` forgets the download, and the DownloadManager removes it | `stop()`; tested below |
| Switch away, screen off | Works on 14 and 10 (Part 1). Android 14 froze the app; the DownloadManager went on regardless. | Works on 14 (run A). The running UIDT job kept the app's process from being frozen until the job ended. |
| Swipe away | Works on 14 and 10 (Part 1). Android killed the process; the DownloadManager went on. | Works on 14 (run B). Android did not kill the process, because the running job holds it, so the download went on in the same process. |
| A download that ends while the app is not running | Works on 14 and 10. The library's receiver moves the file; `list()` gives it as `completed` at the next start. | Works on 14 (run C). After a `kill -9` of the process (as Android does when memory is low), JobScheduler restarted the job at once in a new process without the app's screen, the download finished there, and at the next start `getExistingDownloadTasks()` gave it as `DONE`, and it was added. |
| Below Android 14 | The same DownloadManager path; tested on 10 | Not tested. By its code, a foreground service with `START_NOT_STICKY`: a kill ends the download, and the next start gets it back as PAUSED, so the app must call `resume()` to continue it. The app does that in the prototype. Until the user opens the app, nothing continues it. |
| Force stop | Not tested; the DownloadManager goes on, and the next start moves the file | Not tested; Android cancels the app's jobs |

### Runs on Android 14 (API 34)

| Run | Result |
|---|---|
| A. Download, Home, screen off | The download ran as `com.kesha_antonov.UIDTDownloadJobService` and finished with the screen off. Android froze the app 30 seconds after the job ended, not before. The book was in the list on return. The first try of this run showed nothing, because the AVD still had Part 1's books, so it was run again after `pm clear`. |
| B. Download, swipe away | The process lived on (`pidof` gave the same id, and there was no "remove task" kill). The job ended about 5 minutes later, and the book was in the list. |
| C. Download, `kill -9` the process | JobScheduler: "unexpectedly disconnected", then START at once in a new process. The job finished there. At the next start the app logged `found background download … (DONE)` and added "40 Jesus siene Wunda". |
| D. Download, swipe away, start the app again, Cancel | The bar came back, and Cancel stopped the job (none was active 20 seconds later), and no book was added. However, the bar read "Downloading books": because the process and its JS runtime lived on, the service still followed the download that it had started, and the prototype's resume step followed it a second time. The real change must skip a download that the service already follows. The same applies to blob-util whenever the app's screen is made again in a process that lived on. |

## iOS

Neither library was built or run on iOS; this is from their code and documentation.

| | react-native-blob-util | react-native-background-downloader |
|---|---|---|
| Runs the download | A background `URLSession` (`sessionSendsLaunchEvents`), in `ReactNativeBlobUtilBackground.swift` | A background `NSURLSession` (`sessionSendsLaunchEvents`), in `RNBackgroundDownloader.mm` (3,600 lines) |
| What it needs from the app | `application(_:handleEventsForBackgroundURLSession:completionHandler:)`, which its config plugin adds | The same method, which its config plugin adds, and the MMKV pod |
| A download that ends while iOS has ended the app | iOS starts the app in the background and hands it the file. The library moves the file to `path` and keeps a record with the state `completed`, so the next `background.list()` gives it to the app. Without the AppDelegate method it is found at the next start instead. | iOS starts the app in the background, and the library moves the file to the destination and sends a "complete" event. However, the JS side drops an event for a download that it has no task object for (`downloadComplete: task not found in tasksMap`), and `getExistingDownloadTasks()` lists only the downloads that are still in the session or paused. So, unless the app re-attached the download before the event came, the file lands at the destination but the app is never told: no check of the file, no "Download Book" event, no "added" message. The app would have to scan for stray files to find it. |
| The user force-quits from the app switcher | iOS cancels the download (an iOS rule for both) | The same |

## Fit with `DownloadDevice`

Both fit behind the existing `DownloadDevice` with the same `download` and `resumable` functions, and the service
needs no other change; the two prototypes on this branch prove it. Each is one code path for Android and iOS, and on
both platforms the library hands the file to a path in the app. blob-util needs a note file for each download; the
background-downloader keeps that metadata itself. On iOS the background-downloader would need the app's own record of
started downloads, and a scan at start for files that arrived without an event, to make up for the gap above.

## Recommendation

**Use react-native-blob-util**, on both platforms. The reasons:

- On Android it does what the existing Bloom Reader does: the DownloadManager runs the download, on every Android
  version that the app supports, and the file reaches the app even when the app's process is gone. The
  background-downloader instead runs the download in the app's own process, as a UIDT job on Android 14 and later. That
  also worked in every test, and better in one way, since Android restarts a killed job. However, below Android 14 a
  download that a kill interrupts waits, paused, until the user opens the app.
- On iOS, blob-util keeps the outcome of a download that ended while the app was not running, so the app adds the book
  at the next start. By its code, the background-downloader moves the file but loses the outcome, which is exactly the
  case Andrew wants covered.
- It brings no native dependency (the other brings MMKV) and fewer permissions and Android components.

Its weak points are that the feature is 25 days old and mostly one person's work. The background-downloader is the
fallback if blob-util's background downloads fail in the field on Android, and our own native code after that.

Size: as in Part 1, about 2 days. Add half a day for iOS on the simulator, where the case that matters (iOS ends the app,
then the download finishes) can be forced with `xcrun simctl terminate` while the session runs, which needs a check that
`simctl terminate` acts as a system termination and not as a user's force-quit.

## Decisions to confirm (Part 2)

1. **blob-util rather than the background-downloader**, for the reasons above. The choice would turn the other way if
   the team valued Android's automatic restart of a killed download more than matching the existing Bloom Reader on
   Android and keeping the outcome on iOS.
2. **iOS in the same change as Android.** blob-util uses the same JS on both platforms, so doing both together costs
   about half a day more, and it closes the gap where iOS ends the app during a download and loses the book.
3. **Test the iOS case on the simulator, not BrowserStack or EAS:** a development build with the config plugin, then a
   download that is ended with `xcrun simctl terminate`.
4. **Remove `backgroundDownloader.ts` and the second library** when the real change is made. Both prototypes are on
   this branch only for the comparison.
