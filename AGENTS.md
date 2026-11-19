# Agent instructions for BloomReader-Lite

## The Android app is the specification

This project takes the Android app Bloom Reader (https://github.com/BloomBooks/BloomReader) to iOS, web and Windows. The goal is an app that looks and behaves like the Android one.

- Before you build or change anything that a user sees or that affects how books are stored, opened, downloaded or reported, read the matching section of `docs/android-reference/`. Start with `docs/android-reference/README.md`.
- Copy values from there: sizes, colours, strings, URL parameters, message names. Do not choose your own.
- When those documents do not answer the question, read the Android source. If it is not at `../BloomReader`, clone it there.
- When you make this project differ from the Android app on purpose, record the difference and its reason under "Deliberate differences" in `docs/android-reference/README.md`.
- When your change closes a gap, update the comparison tables in that README in the same change.

## Running things

- Use `corepack yarn`, not a bare `yarn`. The packages pin yarn 1.22 in `packageManager`; a newer yarn rewrites `yarn.lock`.
- Each package under `packages/` installs on its own. There is no workspace.
- Web app in a desktop browser: in `packages/web`, `corepack yarn mock-data`, then `corepack yarn dev`.
- Mobile checks that need no device: in `packages/mobile`, `corepack yarn build`, `npx expo-doctor`, `npx expo export --platform all`.

## Plan

`PLAN.md` lists the work left before shipping to iOS, Android, web and Windows.
