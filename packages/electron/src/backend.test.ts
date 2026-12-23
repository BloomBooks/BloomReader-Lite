import { createClient } from "bloom-reader-shared/bridge/client";
import { createInProcessTransportPair } from "bloom-reader-shared/bridge/transport";
import type { Arrival, Downloads } from "bloom-reader-shared/bridge/contract";
import type { BookCollection } from "bloom-reader-shared/models/BookCollection";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { createSchemeHandler, type ServedFolders } from "./appScheme";
import { type Backend, createBackend } from "./backend";
import { windowsFileName } from "./bookFiles";
import type { DownloadItem } from "./downloader";
import { createOpenBook, type OpenBook } from "./openBook";
import { bookOf, bundleOf, newTestFolder } from "./testBooks";

// The backend with real files, and the frontend's own client to ask it. Only Electron is a fake.

/** For what depends on the file system of Windows, where names that differ only in capitals name one file. */
const onWindows = test.runIf(process.platform === "win32");

let root: string;
let stored: Map<string, string>;
let chosen: string[];
let backend: Backend;
let openBook: OpenBook;
let client: ReturnType<typeof createClient>;
let events: string[];
const host = { openLibrary: vi.fn(), closeLibrary: vi.fn(), openExternally: vi.fn(async () => {}), logError: vi.fn() };

const folder = (name: string) => path.join(root, "data", name);
const booksOnDisk = () => fs.readdirSync(folder("Books")).sort();
/** What is left of the files that the backend worked with on the way. */
const leftovers = () => (fs.existsSync(folder("Temp")) ? fs.readdirSync(folder("Temp")) : []);
/** Writes a file outside the app's folders, as the user has it, and gives its path. */
function userFile(name: string, content: string | Buffer): string {
    const filePath = path.join(root, name);
    fs.writeFileSync(filePath, content);
    return filePath;
}
const bookWithId = (title: string, bookInstanceId?: string) =>
    bookOf(title, { "meta.json": JSON.stringify({ title, bookInstanceId }) });
const shelfOf = (id: string) => JSON.stringify({ id, label: [{ en: id }], color: "ffcc00" });

async function start() {
    const [page, main] = createInProcessTransportPair();
    openBook = createOpenBook();
    backend = createBackend(
        { books: folder("Books"), thumbnails: folder("Thumbnails"), openBooks: folder("OpenBooks"), temp: folder("Temp") },
        {
            ...host,
            transport: main,
            openBook,
            storage: {
                getItem: async (key) => stored.get(key) ?? null,
                setItem: async (key, value) => void stored.set(key, value),
                removeItem: async (key) => void stored.delete(key),
            },
            appVersion: "1.2.3",
            setDownloadStripShown: () => {},
            setHandlesBack: () => {},
            chooseFiles: async () => chosen,
        }
    );
    client = createClient(page);
    events = [];
    for (const event of ["closeBook", "arrivalsWaiting", "downloadsEnded"] as const)
        client.on(event, () => events.push(event));
    await backend.start(path.join(root, "Sample.bloompub"));
}

beforeEach(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    Object.values(host).forEach((fn) => fn.mockClear());
    root = newTestFolder();
    stored = new Map();
    chosen = [];
    userFile("Sample.bloompub", bookOf("Sample", { "thumbnail.png": "picture" }));
    await start();
});
afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(root, { recursive: true, maxRetries: 5, retryDelay: 50 });
});

const titles = ({ books, shelves }: BookCollection) => [...books.map((b) => b.title), ...shelves.map((s) => s.id)].sort();
const listed = async () => titles(await client.methods.getBookCollection());
const bookNamed = async (title: string) =>
    (await client.methods.getBookCollection()).books.find((b) => b.title === title)!;
/** What the app's URL scheme answers for a URL of the open book or of a thumbnail, or its status when it has no file. */
const served = async (url: string) => {
    const folders = { openBooks: folder("OpenBooks"), thumbnails: folder("Thumbnails") } as ServedFolders;
    const response = await createSchemeHandler(folders, openBook)(new Request(url));
    return response.ok ? response.text() : response.status;
};
const summary = (arrival: Arrival) =>
    arrival.outcome === "added"
        ? ["added", "title" in arrival.item ? arrival.item.title : arrival.item.id, arrival.open ?? false]
        : arrival.outcome === "failed"
          ? ["failed", arrival.fileName, arrival.problem]
          : [arrival.outcome];

