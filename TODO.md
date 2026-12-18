# UI

-   Back button functionality - from Bloom Player, Find on BLORG
-   Delete book functionality
-   Find on BLORG: Snacks/toasts or other UI affordances for the download progress and to let them know when the download is completed
-   Change the status bar color
-   AppBar needs some padding - amount TBD
-   Android - status bar needs to be moved down
-   Drawer needs to be closed
-   Drawer menu items need to be implemented
-   Bookshelves need to be implemented
-   Android App Icon - It's slightly cut off (too zoomed in) compared to the native BloomReader version
-   Books in the BookList need their styling to match the original version BloomReader
-   I'm sure other things...

# Other

-   Add unit tests

-   The Maestro flows in `packages/mobile/e2e` each hard-code the app id, so renaming the app can miss one (PR 31 did). Read the id from one place, such as a Maestro environment variable that the runner sets from `app.config.js`.

-   Google Play Store submission:

    -   Needs to be done in its entirety.

-   Apple App Store submission:
    -   Fill out remaining information on AppStoreConnect website like screenshots, etc.
    -   The switch to the real identifier is under "Release" in PLAN.md.
