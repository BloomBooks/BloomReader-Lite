# How BloomReader-Lite works

BloomReader-Lite is one web page, the book list, that runs inside a small native app on each kind of device. The page draws what the reader sees, and the native app around it, the host, does what a web page cannot: it keeps the books, unpacks them and downloads them.

The diagrams show what the code does today, except where a box or a heading says "planned". What each platform still lacks is in [targets/android.md](targets/android.md), [targets/ios.md](targets/ios.md) and [targets/electron.md](targets/electron.md).

| Color in the diagrams | What it is                                        |
| --------------------- | ------------------------------------------------- |
| Pale green, rounded   | the reader, a person                              |
| Green                 | the shared web UI, which every platform shows     |
| Purple                | Bloom Player, and the book that it shows          |
| Blue                  | a native host, the part made for one platform     |
| Amber                 | files on the device                               |
| Dashed, cream         | something outside the app                         |
| Dashed, gray          | planned, and not built yet                        |
| Red                   | what happens when something fails or is refused   |
| Cream, amber border   | a question that the app asks                      |

## The pieces

```mermaid
flowchart TB
  P(["Reader"]):::person
  UI["Shared web UI, the same on every platform"]:::ui
  BP["Bloom Player, in a frame over the book list"]:::player
  E["Electron shell, for Windows"]:::host
  H["Mobile host, for Android and iOS"]:::host
  BE["Bloom Editor, on a computer"]:::outside
  BL["Bloom Library"]:::outside
  F[("The phone's files: books, thumbnails, the stored list")]:::files
  SEG["Segment, which collects the reading statistics"]:::outside

  P -- "chooses a book in" --> UI
  UI -- "opens the book in" --> BP
  UI -- "on Windows, asks to open Bloom Library" --> E
  UI -- "on a phone, asks for books and actions" --> H
  E -- "shows" --> BL
  H -- "shows, and downloads books from" --> BL
  H -- "keeps books in" --> F
  BE -- "sends books over WiFi to, on Android" --> H
  H -- "sends reading events to, on Android" --> SEG

  classDef person fill:#d8e0cf,stroke:#4f7e4a,color:#2b2618
  classDef ui fill:#d1e0ce,stroke:#2f7d45,color:#2b2618
  classDef player fill:#ddd7e7,stroke:#6553b8,color:#2b2618
  classDef host fill:#d9e4ef,stroke:#2a78d6,color:#2b2618
  classDef files fill:#f4e3c2,stroke:#d9a94e,color:#2b2618
  classDef outside fill:#f9f5ea,stroke:#cdbd96,color:#2b2618,stroke-dasharray:4 3
```

| Piece          | What it does today                                                                                   | Where its code is                      |
| -------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Shared web UI  | draws everything except Bloom Library's bar and the system's own dialogs; never sees a file path      | `packages/web`                         |
| Shared rules   | say what the UI and a host may ask each other, and how a book, a shelf and a bundle are read         | `packages/shared`                      |
| Bloom Player   | shows the open book, in the same way on every platform                                               | the `bloom-player` package             |
| Mobile host    | does the native work on Android and iOS; some of it, such as WiFi and analytics, is on Android only  | `packages/mobile`                      |
| Electron shell | shows the web UI and Bloom Library; it has no books yet, so its book list stays empty                | `packages/electron`                    |

## How the page and the host talk

The page and the host send each other messages over what the code calls the bridge. A request always gets one answer. An event goes one way, such as "the books changed" or "Back was pressed", and gets none.

```mermaid
sequenceDiagram
  participant L as Book list
  participant H as Mobile host
  Note over H: makes a new secret token each time the app starts
  H->>L: gives the page its one way to post, which holds the token
  Note over L: hides it, so that no other script in the page finds it
  L->>H: sends a request, and the token goes with it
  H->>H: checks the token, where the message came from, and that the book list is the page showing
  alt a check fails
    Note over H: logs that it dropped the message, and does not answer
  else every check passes
    H->>H: checks that the request fits the shared contract, then does it
    H-->>L: answers with the result, or with an error
  end
  H->>L: sends an event when something changes
```

The token alone is not enough, because a script inside a book could try to use the page's way to post. So on Android the host also serves the app's pages and the open book from two separate web origins, and a browser keeps the scripts of one origin away from the pages of another.

```mermaid
flowchart LR
  subgraph app ["The app's origin"]
    L["Book list"]:::ui
    BP["Bloom Player"]:::player
  end
  subgraph book ["The book's origin"]
    B["Open book and its activities"]:::player
  end
  subgraph library ["A browser view of its own"]
    BL["Bloom Library"]:::outside
  end
  H["Mobile host"]:::host
  X["Dropped, and logged"]:::bad

  BP -- "shows" --> B
  BP -- "reports reading and Back to" --> L
  L -- "may ask for anything in the contract from" --> H
  BL -- "may ask only to close itself or to hide the keyboard, from" --> H
  B -- "posts messages that are" --> X

  classDef ui fill:#d1e0ce,stroke:#2f7d45,color:#2b2618
  classDef player fill:#ddd7e7,stroke:#6553b8,color:#2b2618
  classDef host fill:#d9e4ef,stroke:#2a78d6,color:#2b2618
  classDef outside fill:#f9f5ea,stroke:#cdbd96,color:#2b2618,stroke-dasharray:4 3
  classDef bad fill:#f4d9d3,stroke:#c43a3a,color:#2b2618
```

