import Foundation

/// The book that is open, whose zip stays open. Each of its files is extracted into the book's folder the first time that
/// the web view asks for it, so that a large book opens at once. Android's OpenBook.kt and the desktop's openBook.ts do
/// the same.
final class OpenBook {
  private struct Current {
    let zip: BookZip
    let folder: URL
  }

  // Held while a file is extracted, because a zip gives one file at a time. So the requests for one file extract it once,
  // and closing a book waits for the file that is being extracted.
  private let lock = NSLock()
  private var current: Current?

  /// Opens a book, in place of any open one, whose files go into the folder, and gives their names.
  func open(_ file: URL, folder: URL) throws -> [String] {
    lock.lock()
    defer { lock.unlock() }
    current = nil
    let zip = try BookZip(file)
    current = Current(zip: zip, folder: folder)
    return zip.names
  }

  /// Closes the open book's zip, if one is open.
  func close() {
    lock.lock()
    defer { lock.unlock() }
    current = nil
  }

  /// The path of the file at `relativePath` in the folder that holds the folders of the openings, or nil when there is none
  /// (see `AppOriginRules.file(in:at:)`). A file of the open book is extracted when it is not there yet, which throws when
  /// it is damaged.
  func file(in folder: String, at relativePath: String) throws -> String? {
    // First without extracting, so that a video's later requests do not wait while another file is extracted.
    if let file = AppOriginRules.file(in: folder, at: relativePath) { return file }
    guard let path = AppOriginRules.withoutDots(relativePath) else { return nil }
    try extract(path)
    return AppOriginRules.file(in: folder, at: path)
  }

  /// Extracts the file that goes at a path with no ".." in it, unless it is there already or is not one of the open book's.
  private func extract(_ path: String) throws {
    lock.lock()
    defer { lock.unlock() }
    guard let current, path.hasPrefix(current.folder.lastPathComponent + "/") else { return }
    let name = String(path.dropFirst(current.folder.lastPathComponent.count + 1))
    let target = current.folder.appendingPathComponent(name)
    guard current.zip.has(name), !FileManager.default.fileExists(atPath: target.path) else { return }
    try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
    // Beside the book's folder, so that no file that is only partly there has the name of one of the book's.
    try current.zip.save(name, to: target.path, partial: current.folder.path + ".partial")
  }
}
