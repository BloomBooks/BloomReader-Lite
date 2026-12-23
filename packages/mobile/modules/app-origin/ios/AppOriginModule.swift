import ExpoModulesCore
import WebKit

/// Serves the app's pages, the thumbnails and the open book from origins that the app owns (see AppOriginRules, which
/// holds the rules). react-native-webview has no way to give its web view a URL scheme handler, and WebKit takes one
/// only before the web view is made, so the app's patch to react-native-webview announces each web view that it is about
/// to make. It also reads the books' zips (see BookZip and OpenBook), because it extracts the open book's files as it
/// serves them.
public final class AppOriginModule: Module {
  /// Posted by the patch in patches/, with the view that will hold the web view, and the web view's configuration.
  private static let willCreateWebView = Notification.Name("RNCWebViewWillCreateWebView")

  private var observer: NSObjectProtocol?
  /// One for the process, because a web view's handler can come from a module that React Native has replaced.
  private static let openBook = OpenBook()

  /// The zips are read here, because every module's other async functions wait for one that runs on Expo's own queue, and
  /// a large book takes seconds to check.
  private static let zipQueue = DispatchQueue(
    label: "org.sil.bloom.reader.book-zips", qos: .userInitiated, attributes: .concurrent)

  public func definition() -> ModuleDefinition {
    Name("AppOrigin")

    // Starts serving the origins from the three folders, given as file:// URLs, and gives the origin of the app's pages.
    Function("install") { (webRoot: URL, thumbs: URL, book: URL) -> String in
      let folders = AppOriginRules.Folders(webRoot: webRoot.path, thumbs: thumbs.path, book: book.path)
      self.stop()
      // With no queue, it runs at once on the main thread, where the web view is about to be made.
      self.observer = NotificationCenter.default.addObserver(
        forName: Self.willCreateWebView, object: nil, queue: nil
      ) { notification in
        guard let view = notification.object as? UIView, Self.isAppWebView(view),
          let configuration = notification.userInfo?["configuration"] as? WKWebViewConfiguration,
          // WebKit raises an exception for a second handler, which a module that React Native has replaced could set.
          configuration.urlSchemeHandler(forURLScheme: AppOriginRules.scheme) == nil
        else { return }
        let handler = AppOriginSchemeHandler(folders: folders, openBook: Self.openBook)
        configuration.setURLSchemeHandler(handler, forURLScheme: AppOriginRules.scheme)
        Self.blockServers(in: configuration.userContentController) { blocked in handler.releaseBook(serve: blocked) }
      }
      return AppOriginRules.origin
    }

    // Reading a book's zip file without unpacking it (see BookZip): the names of its files, a check that every file in it
    // can be read, the text of one file, and one file saved.
    AsyncFunction("zipEntryNames") { (file: URL) in try BookZip(file).names }.runOnQueue(Self.zipQueue)
    AsyncFunction("checkZip") { (file: URL) in try BookZip(file).check() }.runOnQueue(Self.zipQueue)
    AsyncFunction("zipEntryText") { (file: URL, name: String) in try BookZip(file).text(name) }.runOnQueue(Self.zipQueue)
    AsyncFunction("saveZipEntry") { (file: URL, name: String, toFile: URL) in
      guard try BookZip(file).save(name, to: toFile.path, partial: toFile.path + ".partial") else {
        throw BookZip.Problem(errorDescription: "The zip has no \(name).")
      }
    }.runOnQueue(Self.zipQueue)

    // Opens the book whose files the book's origin then serves, extracted into a folder as the web view asks for them,
    // and gives their names; and closes it (see OpenBook).
    AsyncFunction("openBook") { (file: URL, folder: URL) in try Self.openBook.open(file, folder: folder) }
      .runOnQueue(Self.zipQueue)
    AsyncFunction("closeBook") { Self.openBook.close() }.runOnQueue(Self.zipQueue)

    OnDestroy { self.stop() }
  }

  private func stop() {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    observer = nil
  }

  /// WebviewHost gives the app's WebView this nativeID, which React Native keeps on the component that holds the view.
  private static func isAppWebView(_ view: UIView) -> Bool {
    guard let component = view.superview, component.responds(to: Selector(("nativeId"))) else { return false }
    return component.value(forKey: "nativeId") as? String == AppOriginRules.appWebViewId
  }

  /// - Parameter done: Told, on the main thread, whether WebKit now refuses the web view's requests to servers.
  private static func blockServers(in controller: WKUserContentController, done: @escaping (Bool) -> Void) {
    WKContentRuleListStore.default().compileContentRuleList(
      forIdentifier: "app-origin", encodedContentRuleList: AppOriginRules.blockServers
    ) { rules, error in
      if let rules {
        controller.add(rules)
      } else {
        NSLog("AppOrigin: could not refuse the requests to servers. %@", String(describing: error))
      }
      done(rules != nil)
    }
  }
}
