import { warn } from "./warn";
import { backend } from "./backend";

/** Shows a short message through the backend (see the contract's `showToast`). The text is already in the UI language. */
export function showToast(message: string): void {
    backend()
        .methods.showToast({ message })
        .catch(warn("Could not show a message."));
}
