/**
 * Starts the Android emulator and runs until the emulator stops. It prints "<serial> has booted <avd>." once Android
 * has finished booting, and Ctrl+C shuts the emulator down. It takes BloomDesktop's two switches, as packages/electron
 * does, and `vp run emulator` in packages/mobile passes both, which is how agents and test runs start the emulator:
 *
 *   --automation    BLOOM_AUTOMATION_MONITOR says where the emulator's window goes, or that it has none (see
 *                   emulatorPlacement.ts). Without this switch the variable is ignored.
 *   --dont-disturb  on Windows, the emulator does not take the focus (see lockForeground.ps1, and the spawn below).
 *                   Without this switch the emulator's window may come to the front as it opens.
 *   --avd <name>    the AVD to start; otherwise ANDROID_AVD, otherwise the first one that `emulator -list-avds` lists
 *   -- <options>    more options for the emulator's command line, such as -- -no-snapshot
 *
 * The script stays running, rather than leaving the emulator behind, because `vp run` runs its scripts in a job object
 * that kills every process in it when the script ends, and lets none break away. Only another process, such as WMI,
 * could start the emulator outside the job. The emulator's output goes to a log file of its own in the temp folder.
 */

import { execFileSync, spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import readline from "readline";
import {
    avdFolders,
    describeLaunch,
    emulatorLaunch,
    type Monitor,
    monitorVariable,
    opensOffEveryMonitor,
    withWindowPosition,
} from "./emulatorPlacement.ts";

const logPrefix = "[startEmulator.ts]";
const exe = process.platform === "win32" ? ".exe" : "";
// adb can wait minutes for an emulator that is still starting to answer.
const adbTimeout = 15_000;
const bootTimeoutMessage = "Android did not finish booting within 10 minutes.";

const [ownArgs, emulatorExtraArgs] = splitAtDoubleDash(process.argv.slice(2));
const sdk = findSdk();
const emulatorPath = path.join(sdk, "emulator", `emulator${exe}`);
const adbPath = path.join(sdk, "platform-tools", `adb${exe}`);

const avd = optionValue(ownArgs, "--avd") ?? process.env.ANDROID_AVD ?? firstAvd();
// The serial of the emulator's console, once adb lists it, which is before Android has booted; and whether it has.
// waitForBoot sets both, and the handlers below read them.
let serial = serialRunning(avd);
let booted = false;
// Set once this script has asked the emulator to shut down.
let shutdownAsked = false;
if (serial) {
    // An earlier run started it, and may still be waiting for it. This run prints the same line once it has booted, so
    // that a caller waiting for that line works either way, then ends without stopping it.
    console.info(`${logPrefix}: ${serial} is already running ${avd}, so this script leaves it where it is.`);
    if (!(await waitForBoot())) fail(bootTimeoutMessage);
    console.info(`${logPrefix}: ${serial} has booted ${avd}.`);
    process.exit(0);
}

const automation = ownArgs.includes("--automation");
const setting = automation ? process.env[monitorVariable] : undefined;
const headless = opensOffEveryMonitor(setting);
const dontDisturb = ownArgs.includes("--dont-disturb");
// An emulator with no window has nothing to bring to the front. The lock helper starts first, so that its PowerShell
// starts while the other one lists the monitors.
const lockStarting = dontDisturb && process.platform === "win32" && !headless ? lockForeground() : undefined;
const monitors = automation && !headless ? listMonitors() : [];
const launch = emulatorLaunch(setting, monitors);
if (automation) console.info(`${logPrefix}: ${describeLaunch(setting, launch, monitors)}`);
if (launch.choice === "monitor") placeWindow(avd, launch.windowPosition);
const foregroundLock = await lockStarting;

// A name of its own for each run, so that one run's log does not overwrite another's.
const logPath = path.join(os.tmpdir(), `emulator-${avd}-${new Date().toISOString().replace(/[:.]/g, "-")}.log`);
const log = fs.createWriteStream(logPath);
const args = ["-avd", avd, ...(launch.choice === "no-window" ? ["-no-window"] : []), ...emulatorExtraArgs];
console.info(`${logPrefix}: ${emulatorPath} ${args.join(" ")}  (output in ${logPath})`);
// With windowsHide and no inherited output handles, Node gives the emulator a console that has no window. emulator.exe
// starts qemu-system-x86_64.exe, a console program, which shares that console. With no console to share, qemu would get
// one of its own, in a window that opens in front of the developer's (in Windows Terminal, when that is the default
// terminal).
const emulator = spawn(emulatorPath, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: dontDisturb });
foregroundLock?.stdin.end(`${emulator.pid}\n`);
emulator.stdout.pipe(log);
emulator.stderr.pipe(log);
emulator.on("exit", (code) => {
    console.info(`${logPrefix}: The emulator stopped${booted ? "" : " while starting"} (exit code ${code}). See ${logPath}.`);
    process.exit(booted ? 0 : 1);
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, shutdown);

if (!(await waitForBoot())) {
    shutdown();
    fail(bootTimeoutMessage);
}
// The helper normally ended when the emulator's window opened; this lifts the lock if it never saw the window.
foregroundLock?.kill();
console.info(`${logPrefix}: ${serial} has booted ${avd}.`);

function splitAtDoubleDash(argv: string[]): [string[], string[]] {
    const at = argv.indexOf("--");
    return at < 0 ? [argv, []] : [argv.slice(0, at), argv.slice(at + 1)];
}

function optionValue(argv: string[], name: string): string | undefined {
    const at = argv.indexOf(name);
    return at < 0 ? undefined : argv[at + 1];
}

function findSdk(): string {
    const candidates = [
        process.env.ANDROID_HOME,
        process.env.ANDROID_SDK_ROOT,
        process.platform === "win32" && process.env.LOCALAPPDATA
            ? path.join(process.env.LOCALAPPDATA, "Android", "Sdk")
            : undefined,
        process.platform === "darwin" ? path.join(os.homedir(), "Library", "Android", "sdk") : undefined,
        path.join(os.homedir(), "Android", "Sdk"),
    ];
    const found = candidates.find((dir) => dir && fs.existsSync(path.join(dir, "emulator", `emulator${exe}`)));
    if (!found) fail("Cannot find the Android SDK's emulator. Set ANDROID_HOME to the Android SDK.");
    return found;
}

function firstAvd(): string {
    const avds = execFileSync(emulatorPath, ["-list-avds"], { encoding: "utf8", windowsHide: true })
        .split(/\r?\n/)
        .map((line) => line.trim())
        // The emulator prints warnings such as "INFO | Storing crashdata in: ..." among the names.
        .filter((line) => line && !line.includes("|"));
    if (avds.length === 0) fail("There is no AVD. Make one in Android Studio's Device Manager, or with avdmanager.");
    return avds[0];
}

/** The monitors, on Windows. Elsewhere none, so that a monitor number starts the emulator normally. */
function listMonitors(): Monitor[] {
    if (process.platform !== "win32") return [];
    const script =
        "Add-Type -AssemblyName System.Windows.Forms; ConvertTo-Json -Compress @([System.Windows.Forms.Screen]::AllScreens | " +
        "ForEach-Object { @{ bounds = @{ x = $_.Bounds.X; y = $_.Bounds.Y; width = $_.Bounds.Width; height = $_.Bounds.Height }; " +
        "workArea = @{ x = $_.WorkingArea.X; y = $_.WorkingArea.Y; width = $_.WorkingArea.Width; height = $_.WorkingArea.Height } } })";
    const json = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", windowsHide: true });
    return JSON.parse(json) as Monitor[];
}

/**
 * Starts lockForeground.ps1, which keeps the lock until the emulator whose process id it reads has opened its window,
 * and waits until it has tried to lock. Returns the helper while it holds the lock; undefined when it could not lock,
 * because the helper has then ended.
 */
async function lockForeground() {
    const helper = path.join(import.meta.dirname, "lockForeground.ps1");
    const lock = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", helper], {
        stdio: ["pipe", "pipe", "inherit"],
        windowsHide: true,
    });
    const lines = readline.createInterface({ input: lock.stdout });
    const firstLine = await new Promise<string>((resolve) => {
        lines.once("line", (line) => resolve(line.trim()));
        lock.on("exit", () => resolve(""));
    });
    if (firstLine !== "locked") {
        // lockForeground.ps1 and the emulator are both this script's children, so they get the same right to the focus.
        console.info(
            `${logPrefix}: The window in front could not be locked (${firstLine || "lockForeground.ps1 failed"}), so the emulator cannot take the focus anyway.`,
        );
        return undefined;
    }
    console.info(`${logPrefix}: Until the emulator's window is open, only the user can change the window in front.`);
    lines.on("line", (line) => {
        if (line.trim() === "window") {
            console.info(`${logPrefix}: The emulator's window is open, so other programs can bring their windows to the front again.`);
        }
    });
    return lock;
}

