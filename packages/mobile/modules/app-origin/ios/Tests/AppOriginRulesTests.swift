import XCTest

@testable import AppOriginRules

final class AppOriginRulesTests: XCTestCase {
  private let folders = AppOriginRules.Folders(webRoot: "/cache/www", thumbs: "/files/thumbs", book: "/cache/currentbook")
  private var temp = ""

  override func setUpWithError() throws {
    temp = NSTemporaryDirectory() + "AppOriginRulesTests-" + UUID().uuidString
    try FileManager.default.createDirectory(atPath: temp + "/currentbook/audio", withIntermediateDirectories: true)
    try FileManager.default.createDirectory(atPath: temp + "/currentbook2", withIntermediateDirectories: true)
    for name in ["currentbook/book.htm", "currentbook/audio/a b.mp3", "currentbook2/x.htm", "secret.txt"] {
      try "x".write(toFile: temp + "/" + name, atomically: true, encoding: .utf8)
    }
  }

  override func tearDownWithError() throws {
    try FileManager.default.removeItem(atPath: temp)
  }

  private func route(_ host: String?, _ path: String) -> AppOriginRules.Route {
    AppOriginRules.route(host: host, path: path, folders: folders)
  }

  func testTheWebBundleAndBloomPlayerComeFromTheWebRoot() {
    XCTAssertEqual(
      route("app", "/www/index.html"),
      .fromFolder(folder: "/cache/www", relativePath: "index.html", forBookOrigin: false))
    XCTAssertEqual(
      route("app", "/www/bloom-player/host/fonts/Andika New Basic"),
      .fromFolder(folder: "/cache/www", relativePath: "bloom-player/host/fonts/Andika New Basic", forBookOrigin: false))
  }

  func testThumbnailsComeFromTheThumbsFolder() {
    XCTAssertEqual(
      route("app", "/thumbs/The Moon.png"),
      .fromFolder(folder: "/files/thumbs", relativePath: "The Moon.png", forBookOrigin: false))
  }

  func testABooksThumbnailThatIsNoPictureIsRefused() {
    for name in ["1a2b.html", "1a2b.svg", "1a2b", "1a2b.png/x.htm"] {
      XCTAssertEqual(route("app", "/thumbs/" + name), .refused, name)
    }
  }

  func testBloomPlayersPageRunsNoScriptWrittenIntoABooksHtml() {
    func policy(_ host: String, _ path: String) -> String? {
      guard case .fromFolder(_, let relativePath, let forBookOrigin) = route(host, path) else { return "refused" }
      return AppOriginRules.headers(relativePath: relativePath, forBookOrigin: forBookOrigin)["Content-Security-Policy"]
    }
    // Another spelling of the same file must not lose the policy.
    for path in ["bloom-player/bloomplayer.htm", "x/../bloom-player/bloomplayer.htm", "/bloom-player/bloomplayer.htm"] {
      XCTAssertEqual(policy("app", "/www/" + path), "script-src 'self' 'unsafe-eval' bloomreader://book", path)
    }
    // The book list's page has scripts of its own in its HTML, and an activity in a frame of its own runs its scripts.
    XCTAssertNil(policy("app", "/www/index.html"))
    XCTAssertNil(policy("book", "/activities/index.html"))
  }

  func testTheOpenBookComesFromItsOwnOrigin() {
    XCTAssertEqual(
      route("book", "/activities/Unit 1/index.html"),
      .fromFolder(folder: "/cache/currentbook", relativePath: "activities/Unit 1/index.html", forBookOrigin: true))
    // The book's origin serves only the book, whatever the path.
    XCTAssertEqual(
      route("book", "/www/index.html"),
      .fromFolder(folder: "/cache/currentbook", relativePath: "www/index.html", forBookOrigin: true))
  }

  func testAnyOtherPathOrHostIsRefused() {
    XCTAssertEqual(route("app", "/"), .refused)
    XCTAssertEqual(route("app", "/www"), .refused)
    XCTAssertEqual(route("app", "/Books/Moon.bloompub"), .refused)
    XCTAssertEqual(route("otherbook", "/x"), .refused)
    XCTAssertEqual(route(nil, "/www/index.html"), .refused)
  }

