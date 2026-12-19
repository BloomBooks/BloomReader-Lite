import { beforeEach, expect, test, vi } from "vite-plus/test";
import { createReadingReport, PENDING_REPORT_KEY } from "./readingReport";

let stored: Map<string, string>;
const storage = {
    getItem: async (key: string) => stored.get(key) ?? null,
    setItem: async (key: string, value: string) => {
        stored.set(key, value);
    },
    removeItem: async (key: string) => {
        stored.delete(key);
    },
};
let time: number;
let sent: [string, Record<string, unknown>][];
let report: ReturnType<typeof createReadingReport>;
// When the analytics queue has saved a tracked event.
let queueSaved: Promise<void>;

beforeEach(() => {
    queueSaved = Promise.resolve();
    stored = new Map();
    time = 1_000_000;
    sent = [];
    report = createReadingReport({
        storage,
        track: async (event, properties) => {
            sent.push([event, properties]);
            await queueSaved;
        },
        now: () => time,
    });
});

const progress = (params: Record<string, unknown>) => ({
    messageType: "updateBookProgressReport",
    event: "Pages Read",
    params,
});
const pending = () => {
    const json = stored.get(PENDING_REPORT_KEY);
    return json ? JSON.parse(json) : undefined;
};

test("sends Bloom Player's sendAnalytics event at once, with its params as properties", () => {
    report.bookOpened();
    report.receive({ messageType: "sendAnalytics", event: "BookOrShelf opened", params: { title: "Moon" } });
    expect(sent).toEqual([["BookOrShelf opened", { title: "Moon" }]]);
});

test("keeps the last progress report and sends it once, when the book closes, with the whole seconds read", async () => {
    report.bookOpened();
    time += 4_000;
    report.receive(progress({ pages: 1 }));
    time += 6_500;
    report.receive(progress({ pages: 2 }));
    expect(sent).toEqual([]);

    time += 2_000;
    report.bookClosed();

    expect(sent).toEqual([["Pages Read", { pages: 2, readDuration: "12" }]]);
    await vi.waitFor(() => expect(pending()).toBeUndefined());
    report.bookClosed();
    expect(sent).toHaveLength(1);
});

test("a closed book's saved report is forgotten only once the analytics queue has saved the event", async () => {
    let saveQueue = () => {};
    queueSaved = new Promise((resolve) => (saveQueue = resolve));
    report.bookOpened();
    report.receive(progress({ pages: 1 }));
    await vi.waitFor(() => expect(pending()).toBeDefined());
    report.bookClosed();
    expect(sent).toHaveLength(1);
    await Promise.resolve();
    expect(pending()).toBeDefined();

    saveQueue();
    await vi.waitFor(() => expect(pending()).toBeUndefined());
});

test("saves the report with its reading time, so that it survives the app stopping", async () => {
    report.bookOpened();
    time += 3_000;
    report.receive(progress({ pages: 1 }));
    await vi.waitFor(() =>
        expect(pending()).toEqual({ event: "Pages Read", params: { pages: 1, readDuration: "3" } })
    );
});

test("time while the app is in the background is not reading time", async () => {
    report.bookOpened();
    time += 5_000;
    report.receive(progress({ pages: 1 }));
    time += 1_000;
    report.appStateChanged("background");
    // The saved report has the time read before the app went to the background.
    await vi.waitFor(() => expect(pending()?.params.readDuration).toBe("6"));
    time += 60_000;
    report.appStateChanged("active");
    time += 2_000;
    report.bookClosed();

    expect(sent).toEqual([["Pages Read", { pages: 1, readDuration: "8" }]]);
});

test("a book that sent no progress report sends nothing when it closes", () => {
    report.bookOpened();
    report.bookClosed();
    expect(sent).toEqual([]);
});

test("the app's state changes nothing while no book is open", () => {
    report.appStateChanged("background");
    report.appStateChanged("active");
    time += 5_000;
    report.bookOpened();
    time += 1_000;
    report.receive(progress({}));
    report.bookClosed();
    expect(sent).toEqual([["Pages Read", { readDuration: "1" }]]);
});

test("each book's reading time starts when it opens", () => {
    report.bookOpened();
    time += 50_000;
    report.bookClosed();
    report.bookOpened();
    time += 2_000;
    report.receive(progress({}));
    report.bookClosed();
    expect(sent).toEqual([["Pages Read", { readDuration: "2" }]]);
});

test("as the app starts, sends the report that a book left when the app stopped, and forgets it", async () => {
    stored.set(PENDING_REPORT_KEY, JSON.stringify({ event: "Pages Read", params: { pages: 4, readDuration: "9" } }));
    await report.sendPending();
    expect(sent).toEqual([["Pages Read", { pages: 4, readDuration: "9" }]]);
    expect(pending()).toBeUndefined();

    await report.sendPending();
    expect(sent).toHaveLength(1);
});

test("a saved report that cannot be read is forgotten without sending", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stored.set(PENDING_REPORT_KEY, "{");
    await report.sendPending();
    expect(sent).toEqual([]);
    expect(pending()).toBeUndefined();
    warn.mockRestore();
});
