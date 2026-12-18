import { z } from "zod";

/**
 * The messages that Bloom Player posts to its host, as `{ messageType, ... }`. They are not bridge messages: Bloom
 * Player is another project, and it sends them to every host it runs in. Only the ones that Bloom Reader Lite reads
 * are described here. Bloom Player also sends updateBookProgressReport, reportBookProperties, showNavBar, hideNavBar,
 * storePageData and requestCapabilities, which receiveBloomPlayerMessage logs.
 */
export const bloomPlayerMessageSchema = z.discriminatedUnion("messageType", [
    z.object({ messageType: z.literal("backButtonClicked") }),
    z.object({ messageType: z.literal("logError"), message: z.string() }),
    z.object({
        messageType: z.literal("sendAnalytics"),
        event: z.string(),
        params: z.record(z.string(), z.unknown()),
    }),
]);
export type BloomPlayerMessage = z.infer<typeof bloomPlayerMessageSchema>;
export type BloomPlayerMessageType = BloomPlayerMessage["messageType"];

/** A field of a message that has not been checked yet, or undefined when it has none. */
export function fieldOf(data: unknown, name: string): unknown {
    return typeof data === "object" && data !== null && name in data
        ? (data as Record<string, unknown>)[name]
        : undefined;
}

export type BloomPlayerHandlers = {
    [T in BloomPlayerMessageType]?: (
        message: Extract<BloomPlayerMessage, { messageType: T }>
    ) => void;
};

/**
 * Calls the handler for a message from Bloom Player. A message that is not in the schema, or that has no handler, is
 * logged.
 */
export function receiveBloomPlayerMessage(
    data: unknown,
    handlers: BloomPlayerHandlers
): void {
    const parsed = bloomPlayerMessageSchema.safeParse(data);
    if (!parsed.success) {
        console.log(
            `[Bloom Player] Ignored a message that the app does not know (${fieldOf(data, "messageType") ?? "no messageType"}).`
        );
        return;
    }
    const message = parsed.data;
    const handler = handlers[message.messageType] as
        | ((m: BloomPlayerMessage) => void)
        | undefined;
    if (!handler) {
        console.log(
            `[Bloom Player] Ignored ${message.messageType}, which the app does not handle yet.`
        );
        return;
    }
    handler(message);
}
