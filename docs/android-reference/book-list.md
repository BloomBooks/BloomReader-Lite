# Bloom Reader for Android: the book list screens

This file describes what the Android app (Java, repository `BloomReader`) shows and does on the book list screen, on the shelf screen, and in everything that the user reaches from them. The book reader screen, the Bloom Library browser and its downloads, WiFi and USB transfer, and analytics are described elsewhere and appear here only where the book list starts them.

## How sources are cited

All paths are relative to the root of the `BloomReader` repository.

- A Java file name alone, such as `MainActivity.java:537`, is under `app/src/main/java/org/sil/bloom/reader/`. Files cited as `models/...` are under `app/src/main/java/org/sil/bloom/reader/models/`.
- `res/...` is under `app/src/main/res/`.
- `AndroidManifest.xml` is `app/src/main/AndroidManifest.xml`. `build.gradle` is `app/build.gradle`.

Build conditions used below:

- `BuildConfig.DEBUG` is true for the `debug` build type (`build.gradle:74-76`).
- `BuildConfig.FLAVOR` is `alpha` or `production` (`build.gradle:81-100`). A `beta` flavor is commented out (`build.gradle:88-95`), but code still tests for it (`BloomReaderApplication.java:274`).
- `minSdkVersion` is 21 (`build.gradle:41`).

## The two screens and their shared layout

There are two list screens. `MainActivity` is the launcher activity (`AndroidManifest.xml:37-47`). `ShelfActivity` is a subclass of `MainActivity` (`ShelfActivity.java:27`) and uses the same layout, `res/layout/activity_main.xml` (`MainActivity.java:518`). Both use the theme `AppTheme.NoActionBar` (`AndroidManifest.xml:42`, `AndroidManifest.xml:276-278`).

`MainActivity` declares `android:configChanges="keyboardHidden|orientation|screenSize|screenLayout"`, so it is not recreated on rotation (`AndroidManifest.xml:40`). `ShelfActivity` has no such attribute (`AndroidManifest.xml:276-278`). `MainActivity` has `launchMode="singleTask"` (`AndroidManifest.xml:41`).

From top to bottom the layout contains (`res/layout/app_bar_main.xml:9-21`, `res/layout/content_main.xml:2-83`):

1. The app bar (a `Toolbar` inside an `AppBarLayout`).
2. A bar with id `searching_text`, which is `gone` by default (`res/layout/content_main.xml:15-35`). See "Code that nothing calls".
3. The list of books and shelves, a `RecyclerView` with id `book_list2`, white background `#FFFFFF`, bottom margin 16dp, filling the space above the button (`res/layout/content_main.xml:42-51`). It uses a vertical `LinearLayoutManager` (`MainActivity.java:1008`).
4. The button with id `get_more_books` inside a wrapper that has 6dp padding (`res/layout/content_main.xml:53-72`).
5. A `DownloadsView` with id `download_books` pinned to the bottom (`res/layout/content_main.xml:73-80`). Its contents belong to the Bloom Library downloads feature and are not described here. `MainActivity` calls `updateUItoCurrentState()` on it in every `onResume` (`MainActivity.java:801-802`).
6. While the library loads at startup, a text line and a progress bar that are added in code below all of the above (`InitializeLibraryTask.java:90-111`). See "Startup".

The content area background is `#FFFFFF` (`res/layout/content_main.xml:8-9`).

The navigation drawer (`NavigationView`, id `nav_view`) is a sibling of this content inside a `DrawerLayout` (`res/layout/activity_main.xml:2-33`).

## App bar

### On the main screen

- The bar is a `Toolbar` with height `?attr/actionBarSize` and background `?attr/colorPrimary` (`res/layout/toolbar.xml:5-8`). `colorPrimary` is `#4E4E4E` (`res/values/colors.xml:3`, `res/values/styles.xml:5`).
- The status bar background is `colorPrimaryDark`, also `#4E4E4E` (`res/values/styles.xml:9`, `res/values/colors.xml:4`).
- The `AppBarLayout` uses the theme `AppTheme.AppBarOverlay`, whose parent is `ThemeOverlay.AppCompat.Dark.ActionBar` (`res/layout/app_bar_main.xml:12`, `res/values/styles.xml:18`).
- No title text is shown: `setDisplayShowTitleEnabled(false)` (`MainActivity.java:526`).
- At the start edge is the drawer toggle that `ActionBarDrawerToggle` supplies. Its accessibility descriptions are "Open navigation drawer" and "Close navigation drawer" (`MainActivity.java:587-588`, `res/values/strings.xml:18-19`). Tapping it opens the navigation drawer.
- Next is an `ImageView` with id `bloom_icon` showing the drawable `bloom_against_dark`, at `wrap_content` size, with content description "Bloom Reader logo" (`res/layout/toolbar.xml:11-17`). The drawable is a vector with intrinsic size 178.635312168792dp by 46.261894538445dp (`res/drawable/bloom_against_dark.xml:5-6`) and uses the fill colours `#d65649` and `#ffffff` (`res/drawable/bloom_against_dark.xml:22`, `res/drawable/bloom_against_dark.xml:26`).
- Next is a `TextView` with id `shelfName`, start margin 5dp, `ems="10"`, text appearance `?attr/textAppearanceSearchResultTitle`, and empty text on the main screen (`res/layout/toolbar.xml:19-27`).
- There is no options menu. The code that would inflate one is commented out (`MainActivity.java:1159-1166`).

### On the shelf screen

`ShelfActivity` changes the same bar after `MainActivity.onCreate` has run (`ShelfActivity.java:31-66`):

- The drawer toggle is replaced by an up (back) arrow: `setDisplayHomeAsUpEnabled(true)` and `toggle.setDrawerIndicatorEnabled(false)` (`ShelfActivity.java:37`, `ShelfActivity.java:94-95`). Tapping the arrow calls `finish()`, which returns to the previous screen (`ShelfActivity.java:96-101`).
- The toolbar background is set to the shelf's colour, parsed from `"#"` plus the intent extra `background` (`ShelfActivity.java:44-45`).
- `shelfName` shows the intent extra `label` (`ShelfActivity.java:46-47`).
- `bloom_icon` shows the drawable `bookshelf` in place of the logo, with padding `(0, 0, 10, 0)` in raw pixels (`ShelfActivity.java:48-51`). The `bookshelf` vector is 38dp by 34dp with fill `#000000` (`res/drawable/bookshelf.xml:3-6`, `res/drawable/bookshelf.xml:9`).
- The label text, the back arrow and the bookshelf icon are all tinted with one colour, either `Color.WHITE` or `Color.BLACK` (`ShelfActivity.java:56-65`). The choice is made by `pickTextColorBasedOnBgColor` (`ShelfActivity.java:71-87`): it computes a luminance as `0.2126*R + 0.7152*G + 0.0722*B` after a gamma step, and returns black when the luminance is greater than 0.179, otherwise white. The channel values are computed as `r / 255`, `g / 255`, `b / 255` with integer operands (`ShelfActivity.java:72-75`), so each channel is 1 only when its 8-bit value is exactly 255 and 0 otherwise. As coded, black is chosen when green is 255 or red is 255, and white in every other case, including when only blue is 255 (0.0722 is less than 0.179).

## Book list items

Each row is inflated from `res/layout/book_list_content.xml` (`BookListAdapter.java:51-53`). The same row layout is used for books, shelves, and the two special items.

### Row layout

- The row is a horizontal `LinearLayout`, full width, `wrap_content` height, with a top margin of 16dp (`res/layout/book_list_content.xml:2-9`). There is no divider between rows.
- Thumbnail: an `ImageView` with id `imageView`, 64dp by 64dp, start margin 16dp, padding 2dp, `scaleType="fitCenter"`, default image `ic_bloomicon`, content description "Bloom icon" (`res/layout/book_list_content.xml:15-24`).
- To the right of the thumbnail is a vertical `LinearLayout` with top margin -2dp (`res/layout/book_list_content.xml:26-30`). It holds:
  - The title: a `TextView` with id `title`, `wrap_content` in both directions, start margin `@dimen/text_margin` = 16dp, `gravity="top"`, text appearance `?attr/textAppearanceListItem` (`res/layout/book_list_content.xml:32-38`, `res/values/dimens.xml:6`). No `maxLines` or `ellipsize` is set, so a long title wraps.
  - A horizontal row for feature icons with top padding `@dimen/feature_icon_padding` = 6dp (`res/layout/book_list_content.xml:41-45`, `res/values/dimens.xml:15`). It holds one icon, the speaker icon: an `ImageView` with id `icon`, width `wrap_content`, height `@dimen/feature_icon_size` = 10dp, start margin 16dp, drawable `ic_speaker`, content description "speaker icon to indicate a talking book" (`res/layout/book_list_content.xml:47-54`, `res/values/dimens.xml:14`).
- The `ic_speaker` vector has intrinsic size 24dp by 24dp, a 10 by 10 viewport, fill colour `#4e4e4e` and `fillAlpha` 0.4830918 (`res/drawable/ic_speaker.xml:1-4`).

### Row background

`BookListAdapter.AdjustItemAppearance` sets the row background on every bind (`BookListAdapter.java:79-84`):

| State | Background | Source |
|---|---|---|
| The item is in the current selection | `colorAccent` = `#DDDDDD` | `BookListAdapter.java:79-80`, `res/values/colors.xml:5` |
| Otherwise, the item's `highlighted` flag is true | `new_book_highlight` = `#80D8FF` | `BookListAdapter.java:81-82`, `res/values/colors.xml:13` |
| Otherwise | `Color.WHITE` | `BookListAdapter.java:83-84` |

The title text colour is the default colour of the text appearance, which the adapter captures on the first bind and restores on later binds (`BookListAdapter.java:75-78`).

### Which title is displayed

- The row shows `BookOrShelf.title` when it is not empty, otherwise `BookOrShelf.name` (`BookListAdapter.java:63-64`).
- For a book, `title` is the string value of the top-level `"title"` property of the `meta.json` entry inside the `.bloompub` file (`models/BookCollection.java:670-673`, `models/BookCollection.java:687-689`). The code does not choose among languages. It shows whatever single string `meta.json` holds in `"title"`.
- `name` is the file name with `.bloompub`, `.bloomd` and `.bloomshelf` removed (`models/BookOrShelf.java:65-70`, `IOUtilities.java:94-98`).
- If `meta.json` cannot be read or parsed, the exception is swallowed and the row shows the file name (`models/BookCollection.java:690-696`).
- For a shelf, see "Shelves".

### Thumbnail

For a book the thumbnail is set in two steps by `SetBookListItemViewExtrasTask` (`BookListAdapter.java:65`):

