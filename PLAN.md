# Plan

The goal is an app that looks and behaves like the Android app Bloom Reader, "the existing Bloom Reader", and that will replace it. This file is only the roadmap: the order of the work. The details are in these files:

- [docs/targets/android.md](docs/targets/android.md), [docs/targets/ios.md](docs/targets/ios.md) and [docs/targets/electron.md](docs/targets/electron.md): for each target, what is built, how it differs, what nobody has run yet, and what is left to do.
- [docs/decisions.md](docs/decisions.md): every decision, made or pending.
- [docs/research](docs/research): the research reports behind the decisions.
- [docs/android-reference](docs/android-reference/README.md): what the existing Bloom Reader does, which is the specification.

## The order of the targets

Work that only one target needs waits for that target's turn.

### 1. Android

Bring the app close to feature complete, which means that it matches the existing Bloom Reader. The [feature status](docs/targets/android.md#feature-status) shows how close it is, and the [to-do list](docs/targets/android.md#to-do) starts with what is still missing. People on Android have the existing Bloom Reader until this app replaces it, so the other targets do not wait for that release.

### 2. iOS

Give iPhones a Bloom Reader, which they do not have today. The [to-do list](docs/targets/ios.md#to-do) starts with what a first TestFlight build needs.

### 3. Electron on Windows

Give the desktop app its backend, and then let it replace BloomPUB Viewer. The [Electron plan](docs/research/plan-electron.md#5-the-prs-in-order) has the PRs in order. macOS and Linux come later.

### Later: the web

There is no web build that runs without the mobile app behind it. Before starting, find out who needs one, because people can already read online at Bloom Library. It would need a browser backend for the bridge's contract (`packages/shared/src/bridge`) that stores books, unzips them and serves them to Bloom Player, running in the frontend's page and joined to it by `createInProcessTransportPair`, as the mock backend is. It would also need a domain, hosting and deployment.

## Release

Every target shares the work under [Before release](docs/targets/android.md#before-release), [Localization through Crowdin](docs/targets/android.md#localization-through-crowdin) and [Testing](docs/targets/android.md#testing) in the Android file, because Android needs it first. Each target file has its own release steps. The app keeps the name "BR Preview" until it is ready to replace the existing Bloom Reader; [Release](docs/targets/android.md#release) in the Android file says what that change takes.
