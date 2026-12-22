# Plan

Written 2026-11-19 and last updated 2026-12-17, after the dependencies were brought up to date (Expo 58, React Native 0.88, React 19, Vite 8, MUI 9, bloom-player 2.22, TypeScript 7).

The goal is an app that looks and behaves like the Android app Bloom Reader. [docs/android-reference](docs/android-reference/README.md) describes that app from its source and lists, feature by feature, where this project stands against it. The feature lists below are a summary; that folder is the detail.

There are four targets, and they ship in this order:

1. iOS, which has no Bloom Reader at all.
2. Desktop, starting with Windows. The desktop target is the Electron app in `packages/electron`. Electron can also run on macOS and Linux, but only Windows has builds and checks; macOS and Linux come later, and macOS will need a Developer ID certificate and notarization. So far `packages/electron` is a shell: it shows the web frontend in a window and opens Bloom Library inside the app, but no backend answers the frontend's requests, so the book list stays empty and downloads go nowhere. The Windows Build workflow packages it as an unsigned installer.
3. Android, where this app will eventually replace Bloom Reader. People there have Bloom Reader until then.
4. Web, later. There is no web build that runs without the mobile app behind it. Before starting, find out who needs it, because people can already read online at Bloom Library.

Work that only one target needs waits for that target's turn.

The Android app has been run on an Android 13 emulator, as a release build and as a developer build with Metro: the sample book appears and opens, its pages turn, and Bloom Library loads. The release build has also downloaded a book from Bloom Library, listed it and opened it, with the `download-book` Maestro script. The iOS app has been run in the iPhone simulator by the iOS Simulator workflow: the sample book appears and opens, and its pages turn. A release build of the Android app has been run on ten phones on BrowserStack, Android 10 to 17 from Samsung, Google, Motorola, Huawei and OnePlus, by the `first-launch.yaml` Maestro flow: the logo and the sample book appear on every launch. No physical iOS device has been tried. The web app and Bloom Player were run in a desktop browser against the mock backend.

iOS appears to be slightly ahead of Android. The App Store Connect app already exists, the Google Play submission has not been started, and the device bugs in [TODO.md](TODO.md) are Android-only.

## 1. Still needed to be fully up to date

### Tooling

- Turn the automatic iOS alpha builds back on, by removing the `platforms` line in `.github/workflows/build.yml`.
- Run the cloud build and publish workflows, which have not been run since they were updated.
- Reevaluate oxlint versus ESLint once typescript-eslint supports TypeScript 7 and higher. Oxlint comes with vite+ and works with TypeScript 7, but ESLint has more rules and plugins, and Expo provides a ready-made config for it.

## 2. Work left before shipping

### Prove that it runs

- Make developer builds and run them on a physical Android device and on an iOS device. Check book unzip, the WebView loading from `file://`, and the safe-area layout.

### Build the two missing targets