1. Synchronously, the image is set to `ic_bloomicon` on a fully transparent background (`SetBookListItemViewExtrasTask.java:77-80`). `ic_bloomicon` is a vector drawn as a stroke of colour `#d65649` with no fill (`res/drawable/ic_bloomicon.xml:1-7`).
2. On a background thread, `BookCollection.getThumbnail` looks for a cached image, and the result replaces the image if the row still shows the same book (`SetBookListItemViewExtrasTask.java:96`, `SetBookListItemViewExtrasTask.java:107-109`). If there is no thumbnail, `ic_bloomicon` stays.

How the thumbnail is found (`models/BookCollection.java:704-733`, `BloomFileReader.java:124-145`):

- The cache directory is `.thumbs` inside the local books directory (`models/BookCollection.java:38`, `models/BookCollection.java:735-747`). When it is created it also gets an empty file `.nomedia` and a subdirectory `no-thumbs` (`models/BookCollection.java:739-745`).
- A cached thumbnail is the file `.thumbs/<book name>` with no extension (`models/BookCollection.java:707`). If it exists and is not older than the book file, it is used (`models/BookCollection.java:709-715`).
- Otherwise the entry `thumbnail.png`, or failing that `thumbnail.jpg`, is extracted from the book and copied to `.thumbs/<book name>` (`BloomFileReader.java:27-28`, `BloomFileReader.java:131-137`).
- If the book has neither entry, an empty file `.thumbs/no-thumbs/<book name>` is created so that the book is not opened again for this purpose until the book file changes (`BloomFileReader.java:138-141`, `models/BookCollection.java:717-724`).
- A cached file that is older than the book file is deleted and the lookup is repeated (`models/BookCollection.java:710-713`, `models/BookCollection.java:719-722`).

### Speaker icon

- The speaker icon always occupies its place in the row. It is made visible or invisible through its image alpha: 0 at bind time, then 255 if the book has audio, otherwise 0 (`SetBookListItemViewExtrasTask.java:84-86`, `SetBookListItemViewExtrasTask.java:110-111`).
- It is never shown for a shelf, because the background step runs only for books (`SetBookListItemViewExtrasTask.java:40-45`).
- A book has audio when both of these are true (`BloomFileReader.java:101-122`): the text of the book's HTML file contains the string `audio-sentence` (`BloomFileReader.java:30`, `BloomFileReader.java:121`), and the zip has at least one entry whose name starts with `audio/` (`BloomFileReader.java:115`).
- The result is cached in the `SharedPreferences` file `org.sil.bloom.reader.BookMetaJson` as JSON `{"hasAudio": true|false}` under the key `<pathOrUri> - <last modified time>` (`models/BookOrShelf.java:22-23`, `models/BookOrShelf.java:93-108`, `models/BookOrShelf.java:116-119`).

### Shelf items

- Thumbnail: the `bookshelf` drawable, on a background colour parsed from `"#"` plus the shelf's `backgroundColor` (`SetBookListItemViewExtrasTask.java:70-76`). The 2dp padding of the `ImageView` makes the colour extend past the icon (`res/layout/book_list_content.xml:12-14`, `res/layout/book_list_content.xml:20`). If the colour string does not parse as a number the exception is caught and the background is left as it was (`SetBookListItemViewExtrasTask.java:72-76`).
- `backgroundColor` is the `"color"` property of the `.bloomshelf` JSON, a hex string without `#`. The default is `ffffff` (`BloomShelfFileReader.java:45`, `BloomShelfFileReader.java:52`).
- Label: the shelf's name, chosen as described under "Shelves".
- No speaker icon.

### The two special items

`BookCollection` can add two items that are not real files. They are `BookOrShelf` objects whose path ends in `.bloomshelf` and whose `specialBehavior` field is set.

| `specialBehavior` | Label (English) | When it is added | Source |
|---|---|---|---|
| `importOldBloomFolder` | "Check for Lost Books" | The public folder `Bloom` at the root of external storage exists, the app has no legacy storage permission, and the app has no Storage Access Framework permission for that folder | `models/BookCollection.java:268-273`, `models/BookCollection.java:336-342`, `res/values/strings.xml:86` |
| `loadExternalFiles` | "Show Books on SD Card" | A books directory on removable storage is in the list of directories, listing it returns no files (or null) while the app has no legacy storage permission, and the app holds no Storage Access Framework permission for it | `models/BookCollection.java:358-365`, `models/BookCollection.java:401-415`, `res/values/strings.xml:84` |

Appearance of a special item (`BookListAdapter.java:85-133`, `SetBookListItemViewExtrasTask.java:52-69`):

- The row background is the drawable `red_border`: a 1dp stroke of `colorBloomRed` (`#D65649`) with a 7dp corner radius and padding left 0dp, right 2dp, top 1dp, bottom 1dp (`BookListAdapter.java:105`, `res/drawable/red_border.xml:2-6`, `res/values/colors.xml:6`).
- The label text colour is `colorBloomRed` (`BookListAdapter.java:106`).
- The row's margins are set to 16dp left and right, 4dp top, 0 bottom (`BookListAdapter.java:93-102`, `BookListAdapter.java:110-112`).
- The thumbnail's margins are set to 0 (`BookListAdapter.java:119-122`).
- The label's top margin is set to 20dp, with 0 for the other three (`BookListAdapter.java:125-132`).
- For `loadExternalFiles` the thumbnail is the drawable `ic_sd_card` with 12dp padding on all sides (`SetBookListItemViewExtrasTask.java:52-63`). `ic_sd_card` is a 17dp by 21dp vector with fill `#D65649` (`res/drawable/ic_sd_card.xml:2-8`).
- For `importOldBloomFolder` the thumbnail is empty (`SetBookListItemViewExtrasTask.java:64-69`).

What tapping a special item does is under "Tap".

## Sort order

The visible list is sorted with `BookOrShelf.AlphanumComparator` each time it is rebuilt (`models/BookCollection.java:129`, `models/BookCollection.java:471`). The comparator (`models/AlphanumComparator.java:111-149`) applies these rules in order:

1. A null item sorts after a non-null item (`models/AlphanumComparator.java:115-120`).
2. An item whose `specialBehavior` is not null sorts before an item whose `specialBehavior` is null (`models/AlphanumComparator.java:122-125`).
3. Items are compared by `title` when `title` is not null, otherwise by `name` (`models/AlphanumComparator.java:129-138`). The test here is for null, while the display test is for empty (`BookListAdapter.java:63`), so an item whose `title` is the empty string is sorted by the empty string and displayed by `name`.
4. If that comparison gives 0, items are compared by `pathOrUri` with the same string comparison (`models/AlphanumComparator.java:140-148`).

Books and shelves are not separated. A shelf sorts among the books by its label.

The string comparison (`models/AlphanumComparator.java:152-199`):

- Each string is split into alternating runs of ASCII digits (characters 48 to 57) and runs of other characters (`models/AlphanumComparator.java:60-90`).
- Leading zeroes are removed from every run before comparison. A run made only of zeroes becomes `0` (`models/AlphanumComparator.java:92-105`, `models/AlphanumComparator.java:165`, `models/AlphanumComparator.java:169`).
- When both runs start with a digit, the shorter run sorts first, and runs of equal length are compared digit by digit (`models/AlphanumComparator.java:173-185`). So "Book 2" sorts before "Book 10".
- Otherwise, on Android 7.0 (API 24) and later the runs are compared with an ICU `Collator` for `Locale.ROOT` at `SECONDARY` strength, which ignores case and distinguishes accents (`models/AlphanumComparator.java:53-58`, `models/AlphanumComparator.java:187-188`). On earlier versions `String.compareToIgnoreCase` is used (`models/AlphanumComparator.java:189-191`).
- If all compared runs are equal, the shorter original string sorts first (`models/AlphanumComparator.java:198`).

## How duplicates are handled

There is no step that removes two list entries with the same title. Two different files with the same `title` both appear, ordered by path (rule 4 above). The code prevents duplicates at these points:

- **Same path.** `addBookOrShelfIfNeeded` returns the existing entry when an entry with the same `pathOrUri` exists (`models/BookCollection.java:79-85`).
- **`.bloomd` and `.bloompub` with the same base name.** `fixBloomd` renames a `.bloomd` file to `.bloompub`. If a `.bloompub` with that name already exists, the file with the later modified time is kept and the other is deleted (`models/BookCollection.java:622-638`). This runs on every file in the local books directory each time the library loads (`models/BookCollection.java:326-329`) and on each newly arriving path (`models/BookCollection.java:80`, `models/BookCollection.java:547`, `MainActivity.java:844`).
- **A browser download named `X (n).bloompub`.** After a file is copied in, `FixDuplicate` checks whether its name contains `(`. If so it takes the text before the last `(`, removes everything from the last space onward, and looks for `<that text>.bloompub` in the same directory. If that file exists and the `bookInstanceId` values in the two files' `meta.json` are equal, the older file is deleted and the new file is renamed to the older file's name (`models/BookCollection.java:563-593`, `models/BookCollection.java:607-616`). If the ids differ, or the other file does not exist, both are kept.
- **Importing a file whose name already exists in the local books directory.** `ensureBookOrShelfIsInCollection` returns "not added" without copying when the destination file exists and `destFile.lastModified() < lastModified(incoming)`, that is, when the existing copy is older than the incoming file (`models/BookCollection.java:537-543`). In every other case the incoming file is copied over the destination (`models/BookCollection.java:544-551`). The caller treats "not added" as success and does nothing further, so the book is not opened (`MainActivity.java:715-717`). The comment at `MainActivity.java:717` says "We already had this book (or a newer version of it)", which is the opposite of what the comparison tests. This document reports the code as written.
- **A file already inside the local books directory.** Nothing is copied and "not added" is returned (`models/BookCollection.java:519-521`).
- **Moving files from the old `Bloom` folder with legacy permission.** A file is skipped if a file with the same name already exists in the local books directory (`MainActivity.java:457-460`).
- **Moving files from the old `Bloom` folder through the Storage Access Framework.** A file is skipped if the local copy exists and its modified time is greater than or equal to that of the file in `Bloom` (`MainActivity.java:476-479`).
- **Books on the SD card.** If the whole `BloomExternal` folder is accessible, individually permitted books in it are not added a second time (`SAFUtilities.java:100-110`).

## Empty state

There is no view, text or image for an empty list. When the collection has no items the `RecyclerView` shows nothing and the rest of the screen is unchanged (`res/layout/content_main.xml:37-81`, `BookListAdapter.java:136-139`). In practice the list is not empty after an install, because a sample book is copied in (see "Sample book"). On a shelf screen the list is empty when no book or shelf carries the shelf's id.

## Buttons on the main screen

Apart from the app bar controls and whatever `DownloadsView` shows, the screen has one button.

