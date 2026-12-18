import { z } from "zod";

/** The version of the envelope. A message of another version is invalid. */
export const BRIDGE_VERSION = 1;

/**
 * Why a request failed.
 * - "unknown-method": the backend has no such method.
 * - "invalid-params" / "invalid-result": the params or the result did not fit the contract.
 * - "handler-error": the backend's handler threw.
 * - "timeout": no response came in time (made by the client).
 * - "transport": the message could not be sent (made by the client).
 */
export const errorCodes = [
    "unknown-method",
    "invalid-params",
    "invalid-result",
    "handler-error",
    "timeout",
    "transport",
] as const;
export type BridgeErrorCode = (typeof errorCodes)[number];

const errorSchema = z.object({
    code: z.enum(errorCodes),
    message: z.string(),
});

const base = {
    v: z.literal(BRIDGE_VERSION),
    method: z.string(),
};

/**
 * Every message on the bridge, in either direction, is one of these, as a string of JSON.
 * A response has `error` when it failed, and otherwise `result` (absent for a method with no result).
 */
export const envelopeSchema = z.discriminatedUnion("kind", [
    z.object({
        ...base,
        kind: z.literal("request"),
        id: z.string(),
        params: z.unknown().optional(),
    }),
    z.object({
        ...base,
        kind: z.literal("response"),
        id: z.string(),
        result: z.unknown().optional(),
        error: errorSchema.optional(),
    }),
    z.object({
        ...base,
        kind: z.literal("event"),
        params: z.unknown().optional(),
    }),
]);
export type Envelope = z.infer<typeof envelopeSchema>;

/** The error with which a client's call rejects. */
export class BridgeError extends Error {
    constructor(
        readonly code: BridgeErrorCode,
        message: string
    ) {
        super(message);
        this.name = "BridgeError";
    }
}

/**
 * Reads a message from a transport. Returns undefined, after logging why, when it is not JSON or not an envelope.
 * The log gives the start of the message only, because a message can be long (a whole book collection).
 */
export function parseEnvelope(
    raw: unknown,
    side: string
): Envelope | undefined {
    let data: unknown;
    try {
        data = typeof raw === "string" ? JSON.parse(raw) : undefined;
    } catch {
        data = undefined;
    }
    const parsed = envelopeSchema.safeParse(data);
    if (!parsed.success) {
        console.warn(
            `[bridge ${side}] Dropped a message that is not a bridge message: ${preview(raw)}`
        );
        return undefined;
    }
    return parsed.data;
}

type WithoutVersion<T> = T extends unknown ? Omit<T, "v"> : never;

/** Writes an envelope as the string that a transport sends, with the version. */
export function serialize(envelope: WithoutVersion<Envelope>): string {
    return JSON.stringify({ v: BRIDGE_VERSION, ...envelope });
}

export function preview(raw: unknown): string {
    const text = typeof raw === "string" ? raw : String(raw);
    return text.length > 200 ? text.slice(0, 200) + "…" : text;
}

export function describeError(e: unknown): string {
    return e instanceof Error ? e.message : String(e);
}