  func testAFileInTheFolderIsFound() {
    let file = AppOriginRules.file(in: temp + "/currentbook", at: "audio/a b.mp3")
    XCTAssertEqual(file?.hasSuffix("/currentbook/audio/a b.mp3"), true)
  }

  func testNoPathLeadsOutOfTheFolder() throws {
    let folder = temp + "/currentbook"
    XCTAssertNil(AppOriginRules.file(in: folder, at: "../secret.txt"))
    XCTAssertNil(AppOriginRules.file(in: folder, at: "audio/../../secret.txt"))
    // A folder whose name starts with the folder's.
    XCTAssertNil(AppOriginRules.file(in: folder, at: "../currentbook2/x.htm"))
    XCTAssertNil(AppOriginRules.file(in: folder, at: ""))
    XCTAssertNil(AppOriginRules.file(in: folder, at: "missing.htm"))
    XCTAssertNil(AppOriginRules.file(in: folder, at: "book.htm\0.png"))
    // A folder is not a file.
    XCTAssertNil(AppOriginRules.file(in: folder, at: "audio"))
    try FileManager.default.createSymbolicLink(atPath: folder + "/link.txt", withDestinationPath: temp + "/secret.txt")
    XCTAssertNil(AppOriginRules.file(in: folder, at: "link.txt"))
  }

  func testRangeRequestsGetThePartAskedFor() {
    XCTAssertEqual(AppOriginRules.range(of: nil, length: 100), .whole)
    XCTAssertEqual(AppOriginRules.range(of: "bytes=0-", length: 100), .part(start: 0, end: 99))
    // How iOS's media player starts each file.
    XCTAssertEqual(AppOriginRules.range(of: "bytes=0-1", length: 100), .part(start: 0, end: 1))
    XCTAssertEqual(AppOriginRules.range(of: "bytes=50-500", length: 100), .part(start: 50, end: 99))
    // The last 30 bytes.
    XCTAssertEqual(AppOriginRules.range(of: "bytes=-30", length: 100), .part(start: 70, end: 99))
    XCTAssertEqual(AppOriginRules.range(of: "bytes=-300", length: 100), .part(start: 0, end: 99))
    XCTAssertEqual(AppOriginRules.range(of: " bytes=10-19 ", length: 100), .part(start: 10, end: 19))
  }

  func testARangeThatTheFileLacksCannotBeSatisfied() {
    XCTAssertEqual(AppOriginRules.range(of: "bytes=100-", length: 100), .unsatisfiable)
    XCTAssertEqual(AppOriginRules.range(of: "bytes=20-10", length: 100), .unsatisfiable)
    XCTAssertEqual(AppOriginRules.range(of: "bytes=-0", length: 100), .unsatisfiable)
    XCTAssertEqual(AppOriginRules.range(of: "bytes=0-", length: 0), .unsatisfiable)
    XCTAssertEqual(AppOriginRules.range(of: "bytes=-5", length: 0), .unsatisfiable)
  }

  func testARangeHeaderOfAnotherFormGetsTheWholeFile() {
    XCTAssertEqual(AppOriginRules.range(of: "bytes=0-1,5-6", length: 100), .whole)
    XCTAssertEqual(AppOriginRules.range(of: "items=0-1", length: 100), .whole)
    XCTAssertEqual(AppOriginRules.range(of: "bytes=-", length: 100), .whole)
  }

  func testMimeTypesComeFromTheExtension() {
    XCTAssertEqual(AppOriginRules.mimeType(path: "/The Moon.htm"), "text/html")
    XCTAssertEqual(AppOriginRules.mimeType(path: "/audio/a.MP3"), "audio/mpeg")
    XCTAssertEqual(AppOriginRules.mimeType(path: "/x.wasm") { $0 == "wasm" ? "application/wasm" : nil }, "application/wasm")
    XCTAssertEqual(AppOriginRules.mimeType(path: "/noextension"), "application/octet-stream")
    XCTAssertEqual(AppOriginRules.mimeType(path: "/www/bloom-player/host/fonts/Andika Bold"), "font/ttf")
  }
}
