/**
 * Copies Bloom Player into ./public. Run it from packages/web.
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
function rmSafe(path: fs.PathLike) {
    if (fs.existsSync(path)) {
        fs.rmSync(path, { recursive: true });
    }
}
function mkdirSafe(path: fs.PathLike) {
    if (!fs.existsSync(path)) fs.mkdirSync(path, { recursive: true });
}
