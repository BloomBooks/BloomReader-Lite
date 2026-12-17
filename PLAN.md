# Plan

Written 2026-11-19, after the dependencies were brought up to date (Expo 58, React Native 0.88, React 19, Vite 8, MUI 9, bloom-player 2.22, TypeScript 6).

The goal is an app that looks and behaves like the Android app Bloom Reader. [docs/android-reference](docs/android-reference/README.md) describes that app from its source and lists, feature by feature, where this project stands against it. The feature lists below are a summary; that folder is the detail.

Shipping means shipping to four targets: iOS, Android, web and Windows. Two of those targets do not exist yet. There is no web build that runs without the mobile app behind it, and `packages/electron` is only a README.

The Android app has been run on an Android 13 emulator, as a release build and as a developer build with Metro: the sample book appears and opens, its pages turn, and Bloom Library loads. No physical device has been tried, and the iOS app has only been bundled, never run. The web app and Bloom Player were run in a desktop browser against the mock backend.

iOS appears to be slightly ahead of Android. The book download handler only fires on iOS, the App Store Connect app already exists, the Google Play submission has not been started, and every device bug in [TODO.md](TODO.md) is Android-only.

## 1. Still needed to be fully up to date

### Tooling

- Move from yarn 1 to vite+ (`vp`) with one workspace for all packages. That removes the `link:` dependencies, and the `cd ../shared && yarn` scripts.
- Confirm that Expo's Metro and EAS Build work under the vite+ workspace. Workspaces were abandoned in 2023 because of hoisting problems with Expo.
- Move to TypeScript 7, and to ESLint 10 in mobile, once typescript-eslint and Expo's lint config support them.
- Run the updated CI workflows, replace the 2023 `EXPO_TOKEN` secret if it has expired.
- Delete the stale dependabot branches on origin.

### Mobile

- Move off `expo-file-system/legacy` to the current `File`/`Directory` API. Seven files use the legacy one.
- Restructure how the WebView ref is shared, so that the React 19 lint rule `react-hooks/refs` can be turned back on. The ref travels through `BloomContext`.
- Update `eas.json`: minimum CLI version and `appVersionSource`.
- Clear the lint warnings (37 at the time of writing).

### Web

- Remove the leftover Vite template styling (`App.css`, `index.css`, `vite.svg`) and the MUI 4 workarounds in the theme.

### Windows

- Delete `packages/electron-demo` (Electron 7, webpack 4) when the real Electron package exists. That also removes the Node 16 job from CI.

## 2. Work left before shipping

### Prove that it runs

- Make developer builds and run them on a physical Android device and on an iOS device. Check book unzip, the WebView loading from `file://`, and the safe-area layout.
- Check on a physical Android device for the two problems in [TODO.md](TODO.md) that do not occur on the emulator: the AppBar logo not loading, and the sample book sometimes not appearing.

### Build the two missing targets

- Web: write a browser backend for `IBloomReaderLiteApi` (store books, unzip them, serve them to Bloom Player), and decide where it is hosted. Only a mock backend exists.
- Windows: create `packages/electron` with its own backend, an installer, code signing and auto-update. [bloompub-viewer](https://github.com/BloomBooks/bloompub-viewer) is the model.

### Features that are stubbed or missing on every target

- Back button from Bloom Player to the book list.
- Delete book. `deleteBook` throws "not implemented".
- Downloading a book from Bloom Library on Android. The handler in `WebviewHost.tsx` only fires on iOS.
- Download progress and "book added" messages. The UI for these is commented out.
- Point "Get more books" at bloomlibrary.org instead of alpha.bloomlibrary.org.
- Drawer: it does not close, and its menu items do nothing.
- Bookshelves. `openShelf` throws.
- Opening a `.bloompub` file sent to the app, and reading the old Bloom folder on Android.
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

- Unit tests for `shared` and for each backend. The only tests are those of the script that mobile injects into the WebView (`yarn test` in `packages/mobile`).
- End-to-end tests on each platform that cover the same flows: first launch with the sample book, open and read, download from Bloom Library, delete, bookshelves, language switch.
- Choose a tool for each target: a browser driver for web, an Electron driver for Windows, and a device-level tool for iOS and Android that can see inside the WebView.
- Run them in CI. iOS needs a macOS runner.

### Release

- Switch the app identifier from `org.sil.bloomreaderlite.preview` to the real one and generate credentials.
- Google Play: the whole submission.
- App Store: screenshots and remaining metadata. `store.config.json` still says "Bloom Reader Preview".
- Android adaptive icon. The current icon is cropped.
- Windows: a signing certificate and a place to publish installers.
- Web: domain, hosting and deployment.
- Set a real version number and decide how build numbers increase.

### Open decision

- Whether to ship updates over the air with `expo-updates`. It is configured, and [TODO.md](TODO.md) links it to asset errors on Android.
