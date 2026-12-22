[PLAN.md](PLAN.md) lists the work left before shipping, with the store submissions. These are small things beside it.

-   The Maestro flows in `packages/mobile/e2e` each hard-code the app id, so renaming the app can miss one (PR 31 did). Read the id from one place, such as a Maestro environment variable that the runner sets from `app.config.js`.
-   The status bar is white on Android; in the existing Bloom Reader it is `#4E4E4E`, like the app bar.