- Id `get_more_books`. English label: **"Get more books from our library"** (`res/layout/content_main.xml:62-67`, `res/values/strings.xml:87`).
- Full width inside a wrapper with 6dp padding (`res/layout/content_main.xml:53-57`, `res/layout/content_main.xml:64`).
- Background: the `red_border` drawable (1dp `#D65649` stroke, 7dp corner radius) (`res/layout/content_main.xml:66`, `res/drawable/red_border.xml:2-6`).
- Text colour `colorBloomRed` = `#D65649` (`res/layout/content_main.xml:69`). The label is not forced to upper case, because `AppTheme` sets `android:textAllCaps` to false (`res/values/styles.xml:8`).
- A search (magnifying glass) icon, `ic_search`, at the left of the label: 24dp by 24dp, tinted `colorBloomRed` (`res/layout/content_main.xml:68`, `res/drawable-anydpi/ic_search.xml:2-9`).
- Padding 6dp, start padding 12dp (`res/layout/content_main.xml:70-71`).
- Tapping it starts `BloomLibraryActivity` (`MainActivity.java:537-544`).
- The same button is present on the shelf screen, because `ShelfActivity` runs the same setup (`ShelfActivity.java:32`, `MainActivity.java:115`).

## Tap

Tapping a row when nothing is selected calls `onBookClick`, which calls `openBook` (`BookListAdapter.java:142-147`, `MainActivity.java:1013-1016`). `openBook` does the first of these that applies (`MainActivity.java:1063-1096`):

1. If the item is no longer in the collection, nothing happens (`MainActivity.java:1064-1069`).
2. `specialBehavior` is `loadExternalFiles`: ask for permission to read the SD card (`MainActivity.java:1070-1073`).
   - On Android 10 (API 29) or earlier, the system permission request for `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE` is shown (`MainActivity.java:1111-1113`, `MainActivity.java:321-324`, `BaseActivity.java:44-49`). If both are granted the list is reloaded (`MainActivity.java:390-396`). If not, the dialog below is shown (`MainActivity.java:397-399`).
   - On Android 11 or later, a dialog is shown with title "Show Books on SD Card", message "Bloom Reader will need your permission to show the books on your SD Card. After you touch "OK", Android will open a window. Touch the button that looks like this:", the image `ic_use_this_folder`, and an "OK" button (`MainActivity.java:1119-1138`, `res/values/strings.xml:84-85`, `res/values/strings.xml:16`). Dismissing the dialog in any way, including by touching the image, opens the system folder picker at the app's external files directory (`MainActivity.java:1132-1157`). When the user picks a folder, the permission is persisted and the list is reloaded (`MainActivity.java:1679-1695`).
3. `specialBehavior` is `importOldBloomFolder`: run `GetFromBloomFolder(LostBooksWithoutReport)` (`MainActivity.java:1074-1077`, `MainActivity.java:1322-1353`).
   - On Android 10 or earlier, the system request for the two storage permissions is shown (`MainActivity.java:1344-1350`). If both are granted, books are moved in from the `Bloom` folder and the list is reloaded, which removes the item (`MainActivity.java:354-367`). If not, the dialog in the next step is shown (`MainActivity.java:372-377`).
   - On Android 11 or later, the "Select Bloom directory" dialog with the "To find lost books..." message is shown, then the system folder picker. After the user picks a folder, books are moved in, the list is reloaded, and the most recently modified new book is highlighted and scrolled to (`MainActivity.java:1352`, `MainActivity.java:1387-1389`, `MainActivity.java:1662-1676`).
   - No "No lost books found." toast is shown on this path (`MainActivity.java:1668-1672`).
4. The item is a file path and the file no longer exists: a long toast "%1$s is missing. It may have been on an sd card that was removed, or it may have been deleted." is shown with the file-derived name, the item is removed from the collection, and the list is refreshed (`MainActivity.java:1078-1085`, `res/values/strings.xml:53`).
5. The item is a shelf: start `ShelfActivity` with the extras `filter` = the shelf id, `label` = `bookOrShelf.name`, `background` = the shelf's colour string (`MainActivity.java:1087-1092`).
6. Otherwise: start `ReaderActivity` with the extras `bookPath`, `bookUri` when the book is a content URI, and `brandingProjectName` (`MainActivity.java:1093-1109`).

When one or more items are selected, a tap does not open anything. It toggles the tapped item in the selection (`BookListAdapter.java:148-156`).

## Long press and selection

### Entering selection

A long press on a row that is not selected adds it to the selection (`BookListAdapter.java:159-165`). If it is then the only selected item, `onBookLongClick` starts an `ActionMode` (`BookListAdapter.java:166-169`, `MainActivity.java:1018-1056`). Any row can be long-pressed, including shelves and the two special items, because every row gets the same listeners (`BookListAdapter.java:54-55`).

### What the action mode bar shows

- The bar overlays the app bar: the theme sets `windowActionModeOverlay` to true (`res/values/styles.xml:15`, `res/values-v21/styles.xml:7`).
- No title, subtitle or count of selected items is set (`MainActivity.java:1022-1027`).
- The menu `res/menu/book_item_menu.xml` supplies two items in this order (`res/menu/book_item_menu.xml:3-9`):
  1. id `share`, title "Share" (`res/values/strings.xml:12`), icon `ic_share` (24dp vector, fill `#FFFFFFFF`, `res/drawable/ic_share.xml:2-7`).
  2. id `delete`, title "Delete" (`res/values/strings.xml:3`), icon `ic_delete` (24dp vector, fill `#FFFFFFFF`, `res/drawable/ic_delete.xml:2-7`).
- The menu file sets no `showAsAction` attribute on either item (`res/menu/book_item_menu.xml:3-9`).
- The system supplies the control that closes the action mode. Closing it clears the selection (`MainActivity.java:1048-1052`).

### When Delete is visible

- When the action mode is created, Delete is visible only if the long-pressed item `isDeleteable()`, that is, its path starts with the local books directory (`MainActivity.java:1024`, `models/BookOrShelf.java:155-163`). Books read in place from an SD card and the two special items are not deleteable.
- After every later change to the selection, Delete is visible exactly when one item is selected (`BookListAdapter.java:196-198`, `BookListAdapter.java:210-212`). This later rule does not test `isDeleteable()`.
- Share is always present.

### Changing the selection

- A tap on an unselected row adds it. A tap on a selected row removes it (`BookListAdapter.java:149-155`).
- When the last selected item is removed, the action mode is closed (`BookListAdapter.java:192-194`, `MainActivity.java:1058-1061`).
- A long press on a row that is already selected does nothing (`BookListAdapter.java:162-164`).
- A long press on an unselected row while the action mode is already open adds the row and returns `false` from `onLongClick` (`BookListAdapter.java:165-170`).
- Selected rows have the background `#DDDDDD` (see "Row background").
- When the action mode ends, the selection is emptied and every `highlighted` flag is cleared (`BookListAdapter.java:178-182`, `BookListAdapter.java:249-263`).

### Share

Tapping Share calls `shareSelection()` and then closes the action mode (`MainActivity.java:1037-1040`). See "Sharing".

### Delete

Tapping Delete calls `deleteSelection()`. The action mode stays open until the user confirms (`MainActivity.java:1041-1043`). A confirmation dialog with the theme `SimpleDialogTheme` is always shown. Its buttons use the text colour `colorBloomRed` (`res/values/styles.xml:43-50`).

| Selection | Title | Message | Source |
|---|---|---|---|
| One book | "Delete from device?" | "%1$s will disappear from your device." with `getNiceName()` of the book: the `"title"` from `meta.json`, or if that is empty the file-derived name with each `+` replaced by a space | `MainActivity.java:994-996`, `res/values/strings.xml:4`, `res/values/strings.xml:6`, `models/BookOrShelf.java:80-86` |
| One shelf that contains nothing | "Delete from device?" | "The %1$s bookshelf will disappear from your device." with the shelf's `name` | `MainActivity.java:974-982`, `res/values/strings.xml:8` |
| One shelf that contains items | "Delete from device?" | "All %1$d books and shelves in the %2$s bookshelf will disappear from your device." where the number counts the shelf itself plus every book and shelf inside it at any depth, and the name is the shelf's `name` | `MainActivity.java:975-980`, `res/values/strings.xml:10`, `models/BookCollection.java:155-166` |

Buttons on all three: positive "Delete now" (`res/values/strings.xml:11`), negative the platform string `android.R.string.no` (`MainActivity.java:997-1003`, `MainActivity.java:983-990`).

On "Delete now":

- For a book: the file is deleted if it exists, and the item is removed from the collection (`MainActivity.java:997-1001`, `models/BookCollection.java:494-505`).
- For a shelf: the shelf file and every book and shelf inside it, at any depth, are deleted in the same way (`MainActivity.java:983-988`).
- The action mode is closed, which refreshes the list (`MainActivity.java:987`, `MainActivity.java:1000`, `BookListAdapter.java:178-182`).

No toast or other message follows a deletion. The cached thumbnail in `.thumbs` is not deleted by this code (`models/BookCollection.java:494-505`).

`deleteSelection()` also has a branch for more than one selected item, with the message built from `deleteExplanationShelf` using the count and the literal word "selected". A comment in the code says that the branch is unreachable because Delete is hidden when more than one item is selected (`MainActivity.java:946-971`).

## Shelves

### What a shelf is

A shelf is a file with the extension `.bloomshelf` in a books directory (`IOUtilities.java:52`, `models/BookOrShelf.java:72-74`). The file is JSON. The properties that the app reads are (`BloomShelfFileReader.java:44-74`, `models/BookCollection.java:661-689`):

| Property | Use |
|---|---|
| `id` (string) | The shelf id. Books and shelves refer to it. |
| `color` (string, hex without `#`) | Background colour of the shelf's thumbnail and of the shelf screen's app bar. Default `ffffff`. |
| `label` (array of objects, each mapping a language code to a string) | The shelf's display name. |
| `tags` (array of strings) | Tags of the form `bookshelf:<id>` place this shelf inside another shelf. |
| `title` (string) | If present it is stored in `BookOrShelf.title` (`models/BookCollection.java:687-689`), which the list row prefers over the name (`BookListAdapter.java:63`). |

A file chosen through "Open BloomPUB file" counts as a valid shelf only if it has a string `id`, a string `color` and an array `label` (`BloomShelfFileReader.java:29-41`).

### The shelf's name

`parseShelfJson` chooses the name as follows (`BloomShelfFileReader.java:53-66`): the device UI language is `Locale.getDefault().getLanguage()`. The `label` array is scanned in order. The first element that has a key equal to the UI language supplies the name and ends the scan. An element that has the key `en` supplies the name provisionally while the scan continues. If neither is found the name is the file name without `.bloomshelf` (`BloomShelfFileReader.java:19`).