/** Writes the window's position where the emulator reads it when it starts: the AVD's emulator-user.ini. */
function placeWindow(avdName: string, position: { x: number; y: number }) {
    // The folders where the emulator looks for an AVD's .ini, in its own order; it uses the first that has one. An AVD
    // laid out in some way that this lookup misses starts where its window was last, which is harmless.
    const { ANDROID_AVD_HOME, ANDROID_EMULATOR_HOME, ANDROID_USER_HOME, ANDROID_SDK_HOME } = process.env;
    const avdIni = [
        ANDROID_AVD_HOME,
        ANDROID_EMULATOR_HOME && path.join(ANDROID_EMULATOR_HOME, "avd"),
        ANDROID_USER_HOME && path.join(ANDROID_USER_HOME, "avd"),
        ANDROID_SDK_HOME && path.join(ANDROID_SDK_HOME, ".android", "avd"),
        path.join(os.homedir(), ".android", "avd"),
    ]
        .filter((home): home is string => !!home)
        .map((home) => path.join(home, `${avdName}.ini`))
        .find((iniPath) => fs.existsSync(iniPath));
    const folder = avdIni && avdFolders(fs.readFileSync(avdIni, "utf8"), path.dirname(avdIni)).find((candidate) => fs.existsSync(candidate));
    if (!folder) {
        console.info(`${logPrefix}: Cannot find the folder of ${avdName}, so the emulator's window opens where it was last.`);
        return;
    }
    const iniPath = path.join(folder, "emulator-user.ini");
    const before = fs.existsSync(iniPath) ? fs.readFileSync(iniPath, "utf8") : "";
    fs.writeFileSync(iniPath, withWindowPosition(before, position));
}

