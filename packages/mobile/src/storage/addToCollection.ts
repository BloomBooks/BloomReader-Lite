import { createAddToCollection } from "bloom-reader-shared/backend/addToCollection";
import { bookIdFor } from "../api/bookIds";
import { importBookToCollection, importShelfToCollection, saveCollection } from "../models/BookCollection";

export const { addFile, addFileInTurn, asOneChange } = createAddToCollection(
    { importBookToCollection, importShelfToCollection, saveCollection },
    bookIdFor
);
