import Foundation
import UniformTypeIdentifiers
import WebKit

/// Answers the requests of one app WebView for the app's own scheme, by AppOriginRules.
///
/// WebKit starts and stops each request on the main thread, and raises an exception for an answer to a request that it
/// has stopped. So every answer is given on the main thread, and only while the request is in `running`. The files are
/// read on another thread, one part at a time, because a book's video can be larger than the memory that iOS allows.
final class AppOriginSchemeHandler: NSObject, WKURLSchemeHandler {
  private static let chunkSize: UInt64 = 256 * 1024

  private let folders: AppOriginRules.Folders
  private let openBook: OpenBook
  private let reading = DispatchQueue(label: "org.sil.bloom.reader.app-origin", qos: .userInitiated, attributes: .concurrent)
  /// The requests that WebKit still waits for. It keeps each task, so that no later one can have the same identity.
  private var running: [ObjectIdentifier: WKURLSchemeTask] = [:]

  /// Whether the open book is served. A book's script must not run before WebKit refuses the web view's requests to
  /// servers, so the book's requests wait until then, and are refused if WebKit does not take the rule.
  private enum Book {
    case held([WKURLSchemeTask])
    case served
    case refused
  }
  private var book = Book.held([])

  init(folders: AppOriginRules.Folders, openBook: OpenBook) {
    self.folders = folders
    self.openBook = openBook
  }

  /// Answers the book's requests that waited, and those to come: with its files, or with a refusal. Call it on the main
  /// thread.
  func releaseBook(serve: Bool) {
    guard case .held(let waiting) = book else { return }
    book = serve ? .served : .refused
    for task in waiting where isRunning(task) { start(task) }
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    running[ObjectIdentifier(task)] = task
    start(task)
  }

  private func start(_ task: WKURLSchemeTask) {
    guard let url = task.request.url else { return finish(task, error: URLError(.badURL)) }
    let path = URLComponents(url: url, resolvingAgainstBaseURL: false)?.path ?? ""
    switch AppOriginRules.route(host: url.host, path: path, folders: folders) {
    case .refused:
      answer(task, url, status: 403)
    case .fromFolder(let folder, let relativePath, let forBookOrigin):
      if forBookOrigin {
        switch book {
        case .held(let waiting):
          book = .held(waiting + [task])
          return
        case .refused:
          return answer(task, url, status: 403)
        case .served:
          break
        }
      }
      let headers = AppOriginRules.headers(relativePath: relativePath, forBookOrigin: forBookOrigin)
      let rangeHeader = task.request.value(forHTTPHeaderField: "Range")
      reading.async {
        guard let file = self.file(in: folder, at: relativePath, forBookOrigin: forBookOrigin),
          let handle = FileHandle(forReadingAtPath: file),
          let length = try? handle.seekToEnd()
        else {
          DispatchQueue.main.async { self.answer(task, url, status: 404, headers: headers) }
          return
        }
        let mime = AppOriginRules.mimeType(path: path) { UTType(filenameExtension: $0)?.preferredMIMEType }
        self.send(
          handle, length: length, range: AppOriginRules.range(of: rangeHeader, length: length),
          headers: headers.merging(["Content-Type": mime, "Accept-Ranges": "bytes"]) { $1 }, to: task, url)
      }
    }
  }

  /// The path of a file that the origins serve, or nil when there is none. A file of the open book is extracted when it is
  /// not there yet. Call it on the reading queue.
  private func file(in folder: String, at relativePath: String, forBookOrigin: Bool) -> String? {
    // First without extracting, so that a video's later requests do not wait while another file is extracted.
    if let file = AppOriginRules.file(in: folder, at: relativePath) { return file }
    guard forBookOrigin, let path = AppOriginRules.withoutDots(relativePath) else { return nil }
    do {
      try openBook.extract(path)
    } catch {
      NSLog("AppOrigin: could not extract %@. %@", path, String(describing: error))
    }
    return AppOriginRules.file(in: folder, at: path)
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
    running[ObjectIdentifier(task)] = nil
  }

  /// Answers with the part of the file that the range asks for. Call it on the reading queue.
  private func send(
    _ handle: FileHandle, length: UInt64, range: AppOriginRules.RangeAnswer, headers: [String: String],
    to task: WKURLSchemeTask, _ url: URL
  ) {
    var headers = headers
    var status = 200
    var start: UInt64 = 0
    var count = length
    switch range {
    case .whole:
      break
    case .part(let first, let last):
      status = 206
      start = first
      count = last - first + 1
      headers["Content-Range"] = "bytes \(first)-\(last)/\(length)"
    case .unsatisfiable:
      headers["Content-Range"] = "bytes */\(length)"
      DispatchQueue.main.async { self.answer(task, url, status: 416, headers: headers) }
      return
    }
    headers["Content-Length"] = String(count)
    do {
      try handle.seek(toOffset: start)
    } catch {
      DispatchQueue.main.async { self.finish(task, error: error) }
      return
    }
    send(Self.response(url, status: status, headers: headers), thenNext: count, of: handle, to: task)
  }

  /// Reads the next part of the file and gives it to WebKit, after the response when this is the first part, and goes on
  /// until `count` bytes have been sent or WebKit has stopped the request. Call it on the reading queue.
  private func send(_ response: URLResponse?, thenNext count: UInt64, of handle: FileHandle, to task: WKURLSchemeTask) {
    let result = Result { () throws -> Data in
      if count == 0 { return Data() }
      guard let data = try handle.read(upToCount: Int(min(count, Self.chunkSize))), !data.isEmpty else {
        // The file is shorter than it was, as when another book opens while this one's media loads.
        throw URLError(.networkConnectionLost)
      }
      return data
    }
    DispatchQueue.main.async {
      guard self.isRunning(task) else { return }
      if let response { task.didReceive(response) }
      switch result {
      case .success(let data):
        if !data.isEmpty { task.didReceive(data) }
        let left = count - UInt64(data.count)
        if left == 0 { return self.finish(task) }
        self.reading.async { self.send(nil, thenNext: left, of: handle, to: task) }
      case .failure(let error):
        self.finish(task, error: error)
      }
    }
  }

  /// Answers with a status and no content.
  private func answer(_ task: WKURLSchemeTask, _ url: URL, status: Int, headers: [String: String] = [:]) {
    guard isRunning(task) else { return }
    var headers = headers
    headers["Content-Type"] = headers["Content-Type"] ?? "text/plain"
    headers["Content-Length"] = "0"
    task.didReceive(Self.response(url, status: status, headers: headers))
    finish(task)
  }

  private func finish(_ task: WKURLSchemeTask, error: Error? = nil) {
    guard running.removeValue(forKey: ObjectIdentifier(task)) != nil else { return }
    if let error { task.didFailWithError(error) } else { task.didFinish() }
  }

  private func isRunning(_ task: WKURLSchemeTask) -> Bool {
    running[ObjectIdentifier(task)] != nil
  }

  private static func response(_ url: URL, status: Int, headers: [String: String]) -> URLResponse {
    // It is nil only for a status or a header that HTTP does not allow.
    HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!
  }
}
