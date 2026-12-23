import Foundation
import UniformTypeIdentifiers
import WebKit

/// Answers the requests of the app's WebView for the app's own scheme, by AppOriginRules.
///
/// WebKit starts and stops each request on the main thread, and raises an exception for an answer to a request that it
/// has stopped. So every answer is given on the main thread, and only while the request is in `running`. The files are
/// read on another thread, one part at a time, because a book's video can be larger than the memory that iOS allows.
final class AppOriginSchemeHandler: NSObject, WKURLSchemeHandler {
  private static let chunkSize: UInt64 = 256 * 1024

  private let folders: AppOriginRules.Folders
  private let reading = DispatchQueue(label: "org.sil.bloom.reader.app-origin", qos: .userInitiated, attributes: .concurrent)
  /// The requests that WebKit still waits for. It keeps each task, so that no later one can have the same identity.
  private var running: [ObjectIdentifier: WKURLSchemeTask] = [:]

  init(folders: AppOriginRules.Folders) {
    self.folders = folders
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    running[ObjectIdentifier(task)] = task
    guard let url = task.request.url else { return finish(task, error: URLError(.badURL)) }
    let path = URLComponents(url: url, resolvingAgainstBaseURL: false)?.path ?? ""
    switch AppOriginRules.route(host: url.host, path: path, folders: folders) {
    case .refused:
      answer(task, url, status: 403)
    case .fromFolder(let folder, let relativePath, let forBookOrigin):
      let headers = forBookOrigin ? AppOriginRules.bookOriginHeaders : [:]
      let rangeHeader = task.request.value(forHTTPHeaderField: "Range")
      reading.async {
        guard let file = AppOriginRules.file(in: folder, at: relativePath),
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

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
    running[ObjectIdentifier(task)] = nil
  }

  /// Answers with the part of the file that the range asks for.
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
    DispatchQueue.main.async {
      guard self.isRunning(task) else { return }
      task.didReceive(Self.response(url, status: status, headers: headers))
      self.sendRest(of: handle, count: count, to: task)
    }
  }

  /// Sends the next `count` bytes of the file, one part after another, while WebKit waits for them. Call it on the main
  /// thread.
  private func sendRest(of handle: FileHandle, count: UInt64, to task: WKURLSchemeTask) {
    guard isRunning(task) else { return }
    if count == 0 { return finish(task) }
    reading.async {
      let result = Result { () throws -> Data in
        guard let data = try handle.read(upToCount: Int(min(count, Self.chunkSize))), !data.isEmpty else {
          // The file is shorter than it was, as when another book opens while this one's media loads.
          throw URLError(.networkConnectionLost)
        }
        return data
      }
      DispatchQueue.main.async {
        guard self.isRunning(task) else { return }
        switch result {
        case .success(let data):
          task.didReceive(data)
          self.sendRest(of: handle, count: count - UInt64(data.count), to: task)
        case .failure(let error):
          self.finish(task, error: error)
        }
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
