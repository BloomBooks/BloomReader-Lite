Code that the frontend (packages/web) and the backends (packages/mobile, the mock backend in packages/web, and later
packages/electron and a browser backend) share: the book models, the rules for a backend's books, i18n, and the bridge
between the frontend and a backend.
The other packages, and their tests, import its source by package name, such as `bloom-reader-shared/bridge/contract`
for `src/bridge/contract.ts` (see `exports` in `package.json`), and compile it themselves. `vp run build` only
type-checks it.

## The book rules (src/books)

Plain functions over data, which never touch a file, so every backend gives the same answers. Each backend does its own
reading and writing (packages/mobile uses expo-file-system, the zip reader in modules/app-origin and AsyncStorage) and calls them:

- `bookMeta.ts` reads a book's `meta.json`, works out its features, and makes the `StoredBook` that a backend keeps.
- `htmlFile.ts` chooses a book's HTML file from the names of the files in it.
- `bookIds.ts` gives each book an opaque id for the frontend, and turns the id back into the book's path.
- `storedCollection.ts` holds what a backend stores about its books and shelves (`StoredCollection`, with paths), and
  the rules that change it: adding a book, merging, deleting a book or a shelf, and dropping items whose files are gone.
  `collectionForFrontend` makes the collection that the frontend sees, with an opaque
  id for each book in place of its path.

The models in `src/models` are what the frontend sees: no paths, only ids.

## The bridge (src/bridge)

- `contract.ts` defines every method, with its params and result, and every event, as zod schemas. The types come
  from the schemas, and both sides check what arrives against them.
- Every message is an envelope, `{ kind: "request" | "response" | "event", id, method, params | result | error }`,
  sent as a string of JSON. A request always gets one response: its result, or an error with a code and a message.
- `createClient(transport)` gives the frontend one typed async function per method, each with a timeout.
  `createServer(transport, handlers)` gives a backend the parsing, the `try` and the reply: a handler is
  `async (params) => result`. `sendEvent` sends an event to the frontend.
- `noFeatureHandlers.ts` has the handlers of every feature that a backend may lack, such as receiving over WiFi. A
  backend spreads them into its own handlers and writes only those of the features that it has.
- A `Transport` is `{ send(string), onMessage(callback) }`. `transport.ts` has an in-process pair for the mock backend
  and for tests, `webView.ts` the React Native WebView's page half and the script with which the native host
  delivers a message. The native host's half is in packages/mobile/src/api/webViewHostTransport.ts.
- Bloom Player's messages are not bridge messages. packages/mobile/src/api/receiveMessage.ts handles them.

To add a method, add it to `contract.ts`. Each backend's handlers then fail to compile until they have it.

`vp run test` runs the tests.
