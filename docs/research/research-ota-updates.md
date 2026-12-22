# Over-the-air (OTA) updates for BloomReader-Lite: research and recommendation

BL-17544. Written 2026-12-22 as research only; no product code, Expo, Apple or Google setting was changed. Web sources
were read on 2026-12-22, and each is linked with the date that its page shows.

## Summary

- **Recommendation: not now, but later.** Ship the first store releases with OTA switched off, and revisit when the
  app has replaced the existing Bloom Reader on Play and has crash reporting. The triggers are listed under
  "Recommendation".
- What OTA would buy: about half of the existing Bloom Reader's releases since 2024 changed nothing but the bundled
  bloom-player, and in this app translations and the whole UI are JavaScript too. All of those could ship without a
  store release.
- What makes it not worth it yet: the app is still changing native code in most large PRs (PRs 66, 69 and 70 all
  changed Kotlin modules); it has no crash reporting; its analytics cannot tell which JavaScript a phone runs; and many
  readers are offline or on costly data, or got the app phone to phone, so an update reaches them late or never.
- **Something to fix whatever is decided:** today every release build already asks Expo's update server for an update
  on each launch (expo-updates is configured with `checkAutomatically` left at its default, `ON_LOAD`). No update has
  been published, so phones get nothing, but anyone with the Expo token who runs `eas update --channel release` would
  send JavaScript to every phone on that channel, and the runtime version policy would let it reach phones whose native
  code it does not match. See "Decisions to confirm".

## 1. What OTA would give us

### What an OTA update can and cannot change

An expo-updates update replaces the JavaScript bundle and the assets that the bundle `require`s. In this app that is a
lot:

| Can ship OTA | Needs a store release |
|---|---|
| All React Native screens and logic in `packages/mobile/src` | Anything in `packages/mobile/modules` (`app-origin`, `bloom-reader-android`, `wifi-book-transfer`) |
| The web UI (`packages/web`), which the app bundles as assets (`webBundleAssets` in `packages/mobile/scripts/copyWebDist.ts`) | Config plugins (`withShortObjectPaths`, `withActivityRecreated`) and anything else in `app.config.js` that `expo prebuild` writes into native files: intent filters, permissions, the iOS localizations list, the app name and icon |
| Bloom Player, which is bundled the same way (`bloomPlayerAssets`) | Adding, removing or upgrading a library with native code, and the patch in `patches/` to react-native-webview |
| Translations, because the UI strings live in the web bundle and the JavaScript | Expo SDK and React Native upgrades |
| The sample book and fonts, as bundled assets (with a caveat, below) | The code signing certificate for updates, once there is one |

Caveat about assets that the app copies to storage: `StartupTasks.ts` copies the Andika host fonts once per app
version (`oncePerAppVersion`), and an OTA update does not change the app version. So an update that changed those
fonts would not reach phones that already copied them. On master the sample book is also imported once per app version;
the brief for this research says that it will instead come back when its content hash changes, which would work with
OTA. Before OTA is turned on, every `oncePerAppVersion` key should be checked and keyed on the update as well where it
copies a bundled asset.

### How often it would have helped

**The existing Bloom Reader** (from its tags, 2024 to 2026): 14 releases, about five a year. Seven of them
(3.2.5, 3.2.6, 3.2.8, 3.4.3, 3.4.4, 3.4.5, 3.4.7) changed only the bloom-player version, and 3.4.72 changed only that
and translations. Another two changed little Java. So in this app, where translations and the UI are JavaScript, roughly
half to two thirds of those releases could have been OTA updates.

**This repo**: of the 34 PRs merged to master since 2026-12-01, 8 changed native modules, `app.config.js`
or the webview patch, and another 6 changed `packages/mobile/package.json`, which may or may not have added native code.
Those include most of the largest PRs (66, 69, 70). That is normal before a
first release and says little about life after it, but it does mean that today an OTA update would often need a
matching store build anyway.

**How much it would help is smaller than the counts suggest**, for three reasons:

- A store release of a JavaScript-only change already costs little: the build and publish workflows
  (`.github/workflows/publishToAndroid*.yml`, `publishToIOS.yml`) are automated, and Play's review is usually quick.
- The existing Bloom Reader shipped a bloom-player update about every two to four months, and nobody has asked for
  those to arrive faster.
