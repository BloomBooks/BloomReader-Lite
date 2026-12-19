import type { ToBloomPlayerMessage } from "@shared/toBackend/bloomPlayerMessages";
import type { AppStateStatus } from "react-native";

/**
 * What Bloom Player is told when the app's state changes while a book is open: to pause when the app goes to the
 * background and to resume when it returns, as the existing Bloom Reader does in onPause and onResume. "inactive",
 * which iOS passes through on the way, changes nothing.
 */
export function controlMessageFor(state: AppStateStatus): ToBloomPlayerMessage | undefined {
    if (state === "background") return { messageType: "control", pause: true };
    if (state === "active") return { messageType: "control", resume: true };
    return undefined;
}
