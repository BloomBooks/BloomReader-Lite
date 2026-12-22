# Analytics: this app against the existing Bloom Reader (BL-17544)

Research only. This report compares what this app's Android build sends to Segment with what the existing Bloom Reader
sends, says which differences change the numbers that Bloom's dashboards and Bloom Library's reading stats show, and
lists what to match, what to keep and what needs a decision.

## What was read

| Source | Version read |
| --- | --- |
| The existing Bloom Reader (`BloomBooks/BloomReader`) | `origin/master` at `bd7c113`. Analytics code: `BloomReaderApplication.java`, `ReportAnalyticsTask.java`, `EnsureStatsSentAsyncTask.java`, `ReaderActivity.java`, `MainActivity.java`, `BaseActivity.java`, `DownloadsView.java`, `Settings.java`, `app/build.gradle` |
| Segment's analytics-android, which the existing Bloom Reader uses | Tag `4.11.3` on GitHub: `Analytics.java`, `AnalyticsContext.java`, `AnalyticsActivityLifecycleCallbacks.java`, `SegmentIntegration.java`, `GetDeviceIdTask.java`, `Traits.java`, `BasePayload.java` |
| This app | `master` at `858eddd`, PR 71 (https://github.com/BloomBooks/BloomReader-Lite/pull/71, branch `BL-17544-bg-downloads` at `4cd495a`), and the local branch `BL-17544-followup-70` at `dd1de8d`, which contains PR 71. Analytics code: `packages/mobile/src/analytics/*`, `packages/shared/src/analytics/readingReport.ts`, `packages/mobile/src/storage/downloads.ts`, `packages/web/src/components/BookList/BookList.tsx` |
| bloom-player (`BloomBooks/bloom-player`) | `origin/master`: `bloomPlayerAnalytics.tsx`, `externalContext.ts`, `bloom-player-core.tsx` |
| The stats database's schema (`BloomBooks/analytics-postgreSQL`) | `origin/master`: the `bloomreader`, `bloomreaderbeta`, `common` and `public` schemas, and `bloomsegment.schema.backup` |
| Bloom Library's reading stats | `BloomBooks/BloomLibrary2` `origin/master` (`BookStats.tsx`, `LibraryQueries.ts`, `Analytics.tsx`, `AppHostedDownloadButton.tsx`) and `bloom-azure-functions` `stats/events.ts` |
| The quarterly LangTech metrics (`BloomBooks/bloom-analytics-collector`) | `HEAD` at `4278ed1`: `src/metrics.ts`, `src/sources/mixpanelExport.ts`, `config/mixpanel-projects.json` |

No analytics service (Segment, Mixpanel, the database) was queried. Where a statement depends on how Segment or Mixpanel
treat a field, it says so. No emulator was started; nothing here was checked on a device.

## Who reads what

The fields that matter are the ones that something downstream reads. Three consumers read Bloom Reader's events.

**The stats database (`bloomsegment`).** Segment loads each source into a Postgres schema: the existing Bloom Reader's
production source into `bloomreader`, the beta source into `bloomreaderbeta` and the test source into
`bloomreadertest`. Each event name becomes a table (`pages_read`, `book_or_shelf_opened`, `comprehension`,
`request_gps`, `download_book`, `application_opened`, ...), and each property and context field becomes a column in
snake case (`context.traits.userId` becomes `context_traits_user_id`). The views that matter:

- `bloomreader.v_pages_read_raw` unions `bloomreader.pages_read` (as channel `release`) with
  `bloomreaderbeta.pages_read` (as channel `beta`). So **events in the beta source count as Bloom Reader reading**, as
  much as events in the production source do. `v_book_or_shelf_opened_raw`, `v_comprehension_raw` and
  `v_request_gps_raw` do the same.
- `bloomreader.v_pages_read` reads `timestamp`, `context_timezone` (it computes `time_local` and `date_local` with
  `timestamp AT TIME ZONE context_timezone`), `anonymous_id`, `context_device_id` (as `device_unique_id`),
  `context_traits_user_id` (as `device_project_hardware_code`, commented "comes from deviceId.json"),
  `context_major_minor` (as `bloom_reader_version`), `latitude`, `longitude`, `location_source`, `location_age_days`,
  and the Bloom Player properties (`title`, `book_instance_id`, `branding_project_name`, `content_lang`, `audio_pages`,
  `non_audio_pages`, `video_pages`, `total_numbered_pages`, `last_numbered_page_read`, `features`, `bookshelves`,
  `distribution_source`, `host`, `read_duration` (a text column), `audio_duration`, `video_duration`). Insert triggers
  turn `latitude`/`longitude` into `city_center_id` and `context_ip` into `location_uid` and a country.
- `common.mv_pages_read` unions `bloomreader.v_pages_read` (as source `bloomreader`) with Bloom Library's own
  `bloomlibrary_org.v_pages_read` (as source `bloomlibrary`). Partners read slices of it: `v_pages_read_covicef`,
  `v_pages_read_yrt`, `v_pages_read_rise` and others, granted to roles such as `bloomreader_inclusiv`. Those slices
  select every column, so the `device_project_hardware_code` that a `deviceId.json` gives reaches the partners there.
- `bloomreader.v_pages_read_by_user` and `v_books_finished_by_user` group by `anonymous_id`.
- No view reads `bloomreader.download_book`, `application_installed`, `application_updated`, `install_attributed` or
  `check_for_sending_events`. The application tables only have location triggers.

**Bloom Library's reading stats.** Bloom Library's stats pages and a book's stats tab call
`https://api.bloomlibrary.org/v1/stats/reading/...`, which `bloom-azure-functions` (`stats/events.ts`) answers with
`common.get_reading_overview`, `common.get_reading_perbook_events` and `common.get_reading_locations`. These read
`common.mv_pages_read` and `common.mv_comprehension`. `process_reading_overview` counts **users by
`COUNT(DISTINCT anonymous_id)`** (a comment there says that the device id stopped being usable in August 2022, BL-11380),
filters by `date_local`, and reports `userBloomReaderCount` and `readsBloomReaderCount` from source `bloomreader`.
`process_reading_locations` uses the GPS city (`city_center_id`) before the IP's country. Downloads in these stats
(`bloompubDownloads`) come only from **Bloom Library's** own "Download Book" events (`bloomlibrary_org.download_book`,
via `common.mv_download_book`), which the Bloom Library page sends when its download button is pressed inside the
reader app. The reader app's own "Download Book" is counted nowhere in the database.

