# Decisions

This file records every decision about this app that Andrew has made, and every one that is still pending. When a research report recommends something else than this file says, this file is right: the reports in [research/](research) are kept as they were written.

The files in [targets/](targets) hold what is not repeated here: what each target does today, and its to-dos. [targets/android.md](targets/android.md#how-this-app-differs-from-the-existing-bloom-reader) also lists each difference between this app and the existing Bloom Reader, with the decision about it. "The existing Bloom Reader" is the Android app at https://github.com/BloomBooks/BloomReader; "Android" here means only the platform.

A PR that acts on a decision, including one made in chat, updates this file in the same PR.

## What each status means

- **Decided**: Andrew has decided. Where the code does not do it yet, the row says so.
- **Tentative**: Andrew has given a direction, and may change it after the research that the row names.
- **Open**: nothing is decided. The row gives the recommendation, its alternative, and what the decision waits on.
- **Deferred**: Andrew has put it off, until the time that the row names.

The date is when the decision was made or, for an open question, when it was raised.

## The order of the targets

| Question | Status | Decision or recommendation | Date | Source |
|---|---|---|---|---|
| In what order are the targets built? | Decided | Android first, until it is close to feature complete, which means matching the existing Bloom Reader. Then iOS, and then Electron on Windows. This replaces the earlier order, which had iOS first. | 2026-12-22 | [PLAN.md](../PLAN.md) |
| Is there a web version? | Deferred | Until after the other targets, and only once someone is found who needs it. | 2026-12-17 | [PLAN.md](../PLAN.md#later-the-web) |

## Android

| Question | Status | Decision or recommendation | Date | Source |
|---|---|---|---|---|
| How does a download from Bloom Library go on after the app leaves the screen or ends? | Decided | Through react-native-blob-util's background downloads: Android's DownloadManager, and a background URLSession on iOS. The alternative was react-native-background-downloader. Built in [PR 71](https://github.com/BloomBooks/BloomReader-Lite/pull/71). | 2026-12-21 | [Spike, part 2, Recommendation](research/spike-bg-downloads.md#recommendation-1) |
| What does Android's download notification say? | Decided | The DownloadManager's default, which is the book's file name. The existing Bloom Reader says "Downloading" and the name, but the library has no title option. | 2026-12-21 | [Spike, Decisions to confirm](research/spike-bg-downloads.md#decisions-to-confirm) |
| Where does "Find lost books" search? | Decided | In whatever folder the user picks, and its subfolders. The existing Bloom Reader searches only the `Bloom` folder. Built. | 2026-12-22 | [PR 72](https://github.com/BloomBooks/BloomReader-Lite/pull/72) |
| May a link in Bloom Library to another site open outside the app on Android? | Decided | No: such a link stays in the app's library screen, as in the existing Bloom Reader. The one exception, also as there, is a link that Bloom Library marks `external=true`, which opens in the browser. The iOS audit had suggested the browser for every other site. The code already does this. | 2026-12-22 | [iOS audit, decision 6](research/research-ios-audit.md#decisions-to-confirm) |
| When the drawer's bloomlibrary.org link opens the browser, does the drawer close? | Decided | Yes, as after every other item. The existing Bloom Reader leaves it open. Built in [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77). | 2026-12-22 | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77) |
| What does the library screen say when Bloom Library cannot be loaded? | Open | Recommended in [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77), which builds it: "Bloom Library could not be opened. Please connect to the internet and try again.", without an automated test, because the project cannot yet test React Native components. Alternative: the WebView's own error page, as in the existing Bloom Reader. Waits on Andrew's review of PR 77. | 2026-12-22 | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77) |
| What does the app answer Bloom Editor when a book that arrives over WiFi is damaged? | Open | Today it answers "success", as the existing Bloom Reader does, and the phone itself reports the damaged book. Recommended: leave it. Alternative: answer "failure". Waits on Andrew's review of PR 77. | 2026-12-22 | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77) |
| When a user opens an old version of a book and then a newer one that was made before the old one was added, which one stays? | Open | Today the old one stays, although the app highlights it as if it had been added: the app compares the sent file's time with the time when its own copy was added. Recommended: a card of its own to keep the sent file's time with the copy, which needs native code or a stored record, because Expo's file API cannot set a file's time. Alternative: leave it. Waits on Andrew's review of PR 77. | 2026-12-22 | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77) |
| Does a book go under a camera cutout on Android 9 and 10? | Open | Today it does, because these versions do not tell the app a cutout from the status bar. Recommended: leave it. Alternative: native code that asks for the cutout. Waits on Andrew's review of PR 77. | 2026-12-22 | [PR 77](https://github.com/BloomBooks/BloomReader-Lite/pull/77) |
| When the `Bloom` folder cannot be listed just after a book arrives over USB, does the app try again? | Open | Recommended: no, as in the existing Bloom Reader; the book is found at the next copy or when the user returns to the app. Alternative: try every second, which logs an error each time while the folder stays unreadable. Waits on Andrew. | 2026-12-22 | [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75) |

## iOS

The seven questions of the iOS audit went to Andrew on 2026-12-22, and three of them were then researched further. The audit's last three sections have the results, and they replace its earlier recommendations on those three.

| Question | Status | Decision or recommendation | Date | Source |
|---|---|---|---|---|
| Does iOS send analytics? | Decided | Yes, to Segment. Not built: iOS sends nothing today. | 2026-12-22 | [iOS audit, decision 1](research/research-ios-audit.md#decisions-to-confirm) |
| Does iOS send to the same Segment sources as Android, or to its own? | Open | Recommended: the same three sources (test, beta and production). iOS readers then count in Bloom Library's statistics and partners' reports with no change to the stats database, and `context.os.name` tells them apart. Nothing that SIL already has for iOS could be reused. Alternative: separate sources, which count nowhere until the stats database is changed. Waits on Andrew. | 2026-12-22 | [iOS audit, Segment sources](research/research-ios-audit.md#analytics-on-ios-which-segment-sources) |
| How does an iPhone find Bloom Editor over WiFi: do we ask Apple for the multicast entitlement? | Open | Andrew keeps this as a research question. The audit recommends asking Apple early, because the wait is Apple's. Alternative: change Bloom Editor so that a phone finds it without broadcasts, through Bonjour or a code to type. Waits on that research. | 2026-12-22 | [iOS audit, decision 2](research/research-ios-audit.md#decisions-to-confirm) |
| Does the app support the iPad? | Decided | Yes, keep `supportsTablet`, unless it adds complexity now. In that case leave the iPad out, provided that it can be added later. | 2026-12-22 | [iOS audit, decision 3](research/research-ios-audit.md#decisions-to-confirm) |
| How does an iPhone receive books from a computer? | Tentative | In three ways: a file that the user sends to the phone and taps; the drawer's "Open BloomPUB file"; and, over a cable, a file dragged onto the app in Finder or Apple Devices, which the app then finds in its `Documents` folder. One drawer item, "Receive books from a computer", explains this in place of "Receive books via USB", and there is no "Find lost books". Alternative: no cable route and no drawer item. A trial on an iPhone could change this. Not built. | 2026-12-22 | [iOS audit, Receive books from a computer](research/research-ios-audit.md#receive-books-from-a-computer-on-ios-tentative-decision) |
| What does "Share Bloom Reader app" do on iOS? | Decided | It shares the link to the App Store page, because iOS has no APK to send. Not built; it needs the app's App Store id. | 2026-12-22 | [iOS audit, decision 5](research/research-ios-audit.md#decisions-to-confirm) |
| On iOS, does a link in Bloom Library to another site open in Safari? | Decided | Yes. Andrew's rule was to do so only if it is standard practice on iOS, and the research found that it is. It also lets the App Store's age rating answer "no" to "Unrestricted Web Access". On Android such links stay in the app. Not built. | 2026-12-22 | [iOS audit, Links to other sites](research/research-ios-audit.md#links-to-other-sites-on-ios) |
| What does the user see after force-quitting the app during a download? | Decided | "A problem occurred while downloading that book.", at the next start. iOS cancels the downloads of an app that the user force-quits, so the book must be downloaded again. The code is meant to show the message, but nobody has seen it do so on a device. | 2026-12-22 | [iOS audit, Background downloads](research/research-ios-audit.md#background-downloads-on-a-real-iphone) |
| In what order are the missing iOS features built? | Open | Recommended: the App Store's requirements; files sent from other apps; the download fixes; landscape and full-screen reading; the app's own origin; analytics; sharing the app; books from a computer; WiFi. The first five make a TestFlight build. Alternative: any other order, such as WiFi earlier. Waits on Andrew, who has decided single features but not the order. | 2026-12-22 | [iOS audit, Everything else, in order](research/research-ios-audit.md#everything-else-in-order) |

## Electron

Nothing in this table is decided. Each row waits on Andrew going through the seven questions of the Electron plan.

| Question | Status | Recommendation and alternative | Date | Source |
|---|---|---|---|---|
| What does double-clicking a book file do? | Open | Recommended: copy the book into the book list and open it at once, as the existing Bloom Reader does. Alternative: open it where it lies and add nothing, as BloomPUB Viewer does. | 2026-12-22 | [Electron plan, decision 1](research/plan-electron.md#7-decisions-to-confirm) |
| Does the desktop app open `.bloom` and `.bloomSource` files? | Open | Recommended: yes, without adding them to the book list. BloomPUB Viewer opens them. Alternative: leave them out, which is simpler. | 2026-12-22 | [Electron plan, decision 2](research/plan-electron.md#7-decisions-to-confirm) |
| Does the desktop app receive books over WiFi? | Open | Recommended: yes, but late in the order. Alternative: leave it out, because Windows Firewall blocks it for users who are not administrators, and a USB stick does the same job. | 2026-12-22 | [Electron plan, decision 3](research/plan-electron.md#7-decisions-to-confirm) |
| May the desktop app update itself? | Open | Recommended: yes, with `electron-updater`, installing when the user quits. Alternative: BloomPUB Viewer's message with a link to the download page. Self-updating also needs someone to add the secret `TRUSTED_SIGNING_CREDENTIALS` to this repository, and electron-builder must do the signing itself. | 2026-12-22 | [Electron plan, decision 4](research/plan-electron.md#7-decisions-to-confirm) |
| How is reading on the desktop counted? | Open | Recommended: the same events to the same Segment sources as Android, so it counts as Bloom Reader's. Alternative: count it apart, as BloomPUB Viewer's is today, which needs a change to the statistics. | 2026-12-22 | [Electron plan, decision 5](research/plan-electron.md#7-decisions-to-confirm) |
| What are the desktop app's name and id? | Open | Recommended: "Bloom Reader" and `org.sil.bloom.reader`, with previews staying "BR Preview". Alternative: BloomPUB Viewer's id, so that the new app replaces the viewer in place; the two could then not be tried side by side. | 2026-12-22 | [Electron plan, decision 6](research/plan-electron.md#7-decisions-to-confirm) |
| When is BloomPUB Viewer retired on Linux? | Open | Recommended: when this app has a Linux build; until then Linux users keep version 2.3.3. Alternative: build for Linux straight after Windows. | 2026-12-22 | [Electron plan, decision 7](research/plan-electron.md#7-decisions-to-confirm) |

## App sharing

These questions are about "Share Bloom Reader app" on Android, which passes the app itself from phone to phone. What it does on iOS is decided under "iOS". Each row waits on Andrew going through the report's questions; a row that also waits on something else says so.

| Question | Status | Recommendation and alternative | Date | Source |
|---|---|---|---|---|
| Must Share work before release on a phone that installed the app from Google Play? It fails there today, because Google Play installs the app as several APKs. | Open | Recommended: yes, by sharing a kept copy of one universal APK that the app fetches from Bloom Library when it is online. Alternative: release with the failure, recorded as a difference. | 2026-12-22 | [App sharing, Options](research/research-app-sharing.md#4-options) |
| Does each release put a universal APK on Bloom Library, and at which URL during the preview? | Open | Recommended: yes, the universal APK that Google Play signs, which the release workflow downloads. Alternative: publish only to Google Play, which leaves Share nothing to fetch. | 2026-12-22 | [App sharing, Recommendations](research/research-app-sharing.md#5-recommendations) |
| Are the app's packages and signing keys registered for Android developer verification? | Open | Recommended: the owner of SIL's Google Play account checks this before March 2027, and says whether the existing Bloom Reader uses Play App Signing. Without registration, Google plans to make installing a shared APK harder. Also waits on finding out who owns the account. | 2026-12-22 | [App sharing, What Google has changed](research/research-app-sharing.md#android-developer-verification-announced-partly-in-force) |
| Do we shrink the APK by compressing its native libraries and dropping the Intel (`x86`, `x86_64`) versions? | Open | Recommended: yes, which takes the universal APK from 73.8 MB to 20.3 MB. The cost is about 6 MB more storage on installs from Google Play, and no Intel tablets. Alternative: compress only, for 33.0 MB. | 2026-12-22 | [App sharing, Measurements](research/research-app-sharing.md#61-how-big-a-universal-apk-of-this-app-is-measured) |
| When this app replaces the existing Bloom Reader on Google Play, is it published as one APK or as an App Bundle? | Open | The report recommends neither. One APK makes Share work everywhere, but every download is larger. An App Bundle keeps downloads small, but Share then needs the kept copy. Can wait until the replacement. | 2026-12-22 | [App sharing, Recommendations](research/research-app-sharing.md#5-recommendations) |
| Which store page does the share link give while this app is "BR Preview"? | Open | Today it gives the existing Bloom Reader's page, on purpose. The report recommends neither choice. Alternative: this app's own page, once it has one. | 2026-12-22 | [App sharing, Decisions to confirm](research/research-app-sharing.md#decisions-to-confirm-andrew) |
| Do we ask Google how developer verification treats a phone that is offline? | Open | The report only raises it: Google's public pages do not say, and the answer decides how much offline sharing survives 2027. Alternative: find out by testing on a phone. | 2026-12-22 | [App sharing, 6.3](research/research-app-sharing.md#63-developer-verification-on-a-phone-that-is-offline-partly-settled) |
| Who lends two real Android phones for the sharing tests? | Open | Recommended: run the two-phone tests before release. They show whether a shared APK installs offline, and what Files by Google and Quick Share send for an app from Google Play. Also waits on finding the phones. | 2026-12-22 | [App sharing, 6.4](research/research-app-sharing.md#64-what-files-by-google-and-quick-share-send-for-a-split-app-not-settled) |

## Over-the-air updates

An over-the-air update replaces the app's JavaScript without a store release. Except for the check at launch, each row waits on Andrew going through the report's questions.

| Question | Status | Decision or recommendation | Date | Source |
|---|---|---|---|---|
| Does the app ask Expo for an update each time it starts? | Decided | No: `checkAutomatically` is `"NEVER"`. `expo-updates` stays enabled, because release builds get their assets through it. Built in [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75). | 2026-12-22 | [Over-the-air updates, decision 2](research/research-ota-updates.md#decisions-to-confirm) |
| Do the first store releases ship with over-the-air updates? | Open | Recommended: no; look again once this app has replaced the existing Bloom Reader and reports its crashes. Alternative: set them up before release. | 2026-12-22 | [Over-the-air updates, Recommendation](research/research-ota-updates.md#6-recommendation) |
| Does the runtime version become a fingerprint of the native code? | Open | Recommended: yes, now, so that a later update cannot reach a build with different native code. Alternative: keep today's policy, the app's version, which is `0.1.0` in every build. | 2026-12-22 | [Over-the-air updates, Runtime versions](research/research-ota-updates.md#runtime-versions-and-fingerprinting) |
| If over-the-air updates come later, where do they start? | Open | Recommended: alpha only, on Expo's free plan; later on release, only for fixes and bloom-player updates. Alternative: every channel at once. Can wait until updates are wanted. | 2026-12-22 | [Over-the-air updates, Recommendation](research/research-ota-updates.md#6-recommendation) |
| Who signs and serves updates for beta and release? | Open | The choice is Expo's Production plan, at least $199 a month, or a server of our own. The report finds Expo the better fit unless its price is a problem. Can wait until updates are wanted. | 2026-12-22 | [Over-the-air updates, Cost](research/research-ota-updates.md#4-cost) |
| How does an over-the-air update show in analytics? | Open | The choice is an "Application Updated" event with the update's id, or the id as a property of every event. The report wants the id in the context of every event in any case. Can wait until updates are wanted. | 2026-12-22 | [Over-the-air updates, Risks](research/research-ota-updates.md#3-risks) |
| Who may publish an over-the-air update? | Open | The report gives no recommendation. It warns that access to the publishing workflow is access to every phone. Can wait until updates are wanted. | 2026-12-22 | [Over-the-air updates, decision 7](research/research-ota-updates.md#decisions-to-confirm) |

## Analytics

Whether iOS sends analytics, and to which sources, is under "iOS"; how desktop reading is counted is under "Electron". Each open row waits on Andrew going through the report's questions.

| Question | Status | Decision or recommendation | Date | Source |
|---|---|---|---|---|
| Does each event carry the Stats ID where partners' reports read it? | Decided | Yes, in `context.traits.userId`, as the existing Bloom Reader's events do. Built in [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75). | 2026-12-22 | [Analytics, issue 1](research/research-analytics.md#2-issues) |
| Where do events wait while the phone is offline? | Decided | In a file, because 1000 events may be too large for one AsyncStorage value. Built in [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75). | 2026-12-22 | [Analytics, issue 4](research/research-analytics.md#2-issues) |
| Do alpha builds' downloads count in Bloom Library's production statistics? | Decided | Andrew asked for a fix if the fault was this app's, and it is not: Bloom Library chooses its analytics source by its own address, and the existing Bloom Reader's alpha builds behave the same. For beta and release, see the production site under "Deferred". | 2026-12-22 | [Analytics, issue 5](research/research-analytics.md#2-issues) |
| Where do preview builds send their events until this app replaces the existing Bloom Reader? | Open | Recommended: all to the test source. Today `beta` builds send to the beta source and `release` builds to the production source, and both count in the published statistics. Alternatives: take the beta source out of the statistics, or accept testers' reading in them. | 2026-12-22 | [Analytics, decision 1](research/research-analytics.md#decisions-to-confirm) |
| When this app replaces the existing Bloom Reader on a phone, does it take over that app's analytics state? | Open | Recommended: yes, its anonymous id, build number, Stats ID and pending reading report, so that no reader counts twice. Whether to send its unsent events too is a separate, larger choice. Alternative: start afresh, and count each such reader twice for a time. | 2026-12-22 | [Analytics, decision 2](research/research-analytics.md#decisions-to-confirm) |
| Do events carry the device id, the network and the carrier, as the existing Bloom Reader's do? | Open | Recommended: no, because no report reads them, and Google Play's policy restricts such device ids. Alternative: add the network and carrier if a report needs them. | 2026-12-22 | [Analytics, decision 3](research/research-analytics.md#decisions-to-confirm) |
| Do events keep naming Segment's library, `analytics-android` 4.11.3, as their sender? | Open | Recommended: yes, as in the existing Bloom Reader, with the reason written down. Alternative: this app's own name. No report reads the field. | 2026-12-22 | [Analytics, decision 5](research/research-analytics.md#decisions-to-confirm) |
| Do we accept the extra "Application Opened" and "Application Backgrounded" events that system dialogs cause? | Open | Recommended: yes. Alternative: native code that matches Segment's library exactly. | 2026-12-22 | [Analytics, decision 6](research/research-analytics.md#decisions-to-confirm) |

## Architecture and tooling

| Question | Status | Decision or recommendation | Date | Source |
|---|---|---|---|---|
| Is the Android native code written in Java or in Kotlin? | Open | It stays in Kotlin until Andrew decides. Alternative: Java, in which the existing Bloom Reader is written. Waits on Andrew. | 2026-12-22 | No report |
| Does react-native-zip-archive replace our Kotlin code that reads single files from a book's zip? | Open | To be tried later. It works on both platforms, so it could also spare iOS from unzipping whole books. However, it writes a temporary file for each read, and cannot check a zip without unpacking it. Alternative: keep the Kotlin code. Waits on that trial. | 2026-12-22 | [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76) |
| How is a book read on iOS, and from an SD card, without unzipping all of it? | Open | Today such a book is unzipped to be read, so iOS unzips a downloaded book twice. Choices: native code for iOS, or react-native-zip-archive. Waits on the iOS work and on the trial of that library. | 2026-12-22 | [PR 76](https://github.com/BloomBooks/BloomReader-Lite/pull/76) |
| Do downloads and arriving books share one way of telling the book list that something waits? | Open | Recommended in PR 75: yes, one shared helper, as a small follow-up. Alternative: keep the two similar copies. Waits on Andrew. | 2026-12-22 | [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75) |
| Does the analytics queue skip a write to its file when a newer one waits? | Open | Recommended in PR 75: yes, because closing a book writes the whole file several times. Alternative: leave it; the cost was not measured on a slow phone. Waits on Andrew. | 2026-12-22 | [PR 75](https://github.com/BloomBooks/BloomReader-Lite/pull/75) |
| Do the smaller choices that agents made in merged PRs stand? | Open | Recommended: keep them as they were built. PRs [70](https://github.com/BloomBooks/BloomReader-Lite/pull/70), [72](https://github.com/BloomBooks/BloomReader-Lite/pull/72), [75](https://github.com/BloomBooks/BloomReader-Lite/pull/75) and [76](https://github.com/BloomBooks/BloomReader-Lite/pull/76) each list theirs, with the alternatives, under "Decisions to confirm". The ones that most need an answer have rows of their own in this file. Waits on Andrew. | 2026-12-22 | The four PRs |

## Deferred

| Question | Status | What is put off, and until when | Date | Source |
|---|---|---|---|---|
| Right-to-left layout for Dari and Pashto | Deferred | Until before release. MUI does not mirror its components without extra setup. | 2026-12-22 | [android.md, Localization](targets/android.md#localization-through-crowdin) |
| Translations of the app's name | Deferred | Until before release, together with the change of name from "BR Preview" to "Bloom Reader". | 2026-12-22 | [android.md, Release](targets/android.md#release) |
| This app's own Release Notes | Deferred | Until before release. The dialog shows the existing Bloom Reader's history until then. | 2026-12-22 | [android.md, Navigation drawer](targets/android.md#navigation-drawer) |
| Moving the books that the existing Bloom Reader holds on a phone into this app | Deferred | Until this app is about to replace it, and not before the missing features are built. | 2026-12-21 | [Android reference, Decisions needed](android-reference/README.md#decisions-needed) |
| Moving the download, import, sharing, collection and analytics flows to `packages/shared` | Deferred | Until work on the Electron backend starts. | 2026-12-22 | [Electron plan, What moves first](research/plan-electron.md#what-moves-to-packagesshared-first) |
| Bloom Library's production site in beta and release builds | Deferred | Until before release. Every build opens alpha.bloomlibrary.org until then, so no download made in the app counts in Bloom Library's production statistics. | 2026-12-22 | [android.md, Before release](targets/android.md#before-release) |
| Automatic iOS alpha builds | Deferred | No date is set. Only beta and release build iOS automatically, while the team iterates quickly. | 2026-12-22 | [ios.md, Later](targets/ios.md#later) |
| Crash reports through Sentry | Deferred | No date is set. The over-the-air report wants crash reports in place before any over-the-air update. | 2026-12-22 | [android.md, Later](targets/android.md#later) |