describe("the book list", () => {
    test("the first start has the sample book, with its thumbnail", async () => {
        expect(await listed()).toEqual(["Sample"]);
        const { url } = await client.methods.getThumbnail({ bookId: (await bookNamed("Sample")).id });
        expect(url).toMatch(/^bloomreader:\/\/app\/thumbs\//);
        expect(await served(url)).toBe("picture");
    });

    test("a sample book that the user deleted stays deleted, until a new version of the app changes it", async () => {
        await client.methods.deleteBook({ bookId: (await bookNamed("Sample")).id });
        expect(booksOnDisk()).toEqual([]);
        expect(fs.readdirSync(folder("Thumbnails"))).toEqual([]);
        await start();
        expect(await listed()).toEqual([]);
        userFile("Sample.bloompub", bookOf("Better Sample"));
        await start();
        expect(await listed()).toEqual(["Better Sample"]);
    });

    test("a start finds the files that were put in the books folder or taken from it meanwhile", async () => {
        fs.writeFileSync(path.join(folder("Books"), "100% # ကကြီး.bloompub"), bookOf("Moon"));
        fs.writeFileSync(path.join(folder("Books"), "Notes.txt"), "not a book");
        fs.rmSync(path.join(folder("Books"), "Sample.bloompub"));
        await start();
        await vi.waitFor(async () => expect(await listed()).toEqual(["Moon"]));
    });

    test("deleting a shelf deletes what is on it", async () => {
        const onShelf = bookOf("Owl", { "meta.json": JSON.stringify({ title: "Owl", tags: ["bookshelf:birds"] }) });
        await backend.openFiles([userFile("Owl.bloompub", onShelf), userFile("birds.bloomshelf", shelfOf("birds"))]);
        expect(await listed()).toEqual(["Owl", "Sample", "birds"]);
        await client.methods.deleteShelf({ shelfId: "birds" });
        expect(await listed()).toEqual(["Sample"]);
        expect(booksOnDisk()).toEqual(["Sample.bloompub"]);
    });
});

describe("reading", () => {
    test("opens a book from an origin of its own, in a window, and each opening has new URLs", async () => {
        const { id } = await bookNamed("Sample");
        const first = await client.methods.openBook({ bookId: id, shelfIds: [] });
        expect(first.inWindow).toBe(true);
        expect(first.url).toMatch(/^bloomreader:\/\/book\/\d+\/Sample\.htm$/);
        expect(await served(first.url)).toContain("Sample");
        const second = await client.methods.openBook({ bookId: id, shelfIds: [] });
        expect(second.url).not.toBe(first.url);
        expect(await served(second.url)).toContain("Sample");
        // Only the files of the book that shows are kept, and no request gets one of the opening before.
        expect(fs.readdirSync(folder("OpenBooks"))).toHaveLength(1);
        expect(await served(first.url)).toBe(404);
    });

    /** Opens the book "Moon" from the list, and gives the URL of a file in it. */
    async function readMoon(sound: string): Promise<(name: string) => string> {
        await backend.openFiles([userFile("Moon.bloompub", bookOf("Moon", { "audio/a.mp3": sound, "b.png": "picture" }))]);
        const { url } = await client.methods.openBook({ bookId: (await bookNamed("Moon")).id, shelfIds: [] });
        expect(await served(url)).toContain("Moon");
        return (name) => new URL(name, url).href;
    }

    test("a file of a book is extracted when it is asked for, and no other is", async () => {
        const fileOf = await readMoon("sound");
        const [opening] = fs.readdirSync(folder("OpenBooks"));
        const extracted = () => fs.readdirSync(path.join(folder("OpenBooks"), opening), { recursive: true }).sort();
        expect(extracted()).toEqual(["Moon.htm"]);
        expect(await served(fileOf("audio/a.mp3"))).toBe("sound");
        expect(extracted()).toEqual(["Moon.htm", "audio", path.join("audio", "a.mp3")]);
    });

    test("the open book can be deleted", async () => {
        const fileOf = await readMoon("sound");
        await client.methods.deleteBook({ bookId: (await bookNamed("Moon")).id });
        expect(booksOnDisk()).toEqual(["Sample.bloompub"]);
        expect(fs.existsSync(folder("OpenBooks"))).toBe(false);
        expect(await served(fileOf("audio/a.mp3"))).toBe(404);
    });

    test("once the user has closed a book, another program can replace its file", async () => {
        await readMoon("sound");
        await client.methods.bookClosed();
        fs.renameSync(userFile("New.bloompub", bookOf("New")), path.join(folder("Books"), "Moon.bloompub"));
        expect(booksOnDisk()).toEqual(["Moon.bloompub", "Sample.bloompub"]);
    });

    test("a file that the user opens takes the place of the open book", async () => {
        await readMoon("old sound");
        const fileOf = await readMoon("new sound");
        expect(booksOnDisk()).toEqual(["Moon.bloompub", "Sample.bloompub"]);
        expect(await served(fileOf("audio/a.mp3"))).toBe("new sound");
    });

    test("a new version of the open book can arrive while the user reads the old one, which goes on showing", async () => {
        const fileOf = await readMoon("old sound");
        await backend.openFiles([userFile("Moon.bloompub", bookOf("Moon", { "audio/a.mp3": "new sound" }))]);
        expect((await client.methods.takeArrivals()).map(summary)).toEqual([
            ["added", "Moon", true],
            ["added", "Moon", true],
        ]);
        // The page asks for these only now.
        expect(await served(fileOf("audio/a.mp3"))).toBe("old sound");
        expect(await served(fileOf("b.png"))).toBe("picture");
    });
});

describe("opening files", () => {
    const arrivals = async () => (await client.methods.takeArrivals()).map(summary);

    test("a book is copied into the book list and opens, and what covers the list closes first", async () => {
        const mine = userFile("Moon.bloomd", bookOf("Moon"));
        await backend.openFiles([mine]);
        expect(host.closeLibrary).toHaveBeenCalledOnce();
        expect(events).toEqual(["closeBook", "arrivalsWaiting"]);
        expect(await arrivals()).toEqual([["added", "Moon", true]]);
        expect(booksOnDisk()).toEqual(["Moon.bloompub", "Sample.bloompub"]);
        expect(fs.existsSync(mine)).toBe(true);
    });

    onWindows("the file that the user opens takes the place of a newer copy in the list, whatever the case of its name", async () => {
        await backend.openFiles([userFile("Moon.bloompub", bookOf("New Moon"))]);
        const older = userFile("MOON.bloompub", bookOf("Old Moon"));
        fs.utimesSync(older, 1, 1);
        await backend.openFiles([older]);
        expect(await arrivals()).toEqual([
            ["added", "New Moon", true],
            ["added", "Old Moon", true],
        ]);
        expect(await listed()).toEqual(["Old Moon", "Sample"]);
    });

    test("of several files, each is added and the last book opens", async () => {
        const files = [
            userFile("A.bloompub", bookOf("A")),
            userFile("B.bloompub", bookOf("B")),
            userFile("birds.bloomshelf", shelfOf("birds")),
        ];
        await backend.openFiles(files);
        expect(await arrivals()).toEqual([
            ["added", "A", false],
            ["added", "B", true],
            ["added", "birds", false],
        ]);
    });

    test.each(["Mine.bloomSource", "Mine.bloom"])("%s opens and is not added to the list", async (name) => {
        await backend.openFiles([userFile(name, bookOf("Mine"))]);
        const [arrival] = await client.methods.takeArrivals();
        expect(arrival.outcome).toBe("opened");
        const { url } = await client.methods.openBook({
            bookId: (arrival as Extract<Arrival, { outcome: "opened" }>).bookId,
            shelfIds: [],
        });
        expect(await served(url)).toContain("Mine");
        expect(await listed()).toEqual(["Sample"]);
        expect(booksOnDisk()).toEqual(["Sample.bloompub"]);
    });

    test("the books of a bundle are added under names that Windows allows, and none opens", async () => {
        const bundle = await bundleOf({ "What?.bloompub": bookOf("What"), "Owl.bloompub": bookOf("Owl") });
        await backend.openFiles([userFile("Mine.bloombundle", bundle)]);
        expect(await arrivals()).toEqual([["bundleAdded"]]);
        expect(await listed()).toEqual(["Owl", "Sample", "What"]);
        expect(booksOnDisk()).toEqual(["Owl.bloompub", "Sample.bloompub", windowsFileName("What?.bloompub")]);
    });

    test.each([
        ["with an id", (title: string) => `id-${title}`],
        ["without an id", () => undefined],
        ["with an empty id", () => ""],
    ])("books of a bundle, each %s, whose names Windows forbids are all kept, however often it is opened", async (_, idOf) => {
        const book = (title: string) => bookWithId(title, idOf(title));
        await backend.openFiles([userFile("What_.bloompub", book("Mine"))]);
        const bundle = await bundleOf({
            "What_ (2).bloompub": book("Second"),
            "What?.bloomd": book("Question"),
            "What*.bloompub": book("Star"),
            "Owl.bloompub": book("Owl"),
        });
        const file = userFile("Mine.bloombundle", bundle);
        const all = ["Mine", "Owl", "Question", "Sample", "Second", "Star"];
        for (let i = 0; i < 2; i++) {
            await backend.openFiles([file]);
            expect(await listed()).toEqual(all);
        }
        await start();
        expect(await listed()).toEqual(all);
    });

    onWindows("books whose names differ only in capitals are one book, in a bundle and after it", async () => {
        const bundle = await bundleOf({
            "Owl.bloompub": bookWithId("First", "first"),
            "OWL.bloompub": bookWithId("Second", "second"),
            "Cat.bloompub": bookWithId("Old cat", "cat"),
            "CAT (2).bloompub": bookWithId("New cat", "cat"),
            "CON.bloompub": bookWithId("Third", "third"),
        });
        const file = userFile("Mine.bloombundle", bundle);
        for (let i = 0; i < 2; i++) {
            await backend.openFiles([file]);
            expect(await listed()).toEqual(["New cat", "Sample", "Second", "Third"]);
        }
        await backend.openFiles([
            userFile("owl.bloompub", bookWithId("Fourth", "fourth")),
            userFile("Reserved.bloombundle", await bundleOf({ "con.bloompub": bookWithId("Fifth", "fifth") })),
        ]);
        expect(await listed()).toEqual(["Fifth", "Fourth", "New cat", "Sample"]);
        const files = ["Cat.bloompub", "Owl.bloompub", "Sample.bloompub", windowsFileName("CON.bloompub")];
        expect(booksOnDisk()).toEqual(files);
    });

    onWindows("of two downloads of one book in a bundle, the later is kept, though it comes first and their capitals differ", async () => {
        const bundle = await bundleOf({
            "CAT (2).bloompub": bookWithId("New cat", "cat"),
            "Cat.bloompub": bookWithId("Old cat", "cat"),
        });
        await backend.openFiles([userFile("Cats.bloombundle", bundle)]);
        expect(await listed()).toEqual(["New cat", "Sample"]);
    });

    onWindows("names are one book only where Windows takes their letters as the same", async () => {
        for (const name of ["ᾳδη", "ᾼδη", "KAPI", "kapı", "MASS", "Maß"])
            await backend.openFiles([userFile(`${name}.bloompub`, bookOf(name))]);
        expect((await listed()).sort()).toEqual(["KAPI", "kapı", "MASS", "Maß", "Sample", "ᾼδη"].sort());
    });

    onWindows.each(["Owl", "owl", "OWL"])("a repeated download in a bundle gives its name back to another book, also when the list has %s", async (name) => {
        await backend.openFiles([userFile(`${name}.bloompub`, bookWithId("Old owl", "owl"))]);
        const bundle = await bundleOf({
            "Owl (1).bloompub": bookWithId("New owl", "owl"),
            "OWL.bloompub": bookWithId("Other", "other"),
        });
        await backend.openFiles([userFile("Owls.bloombundle", bundle)]);
        expect(await listed()).toEqual(["New owl", "Other", "Sample"]);
    });

    test("a bundle's book takes the place of its copy in the list, though an item before it looked for that name", async () => {
        const open = async (files: Record<string, Buffer>) =>
            backend.openFiles([userFile("What.bloombundle", await bundleOf(files))]);
        await open({ "What?.bloompub": bookWithId("Old", "what") });
        await open({ "What_ (2).bloompub": bookWithId("Other", "other"), "What?.bloompub": bookWithId("New", "what") });
        expect(await listed()).toEqual(["New", "Other", "Sample"]);
    });

    test("only the later download of a book in a bundle is kept, also when another book takes its name on Windows", async () => {
        const bundle = await bundleOf({
            "What_.bloompub": bookWithId("Other", "other"),
            "What?.bloompub": bookWithId("Old", "what"),
            "What? (3).bloompub": bookWithId("New", "what"),
        });
        const file = userFile("What.bloombundle", bundle);
        for (let i = 0; i < 2; i++) {
            await backend.openFiles([file]);
            expect(await listed()).toEqual(["New", "Other", "Sample"]);
        }
    });

    test.each([
        ["photo.jpg", "notBloomFile"],
        ["Broken.bloompub", "unreadableBook"],
        ["Broken.bloomSource", "unreadableBook"],
        ["Broken.bloombundle", "unreadableBundle"],
    ])("%s says why it did not open, and leaves nothing behind", async (name, problem) => {
        await backend.openFiles([userFile(name, "no zip")]);
        expect(await arrivals()).toEqual([["failed", name, problem]]);
        expect(booksOnDisk()).toEqual(["Sample.bloompub"]);
        expect(leftovers()).toEqual([]);
    });

    test("the drawer's Open BloomPUB file opens what the user chooses in the dialog", async () => {
        chosen = [userFile("Moon.bloompub", bookOf("Moon"))];
        expect(await client.methods.openFileFromDevice()).toEqual({ outcome: "none" });
        expect(await arrivals()).toEqual([["added", "Moon", true]]);
    });

    test("a dialog that the user closes leaves the open book open", async () => {
        await client.methods.openFileFromDevice();
        expect(events).toEqual([]);
    });
});

describe("downloads from Bloom Library", () => {
    const url = "https://s3.example.org/Spider%3F+Book.bloompub?x=1";
    /** What Electron offers, which writes the file and ends when the test says. */
    function offer(content: Buffer, from = url) {
        let savePath = "";
        let end: (state: "completed" | "cancelled") => void = () => {};
        const item: DownloadItem = {
            setSavePath: (p) => (savePath = p),
            getReceivedBytes: () => 0,
            getTotalBytes: () => 0,
            resume: () => {},
            cancel: vi.fn(() => end("cancelled")),
            on: () => {},
            once: (_event, listener) => (end = (state) => listener({}, state)),
        };
        backend.downloadOffered(item, from, "https://bloomlibrary.org/book/1");
        const arrive = () => {
            fs.writeFileSync(savePath, content);
            end("completed");
        };
        return { item, arrive };
    }
    /** The downloads' ends, once there is one. */
    const ended = async () => {
        await vi.waitFor(() => expect(events).toContain("downloadsEnded"));
        return (await client.methods.takeDownloads()).slice(0, -1);
    };

    test("a book that arrives is in the list, and the page hears of it", async () => {
        const running: Downloads[] = [];
        client.on("downloadsChanged", ({ downloads }) => running.push(downloads));
        const { arrive } = offer(bookOf("Spider"));
        await vi.waitFor(() => expect(running.at(-1)?.titles).toEqual(["Spider? Book"]));
        arrive();
        const [{ added }] = await ended();
        expect(added).toMatchObject({ title: "Spider" });
        expect(await listed()).toEqual(["Sample", "Spider"]);
        expect(booksOnDisk()).toEqual(["Sample.bloompub", windowsFileName("Spider?+Book.bloompub")]);
    });

    onWindows("a book that joins the list while a download with its name in other capitals runs is one book with it", async () => {
        const { arrive } = offer(bookOf("Downloaded"), "https://s3.example.org/owl.bloompub");
        await backend.openFiles([userFile("Owl.bloompub", bookOf("Opened"))]);
        expect(await listed()).toEqual(["Opened", "Sample"]);
        arrive();
        await ended();
        expect(await listed()).toEqual(["Downloaded", "Sample"]);
    });

    test("a file that is not a book leaves nothing behind, and says that it failed", async () => {
        offer(Buffer.from("<html>Not found</html>")).arrive();
        expect(await ended()).toMatchObject([{ failed: true }]);
        expect(booksOnDisk()).toEqual(["Sample.bloompub"]);
        expect(leftovers()).toEqual([]);
    });

    test("a download whose URL names no file stops, and says that it failed", async () => {
        const { item } = offer(bookOf("Spider"), "https://s3.example.org/");
        expect(await ended()).toMatchObject([{ failed: true }]);
        await vi.waitFor(() => expect(item.cancel).toHaveBeenCalledOnce());
    });

    test("Cancel stops the download without a message", async () => {
        offer(bookOf("Spider"));
        await client.methods.cancelDownloads();
        await vi.waitFor(async () => expect((await client.methods.takeDownloads()).at(-1)!.downloads.titles).toEqual([]));
        expect(events).toEqual([]);
        expect(await listed()).toEqual(["Sample"]);
    });
});

test("the frontend hears the app's version and that it has none of a phone's features", async () => {
    expect(await client.methods.getAppVersion()).toEqual({ version: "1.2.3", features: [] });
});
