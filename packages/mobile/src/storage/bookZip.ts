import { requireNativeModule } from "expo";

/** The part of modules/app-origin that reads the books' zips, without unpacking them. Each URL is a file:// URL. */
export const bookZip = requireNativeModule<{
    /**
     * The names of the files in a zip, folders left out, each with its folders before it, such as "audio/a.mp3". Rejects
     * when the file is not a zip.
     */
    zipEntryNames(fileUrl: string): Promise<string[]>;
    /** Rejects unless every entry of a zip can be read to its end and is what was zipped. */
    checkZip(fileUrl: string): Promise<void>;
    /** The text of one entry of a zip, or null when the zip has no such entry. */
    zipEntryText(fileUrl: string, entryName: string): Promise<string | null>;
    /** Saves one entry of a zip as the file at another URL, in place of any file there. */
    saveZipEntry(fileUrl: string, entryName: string, toFileUrl: string): Promise<void>;
    /**
     * Opens a book, in place of any open one, and gives the names of its files. The book's origin then serves them, each
     * extracted into the folder the first time that the WebView asks for it.
     */
    openBook(fileUrl: string, folderUrl: string): Promise<string[]>;
    /** Closes the open book's zip, if one is open. */
    closeBook(): Promise<void>;
}>("AppOrigin");
