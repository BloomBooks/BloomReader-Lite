/**
 * The messages that the app shows the user, which the `UserMessages` component draws: a short message in a snackbar,
 * where the existing Bloom Reader shows an Android toast, and a failure that the user must act on in a dialog. Each
 * text is already in the UI language.
 */
export type UserMessage = { id: number; text: string } & (
    | { kind: "snackbar" }
    | { kind: "dialog"; title?: string }
);

/** How long a snackbar shows: Android's Toast.LENGTH_SHORT, the length of the existing Bloom Reader's toasts. */
export const SNACKBAR_MS = 2000;

let nextId = 1;
let queue: readonly UserMessage[] = [];
const listeners = new Set<() => void>();

function setQueue(next: readonly UserMessage[]) {
    queue = next;
    listeners.forEach((listener) => listener());
}

/** Shows a short message that goes away by itself, after the one that shows now, as Android's toasts follow each other. */
export function showMessage(text: string): void {
    setQueue([...queue, { id: nextId++, kind: "snackbar", text }]);
}

/** Shows a failure that the user must act on, in a dialog with OK, after the one that shows now. */
export function showProblem(text: string, title?: string): void {
    setQueue([...queue, { id: nextId++, kind: "dialog", text, title }]);
}

/** The messages to show, oldest first. The oldest snackbar and the oldest dialog show now. */
export function userMessages(): readonly UserMessage[] {
    return queue;
}

/** Calls `listener` each time the messages change. Returns a function that stops it. */
export function subscribeToUserMessages(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Takes the message away, once it has shown. */
export function dismissUserMessage(message: UserMessage): void {
    setQueue(queue.filter((m) => m !== message));
}
