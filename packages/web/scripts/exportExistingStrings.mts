/**
 * Exports the existing Bloom Reader's strings from Crowdin into src/l10n/existing-bloom-reader/<tag>.xml, one Android
 * strings.xml per language in src/l10n/languages.json, plus the English source as en.xml.
 *
 * This app is set up for Crowdin but pushes nothing to it yet. This script only reads: it asks Crowdin for file exports
 * of the existing Bloom Reader's file (id 67) and downloads them, as l10n/downloadFromCrowdin.sh does in the existing
 * Bloom Reader's repository. It changes nothing on Crowdin, and nothing is added to the existing Bloom Reader. This
 * app's own new strings live in src/l10n/new-strings.en.json and are not uploaded anywhere until the app is close to
 * publishing, when it gets a Crowdin file of its own (src/l10n/README.md, "The cutover").
 *
 * Usage, in packages/web: BLOOM_CROWDIN_TOKEN=... vp run export-strings
 * The token is read from the environment and sent only in the Authorization header; never print or commit it.
 */

import fs from "node:fs";
import path from "node:path";

const PROJECT = 261564; // sil-bloom
const FILE_ID = 67; // /master/strings.xml, titled "Bloom Reader"
const API = `https://api.crowdin.com/api/v2/projects/${PROJECT}`;
const l10nFolder = path.resolve(import.meta.dirname, "../src/l10n");
const outFolder = path.join(l10nFolder, "existing-bloom-reader");
const languages: { languages: { tag: string; crowdin: string }[] } = JSON.parse(
    fs.readFileSync(path.join(l10nFolder, "languages.json"), "utf8"),
);

const token = process.env.BLOOM_CROWDIN_TOKEN;
if (!token) {
    console.error("Set BLOOM_CROWDIN_TOKEN to a Crowdin token that can read project 261564.");
    process.exit(1);
}

/** Asks Crowdin for a download and returns its URL. */
async function downloadUrl(apiPath: string, body?: unknown): Promise<string> {
    const response = await fetch(API + apiPath, {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error(`${apiPath}: ${response.status} ${response.statusText}`);
    return ((await response.json()) as { data: { url: string } }).data.url;
}

async function save(tag: string, url: Promise<string>) {
    const response = await fetch(await url);
    const xml = await response.text();
    // A failed download must never replace a good file.
    if (!response.ok || !xml.includes("<resources")) throw new Error(`${tag}: download failed`);
    fs.writeFileSync(path.join(outFolder, `${tag}.xml`), xml.replace(/\r\n/g, "\n"));
    console.info(`  ${tag}`);
}

fs.mkdirSync(outFolder, { recursive: true });
const tags = ["en", ...languages.languages.map(({ tag }) => tag)];
const results = await Promise.allSettled([
    save("en", downloadUrl(`/files/${FILE_ID}/download`)),
    ...languages.languages.map(({ tag, crowdin }) =>
        save(tag, downloadUrl("/translations/exports", { targetLanguageId: crowdin, fileIds: [FILE_ID] })),
    ),
]);
const failed = tags.filter((tag, i) => {
    const result = results[i];
    if (result.status === "fulfilled") return false;
    console.error(`  ${tag}: ${result.reason instanceof Error ? result.reason.message : result.reason}`);
    return true;
});
if (failed.length) {
    console.error(`INCOMPLETE: not refreshed: ${failed.join(", ")}`);
    process.exit(1);
}
