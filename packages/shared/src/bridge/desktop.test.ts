import { expect, test, vi } from "vite-plus/test";
import { createDesktopPageTransport, type DesktopBridge } from "./desktop";

test("the page sends to the main process, and each listener hears what the main process sends", () => {
    const sent: string[] = [];
    let deliver: (message: string) => void = () => {};
    const transport = createDesktopPageTransport({
        connect: (receive) => {
            deliver = receive;
            return (message) => sent.push(message);
        },
    });
    const heard = vi.fn();
    const stop = transport.onMessage(heard);
    transport.send("to main");
    deliver("to page");
    stop();
    deliver("after it stopped");
    expect(sent).toEqual(["to main"]);
    expect(heard.mock.calls).toEqual([["to page"]]);
});

test("a bridge that something else has joined is an error, not a page that waits for ever", () => {
    const joined: DesktopBridge = { connect: () => undefined };
    expect(() => createDesktopPageTransport(joined)).toThrow("already joined");
});
