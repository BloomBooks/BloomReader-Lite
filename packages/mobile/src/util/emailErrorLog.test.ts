import { expect, test, vi } from "vite-plus/test";

vi.mock("react-native", () => ({
    Platform: {
        OS: "android",
        Version: 34,
        constants: { Manufacturer: "Google", Model: "Pixel 7", Release: "14" },
    },
}));
vi.mock("./bloomReaderAndroid", () => ({ bloomReaderAndroid: null }));
vi.mock("./appVersion", () => ({ appVersion: () => "3.4.0" }));

import { emailErrorLog } from "./emailErrorLog";

const logUri = "file:///data/user/0/org.sil.bloom.reader.preview/files/bloomreader-errors.log";

test("the email goes to the Bloom team with the log attached and the app's version and the phone in its body", async () => {
    // The email intent, faked.
    const compose = vi.fn(async (_options: unknown) => ({ status: "sent" }));
    await emailErrorLog(compose, { exists: true, uri: logUri });
    expect(compose.mock.calls).toEqual([
        [
            {
                recipients: ["issues@bloomlibrary.org"],
                subject: "Bloom Reader Error Log",
                body:
                    "Bloom Reader version: 3.4.0\n" +
                    "Android version: 14\n" +
                    "Device: Google Pixel 7\n" +
                    "\n" +
                    "The error log is attached.",
                attachments: [logUri],
            },
        ],
    ]);
});

test("with no log yet, the email has no attachment and says that the log is empty", async () => {
    const compose = vi.fn(async (_options: unknown) => ({ status: "sent" }));
    await emailErrorLog(compose, { exists: false, uri: logUri });
    expect(compose.mock.calls[0][0]).toMatchObject({
        attachments: [],
        body: expect.stringContaining("The error log is empty."),
    });
});

test("it rejects when no email app can send it", async () => {
    const compose = vi.fn(async () => {
        throw new Error("No email app");
    });
    await expect(emailErrorLog(compose, { exists: true, uri: logUri })).rejects.toThrow("No email app");
});
