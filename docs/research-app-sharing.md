# Research: passing the app itself from phone to phone (BL-17544)

Written 2026-12-22. Research only; no product code changed with it.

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
  where the app was installed from a single APK (sideloaded or from our `*-internal` builds).
- Google's Play Store "Share apps" (offline peer-to-peer) feature, which sent split apps correctly, was
  retired in Play Store 44.1 (December 2024), so we cannot hand the job to Play.
- Android developer verification began on 2026-09-30 in Brazil, Indonesia, Singapore and Thailand, for
  installs from seven participating stores, on certified phones running Android 8 or later. Google says
  it will cover "all installation sources", including sideloaded APKs, globally during 2027, with
  March 2027 as the target date. After that, an APK passed phone to phone installs normally only if its
  package name and signing key are registered to a verified developer. Apps on Play that use Play App
  Signing were registered automatically.
- Recommendation in one line: before release, produce a signed universal APK from the same AAB that
  goes to Play (Play's "generated APKs" give one signed with the Play app signing key), ship it inside
  or beside the app so that Share can send it, host it on Bloom Library as the existing Bloom Reader's
  APK is hosted, and confirm that the package and key are registered for verification.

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
- `android/gradle.properties` builds four ABIs (`armeabi-v7a,arm64-v8a,x86,x86_64`). The React Native
  and Hermes native libraries are large: a release APK built for `x86_64` alone was 22.9 MB on
  2026-12-16 (`libreactnative.so` 7.3 MB, `libhermesvm.so` 2.8 MB uncompressed). A universal APK with
  all four ABIs will be roughly 2.5–3 times that, perhaps 55–70 MB, and one with only the two ARM ABIs
  perhaps 40–45 MB. These are estimates; measure before deciding. Either is five to eight times the
  existing Bloom Reader's 8.5 MB, which matters over Bluetooth (roughly 1–2 Mbit/s in practice, so
  several minutes) far more than over Quick Share.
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
  services), are not covered. **Unknown:** whether the check needs the internet at install time, how it
  caches, and what happens on a covered phone whose Play services are too old or that has been offline
  for months. The pages say nothing about offline installs or phone-to-phone transfer. This is the
  largest open risk for our use case, and worth asking Google about directly.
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

