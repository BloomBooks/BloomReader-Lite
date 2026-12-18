/**
 * The name of a book's HTML file, chosen from the names of the files at the top of the unzipped book: the first that
 * ends in ".htm". Undefined when there is none.
 */
export function htmlFileOfBook(fileNames: string[]): string | undefined {
    return fileNames.find((name) => name.endsWith(".htm"));
}
