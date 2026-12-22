# How BloomReader-Lite works

BloomReader-Lite is the app that is to replace the existing Bloom Reader on Android, and to bring the same reader to iOS and to Windows. It is one web page, the book list, that runs inside a small native app on each kind of device. The page draws what the reader sees. The native app around it, the host, does what a web page cannot: it keeps the books, unpacks them, downloads them and sends the reading statistics.

The page has four parts. Read the first for the whole picture, and the others when you work on what they explain.

1. [The app](#the-app): the pieces, what each platform has today, and the three screens that the reader sees.
2. [Books](#books): how a book arrives, how it opens, how it is shared, and how reading is counted.
3. [The bridge](#the-bridge): how the page and the host talk, and what keeps a book's script from using the host.
4. [Planned](#planned): what is decided and not built yet.

Every diagram shows what the code on master does today. A gray dashed box is planned and not built, and the last part collects the planned work. What each platform still lacks is listed in full in [targets/android.md](targets/android.md), [targets/ios.md](targets/ios.md) and [targets/electron.md](targets/electron.md).

| Color in the diagrams | What it is                                      |
| --------------------- | ----------------------------------------------- |
| Pale green, rounded   | the reader, a person                            |
| Green                 | the shared web UI, which every platform shows   |
| Purple                | Bloom Player, and the book that it shows        |
| Blue                  | a native host, the part made for one platform   |
| Amber                 | what the app keeps on the device                |
| Dashed, cream         | something outside the app                       |
| Dashed, gray          | planned, and not built yet                      |
| Red                   | what happens when something fails or is refused |
| Cream, amber border   | a question that the app asks                    |

## The app

### The pieces

```mermaid
flowchart TB
  P(["Reader"]):::person
  UI["Shared web UI: the book list, its drawer and its dialogs"]:::ui
  BP["Bloom Player, in a frame over the book list"]:::player
  H["Mobile host, for Android and iOS"]:::host
  E["Electron shell, for Windows"]:::host
  F[("What the mobile host keeps on the device: books, thumbnails, the list of books")]:::files
  BE["Bloom Editor, on a computer"]:::outside
  BL["Bloom Library"]:::outside
  SEG["Segment, which collects the reading statistics"]:::outside

  P -- "chooses a book in" --> UI
  UI -- "shows the open book in" --> BP
  UI -- "on Windows, asks only for Bloom Library from" --> E
  UI -- "on a phone, asks for books and actions from" --> H
  BP -- "reads the unpacked book from" --> F
  E -- "shows" --> BL
  H -- "keeps and unpacks books in" --> F
  H -- "shows, and downloads books from" --> BL
  BE -- "sends books over WiFi and USB to, on Android" --> H
  H -- "sends reading events to, on Android" --> SEG

  classDef person fill:#d8e0cf,stroke:#4f7e4a,color:#2b2618
  classDef ui fill:#d1e0ce,stroke:#2f7d45,color:#2b2618
  classDef player fill:#ddd7e7,stroke:#6553b8,color:#2b2618
  classDef host fill:#d9e4ef,stroke:#2a78d6,color:#2b2618
  classDef files fill:#f4e3c2,stroke:#d9a94e,color:#2b2618
  classDef outside fill:#f9f5ea,stroke:#cdbd96,color:#2b2618,stroke-dasharray:4 3
```

The web UI asks the host for everything over what the code calls the bridge. [The bridge](#the-bridge) explains it.

| Piece          | What it does today                                                                                        | Where its code is          |
| -------------- | --------------------------------------------------------------------------------------------------------- | -------------------------- |
| Shared web UI  | draws everything except Bloom Library's bar, the few screens for when a page cannot load, and the system's own dialogs; never sees a file path | `packages/web`             |
| Shared rules   | say what the UI and a host may ask each other, and how a book, a shelf and a bundle are read              | `packages/shared`          |
| Bloom Player   | shows the open book, in the same way on every platform                                                    | the `bloom-player` package |
| Mobile host    | does the native work on Android and iOS; Kotlin modules add what only Android has, such as WiFi           | `packages/mobile`          |
| Electron shell | shows the web UI and Bloom Library; it has no books yet, so its book list stays empty                     | `packages/electron`        |

| Platform | Its host       | Works today                                                                              | Not built yet                                                                                                                         |
| -------- | -------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Android  | mobile host    | everything on this page that is not marked planned                                       | what [targets/android.md](targets/android.md#to-do) lists before the app can replace the existing Bloom Reader                         |
| iOS      | mobile host    | the book list, reading a book, Bloom Library and downloads, as seen on one iPhone        | files that other apps send, books over WiFi or from a computer, reading statistics, landscape books, and the origins that guard the bridge |
| Windows  | Electron shell | the book list, which stays empty, and Bloom Library                                      | everything that needs a book: the list's books, reading, downloads, opening files, sharing and statistics                             |

### What the reader sees

The app has three screens, and the book list is always the one underneath.

```mermaid
flowchart LR
  L["Book list"]:::ui
  BP["A book, in Bloom Player"]:::player
  BL["Bloom Library"]:::outside

  L -- "shows over itself, when the reader taps a book" --> BP
  BP -- "closes on Back, and uncovers" --> L
  L -- "is covered, on Get more books, by" --> BL
  BL -- "closes on My Books, or on Back from its first page, and uncovers" --> L
  BL -- "gives way, on READ NOW after a download, to" --> BP

  classDef ui fill:#d1e0ce,stroke:#2f7d45,color:#2b2618
  classDef player fill:#ddd7e7,stroke:#6553b8,color:#2b2618
  classDef outside fill:#f9f5ea,stroke:#cdbd96,color:#2b2618,stroke-dasharray:4 3
```

The book list never unloads, so it keeps its shelf, its place and its download strip. While a download runs, the strip shows below Bloom Library.

| When                                                               | What happens                                                                                     |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| the reader presses Back on the book list with nothing open in it   | Android leaves the app                                                                           |
| another app sends a book file while the app runs, on Android       | the book list comes to the front: the open book and Bloom Library close                          |
| the reader taps a link to a website in a book                      | the link opens in the device's browser                                                           |
| the reader taps a link to another site in Bloom Library            | the site stays in the app, unless Bloom Library marked the link to open in the device's browser  |
| Bloom Library cannot be loaded, as when the phone is offline       | its screen says "Bloom Library could not be opened. Please connect to the internet and try again.", and its Back still works |

## Books

### A book arrives

Every way in ends at the same question, and only a book that the app can read reaches the books folder.

```mermaid
flowchart TD
  BL["Bloom Library"]:::outside -- "starts a download in" --> DL["The mobile host's downloads, which go on after the app closes"]:::host
  SENT["Another app, or the reader with the file picker"]:::outside -- "gives a book, a shelf or a bundle to" --> IMP["The import, in the mobile host"]:::host
  BE["Bloom Editor, on a computer"]:::outside -- "sends over WiFi to" --> W["The WiFi receiver, in the mobile host, while the WiFi screen is open"]:::host
  BE -- "copies over USB into" --> BF[("The phone's Bloom folder")]:::files
  W -- "hands each book that arrives to" --> IMP
  BF -- "is searched for new books by" --> IMP
  DL -- "asks, of each finished file" --> OK{"Can the app read it?"}:::question
  IMP -- "copies each file, one at a time out of a bundle, and asks" --> OK
  OK -- yes --> BOOKS[("The app's books folder")]:::files
  OK -- no --> BAD["Not added, and any earlier copy stays as it was"]:::bad
  BOOKS -- "shows its new book, highlighted, in" --> L["Book list"]:::ui

  classDef ui fill:#d1e0ce,stroke:#2f7d45,color:#2b2618
  classDef host fill:#d9e4ef,stroke:#2a78d6,color:#2b2618
  classDef files fill:#f4e3c2,stroke:#d9a94e,color:#2b2618
  classDef outside fill:#f9f5ea,stroke:#cdbd96,color:#2b2618,stroke-dasharray:4 3
  classDef bad fill:#f4d9d3,stroke:#c43a3a,color:#2b2618
  classDef question fill:#f9f5ea,stroke:#d9a94e,color:#2b2618
```

A new book takes the place of a file with the same name only after the app has checked that it can read the new one. The reader is told when a download, a file or a WiFi book could not be added.

| How the book arrives            | Works on                | Worth knowing                                                                                                                                                                                 |
| ------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The sample book                 | Android and iOS         | The app copies it in at its first start, and again only when an update brings a changed sample book.                                                                                          |
| Download from Bloom Library     | Android and iOS         | The phone's own download service runs each download, so it goes on while the app is closed. A download that ended while the app was closed is added at the next start. On iOS, force-quitting the app cancels its downloads.                                                              |
| File that another app sends     | Android                 | The book list comes to the front and highlights the book, also when Android had ended the app in the background. A copy that the phone got after the file was last changed stays, and the file is left out. iOS does not offer the app for book files yet.                               |
| File that the reader picks      | Android; untried on iOS | It is added as a sent file is.                                                                                                                                                                |
| Bundle                          | as for any file         | Its books are added one by one, and none is highlighted. One that cannot be read is set aside under a name that ends in -BAD, and the rest are added.                                         |
| WiFi from Bloom Editor          | Android                 | The phone asks only for a book that it lacks or has in another version, and listens only while the WiFi screen is open and the app is in front. It tells Bloom Editor that a book arrived only once the app has added it. |
| `Bloom` folder, which USB fills | Android                 | Once the reader has allowed it, the app looks there at each start and return, and after each USB copy while the book list shows. "Find lost books" searches any folder that the reader picks. |
| SD card                         | Android                 | Nothing is copied to the books folder: the books are listed, and stay on the card.                                                                                                            |

### Opening a book

```mermaid
%%{init: {"sequence": {"mirrorActors": false}}}%%
sequenceDiagram
  actor P as Reader
  participant BP as Bloom Player
  participant L as Book list
  participant H as Mobile host
  participant F as The open book's folder
  P->>L: taps a book
  L->>H: asks to open the book
  H->>F: unpacks the book, in place of the one opened before
  Note right of F: holds one unpacked book at a time
  alt the book cannot be unpacked, or has no page to show
    H-->>L: answers with an error
    L-->>P: says "Unable to open book", and stays on the list
  else the book is unpacked
    H->>H: starts the reading time, and notes which book is open
    H-->>L: answers with the address of the unpacked book
    L->>BP: shows Bloom Player over the list, with that address
    BP->>F: loads the book's pages, pictures and sound
    loop while the reader reads
      BP->>L: reports how far the reader has got
      L->>H: passes the report on
    end
    P->>BP: taps Back
    BP->>L: says that Back was tapped
    L->>L: closes Bloom Player, with the list as it was left
    L->>H: says that the book closed
    H->>H: stops the reading time, and on Android queues the report for Segment
  end
```

The book list stays loaded under the book, so it keeps its shelf and its place.

| When                                                  | What happens                                                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| the reader taps READ NOW after a download             | Bloom Library closes, and the book opens in the same way                                                                  |
| Bloom Player finds that the book cannot rotate        | on Android the host locks the screen to the book's own orientation; iOS always stays in portrait                          |
| the app leaves the front while a book is open         | the book pauses, and the reading time stops until the app returns                                                         |
| Android ended the app while a book was open           | at the next start the book list asks the host which book it was, and opens it again at its first page, unless the reader has tapped another book or another app has sent a file by then |

### Sharing books

```mermaid
flowchart TD
  L["Book list"]:::ui -- "asks, when the reader shares a selection" --> Q{"One book, or more?"}:::question
  Q -- "one book" --> ONE["The book's own file"]:::files
  Q -- "several, or a shelf" --> B["One bundle, which the mobile host writes"]:::files
  ONE -- "goes to" --> S["The phone's share sheet"]:::outside
  B -- "goes to" --> S

  classDef ui fill:#d1e0ce,stroke:#2f7d45,color:#2b2618
  classDef files fill:#f4e3c2,stroke:#d9a94e,color:#2b2618
  classDef outside fill:#f9f5ea,stroke:#cdbd96,color:#2b2618,stroke-dasharray:4 3
  classDef question fill:#f9f5ea,stroke:#d9a94e,color:#2b2618
```

The share sheet hands the file to the app that the reader chooses, such as a chat app. On the phone that receives it, the file arrives as a file that another app sends.

| What is shared      | Works on                | Worth knowing                                                                                                                              |
| ------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Books and shelves   | Android; untried on iOS | A book on an SD card is copied first, because the share sheet takes only the app's own files.                                              |
| The app itself      | Android                 | "Share Bloom Reader app" sends the installed app as a file, or a link to the existing Bloom Reader's page on Google Play. The file fails on an install from Google Play. |

### Reading statistics

```mermaid
flowchart TD
  BP["Bloom Player"]:::player -- "reports the book's events, and how far the reader has got, to" --> L["Book list"]:::ui
  L -- "passes each report to" --> H["Mobile host, on Android"]:::host
  H -- "adds its own events, such as a download, and queues them all in" --> Q[("The queue, which holds up to 1000 events")]:::files
  IOS["Mobile host, on iOS (planned)"]:::planned -. "will queue its events in" .-> Q
  Q -- "is sent, when the phone is online, through Bloom Library's relay to" --> SEG["Segment, which feeds Bloom Library's statistics and partners' reports"]:::outside

  classDef ui fill:#d1e0ce,stroke:#2f7d45,color:#2b2618
  classDef player fill:#ddd7e7,stroke:#6553b8,color:#2b2618
  classDef host fill:#d9e4ef,stroke:#2a78d6,color:#2b2618
  classDef files fill:#f4e3c2,stroke:#d9a94e,color:#2b2618
  classDef outside fill:#f9f5ea,stroke:#cdbd96,color:#2b2618,stroke-dasharray:4 3
  classDef planned fill:#e8e7df,stroke:#8a948a,color:#2b2618,stroke-dasharray:6 4
```

Only Android sends statistics today: on iOS the mobile host drops the reports, and on Windows nothing takes them.

| When                                              | What happens                                                                                                |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| a book closes                                     | its report of pages read goes into the queue once, with the time that the book was open and in front        |
| the app stops before the book closes              | the report was saved, and goes into the queue at the next start                                             |
| 20 events wait, or 30 seconds pass after an event | the host sends the queue; when the phone is offline the events stay in the queue's file for the next try    |
| a project gives the phone a Stats ID              | every later event names the project and the device; the ID comes from a file in the `Bloom` folder or from a dialog |
| the reader allows location                        | downloads and Bloom Player's events carry the phone's location                                              |
| the build is not a beta or a release              | its events go to Segment's test source, and count in no published statistics                                |

## The bridge

### Requests and events

The page and the host send each other messages over the bridge. One list in the shared rules, which the code calls the contract, names every message and what it may hold, and both sides check each message against it.

| Message               | Who sends it | What it is for                                                                                    |
| --------------------- | ------------ | ------------------------------------------------------------------------------------------------- |
| Request               | the page     | asks the host to do something, such as open, delete or share a book; it always gets one answer    |
| Answer                | the host     | gives the result of one request, or an error                                                      |
| Event from the host   | the host     | says that something changed, such as "the books changed" or "Back was pressed"; it gets no answer |
| Event from the page   | the page     | hands the host each line that the page logged, for the error log; it gets no answer               |

On a phone, any page in a browser view can post to the host, so the mobile host checks who sent each message before it reads it.

```mermaid
sequenceDiagram
  participant L as Book list
  participant H as Mobile host
  Note over H: makes a new secret token each time the app starts
  H->>L: gives the page its one way to post, which holds the token
  Note over L: hides it, so that no other script in the page finds it
  L->>H: sends a request, and the token goes with it
  H->>H: checks the token, which page posted, and that the book list is the page showing
  alt a check fails
    Note over H: logs that it dropped the message, and does not answer
  else every check passes
    H->>H: checks that the request fits the contract, then does it
    H-->>L: answers with the result, or with an error
  end
  H->>L: sends an event when something changes
```

### What a book's script can reach

A book can hold scripts, in its activities. The token tells the app's pages from every other page, but it cannot tell the app's own code from a book's script that runs among those pages. So on Android the host also serves the app's pages and the open book from two separate web origins, and a browser keeps the scripts of one origin away from the pages of another.

```mermaid
flowchart LR
  subgraph app ["The app's origin"]
    L["Book list"]:::ui
    BP["Bloom Player"]:::player
  end
  subgraph book ["The book's origin"]
    B["The open book's files, and its activities"]:::player
  end
  subgraph library ["A browser view of its own"]
    BL["Bloom Library"]:::outside
  end
  H["Mobile host"]:::host

  L -- "shows a book in, and hears of reading and Back from" --> BP
  BP -- "loads" --> B
  L -- "may ask for anything in the contract from" --> H
  BL -- "may ask only to close itself or to hide the keyboard, from" --> H
  B -- "has every message dropped by" --> H

  classDef ui fill:#d1e0ce,stroke:#2f7d45,color:#2b2618
  classDef player fill:#ddd7e7,stroke:#6553b8,color:#2b2618
  classDef host fill:#d9e4ef,stroke:#2a78d6,color:#2b2618
  classDef outside fill:#f9f5ea,stroke:#cdbd96,color:#2b2618,stroke-dasharray:4 3
```

| Platform | Where the pages and the open book come from today                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android  | two origins that exist only inside the app; the book list's view is refused every other address, so it loads no website and no other file          |
| iOS      | plain files, so a script in a book can still reach the book list and the bridge; origins for iOS are planned                                        |
| Windows  | plain files; the shell checks no token, answers one request, to open Bloom Library, and gives no answer to the others                               |

## Planned

### One backend shared with Electron

Nothing gray in this diagram is built. Today the work of adding, downloading, listing and sharing books is written inside the mobile host. The plan is to move that work into shared code before the desktop gets its own books, so that the phone and the desktop run the same code and differ only in how they reach the device.

```mermaid
flowchart TB
  UI["Shared web UI"]:::ui
  MH["Mobile host"]:::host
  EB["Electron backend (planned)"]:::planned
  FL["Shared book work: adding, downloading, listing, sharing, statistics (planned)"]:::planned
  R["Shared rules for books and messages"]:::ui
  MD[("The phone's files, downloads and share sheet")]:::files
  ED[("Windows files, downloads and Save dialog (planned)")]:::planned

  UI -- "asks, over the bridge" --> MH
  UI -. "will ask, over the same bridge" .-> EB
  MH -. "will hand its book work to" .-> FL
  EB -. "will hand its book work to" .-> FL
  FL -. "will follow" .-> R
  FL -. "will reach, through the mobile host" .-> MD
  FL -. "will reach, through the Electron backend" .-> ED

  classDef ui fill:#d1e0ce,stroke:#2f7d45,color:#2b2618
  classDef host fill:#d9e4ef,stroke:#2a78d6,color:#2b2618
  classDef files fill:#f4e3c2,stroke:#d9a94e,color:#2b2618
  classDef planned fill:#e8e7df,stroke:#8a948a,color:#2b2618,stroke-dasharray:6 4
```

| Part                                  | Today                                       | Planned                                                                                 |
| ------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------- |
| Messages, and the rules for books     | shared already, and used by the mobile host | the Electron backend will use them too                                                  |
| Adding, downloading, listing, sharing | in the mobile host                          | will move to shared code when work on the Electron backend starts                       |
| Statistics                            | in the mobile host, sent on Android only    | will move just before the desktop's statistics; how the desktop counts them is put off   |
| Pages and the open book on Windows    | plain files                                 | will come from two origins inside the app, as on Android                                |
| A double-click on a book file         | does nothing                                | decided: the app will copy the book into the list and open it at once                   |
| Books over WiFi on Windows            | not built                                   | decided: left out; a book comes as a file or from Bloom Library                         |

The decisions behind this plan are in [decisions.md](decisions.md#electron), and its steps are in the [Electron plan](research/plan-electron.md#5-the-prs-in-order). Where the two disagree, the decision is right.

### Planned for iOS

iOS comes before Electron in [the order of the targets](../PLAN.md#the-order-of-the-targets). This table has what is decided or designed for it and changes a diagram on this page; [targets/ios.md](targets/ios.md#to-do) has the whole list.

| Part                             | Today                                             | Planned                                                                                                      |
| -------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Files that other apps send       | iOS never offers the app for a book file          | the app will declare its file types, so that the share sheet and AirDrop offer it                            |
| Reading statistics               | nothing is sent                                   | decided: iOS will send to Segment; whether to the same sources as Android is put off                         |
| The app's own origins            | plain files                                       | the pages and the open book will each come from an origin of the app's own, as on Android                    |
| Links to other sites             | stay in the app, as on Android                    | decided: they will open in Safari                                                                            |
| Books from a computer            | not built                                         | tentative: the reader drags a book file onto the app in Finder, or sends it to the phone and taps it         |
| Books over WiFi                  | not built                                         | open: how an iPhone finds Bloom Editor is still a research question                                          |
| "Share Bloom Reader app"         | left out of the drawer                            | decided: it will share the link to the App Store                                                             |
