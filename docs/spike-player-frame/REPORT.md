# Spike: Bloom Player in a frame over the book list (BL-17544)

Branch `BL-17544-spike-player-frame`. This is an experiment, not a feature: no PR. Run on 2026-12-21 on the
Android emulator (`F01_google_api33`, Android 13, system WebView), on monitor 1.

## What the prototype is

**Base.** The branch starts from the top of the feature stack (`BL-17544-f12-cutover`, PR 62), not from master.
Master has no shelves, selection, page data, pause/resume or reading analytics, so it could not answer question 2.
The stack already contains everything on master (PRs 45–48). The spike's own work is the four `SPIKE:` commits on
top; `git diff origin/BL-17544-f12-cutover` shows all of it (about 190 lines added and 45 removed, in 11 files).

**Before (the stack).** Opening a book sets `window.location.href` to `bloom-player/bloomplayer.htm`, so Bloom
Player replaces the book list in the one WebView. Closing a book makes the host load the book list again with a new
`visit` parameter.

**With the spike.**

- `packages/web/src/components/ReaderFrame.tsx` (new) shows Bloom Player in a full-screen, fixed `<iframe>` over the
  book list. The book list stays loaded underneath.
- Bloom Player posts each message to `window.parent`. `ReaderFrame` hears it as a `message` event from the frame. It
  handles `backButtonClicked` itself by closing the frame. It passes every other message to the host as a typed
  bridge call, `bloomPlayerMessage` (a zod union of `storePageData`, `sendAnalytics`, `updateBookProgressReport` and
  `logError`).
- The host sends Bloom Player its messages (`restorePageData`, `control` pause/resume) as a bridge event,
  `toBloomPlayer`. `ReaderFrame` posts that event's message into the frame.
- The book list tells the host when a book opens (once the frame has loaded) and when it closes (`setReading`). The
  host uses this for Android's Back button, for pause/resume, and for the close that sends the "Pages Read" report.
  Android's Back button while reading sends a `closeBook` event, and the book list closes the frame.
- In `WebviewHost.tsx`, `screenAt(activeUrl)`, the `visit` counter, `onLoadEnd`'s page-data restore and
  `bloomPlayerDeliveryScript` are no longer used. `showBookList` (Bloom Library's `go_home`, a file sent by another
  app) now closes the library and any open book instead of reloading the page.
- The book list's URL to Bloom Player gains `backButtonIcon=arrow` (see question 2).

## Question 1: does Bloom Player in a frame post to its parent?

**The premise is not what Bloom Player does.** Bloom Player never looks at `window.ReactNativeWebView`.
`sendMessageToHost` in `bloom-player/src/externalContext.ts` (master `ddbc4f2`, and the 2.22.0 bundle that the app
ships) tries `window.ParentProxy.receiveMessage`, then `window.webkit.messageHandlers.receiveMessage.postMessage`,
then `window.parent.postMessage(json, "*")`. Neither of the first two exists in the app's frame. The app's
`ParentProxy` goes only into pages that are not `file:`, and only into the main frame. On iOS, react-native-webview
names its handler `ReactNativeWebView`, not `receiveMessage`. So in a frame, Bloom Player posts to `window.parent`.

Android does expose `ReactNativeWebView` to frames. react-native-webview 14.0.1 registers it with
`WebViewCompat.addWebMessageListener(..., Set.of("*"), ...)` (`RNCWebView.java:268`), which covers every frame. This
does not matter for Bloom Player, which never uses it.

**What did go wrong, and the fix.** On the first run, every message from the frame (`hideNavBar`,
`reportBookProperties`, `sendAnalytics`, `updateBookProgressReport`) reached the host directly, by the old route.
None reached the book list's page. The cause: the host's bridge script replaces the book list's `window.postMessage`
with a function that posts to native with the bridge token (`WebviewUtil.ts`, `PostMessageWorkaround`). The frame and
the book list are both `file://` pages, which this WebView treats as one origin. So the frame's
`window.parent.postMessage` ran that replacement, and the page never got a `message` event.

