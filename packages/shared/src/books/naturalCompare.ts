// The order of the existing Bloom Reader's book list (its AlphanumComparator): runs of digits compare as numbers, so
// "Book 2" comes before "Book 10", and other runs compare without regard to case but with regard to accents.

// Locale.ROOT at SECONDARY strength in the existing Bloom Reader. English's collation is CLDR's root collation, and
// naming it keeps the order the same on every device: "und" resolves to the device's own language, which would sort
// "Ä" after "Z" in Swedish.
const collator = new Intl.Collator("en", { sensitivity: "accent" });

const isDigits = (run: string) => /^[0-9]/.test(run);

/** The runs of ASCII digits and of other characters, with the leading zeroes taken off each run of digits. */
function runsOf(text: string): string[] {
    return (text.match(/[0-9]+|[^0-9]+/g) ?? []).map((run) =>
        isDigits(run) ? run.replace(/^0+(?=[0-9])/, "") : run
    );
}

/** Compares two names as the existing Bloom Reader sorts its book list. */
export function naturalCompare(a: string, b: string): number {
    const aRuns = runsOf(a);
    const bRuns = runsOf(b);
    for (let i = 0; i < Math.min(aRuns.length, bRuns.length); i++) {
        const [aRun, bRun] = [aRuns[i], bRuns[i]];
        let result: number;
        if (isDigits(aRun) && isDigits(bRun)) {
            // Without leading zeroes, the shorter number is the smaller, and numbers of one length compare digit by
            // digit.
            result =
                aRun.length - bRun.length ||
                (aRun < bRun ? -1 : aRun > bRun ? 1 : 0);
        } else {
            result = collator.compare(aRun, bRun);
        }
        if (result !== 0) return result;
    }
    return a.length - b.length;
}
