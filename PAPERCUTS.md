Papercuts for BloomReader-Lite — small dev/agent/tooling friction points, captured now and fixed
later. See the "papercut" skill for the procedure.

Note: when resolving a git merge conflict here, keep both sides' entries unless they merge cleanly.

---

## 2026-12-18 — Android release build fails in an Orca worktree: paths too long
- **Cut:** `gradlew assembleRelease` in `packages/mobile/android` of `C:\dev\_worktrees\BloomReader-Lite\<branch>` fails in the C++ builds of expo-updates and expo-modules-core with `ninja: error: mkdir(...): No such file or directory`, because CMake's object paths pass 260 characters. `subst` to a short drive does not help: React Native's codegen then fails with "this and base files have different roots". A second worktree at `C:\b`, with its own `vp install`, builds.
- **Idea:** a script that builds the emulator APK in a short-path worktree of the current commit, or a Gradle setting that shortens the CMake build folders.
- **Context:** BL-17544, building an APK to run the Maestro scripts on a headless emulator. `packages/mobile/README.md` ("Maestro scripts") describes the workaround.
