import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createUsbArrivalPoll, USB_POLL_MS } from "./usbArrivalPoll";

let shown: boolean;
let check: ReturnType<typeof vi.fn<() => Promise<void>>>;
let poll: ReturnType<typeof createUsbArrivalPoll>;

beforeEach(() => {
    vi.useFakeTimers();
    shown = true;
    check = vi.fn(async () => {});
    poll = createUsbArrivalPoll(check, () => shown);
});
afterEach(() => {
    poll.stop();
    vi.useRealTimers();
});

test("checks every second after it starts, until it stops", async () => {
    poll.start();
    await vi.advanceTimersByTimeAsync(USB_POLL_MS * 3);
    expect(check).toHaveBeenCalledTimes(3);
    poll.stop();
    await vi.advanceTimersByTimeAsync(USB_POLL_MS * 3);
    expect(check).toHaveBeenCalledTimes(3);
});

test("does not check while the book list does not show, and checks again once it shows", async () => {
    shown = false;
    poll.start();
    await vi.advanceTimersByTimeAsync(USB_POLL_MS * 2);
    expect(check).not.toHaveBeenCalled();
    shown = true;
    await vi.advanceTimersByTimeAsync(USB_POLL_MS);
    expect(check).toHaveBeenCalledOnce();
});

test("starting again does not start a second series of checks", async () => {
    poll.start();
    poll.start();
    await vi.advanceTimersByTimeAsync(USB_POLL_MS * 2);
    expect(check).toHaveBeenCalledTimes(2);
});

test("a check that is slow is not overlapped, also across a stop and a start, and the checks go on once it ends", async () => {
    let finish = () => {};
    check.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    poll.start();
    await vi.advanceTimersByTimeAsync(USB_POLL_MS * 3);
    expect(check).toHaveBeenCalledOnce();
    poll.stop();
    poll.start();
    await vi.advanceTimersByTimeAsync(USB_POLL_MS * 2);
    expect(check).toHaveBeenCalledOnce();
    finish();
    await vi.advanceTimersByTimeAsync(USB_POLL_MS * 2);
    expect(check).toHaveBeenCalledTimes(3);
});

test("a check that fails does not end the checks", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    check.mockRejectedValueOnce(new Error("gone"));
    poll.start();
    await vi.advanceTimersByTimeAsync(USB_POLL_MS * 2);
    expect(check).toHaveBeenCalledTimes(2);
});