| Platform | Where the pages and the open book come from today                                                                      |
| -------- | ---------------------------------------------------------------------------------------------------------------------- |
| Android  | two origins that exist only inside the app; the book list's view is refused every other address, so it loads no website |
| iOS      | plain files, so a script in a book can still reach the book list; an origin for iOS is not built                       |
| Electron | plain files; the shell answers one request, to open Bloom Library, and gives no answer to the others                   |

## Opening a book

```mermaid
sequenceDiagram
  actor P as Reader
  participant L as Book list
  participant H as Mobile host
  participant F as The app's files
  participant BP as Bloom Player
  P->>L: taps a book
  L->>H: asks to open the book
  H->>F: unpacks it, in place of the book opened before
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

The book list stays loaded under the book, so it keeps its shelf and its place. Only one book is unpacked at a time.

| When                                                      | What happens                                                                              |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| the reader taps READ NOW after a download                 | the book opens in the same way                                                            |
| Android ended the app while a book was open               | the host tells the book list which book it was, and it opens again at its first page      |
| the phone is offline when a book closes                   | the report waits in a file, and goes to Segment later                                     |

## A book arrives

```mermaid
flowchart TD
  BL["Bloom Library"]:::outside -- "starts a download in" --> DL["The phone's download service, which goes on after the app closes"]:::host
  SENT["Another app, or the reader with the file picker"]:::outside -- "gives a book, a shelf or a bundle to" --> IMP["The import, in the mobile host"]:::host
  BE["Bloom Editor, on a computer"]:::outside -- "sends over WiFi to" --> W["The WiFi screen, while it is open"]:::ui
  BE -- "copies over USB into" --> BF[("The phone's Bloom folder")]:::files
  W -- "has each book added by" --> IMP
  BF -- "is searched for new books by" --> IMP
  DL -- "hands over the whole file, to ask" --> OK{"Can the app read it?"}:::question
  IMP -- "copies each file, one at a time out of a bundle, to ask" --> OK
  OK -- yes --> BOOKS[("The app's books folder")]:::files
  OK -- no --> BAD["Not added, and any earlier copy stays as it was"]:::bad
  BOOKS -- "shows its new book in" --> L["Book list"]:::ui

  classDef ui fill:#d1e0ce,stroke:#2f7d45,color:#2b2618
  classDef host fill:#d9e4ef,stroke:#2a78d6,color:#2b2618
  classDef files fill:#f4e3c2,stroke:#d9a94e,color:#2b2618
  classDef outside fill:#f9f5ea,stroke:#cdbd96,color:#2b2618,stroke-dasharray:4 3
  classDef bad fill:#f4d9d3,stroke:#c43a3a,color:#2b2618
  classDef question fill:#f9f5ea,stroke:#d9a94e,color:#2b2618
```

A new book takes the place of a file with the same name only after the app has checked that it can read the new one.

| How the book arrives              | Works on         | Worth knowing                                                                                                                                  |
| --------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Download from Bloom Library       | Android and iOS  | A download that ended while the app was closed is added at the next start. On iOS, force-quitting the app cancels its downloads.                 |
| File that another app sends       | Android          | The book list comes to the front and highlights the book. A copy on the phone that is newer than the file stays. iOS does not offer the app yet. |
| File that the reader picks        | Android; untried on iOS | It is added as a sent file is.                                                                                                          |
| Bundle                            | as for any file  | Its books are added one by one. One that cannot be read is set aside under a name that ends in -BAD, and the rest are added.                    |
| WiFi from Bloom Editor            | Android          | The phone asks only for a book that it lacks or has in another version, and listens only while the WiFi screen is open and the app is in front. |
| `Bloom` folder, which USB fills   | Android          | Once the reader has allowed it, the app looks there at each start and return, and after each USB copy while the book list shows. "Find lost books" searches any folder that the reader picks. |
| SD card                           | Android          | Nothing is added to the books folder: the books are listed, and stay on the card.                                                              |

## Planned: one backend shared with Electron

Nothing gray in this diagram is built. Today the work of adding, downloading, listing and sharing books is written inside the mobile host. The plan is to move that work into shared code before the desktop gets its own books, so that the phone and the desktop run the same code and differ only in how they reach the device.

```mermaid
flowchart TB
  UI["Shared web UI"]:::ui
  MH["Mobile host"]:::host
  EB["Electron backend (planned)"]:::planned
  FL["Shared book work: adding, downloading, listing, sharing, analytics (planned)"]:::planned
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

| Part                                 | Today                                               | Planned                                                                                       |
| ------------------------------------ | --------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Messages, and the rules for books    | shared already, and used by the mobile host         | the Electron backend will use them too                                                        |
| Adding, downloading, listing, sharing | in the mobile host                                 | will move to shared code when work on the Electron backend starts                             |
| Analytics                            | in the mobile host, sent on Android only            | will move just before the desktop's analytics; how desktop reading is counted is undecided    |
| Pages and the open book on Windows   | plain files                                         | will come from two origins inside the app, as on Android                                      |
| A double-click on a book file        | does nothing                                        | undecided: copy the book into the list and open it, or only open it                           |
| Books over WiFi on Windows           | not built                                           | undecided: late in the order, or left out                                                     |

The decisions that this plan waits for are in [decisions.md](decisions.md#electron), and its steps are in the [Electron plan](research/plan-electron.md#5-the-prs-in-order).
