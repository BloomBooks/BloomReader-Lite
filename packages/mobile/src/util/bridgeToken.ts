import { uuid } from "expo-modules-core";

/**
 * A secret made at each launch of the app. Only the script that the app injects into its own (file://) pages holds
 * it, and those pages send it with every message, so the app can tell them from any other page in the WebView.
 * Android gives the same sender URL ("null") for the app's pages as for a sandboxed iframe or a data: page, so the
 * token is what tells them apart there.
 * The UUIDs come from a cryptographic source: expo-modules-core makes them natively, with `UUID.randomUUID()`
 * (SecureRandom) on Android and `UUID()` on iOS.
 * Never log it, show it or send it anywhere else.
 */
export const BRIDGE_TOKEN = (uuid.v4() + uuid.v4()).replace(/-/g, "");
