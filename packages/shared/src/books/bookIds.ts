/**
 * The opaque ids by which the frontend names a backend's books, never by their paths (see the contract in
 * src/bridge). Each path gets its id the first time the backend asks for it, and keeps it for as long as the backend
 * keeps this object, so an id that the frontend got before the collection changed still names the same book.
 */
export function createBookIds() {
    const idsByPath = new Map<string, string>();
    const pathsById = new Map<string, string>();
    return {
        idFor(path: string): string {
            let id = idsByPath.get(path);
            if (!id) {
                id = `book-${idsByPath.size + 1}`;
                idsByPath.set(path, id);
                pathsById.set(id, path);
            }
            return id;
        },
        /** The path of the book with this id. Throws for an id that idFor never gave. */
        pathFor(bookId: string): string {
            const path = pathsById.get(bookId);
            if (!path) throw new Error(`No book has the id "${bookId}".`);
            return path;
        },
    };
}