The smallest fix is in this app, not in Bloom Player. Neither a Bloom Player URL parameter nor hiding
`ReactNativeWebView` affects this route. The bridge script now leaves `window.postMessage` alone. Instead it puts its
post function on `window.bloomReaderPostToNative`. The page's transport (`createWebViewPageTransport` in
`packages/shared/src/bridge/webView.ts`) takes that function once, as the page starts, and deletes it. That happens
before any frame exists, so Bloom Player cannot find it on its parent. After this change the log showed every
message arriving at the page (`[ReaderFrame] Bloom Player posted …`) and none reaching the host directly.

No bloom-player change is needed. Bloom Player's own Back control does need a URL parameter that it already has:
see question 2.

## Question 2: what works on Android with the frame

Test books: copies of the four sample books in `packages/mobile/assets/books`, three of each. One copy of each is
tagged `bookshelf:spike-shelf`, and a `Spike_shelf.bloomshelf` file makes the shelf. That gave 13 rows, enough to
scroll. The files were pushed into the app's `files/Books` with `adb root`.

| Check | What I did | What I saw |
|---|---|---|
| Book opens in the frame | Tapped a book | Bloom Player full screen over the list |
| Scroll kept | Scrolled the top level part way, opened a book, pressed Android Back | Same rows at the same offset (`03-scrolled.png` and `05-after-back.png` differ only in the clock). The page did not load again: no startup lines in the log |
| Shelf kept | Opened "Spike shelf", read its audio book, pressed Back | The shelf as before (`33-back-to-shelf.png` is byte-identical to `30-shelf.png`). A second Back went to the top level |
| Selection | — | Not applicable: while books are selected, a tap selects instead of opening a book. The selection lives in the page's state, which the frame no longer resets |
| Reading | Paged through "The Moon and the Cap" with Bloom Player's arrows | Works. adb `input swipe` moved only one page, and the arrows worked; I did not compare this with the stack build |
| Audio | Opened "235 One Grateful Leper 2", the narrated book | `dumpsys audio` showed the app's process start players on the narrated page and again after a page turn. A quiz's right-answer sound also played |
| Page data | Answered the quiz on page 12, closed the book, opened it again | `storePageData` came through the relay (4 messages). AsyncStorage then held `bloomreader.pageData:The_Moon_and_the_Cap.bloompub` = `{"p12.cbstate_1":"wasSelectedAtOnePoint", …}`. On reopening, `restorePageData` went into the frame, and the answer was checked again (`19-restored-quiz.png`) |
| Reading analytics | Read the book to the end, pressed Back | `sendAnalytics` ("BookOrShelf opened") came through the relay. When the book closed, the queue in AsyncStorage held "Pages Read" with `lastNumberedPageRead: true` and `readDuration: "98"` |
| Pause and resume | Home while narration played, then back to the app | `control` pause and resume went into the frame (logged). **However**, both arrived together when the app returned, not when it went to the background, and the audio played until then. The stack's own build (f08 APK, PR 58) behaves the same, so this is a bug that already exists in PR 52, not one that the frame causes: the host's `injectJavaScript` does not run while the app is in the background |
| Android Back | Back while reading, in the top level and in a shelf | Closes the book. The book list stays as it was |
| Bloom Player's own Back | Tapped the control at the top left | `backButtonClicked` came to the page, which closed the frame. The host was not involved |
| Back icon | — | In a frame, Bloom Player shows an ellipsis ("more") instead of the arrow, because it checks `window === window.top`. `backButtonIcon=arrow`, which bloom-player 2.22.0 already supports, brings the arrow back (`42-arrow.png`) |
| Bloom Library | "Get more books", then Back | The library opened in its own WebView, and Back returned to the list, as before |

Not tested: a link in a book that leaves the book (the host's `onShouldStartLoadWithRequest` sees frame navigations
too, but I did not follow one), iOS, Electron, and the old WebView (Chrome 54) of PR 54.

Messages that the relay refused: `hideNavBar`, `showNavBar` and `reportBookProperties`. The host ignores these on the
stack too. The existing Bloom Reader uses them for the system bars and the screen orientation
(`docs/android-reference/reader-and-library.md`, 1.11 and 1.12). When those are built, they are three more entries in
the `bloomPlayerMessage` union.

