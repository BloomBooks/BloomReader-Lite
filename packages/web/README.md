# @bloom-reader/web

The web-based frontend of the app, which the mobile app shows in a WebView and which also runs in a browser.

It asks a backend for everything native through the bridge in [packages/shared/src/bridge](../shared/src/bridge): `src/api/backend.ts` makes the client, and chooses the transport for the platform.

## Build Loop

Normally you can just start it by running the steps in [packages/mobile](https://github.com/BloomBooks/BloomReader-Lite/blob/master/packages/mobile/README.md) instead (to test E2E on a mobile device).

## Local Development

To debug the web app only on your computer, you can use `vp run dev`. This can be handy to debug CSS or other issues where a browser inspector is handy, but an inspector is not available in the E2E context (e.g. for the mobile app, Expo Dev Client can give you an inspector for the native elements but you can't debug inside the webview).
With `dev=1` in the URL, [MockBackend.ts](src/api/MockBackend.ts) answers the frontend's requests in the page itself. Its handlers are checked against the bridge's contract.
Only a development build (`vp run dev`) has it; the app that ships ignores `dev=1`.
Run `vp run mock-data` once to unpack the sample book into ./mock-data/Books/, where the mock backend looks for it. Then run `vp run dev` and open http://localhost:5173/?dev=1

## Styling

The current thought is to make the design more or less consistent with the look of the original Android app (i.e., rely on Material UI). Since we're going to be on both mobile + desktop platforms, and this is a web-technology based app, and it will be hosting BloomLibrary as a substantial part of the app anyway, we're planning to rely on Material-ish designs rather than try to emulate native look and feel on mobile

## Other Notes

In implementing the functionality, it is helpful to look at bloompub-viewer-RN and BloomReader-RN, which often will have existing implementations that parallel what needs to go in here. The original BloomReader repo will sometimes be helpful too.

## Tests

`vp run test` runs the unit and component tests (`src/**/*.test.ts(x)`). They render into happy-dom, which `vite.config.ts` sets as their environment.
