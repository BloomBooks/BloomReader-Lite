/** How often the book list looks for books that arrived over USB, as in the existing Bloom Reader. */
export const USB_POLL_MS = 1000;

/**
 * Runs `check` every second while the app is in front and `listShown` says that the book list shows, as the existing
 * Bloom Reader's book list checks for books that Bloom Editor copies to the phone over USB while its activity is in
 * front (BaseActivity.createFileObserver). Each check starts a second after the one before has finished, so checks
 * never overlap. The caller starts it when the app comes to the front and stops it when the app leaves the front.
 */
export function createUsbArrivalPoll(check: () => Promise<void>, listShown: () => boolean) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Each start begins a new round, so a check that finishes after a stop, or after a stop and a start, starts nothing.
    let round = 0;

    function schedule(ofRound: number) {
        timer = setTimeout(async () => {
            timer = undefined;
            if (listShown()) {
                try {
                    await check();
                } catch (e) {
                    console.warn("Could not check for books that arrived over USB.", e);
                }
            }
            if (ofRound === round) schedule(ofRound);
        }, USB_POLL_MS);
    }

    function stop() {
        round++;
        if (timer !== undefined) clearTimeout(timer);
        timer = undefined;
    }

    return {
        start() {
            stop();
            schedule(round);
        },
        stop,
    };
}
