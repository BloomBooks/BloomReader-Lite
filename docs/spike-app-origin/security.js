(async () => {
    const tryFetch = async (url) => {
        try {
            const r = await fetch(url);
            const body = await r.text();
            return `${r.status} ${r.headers.get("content-type")} ${body.length} bytes`;
        } catch (e) {
            return "threw: " + e.message;
        }
    };
    const xhr = (url) =>
        new Promise((resolve) => {
            try {
                const x = new XMLHttpRequest();
                x.open("GET", url);
                x.onload = () => resolve(`${x.status} ${x.responseText.length} bytes`);
                x.onerror = () => resolve("error");
                x.send();
            } catch (e) {
                resolve("threw: " + e.message);
            }
        });
    const app = "/data/user/0/org.sil.bloom.reader.preview";
    return {
        origin: window.origin,
        isSecureContext: window.isSecureContext,
        images: Array.from(document.images).map((i) => i.src.slice(0, 90)),
        fetchFileBook: await tryFetch(`file://${app}/files/Books/The_Moon_and_the_Cap.bloompub`),
        xhrFileBook: await xhr(`file://${app}/files/Books/The_Moon_and_the_Cap.bloompub`),
        xhrFileSharedPrefs: await xhr(`file://${app}/shared_prefs/`),
        traversalPlain: await tryFetch("/book/../../files/Books/The_Moon_and_the_Cap.bloompub"),
        traversalEncodedSlash: await tryFetch("/book/..%2F..%2Ffiles%2FBooks%2FThe_Moon_and_the_Cap.bloompub"),
        traversalEncodedDots: await tryFetch("/book/%2e%2e/%2e%2e/files/Books/The_Moon_and_the_Cap.bloompub"),
        traversalWwwAssets: await tryFetch("/www/..%2Ffonts%2FAndika%2FOFL.txt"),
        traversalThumbs: await tryFetch("/thumbs/..%2FBooks%2FThe_Moon_and_the_Cap.bloompub"),
        unknownPath: await tryFetch("/files/Books/The_Moon_and_the_Cap.bloompub"),
        fontAndika: await tryFetch("/www/bloom-player/host/fonts/Andika%20New%20Basic%20Bold"),
        fontUnknown: await tryFetch("/www/bloom-player/host/fonts/Comic%20Sans"),
        bloomPlayer: await tryFetch("/www/bloom-player/bloomplayer.htm"),
    };
})()
