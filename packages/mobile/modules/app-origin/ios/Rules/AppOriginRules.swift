import Foundation

/// What the app's origins serve on iOS. This file uses nothing but Foundation, so that its unit tests run without
/// Xcode; AppOriginSchemeHandler turns its answers into responses. Android's rules are AppOrigin.kt, which serves the
/// same folders from `https` origins, and the two must stay alike.
///
/// - `bloomreader://app/www/`: the web bundle and Bloom Player (the cache's `www` folder, which the app fills as it
///   starts), with the Andika fonts that Bloom Player asks for under `bloom-player/host/fonts/`.
/// - `bloomreader://app/thumbs/`: the books' thumbnails.
/// - `bloomreader://book/`: the open book (the cache's `currentbook` folder, into which OpenBook extracts its files). It
///   is an origin of its own, so that a book's script, such as an activity's, cannot reach the book list or the bridge's script.
///
/// WebKit lets an app answer only for a scheme that WebKit does not handle itself, so these cannot be `https` origins.
enum AppOriginRules {
  static let scheme = "bloomreader"
  static let host = "app"
  static let bookHost = "book"
  static let origin = "\(scheme)://\(host)"

  /// The `nativeID` of the WebView that shows the book list and Bloom Player (WebviewHost.tsx).
  static let appWebViewId = "bloom-reader-app"

  private static let fontsPath = "/www/bloom-player/host/fonts/"

  /// The folders that the origins serve, as paths.
  struct Folders: Equatable {
    let webRoot: String
    let thumbs: String
    let book: String
  }

  enum Route: Equatable {
    /// A file in a folder, by its path below the folder, which may climb out of it (see `file(in:at:)`).
    case fromFolder(folder: String, relativePath: String, forBookOrigin: Bool)

    /// Answered with 403, as the existing Bloom Reader answers a request for a file not in the book.
    case refused
  }

  /// Where a request of the app's WebView for a URL of the app's scheme is answered from.
  /// - Parameter path: The URL's path, decoded.
  static func route(host: String?, path: String, folders: Folders) -> Route {
    if host == bookHost {
      let relativePath = path.hasPrefix("/") ? String(path.dropFirst()) : path
      return .fromFolder(folder: folders.book, relativePath: relativePath, forBookOrigin: true)
    }
    guard host == Self.host else { return .refused }
    for (prefix, folder) in [("/www/", folders.webRoot), ("/thumbs/", folders.thumbs)] where path.hasPrefix(prefix) {
      return .fromFolder(folder: folder, relativePath: String(path.dropFirst(prefix.count)), forBookOrigin: false)
    }
    return .refused
  }

  /// The path of the file at `relativePath` in the folder, or nil when there is no such file or the path leads out of
  /// the folder, such as with "..", which a URL can carry encoded as `..%2F`, or through a link.
  /// - Parameter prepare: Called with the path below the folder, with no ".." in it, before this looks for the file.
  static func file(in folder: String, at relativePath: String, prepare: (String) -> Void = { _ in }) -> String? {
    guard let path = withoutDots(relativePath) else { return nil }
    prepare(path)
    var isDirectory: ObjCBool = false
    guard let root = canonical(folder), let file = canonical(root + "/" + path),
      file.hasPrefix(root + "/"),
      FileManager.default.fileExists(atPath: file, isDirectory: &isDirectory), !isDirectory.boolValue
    else { return nil }
    return file
  }

  /// The path with each "." and ".." worked out, or nil when it climbs above where it starts.
  private static func withoutDots(_ path: String) -> String? {
    var parts: [Substring] = []
    for part in path.split(separator: "/") where part != "." {
      if part != ".." {
        parts.append(part)
      } else if parts.popLast() == nil {
        return nil
      }
    }
    return parts.joined(separator: "/")
  }

  /// The path with no links and no "..", or nil when nothing is there.
  private static func canonical(_ path: String) -> String? {
    // A path in C ends at a NUL, so the check would judge another path than the one asked for.
    guard !path.contains("\0"), let resolved = realpath(path, nil) else { return nil }
    defer { free(resolved) }
    return String(cString: resolved)
  }

