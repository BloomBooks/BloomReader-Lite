/**
 * Chooses the UI language from the device's languages, in their order of preference. Each is tried as it is, then
 * without its region (fr-CA → fr); either form may also be an alias (in → id). When none matches, the UI is English.
 * This follows the existing Bloom Reader, which has no language setting and lets Android pick its values-* folder.
 */
export function matchLocale(
    requested: readonly string[],
    supported: readonly string[],
    aliases: Readonly<Record<string, string>>,
): string {
    const find = (tag: string, among: readonly string[]) =>
        among.find((candidate) => candidate.toLowerCase() === tag.toLowerCase());
    for (const tag of requested) {
        for (const candidate of [tag, tag.split("-")[0]]) {
            const alias = find(candidate, Object.keys(aliases));
            const match = find(candidate, supported) ?? (alias && find(aliases[alias], supported));
            if (match) return match;
        }
    }
    return "en";
}