### How a book lands on a shelf

- Each string in the `tags` array of a book's `meta.json` that starts with `bookshelf:` names a shelf id: the rest of the string, trimmed (`models/BookCollection.java:41`, `models/BookCollection.java:676-683`). A book can carry several such tags.
- The user cannot move a book to a shelf in the app. There is no code that writes `tags`.
- On the main screen (empty filter) an item is listed when none of its shelf ids matches the id of a `.bloomshelf` file that is present (`models/BookCollection.java:646-648`, `models/BookOrShelf.java:135-139`). A book tagged for a shelf whose `.bloomshelf` file is absent therefore appears on the main screen.
- On a shelf screen an item is listed when its shelf ids include that shelf's id (`models/BookCollection.java:649-651`, `models/BookOrShelf.java:129-131`).
- A book tagged for two shelves that both exist appears on both shelf screens.
- An item that is added singly while the app is running (a received, imported or downloaded book) is inserted into the list currently displayed whether or not it passes the current filter (`models/BookCollection.java:116-132`). It moves to its proper place the next time the filter is applied.

### Nesting

A shelf's own `tags` are read in the same way as a book's (`models/BookCollection.java:661-665`, `models/BookCollection.java:676-683`), so a shelf tagged `bookshelf:<id>` is listed inside the shelf with that id and not on the main screen. Tapping it opens another `ShelfActivity` on top of the current one (`MainActivity.java:1087-1092`). Depth is not limited. Sharing and deleting a shelf include nested shelves and their books recursively (`models/BookCollection.java:155-166`).

### The shelf screen

- It is the same list, button and behaviours as the main screen (tap, long press, share, delete), because `ShelfActivity` inherits them (`ShelfActivity.java:27`).
- Its app bar is described under "App bar: On the shelf screen".
- It uses the single shared `BookCollection` that the main screen created, and sets that collection's filter to its shelf id in every `onResume` (`ShelfActivity.java:104-118`, `MainActivity.java:769-770`). The main screen sets the filter back to the empty string in its own `onResume` (`MainActivity.java:810-812`).
- If the shared collection is null when the shelf screen is created, it builds and loads a new one in the same way as the main screen does at startup (`ShelfActivity.java:110-115`).
- The shelf screen's layout still contains the navigation drawer view, and `ShelfActivity` does not lock the drawer. It only removes the toggle from the app bar (`ShelfActivity.java:93-102`).
- Because `ShelfActivity.onCreate` calls `MainActivity.onCreate`, the startup steps of `MainActivity.onCreate` listed under "Startup" also run each time a shelf screen is created (`ShelfActivity.java:32`, `MainActivity.java:107-120`).

## Navigation drawer

The drawer is a `NavigationView`, 350dp wide, attached to the start edge, with item text colour and icon tint `colorPrimaryDark` = `#4E4E4E` (`res/layout/activity_main.xml:21-31`, `res/values/colors.xml:4`). After any item is handled the drawer closes, except as noted for the last two items (`MainActivity.java:1242-1244`).

### Header

Layout `res/layout/nav_header_main.xml`:

- Height `@dimen/nav_header_height` = 200dp (`res/layout/nav_header_main.xml:6`, `res/values/dimens.xml:13`).
- Background `side_nav_bar`: a linear gradient at angle 135 with start colour `#4E4E4E`, centre colour `#000000` and end colour `#000000` (`res/layout/nav_header_main.xml:7`, `res/drawable/side_nav_bar.xml:3-8`).
- Content is aligned to the bottom, with padding 16dp on all sides (`res/layout/nav_header_main.xml:8-13`, `res/values/dimens.xml:8-9`). On screens at least 820dp wide the left and right padding is 64dp (`res/values-w820dp/dimens.xml:5`).
- Theme `ThemeOverlay.AppCompat.Dark`, which gives light text (`res/layout/nav_header_main.xml:14`).
- First, the logo: `bloom_against_dark`, full width, 80dp high, top padding 16dp, `scaleType="fitStart"`, content description "Bloom Reader logo" (`res/layout/nav_header_main.xml:16-25`, `res/values/dimens.xml:12`).
- Below it, a horizontal row with top padding 10dp (`res/layout/nav_header_main.xml:27-31`) that holds a column of three text lines and, to their right, the SIL logo:
  1. Id `versionDate`, text appearance `TextAppearance.AppCompat.Body1` (`res/layout/nav_header_main.xml:40-48`). Text: `<versionName>, <build date>` where the date is formatted `dd MMM yyyy` from `BuildConfig.TIMESTAMP` (`MainActivity.java:558-562`, `MainActivity.java:639-653`). `versionName` is `<major>.<minor>.<release>`, with the suffix `-alpha` in the alpha flavor (`build.gradle:44`, `build.gradle:84`). Example: `3.4.0, 19 Nov 2026`. If the package info cannot be read, the line keeps its layout default "Bloom Reader" (`res/layout/nav_header_main.xml:47`, `MainActivity.java:648-650`).
  2. Id `playerVersion`, text appearance `TextAppearance.AppCompat.Caption` (`res/layout/nav_header_main.xml:50-58`). Text: `Bloom Player <version>`, where the version is read from the `"version"` line of the asset `bloom-player/package.json` (`MainActivity.java:564-568`, `MainActivity.java:655-674`). If that fails the line is empty.
  3. Id `bloomUrl`, one line, text "bloomlibrary.org" underlined, colour `colorBloomRed` = `#D65649` (`res/layout/nav_header_main.xml:60-68`, `res/values/strings.xml:78`). Tapping it opens `https://bloomlibrary.org` in the device's default browser app. If that throws, nothing happens (`MainActivity.java:1532-1544`).
  - Id `silLogo`: the SIL logo drawable `sil_glyph_logo_color___andika_v1_rgb`, 56dp wide, content description "SIL Global logo" (`res/layout/nav_header_main.xml:72-79`).

### Items, in order

Menu `res/menu/activity_main_drawer.xml`. The items are in three groups. No item is checkable (`res/menu/activity_main_drawer.xml:5`, `res/menu/activity_main_drawer.xml:48`, `res/menu/activity_main_drawer.xml:63`).

| # | Id | English label | Icon | Shown when | Source |
|---|---|---|---|---|---|
| 1 | `nav_get_wifi` | "Receive books via WiFi" | `ic_wifi_black_24dp` | always | `res/menu/activity_main_drawer.xml:6-9`, `res/values/strings.xml:72` |
| 2 | `nav_get_usb` | "Receive books via USB" | `ic_baseline_usb_24` | always | `res/menu/activity_main_drawer.xml:10-13`, `res/values/strings.xml:74` |
| 3 | `nav_share_app` | "Share Bloom Reader app" | `ic_share` | always | `res/menu/activity_main_drawer.xml:22-25`, `res/values/strings.xml:61` |
| 4 | `nav_open_bloompub_file` | "Open BloomPUB file" | `bookshelf` | always | `res/menu/activity_main_drawer.xml:28-32`, `res/values/strings.xml:62` |
| 5 | `nav_open_bloombundle_file` | "Open BloomBundle file" | `bookshelf` | always | `res/menu/activity_main_drawer.xml:33-37`, `res/values/strings.xml:63` |
| 6 | `nav_find_lost_books` | "Find lost books" | `bookshelf` | always | `res/menu/activity_main_drawer.xml:38-42`, `res/values/strings.xml:105` |
| 7 | `nav_test_location_analytics` | "Check Location Analytics" (hard-coded English) | none | only when `BuildConfig.DEBUG` is true or the flavor is `alpha`. Otherwise the item is removed. | `res/menu/activity_main_drawer.xml:43-46`, `MainActivity.java:532-535` |
| 8 | `nav_release_notes` | "Release Notes" | none | always | `res/menu/activity_main_drawer.xml:49-51`, `res/values/strings.xml:66` |
| 9 | `about_reader` | "About Bloom Reader" | none | always | `res/menu/activity_main_drawer.xml:52-54`, `res/values/strings.xml:67` |
| 10 | `about_bloom` | "About Bloom" | none | always | `res/menu/activity_main_drawer.xml:55-57`, `res/values/strings.xml:68` |
| 11 | `about_sil` | "About SIL" | none | always | `res/menu/activity_main_drawer.xml:58-60`, `res/values/strings.xml:69` |
| 12 | `analytics_status` | "Attempting to send reading stats..." | none | always | `res/menu/activity_main_drawer.xml:64-66`, `res/values/strings.xml:102` |
| 13 | `analytics_device_id_info` | empty, or "Stats ID: <device> (<project>)" | none | always present. It has text only when a project and device id are stored. | `res/menu/activity_main_drawer.xml:70-73`, `MainActivity.java:596-604` |

A comment in the menu file above item 4 says "Purposefully not localized for now because it is only displayed for alpha" (`res/menu/activity_main_drawer.xml:26-27`). The code removes only item 7 in non-alpha release builds (`MainActivity.java:533-535`), so items 4, 5 and 6 are shown in every build.

What each item does:

1. **Receive books via WiFi.** Starts `GetFromWiFiActivity` (`MainActivity.java:1193-1195`). When it returns `RESULT_OK` with a string array extra `newBooks`, each path is added to the collection and the last one is announced as a new book (`MainActivity.java:1621-1635`). See "When a book is added or updated".
2. **Receive books via USB.** Calls `GetFromBloomFolder(Usb)` (`MainActivity.java:1196-1197`). The steps, in order (`MainActivity.java:1322-1353`):
   - If the app has legacy storage permission, or has Storage Access Framework permission for the `Bloom` folder: a dialog with title "Receive books via USB", message "Bloom Reader is ready to receive books via USB cable from the Bloom Editor program" and an OK button (`MainActivity.java:1323-1337`, `MainActivity.java:1355-1362`, `res/values/strings.xml:74-75`). With legacy permission the public `Bloom` folder is created first if it is missing (`MainActivity.java:1325`, `IOUtilities.java:433-438`).
   - Otherwise, if the public `Bloom` folder does not exist: a long toast "Please send a book from Bloom Editor and then choose this command again" (`MainActivity.java:1338-1342`, `res/values/strings.xml:76`).
   - Otherwise, on Android 10 or earlier: the system request for the two storage permissions (`MainActivity.java:1344-1350`). If granted: the `Bloom` folder is created, its books are moved in, the "ready" dialog is shown, and the list is reloaded (`MainActivity.java:354-371`). If denied: the dialog in the next step (`MainActivity.java:372-377`).
   - Otherwise: a dialog with title "Select Bloom directory", message "To receive books via USB, you will need to give Bloom Reader permission to use the "Bloom" folder at the root of Internal Storage. Touch "USE THIS FOLDER"", the image `ic_use_this_folder` and an "OK" button (`MainActivity.java:1371-1412`, `res/values/strings.xml:88-89`). Dismissing it in any way, including by touching the image, opens the system folder picker at the `Bloom` folder (`MainActivity.java:1403-1422`, `SAFUtilities.java:37-39`). After the user picks a folder the permission is persisted, books are moved in, the list is reloaded, and the "ready" dialog is shown (`MainActivity.java:1640-1668`).
