Papercuts for BloomReader-Lite — small dev/agent/tooling friction points, captured now and fixed
later. See the "papercut" skill for the procedure.

Note: when resolving a git merge conflict here, keep both sides' entries unless they merge cleanly.

---

## 2026-12-17 — The Android build fails in an Orca worktree on Windows
- **Cut:** `expo run:android` from `C:\dev\_worktrees\BloomReader-Lite\<branch>` fails in `:expo-updates:buildCMakeRelWithDebInfo` with `ninja: error: mkdir(...vendor/bspatch): No such file or directory`, because the worktree path makes the object paths of library modules too long. `withShortObjectPaths` only shortens the app module's. A `subst` drive does not help: codegen then fails with "this and base files have different roots".
- **Idea:** apply `CMAKE_OBJECT_PATH_MAX` to every native library module too (a `subprojects` block in the root `build.gradle` from the plugin), or document building from a short detached worktree such as `C:\w\<name>`.
- **Context:** BL-17544-android-download; worked around with `git worktree add --detach C:\w\bra`.