**The quarterly LangTech metrics.** `bloom-analytics-collector` reads Mixpanel project "bloomReaderRelease" (presumably
fed from the production Segment source; this was not checked). It counts active users and monthly active users by
Mixpanel's `distinct_id`, over **every event**, so a lifecycle event alone makes a user active. It counts countries by
`mp_country_code`, which Mixpanel derives from the IP, and languages by the `contentLang` property. Bloom Reader's
installs come from the Play Console, not from analytics.

## 1. Event by event and field by field

"Reports" in the last column names the consumers above that a difference reaches.

### Events

| Event | The existing Bloom Reader | This app (master + PR 71 + `BL-17544-followup-70`) | Same? | Effect on reports |
| --- | --- | --- | --- | --- |
| `Application Installed` | Segment's library, on the first `onCreate` of the process when its preferences (`analytics-android-<write key>`) hold no build; `{version, build}` | On the first start, when AsyncStorage holds no last run; `{version, build}` | Same for a new install | Not read by any view or by the collector. At cutover (see issue 3) every upgrading phone sends it again |
| `Application Updated` | When the build number (versionCode) changes; `{version, build, previous_version, previous_build}` | When the version **or** the build changes; same properties | Nearly | None; a recorded deliberate difference |
| `Application Opened` | When the process comes to the foreground (`ProcessLifecycleOwner.onStart`): first `{version, build, from_background: false}`, then `{from_background: true}` | At each JavaScript start, once the Stats ID is set up, `{from_background: false, version, build}`; then on React Native's AppState `background` → `active`, `{from_background: true}` | Mostly | React Native's Android AppState turns `background` on the activity's `onPause`, so a permission dialog or another app's dialog over this app sends `Application Backgrounded` and `Application Opened` where the library sends nothing. More events, not more users |
| `Application Backgrounded` | When the last activity stops (`onStop`), `{}` | On AppState `background`, `{}` | Mostly | As above |
| `Install Attributed` | On the very first run (no `LAST_RUN_BUILD_CODE`), `{provider: "getInstallerPackageName", installer}` plus location | Same properties plus location, when AsyncStorage holds no last run | Same | Not read by any view. Re-sent at cutover (issue 3) |
| `Download Book` | When a downloaded book is copied into the books folder, `{bookInstanceId, title, originalTitle, brandingProjectName, publisher, originalPublisher, bookDbId, lang, downloadSourceUrl}` plus location | Same properties plus location, once the book is in the collection; with PR 71 a download that finished while the app was away is reported at the next start, with that start's location and time | Same | `bloomreader.download_book` is read by no view; Bloom Library's per-book downloads come from Bloom Library's own event (issue 5) |
| `requestGps` | When the "turn on location" alert closes, `{granted}`, without location | Same | Same | Read by `v_request_gps_raw` |
| `Check For Sending Events` | Sent by the drawer's stats check only when the flush count has not moved after 3 seconds and the queue might already be empty | Sent at every drawer opening when the queue is empty | Different | More events in the production source; no users added. Read by nothing |
| Bloom Player's `sendAnalytics` events (`BookOrShelf opened`, `comprehension`, activity events such as `drag-game` and `simple-dom-choice`) | Forwarded as they arrive, properties as Bloom Player sends them, plus location | Same | Same | `book_or_shelf_opened` and `comprehension` feed `v_book_or_shelf_opened`, `mv_comprehension` and Bloom Library's stats |
| `Pages Read` (Bloom Player's `updateBookProgressReport`) | The last report is sent when the reader screen is destroyed, with `readDuration` as whole seconds in text, measured by the app with time in the background left out. The report is saved on each update; one whose book never closed is sent at the next start of the main screen, with the `readDuration` of its last update | Same, with `readDuration` as text. The saved report is also rewritten when the app goes to the background, so a report sent at the next start carries the reading time up to that moment | Nearly | A session that ends because Android stopped the app reports a slightly longer `read_duration` than the existing Bloom Reader would (up to the time since the last page turn). Small |
| `identify` | `identify("<project>-<device>")` at each start when there is a Stats ID; its traits hold `anonymousId` and `userId` | Same user id at each start; traits `{}` | Different | See `context.traits` below |
| `group` | `group("<project>")`; carries `userId` | Same | Same | — |
| Screen views | Turned off in August 2020 | None | Same | — |

### Context and message fields

| Field (warehouse column) | The existing Bloom Reader | This app | Same? | Effect on reports |
| --- | --- | --- | --- | --- |
| `anonymousId` (`anonymous_id`) | Random UUID kept in the library's traits, per write key, until the app's data is cleared | Random UUID in AsyncStorage, one for all sources | Same for a new install | **The user count of Bloom Library's stats and of the LangTech metrics.** Changes at cutover (issue 3) |
| `userId` (`user_id`) | `<project>-<device>` on every message once identified | Same, but only on messages made after the Stats ID's set-up finished in this run | Nearly | Events made before the set-up (a `Download Book` from PR 71's resume, an early background) lack it. Read by no view |
| `context.traits.userId` (`context_traits_user_id`) | Present on every event once identified | **Missing** | **Different** | **Breaks** `device_project_hardware_code` in `v_pages_read`, which partner views pass on (issue 1) |
| `context.traits.anonymousId` (`context_traits_anonymous_id`) | Present | Missing | Different | Read by no view |
| `context.device.id` (`context_device_id`) | SHA-256 of the Widevine DRM id, cached; a random UUID if that fails within 2 s | Missing | Different (set aside) | Exposed as `device_unique_id` in the raw views; not used by Bloom Library's stats since BL-11380 |
| `context.device.manufacturer`, `.model` | `Build.MANUFACTURER`, `Build.MODEL` | React Native's `Platform.constants` (the same values) | Same | Read by `v_book_or_shelf_opened_raw` |
| `context.device.name` | `Build.DEVICE` | Missing | Different | Read by no view |
| `context.device.type` | `android` | `android` | Same | — |
| `context.network.wifi`, `.cellular`, `.bluetooth`, `.carrier` | Present (carrier from the telephony manager) | Missing | Different (set aside) | Read by no view. Mixpanel shows carrier and Wi-Fi as properties; the collector does not read them |
| `context.app.name` | The app's label, "Bloom Reader" | Expo's name, "BR Preview" (plus a channel suffix) | Different | Read by no view |
| `context.app.version`, `.build` | versionName, versionCode | The app's version, and versionCode from the native module (empty if the module is missing) | Same | `context_app_build` is a `bigint` column; an empty string would not load as a number |
| `context.app.namespace` | `org.sil.bloom.reader` | `org.sil.bloom.reader.preview` (plus a channel suffix) | Different | **The only field that tells the two apps apart.** No view filters on it |
| `context.library` | `{analytics-android, 4.11.3}` | `{analytics-android, 4.11.3}` (deliberately the existing Bloom Reader's) | Same by design | Read by no view. `docs/android-reference/README.md` still says `bloom-reader-lite` (issue 9) |
| `context.os` | `{Android, Build.VERSION.RELEASE}` | `{Android, Platform.constants.Release}` | Same | — |
| `context.screen` | `displayMetrics` width, height, density | `Dimensions.get("screen")` times scale | Nearly | The library's height can leave out the navigation bar; read by no view |
| `context.locale` | `language-COUNTRY` from `Locale.getDefault()` | `Intl.DateTimeFormat().resolvedOptions().locale` | Probably the same form; not checked on a device | Read by no view |
| `context.timezone` (`context_timezone`) | `TimeZone.getDefault().getID()`, or `undefined` | `Intl.DateTimeFormat().resolvedOptions().timeZone` | Same if Hermes returns the IANA id; **not checked on a device** | **Required**: `v_pages_read` computes `date_local` from it, and Bloom Library's stats filter on `date_local` (issue 6) |
| `context.userAgent` | `http.agent` | Missing | Different | Read by no view |
| `context.instanceId` | Random per process (telemetry) | Missing | Different | — |
| `context.majorMinor` (`context_major_minor`) | `3.4` from versionName | Same rule from the app's version (`0.1` today) | Same rule | `bloom_reader_version` in the views. Values from this app look like old Bloom Reader versions (issue 2) |
| `context.ip` (`context_ip`) | Set by Segment from the request, through the same Cloudflare proxy | Same proxy and path, `analytics.bloomlibrary.org/v1/import` | Same | Country and `location_uid` |
| `context` captured when | When the event is made | When the batch is sent, except the app version and build, which are kept per event | Different | An event queued while offline takes the time zone, locale, OS version and screen of the run that sends it. With a changed time zone this moves `date_local` (issue 7) |
| `channel` (message field) | `mobile` | Missing | Different | Read by no view |
| `messageId`, `timestamp`, `sentAt`, `integrations` | UUID, ISO time, ISO time, `{}` | The same | Same | — |
| Authorization | `writeKey` in the body | HTTP Basic with the write key | Equivalent | — |
| Location properties (`latitude`, `longitude`, `locationSource`, `locationAgeDays`, `locationAccuracy`, and `gps_`/`network_`/`passive_` versions) | On `Install Attributed`, `Download Book` and Bloom Player's events; `denied` without permission, `failed` without a fix | Same rules (`location.ts`) | Same | GPS city in Bloom Library's locations. The hourly fix comes from Google Play services rather than Android's location manager, so phones without Play services keep older last-known locations |

### Sending and queueing

| Behaviour | The existing Bloom Reader (analytics-android 4.11.3) | This app | Same? |
| --- | --- | --- | --- |
| Sources | Debug and alpha: test. Production flavor: production. A `beta` flavor would use the beta source, but the flavor is commented out, so nothing of the existing Bloom Reader uses the beta source now | Development bundles and every channel but `beta` and `release`: test. `beta`: **beta source**. `release`: **production source** | Different in effect (issue 2) |
| `UseTestAnalytics` file, "Using Test Analytics" toast | Yes | Yes | Same |
| Firebase Test Lab | Opted out (`optOut(true)`) | Nothing sent | Same |
| Queue | Disk queue file per write key, at most 1000, drops the oldest | One AsyncStorage key per queue (production or test), at most 1000, drops the oldest | Same limit; different storage (issue 4) |
| When it sends | 20 events or 30 seconds | 20 events or 30 seconds | Same |
| Batch | Up to 475 KB per request; an event over 32 KB is dropped when queued | Up to 100 events per request, no size check | Different (issue 8) |
| Offline | Does not try while not connected | Tries, fails, tries again 30 s later | Harmless |
| Refusals | 4xx except 429 drops the batch (408 is dropped); 429 and 5xx keep it | 4xx except 408 and 429 drops the batch; 408, 429, 5xx and network errors keep it | Ours keeps more |
| iOS | No iOS app | No analytics at all (`startAnalytics` returns on iOS); the Stats ID lines are hidden | — (issue 10) |

## 2. Issues

Ordered by how much they change the numbers.

**1. The Stats ID does not reach partners' reports.** On the existing Bloom Reader, the library puts the user id in
`context.traits.userId` on every event, so `bloomreader.pages_read.context_traits_user_id` holds `<project>-<device>` and
`v_pages_read` passes it on as `device_project_hardware_code`, which the partner slices of `mv_pages_read` include. On
this app, `context` has no `traits`, so that column is empty for every event, and a project that put `deviceId.json` on
its phones loses its per-device breakdown. The top-level `userId` is sent, but no view reads `user_id`. The fix is
small: put `traits: { anonymousId, userId }` in each event's context (and in the identify call's traits), as the
library does.

