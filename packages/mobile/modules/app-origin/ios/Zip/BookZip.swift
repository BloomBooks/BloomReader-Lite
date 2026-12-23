import Foundation
import ZIPFoundation

/// Reads a book's zip file entry by entry, without unpacking the book. Android's is ZipEntries.kt. Only one thread may
/// use it at a time, because its reads share one place in the file. The file closes when the last user lets go of it.
final class BookZip {
  struct Problem: LocalizedError {
    let errorDescription: String?
  }

  /// The names of the files in the zip, folders left out. A file in a folder has the folder's name before a "/".
  let names: [String]

  private let archive: Archive
  /// The files by name. Swift takes two spellings of one accented letter as the same, as Apple's file system does.
  private let entries: [String: Entry]
  /// Whether the list of the zip's files could be read to its end.
  private let isListWhole: Bool

  init(_ file: URL) throws {
    // Bloom writes names in UTF-8, and Android reads them so, even where a zip does not say that they are.
    archive = try Archive(url: file, accessMode: .read, pathEncoding: .utf8)
    let all = Array(archive)
    let files = all.filter { $0.type == .file }.map { ($0.path(using: .utf8), $0) }
    names = files.map(\.0)
    entries = Dictionary(files) { first, _ in first }
    isListWhole = try Self.entryCount(of: file).map { $0 == all.count } ?? true
  }

  /// Throws unless every file can be read to its end and is what was zipped, so that a damaged book is found before it
  /// takes the place of a good one.
  func check() throws {
    // ZIPFoundation leaves out the files that come after a damaged place in the list, and says nothing.
    guard isListWhole else { throw Problem(errorDescription: "The zip's list of files is damaged.") }
    for entry in entries.values { try read(entry) { _ in } }
  }

  func has(_ name: String) -> Bool { entries[name] != nil }

  /// The text of one file, as UTF-8, or nil when the zip has no such file.
  func text(_ name: String) throws -> String? {
    guard let entry = entries[name] else { return nil }
    var bytes = Data()
    try read(entry) { bytes.append($0) }
    return String(decoding: bytes, as: UTF8.self)
  }

  /// Saves one file at a path, in place of any file there, which stays as it was when the file cannot be read. Gives
  /// false when the zip has no such file.
  /// - Parameter partial: The path of the file until it is whole, on the same disk.
  @discardableResult
  func save(_ name: String, to path: String, partial: String) throws -> Bool {
    guard let entry = entries[name] else { return false }
    defer { unlink(partial) }
    guard FileManager.default.createFile(atPath: partial, contents: nil),
      let file = FileHandle(forWritingAtPath: partial)
    else { throw Problem(errorDescription: "Could not write \(partial).") }
    do {
      defer { try? file.close() }
      try read(entry) { try file.write(contentsOf: $0) }
    }
    guard rename(partial, path) == 0 else {
      throw Problem(errorDescription: "Could not save \(name): \(String(cString: strerror(errno)))")
    }
    return true
  }

  /// Gives `use` the bytes of a file, a part at a time, and throws when they are not what was zipped.
  private func read(_ entry: Entry, use: (Data) throws -> Void) throws {
    let checksum = try archive.extract(entry, bufferSize: 64 * 1024, consumer: use)
    guard checksum == entry.checksum else { throw Problem(errorDescription: "\(entry.path) is damaged.") }
  }

  /// How many files and folders the zip says at its end that it has, or nil when it has too many to say so there.
  private static func entryCount(of file: URL) throws -> Int? {
    let handle = try FileHandle(forReadingFrom: file)
    defer { try? handle.close() }
    let length = try handle.seekToEnd()
    // The record at the end: 22 bytes, and a comment of up to 65535.
    try handle.seek(toOffset: length - min(length, 22 + 65535))
    let end = [UInt8](try handle.readToEnd() ?? Data())
    guard end.count >= 22,
      let record = (0...(end.count - 22)).last(where: { Array(end[$0..<($0 + 4)]) == [0x50, 0x4B, 0x05, 0x06] })
    else { return nil }
    let count = Int(end[record + 10]) | Int(end[record + 11]) << 8
    return count == 0xFFFF ? nil : count
  }
}
