import { z } from "zod";
import { bookCollectionSchema } from "../models/BookCollection";

/**
 * Everything that the frontend (the book list in packages/web) and a backend (the native host in packages/mobile, the
 * mock backend, and later Electron and the browser) say to each other. The types of both sides come from these
 * schemas, and each side checks what arrives against them.
 *
 * - `methods`: requests from the frontend. Each request gets one response: its result, or an error.
 * - `backendEvents`: messages that a backend sends to the frontend unasked. No response.
 * - `frontendEvents`: messages that the frontend sends to a backend and needs no response to.
 *
 * A method with no params has `params: z.void()`, and one with no result has `result: z.void()`. A method may give
 * `timeoutMs`, for how long the client waits for its response instead of createClient's timeout.
 *
 * The frontend never sends or gets a file path. It names a book by the `id` that the backend gave it in the
 * collection, and the backend finds the book's file from that id.
 */
export const contract = {
    methods: {
        /** The books and shelves in the collection. */
        getBookCollection: {
            params: z.void(),
            result: bookCollectionSchema,
        },
        /**
         * The URL of a book's thumbnail, for an img element's src. It may be a data: URL, because a WebView on iOS may
         * read no file outside the folder of the page. A book without a thumbnail (see `hasThumbnail`) gets an error.
         */
        getThumbnail: {
            params: z.object({ bookId: z.string() }),
            result: z.object({ url: z.string() }),
        },
        /**
         * Unpacks a .bloompub (or .bloomd) and gives the URL of its HTML file, ready to pass to Bloom Player.
         * The URL may name a file such as "The Moon and the Cap.htm", encoded for a URL.
         * Unpacking a large book on a slow phone takes a while, so it waits longer than other methods.
         */
        openBook: {
            params: z.object({ bookId: z.string() }),
            result: z.object({ url: z.string() }),
            timeoutMs: 5 * 60_000,
        },
        deleteBook: {
            params: z.object({ bookId: z.string() }),
            result: z.void(),
        },
        /**
         * Leaves the book or the library and shows the book list. Bloom Library asks for this with its `go_home`
         * message, which the native host's script turns into this request.
         */
        showBookList: {
            params: z.void(),
            result: z.void(),
        },
    },
    backendEvents: {
        collectionChanged: bookCollectionSchema,
    },
    frontendEvents: {
        /** A line that the page logged, for the backend's log. The bridge script in the native host sends these. */
        consoleLog: z.object({
            logLevel: z.string(),
            message: z.unknown(),
            optionalParams: z.array(z.unknown()).optional(),
        }),
    },
} as const;

export type Contract = typeof contract;
export type MethodName = keyof Contract["methods"];
export type MethodParams<M extends MethodName> = z.input<
    Contract["methods"][M]["params"]
>;
export type MethodResult<M extends MethodName> = z.output<
    Contract["methods"][M]["result"]
>;
export type BackendEventName = keyof Contract["backendEvents"];
export type BackendEventParams<E extends BackendEventName> = z.output<
    Contract["backendEvents"][E]
>;
export type FrontendEventName = keyof Contract["frontendEvents"];
export type FrontendEventParams<E extends FrontendEventName> = z.output<
    Contract["frontendEvents"][E]
>;

/** What a backend implements: one async function per method, which takes the checked params. */
export type Handlers = {
    [M in MethodName]: (
        params: z.output<Contract["methods"][M]["params"]>
    ) => Promise<MethodResult<M>> | MethodResult<M>;
};

/** What a backend does with the frontend's events. An event without a handler is logged. */
export type FrontendEventHandlers = {
    [E in FrontendEventName]?: (params: FrontendEventParams<E>) => void;
};

/**
 * Whether a name from a message is in one part of the contract. It uses Object.hasOwn, because the name may be one of
 * Object's own, such as "constructor".
 */
export function isNameIn<T extends object>(
    part: T,
    name: string
): name is keyof T & string {
    return Object.hasOwn(part, name);
}

/** How long the client waits for a method's response, when the method says. */
export function methodTimeoutMs(method: MethodName): number | undefined {
    const definition = contract.methods[method];
    return "timeoutMs" in definition ? definition.timeoutMs : undefined;
}