**2. Preview builds count as Bloom Reader in production stats.** `writeKeyFor` sends a `release` build to the
production source and a `beta` build to the beta source. Both reach `common.mv_pages_read` as source `bloomreader`,
because `v_pages_read_raw` unions the beta schema in; so reading in "BR Preview" counts in Bloom Library's reading stats
and in the partner slices, and production-source events count as active users in the LangTech metrics. Nothing
downstream filters on `context_app_namespace`, which is the only field that tells this app apart. Its
`context_major_minor` (`0.1`) also reads as an old Bloom Reader version in `bloom_reader_version`. This is fine after
cutover, when this app is Bloom Reader; before it, tester traffic is mixed into the published numbers. The existing
Bloom Reader itself sends nothing to the beta source any more (its `beta` flavor is commented out), so the beta
source is free for this app if it is kept out of `v_pages_read_raw`, or if this app uses the test source until cutover.

**3. Cutover would double-count every upgrading user and lose their unsent events.** When this app replaces the
existing Bloom Reader under `org.sil.bloom.reader`, it reads none of the existing Bloom Reader's stored analytics
state. The consequences, each from data that sits in the app's own storage on the phone:

- **New `anonymousId`.** The existing id is in the library's `SharedPreferences` `analytics-android-<write key>`, key
  `traits-<write key>`, a JSON object with `anonymousId`. This app makes a new UUID, so each upgrading phone becomes
  a new user in `COUNT(DISTINCT anonymous_id)` (Bloom Library's stats) and in Mixpanel's `distinct_id` (the LangTech
  active users and MAU). For any period that spans the update, each such reader counts twice.
- **"Application Installed" and "Install Attributed" again**, because the library's `build` preference and the existing
  Bloom Reader's `LAST_RUN_BUILD_CODE` are not read. No report reads these today, but anyone counting installs from
  Segment would see a spike.
- **Unsent events lost.** The library's queue file (`app_segment-disk-queue/<write key>`, Square's `QueueFile` format)
  holds up to 1000 events that a phone that is rarely online has not sent, mostly `Pages Read`. This app never sends
  them. For offline deployments this could be weeks of reading.
