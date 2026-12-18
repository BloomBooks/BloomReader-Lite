# Keeps every other program from bringing a window to the front while the emulator that startEmulator.ts starts opens
# its window, so that the emulator cannot take the focus. It prints "locked" or "not locked" first, then reads the
# emulator's process id from its input, and ends a few seconds after a window of the emulator or of one of its child
# processes (qemu draws the emulator's window) is open. It also ends when the emulator ends, or after 5 minutes.
#
# Windows lets a program take the focus when the program in front started it, directly or not, and the user has not
# typed or clicked since. An agent's emulator often qualifies, because the agent runs inside the program in front, such
# as the developer's terminal. LockSetForegroundWindow takes that away from everyone but the user: a click or Alt still
# changes the window in front. It works only for a process that could take the focus itself; when it fails, the
# emulator could not take the focus either. Windows lifts the lock when this process ends, so the lock lasts only while
# the window opens, not for the whole boot.

Add-Type -Namespace BloomReaderLite -Name Foreground -MemberDefinition @"
[DllImport("user32.dll")] public static extern bool LockSetForegroundWindow(uint code);
"@
$LSFW_LOCK = 1
# How long the lock stays after the window opens, for the window's first activation, which comes just after it shows.
$afterWindowSeconds = 5

if (-not [BloomReaderLite.Foreground]::LockSetForegroundWindow($LSFW_LOCK)) {
    "not locked"
    exit
}
"locked"
[Console]::Out.Flush()
$line = [Console]::In.ReadLine()
if (-not $line) { exit }
$emulatorId = [int]$line
$deadline = (Get-Date).AddMinutes(5)
while ((Get-Date) -lt $deadline -and (Get-Process -Id $emulatorId -ErrorAction SilentlyContinue)) {
    $ids = @($emulatorId) + @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$emulatorId" | ForEach-Object ProcessId)
    if (Get-Process -Id $ids -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }) {
        Start-Sleep -Seconds $afterWindowSeconds
        "window"
        exit
    }
    Start-Sleep -Milliseconds 500
}
