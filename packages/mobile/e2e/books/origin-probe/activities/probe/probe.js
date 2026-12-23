// Tries, from a book's activity, what a book may do and what it must not reach, and shows what it found as one line.
const appOrigin = location.protocol === "bloomreader:" ? "bloomreader://app" : "https://appassets.androidplatform.net";

/** Whether `attempt` gives something, rather than throwing or rejecting. */
const reached = async (attempt) => {
    try {
        return (await attempt()) !== undefined;
    } catch {
        return false;
    }
};
const mustNot = async (name, attempt) => `${name} ${(await reached(attempt)) ? "REACHED" : "blocked"}`;
const must = async (name, attempt) => `${name} ${(await reached(attempt)) ? "ok" : "FAILED"}`;

/** The length of a sound, once the player has read it, which it does with requests for parts of the file. */
const soundLength = (src) =>
    new Promise((resolve, reject) => {
        const audio = new Audio(src);
        audio.preload = "metadata";
        audio.onloadedmetadata = () => resolve(audio.duration > 0 ? audio.duration : undefined);
        audio.onerror = () => reject(audio.error);
        setTimeout(() => reject(new Error("The sound did not load.")), 10000);
        audio.load();
    });

const partOf = async (src, range) => {
    const response = await fetch(src, { headers: { Range: range } });
    const text = await response.text();
    return response.status === 206 && text === "234" ? text : undefined;
};

/** The scripts of the book's page that ran in Bloom Player's page, each of which goes on telling this one. */
const scriptsThatRan = new Set();
addEventListener("message", ({ data }) => {
    if (["handler", "frame", "activity"].includes(data)) scriptsThatRan.add(data);
});
const ran = async (name) => {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    return scriptsThatRan.has(name) || undefined;
};

Promise.all([
    mustNot("player", () => parent.document.title),
    mustNot("list", () => top.document.title),
    mustNot("bridge", () => top.bloomReader.receive),
    mustNot("page", () => fetch(`${appOrigin}/www/index.html`).then((r) => r.text())),
    mustNot("folder", () => fetch("/..%2Fwww%2Findex.html").then((r) => (r.ok ? r.text() : undefined))),
    // Without CORS the script cannot read an answer, but it still hears whether the request went.
    mustNot("server", () => fetch("https://bloomlibrary.org/", { mode: "no-cors" })),
    must("file", () => fetch("digits.txt").then((r) => (r.ok ? r.text() : undefined))),
    must("range", () => partOf("digits.txt", "bytes=2-4")),
    must("sound", () => soundLength("sound.mp3")),
    mustNot("handler", () => ran("handler")),
    mustNot("frame", () => ran("frame")),
    must("activity", () => ran("activity")),
]).then((found) => {
    document.getElementById("results").textContent = `Found: ${found.join(", ")}.`;
});
