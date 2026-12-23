import { _electron, type ElectronApplication } from "@playwright/test";
import path from "node:path";
import { appEnvironment, exePath, expect, test } from "./app";
import { writeFile } from "./books";

const boundsOf = (electron: ElectronApplication) =>
    electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());

test("the window opens where the user left it", async ({ app, dataFolder }) => {
    // Without --automation, as a user starts the app, it keeps its data in the user's local folder. It starts from a
    // position on the monitor that the automation run chose, so that the test does not get in the developer's way.
    const { x, y } = await boundsOf(app.electron);
    const left = { bounds: { x: x + 20, y: y + 20, width: 700, height: 500 }, maximized: false };
    const localFolder = path.join(dataFolder, "local");
    const settings = JSON.stringify({ "bloomreader.window": JSON.stringify(left) });
    writeFile(path.join(localFolder, "BR Preview"), "config.json", settings);
    const start = async () => {
        const electron = await _electron.launch({
            executablePath: exePath,
            args: ["--dont-disturb"],
            env: { ...appEnvironment(), LOCALAPPDATA: localFolder },
        });
        await electron.firstWindow();
        return electron;
    };

    const first = await start();
    const opened = await boundsOf(first);
    const newBounds = { ...left.bounds, x: x + 60, width: 800 };
    await first.evaluate(({ BrowserWindow }, bounds) => BrowserWindow.getAllWindows()[0].setBounds(bounds), newBounds);
    const moved = await boundsOf(first);
    await first.close();
    expect(opened).toEqual(left.bounds);

    const second = await start();
    const reopened = await boundsOf(second);
    await second.close();
    expect(reopened).toEqual(moved);
});
