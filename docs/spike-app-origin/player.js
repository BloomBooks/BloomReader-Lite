(async () => {
    const entries = performance.getEntriesByType("resource").filter((e) => /host\/fonts|\.mp3|\.ttf|\.woff/.test(e.name));
    const audioUrl = "https://book.appassets.androidplatform.net/audio/narration2.mp3";
    const ranged = await fetch(audioUrl, { headers: { Range: "bytes=1000-1999" } });
    const a = new Audio(audioUrl);
    await new Promise((r) => { a.onloadedmetadata = r; a.onerror = r; setTimeout(r, 5000); });
    const seekable = a.seekable.length ? [a.seekable.start(0), a.seekable.end(0)] : [];
    a.muted = true;
    a.currentTime = 3;
    await new Promise((r) => { a.onseeked = r; setTimeout(r, 3000); });
    return {
        url: location.href.slice(0, 100),
        fontAndAudioRequests: entries.map((e) => `${e.responseStatus} ${decodeURIComponent(e.name).slice(0, 110)}`),
        rangeRequest: `${ranged.status} content-range=${ranged.headers.get("content-range")} length=${(await ranged.arrayBuffer()).byteLength}`,
        audioDuration: a.duration,
        audioSeekable: seekable,
        currentTimeAfterSeekTo3: a.currentTime,
        audioError: a.error && a.error.message,
    };
})()
