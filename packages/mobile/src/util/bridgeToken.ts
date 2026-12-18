import { uuid } from "expo-modules-core";

/**
 * A secret made at each launch of the app. Only the bridge script that the app injects into its own (file://) pages
 * holds it, and that script sends it with every message, so the app can tell those pages from remote pages,
 * sandboxed iframes and data: pages. It does not tell the app's code from other script in those pages, such as a
 * book's: any script there can post through the bridge script.
 * Android gives the same sender URL ("null") for the app's pages as for a sandboxed iframe or a data: page, so the
 * token is what tells them apart there.
 * The UUIDs come from a cryptographic source: expo-modules-core makes them natively, with `UUID.randomUUID()`
 * (SecureRandom) on Android and `UUID()` on iOS.
 * Never log it, show it or send it anywhere else.
 */
export const BRIDGE_TOKEN = (uuid.v4() + uuid.v4()).replace(/-/g, "");
