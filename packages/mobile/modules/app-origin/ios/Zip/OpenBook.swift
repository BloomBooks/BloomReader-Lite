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

  /// Extracts a file, unless it is there already. It does nothing for a path that is not one of the open book's files, and
  /// throws when the file is damaged.
  /// - Parameter path: The path below the folder that holds the folders of the openings, with no ".." in it.
  func extract(_ path: String) throws {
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