3. **Share Bloom Reader app.** Shows `ShareDialogFragment` (`MainActivity.java:1198-1200`). See "Sharing the app".
4. **Open BloomPUB file** and 5. **Open BloomBundle file.** Both call the same method, `ImportBloomReaderFile()` (`MainActivity.java:1203-1208`), which opens the system document picker with `ACTION_OPEN_DOCUMENT`, category `OPENABLE`, type `*/*` (`MainActivity.java:1258-1263`). When the user picks a file (`MainActivity.java:1266-1320`):
   - If the file name ends in `.bloombundle`, the bundle is imported (`MainActivity.java:1292-1295`). See "Importing a bundle".
   - Otherwise the file is validated: a name ending in `.bloomshelf` must be a valid shelf, and any other file must be a valid BloomPUB zip (`MainActivity.java:1297-1300`). If it is not valid, this message is shown: "This does not appear to be a Bloom Reader file. Try files ending with .bloompub, .bloombundle, .bloomshelf, or .bloomd." On Android 12 (API 31) or later, when the list is on screen, it is a `Snackbar` of long duration with up to 5 lines. Otherwise it is a long toast (`MainActivity.java:1301-1315`).
   - A valid file is imported with `importBookOrShelf(uri, true)` (`MainActivity.java:1316`). See "Importing one book or shelf".
   - If the picked file is inside `BloomExternal` on the SD card, read permission for it is persisted and the file is read in place (`MainActivity.java:1274-1288`, `models/BookCollection.java:523-534`).
6. **Find lost books.** If the app already has Storage Access Framework permission for the `Bloom` folder, it moves books from that folder at once (`MainActivity.java:1209-1211`). Otherwise it shows the "Select Bloom directory" dialog with the message "To find lost books, you will need to give Bloom Reader permission to use the "Bloom" folder at the root of Internal Storage. Touch "USE THIS FOLDER"", then the system folder picker (`MainActivity.java:1212-1213`, `MainActivity.java:1387-1389`, `res/values/strings.xml:90`). After permission: books are moved in, the list is reloaded, the most recently modified new book is highlighted and scrolled to, and if no book was moved a short toast "No lost books found." is shown (`MainActivity.java:1662-1676`, `res/values/strings.xml:106`).
7. **Check Location Analytics.** If location permission is granted and location is on, shows a dialog titled "Share location" with the hard-coded message "Bloom Reader will include location information in analytics reports. Current location is " followed by the location details or "unknown", and a neutral button "OK" (`MainActivity.java:1425-1450`). If permission is missing, the system location permission request is shown (`MainActivity.java:1451-1457`). If location is off, the system location settings screen is opened (`MainActivity.java:1458-1464`).
8. **Release Notes**, 9. **About Bloom Reader**, 10. **About Bloom**, 11. **About SIL.** See "About and Release Notes".
12. and 13. **The two analytics lines.**
   - Each time the drawer finishes opening, item 13 is set to "Stats ID: <device> (<project>)" in colour `colorDeemphasizeText` = `#AAAAAA` if ids are stored, and a background check starts (`MainActivity.java:593-616`, `res/values/colors.xml:8`).
   - When the check finishes, item 12 becomes "✓ All reading stats sent." on success or the hard-coded "Failed to check if stats were sent." on failure, in colour `colorBloomRed` (`MainActivity.java:606-613`, `res/values/strings.xml:103`).
   - When the drawer closes, the check is cancelled and item 12 is reset to "Attempting to send reading stats..." in `#AAAAAA` (`MainActivity.java:618-628`).
   - A tap on either item increments a counter and leaves the drawer open. The third tap since the drawer was last closed opens `AnalyticsDeviceInfoEntryDialogFragment` and closes the drawer (`MainActivity.java:1231-1240`, `MainActivity.java:1249-1256`, `MainActivity.java:629`). That dialog belongs to analytics.

## About and Release Notes

All four are an `AlertDialog` with the theme `SimpleDialogTheme`, a title, a message, and one positive button with the platform string `android.R.string.ok` (`MainActivity.java:1517-1525`). They are dialogs over the list, not separate screens. The message is the text of a plain text file in `res/raw`. No HTML files are involved. `Linkify.addLinks(msg, Linkify.ALL)` turns web addresses, email addresses and similar patterns in the text into links that can be tapped (`MainActivity.java:1518`, `MainActivity.java:1527-1528`). Link colour is `colorBloomRed` and the button text colour is `colorBloomRed` (`res/values/styles.xml:43-50`).

| Drawer item | Dialog title | Message | Source |
|---|---|---|---|
| Release Notes | "Release Notes" | The whole of `res/raw/release_notes.txt` (68 lines: a version number line such as `3.4`, then one line per change, with a blank line between versions, from 3.4 down to 1.0) | `MainActivity.java:1201-1202`, `MainActivity.java:1506-1509`, `res/raw/release_notes.txt:1-68` |
| About Bloom Reader | "About Bloom Reader" | `<versionName>, <dd MMM yyyy build date>`, two newlines, then the whole of `res/raw/about_reader.txt`. If the version text is not available the prefix is empty. | `MainActivity.java:1217-1226`, `MainActivity.java:1511-1515`, `res/raw/about_reader.txt:1-27` |
| About Bloom | "About Bloom" | `res/raw/about_bloom.txt`: "This app lets you read "Bloom Books". These are created using the free, super-easy, award-winning computer software called "Bloom". Learn more at bloomlibrary.org." | `MainActivity.java:1227-1228`, `res/raw/about_bloom.txt:1` |
| About SIL | "About SIL" | The whole of `res/raw/about_sil.txt` (three paragraphs, ending "Learn more at sil.org") | `MainActivity.java:1229-1230`, `res/raw/about_sil.txt:1-5` |

`about_reader.txt` begins "Copyright SIL Global 2017-2025", then "Support:" with `https://community.software.sil.org/c/bloom`, "Code:" with `https://github.com/BloomBooks/BloomReader`, then "Credits:" with entries for the book arrival sound, the sample book, icons, bloom-player, Apache Commons IO, the bookshelf icon and the X icon (`res/raw/about_reader.txt:1-27`).

These texts are not localized: there is one copy of each in `res/raw`.

## Sharing

All files are shared through a `FileProvider` with the authority `<applicationId>.fileprovider` (`SharingManager.java:150-159`, `AndroidManifest.xml:280-288`). The share intent is built with `ShareCompat.IntentBuilder`, given the stream URI, data and type, and the read permission flag, and shown through `Intent.createChooser` with a title (`SharingManager.java:153-158`).

### Sharing the app

`ShareDialogFragment` is a dialog with no title bar that closes when the user touches outside it (`ShareDialogFragment.java:23`, `ShareDialogFragment.java:53-60`). Layout `res/layout/dialog_share.xml`, top to bottom, all centred, on 4dp outer padding:

1. Image `share_apk` (a PNG in `res/drawable-mdpi`), top padding 10dp, bottom padding 20dp, content description "depiction of Bloom Reader transferring from one mobile device to another" (`res/layout/dialog_share.xml:13-25`).
2. Text "Share this Bloom Reader app with a friend!", colour `colorPrimary` = `#4E4E4E`, padding 12dp, side margins 30dp, bottom margin 50dp (`res/layout/dialog_share.xml:27-38`, `res/values/strings.xml:42`).
3. Button "Share" (id `btnShareApkFile`): background `main_button` (solid `#D65649`, 5dp corner radius), style `MainButton` (white text, no forced capitals), padding 12dp, bottom margin 70dp (`res/layout/dialog_share.xml:40-49`, `res/drawable/main_button.xml:4-6`, `res/values/styles.xml:52-57`, `res/values/strings.xml:12`).
4. Text "or", colour `#4E4E4E` (`res/layout/dialog_share.xml:51-60`, `res/values/strings.xml:70`).
5. Text link "Share the link to get Bloom Reader on Google Play", underlined, colour `#D65649`, padding 12dp, bottom margin 50dp (`res/layout/dialog_share.xml:62-75`, `res/values/strings.xml:41`).
6. Borderless button "Cancel" at the end edge, text colour `#D65649` (`res/layout/dialog_share.xml:77-84`, `res/values/strings.xml:15`).

Actions:

- **Share** copies the installed APK (`getApplicationInfo().publicSourceDir`) to `<filesDir>/tempForSharing/BloomReader.apk`, replacing any earlier copy, and shares it with the type `application/vnd.android.package-archive` and the chooser title "Share App via". The dialog closes (`ShareDialogFragment.java:38-44`, `SharingManager.java:55-68`, `SharingManager.java:161-181`, `res/values/strings.xml:44`). If the copy throws an `IOException`, a long toast "Failed to share app file." is shown (`SharingManager.java:70-74`, `res/values/strings.xml:49`).
- **The link** sends a `text/plain` share with subject "Bloom Reader" and this text: a newline, "Read Bloom books with the Bloom Reader app:", two newlines, `https://play.google.com/store/apps/details?id=org.sil.bloom.reader`, a space and two newlines. The chooser title is "Share Link via". The dialog closes (`ShareDialogFragment.java:30-36`, `SharingManager.java:77-96`, `res/values/strings.xml:2`, `res/values/strings.xml:45`, `res/values/strings.xml:48`). The URL is the production application id in every flavor.
- **Cancel** closes the dialog (`ShareDialogFragment.java:46-51`).

### Sharing one book

When exactly one book is selected and Share is tapped (`MainActivity.java:896-904`, `MainActivity.java:923-925`):

- If the book is in the local books directory, the `.bloompub` file itself is shared. Otherwise the book is first copied to the app's cache directory under its file name. If that copy fails nothing happens (`SharingManager.java:35-40`, `SharingManager.java:45-52`, `models/BookOrShelf.java:148-153`).
- Type `application/zip`. Chooser title "Share %1$s" with `book.name`, which is the file-derived name and not the `meta.json` title (`SharingManager.java:41-42`, `res/values/strings.xml:14`).
- No dialog of the app's own is shown.

### Sharing a shelf, or several items

When exactly one shelf is selected, the set to share is that shelf's file plus every book and shelf inside it at any depth (`MainActivity.java:927-932`, `models/BookCollection.java:155-166`). When more than one item is selected, the set is each selected book, and for each selected shelf the shelf's file plus everything inside it (`MainActivity.java:905-920`).

