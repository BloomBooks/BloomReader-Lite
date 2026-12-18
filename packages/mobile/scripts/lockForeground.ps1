# Keeps every other program from bringing a window to the front, from when it starts until its input closes, so that the
# emulator that startEmulator.ts starts meanwhile cannot take the focus. It prints "locked" or "not locked" first.
#
# Windows lets a program take the focus when the program in front started it, directly or not, and the user has not
# typed or clicked since. An agent's emulator often qualifies, because the agent runs inside the program in front, such
# as the developer's terminal. LockSetForegroundWindow takes that away from everyone but the user: a click or Alt still
# changes the window in front. It works only for a process that could take the focus itself; when it fails, the
# emulator could not take the focus either. Windows lifts the lock when this process ends.

Add-Type -Namespace BloomReaderLite -Name Foreground -MemberDefinition @"
[DllImport("user32.dll")] public static extern bool LockSetForegroundWindow(uint code);
"@
$LSFW_LOCK = 1
$LSFW_UNLOCK = 2

if ([BloomReaderLite.Foreground]::LockSetForegroundWindow($LSFW_LOCK)) { "locked" } else { "not locked" }
[Console]::Out.Flush()
# ReadToEnd returns when startEmulator.ts closes this process's input, or ends.
[void][Console]::In.ReadToEnd()
[void][BloomReaderLite.Foreground]::LockSetForegroundWindow($LSFW_UNLOCK)
