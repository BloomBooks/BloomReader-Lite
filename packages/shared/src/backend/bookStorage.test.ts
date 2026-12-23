import { expect, test } from "vite-plus/test";
import { thumbnailName } from "./bookStorage";

const SD_BOOK =
    "content://com.android.externalstorage.documents/tree/1DE5-2C02%3ABloomExternal/document/1DE5-2C02%3ABloomExternal%2FBirds%2FThe%20Owl.bloompub";

test.each([
    ["on an SD card", (name: string) => SD_BOOK.replace("The%20Owl", encodeURIComponent(name))],
    ["in the books folder", (name: string) => `file:///data/user/0/org.sil.bloom.reader/files/Books/${name}.bloompub`],
])("the thumbnail of a book %s has a short name of its own, without folders", (_where, book) => {
    const long = "গ্রামের ছোট ছেলেমেয়েদের জন্য রঙিন ছবিসহ বনের পশুপাখির গল্প";
    expect(thumbnailName(book(long))).toMatch(/^\w+$/);
    expect(new TextEncoder().encode(thumbnailName(book(long))).length).toBeLessThan(40);
    expect(thumbnailName(book("কাক"))).not.toBe(thumbnailName(book("বাঘ")));
});
