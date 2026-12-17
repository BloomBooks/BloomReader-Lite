# @bloom-reader-lite/electron

The Windows app goes here: Electron wrapped around the `packages/web` frontend. Nothing is built yet.

## What to build

-   An Electron app that displays the frontend from [packages/web](../web).
-   A backend that implements [IBloomReaderLiteApi](../shared/src/api.ts) and talks to the frontend through [window.bloomReaderLite.toFrontend.respond() or .notify()](../web/src/api/Api.ts).
-   A job in [build-local.yml](../../.github/workflows/build-local.yml) that builds the installers. It can run beside the mobile jobs, because it needs nothing from them.

[packages/mobile](../mobile) shows what a backend is responsible for. [BloomPUB Viewer](https://github.com/BloomBooks/bloompub-viewer) shows how to do it in Electron.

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
