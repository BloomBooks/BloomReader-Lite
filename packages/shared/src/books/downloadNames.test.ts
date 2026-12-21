import { expect, test } from "vite-plus/test";
import { downloadFileName, isShelfDownload, titleFromFileName } from "./downloadNames";

test.each([
    ["https://s3.amazonaws.com/bloomharvest/abc/My+Book.bloompub", "My+Book"],
    ["https://example.org/books/Caf%C3%A9.bloompub?version=2", "Caf%C3%A9"],
    ["https://example.org/a/Old.Book.bloomd", "Old.Book"],
    ["https://example.org/a/NoExtension", "NoExtension"],
    ["https://example.org/a/", ""],
    ["not a url", ""],
])("the file name of %s is %j", (url, name) => {
    expect(downloadFileName(url)).toBe(name);
});

test.each([
    ["My+Book", "My Book"],
    ["Bɔ++++kuu", "Bɔ kuu"],
    ["Caf%C3%A9", "Café"],
    ["100%+sure", "100% sure"],
])("the title of %j is %j", (name, title) => {
    expect(titleFromFileName(name)).toBe(title);
});

test.each([
    ["https://s3.amazonaws.com/bloom/abc/Animals.bloomshelf", true],
    ["https://s3.amazonaws.com/bloom/abc/Animals.BloomShelf?x=1", true],
    ["https://s3.amazonaws.com/bloom/abc/Spider.bloompub", false],
    ["https://s3.amazonaws.com/bloom/abc.bloomshelf/Spider.bloompub", false],
    ["not a url", false],
])("isShelfDownload(%s) is %s", (url, isShelf) => {
    expect(isShelfDownload(url)).toBe(isShelf);
});