## Question 3: what goes away, and what Electron and the web build share

**Host code that goes** (on the stack, in `packages/mobile`):

- `screenAt` and the `Screen` that it works out from the WebView's URL. The host learns that a book is open from
  `setReading`. `backAction` stays, with `screen` coming from state.
- The `visit` counter and the URL parameter that forces the reload.
- `onLoadStart`'s resets (`setDrawerOpen(false)`, `wifiReceiver.stop()`). They exist because a page load used to mean
  the book list was new. With the frame, the book list loads once.
- `onLoadEnd`'s page-data restore, and `bloomPlayerDeliveryScript` (which checks the page's path). The book list
  posts into the frame instead.
- In `receiveMessage.ts`, the path for messages of Bloom Player's own: Bloom Player no longer posts to native. Every
  message that reaches the host is a bridge message from the book list, with the token. That simplifies PR 63
  ("Bloom Player gets only its own messages"), which then has nothing to restrict for Bloom Player.

**Bridge recovery calls** (in `contract.ts`, and the book list's calls to them):

| Call | Why it exists on the stack | With the frame |
|---|---|---|
| `getDownloads` when `DownloadBar` mounts | The list loads again after a book, maybe while a download runs | Goes. The bar stays mounted and hears every event |
| `takeArrivedBook` | The list may load after the books arrived | The reload case goes. The app-start race remains, because the list may still be loading when the import finishes, so the call stays or becomes a general "page ready" handshake |
| `importReceivedFile` + `fileReceived` | Same, for a file that another app sends | The same: the reload case goes, and the startup case stays |
| `takeFirstRunOffer` ("once") | The list mounts again after each book, and must offer only once | Can become a plain getter, asked once per app run |
| The shelf path in `sessionStorage` (`useShelfPath`) | The list loads again when a book closes | Plain React state |
| `setDrawerOpen`/`setSelecting`/`setShelfOpen` "each time the list loads" | Resets after a reload | No reloads to reset after. A further step, not done here, would replace all four with one rule: the host forwards Android's Back to the page, and the page says whether it handled it |

**Electron and the web build.** On the stack, Electron and a desktop browser show Bloom Player by navigating the
main window, as Android does. Nothing in them handles `backButtonClicked`, so a reader there cannot get back to the
list without reloading. With the frame, all three share:

- `ReaderFrame`: opening the book, closing it on Bloom Player's Back, and the relay;
- the book list's state across a book (scroll, shelf, highlight);
- the bridge contract for page data and analytics (`bloomPlayerMessage`, `toBloomPlayer`, `setReading`). Each
  backend then implements only storage and sending: the mock backend for the web build ignores them, and Electron's
  backend would implement them.

Electron then loses `destinationOf`'s check for `/bloomplayer.htm` (`navigation.mjs`), because the main window is
always the book list. A link inside the book frame does not fire the main window's `will-navigate`. Electron 45 has
`will-frame-navigate` for that, which Electron would need in place of the URL check.

## Question 4: `file://` or the app-owned origin

**The frame works with `file://`, as the app is today.** Everything above ran on `file://`.

**How the two changes interact.** The app-origin spike (`BL-17544-spike-app-origin`) serves the app's pages from
`https://appassets.androidplatform.net/www` and the open book from `https://book.appassets.androidplatform.net`. It
also edits `screenAt` and the bridge script's test for "an app page" to know the new origins.

- With the app origin, Bloom Player in a frame is still the same origin as the book list. So the same
  `postMessage` problem appears, and the same fix (the transport takes its post function and leaves
  `window.postMessage` alone) covers both.
- The frame removes much of what the origin change must adapt: `screenAt` and its "book" screen, the path check in
  `bloomPlayerDeliveryScript`, the `visit` parameter on the page URL, and Bloom Player as a second page that posts to
  native. After the frame, the host has one page URL to recognize, the book list's.
- The frame does not isolate the book list from Bloom Player: same-origin frames can reach each other's objects. That
  is the same exposure as today, where Bloom Player's page holds the bridge itself. Isolating book content is the
  origin spike's job (the book's own origin), and the frame does not get in its way.

