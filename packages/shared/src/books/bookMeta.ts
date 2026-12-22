import { BookFeatures } from "../models/BookOrShelf";
import { decodeIfEncoded, nameFromPath } from "../util/FileUtil";
import type { StoredBook } from "./storedCollection";

/** What the collection takes from a book's meta.json. */
export interface BookMeta {
    title: string;
    allTitles: Record<string, string>;
    tags?: string[];
    features?: string[];
    /** 0 when meta.json gives none. */
    bloomdVersion: number;
    brandingProjectName?: string;
    /** The rest are for the analytics event "Download Book" only. Each is undefined when meta.json gives no text. */
    bookInstanceId?: string;
    originalTitle?: string;
    publisher?: string;
    originalPublisher?: string;
}

/** A field of meta.json when it is text. */
function textField(meta: Record<string, unknown>, name: string): string | undefined {
    const value = meta[name];
    return typeof value === "string" ? value : undefined;
}

/**
 * Reads the text of a book's meta.json, or `undefined` when the book has none. Its `allTitles` is itself a string of
 * JSON, which may hold newlines that JSON does not allow in a string; each newline is read as a space. As in the
 * existing Bloom Reader, a book is never refused for its meta.json: what cannot be read is left out, so a book whose
 * meta.json is missing, is not JSON or has no `title` is named by its file (see bookTitle).
 */
export function parseBookMeta(metaJson: string | undefined): BookMeta {
    const meta = parseObject(metaJson);
    return {
        title: textField(meta, "title") ?? "",
        allTitles: parseAllTitles(meta.allTitles),
        tags: meta.tags as string[] | undefined,
        features: meta.features as string[] | undefined,
        bloomdVersion: typeof meta.bloomdVersion === "number" ? meta.bloomdVersion : 0,
        brandingProjectName: textField(meta, "brandingProjectName"),
        bookInstanceId: textField(meta, "bookInstanceId"),
        originalTitle: textField(meta, "originalTitle"),
        publisher: textField(meta, "publisher"),
        originalPublisher: textField(meta, "originalPublisher"),
    };
}

function parseObject(json: string | undefined): Record<string, unknown> {
    try {
        const value = JSON.parse(json ?? "");
        return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
        return {};
    }
}

function parseAllTitles(allTitles: unknown): Record<string, string> {
    if (typeof allTitles !== "string") return {};
    const titles = parseObject(allTitles.replace(/\n/g, " "));
    return Object.fromEntries(
        Object.entries(titles).filter((entry): entry is [string, string] => typeof entry[1] === "string")
    );
}

/**
 * A book's features: the ones that meta.json lists, which are complete only in a book made with bloomdVersion 1 or
 * later. For an older book, talkingBook when it has audio, and Bloom Player may find more once it reads the book.
 * @param hasAudio Whether the book has audio files and its HTML file has `audio-sentence` (see hasAudioSentences).
 * Called only for an older book.
 */
export async function bookFeatures(
    meta: BookMeta,
    hasAudio: () => Promise<boolean>
): Promise<string[]> {
    if (meta.features && meta.bloomdVersion >= 1) return meta.features;
    return (await hasAudio()) ? [BookFeatures.talkingBook] : [];
}

/** Whether a book's HTML holds recorded sentences, one of the two signs that it is a talking book. */
export function hasAudioSentences(html: string): boolean {
    return html.includes("audio-sentence");
}

/**
 * A book's title: the `title` of its meta.json, or when that is empty, as in the existing Bloom Reader, the name of its
 * file, decoded and without its extension.
 */
export function bookTitle(title: string | undefined, filepath: string): string {
    return (
        title ||
        decodeIfEncoded(nameFromPath(filepath)).replace(
            /\.(bloompub|bloomd)$/i,
            ""
        )
    );
}

/** What a backend stores about a book, from its meta.json and what the backend found in its files. */
export function storedBook({
    filepath,
    meta,
    features,
    thumbPath,
    modifiedAt,
}: {
    filepath: string;
    meta: BookMeta;
    features: string[];
    thumbPath: string | undefined;
    modifiedAt: number;
}): StoredBook {
    return {
        filepath,
        title: bookTitle(meta.title, filepath),
        allTitles: meta.allTitles,
        tags: meta.tags,
        features,
        thumbPath,
        modifiedAt,
        brandingProjectName: meta.brandingProjectName,
        bloomdVersion: meta.bloomdVersion,
    };
}
