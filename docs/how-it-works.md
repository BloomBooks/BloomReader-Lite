# How BloomReader-Lite works

BloomReader-Lite is the app that is to replace the existing Bloom Reader on Android, and to bring the same reader to iOS and to Windows. It is one web page, the book list, that runs inside a small native app on each kind of device. The page draws what the reader sees. The native app around it, the host, does what a web page cannot: it keeps the books, opens them, downloads them and sends the reading statistics.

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
  E["Electron host, for Windows"]:::host
  F[("What the host keeps on the device: books, thumbnails, the list of books")]:::files
  BE["Bloom Editor, on a computer"]:::outside
  BL["Bloom Library"]:::outside
  SEG["Segment, which collects the reading statistics"]:::outside

  P -- "chooses a book in" --> UI
  UI -- "shows the open book in" --> BP
  UI -- "on Windows, asks for books and actions from" --> E
  UI -- "on a phone, asks for books and actions from" --> H
  BP -- "on a phone, asks for each file of the open book from" --> H
  BP -- "on Windows, asks for each file of the open book from" --> E
  E -- "shows, and downloads books from" --> BL
  E -- "keeps books, and extracts the open book's files, in" --> F
  H -- "keeps books, and extracts the open book's files, in" --> F
  H -- "shows, and downloads books from" --> BL
  BE -- "sends books over WiFi and USB to, on Android" --> H
  SEG -- "gets reading events from, on Android" --> H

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
| Shared book work | adds, downloads, lists, opens and shares books, with the files that each host gives it                  | `packages/shared`          |
| Bloom Player   | shows the open book, in the same way on every platform                                                    | the `bloom-player` package |
| Mobile host    | does the native work on Android and iOS; Kotlin modules add what only Android has, such as WiFi           | `packages/mobile`          |
| Electron host  | does the native work on Windows, and shows the web UI and Bloom Library in one window                     | `packages/electron`        |

