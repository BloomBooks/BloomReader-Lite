import { BookFeatures } from "../models/BookOrShelf";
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
}

/**
 * Reads the text of a book's meta.json. Its `allTitles` is itself a string of JSON, which may hold newlines that
 * JSON does not allow in a string; each newline is read as a space. Throws when either is not JSON, or when meta.json
 * has no `allTitles`.
 */
export function parseBookMeta(metaJson: string): BookMeta {
    const meta = JSON.parse(metaJson);
    if (typeof meta?.allTitles !== "string") {
        throw new Error("The book's meta.json has no allTitles.");
    }
    return {
        title: meta.title,
        allTitles: JSON.parse(meta.allTitles.replace(/\n/g, " ")),
        tags: meta.tags,
        features: meta.features,
        bloomdVersion: meta.bloomdVersion ? meta.bloomdVersion : 0,
        brandingProjectName: meta.brandingProjectName,
    };
}

/**
 * The features that meta.json lists, which are complete only in a book made with bloomdVersion 1 or later. For an
 * older book, gives undefined: the backend must then look in the book's files (see featuresFromFiles).
 */
export function listedFeatures(meta: BookMeta): string[] | undefined {
    return meta.features && meta.bloomdVersion >= 1 ? meta.features : undefined;
}

/**
 * The features of an older book, from what is in its files. Bloom Player may find more once it reads the book.
 * @param hasAudio Whether the book has audio files and its HTML file has `audio-sentence` (see hasAudioSentences).
 */
export function featuresFromFiles(hasAudio: boolean): string[] {
    return hasAudio ? [BookFeatures.talkingBook] : [];
}

/** Whether a book's HTML holds recorded sentences, one of the two signs that it is a talking book. */
export function hasAudioSentences(html: string): boolean {
    return html.includes("audio-sentence");
}

/** What a backend stores about a book, from its meta.json and what the backend found in its files. */
export function storedBook(book: {
    filepath: string;
    meta: BookMeta;
    features: string[];
    thumbPath: string | undefined;
    modifiedAt: number;
}): StoredBook {
    const { filepath, meta, features, thumbPath, modifiedAt } = book;
    return {
        filepath,
        title: meta.title,
        allTitles: meta.allTitles,
        tags: meta.tags,
        features,
        thumbPath,
        modifiedAt,
        brandingProjectName: meta.brandingProjectName,
        bloomdVersion: meta.bloomdVersion,
    };
}
