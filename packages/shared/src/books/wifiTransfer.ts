/**
 * The messages of the protocol by which Bloom Editor sends a book to the phone over WiFi, as the existing Bloom Reader
 * reads and writes them (its NewBookListenerService). Bloom Editor's side is WiFiAdvertiser and WiFiPublisher in
 * BloomDesktop. Bloom Editors in the field depend on these exact names and values.
 */

/** A book that Bloom Editor offers, from the UDP packet that it broadcasts about once a second. */
export type Advertisement = {
    /** The book's title. The phone has the book if its books folder has `<title>.bloompub` or `<title>.bloomd`. */
    title: string;
    /** An opaque string that equals the `version.txt` entry inside the book file that Bloom Editor will send. */
    version: string;
    /** The version of the protocol. Bloom Editor sends "2.0". */
    protocolVersion: number;
    /** The name of the computer, for the progress text. */
    sender: string;
};

/**
 * Reads a field as the existing Bloom Reader's JSONObject.getString does, which gives a number or a boolean as text.
 * A field that is missing, null, an object or an array is undefined.
 */
function textField(data: Record<string, unknown>, name: string): string | undefined {
    const value = data[name];
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    return undefined;
}

/**
 * The advertisement in a packet's text, or undefined for a packet that is not a JSON object with a `title` and a
 * `version`, which the existing Bloom Reader ignores. A missing `protocolVersion` is 0.0 and a missing `sender` is
 * "unknown", as there. A `protocolVersion` that is not a number makes the packet one to ignore; the existing Bloom
 * Reader's listener stops altogether on one.
 */
export function parseAdvertisement(text: string): Advertisement | undefined {
    let data: unknown;
    try {
        data = JSON.parse(text);
    } catch {
        return undefined;
    }
    if (typeof data !== "object" || data === null || Array.isArray(data)) return undefined;
    const fields = data as Record<string, unknown>;
    const title = textField(fields, "title");
    const version = textField(fields, "version");
    if (title === undefined || version === undefined) return undefined;
    const protocolText = textField(fields, "protocolVersion") ?? "0.0";
    // Java's Float.parseFloat, which the existing Bloom Reader uses, allows spaces around the number.
    const protocolVersion = protocolText.trim() === "" ? NaN : Number(protocolText);
    if (!Number.isFinite(protocolVersion)) return undefined;
    return {
        title,
        version,
        protocolVersion,
        sender: textField(fields, "sender") ?? "unknown",
    };
}

/**
 * Whether the phone can take a book over this version of the protocol: `editorTooOld` below 2.0 and `readerTooOld`
 * from 3.0, where the major version would change for a change that breaks the protocol.
 */
export function protocolProblem(
    protocolVersion: number
): "editorTooOld" | "readerTooOld" | undefined {
    if (protocolVersion < 2) return "editorTooOld";
    if (protocolVersion >= 3) return "readerTooOld";
    return undefined;
}

const BOM = "\uFEFF";
const withoutBom = (text: string) => (text.startsWith(BOM) ? text.slice(1) : text);

/**
 * Whether the `version.txt` entry of the book that the phone has matches an advertisement's version, so that the book
 * is up to date. Some versions of Bloom Editor put a byte order mark at the start of `version.txt`, so one is ignored at
 * the start of either.
 */
export function isSameBookVersion(versionTxt: string, advertisedVersion: string): boolean {
    return withoutBom(versionTxt) === withoutBom(advertisedVersion);
}

/**
 * The UDP packet that asks the computer for the book it advertises: where to send it, and the phone's name, which
 * Bloom Editor shows.
 */
export function bookRequestMessage(deviceAddress: string, deviceName: string): string {
    return JSON.stringify({ deviceAddress, deviceName });
}

/**
 * The name of the WiFi network in double quotes, as the progress text shows it. Android gives a network's name in
 * quotes already, so quotes are added only where they are missing.
 */
export function quotedNetworkName(name: string): string {
    let quoted = name;
    if (!quoted.startsWith('"')) quoted = `"${quoted}`;
    if (!quoted.endsWith('"')) quoted = `${quoted}"`;
    return quoted;
}