  enum RangeAnswer: Equatable {
    /// The whole file, with 200.
    case whole
    /// Bytes `start` to `end`, both included, with 206.
    case part(start: UInt64, end: UInt64)
    /// A range that the file does not have, with 416.
    case unsatisfiable
  }

  /// What to send for a request's `Range` header, for a file of `length` bytes. Audio and video seek with such requests.
  /// A header of any other form, such as one that asks for several ranges, gets the whole file, as HTTP allows.
  static func range(of header: String?, length: UInt64) -> RangeAnswer {
    guard let header = header?.trimmingCharacters(in: .whitespaces), header.hasPrefix("bytes=") else { return .whole }
    let bounds = header.dropFirst("bytes=".count).split(separator: "-", omittingEmptySubsequences: false)
    let digits = Set("0123456789")
    guard bounds.count == 2, bounds.allSatisfy({ $0.allSatisfy(digits.contains) }) else { return .whole }
    let (first, last) = (bounds[0], bounds[1])
    if first.isEmpty && last.isEmpty { return .whole }
    if first.isEmpty {
      // The last `last` bytes. A number too large to read asks for more than any file has.
      let count = min(UInt64(last) ?? length, length)
      return count == 0 ? .unsatisfiable : .part(start: length - count, end: length - 1)
    }
    guard let start = UInt64(first), start < length else { return .unsatisfiable }
    let end = min(UInt64(last) ?? length - 1, length - 1)
    return start > end ? .unsatisfiable : .part(start: start, end: end)
  }

  private static let mimeTypes = [
    "html": "text/html", "htm": "text/html", "js": "text/javascript", "mjs": "text/javascript",
    "css": "text/css", "json": "application/json", "svg": "image/svg+xml", "png": "image/png",
    "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp",
    "mp3": "audio/mpeg", "mp4": "video/mp4", "webm": "video/webm", "txt": "text/plain",
    "woff": "font/woff", "woff2": "font/woff2", "ttf": "font/ttf", "otf": "font/otf",
  ]

  /// The MIME type of the file that a URL's path names, by its extension, from the app's own list or else from
  /// `fallback`. The fonts that Bloom Player asks for have names with no extension.
  static func mimeType(path: String, fallback: (String) -> String? = { _ in nil }) -> String {
    if path.hasPrefix(fontsPath) { return "font/ttf" }
    let fileExtension = (path as NSString).pathExtension.lowercased()
    return mimeTypes[fileExtension] ?? fallback(fileExtension) ?? "application/octet-stream"
  }

  /// Bloom Player puts a book's HTML into its own page, which has the origin of the book list. With this policy that page
  /// runs no script that is written into the HTML, such as an `onerror`. It does run a `.js` file of the book, because a
  /// book may bring one for an activity, so such a file has the rights of the book list. Bloom Player imports it through
  /// `new Function`, which needs 'unsafe-eval'. An activity that has a frame of its own runs there, on the book's origin.
  private static let pageHeaders = [
    "Content-Security-Policy": "script-src 'self' 'unsafe-eval' \(scheme)://\(bookHost)"
  ]

  /// The headers that the answer for a file carries, besides those about its content. The book list's page goes without
  /// the policy, because it has scripts in its HTML; it shows no HTML of a book. Every other path gets it, so that a book
  /// cannot show Bloom Player without it by spelling its URL in another way.
  static func headers(relativePath: String, forBookOrigin: Bool) -> [String: String] {
    if forBookOrigin { return bookOriginHeaders }
    return relativePath == "index.html" ? [:] : pageHeaders
  }

  /// The headers that every response of the book's origin carries, so that the app's pages may read it, and so that
  /// WebKit does not show one book's file in the next book, whose files have the same addresses. WebKit otherwise keeps
  /// what comes from an app's own scheme for as long as the page process lives.
  static let bookOriginHeaders = [
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range",
  ]

  /// Rules for WebKit's content blocker that refuse every request of the app's WebView to a server, as Android refuses
  /// them. The WebView can read no `file://` URL, because its pages do not come from one.
  static let blockServers = """
    [
      { "trigger": { "url-filter": "^https?://" }, "action": { "type": "block" } },
      { "trigger": { "url-filter": "^wss?://" }, "action": { "type": "block" } }
    ]
    """
}
