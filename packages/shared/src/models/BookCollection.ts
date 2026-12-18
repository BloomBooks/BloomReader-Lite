import { z } from "zod";
import { Book, bookSchema, shelfSchema } from "./BookOrShelf";

export const bookCollectionSchema = z.object({
    books: z.array(bookSchema),
    shelves: z.array(shelfSchema),
});
export type BookCollection = z.infer<typeof bookCollectionSchema>;

export interface BookCollectionWithNewBook extends BookCollection {
    newBook?: Book;
}

export function emptyBookCollection(): BookCollection {
    return {
        books: [],
        shelves: [],
    };
}
