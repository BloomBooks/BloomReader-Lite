import { describe, expect, it, vi } from "vite-plus/test";
import { bridgeChannel, createMainTransport } from "./bridge.mjs";

/** An ipcMain that keeps its handlers, and the frontend's webContents. */
function fakes() {
    /** @type {Map<string, (event: { sender: unknown }, message: unknown) => unknown>} */
    const handlers = new Map();
    const ipcMain = {
        handle: vi.fn((channel, handler) => handlers.set(channel, handler)),
        removeHandler: vi.fn((channel) => handlers.delete(channel)),
    };
    const webContents = { send: vi.fn() };
    const invoke = (/** @type {unknown} */ sender, /** @type {unknown} */ message) => {
        const handler = handlers.get(bridgeChannel);
        if (!handler) throw new Error(`No handler registered for '${bridgeChannel}'`);
        return handler({ sender }, message);
    };
    return { ipcMain, webContents, invoke, handlers };
}

describe("createMainTransport", () => {
    it("passes the frontend's messages to its listeners", () => {
        const { ipcMain, webContents, invoke } = fakes();
        const transport = createMainTransport(ipcMain, webContents);
        const received = vi.fn();
        transport.onMessage(received);
        invoke(webContents, '{"v":1}');
        expect(received).toHaveBeenCalledWith('{"v":1}');
    });

    it("refuses a message from another page", () => {
        const { ipcMain, webContents, invoke } = fakes();
        const transport = createMainTransport(ipcMain, webContents);
        const received = vi.fn();
        transport.onMessage(received);
        expect(() => invoke({}, "{}")).toThrow("may not use the bridge");
        expect(received).not.toHaveBeenCalled();
    });

    it("sends to the frontend on the bridge's channel", () => {
        const { ipcMain, webContents } = fakes();
        createMainTransport(ipcMain, webContents).send("hello");
        expect(webContents.send).toHaveBeenCalledWith(bridgeChannel, "hello");
    });

    it("stops handling the channel when closed", () => {
        const { ipcMain, webContents, handlers } = fakes();
        createMainTransport(ipcMain, webContents).close();
        expect(handlers.has(bridgeChannel)).toBe(false);
    });
});

describe("bridgePreload.cjs", () => {
    /** Runs the preload with a fake electron, and returns what it put on the page's window. */
    async function loadPreload() {
        const fs = await import("node:fs");
        const vm = await import("node:vm");
        /** @type {Record<string, any>} */
        const exposed = {};
        /** @type {Map<string, Set<Function>>} */
        const listeners = new Map();
        const ipcRenderer = {
            invoke: vi.fn(async () => "ignored"),
            on: (/** @type {string} */ channel, /** @type {Function} */ listener) => {
                if (!listeners.has(channel)) listeners.set(channel, new Set());
                listeners.get(channel)?.add(listener);
            },
            removeListener: (/** @type {string} */ channel, /** @type {Function} */ listener) =>
                listeners.get(channel)?.delete(listener),
        };
        const electron = {
            contextBridge: { exposeInMainWorld: (/** @type {string} */ name, /** @type {unknown} */ api) => (exposed[name] = api) },
            ipcRenderer,
        };
        const source = fs.readFileSync(new URL("./bridgePreload.cjs", import.meta.url), "utf8");
        vm.runInNewContext(source, { require: () => electron });
        const fromMain = (/** @type {string} */ message) =>
            [...(listeners.get(bridgeChannel) ?? [])].forEach((listener) => listener({}, message));
        return { bridge: exposed.bloomReaderLiteBridge, ipcRenderer, fromMain };
    }

    it("sends with invoke on the bridge's channel, and resolves to nothing", async () => {
        const { bridge, ipcRenderer } = await loadPreload();
        await expect(bridge.send("hello")).resolves.toBeUndefined();
        expect(ipcRenderer.invoke).toHaveBeenCalledWith(bridgeChannel, "hello");
    });

    it("rejects when the main process has no handler", async () => {
        const { bridge, ipcRenderer } = await loadPreload();
        ipcRenderer.invoke.mockRejectedValueOnce(new Error("No handler registered"));
        await expect(bridge.send("hello")).rejects.toThrow("No handler registered");
    });

    it("passes the main process's messages to the page until it unsubscribes", async () => {
        const { bridge, fromMain } = await loadPreload();
        const received = vi.fn();
        const stop = bridge.onMessage(received);
        fromMain("one");
        stop();
        fromMain("two");
        expect(received.mock.calls).toEqual([["one"]]);
    });
});