- Desktop: give `packages/electron` its own backend. [bloompub-viewer](https://github.com/BloomBooks/bloompub-viewer) is the model, and [the README there](packages/electron/README.md) lists what to take from it. The installer is built; signing and updates are under Release below. With the backend, the book list should ask it to open Bloom Library instead of navigating there, so that `main.mjs` no longer tells the library from other websites by the URL; and `packages/shared` should be packaged with the app, so that the Electron code can share the rules that `packages/mobile` has for which screen a URL is (`util/Screen.ts`), the library's title, the bridge's contract (`packages/shared/src/bridge`), and the rules for the books (`packages/shared/src/books`), which the Electron backend calls with its own file reading and writing.
- Web: write a browser backend for the bridge's contract (`packages/shared/src/bridge`): store books, unzip them, serve them to Bloom Player. It runs in the frontend's page, joined to it by `createInProcessTransportPair`, as the mock backend is. Decide where it is hosted.

### Features that are stubbed or missing on every target

- Switch beta and release builds of "Get more books" to the production site, https://bloomlibrary.org/app-hosted-v1/langs, as the existing Bloom Reader does. Its alpha and debug builds use https://alpha.bloomlibrary.org/app-hosted-v1/langs, which this app uses in every build.
- Drawer: it does not close, and its menu items do nothing.
- Opening a `.bloompub` file sent to the app.
- Book list styling to match Bloom Reader, and a talking-book icon in place of the text "Talking Book".

### Localization through Crowdin

The web UI's strings are react-intl messages, and the UI language follows the device; `packages/web/src/l10n/README.md` describes how. The app is set up for Crowdin, but nothing is pushed to Crowdin yet.

- The existing Bloom Reader's strings are only read: a script exports its Crowdin file (id 67) for each shipped language, and a converter turns that Android `strings.xml` into react-intl messages at build time. Nothing is added to the existing Bloom Reader or to its repository.
- New strings live in this repo as ICU messages in `packages/web/src/l10n/strings.en.json`, English only, and are not uploaded anywhere.
- Close to publishing, the app gets a Crowdin file of its own. That cutover means: a Crowdin manager creates the file (such as `BloomReader/strings.json`); the strings that the app uses from file 67 move, with their ids, into `strings.en.json` beside the new strings, which then becomes the one English source file uploaded to Crowdin; its translations are seeded from file 67 by translation-memory pre-translation; the download writes `strings.<language>.json` beside it; upload and download scripts replace the export script and the converter; and the shipped languages and the approved-only question are decided again from the translators' progress.
- MUI does not mirror its own components for Dari and Pashto yet (in the "Get more books" button the icon touches the text, because MUI puts the icon's margin on its left side). That needs MUI's right-to-left setup, a theme direction and an Emotion cache with `stylis-plugin-rtl`.

### Behind the scenes

- On iOS, refusing the reader's requests for files outside the book and Bloom Player, as the existing Bloom Reader does and as the Android app does through its app origin. It needs the same scheme handler as the app origin on iOS.
- On iOS, the existing Bloom Reader's message for a console error from a book's activity ("There might be a problem with an activity on this page or the next: ..."), which Android shows. Activities run in frames, and react-native-webview on iOS reaches only a page's main frame, so this needs a native change there too.
- The WebView version check (`WebViewVersionCheck` in `packages/mobile/src/components/NativeScreens.tsx`) mounts a hidden 1-pixel WebView at each start only to read the WebView's user agent. `Constants.getWebViewUserAgentAsync()` from expo-constants cannot stand in for it: on Android (expo-constants 58) it returns `System.getProperty("http.agent")`, the Dalvik HTTP agent, which has neither `; wv)` nor a Chrome version, so every phone would fail the check. Revisit when expo-constants returns the WebView's own user agent on Android (`WebSettings.getDefaultUserAgent`), or when the app drops the check.
- The WebView's `originWhitelist` is `*`. The app checks which page posted each message, the per-launch token of its own pages and, for those pages, whether the book list is the page shown (`bridgeAccess.ts`), and checks each message against the bridge's contract (`packages/shared/src/bridge`). On Android the app's pages come from an origin that the app owns, and the open book from one of its own (`packages/mobile/modules/app-origin`, through a request hook in the patch to react-native-webview), so a book's script cannot reach the book list or the bridge there. iOS still loads the app's pages and the book as `file://` pages, where a book's script can reach the book list's objects and the bridge; it needs the same origins, through a `WKURLSchemeHandler` registered by a patch to react-native-webview, with a custom scheme such as `bloomreader://`, since WebKit refuses handlers for `https`.
- Analytics on iOS, desktop and web. The app sends analytics only on Android. The other targets are to send them too, but what they send, and where, is not decided.
- Crash reports. The app sends none of its own, so its crashes and their stack traces reach the team only through Google Play's crash reports. Consider Sentry, which would report them from every phone, with its DSN in the app config.

### Testing

- Unit tests for each backend's handlers of the bridge's methods, beyond mobile's.
- End-to-end tests on each platform that cover the same flows: first launch with the sample book, open and read, download from Bloom Library, delete, bookshelves, language switch.
- Choose a tool for each target: a browser driver for web, an Electron driver for desktop, and a device-level tool for iOS and Android that can see inside the WebView.
- Run them in CI. The iOS Simulator workflow runs two Maestro scripts from `packages/mobile/e2e`, only when someone starts it by hand. Decide which checks run on pull requests for all platforms together.

### Release

- Switch the app identifier from `org.sil.bloom.reader.preview` to the real one and generate credentials. The Android app Bloom Reader is `org.sil.bloom.reader`. To reach its users as an update, this app needs that same identifier, the same signing key, a higher version code, and a way to pick up the books that they already have.
- Google Play: the whole submission.
- App Store: screenshots and remaining metadata. `store.config.json` has the temporary name "BR Preview". `eas.json` must get an `ascAppId` in its iOS submit section once the App Store record for the current bundle identifier, `org.sil.bloom.reader.preview`, exists.
- Android adaptive icon. The current icon is cropped.
- Rename the app: set `baseAppName` in `packages/mobile/app.config.js` to "Bloom Reader", and give Android the existing Bloom Reader's translations of the name for bn, hi, my, pbu, prs, ru and zh, with Expo's `locales` (`android.app_name`), read from the `app_name` strings in `packages/web/src/l10n/existing-bloom-reader` for each shipped language and its aliases in `packages/web/src/l10n/languages.json`, with the build's suffix, such as " (Dev)". Until then the app is "BR Preview" in every language. iOS would need `CFBundleDisplayName` in the same locales.
- Windows signing: the installer is not signed, so Windows SmartScreen warns whoever runs it. Signing needs the shared SIL action `sillsdev/codesign/trusted-signing-action` and the repo secret `TRUSTED_SIGNING_CREDENTIALS`, as in bloompub-viewer's `main.yml`, in a job that runs only on the branches that publish. The signer renames the installer, so the steps after it must look for the new name.
- Before a Windows installer is signed or published:
  - Take the smoke test out of the installer. `electron-builder.json5` packages everything under `src/**`, so `src/smokeTestHarness.mjs` ships with the app, and setting `BRL_SMOKE_TEST_SCREENSHOT` switches it on. The smoke test runs the packaged app, so it then needs a build of its own that includes the harness, made before the build that is signed.
  - Keep every window's and view's `webPreferences` stated in full. `main.mjs` and `library.mjs` now state `contextIsolation`, `sandbox` and `nodeIntegration`, which are Electron's defaults; any setting added later should be stated there too.
  - Serve the frontend and the books from a custom scheme, registered with `protocol.handle`, instead of `file://`, so that a page can reach only the files that the app chooses to serve.
  - Give the library's view a session partition of its own, so that Bloom Library's cookies and storage stay apart from the app's, and a permission handler (`setPermissionRequestHandler`) that refuses what the site does not need.
- Windows updates: decide between electron-builder's `electron-updater` and the check that bloompub-viewer makes (ask GitHub for the latest release and send the user to its download page). `electron-updater` needs a place to publish each installer with the `latest.yml` and `.blockmap` files that electron-builder already writes, such as GitHub Releases, and a `publish` setting in `electron-builder.json5`. It should come after signing, because a signed app checks that each update is signed by the same publisher.
- Windows: a place to publish installers, and the workflow that publishes them.
- Web: domain, hosting and deployment.
- Set a real version number and decide how build numbers increase.
- Wait for bloom-player 2.23.0 before the first beta. Alpha, developer and local builds take bloom-player's newest alpha, and beta and release builds its newest release (the `latest` dist-tag), as BloomDesktop and Bloom Library do (see the build workflows). The web build's `check-browser-support` refuses a bloom-player that does not parse in Chrome 54, and no release does yet (2.22.0 does not), so a beta or release build fails until 2.23.0 is released.

### Open decision

- Whether to ship updates over the air with `expo-updates`. It is configured, but builds do not check for an update as they start (`checkAutomatically: "NEVER"`), and [TODO.md](TODO.md) links it to asset errors on Android. The runtime version policy is part of this decision.
- On iOS: whether "Share Bloom Reader app" becomes a link to the App Store, and whether "Receive books via USB" and "Find lost books" exist there at all. The backend says which drawer items it has (`getAppVersion`), so the drawer leaves out what is decided against.
