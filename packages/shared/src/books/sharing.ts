import type { BookCollection } from "../models/BookCollection";
import {
    type Book,
    type BookOrShelf,
    isShelf,
    recursiveListForShelf,
} from "../models/BookOrShelf";

/**
 * What Share does with the books and shelves selected, as in the existing Bloom Reader:
 * - `book`: one book alone is shared as its own file.
 * - `bundle`: a shelf, or more than one item, is shared as one bundle of each selected book, and of each selected shelf
 *   with every book and shelf on it at any depth. Each book and shelf is in it once.
 */
export type ShareSelection =
    | { kind: "book"; book: Book }
    | { kind: "bundle"; bookIds: string[]; shelfIds: string[] };

export function shareSelection(
    selected: BookOrShelf[],
    collection: BookCollection
): ShareSelection {
    if (selected.length === 1 && !isShelf(selected[0]))
        return { kind: "book", book: selected[0] };
    const bookIds: string[] = [];
    const shelfIds: string[] = [];
    const add = (item: BookOrShelf) => {
        const ids = isShelf(item) ? shelfIds : bookIds;
        if (!ids.includes(item.id)) ids.push(item.id);
    };
    for (const item of selected) {
        if (isShelf(item)) recursiveListForShelf(item, collection).forEach(add);
        else add(item);
    }
    return { kind: "bundle", bookIds, shelfIds };
}
