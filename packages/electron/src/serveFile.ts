import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

// Chromium expects an answer from a scheme of the app's own to follow HTTP, as a web server's does. For audio and video,
// which it seeks in with `Range` requests, that means 206 with the bytes asked for. Electron's net.fetch of a file:// URL
// ignores `Range` and gives the whole file.

export type ByteRange = { start: number; end: number };

/**
 * The bytes, both ends included, that a `Range` header asks for in a file of `size` bytes, or "unsatisfiable" when the
 * file has none of them. A header of any other form, such as one that asks for several ranges, gets the whole file
 * (undefined), as HTTP allows. AppOrigin.kt has the same rule on Android.
 */
export function rangeOf(header: string | null, size: number): ByteRange | "unsatisfiable" | undefined {
    const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
    if (!match) return undefined;
    const [, first, last] = match;
    if (!first && !last) return undefined;
    const start = first ? Number(first) : Math.max(0, size - Number(last));
    const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
    return start > end || start >= size ? "unsatisfiable" : { start, end };
}

const contentTypes: Record<string, string> = {
    ".htm": "text/html; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".xml": "application/xml",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".webm": "video/webm",
    ".ogv": "video/ogg",
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".oga": "audio/ogg",
    ".wav": "audio/wav",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".pdf": "application/pdf",
    ".wasm": "application/wasm",
};

/** Answers a request with a file, or with the part of it that the request's `Range` header asks for. */
export async function serveFile(
    filePath: string,
    request: Request,
    extraHeaders: Record<string, string> = {}
): Promise<Response> {
    const stat = await fs.promises.stat(filePath).catch(() => undefined);
    if (!stat?.isFile()) return new Response(null, { status: 404, headers: extraHeaders });
    const { size } = stat;
    const range = rangeOf(request.headers.get("Range"), size);
    if (range === "unsatisfiable")
        return new Response(null, { status: 416, headers: { ...extraHeaders, "Content-Range": `bytes */${size}` } });

    const { start, end } = range ?? { start: 0, end: size - 1 };
    const init = {
        status: range ? 206 : 200,
        headers: {
            ...extraHeaders,
            "Content-Type": contentTypes[path.extname(filePath).toLowerCase()] ?? "application/octet-stream",
            "Accept-Ranges": "bytes",
            "Content-Length": String(end - start + 1),
            ...(range && { "Content-Range": `bytes ${start}-${end}/${size}` }),
        },
    };
    if (request.method === "HEAD" || size === 0) return new Response(null, init);
    const file = fs.createReadStream(filePath, { start, end });
    // Chromium leaves a request for media as soon as it has what it needs. The file must not stay open then, because
    // Windows would not let the app delete the book's folder.
    request.signal.addEventListener("abort", () => file.destroy());
    return new Response(Readable.toWeb(file) as ReadableStream, init);
}
