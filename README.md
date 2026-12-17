# BloomReader-Lite

A cross-platform version of BloomReader (with reduced feature set)

`packages/shared`, `packages/web`, `packages/mobile` and `packages/electron` are one pnpm workspace, managed with [Vite+](https://viteplus.dev/guide/) (`vp`). `packages/electron` is the Windows app; so far it only shows the web frontend in a window. See [its README](packages/electron/README.md).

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
