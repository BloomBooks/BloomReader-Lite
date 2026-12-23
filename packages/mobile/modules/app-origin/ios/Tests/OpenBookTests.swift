import XCTest
import ZIPFoundation

@testable import AppOriginRules
@testable import BookZip

final class OpenBookTests: XCTestCase {
  private var temp = URL(fileURLWithPath: "/")
  private var root: URL { temp.appendingPathComponent("currentbook") }
  private let book = OpenBook()

  override func setUpWithError() throws {
    temp = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("OpenBookTests-" + UUID().uuidString)
    try FileManager.default.createDirectory(at: temp, withIntermediateDirectories: true)
  }

  override func tearDownWithError() throws {
    book.close()
    try FileManager.default.removeItem(at: temp)
  }

  /// Makes a book of these files, by name.
  @discardableResult
  private func zip(_ files: [(String, String)], as name: String = "My Book %20 বই.bloompub") throws -> URL {
    let file = temp.appendingPathComponent(name)
    let archive = try Archive(url: file, accessMode: .create)
    for (path, text) in files {
      let data = Data(text.utf8)
      try archive.addEntry(
        with: path, type: path.hasSuffix("/") ? .directory : .file, uncompressedSize: Int64(data.count),
        compressionMethod: .deflate
      ) { position, size in data.subdata(in: Int(position)..<(Int(position) + size)) }
    }
    return file
  }

  private func open(_ files: [(String, String)], opening: String = "1") throws -> [String] {
    try book.open(zip(files, as: opening + ".bloompub"), folder: root.appendingPathComponent(opening))
  }

  /// The text that the web view gets for a path under the book's origin, or nil when it gets no file. It finds the file
  /// as AppOriginSchemeHandler does, which only Xcode can compile.
  private func served(_ path: String) -> String? {
    func text(_ file: String) -> String? { try? String(contentsOfFile: file, encoding: .utf8) }
    if let file = AppOriginRules.file(in: root.path, at: path) { return text(file) }
    guard let path = AppOriginRules.withoutDots(path) else { return nil }
    try? book.extract(path)
    return AppOriginRules.file(in: root.path, at: path).flatMap(text)
  }

  private func filesOnDisk() -> [String] {
    let all = FileManager.default.enumerator(atPath: root.path)?.compactMap { $0 as? String } ?? []
    return all.filter { !URL(fileURLWithPath: root.path + "/" + $0).hasDirectoryPath }.sorted()
  }

  func testNamesTextAndSaveReadABook() throws {
    let book = try BookZip(zip([("audio/", ""), ("বই.htm", String(repeating: "<html>", count: 50_000)), ("meta.json", "{\"title\":\"বই\"}")]))
    XCTAssertEqual(book.names, ["বই.htm", "meta.json"])
    XCTAssertEqual(try book.text("meta.json"), "{\"title\":\"বই\"}")
    XCTAssertNil(try book.text("version.txt"))
    XCTAssertNoThrow(try book.check())

    let target = temp.appendingPathComponent("a.png").path
    try "old".write(toFile: target, atomically: true, encoding: .utf8)
    XCTAssertThrowsError(try book.save("none.png", to: target, partial: target + ".partial"))
    XCTAssertEqual(try String(contentsOfFile: target, encoding: .utf8), "old")
    try book.save("meta.json", to: target, partial: target + ".partial")
    XCTAssertEqual(try String(contentsOfFile: target, encoding: .utf8), "{\"title\":\"বই\"}")
    XCTAssertFalse(FileManager.default.fileExists(atPath: target + ".partial"))
  }

  func testCheckRefusesADamagedBook() throws {
    let whole = try Data(contentsOf: zip([("a.txt", String(repeating: "hello", count: 1000)), ("b.txt", "b")]))
    func check(_ bytes: Data) throws {
      let file = temp.appendingPathComponent("damaged.bloompub")
      try bytes.write(to: file)
      try BookZip(file).check()
    }
    XCTAssertNoThrow(try check(whole))
    XCTAssertThrowsError(try check(whole.prefix(whole.count / 2)), "cut short")
    XCTAssertThrowsError(try check(Data("not a zip".utf8)), "not a zip")
    var changed = whole
    // The first file's compressed bytes, after its header of 30 bytes and its name.
    for i in 36..<42 { changed[i] = 0xFF }
    XCTAssertThrowsError(try check(changed), "a changed file")
    // The second file's place in the list at the zip's end.
    var list = whole
    let second = try XCTUnwrap(list.range(of: Data([0x50, 0x4B, 0x01, 0x02]), options: .backwards))
    list[second.lowerBound] = 0
    XCTAssertThrowsError(try check(list), "a changed list")
  }

  func testAFileIsExtractedWhenItIsAskedForAndNoOtherIs() throws {
    XCTAssertEqual(try open([("বই.htm", "page"), ("audio/", ""), ("audio/a b.mp3", "sound")]), ["বই.htm", "audio/a b.mp3"])
    XCTAssertEqual(filesOnDisk(), [])
    XCTAssertEqual(served("1/audio/a b.mp3"), "sound")
    XCTAssertEqual(filesOnDisk(), ["1/audio/a b.mp3"])
    XCTAssertEqual(served("1/audio/a b.mp3"), "sound")
    XCTAssertEqual(served("1/none/../বই.htm"), "page")
    XCTAssertNil(served("1/audio"))
    XCTAssertNil(served("1/none.png"))
  }

  func testAFileIsFoundByEitherSpellingOfAnAccentedLetter() throws {
    _ = try open([("e\u{301}.png", "picture")])
    XCTAssertEqual(served("1/\u{e9}.png"), "picture")
  }

  func testRequestsForOneFileAtTheSameTimeEachGetAllOfIt() throws {
    let video = String(repeating: "0123456789", count: 200_000)
    _ = try open([("video.mp4", video)])
    let whole = NSLock()
    var count = 0
    DispatchQueue.concurrentPerform(iterations: 8) { _ in
      if served("1/video.mp4") == video { whole.withLock { count += 1 } }
    }
    XCTAssertEqual(count, 8)
  }

  func testABooksFilesAreNotServedFromTheFolderOfAnotherOpeningNorOnceItIsClosed() throws {
    _ = try open([("a.png", "moon")])
    _ = try open([("a.png", "owl"), ("b.png", "owl")], opening: "2")
    XCTAssertNil(served("1/a.png"))
    XCTAssertEqual(served("2/a.png"), "owl")
    book.close()
    XCTAssertEqual(served("2/a.png"), "owl")
    XCTAssertNil(served("2/b.png"))
  }

  func testAFileThatIsReplacedWhileTheBookIsOpenLeavesTheOpenBookAsItWas() throws {
    _ = try open([("a.png", "old")])
    let file = temp.appendingPathComponent("1.bloompub")
    try FileManager.default.removeItem(at: file)
    try zip([("a.png", "new")], as: "1.bloompub")
    XCTAssertEqual(served("1/a.png"), "old")
  }

  func testNoNameInAZipLeadsOutOfTheBooksFolder() throws {
    _ = try open([("../../secret.txt", "x"), ("../2/a.txt", "x")])
    XCTAssertNil(served("1/../../secret.txt"))
    XCTAssertNil(served("1/../2/a.txt"))
    XCTAssertEqual(filesOnDisk(), [])
    XCTAssertFalse(FileManager.default.fileExists(atPath: temp.appendingPathComponent("secret.txt").path))
  }
}
