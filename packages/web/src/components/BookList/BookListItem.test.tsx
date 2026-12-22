import type { BridgeClient } from "bloom-reader-shared/bridge/client";
import type { Book } from "bloom-reader-shared/models/BookOrShelf";
import { act } from "react";
import { IntlProvider } from "react-intl";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { englishMessages } from "../../l10n/messages";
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
        root.render(
            <IntlProvider locale="en" messages={englishMessages}>
                <BookListItem book={shown} isSelected={false} />
            </IntlProvider>
        )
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

const noThumbnailIcon = () =>
    container.querySelector('[data-testid="no-thumbnail-icon"]');

test("a book without a thumbnail shows the Bloom icon in its place", async () => {
    await show(book({ hasThumbnail: false }));
    expect(noThumbnailIcon()).not.toBeNull();
});

test("a book whose thumbnail cannot be found keeps the Bloom icon", async () => {
    getThumbnail.mockRejectedValue(new Error("gone"));
    await show(book({ hasThumbnail: true }));
    expect(noThumbnailIcon()).not.toBeNull();
    expect(thumbnailSrc()).toBeUndefined();
});

test("a book with a thumbnail shows the thumbnail and not the Bloom icon", async () => {
    getThumbnail.mockResolvedValue({ url: "data:image/jpg;base64,A" });
    await show(book({ hasThumbnail: true }));
    expect(thumbnailSrc()).toBe("data:image/jpg;base64,A");
    expect(noThumbnailIcon()).toBeNull();
});

const speakerIcon = () =>
    container.querySelector<SVGElement>('[data-testid="speaker-icon"]')!;

test("a talking book shows the speaker icon, named for screen readers", async () => {
    await show(book({ hasThumbnail: false, features: ["talkingBook"] }));
    expect(speakerIcon().style.visibility).toBe("visible");
    expect(speakerIcon().getAttribute("aria-hidden")).toBe("false");
    expect(speakerIcon().getAttribute("aria-label")).toBe("Talking Book");
    expect(container.textContent).not.toContain("Talking Book");
});

test("a book without audio hides the speaker icon but keeps its place", async () => {
    await show(book({ hasThumbnail: false, features: ["blind"] }));
    expect(speakerIcon().style.visibility).toBe("hidden");
    expect(speakerIcon().getAttribute("aria-hidden")).toBe("true");
});

test("the thumbnail is decorative, because the row has the book's title beside it", async () => {
    getThumbnail.mockResolvedValue({ url: "https://example.org/867b2fbe2a53ce7c" });
    await show(book({}));
    expect(container.querySelector("img")!.getAttribute("alt")).toBe("");
    expect(container.textContent).toContain("The Moon and the Cap");
});