| Platform | Its host       | Works today                                                                              | Not built yet                                                                                                                         |
| -------- | -------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Android  | mobile host    | everything on this page that is not marked planned                                       | what [targets/android.md](targets/android.md#to-do) lists before the app can replace the existing Bloom Reader                         |
| iOS      | mobile host    | the book list, reading a book, Bloom Library, downloads, and files that other apps send  | books over WiFi or from a computer, reading statistics, and sharing the app itself                                                    |
| Windows  | Electron host  | the book list, reading, opening files, Bloom Library and downloads                       | sharing, links between books, reading statistics, signing and updates                                                                 |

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
| another app sends a book file while the app runs                   | the book list comes to the front: the open book and Bloom Library close                          |
| the reader opens a book file on Windows                            | the open book and Bloom Library close, and the new book opens over the book list                 |
| the reader taps a link to a website in a book                      | the link opens in the device's browser                                                           |
| the reader taps a link to another site in Bloom Library            | on Android the site stays in the app, unless Bloom Library marked the link to open in the device's browser; on iOS it opens in Safari |
| Bloom Library cannot be loaded, as when the phone is offline       | its screen says "Bloom Library could not be opened. Please connect to the internet and try again.", and its Back still works |

## Books

### A book arrives

Every way in ends at the same question, and only a book that the app can read reaches the books folder.

```mermaid
flowchart TD
  BL["Bloom Library"]:::outside -- "starts a download in" --> DL["The host's downloads, which on a phone go on after the app closes"]:::host
  SENT["Another app, or the reader, with a file"]:::outside -- "gives a book, a shelf or a bundle to" --> IMP["The import, in the host"]:::host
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
| The sample book                 | every platform          | The app copies it in at its first start, and again only when an update brings a changed sample book.                                                                                          |
| Download from Bloom Library     | every platform          | On Windows a download stops when the app closes. On a phone, the phone's own download service runs each download, so it goes on while the app is closed. A download that ended while the app was closed is added at the next start, and the reader is told once the app is in front. On iOS, force-quitting the app cancels its downloads, and the next start says that they failed.                                                              |
| File that another app sends     | Android and iOS         | The book list comes to the front and highlights the book, also when the system had ended the app in the background. A copy that the phone got after the file was last changed stays, and the file is left out. |
| File that the reader picks      | Android and iOS         | It is added as a sent file is.                                                                                                                                                                |
| File that the reader opens      | Windows                 | A double-click, a file dropped on the window, or the file dialog. The book is added, in place of any copy that the list has, and opens at once. A book's source, a `.bloom` or `.bloomSource` file, opens without being added. |
| Bundle                          | as for any file         | Its books are added one by one, and none is highlighted. One that cannot be read is set aside under a name that ends in -BAD, and the rest are added.                                         |
| WiFi from Bloom Editor          | Android                 | The phone asks only for a book that it lacks or has in another version, and listens only while the WiFi screen is open and the app is in front.                                               |
| `Bloom` folder, which USB fills | Android                 | Once the reader has allowed it, the app looks there at each start and return, and after each USB copy while the book list shows. "Find lost books" searches any folder that the reader picks. |
| SD card                         | Android                 | Nothing is copied to the books folder: the books are listed, and stay on the card.                                                                                                            |

### Opening a book

```mermaid
%%{init: {"sequence": {"mirrorActors": false}}}%%
sequenceDiagram
  actor P as Reader
  participant BP as Bloom Player
  participant L as Book list
  participant H as Host
  participant F as The open book's folder
  P->>L: taps a book
  L->>H: asks to open the book
  H->>F: closes the book opened before, if it is still open, and deletes its files
  Note right of F: holds files of one book at a time
  H->>H: opens the book's zip, and looks for its page
  alt the book cannot be opened, or has no page to show
    H-->>L: answers with an error
    L-->>P: says "Unable to open book", and stays on the list
  else the book is open
    H->>H: on a phone, starts the reading time, and notes which book is open
    H-->>L: answers with the address of the book's page
    L->>BP: shows Bloom Player over the list, with that address
    loop for each page, picture, sound and video, as Bloom Player needs it
      BP->>H: asks for the file
      H->>F: extracts the file from the zip, unless it is there already
      H-->>BP: answers with the file, or with the part of it asked for
    end
    loop while the reader reads
      BP->>L: reports how far the reader has got
      L->>H: passes the report on
    end
    P->>BP: taps Back
    BP->>L: says that Back was tapped
    L->>L: closes Bloom Player, with the list as it was left
    L->>H: says that the book closed
    H->>F: closes the book's zip, and deletes the files extracted from it
    H->>H: on a phone, stops the reading time, and on Android queues the report for Segment
  end
```

The book list stays loaded under the book, so it keeps its shelf and its place.

Nothing is unzipped before it is needed, so a large book opens as fast as a small one. The exception is a book on an SD card: the host unzips all of it into the folder as it opens.

| When                                                  | What happens                                                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| the reader taps READ NOW after a download             | Bloom Library closes, and the book opens in the same way                                                                  |
| Bloom Player finds that the book cannot rotate        | the host locks the screen to the book's own orientation, though an iPad may ignore that                                   |
| the app leaves the front while a book is open         | the book pauses, and the reading time stops until the app returns; on Windows it pauses only while nothing of the window shows |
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
| Books and shelves   | Android; untried on iOS; not on Windows | A book on an SD card is copied first, because the share sheet takes only the app's own files.                                              |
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

Only Android sends statistics today: on iOS the mobile host drops the reports, and on Windows the host drops them too.

| When                                              | What happens                                                                                                |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| a book closes                                     | its report of pages read goes into the queue once, with the time that the book was open and in front        |
| the app stops before the book closes              | the report was saved, and goes into the queue at the next start                                             |
| 20 events wait, or 30 seconds pass after an event | the host sends the queue; when the phone is offline the events stay in the queue's file for the next try    |
| a project gives the phone a Stats ID              | every later event names the project and the device; the ID comes from a file in the `Bloom` folder or from a dialog |
| the reader allows location                        | downloads and Bloom Player's events carry the phone's location                                              |
| the app is still a preview, not yet in the place of the existing Bloom Reader | its events go to Segment's test source, and count in no published statistics |

## The bridge

### Requests and events

The page and the host send each other messages over the bridge. One list in the shared rules, which the code calls the contract, names every message and what it may hold, and both sides check each message against it.

| Message               | Who sends it | What it is for                                                                                    |
| --------------------- | ------------ | ------------------------------------------------------------------------------------------------- |
| Request               | the page     | asks the host to do something, such as open, delete or share a book; it always gets one answer    |
| Answer                | the host     | gives the result of one request, or an error                                                      |
| Event from the host   | the host     | says that something changed, such as "the books changed" or "Back was pressed"; it gets no answer |
| Event from the page   | the page     | hands the host each line that the page logged, for the error log; it gets no answer               |

On a phone, any page in a browser view can post to the host, so the mobile host checks who sent each message before it reads it. On Windows, Electron says which page sent a message, so the host needs no token: it hears only the book list's page.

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

A book can hold scripts, in its activities. The token tells the app's pages from every other page, but it cannot tell the app's own code from a book's script that runs among those pages. So the host also serves the app's pages and the open book from two separate web origins, and a browser keeps the scripts of one origin away from the pages of another. Bloom Player's page is one of the app's, and it takes in the text of the book's own pages. So the host also tells the browser to run only script files there, and a script that is written into a book's page does nothing. One way in stays open: a book can bring a script file for an activity of its own, and Bloom Player runs that file in its own page, where it can do whatever the book list can.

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
  H["Host"]:::host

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
| iOS      | two origins that exist only inside the app, as on Android; the book list's view is refused every website                                          |
| Windows  | two origins that exist only inside the app; the window is refused every other address, so a book loads no website and no other file                  |

## Planned

### What Windows still lacks

The phone and the desktop run the same book work and differ only in how they reach the device. This table has what is planned for Windows and changes a diagram on this page; [targets/electron.md](targets/electron.md#to-do) has the whole list.

| Part                                  | Today                                       | Planned                                                                                 |
| ------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------- |
| Statistics                            | in the mobile host, sent on Android only    | will move to shared code just before the desktop's statistics; how the desktop counts them is put off |
| Sharing books                         | not offered                                 | the reader will save a book or a bundle as a file                                       |
| Links between books                   | not followed                                | will open the other book, as in BloomPUB Viewer                                         |
| A double-click on a book file         | opens the app only once the reader has chosen it for such files | the released app will take the file types                           |
| Books over WiFi on Windows            | not built                                   | decided: left out; a book comes as a file or from Bloom Library                         |

The decisions behind this plan are in [decisions.md](decisions.md#electron), and its steps are in the [Electron plan](research/plan-electron.md#5-the-prs-in-order). Where the two disagree, the decision is right.

### Planned for iOS

iOS comes before Electron in [the order of the targets](../PLAN.md#the-order-of-the-targets). This table has what is decided or designed for it and changes a diagram on this page; [targets/ios.md](targets/ios.md#to-do) has the whole list.

| Part                             | Today                                             | Planned                                                                                                      |
| -------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Reading statistics               | nothing is sent                                   | decided: iOS will send to Segment; whether to the same sources as Android is put off                         |
| Books from a computer            | not built                                         | tentative: the reader drags a book file onto the app in Finder, or sends it to the phone and taps it         |
| Books over WiFi                  | not built                                         | open: how an iPhone finds Bloom Editor is still a research question                                          |
| "Share Bloom Reader app"         | left out of the drawer                            | decided: it will share the link to the App Store                                                             |
