/**
 * Copies Bloom Player into ./public, with changes that make it work on phones. Run it from packages/web.
 */

import fs from "fs";
import { findPackageJSON } from "node:module";
import path from "path";

const logPrefix = "[postinstall.mts]";
const bloomPlayerPackageJson = findPackageJSON("bloom-player", import.meta.url);
if (!bloomPlayerPackageJson) throw new Error("bloom-player is not installed");
const nodeModulePath = path.join(path.dirname(bloomPlayerPackageJson), "dist");
const bloomPlayerAssetFolderPath = "./public/bloom-player/";
const filesToNotCopy: string[] = [];

console.log(
    `${logPrefix}: Copying files from ${nodeModulePath} to ${bloomPlayerAssetFolderPath}`
);

const moduleFiles = fs.readdirSync(nodeModulePath);
const moduleFilesToCopy = moduleFiles.filter(
    (filename) => !filesToNotCopy.includes(filename)
);

rmSafe(bloomPlayerAssetFolderPath); // Clear out any outdated contents
mkdirSafe(bloomPlayerAssetFolderPath);

moduleFilesToCopy.forEach((filename) => {
    // The filename is expected to contain just the filename (no directories of any sort at all)
    fs.copyFileSync(
        `${nodeModulePath}/${filename}`,
        `${bloomPlayerAssetFolderPath}/${filename}`
    );
});
adaptBloomPlayerPage(`${bloomPlayerAssetFolderPath}/bloomplayer.htm`);

/**
 * Bloom Player's page does not say how wide it is, so a phone lays it out about 980 pixels wide and shrinks it.
 * Bloom Player turns pages by the distance in those pixels, so a swipe across the screen would turn two pages.
 *
 * Books made by older versions of Bloom, such as our sample book, have a style that hides every button. Bloom Player
 * puts a book's styles in its own page, so that style would hide the buttons in its top bar, and with them the way back.
 */
function adaptBloomPlayerPage(pagePath: string) {
    const page = fs.readFileSync(pagePath, "utf8");
    const adaptedPage = page.replace(
        "<head>",
        `<head>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>#control-bar .MuiIconButton-root { display: inline-flex !important; }</style>`
    );
    if (adaptedPage === page) throw new Error(`${pagePath} has no <head>`);
    fs.writeFileSync(pagePath, adaptedPage);
}
function rmSafe(path: fs.PathLike) {
    if (fs.existsSync(path)) {
        fs.rmSync(path, { recursive: true });
    }
}
function mkdirSafe(path: fs.PathLike) {
    if (!fs.existsSync(path)) fs.mkdirSync(path, { recursive: true });
}
