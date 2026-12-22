// The app's half of the bridge between the frontend and a backend (packages/shared/src/bridge). It answers one request,
// openLibrary; a request for anything else waits for the backend that the README describes, and gets no answer.

/**
 * What to send the frontend in answer to its message, once `openLibrary` has run, or undefined for no answer.
 * @param {string} message
 * @param {() => void} openLibrary
 * @returns {string | undefined}
 */
export function answerTo(message, openLibrary) {
    let request;
    try {
        request = JSON.parse(message);
    } catch {
        return undefined;
    }
    if (request?.kind !== "request" || request.method !== "openLibrary") return undefined;
    openLibrary();
    return JSON.stringify({ kind: "response", id: request.id, method: request.method });
}
