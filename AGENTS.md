# Agent instructions for BloomReader-Lite

## The Android app is the specification

This project takes the Android app Bloom Reader (https://github.com/BloomBooks/BloomReader) to iOS, web and desktop. The goal is an app that looks and behaves like the Android one.

- Before you build or change anything that a user sees or that affects how books are stored, opened, downloaded or reported, read the matching section of `docs/android-reference/`. Start with `docs/android-reference/README.md`.
- Copy values from there: sizes, colours, strings, URL parameters, message names. Do not choose your own.
- When those documents do not answer the question, read the Android source. If it is not at `../BloomReader`, clone it there.
- When you make this project differ from the Android app on purpose, record the difference and its reason under "Deliberate differences" in `docs/android-reference/README.md`, and add a row with the decision to "How this app differs from the existing Bloom Reader" in `docs/targets/android.md`.
- When your change closes a gap, update the comparison tables in that README, and mark the row in `docs/targets/android.md` Matched, in the same change.

## Running things

- Use vite+ (`vp`, https://viteplus.dev/guide/) from the repo root: `vp install`, `vp run build`, `vp run lint`, `vp run test`. `packages/shared`, `packages/web` and `packages/mobile` are one pnpm workspace with one `pnpm-lock.yaml`. Do not run yarn or npm in them.
- `pnpm-workspace.yaml` holds back package versions younger than 7 days. Wait for them, or lower the requested range; do not add exclusions. `expo-doctor` then reports Expo patches that are too new to install, which is expected.
- In `.github/workflows` and `.github/actions`, pin every action from another repo to a full commit hash, with its version in a comment: `uses: actions/checkout@<40-character hash> # v7.0.1`. A tag such as `@v7` can be moved to different code at any time. Pin tools that a workflow installs to an exact version, never `latest`. Choose releases that are at least 7 days old, because the age rule in `pnpm-workspace.yaml` does not cover workflows. The steps that the Local Build and Cloud Build workflows share are in `.github/actions/prepare-mobile-build`; change them there.
- Run `eas-cli` with `vp run eas` in `packages/mobile`, after `vp install` in `tools/eas`. That folder is a pnpm project of its own; its `pnpm-workspace.yaml` says why, so do not add `eas-cli` to the main workspace. To update it, change both versions in `tools/eas/package.json`, run `vp install` there, and check whether each entry under `overrides` is still needed.
- Desktop app: `vp run dev` in `packages/electron` runs it, and `vp run package` then `vp run e2e` tests the packaged app with Playwright. `packages/electron/README.md` says how to keep its window out of the developer's way.
- Web app in a desktop browser: in `packages/web`, `vp run mock-data`, then `vp run dev`.
- Start the Android emulator with `vp run emulator` in `packages/mobile`, never with the SDK's `emulator` command: the script keeps the emulator off the developer's screen and focus. It runs until the emulator stops, so run it in the background and wait for its "has booted" line. `packages/mobile/README.md` ("Android emulator") says how, and how to run the Maestro scripts in `packages/mobile/e2e` on it.
- Mobile checks that need no device: `vp run build` in the repo root, then in `packages/mobile` `npx expo-doctor`, `npx expo export --platform all`.
- Testing on real Android phones, on the team's BrowserStack account, and reproducing bugs that show only when expo-updates does not serve the assets: see [docs/testing-on-real-phones.md](docs/testing-on-real-phones.md).

## About React useEffect

Before you write a `useEffect`, read `.claude/skills/react-useeffect`. If you then decide that an effect is warranted, add a comment that says why it is necessary.

When the effect should run only on mount (and optionally clean up on unmount), use the `useMountEffect` helper in `packages/shared/src/util/useMountEffect.ts` rather than a bare `useEffect(..., [])`. Every package imports it from `bloom-reader-shared/util/useMountEffect`. It states the "run on mount" intent, and it holds oxlint's one `react/exhaustive-deps` suppression, so no other code needs one.

## Backend logic takes a device

New backend logic takes the storage, files and native calls that it uses as a `device` argument, as `createFileOpener` and `createSharing` in `packages/shared/src/backend` do. Its tests then give it a fake device. Logic that more than one backend can use goes in that folder: the mobile app gives it Expo's files (`packages/mobile/src/storage`), and the desktop app gives it Node.js's (`packages/electron/src/backend.ts`).

## Plan

`PLAN.md` is the roadmap: the order of the targets (Android, iOS, Electron on Windows, and the web later). It has no lists of its own; these files do:

- `docs/targets/android.md`, `docs/targets/ios.md` and `docs/targets/electron.md` each hold a target's feature status, how it differs and why, what nobody has run on a device or emulator, and its to-dos. A PR that changes a feature updates the file of each target that it changes, in the same PR.
- `docs/decisions.md` is the one record of decisions, made and pending, including those made in chat. A PR that acts on a decision updates it in the same PR. A decision that Andrew calls a UX question goes in its section "UX questions for the designer" as well as in its own row.
- `docs/research/` holds the research reports, as they were written. Where one disagrees with `docs/decisions.md`, the decision is right.

## How it works

`docs/how-it-works.md` explains the app in diagrams, each with a line or a table beside it. It describes master as it stands.

- When a commit changes a piece, a rule for the messages between the page and the host, a screen, how a book opens, a way that a book arrives or leaves, or how reading is counted, update the diagram and its table in the same commit. Most commits change none of these, and need not open the page.
- When a planned part is built, take away its "planned", give it the class of what it now is, and remove its row from the "Planned" part.
- Every link in a diagram is a verb phrase. Use the words that people and the app use: a diagram holds no file paths, API calls or field names.
- Write no line breaks in a flowchart's labels; they wrap by themselves.
- A node's color comes from its class (`:::ui`, `:::host`, `:::planned` and the others in the page's first table), which each diagram defines with `classDef`.
- GitHub draws zoom buttons over a diagram's top right and bottom right corners. After a change to a diagram, look at it on github.com, and move whatever a button covers.

## Issue tracker

Work is tracked in YouTrack (https://issues.bloomlibrary.org). A branch's card id is the prefix of its name, such as `BL-12345` in `BL-12345-electron-shell`. Reach YouTrack with the `youtrack-api` skill.
