import type { BridgeClient } from "bloom-reader-lite-shared/dist/bridge/client";
import type { Book } from "bloom-reader-lite-shared/dist/models/BookOrShelf";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { BookListItem } from "./BookListItem";

const { getThumbnail } = vi.hoisted(() => ({
    getThumbnail: vi.fn<BridgeClient["methods"]["getThumbnail"]>(),
}));
vi.mock("../../api/backend", () => ({
    backend: () => ({ methods: { getThumbnail } }),
}));

// Tells React that act() wraps each update here, as in a test renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    getThumbnail.mockReset();
    container = document.createElement("div");
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
});

function book(fields: Partial<Book>): Book {
    return {
        id: "book-1",
        title: "The Moon and the Cap",
        allTitles: {},
        features: [],
        hasThumbnail: true,
        modifiedAt: 1,
        tags: [],
        ...fields,
    };
}

async function show(shown: Book) {
    await act(async () =>
        root.render(<BookListItem book={shown} isSelected={false} />)
    );
}

const thumbnailSrc = () => container.querySelector("img")?.getAttribute("src");

test("a book that was downloaded again, with a new modifiedAt, gets its new thumbnail", async () => {
    getThumbnail.mockResolvedValueOnce({ url: "data:image/jpg;base64,OLD" });
    await show(book({ modifiedAt: 1 }));
    expect(thumbnailSrc()).toBe("data:image/jpg;base64,OLD");

    getThumbnail.mockResolvedValueOnce({ url: "data:image/png;base64,NEW" });
    await show(book({ modifiedAt: 2 }));

    expect(getThumbnail).toHaveBeenCalledTimes(2);
    expect(getThumbnail).toHaveBeenLastCalledWith({ bookId: "book-1" });
    expect(thumbnailSrc()).toBe("data:image/png;base64,NEW");
});

test("a book that has not changed does not ask for its thumbnail again", async () => {
    getThumbnail.mockResolvedValue({ url: "data:image/jpg;base64,A" });
    await show(book({ modifiedAt: 1 }));
    await show(book({ modifiedAt: 1, title: "Another title" }));
    expect(getThumbnail).toHaveBeenCalledTimes(1);
});

test("a book without a thumbnail does not ask for one", async () => {
    await show(book({ hasThumbnail: false }));
    expect(getThumbnail).not.toHaveBeenCalled();
    expect(thumbnailSrc()).toBeUndefined();
});
