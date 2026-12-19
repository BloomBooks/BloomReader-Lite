import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import { describe, expect, test } from "vite-plus/test";
import languages from "./languages.json";
import { englishMessages, existingMessages, messagesFor, uiLanguages } from "./messages";

const sources = import.meta.glob<string>(["../**/*.{ts,tsx}", "!../**/*.test.{ts,tsx}"], {
    eager: true,
    query: "?raw",
    import: "default",
});
const stringsFiles = Object.keys(import.meta.glob("./existing-bloom-reader/*.xml"));

/** The ids that the code passes to formatMessage or <FormattedMessage>. */
function idsUsedInCode(): string[] {
    const use = /(?:formatMessage\(\s*\{\s*id:|<FormattedMessage\s+id=)\s*"([^"]+)"/g;
    return Object.values(sources).flatMap((source) => [...source.matchAll(use)].map((match) => match[1]));
}

function argumentNames(elements: MessageFormatElement[], names = new Set<string>()): Set<string> {
    for (const element of elements) {
        if (element.type === TYPE.literal || element.type === TYPE.pound) continue;
        if (element.type === TYPE.tag) {
            argumentNames(element.children, names);
            continue;
        }
        names.add(element.value);
        if (element.type === TYPE.plural || element.type === TYPE.select) {
            for (const option of Object.values(element.options)) argumentNames(option.value, names);
        }
    }
    return names;
}

const sorted = (names: Set<string>) => [...names].sort();

test("every id that the code uses has an English message", () => {
    const ids = idsUsedInCode();
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((id) => !(id in englishMessages))).toEqual([]);
});

test("every shipped language has a strings file, and every strings file ships", () => {
    const tags = stringsFiles.map((file) => file.replace(/^.*\/(.*)\.xml$/, "$1"));
    expect(tags.sort()).toEqual([...uiLanguages].sort());
});

test("no new string's id can be one of the existing Bloom Reader's ids", () => {
    // Android resource names cannot contain a dot, so the "app." prefix keeps the two sets apart.
    expect(Object.keys(englishMessages).filter((id) => id.startsWith("app."))).not.toEqual([]);
    expect(Object.keys(englishMessages).filter((id) => !id.startsWith("app.") && id.includes("."))).toEqual([]);
    expect(Object.keys(existingMessages("en")).filter((id) => id.includes("."))).toEqual([]);
});

describe.each(uiLanguages)("%s", (tag) => {
    const own = tag === "en" ? englishMessages : existingMessages(tag);

    test("every message parses as ICU, with the English message's placeholders", () => {
        const problems = Object.entries(own).flatMap(([id, message]) => {
            let names: Set<string>;
            try {
                names = argumentNames(parse(message));
            } catch (e) {
                return [`${id}: ${e instanceof Error ? e.message : e}`];
            }
            const english = englishMessages[id];
            if (english === undefined) return [`${id}: not in English`];
            const expected = sorted(argumentNames(parse(english)));
            return sorted(names).join() === expected.join()
                ? []
                : [`${id}: placeholders ${sorted(names).join()} instead of ${expected.join()}`];
        });
        expect(problems).toEqual([]);
    });

    test("has a message for every English id", () => {
        expect(Object.keys(englishMessages).filter((id) => !(id in messagesFor(tag)))).toEqual([]);
    });
});

test("the alias table points only at shipped languages", () => {
    expect(Object.values(languages.aliases).filter((tag) => !uiLanguages.includes(tag))).toEqual([]);
});
