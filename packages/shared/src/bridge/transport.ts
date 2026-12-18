/**
 * Carries strings between the frontend and a backend. The client and the server know nothing else about the platform.
 * `send` may return a promise; when it rejects, or `send` throws, the client fails the request at once.
 * `onMessage` returns a function that stops the callback.
 */
export interface Transport {
    send(message: string): void | Promise<void>;
    onMessage(callback: (message: string) => void): () => void;
}

/** Sends a message, and calls `onError` when the transport throws or its promise rejects. */
export function sendSafely(
    transport: Transport,
    message: string,
    onError: (e: unknown) => void
): void {
    try {
        Promise.resolve(transport.send(message)).catch(onError);
    } catch (e) {
        onError(e);
    }
}

/** Keeps the callbacks of a transport. */
export class Listeners {
    private callbacks = new Set<(message: string) => void>();

    add(callback: (message: string) => void): () => void {
        this.callbacks.add(callback);
        return () => {
            this.callbacks.delete(callback);
        };
    }

    deliver(message: string): void {
        for (const callback of this.callbacks) callback(message);
    }
}

/**
 * Two transports joined to each other in one JavaScript process, for the mock backend, a browser backend and tests.
 * A message arrives in a later microtask, as it would across a real boundary, and only as a string.
 */
export function createInProcessTransportPair(): [Transport, Transport] {
    const aListeners = new Listeners();
    const bListeners = new Listeners();
    const deliverLater = (listeners: Listeners, message: string) => {
        queueMicrotask(() => listeners.deliver(String(message)));
    };
    return [
        {
            send: (message) => deliverLater(bListeners, message),
            onMessage: (callback) => aListeners.add(callback),
        },
        {
            send: (message) => deliverLater(aListeners, message),
            onMessage: (callback) => bListeners.add(callback),
        },
    ];
}