Play Store's own offline peer-to-peer sharing (Settings › Share apps, through Nearby Share, introduced
in 2018–2019, https://android-developers.googleblog.com/2018/10/offline-p2p-installs-beta.html) handled
split apps and let the receiver's Play Store verify and later update them. Google retired it in Play
Store version 44.1 in December 2024
(https://www.androidauthority.com/google-play-store-share-apps-discontinued-3509534/ ,
https://www.androidcentral.com/phones/google/google-just-scrapped-a-handy-play-store-feature-you-didnt-know-existed).
Google's help page https://support.google.com/googleplay/answer/9283534 still describes it, but it is
gone from current Play Store versions. Some phones with old Play Store versions may still have it.

### Quick Share and Files by Google (in force)

Quick Share sends files and installed apps offline. Files by Google can send an installed app from its
"Apps" list. How either packs a split app, and whether the receiver can install it without the Play
Store, has changed over the years and is **not verified here**; test it on two phones before relying on
it. Neither gets around split APKs for a file that our app shares itself, because our share sheet hands
them a single file.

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
| **A. Universal APK beside the AAB, from Play** (Play's signed universal APK for each release) | A step in the release workflow that downloads it through the Publisher API's `generatedapks`; then use it for B and D below | Small: one workflow step, using the Play service account the submit already uses | Low. Same key as Play, so the phones can update from Play. Size 40–70 MB (estimate) |
| **A'. Universal APK built by us** (`buildType: apk` in the release profile, or `bundletool build-apks --mode=universal`) | Sign with the upload key, or hold our own app signing key | Small | Medium: an APK signed with the upload key differs from Play's app signing key, so a phone with it **cannot update from Play** and vice versa, and its verification status is unclear. Avoid unless we keep our own app signing key |
| **B. Ship the universal APK inside the app**, so Share sends it whatever Play installed | Put the APK from A into the app's files at first run, or download it once on Wi-Fi and keep it; `apkPath()` returns it when the app is split | Medium: the app must get its own release's APK, which it cannot contain at build time (it would contain itself). Practical form: download the matching APK from Bloom Library when online and keep it; fall back to the installed APK when not split | Medium: the first sharer must have been online once; storage cost of 40–70 MB on cheap phones. Must match the installed version |
| **C. Share base + splits** (an `.apks`/`.apkm` zip of `publicSourceDir` and `splitSourceDirs`) | Bundle the files; the receiver needs an installer for split bundles (SAI, or our own app, which the receiver does not have yet) | Medium | High: Android has no built-in installer for a split bundle from a file, and the splits fit only phones with the same ABI, density and language. Not a fit for passing to a friend |
| **D. Host the universal APK on Bloom Library**, as the existing Bloom Reader's is hosted | Upload A's APK and a version file, as `play-publish.yml` does for the existing Bloom Reader | Small | Low. Only helps people with internet, but that is how many sharers get their first copy, and B can use it |
| **E. Rely on Play's peer-to-peer sharing** | Nothing | None | It is retired (Dec 2024). Not an option |
| **F. Rely on Quick Share / Files by Google sending the installed app** | Tell users to use it; perhaps a help page | None | Unverified for split apps; Quick Share of an app may need Play Store on the receiver to finish. Test before recommending |
| **G. Register with developer verification** | Confirm SIL's Play developer account is verified and that `org.sil.bloom.reader.preview` (and later `org.sil.bloom.reader`) and the app signing key show as registered in Play Console; register any key we sign outside Play | Small for us; the account owner does it | Without it, from 2027 every shared copy needs the advanced flow. Must be done before March 2027 |
| **H. Publish this app as an update to `org.sil.bloom.reader`** | When this app replaces the existing Bloom Reader, publish under its package with its signing key | Large decision; the plan is for this app to replace the existing Bloom Reader | That package may publish APKs instead of AABs, which keeps today's model of one file on every phone. But a 40–70 MB universal APK through Play costs every user the download that splits would save |
| **I. Smaller APK** | Drop `x86` (and maybe `x86_64`; only emulators and a few Chromebooks/old Intel tablets use them); keep `armeabi-v7a` for old phones | Small | Low; leaves out Intel Android tablets, which are rare among our readers |
| **J. Let Bloom Desktop carry the APK** | Bloom Editor already sends books over Wi-Fi to the app; it could offer the APK to phones in a training session | Medium, in another product | Low; helps trainers, not reader-to-reader |

## 5. Recommendations

**Now (cheap, no product risk):**

1. Record the gap: add a row under "Deliberate differences" in `docs/android-reference/README.md`, and
   fix the "Sharing a book, a shelf, or the app itself" row, saying that Share fails with "Failed to share
   app file." when Play installed the app as splits. Better still, until B is done, show a message that
   explains why and offers the link instead (a deliberate difference to record).
2. Drop the `x86` ABI from release builds (I), and measure the size of a universal ARM-only APK.
3. Check, in Play Console, that the developer account is verified and that `org.sil.bloom.reader` and
   `org.sil.bloom.reader.preview` show as registered with their app signing keys (G). This is a read, not
   a change, for whoever owns the account.

**Before release:**

4. Add A to the release workflow: download Play's signed universal APK for each production release and
   publish it to Bloom Library (D), as the existing Bloom Reader's workflow does with its APK.
5. Make Share work on Play installs (B): when the app is split, share a kept copy of the universal APK of
   its own version, fetched from Bloom Library when it was online, and say plainly when it has none yet.
   This keeps the existing Bloom Reader's behaviour for nearly everyone at the cost of storage.
6. Test on two real phones, offline, that the shared APK installs and that a phone with it later updates
   from Play.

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
8.5 MB APK passes over Bluetooth in a minute; ours will take several. Phones on Android 5–6, which the
existing Bloom Reader and its legacy 1.4 APK still serve, cannot run this app at all. From 2027,
sideloaded copies on certified Android 8+ phones will depend on our registration being in order, which
the existing Bloom Reader will need too.

## Decisions to confirm (Andrew)

1. Is "Share fails on Play installs" acceptable for the first release if recorded as a deliberate
   difference, or must Share work (B) before release?
2. Should the release workflow download Play's signed universal APK (A) and publish it on Bloom Library
   (D), next to or in place of the existing Bloom Reader's `BloomReader.apk`? Which URL should it have
   while the package is `org.sil.bloom.reader.preview`?
3. Who owns SIL's Play developer account, and will they confirm the verification status and the
   automatic registration of both packages (G)? Does the existing Bloom Reader use Play App Signing, or
   is it signed with a key we hold?
4. Drop the `x86` ABI (and `x86_64`?) from release builds to shrink the APK?
5. When this app replaces `org.sil.bloom.reader`, keep publishing one universal APK to Play (simple
   sharing, bigger downloads) or switch to an AAB (smaller downloads, sharing through B)?
6. Should the store link keep pointing at `org.sil.bloom.reader` while this app is `BR Preview`? (It is
   deliberate today, but a friend who follows it gets the existing Bloom Reader, not this app.)
7. Is it worth asking Google, through the Play developer support channel, how developer verification
   treats an install on a phone that is offline? It decides how much offline phone-to-phone sharing
   survives 2027.
