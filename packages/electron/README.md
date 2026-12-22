# @bloom-reader/electron

The desktop app: Electron wrapped around the `packages/web` frontend. Windows is its first platform; [docs/targets/electron.md](../../docs/targets/electron.md) says which platforms come later, and what is left to do. So far it is a shell. It opens a window that shows the frontend, and "Get more books" opens Bloom Library inside the app, under a bar with Back and My Books, as on Android. The keyboard goes to the library when it opens; Alt+Left and Alt+Home do what Back and My Books do, because a keyboard cannot Tab from the site into the bar, and so do a keyboard's own Back and Home keys and a mouse's Back button, which Windows sends to the window as app commands. The main process answers one of the frontend's requests, `openLibrary` (`src/bridge.mjs`, joined to the frontend's window by `src/preload.cjs`). No backend answers the others, so the book list stays empty and a download goes nowhere.

## Running it

From this folder, after `vp install` in the repo root:

| Command | What it does |
| --- | --- |
| `vp run dev` | Builds `packages/shared` and `packages/web`, then runs the app with Electron from `node_modules`, in automation mode without taking focus (see below). |
| `vp run start` | Runs the app without building the frontend first. |
| `vp run package` | Builds the frontend, then makes `release/BR-Preview-Setup-<version>.exe`, an unsigned NSIS installer, and `release/win-unpacked`, the app ready to run without installing. |
| `vp run build` | Type-checks the app's JavaScript against its JSDoc types with `tsc`, and emits nothing, because Electron runs the files as they are. `vp run -r build` at the repo root runs it with every other package's build. |
| `vp run test` | Runs the unit tests (`src/*.test.mjs`). |
| `vp run smoke-test` | Launches `release/win-unpacked/BR Preview.exe` in automation mode without taking focus, and saves a picture of the window to `release/smoke-test.png` (or to the path given as its argument). It checks that the book list renders and that Bloom Library works inside the app; the list of checks is at the top of `src/smokeTestHarness.mjs`. Run `vp run package` first. |

## Runs that should not get in the way

The app takes two switches from BloomDesktop, so that a development or test run does not take the developer's focus or screen:

-   `--dont-disturb` shows the window without activating it.
-   `--automation` lets the environment variable `BLOOM_AUTOMATION_MONITOR` place the window: `headless` or `0` puts it off every monitor, and a number from 1 puts it on that monitor, counting monitors from left to right (not as Windows Settings numbers them). Any other value, or none, leaves the placement to Windows.

A user who starts the app gets neither switch, so the window opens in front and focused. `src/windowPlacement.mjs` works out the placement.

## Building and packaging

The [Windows Build](../../.github/workflows/build-windows.yml) workflow runs `package` and `smoke-test` on a Windows runner and uploads the installer and the picture. It runs by hand and on pull requests that change this folder or the files it packages, such as `packages/web`.

[electron-builder](https://www.electron.build) packages the app, configured in `electron-builder.json5`. It builds the installer from a pnpm workspace without extra setup, and BloomPUB Viewer uses it, so its signing and installer settings can be copied from there.

The packaged app loads the frontend from `resources/web`, a copy of `packages/web/dist`; in development it loads `packages/web/dist` itself. See `src/main.mjs`. The entry point is `src/index.mjs`, which loads the smoke test's in-app half, `src/smokeTestHarness.mjs`, only when `scripts/smokeTest.mjs` asks for it.

## What to build

-   A backend: handlers for the methods of the bridge's contract ([packages/shared/src/bridge](../shared/src/bridge/contract.ts)), given to `createServer` with a transport over the messages that `src/preload.cjs` already carries between the frontend's window and the main process. It takes the place of `src/bridge.mjs`. The handlers can start from `noFeatureHandlers` in the same folder, which answers for the features that the desktop app does not have.
-   Signing and updates. [docs/targets/electron.md](../../docs/targets/electron.md) says what each needs.

The rules for the books, such as reading `meta.json`, choosing a book's HTML file and changing the collection, are in [packages/shared/src/books](../shared/src/books); a backend reads and writes the files and calls them. The frontend names each book by an id that the backend gives it, never by a path. [packages/mobile](../mobile) shows what a backend is responsible for. [BloomPUB Viewer](https://github.com/BloomBooks/bloompub-viewer) shows how to do it in Electron.

## What BloomPUB Viewer can teach us

These notes describe BloomPUB Viewer 2.3.3 (December 2026). Its maintainers ship it on Windows and Linux. It has settings for macOS, but nobody has checked them.

-   **Signing the Windows installer:** `.github/workflows/main.yml` uses the action `sillsdev/codesign/trusted-signing-action` with the secret `TRUSTED_SIGNING_CREDENTIALS`. The signer also changes the installer's file name, so the step that publishes it must look for the new name.
-   **Installer settings:** `electron-builder.json5` makes an NSIS installer for Windows and a `.deb` for Linux. electron-builder also reads `homepage` and `repository` from `package.json`. A build of an older copy of the viewer in this repo failed on Windows until `repository` was added.
-   **File types:** the same file registers `.bloompub`, `.bloomd`, `.bloom` and `.bloomSource`. `.bloompub` is listed in three spellings that differ only in upper and lower case.
-   **Opening a file from the desktop:** Windows gives the path on the command line. macOS sends an event instead, which can arrive before the window is ready. See `src/main/index.ts`.
-   **Serving a book to Bloom Player:** the viewer registers its own scheme, `bpub:`, and answers requests for the book's files. The scheme must be registered as both "standard" and "stream", or large files and some videos fail to load. The viewer must also handle HTTP range requests itself. See the comments in `src/main/index.ts` and `src/main/bpubProtocolHandler.ts`.
-   **Links to websites:** without extra code, Electron opens them in a window of its own. `src/main/index.ts` sends them to the user's browser.
-   **Fonts:** files that the app loads at run time are in a different place in a packaged app than in development. The viewer once shipped without its fonts because of this, so its workflow now checks that the installer's contents include them.
-   **Updates:** the viewer does not update itself. When it starts, `src/renderer/App.tsx` asks GitHub for the latest release, and if that is newer it shows a message that opens the download page. `src/main/autoUpdate.js` is sample code that nothing calls.
-   **Linux:** the `.deb` needs an AppArmor profile and install scripts, in `assets/deb`.