In both cases `ShareShelfDialogFragment` is shown while the files are bundled (`MainActivity.java:917-919`, `MainActivity.java:929-931`). It uses `res/layout/dialog_share_books.xml` with the text `txtShareBooksWithFriend` and the button `btnShareBooks` hidden (`ShareShelfDialogFragment.java:33-35`), so the user sees:

1. Image `share_books` (a PNG in `res/drawable-mdpi`), content description "depiction of books transferring from one mobile device to another" (`res/layout/dialog_share_books.xml:12-25`).
2. An indeterminate circular `ProgressBar`, centred, bottom margin 70dp (`res/layout/dialog_share_books.xml:50-56`).
3. A borderless "Cancel" button at the end edge, text colour `#D65649` (`res/layout/dialog_share_books.xml:58-65`).

Behaviour:

- The files are written, in a background task, into one tar archive at `<filesDir>/tempForSharing/<device name>.bloombundle` (`SharingManager.java:98-116`, `SharingManager.java:173-188`, `BundleTask.java:21-31`). The device name is the system setting `device_name`, or else `Build.MODEL`, or else the word `my` (`SharingManager.java:184-185`, `BloomReaderApplication.java:338-350`).
- Inside the archive a file whose name ends in `.bloompub` is stored under the same name with the extension `.bloomd`. Shelf files keep their names (`IOUtilities.java:643-663`).
- When the task finishes the dialog closes. On success the bundle is shared with type `application/zip` and chooser title "Share Books via" (`ShareBooksDialogFragment.java:33-35`, `SharingManager.java:110-113`, `SharingManager.java:118-123`, `res/values/strings.xml:46`).
- If bundling fails, a long toast "Failed to share books" is shown (`SharingManager.java:119-120`, `BundleTask.java:32-35`, `res/values/strings.xml:50`). This is the outcome when an item's path is not a readable file, for example a special item or a book that is held as a content URI, because each item is opened with `new File(pathOrUri)` (`SharingManager.java:99-101`).
- Cancel, or dismissing the dialog, cancels the task (`ShareShelfDialogFragment.java:36-41`, `ShareBooksDialogFragment.java:26-31`).

`SharingManager.shareAllBooksAndShelves` and the string "Share all your books with a friend who already has Bloom Reader installed." exist, but nothing in the Java sources calls that method (`SharingManager.java:105-107`, `res/values/strings.xml:43`).

### Cleanup of shared files

On every `onResume` of a list screen, `SharingManager.fileCleanup` deletes `tempForSharing/BloomReader.apk` and the bundle file if they are more than 24 hours old, and deletes `.bloompub` and `.bloomd` files in the cache directory that are more than 24 hours old (`MainActivity.java:804-805`, `SharingManager.java:128-148`).

## Sample book

- The APK's assets (`app/src/main/assets`) contain: `BloomIcon.png`, `BloomIcon.svg`, `bloomReaderNavbarLogo.svg`, `bloomReaderNavbarLogoReaderAsPath.svg`, `fonts/Andika/` (`Andika-Bold.ttf`, `Andika-BoldItalic.ttf`, `Andika-Italic.ttf`, `Andika-Regular.ttf`, `FONTLOG.txt`, `OFL.txt`, `OFL-FAQ.txt`, `README.txt`), and `sample books/The Moon and the Cap.bloompub`. The checked-in assets folder has no HTML files and no `bloom-player` folder. `MainActivity.getPlayerVersion` reads `bloom-player/package.json` from the assets at run time (`MainActivity.java:658`), so that folder is added by the build.
- There is one sample book: `The Moon and the Cap.bloompub` (`models/SampleBookLoader.java:24`).
- It is copied from the asset `sample books/The Moon and the Cap.bloompub` into the local books directory, overwriting any file of that name, whenever `isFirstRunAfterInstallOrUpdate()` is true while the library loads (`models/BookCollection.java:173-175`, `models/SampleBookLoader.java:24-25`, `IOUtilities.java:514-532`).
- That flag is set when `BuildConfig.VERSION_CODE` is greater than the value stored under the key `LAST_RUN_BUILD_CODE` in the app's `SharedPreferences`, which is 0 on a fresh install. The stored value is then updated (`BloomReaderApplication.java:137-151`). The sample book is therefore copied on the first run after an install and on the first run after each update to a higher version code. A user who deleted it gets it back after an update. The flag is a static field that stays true for the life of the process, so every reload of the list in that process copies the sample book again (`BloomReaderApplication.java:137-140`, `MainActivity.java:755-757`, `models/BookCollection.java:168-177`).
- After the copy, a file `The Moon and the Cap.bloomd` in the same directory is deleted if present (`models/SampleBookLoader.java:27-35`).
- If the local books directory does not exist, a short toast "Could not create <absolute path>" is shown and nothing is copied (`models/SampleBookLoader.java:19-22`, `IOUtilities.java:61-66`).

## Where books are stored on disk

| Location | Contents | Source |
|---|---|---|
| `<Context.getFilesDir()>/books` (app-private internal storage) | The local books directory. All `.bloompub` and `.bloomshelf` files that the app owns. Scanned recursively. | `models/BookCollection.java:181-185`, `models/BookCollection.java:287-292`, `models/BookCollection.java:348-356` |
| `<Context.getFilesDir()>/books/.thumbs` | Cached thumbnails, one file per book named by the book's name with no extension, plus `.nomedia` and the subdirectory `no-thumbs` | `models/BookCollection.java:38-39`, `models/BookCollection.java:735-747` |
| `<second entry of getExternalFilesDirs("")>/Books` | Books on the SD card in the app's own external files area. Used if the folder exists. Read in place, never copied. | `models/BookCollection.java:203-215`, `models/BookCollection.java:249-251` |
| `<removable storage root>/BloomExternal` | Books on the SD card. Used only if the previous folder was not found and this folder exists. Read in place. | `models/BookCollection.java:252-263` |
| Individual content URIs ending in `.bloomd` or `.bloompub` for which the app holds persisted permission | Single books in `BloomExternal` that the user opened with "Open BloomPUB file". Loaded at every start, unless the whole `BloomExternal` folder is accessible. | `models/BookCollection.java:280`, `models/BookCollection.java:333-335`, `SAFUtilities.java:100-110` |
| `<external storage root>/Bloom` (public) | The folder that older versions used and that USB transfer writes to. Books found here are moved or copied into the local books directory. Three file names are left in place, compared case-insensitively: `usetestanalytics`, `deviceId.json`, `something.modified`. The subdirectory `.thumbs` is skipped. | `models/BookCollection.java:187-189`, `MainActivity.java:404-416`, `MainActivity.java:447-456`, `BloomReaderApplication.java:36-37` |
| `<Context.getFilesDir()>/tempForSharing` | The staged APK and the bundle made for sharing | `SharingManager.java:173-188` |
| `<Context.getCacheDir()>` | Copies of single books staged for sharing | `SharingManager.java:45-52` |

Book file extensions are `.bloompub` and the older `.bloomd`. The shelf extension is `.bloomshelf`. The bundle extension is `.bloombundle`. Some transfer methods append `.enc`, which the app strips on import (`IOUtilities.java:51-57`, `IOUtilities.java:110-115`).

Only items whose path starts with the local books directory can be deleted, and only those are shared without first being copied (`models/BookOrShelf.java:148-163`).

## Startup

`MainActivity.onCreate` does the following in order (`MainActivity.java:107-120`).

1. Sends any analytics report that was left pending from the last book read (`MainActivity.java:111`, `MainActivity.java:156-168`).
2. **Migration from the public `Bloom` folder**, `moveOrCopyFromTopLevelBloomDirectory()` (`MainActivity.java:114`, `MainActivity.java:427-501`):
   - Nothing happens if `<external storage root>/Bloom` does not exist (`MainActivity.java:435-437`).
   - With legacy storage permission (possible only on Android 11, API 30, or earlier: `BaseActivity.java:54-64`): each file in that folder, except those listed in the storage table, is copied to the local books directory unless a file of that name is already there. In a release build of the `production` flavor the original is then deleted. In debug, alpha and beta builds the original is kept (`MainActivity.java:442-468`, `BaseActivity.java:95-121`, `BloomReaderApplication.java:273-275`).
   - Without legacy permission but with Storage Access Framework permission for the folder: each book or shelf found there is copied in unless the local copy is at least as new, with the same rule about deleting the original (`MainActivity.java:469-494`, `BaseActivity.java:123-128`).
   - With neither permission nothing is moved, and no permission is requested here.
3. `createMainActivity` (`MainActivity.java:517-575`):
   - Sets the layout and records whether this is the first run after an install or update (`MainActivity.java:518-519`).
   - Creates the `BookCollection` and starts `InitializeLibraryTask` to load it in the background (`MainActivity.java:521`, `MainActivity.java:682-686`). See "Loading the library" below.
   - Sets up the app bar, the drawer, the "Get more books from our library" button and the list (`MainActivity.java:523-547`).
   - If the activity was started with a file (`Intent.getData()`), imports it: a book or shelf by `importBookOrShelf(uri, true)`, a `.bloombundle` by bundle import. Any other name is ignored and logged. The flag `alreadyOpenedFileFromIntent` is saved in the instance state so that the file is not opened again if the activity is recreated (`MainActivity.java:551-553`, `MainActivity.java:688-705`, `MainActivity.java:1615-1619`). The intent filters that route `.bloompub`, `.bloomd` and `.bloombundle` files (and their `.enc` forms) and several MIME types to `MainActivity` are in `AndroidManifest.xml:71-224`.
   - Fills the two version lines in the drawer header (`MainActivity.java:558-568`).
   - Runs `ThumbnailCleanup` once per installation: it deletes every file ending in `.png` in `.thumbs` and then sets the preference `didThumbCleanupRight` (`MainActivity.java:571`, `ThumbnailCleanup.java:21`, `ThumbnailCleanup.java:30-47`).
