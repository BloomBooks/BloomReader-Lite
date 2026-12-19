import { expect, test } from "vite-plus/test";
import { naturalCompare } from "./naturalCompare";

const sorted = (names: string[]) => [...names].sort(naturalCompare);

test("compares runs of digits as numbers", () => {
    expect(sorted(["Book 10", "Book 2", "Book 1"])).toEqual([
        "Book 1",
        "Book 2",
        "Book 10",
    ]);
});

test("ignores case", () => {
    expect(naturalCompare("apple", "APPLE")).toBe(0);
    expect(sorted(["banana", "Apple", "cherry"])).toEqual([
        "Apple",
        "banana",
        "cherry",
    ]);
});

test("sorts letters by the root collation, whatever the device's language", () => {
    expect(sorted(["Z", "Ä", "A"])).toEqual(["A", "Ä", "Z"]);
});

test("tells accented letters from plain ones", () => {
    expect(naturalCompare("é", "e")).not.toBe(0);
});

test("ignores leading zeroes, and then puts the shorter name first", () => {
    expect(naturalCompare("Book 007", "Book 7")).toBeGreaterThan(0);
    expect(sorted(["Book 010", "Book 9"])).toEqual(["Book 9", "Book 010"]);
});

test("puts a name before a longer name that starts with it", () => {
    expect(sorted(["Moon and Cap", "Moon"])).toEqual(["Moon", "Moon and Cap"]);
});

test("compares numbers longer than a JavaScript number holds exactly", () => {
    expect(
        naturalCompare("x 123456789012345678901", "x 123456789012345678902")
    ).toBeLessThan(0);
});
