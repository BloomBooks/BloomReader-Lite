# Research: passing the app itself from phone to phone (BL-17544)

Written 2026-12-22, and updated the same day with measured APK sizes, an emulator test of split installs,
and what Google has said about offline verification and about sharing split apps (section 6). Research
only; no product code changed with it.

Bloom readers are often on cheap Android phones with little or no internet, so a reader who has the app
must be able to give it to a friend without a store or a data plan. This note says how the existing
Bloom Reader does that, what this app does now, what Google has changed or announced, and what we could
do about it. Facts about the two codebases come from reading them; facts about Android and Google Play
come from the sources linked in each section, read on 2026-12-22. "Announced" means Google has said it
in its own documentation; "reported" means only the press has said it.

## Summary

- The existing Bloom Reader shares itself by copying its own installed APK and handing it to the share
  sheet. That works only because it publishes a single universal APK, both to Google Play and to
  bloomlibrary.org, so every installed copy is one file that installs anywhere. It is about 8.5 MB.
- This app does the same copy, but Google Play installs an app that it receives as an App Bundle (AAB)
  as several split APKs, and our Android release builds are AABs. So on a phone that got this app from
  Google Play, "Share Bloom Reader app" will show "Failed to share app file." It works only on phones
  where the app was installed from a single APK (sideloaded or from our `*-internal` builds). An emulator
  test confirmed both halves (section 6).
- Measured on master (`858eddd`): a universal APK of this app is **73.8 MB** with all four ABIs and
  38.0 MB with only the two ARM ABIs, because React Native's native libraries are stored uncompressed.
  With compressed native libraries (`expo.useLegacyPackaging=true`) it is **33.0 MB** with all four ABIs,
  **20.3 MB** with the two ARM ABIs, and 14.4 MB with `armeabi-v7a` alone. A phone that installs from
  Play downloads about 12–13 MB either way.
- Google's Play Store "Share apps" (offline peer-to-peer) feature was announced for retirement in Play
  Store 44.1 (December 2024) and was gone by March 2025, so we cannot hand the job to Play. What Files by
  Google and Quick Share send for a split app is undocumented and needs a test on two real phones
  (section 6.4).
- Android developer verification began on 2026-09-30 in Brazil, Indonesia, Singapore and Thailand, for
  installs from seven participating stores, on certified phones running Android 8 or later. Google says
  it will cover "all installation sources", including sideloaded APKs, globally during 2027, with
  March 2027 as the target date. After that, an APK passed phone to phone installs normally only if its
  package name and signing key are registered to a verified developer. Apps on Play that use Play App
  Signing were registered automatically. Google's API reference has a failure reason for "the network is
  unavailable" and lets the policy offer the user a bypass, but Google has not said what a covered phone
  does offline, or whether it caches registrations (section 6).
