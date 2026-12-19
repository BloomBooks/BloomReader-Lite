/**
 * Converts an Android strings.xml (the existing Bloom Reader's Crowdin file) into react-intl messages: one ICU message
 * per <string> or <plurals>, keyed by its name. vite.config.ts runs it at build time on each file in
 * src/l10n/existing-bloom-reader.
 *
 * - Strings marked translatable="false" are skipped.
 * - Markup such as <u> and <a> is dropped; its text is kept.
 * - XML entities and Android's escapes (\' \" \n \t \uXXXX) are undone, unescaped double quotes are removed and runs of
 *   white space outside them collapse to one space, as Android's resource compiler does.
 * - %1$s and %1$d become {1}; %s and %d without a number are numbered in order. %% is a percent sign.
 * - <plurals> becomes {1, plural, one {…} other {…}}: the existing Bloom Reader passes the count as the first argument.
 */

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeXml(text: string): string {
    return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) =>
        name[0] === "#"
            ? String.fromCodePoint(Number(name[1].toLowerCase() === "x" ? "0" + name.slice(1) : name.slice(1)))
            : (entities[name] ?? whole),
    );
}

function undoAndroidEscapes(text: string): string {
    let result = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === "\\" && i + 1 < text.length) {
            const next = text[++i];
            if (next === "u") {
                result += String.fromCharCode(parseInt(text.slice(i + 1, i + 5), 16));
                i += 4;
            } else result += next === "n" ? "\n" : next === "t" ? "\t" : next;
        } else if (c === '"') quoted = !quoted;
        else if (/\s/.test(c) && !quoted) {
            if (!result.endsWith(" ")) result += " ";
        } else result += c;
    }
    return result.trim();
}

/** Turns the text of one Android string into an ICU message. */
export function androidTextToIcu(xmlText: string, inPlural = false): string {
    const text = undoAndroidEscapes(decodeXml(xmlText.replace(/<[^>]*>/g, "")));
    // A run of special characters goes in one pair of quotes: inside quotes, '' is an apostrophe, not the end.
    const special = inPlural ? /[{}<#]+/g : /[{}<]+/g;
    let next = 1;
    return text
        .split(/(%(?:\d+\$)?[-#+ 0,(]*\d*(?:\.\d+)?[sdf%])/)
        .map((part, i) => {
            if (i % 2 === 0) return part.replace(/'/g, "''").replace(special, "'$&'");
            if (part === "%%") return "%";
            const explicit = /^%(\d+)\$/.exec(part);
            return `{${explicit ? explicit[1] : next++}}`;
        })
        .join("");
}

export function androidStringsToIcu(xml: string): Record<string, string> {
    const messages: Record<string, string> = {};
    const body = xml.replace(/<!--[\s\S]*?-->/g, "");
    const element = /<(string|plurals)(?=[\s/>])([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g;
    for (const [, kind, attributes, content = ""] of body.matchAll(element)) {
        const name = /\bname="([^"]+)"/.exec(attributes)?.[1];
        if (!name || /\btranslatable="false"/.test(attributes)) continue;
        if (kind === "string") {
            messages[name] = androidTextToIcu(content);
            continue;
        }
        const items = [...content.matchAll(/<item\b[^>]*\bquantity="(\w+)"[^>]*>([\s\S]*?)<\/item>/g)];
        messages[name] = `{1, plural, ${items.map(([, q, t]) => `${q} {${androidTextToIcu(t, true)}}`).join(" ")}}`;
    }
    return messages;
}
