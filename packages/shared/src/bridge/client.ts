import {
    BackendEventName,
    BackendEventParams,
    contract,
    FrontendEventName,
    FrontendEventParams,
    isBackendEventName,
    MethodName,
    methodTimeoutMs,
    MethodParams,
    MethodResult,
} from "./contract";
import {
    BRIDGE_VERSION,
    BridgeError,
    describeError,
    parseEnvelope,
    serialize,
} from "./envelope";
import { sendSafely, Transport } from "./transport";

/** How long a request waits for its response, unless createClient is told otherwise or the method gives its own. */
export const DEFAULT_TIMEOUT_MS = 30_000;

export type BridgeClient = {
    /** One async function per method of the contract. Each rejects with a BridgeError when the request fails. */
    methods: {
        [M in MethodName]: (params: MethodParams<M>) => Promise<MethodResult<M>>;
    };
    /** Calls `listener` with each event of this name from the backend. Returns a function that stops it. */
    on<E extends BackendEventName>(
        event: E,
        listener: (params: BackendEventParams<E>) => void
    ): () => void;
    /** Sends an event to the backend. */
    emit<E extends FrontendEventName>(
        event: E,
        params: FrontendEventParams<E>
    ): void;
    /** Stops listening to the transport, and fails the requests still waiting. */
    close(): void;
};

type Pending = {
    method: MethodName;
    resolve: (result: unknown) => void;
    reject: (error: BridgeError) => void;
    timer: ReturnType<typeof setTimeout>;
};

/** The frontend's side of the bridge. */
export function createClient(
    transport: Transport,
    options: { timeoutMs?: number } = {}
): BridgeClient {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const pending = new Map<string, Pending>();
    const listeners = new Map<string, Set<(params: never) => void>>();
    // Ids need to be unique only among this client's requests.
    const idPrefix = Math.random().toString(36).slice(2, 10);
    let nextId = 1;

    const settle = (id: string) => {
        const request = pending.get(id);
        if (request) {
            clearTimeout(request.timer);
            pending.delete(id);
        }
        return request;
    };

    const stopListening = transport.onMessage((raw) => {
        const envelope = parseEnvelope(raw, "client");
        if (!envelope) return;
        if (envelope.kind === "response") {
            const request = settle(envelope.id);
            if (!request) {
                console.warn(
                    `[bridge client] Dropped a response to ${envelope.method} (${envelope.id}), which no request is waiting for.`
                );
                return;
            }
            if (envelope.error) {
                request.reject(
                    new BridgeError(envelope.error.code, envelope.error.message)
                );
                return;
            }
            const result = contract.methods[request.method].result.safeParse(
                envelope.result
            );
            if (result.success) request.resolve(result.data);
            else
                request.reject(
                    new BridgeError(
                        "invalid-result",
                        `The result of ${request.method} does not fit the contract: ${result.error.message}`
                    )
                );
        } else if (envelope.kind === "event") {
            if (!isBackendEventName(envelope.method)) {
                console.warn(
                    `[bridge client] Dropped an event that the contract does not have: ${envelope.method}`
                );
                return;
            }
            const params = contract.backendEvents[envelope.method].safeParse(
                envelope.params
            );
            if (!params.success) {
                console.warn(
                    `[bridge client] Dropped a ${envelope.method} event that does not fit the contract: ${params.error.message}`
                );
                return;
            }
            for (const listener of listeners.get(envelope.method) ?? [])
                listener(params.data as never);
        } else {
            console.warn(
                `[bridge client] Dropped a request (${envelope.method}): the frontend answers none.`
            );
        }
    });

    const call = (method: MethodName, params: unknown) =>
        new Promise<unknown>((resolve, reject) => {
            const id = `${idPrefix}-${nextId++}`;
            const wait = methodTimeoutMs(method) ?? timeoutMs;
            const timer = setTimeout(() => {
                if (settle(id))
                    reject(
                        new BridgeError(
                            "timeout",
                            `No response to ${method} in ${wait} ms.`
                        )
                    );
            }, wait);
            pending.set(id, { method, resolve, reject, timer });
            const fail = (e: unknown) => {
                if (settle(id))
                    reject(new BridgeError("transport", describeError(e)));
            };
            sendSafely(
                transport,
                serialize({ v: BRIDGE_VERSION, kind: "request", id, method, params }),
                fail
            );
        });

    const methods = Object.fromEntries(
        Object.keys(contract.methods).map((method) => [
            method,
            (params: unknown) => call(method as MethodName, params),
        ])
    ) as BridgeClient["methods"];

    return {
        methods,
        on(event, listener) {
            const set = listeners.get(event) ?? new Set();
            listeners.set(event, set);
            set.add(listener as (params: never) => void);
            return () => {
                set.delete(listener as (params: never) => void);
            };
        },
        emit(event, params) {
            // An event needs no answer, so a failure to send it has nobody to tell. Logging it could send another.
            sendSafely(
                transport,
                serialize({ v: BRIDGE_VERSION, kind: "event", method: event, params }),
                () => {}
            );
        },
        close() {
            stopListening();
            for (const id of pending.keys()) {
                settle(id)?.reject(
                    new BridgeError("transport", "The client was closed.")
                );
            }
        },
    };
}