- Recommendation in one line: before release, produce a signed universal APK from the same AAB that
  goes to Play (Play's "generated APKs" give one signed with the Play app signing key), with compressed
  native libraries and without the `x86` ABIs so that it is about 20 MB; keep a copy beside the app so
  that Share can send it; host it on Bloom Library as the existing Bloom Reader's APK is hosted; and
  confirm that the package and key are registered for verification.

## 1. The existing Bloom Reader

Source: `C:/dev/BloomReader` at `1b616ee` (2026-09-22).

### What "Share Bloom Reader app" does

The drawer item `nav_share_app` opens `ShareDialogFragment` (`app/src/main/res/layout/dialog_share.xml`),
with the text "Share this Bloom Reader app with a friend!", a Share button and the link "Share the link to
get Bloom Reader on Google Play".

- **Share** calls `SharingManager.shareApkFile()`. It copies
  `getApplicationInfo().publicSourceDir`, the installed base APK, to `<filesDir>/tempForSharing/BloomReader.apk`
  and shares it through a `FileProvider` with the MIME type `application/vnd.android.package-archive`
  and the chooser title "Share App via". A comment there notes that Bluetooth was not offered for that
  type on very old Android versions, where it used `*/*`. On an `IOException` it shows
  "Failed to share app file." (`failed_to_share_apk`). It does not check for split APKs, because it
  never has any.
- **The link** sends text with `https://play.google.com/store/apps/details?id=org.sil.bloom.reader`
  (`shareLinkToAppOnGooglePlay`), in every flavor.
- `SharingManager.fileCleanup` deletes the staged APK when it is more than a day old.

### How it is built and distributed

- `app/build.gradle`: `minSdkVersion 21`, `targetSdkVersion 36`, no ABI splits, no App Bundle. The app
  has almost no native code, so one APK serves every phone. The production release APK is about 8.5 MB.
- `.github/workflows/play-publish.yml`, on a push to `release`: runs `publishProductionReleaseApk`
  (gradle-play-publisher), so Play receives an **APK, not an AAB**. Play still accepts APK updates for
  apps that existed before the August 2021 AAB rule. The same APK is copied to
  `s3://bloomlibrary.org/bloomReader/apks/release/latest/BloomReader.apk`, and the version to
  `assets/bloomReaderVersionNumber.txt`; the README says Bloom Library's page
  https://bloomlibrary.org/page/create/bloom-reader offers it for direct download.
- Each production release also keeps the legacy 1.4 APK (versionCode 104001) on Play for phones below
  the current `minSdkVersion`; the workflow fails a publish that would drop it.
- Because Play serves the same universal APK, a phone that installed from Play holds exactly the file
  that Share sends, and a phone that received it can later update from Play if both are signed with the
  same key. (Whether the existing Bloom Reader uses Play App Signing, and so whether the S3/Play APK is
  signed with our own key, is not visible in the repo; see "Decisions to confirm".)

### How users pass it around

The share sheet offers whatever the phone has: Bluetooth (the classic offline route, slow for 8 MB but
fine), Quick Share (formerly Nearby Share, built into Android 6+ through Play services, and offline over
Wi-Fi Direct/Bluetooth), Files by Google, WhatsApp/Telegram (online), and third-party transfer apps of the
SHAREit/Xender kind, which can also send an installed app directly from their own app pickers. SD cards
and USB copies from a computer are the other offline route, and the Bloom Library download serves
trainers who prepare phones in bulk. The receiver must allow "Install unknown apps" for the app that
received the file (Android 8+ asks per source app).

## 2. This app

### What "Share Bloom Reader app" does now

The same as on master and on PR 71 (https://github.com/BloomBooks/BloomReader-Lite/pull/71,
`BL-17544-bg-downloads`) and the local `BL-17544-followup-70` branch; none of them changes it.

- The dialog (`packages/web/src/components/Drawer/ShareAppDialog.tsx`) matches the existing Bloom
  Reader's text and buttons. Share calls the backend's `shareApp`; a failure shows
  "Failed to share app file.", as the existing Bloom Reader does (`ShareAppDialog.test.tsx`).
- `createSharing().shareApp` in `packages/mobile/src/storage/sharing.ts` copies the APK to
  `tempForSharing/BloomReader.apk` and shares it as `application/vnd.android.package-archive`.
- The APK's path comes from `BloomReaderAndroid.apkPath()` in
  `packages/mobile/modules/bloom-reader-android/.../BloomReaderAndroidModule.kt`, which **throws when
  `applicationInfo.splitSourceDirs` is not empty**: "The app is installed as split APKs, which cannot be
  shared as one file." Its comment explains that the base APK alone does not install.
- The store link still points at `org.sil.bloom.reader`, the existing Bloom Reader's listing.
- iOS leaves the item out (`docs/android-reference/README.md`, "Not done yet").

So on a phone that installed this app from Google Play, Share always fails with "Failed to share app
file." This is not yet recorded: none of master, PR 71 or `BL-17544-followup-70` has a row for it under
"Deliberate differences" in `docs/android-reference/README.md`, and the "Sharing a book, a shelf, or the
app itself" row says "the same". It should be recorded, or fixed, before release.

### What our build produces

- `packages/mobile/eas.json`: the `alpha`, `beta` and `release` profiles build EAS's default for Android,
  an **AAB**, which `eas submit` sends to Play. Only `beta-internal` and `release-internal` set
  `"buildType": "apk"`, for testing on a device. No profile produces a universal APK for distribution.
- The package is `org.sil.bloom.reader.preview` ("BR Preview") for now
  (`packages/mobile/app.config.js`), a new Play app, so Play requires AABs for it. Play's APK exemption
  belongs to `org.sil.bloom.reader` only.
- `android/gradle.properties` builds four ABIs (`armeabi-v7a,arm64-v8a,x86,x86_64`) and sets
  `expo.useLegacyPackaging=false`, so native libraries are stored uncompressed in the APK. The React
  Native and Hermes libraries are large (`libreactnative.so` is 7.0 MB for `arm64-v8a`). The measured
  sizes are in section 6: a universal APK is 73.8 MB as the app is configured today, and 20.3 MB at best
  for ARM phones. That is between two and nine times the existing Bloom Reader's 8.5 MB, which matters
  over Bluetooth far more than over Quick Share.
- `minSdkVersion` comes from Expo/React Native (24, Android 7.0, in current React Native), against the
  existing Bloom Reader's 21. Phones on Android 5–6 cannot run this app at all, however it is shared.
- expo-updates: a sideloaded copy still takes over-the-air JavaScript updates on its channel when it is
  online, so an old APK passed around offline catches up on its JavaScript without a store, though not
  on native code.

## 3. What Android and Google Play have changed or announced

### Android developer verification (announced, partly in force)

Google's pages: https://developer.android.com/developer-verification ,
https://developer.android.com/developer-verification/guides ,
https://developer.android.com/developer-verification/guides/faq ,
https://developer.android.com/developer-verification/guides/distributor-resources ,
https://developer.android.com/developer-verification/guides/google-play-console , and the blog post of
2026-03-30, https://android-developers.googleblog.com/2026/03/android-developer-verification-rolling-out-to-all-developers.html
(first announced in August 2025; some details in that post have since changed, as a note added on
2026-09-29 says).

- **Timeline.** August 2026: developer APIs, free "limited distribution" accounts and the "advanced flow"
  for power users launched. **2026-09-30**: protections began "for all users who install apps from
  participating stores in Brazil, Indonesia, Singapore, and Thailand on certified devices running
  Android 8 (API level 26) or higher". The participating stores are Google Play, Galaxy Store, Honor,
  OPPO App Market, Transsion's Palm Store, vivo's V-Appstore and Xiaomi GetApps. **January 2027**: global
  rollout starts with those stores. The distributor guide says protections will expand "to cover all
  installation sources on certified Android devices", with **March 1, 2027** as the target readiness
  date. No per-country 2027 schedule has been published.
- **Sideloading today.** The FAQ (updated 2026-07-15) says: "If you distribute your app through other
  stores, or if users sideload your app directly, these new verification requirements won't apply to
  your app yet." So an APK passed by Bluetooth or Quick Share is not checked today, and will be once the
  2027 expansion reaches "all installation sources".
- **An unregistered APK after that.** It installs, and updates, only by ADB or with the "advanced flow":
  a one-time setup in developer options with a 24-hour wait, a restart and a PIN or biometric check,
  then an "unverified developer" warning with "Install Anyway". It can be left on for 7 days or
  indefinitely. "If the advanced flow is disabled updates to unregistered apps will fail." This is far
  beyond what a typical Bloom reader or trainer will do.
- **Registered apps.** Play Console says 99% of apps on Play were registered automatically, and that apps
  using Play App Signing are claimed automatically; a new app created in Play Console has its package
  name registered as it is created. Play Console can also register apps distributed outside Play. The
  pages do not say whether a universal APK signed with the Play app signing key counts as registered
  automatically; it is the same package and key, so it should, but **this is not stated** and must be
  checked on the Play Console's "Android developer verification" page.
- **Accounts.** Full distribution: identity verification and a $25 fee (organisations need a D-U-N-S
  number, up to 28 days, and a website verified in Search Console). Limited distribution: free, no ID,
  at most 50 devices, for testing and personal use; useless for us.
- **Which phones.** Certified Android devices (with Google Play services) on Android 8 or later; the
  check is delivered through Google Play services by a new "Android Developer Verifier" service. Phones
  on Android 7 or earlier, and uncertified phones (some very cheap brands, and phones without Google
  services), are not covered. What Google has and has not said about a phone that is **offline** when it
  installs is in section 6. In short, an offline failure is an expected outcome that Google's API names,
  but no Google document says whether it blocks the install, and this remains the largest open risk for
  our use case.
- **Enterprise:** apps installed by an organisation's store on managed devices are exempt (not relevant
  to readers, but relevant to projects that manage school tablets).

