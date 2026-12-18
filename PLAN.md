# Plan

Written 2026-11-19 and last updated 2026-12-17, after the dependencies were brought up to date (Expo 58, React Native 0.88, React 19, Vite 8, MUI 9, bloom-player 2.22, TypeScript 7).

The goal is an app that looks and behaves like the Android app Bloom Reader. [docs/android-reference](docs/android-reference/README.md) describes that app from its source and lists, feature by feature, where this project stands against it. The feature lists below are a summary; that folder is the detail.

There are four targets, and they ship in this order:

1. iOS, which has no Bloom Reader at all.
2. Windows. Nothing exists yet but a README in `packages/electron`.
3. Android, where this app will eventually replace Bloom Reader. People there have Bloom Reader until then.
4. Web, later. There is no web build that runs without the mobile app behind it. Before starting, find out who needs it, because people can already read online at Bloom Library.

Work that only one target needs waits for that target's turn.

The Android app has been run on an Android 13 emulator, as a release build and as a developer build with Metro: the sample book appears and opens, its pages turn, and Bloom Library loads. The release build has also downloaded a book from Bloom Library, listed it and opened it, with the `download-book` Maestro script. The iOS app has been run in the iPhone simulator by the iOS Simulator workflow: the sample book appears and opens, and its pages turn. A release build of the Android app has been run on ten phones on BrowserStack, Android 10 to 17 from Samsung, Google, Motorola, Huawei and OnePlus, by the `first-launch.yaml` Maestro flow: the logo and the sample book appear on every launch. No physical iOS device has been tried. The web app and Bloom Player were run in a desktop browser against the mock backend.

iOS appears to be slightly ahead of Android. The App Store Connect app already exists, the Google Play submission has not been started, and the device bugs in [TODO.md](TODO.md) are Android-only.

## 1. Still needed to be fully up to date

### Tooling

- Renew the expired Apple provisioning profile for the `alpha` build, and the certificate if that has expired too. Until then, no signed iOS build can be made. The Local Build workflow builds the Android app, and the Expo sign-in with the 2023 `EXPO_TOKEN` secret still works.
- Run the cloud build and publish workflows, which have not been run since they were updated.
- Reevaluate oxlint versus ESLint once typescript-eslint supports TypeScript 7 and higher. Oxlint comes with vite+ and works with TypeScript 7, but ESLint has more rules and plugins, and Expo provides a ready-made config for it.

## 2. Work left before shipping

### Prove that it runs

- Make developer builds and run them on a physical Android device and on an iOS device. Check book unzip, the WebView loading from `file://`, and the safe-area layout.

### Build the two missing targets

- Windows: create `packages/electron` with its own backend, an installer, code signing and auto-update. [bloompub-viewer](https://github.com/BloomBooks/bloompub-viewer) is the model, and [the README there](packages/electron/README.md) lists what to take from it.
- Web: write a browser backend for `IBloomReaderLiteApi` (store books, unzip them, serve them to Bloom Player), and decide where it is hosted. Only a mock backend exists.

### Features that only Android needs

- Reading the old Bloom folder.

### Features that are stubbed or missing on every target

- Delete book. `deleteBook` throws "not implemented".
- Download progress and "book added" messages. The UI for these is commented out.
- Point "Get more books" at bloomlibrary.org instead of alpha.bloomlibrary.org.
- Drawer: it does not close, and its menu items do nothing.
- Bookshelves. `openShelf` throws.
- Opening a `.bloompub` file sent to the app.
- Book list styling to match Bloom Reader, and a talking-book icon in place of the text "Talking Book".
- Telling the user when a book fails to open or startup fails. Both are silent.

### Localization through Crowdin

None of this is done. There is no Crowdin config, and `I18n.t` returns hard-coded English from a table in `packages/shared/src/i18n/i18n.ts`.

- Choose an i18n library that works in both the web app and the native layer, and load the JSON locale files with it. `en.json` and `fr.json` exist but nothing reads them.
- Move every UI string into `en.json`. Several are inline, such as "Get more books from our library".
- Add a Crowdin project, or add these files to an existing Bloom one, with upload and download in CI.
- Pick the UI language from the device, and pass it to Bloom Player.

### Behind the scenes

- Analytics. `BRAnalytics` is stubbed, and Bloom Player's analytics, book stats and page messages are ignored.
- Saving Bloom Player page data, so that a reader's place survives rotation and reopening.
- Error log writing and the "email error log" action.
- Validate messages arriving from the WebView. They are trusted as they come, and `originWhitelist` is `*`.

### Testing

- Unit tests for `shared` and for each backend. The only tests are those of the script that mobile injects into the WebView (`vp run test`).
- End-to-end tests on each platform that cover the same flows: first launch with the sample book, open and read, download from Bloom Library, delete, bookshelves, language switch.
- Choose a tool for each target: a browser driver for web, an Electron driver for Windows, and a device-level tool for iOS and Android that can see inside the WebView.
- Run them in CI. The iOS Simulator workflow runs two Maestro scripts from `packages/mobile/e2e`, only when someone starts it by hand. Decide which checks run on pull requests for all platforms together.

### Release

- Switch the app identifier from `org.sil.bloom.reader.preview` to the real one and generate credentials. The Android app Bloom Reader is `org.sil.bloom.reader`. To reach its users as an update, this app needs that same identifier, the same signing key, a higher version code, and a way to pick up the books that they already have.
- Google Play: the whole submission.
- App Store: screenshots and remaining metadata. `store.config.json` has the temporary name "BR Preview". `ascAppId` in `eas.json` is the App Store record of the old identifier `org.sil.bloomreaderlite.preview`; change it when the record for the new one exists.
- Android adaptive icon. The current icon is cropped.
- Windows: a signing certificate and a place to publish installers. SIL has a shared signing action, which bloompub-viewer uses.
- Web: domain, hosting and deployment.
- Set a real version number and decide how build numbers increase.

### Open decision

- Whether to ship updates over the air with `expo-updates`. It is configured, and [TODO.md](TODO.md) links it to asset errors on Android.
