# @bloom-reader/electron

The desktop app: Electron around the `packages/web` frontend. Windows is its first platform; [docs/targets/electron.md](../../docs/targets/electron.md) says what it does, how it differs from the Android app, and what is left to do.

| Part | Where |
| --- | --- |
| The app's start, its window, and the messages to and from the page | `src/main.ts` |
| The answers to the frontend's requests: the shared flows of `packages/shared/src/backend`, with Node.js's files | `src/backend.ts`, `src/bookFiles.ts`, `src/downloader.ts` |
| The scheme `bloomreader:`, which serves the app's pages from one origin and the open book from another | `src/appScheme.ts`, `src/serveFile.ts` |
| Bloom Library, in two views over the book list: the bar and the site | `src/library.ts`, `assets/library-bar` |
| What a key, a mouse button or a link does | `src/navigation.ts` |

The page can reach the main process only through `src/preload.ts`, which carries the messages of the [bridge's contract](../shared/src/bridge/contract.ts) and the paths of files dropped on the window.

The app keeps its data in `%LOCALAPPDATA%\BR Preview`, or `BR Preview Dev` when it runs from this folder: `Books`, `Thumbnails`, `OpenBooks` for the book that shows, `config.json` for the settings, and `bloomreader-errors.log`.

## Running it

From this folder, after `vp install` in the repo root:

| Command | What it does |
| --- | --- |
| `vp run dev` | Builds `packages/shared`, `packages/web` and the main process, then runs the app with Electron from `node_modules`, in automation mode without taking focus (see below). |
| `vp run start` | Builds only the main process and runs the app, as a user would start it. |
| `vp run package` | Builds the frontend, then makes `release/BR-Preview-Setup-<version>.exe`, an unsigned NSIS installer, and `release/win-unpacked`, the app ready to run without installing. |
| `vp run build` | Type-checks, then bundles the main process and the two preloads into `dist`. |
| `vp run test` | Runs the unit tests (`src/*.test.ts`). |
| `vp run e2e` | Runs the packaged app under Playwright (`e2e/*.e2e.ts`), in automation mode without taking focus. Run `vp run package` first. Each test has a data folder of its own. The test tagged `@internet` opens the real Bloom Library; `vp run e2e --grep-invert '@internet'` leaves it out. |

## Runs that should not get in the way

The app takes two switches from BloomDesktop, so that a development or test run does not take the developer's focus or screen:

-   `--dont-disturb` shows the window without activating it.
-   `--data-folder=<path>`, with `--automation`, gives the run a data folder of its own. One app runs at a time for each data folder.
-   `--automation` lets the environment variable `BLOOM_AUTOMATION_MONITOR` place the window: `headless` or `0` puts it off every monitor, and a number from 1 puts it on that monitor, counting monitors from left to right (not as Windows Settings numbers them). Any other value, or none, leaves the placement to Windows.

A user who starts the app gets neither switch, so the window opens in front and focused. `src/windowPlacement.ts` works out the placement.

## Building and packaging

The [Windows Build](../../.github/workflows/build-windows.yml) workflow runs `package` and `e2e` on a Windows runner and uploads the installer, and the tests' output when one fails. It runs by hand and on pull requests that change this folder or the files it packages, such as `packages/web`.

[electron-builder](https://www.electron.build) packages the app, configured in `electron-builder.json5`. It builds the installer from a pnpm workspace without extra setup, and BloomPUB Viewer uses it, so its signing and installer settings can be copied from there.

The packaged app has the frontend in `resources/web`, a copy of `packages/web/dist`, and the sample book beside it. In development it reads both from their packages.

The main process is bundled by `vp pack` (`vite.config.ts`), because it uses the TypeScript of `packages/shared`. A preload runs in Electron's sandbox, which takes only one CommonJS file.

## What BloomPUB Viewer can teach us

These notes describe BloomPUB Viewer 2.3.3 (December 2026). Its maintainers ship it on Windows and Linux. It has settings for macOS, but nobody has checked them.

-   **Signing the Windows installer:** `.github/workflows/main.yml` uses the action `sillsdev/codesign/trusted-signing-action` with the secret `TRUSTED_SIGNING_CREDENTIALS`. The signer also changes the installer's file name, so the step that publishes it must look for the new name.
-   **Installer settings:** `electron-builder.json5` makes an NSIS installer for Windows and a `.deb` for Linux. electron-builder also reads `homepage` and `repository` from `package.json`. A build of an older copy of the viewer in this repo failed on Windows until `repository` was added.
-   **File types:** the same file registers `.bloompub`, `.bloomd`, `.bloom` and `.bloomSource`. `.bloompub` is listed in three spellings that differ only in upper and lower case.
-   **Opening a file on macOS:** macOS sends an event, not a command line, and it can arrive before the window is ready. See `src/main/index.ts`.
-   **Updates:** the viewer does not update itself. When it starts, `src/renderer/App.tsx` asks GitHub for the latest release, and if that is newer it shows a message that opens the download page. `src/main/autoUpdate.js` is sample code that nothing calls.
-   **Linux:** the `.deb` needs an AppArmor profile and install scripts, in `assets/deb`.