### Google Play: App Bundles and split APKs (in force)

- New apps must publish AABs (since August 2021); existing apps such as `org.sil.bloom.reader` may still
  publish APKs. Play then installs a base APK plus configuration splits (ABI, screen density, language)
  chosen for that phone. The splits on a phone fit only phones like it: the `arm64-v8a` split will not
  run on an `armeabi-v7a` phone.
- Play Console's App bundle explorer offers a **signed universal APK** for each bundle, signed with the
  Play app signing key, and the Play Developer API offers the same programmatically
  (`edits` / `generatedapks.download` in the Android Publisher API,
  https://developers.google.com/android-publisher/api-ref/rest/v3/generatedapks). That APK installs on
  any phone and can update from, and be updated by, Play.

### Google Play "Share apps" (retired)

Play Store's own offline peer-to-peer sharing (Manage apps & device › Share apps, through Nearby Share)
was Play installing an app on the receiving phone, which may be why it was the one route known to handle
split apps; no source read here says how it handled them. In 2018 Google also added Play-issued metadata
to APKs so that Play could check "shared app authenticity while a device is offline" for apps shared by
partners such as SHAREit and Files Go
(https://android-developers.googleblog.com/2018/10/offline-p2p-installs-beta.html ,
https://android-developers.googleblog.com/2018/06/google-play-security-metadata-and.html). Play's release
notes for version 44.1 (December 2024) said "Share apps feature on Google Play will be retiring", and the
option was gone by version 45.2.19 in March 2025
(https://www.androidauthority.com/google-play-store-share-apps-discontinued-3509534/ ,
https://www.androidpolice.com/google-play-store-app-nearby-share-removed/). Google's help page
https://support.google.com/googleplay/answer/9283534 still describes it.

### Quick Share and Files by Google (in force)

Quick Share sends files offline. Files by Google can send an installed app from its "Apps" list through
Quick Share. What they send for an app that Play installed as split APKs is covered in section 6: Google
has not documented it, the one report found says it does not work well, and it needs a test on two real
phones. Neither gets around split APKs for a file that our app shares itself, because our share sheet
hands them a single file.

### Install limits for old target SDKs (in force)

Android 14 refuses to install apps that target an SDK below 23, and Android 15 below 24, from any source
(`INSTALL_FAILED_DEPRECATED_SDK_VERSION`, bypassed only with `adb install --bypass-low-target-sdk-block`;
https://bayton.org/android/android-minimum-targetsdk-matrix/ , reported, consistent with AOSP). Android
16 did not raise it, by the same source. Our `targetSdkVersion` 36 is far above this, so it does not
affect us now. It does mean that an old APK kept on an SD card for years will eventually stop
installing on new phones, and it already affects the legacy 1.4 APK of the existing Bloom Reader on new
phones.

### Other limits on sideloading (in force)

- Android 8+: the user must allow "Install unknown apps" for the app that received the file, per app.
- Android 13+: "restricted settings" stop a sideloaded app from taking accessibility and notification
  listener access; we use neither.
- Play Protect scans sideloaded APKs and may warn about an app it has not seen; a package that is on Play
  with the same signing key is known to it.

## 4. Options

Cost and risk are rough. "Universal APK" means one APK with all the ABIs we support.

| Option | What it takes | Cost | Risk |
|---|---|---|---|
| **A. Universal APK beside the AAB, from Play** (Play's signed universal APK for each release) | A step in the release workflow that downloads it through the Publisher API's `generatedapks`; then use it for B and D below | Small: one workflow step, using the Play service account the submit already uses | Low. Same key as Play, so the phones can update from Play. Size measured: 73.8 MB as configured today; 33.0 MB with compressed native libraries; 20.3 MB with those and ARM only. Play builds it from the AAB, so the AAB itself must use those settings (see I) |
| **A'. Universal APK built by us** (`buildType: apk` in the release profile, or `bundletool build-apks --mode=universal`) | Sign with the upload key, or hold our own app signing key | Small | Medium: an APK signed with the upload key differs from Play's app signing key, so a phone with it **cannot update from Play** and vice versa, and its verification status is unclear. Avoid unless we keep our own app signing key |
| **B. Ship the universal APK inside the app**, so Share sends it whatever Play installed | Put the APK from A into the app's files at first run, or download it once on Wi-Fi and keep it; `apkPath()` returns it when the app is split | Medium: the app must get its own release's APK, which it cannot contain at build time (it would contain itself). Practical form: download the matching APK from Bloom Library when online and keep it; fall back to the installed APK when not split | Medium: the first sharer must have been online once; storage cost of 20–74 MB on cheap phones, by the choices in I. Must match the installed version |
| **C. Share base + splits** (an `.apks`/`.apkm` zip of `publicSourceDir` and `splitSourceDirs`) | Bundle the files; the receiver needs an installer for split bundles (SAI, or our own app, which the receiver does not have yet) | Medium | High: Android has no built-in installer for a split bundle from a file, and the splits fit only phones with the same ABI, density and language. On the emulator, the base APK alone, and the base with only some of its splits, both failed with `INSTALL_FAILED_MISSING_SPLIT` (section 6). Not a fit for passing to a friend |
| **D. Host the universal APK on Bloom Library**, as the existing Bloom Reader's is hosted | Upload A's APK and a version file, as `play-publish.yml` does for the existing Bloom Reader | Small | Low. Only helps people with internet, but that is how many sharers get their first copy, and B can use it |
| **E. Rely on Play's peer-to-peer sharing** | Nothing | None | It is retired (Dec 2024). Not an option |
| **F. Rely on Quick Share / Files by Google sending the installed app** | Tell users to use it; perhaps a help page | None | Not documented by Google for split apps, and the one report found says it does not work well (section 6). Test on two real phones before recommending |
| **G. Register with developer verification** | Confirm SIL's Play developer account is verified and that `org.sil.bloom.reader.preview` (and later `org.sil.bloom.reader`) and the app signing key show as registered in Play Console; register any key we sign outside Play | Small for us; the account owner does it | Without it, from 2027 every shared copy needs the advanced flow. Must be done before March 2027 |
| **H. Publish this app as an update to `org.sil.bloom.reader`** | When this app replaces the existing Bloom Reader, publish under its package with its signing key | Large decision; the plan is for this app to replace the existing Bloom Reader | That package may publish APKs instead of AABs, which keeps today's model of one file on every phone. But a 20–74 MB universal APK through Play costs every user the download that splits would save |
| **I. Smaller APK** | Set `expo.useLegacyPackaging=true` (compressed native libraries; 73.8 → 33.0 MB) and drop `x86` and `x86_64` (33.0 → 20.3 MB); only emulators, some Chromebooks and old Intel tablets use them. Keep `armeabi-v7a` for old phones | Small: two lines in the config plugin | Low. Compressed libraries are extracted when the app installs, so a Play install takes about 6 MB more storage (28.7 MB of splits before; 17.6 MB of splits plus about 17 MB of extracted libraries after, for `arm64-v8a`) and installs a little slower; the Play download is unchanged at about 13 MB. Dropping `x86*` leaves out Intel Android tablets, which are rare among our readers. Dropping `arm64-v8a` too (14.4 MB) would fail on phones whose chips run only 64-bit code, such as recent Pixels |
| **J. Let Bloom Desktop carry the APK** | Bloom Editor already sends books over Wi-Fi to the app; it could offer the APK to phones in a training session | Medium, in another product | Low; helps trainers, not reader-to-reader |

## 5. Recommendations

**Now (cheap, no product risk):**

1. Record the gap: add a row under "Deliberate differences" in `docs/android-reference/README.md`, and
   fix the "Sharing a book, a shelf, or the app itself" row, saying that Share fails with "Failed to share
   app file." when Play installed the app as splits. Better still, until B is done, show a message that
   explains why and offers the link instead (a deliberate difference to record).
2. Shrink the universal APK (I): compressed native libraries and no `x86*` ABIs, 20.3 MB measured.
3. Check, in Play Console, that the developer account is verified and that `org.sil.bloom.reader` and
   `org.sil.bloom.reader.preview` show as registered with their app signing keys (G). This is a read, not
   a change, for whoever owns the account.

**Before release:**

4. Add A to the release workflow: download Play's signed universal APK for each production release and
   publish it to Bloom Library (D), as the existing Bloom Reader's workflow does with its APK.
5. Make Share work on Play installs (B): when the app is split, share a kept copy of the universal APK of
   its own version, fetched from Bloom Library when it was online, and say plainly when it has none yet.
   This keeps the existing Bloom Reader's behaviour for nearly everyone at the cost of storage.
6. Run the two-phone tests in section 6: that the shared APK installs offline and later updates from
   Play, and what Files by Google and Quick Share send for a split app.

**Later:**

7. When this app takes over `org.sil.bloom.reader`, decide whether to keep publishing a single APK to
   Play under that package (H). It makes Share trivial and matches the existing Bloom Reader exactly,
   but every Play user downloads all ABIs.
8. Watch the 2027 verification rollout: confirm that a registered APK installs on a covered phone that
   is offline, and on one whose Play services are old. If it does not, no option here fully restores
   offline viral sharing on new phones, and Bloom Library, SD cards prepared by trainers, and Bloom
   Desktop (J) become the main routes.

**Where matching the existing Bloom Reader stops working:** copying `publicSourceDir` works only for an
app that Play installs as one APK, which a new Play app can no longer be. The existing Bloom Reader's
8.5 MB APK passes over Bluetooth in about a minute; at the 1–2 Mbit/s that Bluetooth file transfer
typically reaches, a 20 MB APK will take two or three minutes, and a 74 MB one five to ten. Phones on Android 5–6, which the
existing Bloom Reader and its legacy 1.4 APK still serve, cannot run this app at all. From 2027,
sideloaded copies on certified Android 8+ phones will depend on our registration being in order, which
the existing Bloom Reader will need too.

## 6. Measurements, tests, and the three open questions

This section settles, as far as it can be settled without real phones, the three questions that the
first version of this note left open.

### 6.1 How big a universal APK of this app is (measured)

Built on 2026-12-22 from master at `858eddd`, in a short-path scratch worktree, with
`npx expo prebuild --platform android` and `gradlew bundleRelease` / `assembleRelease` (release build,
signed with the debug key, so the sizes are those of a real release). Universal APKs came from the AAB
with `bundletool build-apks --mode=universal` (bundletool 1.18.3), which is what Play's "signed universal
APK" is built with; the Gradle APK of the same ABIs was within 0.1% of it. The per-phone figures come from
`bundletool build-apks` and `extract-apks` for a phone at 320 dpi in English, and from
`bundletool get-size total` for the download.

| Build | ABIs | Native libraries | Size |
|---|---|---|---|
| AAB (what goes to Play) | all four | uncompressed (today) | 53.8 MB |
| Universal APK | all four | uncompressed (today) | **73.8 MB** |
| Universal APK | `armeabi-v7a`, `arm64-v8a` | uncompressed | 38.0 MB |
| Universal APK | all four | compressed (`expo.useLegacyPackaging=true`) | **33.0 MB** |
| Universal APK | `armeabi-v7a`, `arm64-v8a` | compressed | **20.3 MB** |
| Universal APK | `armeabi-v7a` only | compressed | 14.4 MB |
| Splits Play installs on an `arm64-v8a` phone | one | uncompressed / compressed | 28.7 MB / 17.6 MB (plus about 17 MB of libraries extracted at install) |
| Splits Play installs on an `armeabi-v7a` phone | one | uncompressed / compressed | 23.5 MB / 16.8 MB |
| Download from Play, any ARM phone | one | either | 12.3–13.1 MB |
| The existing Bloom Reader's APK, for comparison | (no native code) | | 8.5 MB |

What makes the difference: the APK stores each ABI's `libreactnative.so` (5.0–7.5 MB), `libhermesvm.so`
(1.9–3.3 MB) and the Expo modules' libraries uncompressed, so that Android can run them in place; they
compress to about a third. The base split alone (`base-master`, 11.6 MB, with the JavaScript bundle,
Bloom Player and the DEX code) is already bigger than the existing Bloom Reader's whole APK.

### 6.2 What happens to a split install, tested on an emulator

On an Android 16 (API 36) Google APIs emulator, 2026-12-22:

- Installed from the AAB's splits (`bundletool install-apks`, the same set Play installs), `pm path`
  showed `base.apk`, `split_config.en.apk`, `split_config.x86_64.apk` and `split_config.xxhdpi.apk`.
  Drawer › Share Bloom Reader app › Share failed, and the log showed `BloomReaderAndroid.apkPath` throwing
  "The app is installed as split APKs, which cannot be shared as one file." and the app logged "Could not share
  the app." So on every Play install of this app, Share fails today.
- Those files pulled from the phone and installed again: `base.apk` alone, `base.apk` with only the ABI
  split, and `base.apk` with only the language and density splits each failed with
  `INSTALL_FAILED_MISSING_SPLIT`. Google's own app-bundle page says the same: "Partial installs of
  sideloaded apps … missing one or more required split APKs … fail on all Google-certified devices and
  devices running Android 10 (API level 29) or higher" (https://developer.android.com/guide/app-bundle).
- The 33.0 MB universal APK with compressed native libraries installed as one `base.apk`, started, and
  showed the book list; Share then opened the system share sheet with "Sharing 1 file · BloomReader.apk",
  offering Quick Share among the targets.

### 6.3 Developer verification on a phone that is offline (partly settled)

What Google has stated:

- The `PackageInstaller` API reference (https://developer.android.com/reference/android/content/pm/PackageInstaller,
  "Added in version 36.1", that is Android 16 QPR2) defines
  `DEVELOPER_VERIFICATION_FAILED_REASON_NETWORK_UNAVAILABLE`: "Developer verification failed because the
  network is unavailable", reported by the verifier as `DEVELOPER_VERIFICATION_INCOMPLETE_NETWORK_UNAVAILABLE`.
  Its entry for `EXTRA_DEVELOPER_VERIFICATION_FAILURE_REASON` says that "when the developer verification
  policy allows the user to bypass a verification failure caused by network issues", an installer that
  targets an SDK above 36 gets `STATUS_PENDING_USER_ACTION`, so the user is asked; if the user declines,
  the install ends with `STATUS_FAILURE_ABORTED`. An installer that targets SDK 36 or lower gets
  `STATUS_FAILURE_ABORTED` directly. The same page has `EXTRA_DEVELOPER_VERIFICATION_LITE_PERFORMED`,
  which suggests a lighter check, but its meaning is not explained.
- So Google expects verification to fail for lack of a network, and allows a policy that lets the user
  install anyway. It does not say which policy certified phones get.
- The help page for the verifier service (https://support.google.com/android/answer/17065026) names it
  "Android Developer Verifier (package name: `com.google.android.verifier`)", says it "validates that an
  app is registered to a verified developer", and that requirements apply only to certified devices. It
  says nothing about networks.
- The FAQ, the guides and the June 2026 blog post
  (https://android-developers.googleblog.com/2026/06/android-developer-verification.html) say nothing
  about offline installs, caching or timeouts.

What Google's engineers have said, but not written down: in an Android Developers video quoted in an
analysis of the AOSP code (https://gist.github.com/agnostic-apollo/b8d8daa24cbdd216687a6bef53d417a6),
asked "So my phone has to be connected in order to install an APK?", Google's Patrick Baumann answered
"In the worst of cases, yes", and "in the best case, you hit a cache", a cache whose contents are "to be
determined, but presumably, popular apps".

What the AOSP code showed in one beta build (the same analysis; not checked against current AOSP, whose
directory layout differs from the paths it gives): four policies, `NONE` ("Do not block installs,
regardless of verification result"), `BLOCK_FAIL_OPEN` ("Only block installs when verification fails"),
`BLOCK_FAIL_WARN` ("The same as fail open"), and `BLOCK_FAIL_CLOSED` ("Block installs when verification
fails or cannot perform"); a "network unavailable" result separate from a verifier timeout; a default of
`NONE` for each user; and a dialog that offers to install without verifying when the check could not run.
In that build no policy was set, so verification was not engaged at all.

What is **not** established: which policy shipping certified phones get in each region; whether an
offline install of a registered app succeeds (only if it is in the cache, or the policy fails open);
whether a little-known app such as ours would ever be in the cache; the timeout; and what an offline
install of an unregistered app does. The emulator images on this machine are API 36.0 and have no
`com.google.android.verifier`, and emulators are not certified, so no local test can show it. The test
that would: in a covered country (Brazil, Indonesia, Singapore or Thailand, or anywhere once the 2027
rollout reaches sideloading), on a certified phone with Android 8 or later and current Play services, turn
on airplane mode and install (a) our universal APK, signed with the Play app signing key, from a file,
and (b) the same app signed with a key that is not registered; note what each shows, and repeat with the
network on. Until then, plan for the worst case that Google's engineer described: a phone that has never
been online may be unable to install the app from a friend without a bypass prompt, from 2027.

### 6.4 What Files by Google and Quick Share send for a split app (not settled)

What is known:

- Google documents no way of sending an app that Play installed as splits. The Quick Share help page
  (https://support.google.com/android/answer/9286773) says nothing about apps or APKs. The Files by Google
  help page on sharing apps that earlier links point to (https://support.google.com/files/answer/9837487)
  no longer exists.
- Android Police (March 2025, https://www.androidpolice.com/google-play-store-app-nearby-share-removed/)
  gives Files by Google › Apps › ⋮ › Share as the replacement for Play's Share apps, and says "You can now
  share the APK via Quick Share". It does not say what is sent for a split app.
- One developer's post (March 2025, https://www.threads.com/@assembledebug/post/DG2dhcnPMHr) says that
  route "doesn't go well with bundled apk (apks) files". No other test was found.
- Android itself installs a split app from files only through a session that is given every split
  (`adb install-multiple`, or an installer app that uses `PackageInstaller` sessions). The system's own
  installer, which opens when a user taps an APK, takes one APK. So whatever Files sends, the receiving
  phone can install a split app only if the receiving app (Files by Google, or SAI-style installers)
  installs all of the splits together, and only if they fit that phone's ABI, density and language
  (6.2).
- Emulators cannot settle it: Files by Google needs the Play Store and a Google account to install,
  which this research was not to touch, and Quick Share needs Bluetooth and Wi-Fi between devices.

The test on two real phones that would settle it (about half an hour): install BR Preview from Play on
phone A, and check with `adb shell pm path org.sil.bloom.reader.preview` that it is split. On phone B,
which has Files by Google but not the app, turn on airplane mode, with Bluetooth on, and do the same on A.
Then (1) on A, Files by Google › Apps › BR Preview › ⋮ › Share › Quick Share to B, and note what B receives
(one file or several, and their names), whether B offers to install it, and whether the app then starts;
(2) the same with Bluetooth as the target; (3) the same with the existing Bloom Reader, as a control that
should work. Repeat (1) with B on Android 8–12 and on Android 14+ if two such phones are at hand, since
Files' behaviour may differ.

## Decisions to confirm (Andrew)

1. Is "Share fails on Play installs" acceptable for the first release if recorded as a deliberate
   difference, or must Share work (B) before release?
2. Should the release workflow download Play's signed universal APK (A) and publish it on Bloom Library
   (D), next to or in place of the existing Bloom Reader's `BloomReader.apk`? Which URL should it have
   while the package is `org.sil.bloom.reader.preview`?
3. Who owns SIL's Play developer account, and will they confirm the verification status and the
   automatic registration of both packages (G)? Does the existing Bloom Reader use Play App Signing, or
   is it signed with a key we hold?
4. Shrink the APK by compressing native libraries and dropping `x86` and `x86_64` (73.8 → 20.3 MB),
   accepting about 6 MB more storage on Play installs and no Intel tablets?
5. When this app replaces `org.sil.bloom.reader`, keep publishing one universal APK to Play (simple
   sharing, bigger downloads) or switch to an AAB (smaller downloads, sharing through B)?
6. Should the store link keep pointing at `org.sil.bloom.reader` while this app is `BR Preview`? (It is
   deliberate today, but a friend who follows it gets the existing Bloom Reader, not this app.)
7. Is it worth asking Google, through the Play developer support channel, how developer verification
   treats an install on a phone that is offline? Their public pages do not say (section 6), and it
   decides how much offline phone-to-phone sharing survives 2027.
8. Who can lend two real phones (ideally one Android 8–12 and one Android 14+, one of them with no SIM)
   for the tests in section 6? They need no account beyond the Google account each phone already has.
