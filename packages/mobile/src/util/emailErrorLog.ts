import type { MailComposerOptions } from "expo-mail-composer";
import { Platform } from "react-native";
import { appVersion } from "./appVersion";

/** Where the error log goes: the Bloom team's address for problem reports. */
export const ERROR_LOG_RECIPIENT = "issues@bloomlibrary.org";
export const ERROR_LOG_SUBJECT = "Bloom Reader Error Log";

/** What the email says about the app and the phone. */
export interface DeviceDetails {
    appVersion: string;
    /** Android's version, such as "14". */
    osVersion: string;
    manufacturer: string;
    model: string;
}

/**
 * The email that sends the error log: to the Bloom team, with the app's version and the phone's details in its body,
 * and the log attached when there is one.
 */
export function errorLogEmail(details: DeviceDetails, logUri: string | undefined): MailComposerOptions {
    const body = [
        `Bloom Reader version: ${details.appVersion}`,
        `Android version: ${details.osVersion}`,
        `Device: ${details.manufacturer} ${details.model}`.trim(),
        "",
        logUri ? "The error log is attached." : "The error log is empty.",
    ].join("\n");
    return {
        recipients: [ERROR_LOG_RECIPIENT],
        subject: ERROR_LOG_SUBJECT,
        body,
        attachments: logUri ? [logUri] : [],
    };
}

/** This app and phone, as Android describes them. */
export function deviceDetails(): DeviceDetails {
    const constants = Platform.constants as { Manufacturer?: string; Model?: string; Release?: string };
    return {
        appVersion: appVersion(),
        osVersion: constants.Release ?? String(Platform.Version),
        manufacturer: constants.Manufacturer ?? "",
        model: constants.Model ?? "",
    };
}

/**
 * Opens an email app with the error log ready to send (see errorLogEmail), through `compose`, which is
 * expo-mail-composer's composeAsync. On Android that sends the email intent, through a chooser when the phone has
 * several email apps. It rejects when the phone has no email app.
 */
export async function emailErrorLog(
    compose: (options: MailComposerOptions) => Promise<unknown>,
    logFile: { exists: boolean; uri: string }
): Promise<void> {
    await compose(errorLogEmail(deviceDetails(), logFile.exists ? logFile.uri : undefined));
}
