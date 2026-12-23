import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

beforeEach(() => {
    // backend() makes its client once for each load of the module.
    vi.resetModules();
    vi.spyOn(console, "info").mockImplementation(() => {});
    window.history.replaceState(null, "", "/?dev=1");
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
});

test("in a development build, dev=1 gives the mock backend, which answers what was asked before it loaded", async () => {
    vi.stubEnv("DEV", true);
    const { backend } = await import("./backend");
    const { books } = await backend().methods.getBookCollection();
    expect(books.map((book) => book.title)).toContain("The Moon and the Cap");
});

test("in the build that ships, dev=1 is ignored, and requests go to the native host", async () => {
    vi.stubEnv("DEV", false);
    const post = vi.spyOn(window, "postMessage").mockImplementation(() => {});
    const { backend } = await import("./backend");
    backend().methods.getBookCollection().catch(() => {});
    expect(post).toHaveBeenCalledOnce();
    expect(post.mock.calls[0][0]).toContain("getBookCollection");
});

test("in the desktop app's window, requests go to its main process", async () => {
    const send = vi.fn();
    vi.stubGlobal("bloomReaderDesktop", { connect: () => send });
    const { backend } = await import("./backend");
    vi.stubEnv("DEV", false);
    backend().methods.getBookCollection().catch(() => {});
    vi.unstubAllGlobals();
    expect(send.mock.calls[0][0]).toContain("getBookCollection");
});
