/**
 * Gives `scope` a BigInt that is really Number, when it has no BigInt of its own.
 *
 * Zod builds a table of 64-bit integer limits with BigInt as it loads, so without BigInt it throws before the app can
 * start. Android System WebView before Chrome 67 and Safari before iOS 14 have no BigInt, and no polyfill can supply
 * one. The bridge's schemas have no bigint in them, so Zod never uses those limits, and Number lets it load.
 * Call this before anything imports Zod.
 */
export function installBigIntStandIn(scope: { BigInt?: unknown }): void {
    if (typeof scope.BigInt === "undefined") {
        scope.BigInt = Number;
    }
}
