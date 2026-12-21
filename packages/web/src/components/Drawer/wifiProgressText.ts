import { quotedNetworkName } from "bloom-reader-shared/dist/books/wifiTransfer";
import type { WifiProgress } from "bloom-reader-shared/dist/bridge/contract";
import type { IntlShape } from "react-intl";

/**
 * The text that the existing Bloom Reader appends to the progress text of "Receive books via WiFi" for one step, with
 * the line ending that it appends: a blank line after a step that ends a stage, one line break after the others.
 */
export function wifiProgressText(intl: IntlShape, progress: WifiProgress): string {
    const text = (id: string, values?: Record<string, string>) =>
        intl.formatMessage({ id }, values);
    switch (progress.step) {
        case "noWifi":
            return text("no_wifi_connected") + "\n\n";
        case "looking": {
            const network = progress.network ?? text("device_hotspot");
            return text("looking_for_adds", { 1: quotedNetworkName(network) }) + "\n\n";
        }
        case "editorTooOld":
            return text("app.wifi.editorTooOld") + "\n";
        case "readerTooOld":
            return text("app.wifi.readerTooOld") + "\n";
        case "alreadyHave":
            return text("already_have_version", { 1: progress.title }) + "\n\n";
        case "requesting":
            return (
                text(progress.newVersion ? "found_new_version" : "found_file", {
                    1: progress.title,
                    2: progress.sender,
                }) + "\n"
            );
        case "downloading":
            return text("downloading") + "\n";
        case "done":
            return text("done") + "\n\n";
        case "failed":
            return text("transferFailed") + "\n\n";
    }
}
