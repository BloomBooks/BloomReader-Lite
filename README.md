# BloomReader-Lite

The cross-platform version of [Bloom Reader](https://github.com/BloomBooks/BloomReader). The goal is an app that looks and behaves like the Android app, and that will replace it. Until then it is called "BR Preview".

`packages/shared`, `packages/web`, `packages/mobile` and `packages/electron` are one pnpm workspace, managed with [Vite+](https://viteplus.dev/guide/) (`vp`). `packages/electron` is the desktop app, built with Electron, and Windows is its first platform; so far it only shows the web frontend in a window. See [its README](packages/electron/README.md).

# Getting Started

Install [Vite+](https://viteplus.dev/guide/), then in the root of the repo:

```bash
vp install
vp run build # shared, then web, then mobile
vp run lint
vp run test
vp run dev   # the web app in a desktop browser (run `vp run mock-data` in packages/web once first)
```

[PLEASE CLICK HERE ](https://github.com/BloomBooks/BloomReader-Lite/blob/master/packages/mobile/README.md) to read the mobile package's README for detailed instructions on getting started

### Environment Setup

You can either open one VSCode window to edit all the packages, or you can open up one VSCode window per package. It's up to you.