4. **Location permission**, `requestLocationAccess()` (`MainActivity.java:116`, `MainActivity.java:172-258`). State is kept in the `SharedPreferences` file `BloomReaderSettings` under the keys `requestedLocation` and `requestedTurnOnGps` (`Settings.java:53-56`, `Settings.java:72-76`).
   - If `requestedLocation` is false and `ACCESS_FINE_LOCATION` is not granted: the flag is set, and a dialog (theme `AlertDialogTheme`) is shown with title "Share location", message "We would like to record your city because the people who share these books for free like to know where their books are being read.", positive button "Allow" and negative button "Don't Allow" (`MainActivity.java:174-190`, `res/values/strings.xml:93-97`). Unless the dialog was dismissed with "Don't Allow", the system permission request for `ACCESS_FINE_LOCATION` follows, including when the user dismisses the dialog by touching outside it (`MainActivity.java:191-198`, `MainActivity.java:1492-1497`). This dialog is shown once.
   - `requestLocationPermission()` passes request code 0 (`MainActivity.java:1496`), while `onRequestPermissionsResult` handles location under `LOCATION_PERMISSION`, which is 1 (`MainActivity.java:333`, `MainActivity.java:1180`). As coded, the steps in that handler (showing the location message, opening location settings, starting location updates) do not run in response to this request.
   - If `requestedTurnOnGps` is false, location permission is granted and the device's location mode is off: the flag is set, and a dialog is shown with title "Turn on Location", message "Authors & Illustrators like to know where their free books are being read. But we need you to turn on your device's ability to use its GPS Location Service", positive button "OK" and negative button "Cancel" (`MainActivity.java:202-234`, `res/values/strings.xml:100-101`, `res/values/strings.xml:15-16`). "OK" opens the system location settings (`MainActivity.java:235-240`, `MainActivity.java:1502-1504`). This dialog is shown once.
   - The buttons of `AlertDialogTheme` dialogs use the accent colour `alert_buttons` = `#009688` (`res/values/styles.xml:59-62`, `res/values/colors.xml:16`).
5. If location permission is granted, registers for hourly location updates (`MainActivity.java:117`, `MainActivity.java:262-319`).
6. **Permission for `deviceId.json`** (`MainActivity.java:119`, `MainActivity.java:143-151`): if the app has neither kind of permission for the `Bloom` folder and `<external storage root>/Bloom/deviceId.json` exists, it runs `GetFromBloomFolder(DeviceIdInfo)`. That is the same flow as "Receive books via USB", with the dialog message "To finish setting up stats reporting, you will need to give Bloom Reader permission to use the "Bloom" folder at the root of Internal Storage. Touch "USE THIS FOLDER"" (`MainActivity.java:1384-1386`, `res/values/strings.xml:91`).

Storage permission is not requested at startup in any other case. It is requested only when the user chooses "Receive books via USB", "Find lost books", or taps one of the two special items.

When the window is attached, the app checks the system WebView. If its user agent string does not pass `ReaderActivity.haveCurrentWebView`, `NeedNewerWebViewActivity` is started on top of the list, and the list continues to load beneath it (`MainActivity.java:128-141`, `ReaderActivity.java:33-50`). That screen shows the text of `need_newer_webview` and a "Restart" button (`res/values/strings.xml:39`, `res/values/strings.xml:107`, `NeedNewerWebViewActivity.java:23-66`).

In debug and alpha builds, and whenever analytics is in test mode, a short toast "Using Test Analytics" is shown when the application object is created (`BloomReaderApplication.java:58-59`, `BloomReaderApplication.java:277-304`, `BloomReaderApplication.java:316-320`).

### Loading the library

`InitializeLibraryTask` loads the collection on a background thread so that the screen frame appears first (`InitializeLibraryTask.java:17-22`, `InitializeLibraryTask.java:46-55`).

- While it runs, two views are appended at the bottom of the content area (`InitializeLibraryTask.java:83-112`):
  - A text line "Preparing to show books…", colour `Color.BLACK`, full width, margins left 30, top 30, right 30, bottom 1, in raw pixels (`InitializeLibraryTask.java:93-99`, `res/values/strings.xml:83`).
  - A horizontal determinate progress bar, full width, margins left 30, top 1, right 30, bottom 30, in raw pixels, with progress tint `0xffd65649` (`InitializeLibraryTask.java:103-108`).
- The bar's maximum is the number of book and shelf files found in the books directories, plus the number of individually permitted books, plus 1 if the "Check for Lost Books" item will be shown, plus 1 for a directory that will be represented by "Show Books on SD Card" (`models/BookCollection.java:281-324`, `InitializeLibraryTask.java:33-40`). It advances by one for each file processed (`models/BookCollection.java:385-393`, `InitializeLibraryTask.java:56-64`).
- Both views are removed when loading finishes, but not before they have been visible for 1000 ms in total. If less time has passed, removal is delayed by the remainder, with a minimum delay of 50 ms (`InitializeLibraryTask.java:66-78`, `InitializeLibraryTask.java:137-147`).
- When loading finishes the list is refreshed (`InitializeLibraryTask.java:79-80`).

What loading does (`models/BookCollection.java:168-177`, `models/BookCollection.java:277-345`):

1. Copies the sample book if this is the first run after an install or update.
2. Applies `fixBloomd` to every file directly in the local books directory.
3. For each books directory, lists all files recursively and keeps those that are BloomPUB files or shelf files (`models/BookCollection.java:347-371`).
4. Checks each BloomPUB file with `IOUtilities.isValidZipFile(..., CHECK_BLOOMPUB, metaFile)`. An invalid file is renamed by appending `-BAD` to its name, and a long toast "Renaming invalid book to %1$s" is shown with the new name. It is not listed (`models/BookCollection.java:373-389`, `res/values/strings.xml:82`). For a directory read through the Storage Access Framework an invalid book is skipped without renaming and without a message (`models/BookCollection.java:426-443`).
5. Reads each valid book's `meta.json` for its title and shelf tags, and each shelf file for its id, colour, label and tags (`models/BookCollection.java:87-99`, `models/BookCollection.java:390`).
6. Adds the special items where their conditions hold.
7. Applies the current filter and sorts (`models/BookCollection.java:142-145`, `models/BookCollection.java:464-475`).

### While the list screen is in the foreground

- On every `onResume` after the first, books that have appeared in the public `Bloom` folder are moved in as in step 2 of startup, and if any was moved the most recently modified one is announced as a new book (`MainActivity.java:769-780`).
- Every 1000 ms, if the app has permission for the public `Bloom` folder, it checks the modified time of the file `something.modified` in that folder. When that time has changed, it finds the most recently modified book file in the folder, and if that file is newer than the last one seen, moves it into the local books directory and announces it (`BaseActivity.java:167-246`). The check stops in `onPause` (`MainActivity.java:814-819`, `BaseActivity.java:138-141`).
- If the application object holds a "book to highlight" (set by another screen), it is announced as a new book and the value is cleared (`MainActivity.java:790-799`).

## Importing

### Importing one book or shelf

`importBookOrShelf(uri, true)` is used for a file opened from another app and for "Open BloomPUB file" (`MainActivity.java:696-697`, `MainActivity.java:1316`, `MainActivity.java:711-748`).

- The file is copied to the local books directory under its own file name, with a trailing `.enc` removed, subject to the duplicate rules above (`models/BookCollection.java:537-551`). After copying, the copy is checked: a `.bloomshelf` must be a valid shelf and any other file must be a valid BloomPUB zip. A copy that fails the check is deleted (`IOUtilities.java:567-587`).
- A book: the list is refreshed, the book opens in `ReaderActivity` at once, and `FileCleanupTask` then deletes the original file unless it is on removable storage or the SD card, or is in the app's own books directory, or (in debug, alpha and beta builds) is in the public `Bloom` folder (`MainActivity.java:727-731`, `FileCleanupTask.java:41-106`). No toast is shown and no sound is played in this path.
- A shelf: the whole list is reloaded and nothing is opened (`MainActivity.java:723-726`).
- A failure: a dialog (theme `SimpleDialogTheme`) with title "Failed to import book.", message "Bloom Reader was not able to read the book "%1$s"." with the file name, and an OK button (`MainActivity.java:735-746`, `res/values/strings.xml:35-36`).

### Importing a bundle

`ImportBundleTask` reads the `.bloombundle` as a tar archive and extracts every entry into the local books directory (`MainActivity.java:750-752`, `ImportBundleTask.java:79-108`).

- For each entry a short toast "Adding %1$s..." is shown with the entry's file name. One toast object is reused, so each message replaces the last (`ImportBundleTask.java:31-32`, `ImportBundleTask.java:52-61`, `res/values/strings.xml:56`).
- When extraction ends, if anything was extracted the whole list is reloaded without highlighting (`ImportBundleTask.java:69-70`, `MainActivity.java:755-761`).
- Errors are shown as long toasts: "Not enough space on the device for all the books in this bundle." when the exception message contains `ENOSPC`. Otherwise, and also when the archive yielded no entries, "There was a problem reading %1$s. Try downloading it again." with the bundle's file name (`ImportBundleTask.java:136-163`, `res/values/strings.xml:57`, `res/values/strings.xml:59`).
- The bundle file is then cleaned up by `FileCleanupTask` under the same rules as above (`ImportBundleTask.java:76`, `ImportBundleTask.java:156-157`).

### When a book is added or updated

`updateForNewBook(path)` runs when a book arrives by WiFi, by USB, from the public `Bloom` folder, or as the application's "book to highlight" (`MainActivity.java:776-779`, `MainActivity.java:794-797`, `MainActivity.java:821-825`, `MainActivity.java:1629-1631`). It does the following (`MainActivity.java:838-854`):

1. Adds the book to the collection if it is not there.
2. Sets the book's `highlighted` flag, clearing the flag on all others, so that its row has the background `#80D8FF`, and smooth-scrolls the list so that the row is at the top (`MainActivity.java:856-864`, `MainActivity.java:874-889`, `BookListAdapter.java:215-239`).
3. Plays the sound `res/raw/bookarrival.mp3`, unless a caller asked for the next sound to be skipped (`MainActivity.java:847-852`, `MainActivity.java:827-836`, `BaseActivity.java:320-327`).
4. Shows a short toast: the book's `getNiceName()` followed by the hard-coded English text " added or updated" (`MainActivity.java:853`).

The highlight stays until another book is highlighted, a selection is started or ended, or the list is reloaded (`BookListAdapter.java:178-182`, `BookListAdapter.java:221-224`, `BookListAdapter.java:241-247`, `MainActivity.java:755-759`).

## Every user-visible message from these screens

Exact English text. `%1$s` and `%1$d` are replaced as described.

### Toasts and snackbars

