import { expect, test } from "vite-plus/test";
import { bloomPlayerDeliveryScript, ToBloomPlayerMessage } from "./bloomPlayerMessages";

/** Runs the script in a page at the path, and gives the data of each message event that it sends to the window. */
function deliver(message: ToBloomPlayerMessage, pathname: string): unknown[] {
    const sent: unknown[] = [];
    const window = {
        location: { pathname },
        dispatchEvent: (event: MessageEvent) => sent.push(event.data),
    };
    new Function("window", bloomPlayerDeliveryScript(message))(window);
    return sent;
}

test("Bloom Player gets the message as the JSON text of a message event on its window", () => {
    const message: ToBloomPlayerMessage = {
        messageType: "restorePageData",
        // A value that would end a string literal or a script.
        pageData: { "p3.answer": `"); alert("x"); ("\u2028` },
    };
    const sent = deliver(message, "/cache/www/bloom-player/bloomplayer.htm");
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0] as string)).toEqual(message);
});

test("a page other than Bloom Player's gets nothing", () => {
    expect(deliver({ messageType: "control", pause: true }, "/cache/www/index.html")).toEqual([]);
});
