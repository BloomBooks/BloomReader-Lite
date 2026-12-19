// How the app chooses a book's HTML file from the names of the files at the top of the unzipped book. Opening a book
// and reading its HTML for audio use different rules, as they always have here. The existing Bloom Reader's rule is
// different again (docs/android-reference/reader-and-library.md, 1.5.3).

/** The HTML file to open a book with: the first whose name ends in ".htm". Undefined when there is none. */
export function htmlFileOfBook(fileNames: string[]): string | undefined {
    return fileNames.find((name) => name.endsWith(".htm"));
}

/**
 * The HTML file to read when looking for recorded sentences: the first whose name ends in ".htm" or ".html".
 * Undefined when there is none.
 */
export function htmlFileToRead(fileNames: string[]): string | undefined {
    return fileNames.find((name) => /\.html?$/.test(name));
}