- **The Stats ID can be lost.** The existing Bloom Reader keeps it in its preferences (`analyticsDeviceGroup`,
  `analyticsDeviceId`). This app reads `deviceId.json` again, which works only while the file is still in the `Bloom`
  folder and the app is granted that folder; a Stats ID typed into the drawer's dialog has no file and is lost.
- **One pending `Pages Read` lost**, the existing Bloom Reader's `pendingProgressReport` preference.

**4. A long offline queue may not survive in AsyncStorage.** The whole queue is one JSON value under one AsyncStorage
key, rewritten on every event. AsyncStorage 2.2.0 on Android keeps values in SQLite, which by default holds 6 MB in
total for the whole app (shared with the stored collection and the page data), and Android's cursor window limits one
value that is read back to about 2 MB. A `Pages Read` with the location properties is roughly 1–2 KB as queued (an
estimate, not measured), so a full queue of 1000 is near that limit. If the read fails, `eventQueue.read` warns and
starts from an empty list, and the next `add` saves that list over the stored one, so the waiting events are gone.
The existing Bloom Reader's disk queue file has no such limit. This needs a measurement on a device with a full queue.

**5. Bloom Library's own download counts miss this app's downloads.** On the existing Bloom Reader, release builds open
`https://bloomlibrary.org/app-hosted-v1/langs`; this app opens `https://alpha.bloomlibrary.org/app-hosted-v1/langs` in
every build (`BookList.tsx`). Bloom Library sends its analytics to its production source only on `bloomlibrary.org`
(and `next.`/`embed.`), and to its development source elsewhere, so the "Download Book" events that Bloom Library's page
sends when its button is pressed inside this app go to the development source, and `bloompubDownloads` in Bloom
Library's book stats does not count them. `PLAN.md` already lists switching beta and release to the production site;
it has to happen before release.

