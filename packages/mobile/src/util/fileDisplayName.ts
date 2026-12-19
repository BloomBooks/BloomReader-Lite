import { decodeIfEncoded, nameFromPath } from "@shared/util/FileUtil";
import { requireOptionalNativeModule } from "expo";

// modules/file-display-name, which only Android has.
const native = requireOptionalNativeModule<{
    displayName(uri: string): string | null;
}>("FileDisplayName");

/**
 * The name of the file at a URI that another app sent or that the file picker gave: for a content:// URI, the name that
 * the app owning it gives, as the existing Bloom Reader reads it; otherwise, or when that app gives none, the last
 * segment of the URI's path.
 */
export function fileDisplayName(uri: string): string {
    const given = uri.startsWith("content:") ? native?.displayName(uri) : null;
    if (given) return given;
    let path = uri;
    try {
        path = new URL(uri).pathname;
    } catch {
        // Not a URL: the name is the end of the text.
    }
    return decodeIfEncoded(nameFromPath(path));
}