| Text | Duration | When | Source |
|---|---|---|---|
| "<title> added or updated" | short | A book was added or updated (see above) | `MainActivity.java:853` |
| "%1$s is missing. It may have been on an sd card that was removed, or it may have been deleted." | long | The tapped item's file no longer exists | `MainActivity.java:1080`, `res/values/strings.xml:53` |
| "This does not appear to be a Bloom Reader file. Try files ending with .bloompub, .bloombundle, .bloomshelf, or .bloomd." | long (a `Snackbar` on Android 12 or later when the list is on screen, otherwise a toast) | A file chosen with "Open BloomPUB file" or "Open BloomBundle file" is not valid | `MainActivity.java:1303-1313` |
| "Please send a book from Bloom Editor and then choose this command again" | long | "Receive books via USB" (or tapping "Check for Lost Books", or the `deviceId.json` check) when the app has no permission for the public `Bloom` folder and that folder does not exist | `MainActivity.java:1338-1342`, `res/values/strings.xml:76` |
| "No lost books found." | short | "Find lost books" finished and moved no book | `MainActivity.java:1668-1671`, `res/values/strings.xml:106` |
| "Renaming invalid book to %1$s" | long | While loading, a `.bloompub` or `.bloomd` file in a directory read through the file system failed validation. `%1$s` is the file name plus `-BAD`. | `models/BookCollection.java:373-384`, `res/values/strings.xml:82` |
| "Could not create <path>" | short | The local books directory does not exist when the sample book is to be copied | `models/SampleBookLoader.java:19-22` |
| "Adding %1$s..." | short | Each entry while a bundle is imported | `ImportBundleTask.java:58-60`, `res/values/strings.xml:56` |
| "Not enough space on the device for all the books in this bundle." | long | Bundle import failed with `ENOSPC` | `ImportBundleTask.java:149-151`, `res/values/strings.xml:57` |
| "There was a problem reading %1$s. Try downloading it again." | long | Bundle import failed otherwise, or the bundle had no entries | `ImportBundleTask.java:139-142`, `ImportBundleTask.java:152-154`, `res/values/strings.xml:59` |
| "Failed to share app file." | long | Copying the APK for sharing threw an `IOException` | `SharingManager.java:70-73`, `res/values/strings.xml:49` |
| "Failed to share books" | long | Building the bundle for sharing failed | `SharingManager.java:119-120`, `res/values/strings.xml:50` |
| "Using Test Analytics" | short | Application start in debug or alpha builds, or when analytics test mode is on | `BloomReaderApplication.java:58-59` |

### Dialogs

| Title | Message | Buttons | When | Source |
|---|---|---|---|---|
| "Delete from device?" | "%1$s will disappear from your device." | "Delete now", `android.R.string.no` | Delete with one book selected | `MainActivity.java:994-1004` |
| "Delete from device?" | "The %1$s bookshelf will disappear from your device." | same | Delete with one empty shelf selected | `MainActivity.java:974-991` |
| "Delete from device?" | "All %1$d books and shelves in the %2$s bookshelf will disappear from your device." | same | Delete with one non-empty shelf selected | `MainActivity.java:974-991` |
| "Failed to import book." | "Bloom Reader was not able to read the book "%1$s"." | `android.R.string.ok` | Importing a single book or shelf failed | `MainActivity.java:739-744` |
| "Receive books via USB" | "Bloom Reader is ready to receive books via USB cable from the Bloom Editor program" | `android.R.string.ok` | "Receive books via USB" once permission is held | `MainActivity.java:1355-1362` |
| "Select Bloom directory" | "To receive books via USB, you will need to give Bloom Reader permission to use the "Bloom" folder at the root of Internal Storage. Touch "USE THIS FOLDER"" plus the image `ic_use_this_folder` | "OK" | "Receive books via USB" without permission, when the legacy permission cannot be requested or was denied | `MainActivity.java:1380-1412`, `res/values/strings.xml:88-89` |
| "Select Bloom directory" | "To find lost books, you will need to give Bloom Reader permission to use the "Bloom" folder at the root of Internal Storage. Touch "USE THIS FOLDER"" plus the image | "OK" | "Find lost books", or tapping "Check for Lost Books", without permission | `MainActivity.java:1387-1389`, `res/values/strings.xml:90` |
| "Select Bloom directory" | "To finish setting up stats reporting, you will need to give Bloom Reader permission to use the "Bloom" folder at the root of Internal Storage. Touch "USE THIS FOLDER"" plus the image | "OK" | Startup, when `Bloom/deviceId.json` exists and the app has no permission | `MainActivity.java:1384-1386`, `res/values/strings.xml:91` |
| "Show Books on SD Card" | "Bloom Reader will need your permission to show the books on your SD Card. After you touch "OK", Android will open a window. Touch the button that looks like this:" plus the image | "OK" | Tapping "Show Books on SD Card" on Android 11 or later, or after the legacy permission was denied | `MainActivity.java:1119-1138`, `res/values/strings.xml:84-85` |
| "Share location" | "We would like to record your city because the people who share these books for free like to know where their books are being read." | "Allow", "Don't Allow" | Once, at startup, when location permission is not granted | `MainActivity.java:180-199` |
| "Turn on Location" | "Authors & Illustrators like to know where their free books are being read. But we need you to turn on your device's ability to use its GPS Location Service" | "OK", "Cancel" | Once, at startup, when location permission is granted and location is off | `MainActivity.java:221-255` |
| "Share location" | "Bloom Reader will include location information in analytics reports. Current location is ..." | "OK" | "Check Location Analytics" (debug and alpha builds) | `MainActivity.java:1425-1444` |
| "Release Notes", "About Bloom Reader", "About Bloom", "About SIL" | See "About and Release Notes" | `android.R.string.ok` | The matching drawer item | `MainActivity.java:1517-1525` |

The image `ic_use_this_folder` is a 345dp by 98dp vector that pictures the system folder picker's button (`res/drawable/ic_use_this_folder.xml:2-5`).

## Code that nothing calls

These exist in the sources for this area but have no caller, so the user never sees them:

- The `searching_text` bar: a black (`#FF000000`) bar holding an indeterminate `ProgressBar` and the text "Searching..." in white (`#FFFFFFFF`) at 22sp with 16dp padding (`res/layout/content_main.xml:15-35`, `res/values/strings.xml:64`). It is made visible only by `searchForBloomBooks_preAndroid11()` (`MainActivity.java:1587-1591`), which nothing calls. The toast "No new Bloom books or bundles found on the device." belongs to the same search (`MainActivity.java:1569-1573`, `res/values/strings.xml:65`).
- `searchForBloomBooksUsingSaf()` is reached only from the request code `STORAGE_PERMISSION_SEARCH`, which nothing requests (`MainActivity.java:379-389`, `MainActivity.java:1593-1613`).
- `SharingManager.shareAllBooksAndShelves` (`SharingManager.java:105-107`).
- The strings `need_storage_permission` ("Bloom Reader needs access to file storage in order to work."), `grant_storage_permission` ("Grant Storage Permission") and `external_storage_unavailable` ("Unable to access file storage. Is the SD card missing?") are not referenced from any Java file under `app/src/main/java/org/sil/bloom/reader/` (`res/values/strings.xml:37`, `res/values/strings.xml:80-81`).
- `Browser.java` defines a subclass of `WebView` with three constructors and nothing else. Everything else in the file is commented out (`Browser.java:21-34`, `Browser.java:36-113`). It has no part in the book list.
- `TextFileContent.java` is a holder for a file name, an encoding and a `Content` string. The book list uses it to carry the text of `meta.json` out of the zip validation so that the file is read once (`TextFileContent.java:4-27`, `models/BookCollection.java:368-374`, `models/BookCollection.java:667-668`).

## Localization and layout variants

- `res/values-*/strings.xml` exist for bn, es, fa-rAF, fr, hi, in, mam, my, pbu, prs, ps-rAF, pt, quc, ru, sw, vi, zh and zh-rCN. They change strings only.
- `res/values-w820dp/dimens.xml` changes `activity_horizontal_margin` to 64dp (`res/values-w820dp/dimens.xml:5`), which affects the drawer header's side padding.
- `res/values-v21/styles.xml` adds `android:windowDrawsSystemBarBackgrounds` to `AppTheme.NoActionBar` (`res/values-v21/styles.xml:3-8`).
- The application declares `android:supportsRtl="true"` (`AndroidManifest.xml:14`), and the row layout uses start margins (`res/layout/book_list_content.xml:19`, `res/layout/book_list_content.xml:36`).

## Not determined from the code

- The pixel height of the app bar. The layout uses `?attr/actionBarSize`, which the AppCompat library defines (`res/layout/toolbar.xml:7`).
- The size and colour of the row title. The layout uses `?attr/textAppearanceListItem`, which the AppCompat theme defines (`res/layout/book_list_content.xml:38`). The same applies to `?attr/textAppearanceSearchResultTitle` for the shelf name in the app bar (`res/layout/toolbar.xml:27`) and to `TextAppearance.AppCompat.Body1` and `TextAppearance.AppCompat.Caption` in the drawer header (`res/layout/nav_header_main.xml:48`, `res/layout/nav_header_main.xml:58`).
- Whether Share and Delete appear in the action mode bar as icons or as text entries in an overflow menu. `res/menu/book_item_menu.xml` sets icons but no `showAsAction`.
- The appearance of the action mode bar itself (background colour, the control that closes it). The theme supplies it.
- The English text of the platform strings `android.R.string.no` and `android.R.string.ok` on the dialog buttons. The app does not define them.
- What the user sees after a long press on an unselected row while the action mode is already open. `onLongClick` adds the row to the selection and returns `false` (`BookListAdapter.java:165-170`). On Android a `false` return lets the release of the touch also be delivered as a click, and `onClick` would then remove the row from the selection (`BookListAdapter.java:149-151`). This was not run on a device.
- Whether the drawer can be opened by an edge swipe on the shelf screen. The drawer view is present and the code does not lock it (`ShelfActivity.java:93-102`).
- Whether the list is redrawn at once when a screen resumes and the shared collection's filter changes. `resumeMainActivity()` replaces the filtered list but does not call `notifyDataSetChanged()` (`MainActivity.java:769-770`, `models/BookCollection.java:64-67`).
- The rendered width of the speaker icon. The view is `wrap_content` wide and 10dp high, the vector's intrinsic size is 24dp by 24dp, and `adjustViewBounds` is not set (`res/layout/book_list_content.xml:47-54`, `res/drawable/ic_speaker.xml:1-3`).
- The rendered size of the app bar logo. Its intrinsic height of 46.261894538445dp is placed in a toolbar whose height is a theme value (`res/layout/toolbar.xml:7`, `res/layout/toolbar.xml:11-14`).
- What the images `share_apk.png`, `share_books.png` and `ic_use_this_folder` look like beyond their content descriptions. The PNG files were not opened.
- Exactly which files `IOUtilities.isValidZipFile(..., CHECK_BLOOMPUB, ...)` rejects. That method was not read for this document.
- The contents and behaviour of `DownloadsView` at the bottom of the screen, of `BloomLibraryActivity`, of `GetFromWiFiActivity`, of `AnalyticsDeviceInfoEntryDialogFragment` and of `ReaderActivity`. They belong to other areas.
- Whether the comparison at `models/BookCollection.java:541` (skip the copy when the existing file is older than the incoming one) is intended. The comment at `MainActivity.java:717` describes the opposite condition.