**6. The time zone must come through, or the readings drop out of Bloom Library's stats.** `v_pages_read` computes
`date_local` from `context_timezone`, and every Bloom Library stats function filters by `date_local`. If Hermes's
`Intl` on Android returns no IANA time zone (or `undefined`), these events would have no local date and would be left
out of every date-bounded stats query. Hermes on Android implements `Intl` through Java and is expected to return the
device's zone, but this was not checked; one captured event from a device settles it.

**7. Queued events take the sending run's context.** `segmentBatch` builds each message's context when the batch is
sent, keeping only the version and build of the run that made the event. The library keeps the whole context of the
moment the event was made. A phone that changed its time zone (travel) or had an OS update while offline reports
events with the later values, which can move an event's `date_local` by a day. Small, but cheap to fix by storing the
context, or at least the time zone and locale, with each event.

**8. One oversized event can drop a whole batch.** Segment's API refuses a call over 32 KB and a request over 500 KB
(the library enforces 32 KB per event and 475 KB per batch). This app sends up to 100 events per request with no size
check and drops the whole batch on a 400. A normal batch is well below 500 KB, but a single event with a very large
property (Bloom Player's `features` or `bookshelves` on an unusual book, a long title list) would take 99 good events
with it, and the queue would never get past such an event if Segment answered with a code that keeps it. Matching the
library's limits closes this.

**9. Documentation disagrees with the code.** `docs/android-reference/README.md`, "Deliberate differences", says the
context's `library.name` is `bloom-reader-lite`; since commit `61e07bf` the code sends `analytics-android` `4.11.3`.

**10. iOS sends nothing.** Reading on iOS does not reach Bloom Library's stats, Bloom Reader's user counts or partner
reports. This is recorded as open in `PLAN.md` ("Analytics on iOS, desktop and web"). If iOS ever uses the same
Segment sources, `context.os.name` and `context.device.type` will tell its events apart, and App Store privacy labels
will need to declare precise location linked to the Stats ID.

**11. Smaller differences, none of which changes a report.**

- `Application Opened`/`Application Backgrounded` pairs on dialogs (see the events table). Events, not users.
- `Check For Sending Events` at every drawer opening with an empty queue, where the existing Bloom Reader sends it only
  when its check cannot tell otherwise. Segment bills mainly by monthly tracked users, so this costs little.
- Events made before the Stats ID's set-up finishes lack `userId` (the library keeps the user across runs).
- A reading report can be sent twice if the app stops between the queue saving it and the pending report being
  removed; the existing Bloom Reader has the same window.
- `Application Updated` on a version change with the same build (recorded deliberate difference).

**Privacy.** The location properties, `Install Attributed`'s installer and the Stats ID are what the existing Bloom
Reader sends, with the same permission request, so this app adds no new personal data on Android. It sends less: no
hardware-derived device id, no carrier and no user agent. The existing Bloom Reader's device id is a hash of the
Widevine DRM id, a persistent hardware-tied identifier of the kind that Google Play's policy restricts; that policy is
why Bloom's stats stopped using it in August 2022 (BL-11380). The Play data safety form of the new package must still
declare precise location and the device-linked Stats ID. The write keys sit in source as they do in the existing Bloom
Reader; Segment write keys only allow sending.

## 3. Gaps

**What the existing Bloom Reader sends that this app does not:**

- `context.traits` (`userId`, `anonymousId`), which partner reports need (issue 1).
- `context.device.id`, `context.device.name`, `context.network` (Wi-Fi, cellular, Bluetooth, carrier),
  `context.userAgent`, `context.instanceId`, and the message field `channel: "mobile"`. No view or report reads these,
  except the raw `device_unique_id`, which Bloom Library's stats stopped using.
- Continuity across the upgrade: the same `anonymousId`, the Stats ID kept in preferences, and the unsent queue
  (issue 3).
- Anything at all from iOS (issue 10).

**What this app sends that the existing Bloom Reader does not:**

- Events in the **beta** source (from `beta` builds), which the existing Bloom Reader no longer uses, and which the
  views count as Bloom Reader (issue 2).
- `Application Opened`/`Backgrounded` around dialogs, and more `Check For Sending Events`.
- `context.app.namespace` `org.sil.bloom.reader.preview`, and `context.app.name` "BR Preview": the marks of this app.
- A `Pages Read` sent after Android stopped the app carries the reading time up to the moment the app went to the
  background, where the existing Bloom Reader's stops at the last page turn.

## 4. Recommendations

Sized to what the existing Bloom Reader does; nothing here adds tracking that it lacks.

**Match (small changes, no decision needed):**

1. Put `traits: { anonymousId, userId }` (userId only when there is one) in every message's context, and the same in the
   identify call's traits (issue 1).
2. Store the context (at least the time zone, locale and OS version) with each queued event, as the library does
   (issue 7).
3. Cap each request at 475 KB and drop a single event over 32 KB when it is queued, as the library does (issue 8).
4. Keep the Stats ID's user across runs, so that events made before the set-up name it too (store it with the
   Stats ID and read it as the client starts).
