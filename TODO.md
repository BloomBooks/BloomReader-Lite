# UI

-   Back button functionality - from Bloom Player, Find on BLORG
-   Delete book functionality
-   Find on BLORG: Snacks/toasts or other UI affordances for the download progress and to let them know when the download is completed
-   Change the status bar color
-   AppBar needs some padding - amount TBD
-   Android - bloom-reader-against-dark.png logo in AppBar doesn't load (broken image icon appears in its place)
    -   Note: After adding expo-updates, I see (in AndroidStudio Logcat) errors like "Failed to copy asset null" and "Failed to download asset with key 8e3a10e157f75ada21ab742c022d5430". Could very possibly be related to this!
    -   Note: I added a temporary console.info when setAppReady is set to true, but I don't see it printing out! But it's surely happening. I wonder what that means.
-   Android - status bar needs to be moved down
-   Android - it seems to me the sample book doesn't always load?
-   Drawer needs to be closed
-   Drawer menu items need to be implemented
-   Bookshelves need to be implemented
-   Android App Icon - It's slightly cut off (too zoomed in) compared to the native BloomReader version
-   Books in the BookList need their styling to match the original version BloomReader
-   I'm sure other things...

# Other

-   Add unit tests

-   Google Play Store submission:

    -   Needs to be done in its entirety.

-   Apple App Store submission:
    -   Fill out remaining information on AppStoreConnect website like screenshots, etc.
    -   When ready to do it for real, create a real app with bundle identifier "org.sil.bloomreaderlite" instead of "org.sil.bloomreaderlite.preview"
