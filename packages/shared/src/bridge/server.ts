import {
    BackendEventName,
    BackendEventParams,
    contract,
    FrontendEventHandlers,
    FrontendEventName,
    Handlers,
    isMethodName,
} from "./contract";
import {
    BRIDGE_VERSION,
    BridgeErrorCode,
    describeError,
    parseEnvelope,
    serialize,
} from "./envelope";
import { sendSafely, Transport } from "./transport";

export type BridgeServer = {
    /** Stops listening to the transport. */
    close(): void;
};

/**
 * A backend's side of the bridge. It reads each request, checks its params against the contract, calls the handler,
 * and always sends one response: the handler's result, or an error when the method is unknown, the params do not
 * fit, the handler throws, or its result does not fit. A message that is not a bridge message is logged and dropped.
 */
export function createServer(
    transport: Transport,
    handlers: Handlers,
    eventHandlers: FrontendEventHandlers = {}
): BridgeServer {
    const send = (message: string) =>
        sendSafely(transport, message, (e) =>
            console.warn(
                `[bridge server] Could not send a message: ${describeError(e)}`
            )
        );

    const answer = async (
        id: string,
        method: string,
        params: unknown
    ): Promise<string> => {
        const fail = (code: BridgeErrorCode, message: string) => {
            console.warn(`[bridge server] ${method} failed (${code}): ${message}`);
            return serialize({
                v: BRIDGE_VERSION,
                kind: "response",
                id,
                method,
                error: { code, message },
            });
        };
        if (!isMethodName(method)) {
            return fail("unknown-method", `There is no method ${method}.`);
        }
        const definition = contract.methods[method];
        const checkedParams = definition.params.safeParse(params);
        if (!checkedParams.success) {
            return fail(
                "invalid-params",
                `The params of ${method} do not fit the contract: ${checkedParams.error.message}`
            );
        }
        let result: unknown;
        try {
            const handler = handlers[method] as (p: unknown) => unknown;
            result = await handler(checkedParams.data);
        } catch (e) {
            return fail("handler-error", describeError(e));
        }
        const checkedResult = definition.result.safeParse(result);
        if (!checkedResult.success) {
            return fail(
                "invalid-result",
                `The result of ${method} does not fit the contract: ${checkedResult.error.message}`
            );
        }
        return serialize({
            v: BRIDGE_VERSION,
            kind: "response",
            id,
            method,
            result: checkedResult.data,
        });
    };

    const stopListening = transport.onMessage((raw) => {
        const envelope = parseEnvelope(raw, "server");
        if (!envelope) return;
        if (envelope.kind === "request") {
            answer(envelope.id, envelope.method, envelope.params).then(send);
        } else if (envelope.kind === "event") {
            receiveEvent(envelope.method, envelope.params, eventHandlers);
        } else {
            console.warn(
                `[bridge server] Dropped a response (${envelope.method}): the backend makes no requests.`
            );
        }
    });

    return { close: stopListening };
}

function receiveEvent(
    name: string,
    params: unknown,
    eventHandlers: FrontendEventHandlers
) {
    const schema = contract.frontendEvents[name as FrontendEventName];
    if (!schema) {
        console.warn(
            `[bridge server] Dropped an event that the contract does not have: ${name}`
        );
        return;
    }
    const checked = schema.safeParse(params);
    if (!checked.success) {
        console.warn(
            `[bridge server] Dropped a ${name} event that does not fit the contract: ${checked.error.message}`
        );
        return;
    }
    const handler = eventHandlers[name as FrontendEventName];
    if (!handler) {
        console.warn(`[bridge server] No handler for the ${name} event.`);
        return;
    }
    try {
        handler(checked.data);
    } catch (e) {
        console.warn(
            `[bridge server] The ${name} event's handler threw: ${describeError(e)}`
        );
    }
}

/**
 * Sends an event to the frontend. It is a function of its own, not part of the server, so that code that does not hold
 * the server can send one.
 */
export function sendEvent<E extends BackendEventName>(
    transport: Transport,
    event: E,
    params: BackendEventParams<E>
): void {
    sendSafely(
        transport,
        serialize({ v: BRIDGE_VERSION, kind: "event", method: event, params }),
        (e) =>
            console.warn(
                `[bridge server] Could not send ${event}: ${describeError(e)}`
            )
    );
}
