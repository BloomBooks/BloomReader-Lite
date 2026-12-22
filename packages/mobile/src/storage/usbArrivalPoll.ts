/** How often the book list looks for books that arrived over USB, as in the existing Bloom Reader. */
export const USB_POLL_MS = 1000;

/**
 * Runs `check` every second while it runs and `listShown` says that the book list shows, as the existing Bloom
 * Reader's book list checks for books that Bloom Editor copies to the phone over USB while its screen is in front
 * (BaseActivity.createFileObserver). A check never starts while the one before is still running. The caller starts it
 * when the app comes to the front and stops it when the app leaves the front.
 */
export function createUsbArrivalPoll(check: () => Promise<void>, listShown: () => boolean) {
    let timer: ReturnType<typeof setInterval> | undefined;
    let busy = false;

    async function tick() {
        if (busy || !listShown()) return;
        busy = true;
        try {
            await check();
        } catch (e) {
            console.warn("Could not check for books that arrived over USB.", e);
        } finally {
            busy = false;
        }
    }

    function stop() {
        if (timer !== undefined) clearInterval(timer);
        timer = undefined;
    }

    return {
        start() {
            stop();
            timer = setInterval(tick, USB_POLL_MS);
        },
        stop,
    };
}