function runningEmulators(): string[] {
    try {
        return execFileSync(adbPath, ["devices"], { encoding: "utf8", windowsHide: true, timeout: adbTimeout })
            .split(/\r?\n/)
            .map((line) => line.split(/\s+/)[0])
            .filter((candidate) => candidate.startsWith("emulator-"));
    } catch {
        return [];
    }
}

function adb(device: string, ...adbArgs: string[]): string {
    try {
        return execFileSync(adbPath, ["-s", device, ...adbArgs], {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "ignore"],
            windowsHide: true,
            timeout: adbTimeout,
        }).trim();
    } catch {
        return "";
    }
}

/** The serial of the emulator that is running `avdName`, if one is. */
function serialRunning(avdName: string): string | undefined {
    // `emu avd name` prints the AVD's name, then "OK".
    return runningEmulators().find((device) => adb(device, "emu", "avd", "name").split(/\r?\n/)[0].trim() === avdName);
}

/**
 * Asks the emulator to shut down through its console, as its own window would, so that it can save its state; the exit
 * handler then ends this script. An emulator whose console does not answer, or a second request, gets stopped instead.
 */
function shutdown() {
    if (!shutdownAsked && serial && adb(serial, "emu", "kill").startsWith("OK")) shutdownAsked = true;
    else stopEmulator();
}

/**
 * Stops the emulator at once. On Windows that takes taskkill /T: qemu, which emulator.exe starts, is outside the job
 * object that Node puts its children in, and would outlive emulator.exe.
 */
function stopEmulator() {
    if (process.platform === "win32" && emulator.pid) {
        try {
            execFileSync("taskkill", ["/PID", String(emulator.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
        } catch {
            // It had already stopped.
        }
    } else emulator.kill();
}

/**
 * Waits for the emulator running `avd` to appear in `adb devices`, setting `serial`, then for Android on it to finish
 * booting, setting `booted`. Returns `booted`, which is still false after 10 minutes.
 */
async function waitForBoot(): Promise<boolean> {
    // A cold boot with software graphics, as with -no-window, can take several minutes.
    const deadline = Date.now() + 10 * 60_000;
    while (Date.now() < deadline) {
        serial ??= serialRunning(avd);
        booted = !!serial && adb(serial, "shell", "getprop", "sys.boot_completed") === "1";
        if (booted) return true;
        await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    return false;
}

function fail(message: string): never {
    console.error(`${logPrefix}: ${message}`);
    process.exit(1);
}
