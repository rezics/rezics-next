# Protected play for a local game

From **Installed**, open an [imported local game](local-game.md) and choose **Protected play**.
This desktop prototype works without signing in. **Play** keeps the game's ordinary access and
[tracking options](local-game.md#when-another-program-starts-the-game). A refused protected run
never starts ordinary play. Finish [BepInEx recovery](thunderstore.md#files-and-recovery) and choose
**Mod profiles → Switch to original game** before reviewing a protected run.

## Review one run

1. Start with an already unpacked native game in a folder of its own. Use **Settings** to choose its
   executable directly inside the working folder. Clear launch arguments and use the game's own
   `saves` subfolder. Launcher can create that folder after approval. A custom location elsewhere,
   a separate installer, a script or a helper is outside this mode.
2. Check the executable, folder and saves. The game can read **everything** in that folder, including
   existing saves. It can change or delete everything under `saves`. Remove personal or unrelated
   files first. Keep a separate [backup](saves.md) of progress you care about. Choose **Cancel**
   to stop an initial check in progress.
3. Network access starts off on every review. Only enable it if you trust the game with access through
   the host network, including the internet, LAN and services on this computer. It can send anything
   it can read. On Linux it can also listen on host ports.
4. Choose **Review full paths**. Compare the absolute host paths and network choice in the native
   window, then choose **Start protected** or **Cancel**. Closing or declining the prompt grants
   nothing. A changed installation or a failed start requires another review.

## Playing and saving

- **[Windows Sandbox](protected-windows.md)** requires Windows 11 x64 with Sandbox already enabled.
  Close other sandboxes first. In the new Sandbox, open the reviewed executable under `C:\Game`
  yourself. Select **`C:\Saves`** in the game to persist progress. Launcher cannot redirect writes
  from another location. The Sandbox provides a desktop, software graphics and sound output.
  Leave device and folder sharing unchanged. Finish saving, close the **whole Sandbox window**,
  confirm discard, then choose **Sandbox is closed** in **Active game** and confirm. Check for a
  remaining Sandbox even if the client reported a failure.
- **[Linux](protected-linux.md)** requires a compatible Debian-style x86-64 or arm64 system with
  Bubblewrap, Wayland, Python 3 and python3-seccomp. The game starts inside the sandbox. Only
  `/game/saves` persists. Wayland can expose the clipboard and other desktop features. Avoid
  copying secrets during play. Graphics and sound depend on driver and device support. The game
  can adjust mixer controls. Network access also requires Landlock socket isolation. Close the
  game normally to end its sandbox.

Protected play has no Overlay or force stop. Closing REZICS Library to the tray leaves the session active.
A scheduled quit waits for it. Windows client exit alone never ends the session. If Launcher restarts
unexpectedly, check the sandbox and all game processes before clearing the interrupted session.
After an interruption or a reported sandbox error, inspect saves and back up manually. **Retry finish**
retries cleanup if the local session record could not be removed.

## Boundaries and recovery

Launcher checks the stored instance and a single dedicated folder against home, Library storage and
other registrations, including archived ones. It rejects device and filesystem roots, system locations,
links and hard-linked files, mounted subtrees, special files, hidden entries and recognized credential
names. These checks cannot detect secrets in arbitrary files or prove what a native binary does.
Keep other host processes from changing the installation during review and play. The OS maps live
folders. Changes by another process acting as the same host user can race path checks. The game
can consume local resources. Treat files it writes as untrusted, including after the sandbox closes.

Only Main receives absolute paths for this review. Each initial check has a unique request ID.
Closing the review, opening another one or replacing the renderer cancels the pending check and
discards its result. The host stops waiting for locks or ends the tree walk between entries, then
releases its locks. A late cancellation cannot affect a newer request.

The renderer receives display names and a separate one-use ticket. Only the current ticket can open
the native prompt. Main consumes it before asking and defaults to cancellation. Dismissing the
review cannot interrupt an approved launch or its backup checks. The ordinary launch command,
automation and extensions gain no protected operation or new path grant.

Under the existing session, installation and save locks, the host checks the approved settings and
tree again, creates missing saves and calls the platform adapter. It checks the tree after preparation
before starting the approved system program with a clean environment, no shell and no inherited
streams. Game output, the user's Library profile and credentials stay out of the session exchange.
A pending session record contains local identity and platform, with no launch command. An interrupted
session never adopts a PID, runs an automatic backup or records play time.

The review reads local registration metadata and walks at most 250,000 tree entries, at most 64 levels
deep. It compares sorted names, file identities, sizes, modes and modification records. It reads a
native header from the executable and accepts up to 64 GiB of saves. It does not hash all game bytes.
Successful closure checks the same directory and saves identities and rejects newly shared or linked
files before automatic backup. A failed backup retains a local digest of the reviewed destination for
retry. Cleanup errors leave the guard in place. Protected sessions produce no Footprint.

## Acceptance

Use the [host fixtures](../../../packages/launcher-core/test/protected-play.test.ts),
[desktop approval cases](../../../apps/library/src/main/protected-game.test.ts),
[renderer cases](../../../apps/library/src/renderer/protected-play.test.tsx) and **Library / Installed
Games / Protected Play** story. Exercise ordinary play separately. Check cancellation, superseded reviews,
replaced files, unsupported systems, lost clients, shutdown, restart, save conflicts, cleanup and
retries. The platform pages describe the separate native checks for each network choice, graphics,
sound and actual process and file boundaries. A fixture does not qualify a packaged sandbox.