- The gain is largest on iOS (App Review) and for an urgent fix, neither of which has happened yet.

## 2. How it would work for us

### Current configuration (master, 2026-12-22)

- `expo-updates` ~58.0.23 on Expo SDK 58, with `updates.url` pointing at EAS Update
  (`u.expo.dev/1fb41809-…`), so release builds have it enabled.
- `runtimeVersion: { policy: "appVersion" }`, so the runtime version is the app version, `0.1.0`, for every build.
- `eas.json` gives each build profile a channel: `developer`, `alpha`, `beta-internal`, `beta`, `release-internal`,
  `release`.
- `checkAutomatically` and `fallbackToCacheTimeout` are not set, so they are `ON_LOAD` and `0`: the app checks on every
  launch, never waits for the check, and downloads any update in the background to use on the next cold start
  ([Updates SDK reference](https://docs.expo.dev/versions/latest/sdk/updates/), read 2026-12-22).
- `NativeScreens.tsx` uses `Updates.reloadAsync()` to restart the app after a WebView update, and the app's asset
  loading was fixed for the case where expo-updates does not serve the assets (see section 3, "The earlier asset
  errors").

### EAS Update or our own server

**EAS Update** is Expo's hosted service. Publishing is `eas update --channel <channel>` from CI; Expo serves the
manifests and assets from its CDN and gives rollouts, rollbacks, a dashboard and, since SDK 55, bsdiff patches of the
bundle ([bundle diffing](https://docs.expo.dev/eas-update/bundle-diffing/), beta). The team already has the Expo project
and an `EXPO_TOKEN` in CI.

**Self-hosting** means implementing the open
[Expo Updates protocol](https://docs.expo.dev/technical-specs/expo-updates-1/): an endpoint that answers a phone's
request (with its runtime version, platform and channel in headers) with a signed manifest, plus static hosting for the
bundle and assets. Expo publishes a reference
[custom updates server](https://docs.expo.dev/distribution/custom-updates-server/), and there are open-source servers
such as [expo-open-ota](https://axelmarciano.github.io/expo-open-ota/docs/introduction) and
[Xavia OTA](https://github.com/xavia-io/xavia-ota). For us it could be a Cloudflare Worker over R2, which the team
already uses, or a route on Bloom Library's servers. The client code signing in expo-updates works with any server, so
self-hosting gets signed updates without a paid Expo plan. Rollouts, rollback, channel mapping and a "which update is
live" view would all be ours to build and keep working as the protocol changes.

For an app of this size, EAS Update is the better fit unless its price is a problem (section 4).

### Runtime versions and fingerprinting

The runtime version decides which builds may take an update: an update goes only to builds with the same runtime
version. With the current `appVersion` policy, every build is `0.1.0`, so an update published from master today would
be offered to every alpha build ever made, including ones without the native modules that its JavaScript calls. That
would crash them at the first call.

The `fingerprint` policy instead hashes everything that affects native code (dependencies with native code, config
plugins, `modules/`, patches, the native parts of the app config). An update then reaches only builds whose native side
is identical to the one it was built against. It needs no discipline from developers and is the right policy for us.
If OTA is not used, it does no harm either.

### Channels and branches

Builds already carry channels. EAS Update maps each channel to a branch, so the plan is one branch per channel:

| Build channel | Branch | Published from |
|---|---|---|
| `alpha` | `alpha` | master, by CI on merge (if OTA is used for alpha at all) |
| `beta` | `beta` | the beta release branch, by a manual workflow |
| `release` | `release` | the release branch, by a manual workflow |
| `developer`, `beta-internal`, `release-internal` | none | local testing; leave them without a branch, so that they never take an update |

Promoting an update from beta to release is `eas update:republish` of the same update group onto the `release` branch,
so the release gets the exact bundle that beta testers ran.

One detail matters for alpha: alpha builds float on bloom-player's alpha. With OTA on alpha, a new bloom-player alpha
could reach alpha phones without a store build, which is a real convenience for the team's own testing.

### Rollouts and rollback

EAS Update offers, per update, `eas update --rollout-percentage=10` and `eas update:edit` to widen it, or a branch-based
`eas channel:rollout`. A bad update is undone with `eas update:rollback` (to the previous update or to the embedded
bundle), `eas update:roll-back-to-embedded`, or `eas update:republish` of a known good group, and a channel can be
paused with `eas channel:pause` ([rollouts](https://docs.expo.dev/eas-update/rollouts/),
[rollbacks](https://docs.expo.dev/eas-update/rollbacks/), both dated 2026-11-02). A rollback reaches only phones that
check again, which for our readers can be weeks (below).

### Update size and data cost

No `expo export` was run for this research, so these are estimates from what is on disk: the built web UI with
Bloom Player is about 1.4 MB, Bloom Player alone about 1 MB, the fonts 2.7 MB and the sample books 0.8 MB. A Hermes
bundle for an app of this size is typically a few megabytes before compression.

- expo-updates downloads only the assets whose hashes changed, so an update that changes JavaScript and Bloom Player
  is roughly the bundle plus Bloom Player: on the order of 2 to 4 MB compressed. Fonts and books download only when they
  change.
- Bundle diffing would shrink the bundle part to a patch, but only for a phone that already runs the update just
  before the new one; a phone on the embedded bundle, or one that skipped an update, gets the whole bundle.
- To a reader on prepaid mobile data in much of Africa or South Asia, a few megabytes is a few cents, which is small
  but is spent without asking, and on a phone whose owner may be rationing data for reading books. `WIFI_ONLY`
  (below) avoids that.

### When phones check and apply

- `ON_LOAD` (the default): check at every launch on any network; download in the background; apply at the next cold
  start. On a slow connection the download simply runs while the reader uses the app.
- `WIFI_ONLY`: the same, but only when the launch happens on Wi-Fi. This is the right choice for our readers; Play's own
  auto-update defaults to Wi-Fi too.
- `ON_ERROR_RECOVERY` / `NEVER`: no automatic check; the app may still check from code, for example from a menu item.
- Offline: the check fails quietly and the app runs the last update it has, or the embedded bundle. Nothing breaks, and
  the phone simply never updates. Many Bloom readers are in that state permanently, so OTA does nothing for them, just
  as Play does nothing for them.
- Android does not keep an app's background tasks alive reliably on cheap phones, and the existing Bloom Reader does no
  background work, so background checking is not worth adding.

## 3. Risks

**A broken update bricking phones.** expo-updates protects against a crash at launch: if a new update crashes before
its first screen appears, on its first launch, the update is marked failed and the app falls back to the last update
that launched, or the embedded bundle
([error recovery](https://docs.expo.dev/eas-update/error-recovery/), dated 2026-11-30). It does not protect against an
update that starts but is broken (books do not open, downloads fail, data is written wrongly): that update stays until a
fixed update arrives, and a phone that went offline after taking it may keep it for months. This is the real risk, and
it is the reason for staged rollouts and for testing an update on the same build that the store has.

**Mixed native and JavaScript versions.** With the current `appVersion` policy, this is likely (section 2). With
`fingerprint`, it is prevented by construction.

**Phones that got the app phone to phone.** "Share Bloom Reader app" sends the installed APK, which holds the embedded
bundle, not the OTA update that the sending phone runs. So the receiving phone will run older JavaScript than the
sender until it next launches online; two phones side by side can behave differently while showing the same version
number. The other side of this is a benefit: a sideloaded copy, which Play may never update, would update itself when
it is online, as long as its channel and runtime still have updates. The separate research on app sharing and Google's
developer verification may change how APKs move between phones, but it does not change this.

**Analytics and "Application Updated".** `events.ts` sends "Application Updated" when the version or build number
changes, as Segment's library does for the existing Bloom Reader. An OTA update changes neither, so OTA updates would be
invisible in analytics: no event, and no way to tell from events which JavaScript a phone runs. To use OTA, the
analytics context should carry `Updates.updateId` (and maybe the channel), and the team must decide whether an OTA
update counts as "Application Updated". Neither is hard; both must happen before the first update.

**Crash reporting gaps.** The app sends no crash reports of its own (PLAN.md, "Crash reports"). Google Play's reports
identify only the version code, so a crash in an OTA update would be filed under the store build, with a stack trace
from a bundle that no longer matches any source map the team has. OTA without Sentry (or similar, with the source maps
of each update uploaded) means flying blind on exactly the case that OTA makes possible.

**The earlier asset errors.** In 2023 the TODO list noted, after expo-updates was added, errors like "Failed to copy
asset null" and "Failed to download asset with key …", together with the AppBar logo and the sample book sometimes
missing on Android. Those were fixed on 2026-12-18 (commit 8b8378e): the app now copes when expo-updates does not
serve the assets (an Android image comes back as a drawable name instead of a file), and startup no longer stops when a
copy fails. `docs/testing-on-real-phones.md` says how to reproduce that state. Two consequences for this decision:

- expo-updates must stay installed and enabled even if OTA is never used, because with it disabled (no `updates.url`,
  or `enabled: false`) the app runs on the other asset path, the one that had the bugs. So "no OTA" should mean
  `checkAutomatically: "NEVER"`, not removing the module or its URL.
- With OTA on, assets come from a downloaded update rather than the embedded one, which is a third path. The
  `first-launch` Maestro flow should then also run on a build that has taken an update.

**Google Play policy.** Play's
[Device and Network Abuse policy](https://support.google.com/googleplay/android-developer/answer/9888379) forbids an app
to update itself outside Play or to download executable code such as dex or native libraries, but excepts code that runs
in a virtual machine or interpreter, and says that interpreted code (JavaScript among them) loaded at run time must not
allow policy violations. JavaScript run by Hermes falls under that exception, and expo-updates and the retired CodePush
have been used in Play apps for years. The condition is to stay within what the store listing describes: fixes and
improvements, not a different app.

**Apple.** App Review Guideline
[2.5.2](https://developer.apple.com/app-store/review/guidelines/) forbids downloading code that changes the app's
features, and the Developer Program License Agreement allows interpreted code that does not change the app's primary
purpose, does not create a store, and does not bypass security. The usual reading, which Expo relies on, is that OTA bug
fixes and small changes are fine and a new feature should go through review. So on iOS OTA would be for fixes.

**Vendor risk.** Microsoft retired App Center and its CodePush OTA service on 2025-03-31, leaving apps that depended on
it to move. EAS Update runs on an open protocol, so leaving Expo would mean running our own server, not rewriting the
app.

## 4. Cost

### EAS Update

From [Expo's pricing](https://expo.dev/pricing) and
[usage-based pricing](https://docs.expo.dev/billing/usage-based-pricing/) (dated 2026-11-03):

| Plan | Price | Update MAUs included | Bandwidth included | Code signing |
|---|---|---|---|---|
| Free | $0 | 1,000 | 100 GiB | no |
| Starter | $19/month + usage | 3,000, then $0.005 each | 100 GiB, then $0.10/GiB | no |
| Production | $199/month + usage | 50,000, then $0.005 each | 1 TiB, then $0.10/GiB | yes |
| Enterprise | custom | custom | 40 TiB | yes |

An MAU here is a phone that downloads at least one update in the month, so a month with no published update costs
nothing in MAUs, and a month with one release update costs one MAU per phone that takes it.

- Alpha and beta testers fit in the free plan.
- The release channel, once this app replaces the existing Bloom Reader, would have as many MAUs as there are online
  active phones in a month when an update ships. The existing Bloom Reader's active phone count is in Mixpanel and was
  not looked up for this research. At 20,000 phones, Starter would cost about $19 + 17,000 × $0.005 ≈ $104 for that
  month; at 50,000, Production's $199. Bandwidth at 3 MB per phone stays inside every plan's allowance.
- Signed updates (below) need Production or Enterprise, so a safe setup on EAS is at least $199 a month, every month,
  whether or not an update ships.

### Self-hosting

A Cloudflare Worker and R2 bucket cost a few dollars a month at our scale. The work is the cost: roughly one to two
weeks to build the manifest endpoint, signing, a publish script in CI and a rollback procedure, then ongoing care when
expo-updates changes its protocol or headers in an SDK upgrade. That is cheaper than $199 a month only if the team
values its time low or uses OTA for years.

### Work to set it up and keep it safe in CI

Either way:

1. Switch `runtimeVersion` to `{ policy: "fingerprint" }`.
2. Generate an update signing key pair; put the certificate in the app (`updates.codeSigningCertificate` and
   `codeSigningMetadata`) and the private key in a GitHub secret
   ([code signing](https://docs.expo.dev/eas-update/code-signing/), dated 2026-11-02). A phone then refuses any update
   not signed with that key, so a leaked Expo token alone cannot push code to phones. Changing the certificate later
   needs a new store build.
3. A publish workflow per channel, run manually for beta and release, with the action pins and exact tool versions that
   AGENTS.md requires.
4. `Updates.updateId` in the analytics context, Sentry with source maps per update, and the `oncePerAppVersion` keys
   reviewed.
5. A written procedure: publish to beta, test on the store's beta build, republish to release at 10 %, widen, and how to
   roll back.

About three to five days of work on EAS, not counting Sentry.

## 5. What comparable apps and the Bloom team's products do

- **The existing Bloom Reader** updates only through Play, with no in-app update prompt. Copies shared phone to phone
  stay at the version they were shared at.
- **Bloom Desktop** updates itself over the network with Velopack (`ApplicationUpdateSupport.cs`), outside any store.
  So the team already ships desktop updates directly, but those are whole signed builds, not code patches.
- **Bloom Library** is a website, so every visitor always has the newest version.
- **Bloom Player** has no update channel of its own; it ships inside Bloom Desktop, Bloom Library, the existing Bloom
  Reader and this app.
- **Other SIL apps** that reach the same readers, such as those made by Scripture App Builder and Reading App Builder,
  update through the stores or by sharing a new APK, as far as this research found.
- **React Native apps in general**: OTA is common in commercial apps with steady connectivity and frequent releases.
  Offline-first apps for low-connectivity users rarely rely on it, because the readers who most need a fix are the
  ones least likely to receive it.

## 6. Recommendation

**Later, not now.** For the first store releases on iOS and Android, ship with OTA switched off but expo-updates still
enabled:

- Set `updates.checkAutomatically` to `"NEVER"` in `app.config.js`, so phones stop asking Expo's server on every
  launch and no accidental `eas update` can reach them. Keep `updates.url`, because the app's asset loading depends on
  expo-updates being enabled (section 3), and check that `Updates.reloadAsync()` in `NativeScreens.tsx` still restarts
  the app.
- Switch `runtimeVersion` to `{ policy: "fingerprint" }` at the same time. It changes nothing for users without OTA,
  and it means that builds made from now on can safely take updates later.

**Revisit when any of these happens:**

- This app has replaced the existing Bloom Reader on Play, so a JavaScript fix reaches many phones, and native changes
  have slowed to a store release every few months.
- An urgent fix is needed on iOS faster than App Review gives it.
- Sideloaded copies turn out to be a large share of active phones and fall far behind (analytics can show this by
  version).
- Crash reporting is in place, which OTA should wait for regardless.

**The smallest safe setup at that point:** EAS Update on the free plan for alpha only, `WIFI_ONLY`, fingerprint
runtime, `Updates.updateId` in analytics. Run it for a release cycle. If it proves useful, extend it to beta and
release with signed updates (Production plan, or a self-hosted server if $199 a month is too much), a staged rollout
and a written rollback procedure, and use it only for fixes and bloom-player updates; features still go through the
stores. That is about the size of what the existing Bloom Reader needs: a handful of bloom-player and fix releases a
year.

## Decisions to confirm

For Andrew:

1. **Not now, revisit later**: agree that the first store releases ship without OTA?
2. **Turn off the launch-time check now**: set `checkAutomatically: "NEVER"` on master (keeping expo-updates enabled for
   the asset path), so that release builds stop contacting Expo's update server and cannot take an unplanned update?
3. **Fingerprint runtime now**: switch `runtimeVersion` to the `fingerprint` policy on master, so that future OTA cannot
   reach builds with different native code?
4. **When OTA comes back**: start with alpha only on the free plan, and on release only for fixes and bloom-player
   updates?
5. **Signed updates**: when OTA reaches beta or release, pay for EAS Production (at least $199 a month) for code
   signing, or build a self-hosted server on Cloudflare or Bloom Library instead?
6. **Analytics**: should an OTA update send "Application Updated" (with the update id), or only be recorded as a
   property on every event?
7. **Who decides when an update ships, and who can run it**: the publish workflows would hold the signing key, so
   access to them is access to every phone.