**Order: the frame first.** It is smaller, it works on `file://` with no native code, and it deletes code that the
origin change would otherwise have to change and test.

## Recommendation

**Do it now, as one PR on top of the stack (after PR 62), not by rewriting PRs 49–62.** The frame removes a whole
class of reload-recovery code. Every PR from 49 on adds some of that code, so the reviewers of those PRs should know
the code will go. However, rewriting 14 PRs that are already up for review costs more than deleting the code in one
follow-up PR, which also gives reviewers a single place to check the new design.

What it changes in the feature PRs, if they are left as they are and the frame PR follows them:

- **PR 49** (downloads): `getDownloads` on mount is deleted.
- **PR 52** (reader): pause/resume and page data move from `injectJavaScript` into the page to `toBloomPlayer`. The
  late pause in the background is a separate bug, in either design.
- **PR 53** (drawer): the `onLoadStart` reset of the drawer is deleted.
- **PR 55** (shelves): `useShelfPath` drops `sessionStorage`.
- **PR 57** (open files) and **PR 62** (lost books): `importReceivedFile`, `takeArrivedBook` and
  `takeFirstRunOffer` keep only their startup role, and lose their "after a reload" wording.
- **PR 60** (analytics): `readingReport` is unchanged; it is fed through `bloomPlayerMessage` instead of
  `receiveMessage`.
- **PR 63** (bridge hardening, not in the stack): its Bloom Player access path is deleted.
- **Electron**: Bloom Player's Back works there for the first time. Links in a book need `will-frame-navigate`.

**Rough cost: 2 to 3 days** for the PR on top of the stack. That covers `ReaderFrame` with component tests (the
relay, the Back paths, posting into the frame), the host changes with unit tests, deleting the recovery code and its
tests, checking the Maestro reading flow (`e2e/read-sample-book.yaml` taps Bloom Player's "Back" arrow, which needs
`backButtonIcon=arrow`, and it may see the book list under the frame until decision 6 is made), the Electron link handling, and a run on Android
and iOS. The orientation and system-bar messages are extra, and are needed in either design.

## Decisions to confirm

1. **When and how:** one PR on top of PR 62 (recommended), or fold the change into PRs 49–62, or wait until the
   stack has merged.
2. **Order with the app origin:** the frame first (recommended), then the origin.
3. **`backButtonIcon=arrow`:** Bloom Player in a frame otherwise shows an ellipsis. It needs bloom-player 2.22.0 or
   later, which the app already uses.
4. **The relay's message set:** relay only what the host handles (today `storePageData`, `sendAnalytics`,
   `updateBookProgressReport` and `logError`), and add `reportBookProperties`, `showNavBar` and `hideNavBar` when
   orientation and the system bars are built.
5. **Back handling:** keep the host's flags (`setSelecting`, `setDrawerOpen`, `setShelfOpen`, now `setReading`), or,
   as a follow-up, have the host forward Back and let the page answer whether it handled it.
6. **Accessibility under the frame:** while a book is open, mark the book list `inert` or `aria-hidden`, so that
   TalkBack and Maestro cannot reach it (as the stack already does for the WebView under Bloom Library).
7. **The late pause in the background** (in PR 52, in either design): it needs its own card.

## How to run the prototype

1. `vp install` and `vp run build` in the repo root.
2. Build a release APK as `docs/testing-on-real-phones.md` says ("Build an APK"), in a short-path worktree, with
   `gradlew assembleRelease -PreactNativeArchitectures=x86_64`.
3. Start the emulator with `vp run emulator` in `packages/mobile`, install the APK with `adb install -r`, and open a
   book. The log lines `[ReaderFrame] Bloom Player posted …` and `[spike] Bloom Player relayed …` show the relay.

The last tidy-up commit (unused imports and state, and two tests in `WebviewUtil.test.ts` that now check the new
hand-off function in place of `window.postMessage`) was built and passed lint and the unit tests. It was not run
on the emulator again.