5. Correct the README's `library.name` line (issue 9).
6. Check one real event from an Android device: `context.timezone`, `context.locale`, `context.app.build` as a number
   (issue 6). Segment's debugger for the test source shows it.
7. Measure the queue's size on a device with 1000 waiting `Pages Read` events, and if it is near AsyncStorage's limits,
   keep the queue in a file through expo-file-system instead of one AsyncStorage value (issue 4).
8. Switch beta and release builds to `https://bloomlibrary.org/app-hosted-v1/langs` before release (issue 5; already
   in `PLAN.md`).

**Keep (this app's behaviour is as good or better):**

- The hand-written client and queue (the README's reasons stand: Segment's React Native library gives up on events
  after at most 7 days).
- Retrying on 408.
- No hardware device id, no carrier, no user agent: nothing downstream reads them, and the device id is what Play's
  policy pushed Bloom away from.
- Saving the reading time when the app goes to the background.

**Needs a decision:** see below.

## Decisions to confirm

For Andrew. Each names the recommendation first.

1. **Where should preview builds send before cutover?** Recommendation: send every BR Preview build to the test source
   until this app replaces the existing Bloom Reader, then switch `release` to the production source. The other
   choices are to keep `beta` → beta source but take `bloomreaderbeta` out of `v_pages_read_raw` (a change in
   `analytics-postgreSQL`), or to accept tester reading in the published numbers. (Issue 2.)
2. **Carry the existing Bloom Reader's analytics state across the upgrade?** Recommendation: yes, in a native step on
   the first start after the upgrade, read the library's `anonymousId` and `build`, the existing Bloom Reader's Stats
   ID and `LAST_RUN_BUILD_CODE`, and its pending progress report, so that users are not counted twice and no install is
   reported again. Sending the old disk queue's unsent events is a separate, larger choice: reading Square's
   `QueueFile` format is feasible but is code that runs once per phone; recommend doing it if partners with offline
   phones matter for the cutover quarter, otherwise accept the loss and say so in the release notes for partners.
   (Issue 3.)
3. **Device context (device id, network, carrier), which was set aside.** Recommendation: leave out the device id for
   good (privacy, Play policy, and Bloom's stats no longer use it), and leave out network and carrier unless someone
   names a report that uses them; nothing in the stats database or the collector does. Adding network and carrier is
   cheap if wanted (a few fields from the existing native module).
4. **iOS analytics: which source, and when?** Recommendation: decide with the cutover plan; the smallest step is to use
   the same sources as Android, so that iOS readers count in Bloom Library's stats, with App Store privacy labels to
   match. (Issue 10.)
5. **Keep naming the library `analytics-android 4.11.3`?** It matches the existing Bloom Reader, and nothing reads the
   field, but it misdescribes the sender in Segment's debugger. Recommendation: keep it, since it was chosen on purpose,
   and record the reason in the README.
6. **Lifecycle events on dialogs.** Recommendation: accept the extra `Application Opened`/`Backgrounded` pairs; matching
   the library exactly needs a native `ProcessLifecycleOwner` hook, which is not worth it unless someone counts
   sessions from these events.
