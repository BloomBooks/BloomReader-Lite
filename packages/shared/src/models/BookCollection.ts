import { z } from "zod";
import { bookSchema, shelfSchema } from "./BookOrShelf";

/** The books and shelves as the frontend sees them. What a backend stores is a StoredCollection. */
export const bookCollectionSchema = z.object({
    books: z.array(bookSchema),
    shelves: z.array(shelfSchema),
});
export type BookCollection = z.infer<typeof bookCollectionSchema>;

export function emptyBookCollection(): BookCollection {
    return {
        books: [],
        shelves: [],
    };
}
