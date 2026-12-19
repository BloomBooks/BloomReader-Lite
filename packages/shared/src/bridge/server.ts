import {
    BackendEventName,
    BackendEventParams,
    contract,
    FrontendEventHandlers,
    FrontendEventName,
    Handlers,
    isNameIn,
} from "./contract";
import {
    BridgeErrorCode,
    describeError,
    Envelope,
    parseEnvelope,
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
            return JSON.stringify({
                kind: "response",
                id,
                method,
                error: { code, message },
            } satisfies Envelope);
        };
        if (!isNameIn(contract.methods, method)) {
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
        return JSON.stringify({
            kind: "response",
            id,
            method,
            result: checkedResult.data,
        } satisfies Envelope);
    };

    const stopListening = transport.onMessage((raw) => {
        const envelope = parseEnvelope(raw, "server");
        if (!envelope) return;
        if (envelope.kind === "request") {
            answer(envelope.id, envelope.method, envelope.params).then(send);
        } else if (envelope.kind === "event") {
            receiveEvent(envelope.method, envelope.params, eventHandlers);
        }
    });

    return { close: stopListening };
}

function receiveEvent(
    name: string,
    params: unknown,
    eventHandlers: FrontendEventHandlers
) {
    const known = isNameIn(contract.frontendEvents, name);
    const checked = known ? contract.frontendEvents[name].safeParse(params) : undefined;
    const handler = known ? eventHandlers[name] : undefined;
    if (!checked?.success || !handler) {
        console.warn(
            `[bridge server] Dropped a ${name} event, which the contract does not have, which does not fit it, or which has no handler.`
        );
        return;
    }
    handler(checked.data);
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
        JSON.stringify({ kind: "event", method: event, params } satisfies Envelope),
        (e) =>
            console.warn(
                `[bridge server] Could not send ${event}: ${describeError(e)}`
            )
    );
}
