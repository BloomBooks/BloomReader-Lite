import { expect, test } from "vite-plus/test";
import { createBookIds } from "./bookIds";

test("each path keeps one id, which gives the path back", () => {
    const ids = createBookIds();
    const a = ids.idFor("file:///Books/a.bloompub");
    const b = ids.idFor("file:///Books/b.bloompub");
    expect(a).not.toBe(b);
    expect(ids.idFor("file:///Books/a.bloompub")).toBe(a);
    expect(ids.pathFor(a)).toBe("file:///Books/a.bloompub");
    expect(ids.pathFor(b)).toBe("file:///Books/b.bloompub");
});

test("an id holds nothing of the path", () => {
    expect(createBookIds().idFor("file:///Books/secret.bloompub")).not.toContain(
        "secret"
    );
});

test("an id that was never given throws", () => {
    const ids = createBookIds();
    expect(() => ids.pathFor("file:///Books/a.bloompub")).toThrow(
        'No book has the id "file:///Books/a.bloompub".'
    );
});
