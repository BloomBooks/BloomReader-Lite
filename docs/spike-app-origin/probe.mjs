// Evaluates the expression in the file given as argv[2] in the first page (or, with argv[3], the frame whose URL
// contains argv[3]) of the WebView at 127.0.0.1:9339, and prints the result.
import { readFileSync } from "node:fs";

const expression = readFileSync(process.argv[2], "utf8");
const frameUrlPart = process.argv[3];
const pages = await (await fetch("http://127.0.0.1:9339/json")).json();
const page = pages.find((p) => p.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();
const contexts = [];
ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === "Runtime.executionContextCreated") contexts.push(msg.params.context);
    if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
    }
};
const send = (method, params = {}) =>
    new Promise((resolve) => {
        const id = nextId++;
        pending.set(id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
    });
await new Promise((resolve) => (ws.onopen = resolve));
await send("Runtime.enable");
await new Promise((r) => setTimeout(r, 500));
let contextId;
if (frameUrlPart) {
    const tree = await send("Page.getFrameTree");
    const frames = [];
    const walk = (node) => {
        frames.push(node.frame);
        (node.childFrames || []).forEach(walk);
    };
    walk(tree.result.frameTree);
    const frame = frames.find((f) => f.url.includes(frameUrlPart));
    if (!frame) {
        console.log("No frame with", frameUrlPart, "in", frames.map((f) => f.url));
        process.exit(1);
    }
    contextId = contexts.find((c) => c.auxData && c.auxData.frameId === frame.id && c.auxData.isDefault)?.id;
    console.log("frame:", frame.url.slice(0, 160));
}
const result = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
    ...(contextId ? { contextId } : {}),
});
console.log("page:", page.url.slice(0, 120));
console.log(JSON.stringify(result.result?.result?.value ?? result.result ?? result, null, 1));
ws.close();
process.exit(0);
