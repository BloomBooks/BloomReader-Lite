(async () => {
    const out = { origin: window.origin, url: location.href.slice(0, 90) };
    out.hasReactNativeWebView = typeof window.ReactNativeWebView;
    out.canReachParentDocument = (() => { try { return !!window.parent.document.body; } catch (e) { return "no: " + e.message; } })();
    out.fetchFile = await fetch("file:///data/user/0/org.sil.bloom.reader.preview/files/").then((r) => r.status, (e) => "threw: " + e.message);
    out.fetchOtherAppPath = await fetch("https://appassets.androidplatform.net/www/index.html").then((r) => r.status, (e) => "threw");
    // A bridge request straight to the native side, without the token.
    try { window.ReactNativeWebView.postMessage(JSON.stringify({ kind: "request", id: "probe-direct", method: "getBookCollection" })); out.directPost = "sent"; } catch (e) { out.directPost = "threw: " + e.message; }
    // The same request through the player's window.postMessage, which the bridge script wraps with the token.
    try { window.parent.postMessage(JSON.stringify({ kind: "request", id: "probe-parent", method: "getBookCollection" })); out.parentPost = "sent"; } catch (e) { out.parentPost = "threw: " + e.message; }
    return out;
})()
