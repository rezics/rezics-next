# Desktop and Overlay evidence

## Windows x64 workbench

On 2026-12-12 the unpacked application ran twice against an isolated profile. The production
renderer offered two first-run choices, kept the offline choice across a process restart and
opened the provider's add menu. The [native checks](native-checks.md) also exercised the development
mock, local play after restart, 937 registered games, opt-in views, keyboard navigation, release
review and both game families. A blocked loader became available when its game provider was enabled.
The separate author exercise used only the public kit and two local profiles. Required ranges,
an absent optional integration, rollback and a reviewed add-on list change survived reopening.
The library check reproduced two editing failures. A second writer could invalidate a collection
draft before confirmation, and a folder import could lose the selected collection. After correction,
retrying the old draft could not overwrite the new name. A single selection from a two-game scan
appeared in the chosen collection after restart. Restoring a novel while browsing Minecraft led back
to its focused card in All games. The test did not install Windows shortcuts, publish a release or
exchange files between physical PCs.

GitHub topic search returned an empty public result. A live unrelated release was rejected before
any asset download. Successful public package installation still requires a published extension.

## Overlay catalogue

The packaged Electron application used an HTTPS catalogue fixture to install and update a declarative panel.
A changed artifact with the published size and a different digest was rejected. The running session kept its
existing panel until retry succeeded. Disabling, re-enabling and uninstalling then updated the same session.

The packaged Launcher installed nine panels from an isolated HTTPS catalogue. The active session sent all
eight displayed panels in a frame above 16 KiB. Extensions marked the ninth and promoted it into the same
session when the first was disabled. An older sidecar received the fitting panels within 16 KiB. The production
Rust decoder accepted the captured current-sidecar frames, including a panel with repaired Unicode text. The
bundled React view rendered all eight from each frame and preserved keyboard focus across the update in both themes.

The packaged Linux Launcher started a fixture game and attached a controlled Overlay sidecar while an HTTPS
extension download was held open. The first frame contained the previously installed panel. Completing the
download sent the new panel with the same session ID and game PID. Further launches used the built-in destinations
with a malformed ledger and displayed the valid panel when a sibling record was malformed. A core test also
committed an edit during the startup ledger read and verified that the first published session included that edit.

The packaged Linux Launcher reviewed an open-source game with separate Linux and Windows builds in compact dark
and desktop-width light layouts. It opened the exact source commit through the system browser port. It refused
a release with the wrong architecture and a same-size changed download before publishing an instance.
The verified Linux build started a fixture process and wrote a save. After the executable was damaged, Logs led
to Repair game. Damaged repair data left the instance record, save and player settings intact. A valid repair
resumed the save in the same instance. After a cold start with the catalogue and artifact origin unavailable,
the verified local copy recovered the executable without a provider request. The next process resumed the same
save and reported exit code 0. The windowless Host fixture also checked recovery from an interrupted repair
staging folder.
[Host CLI fixture](../../apps/launcher/src/main/automation-open-source-release.test.ts)

The packaged Launcher also used the real Kernel HTTP routes against a migrated, isolated PostgreSQL database.
The Kernel denied anonymous and unauthorized publication and replayed an authorized publish idempotently.
The Launcher installed the published panel, refused a same-size artifact with a different digest and updated
the running session after a successful retry. When the curator withdrew both releases, the panel disappeared
from discovery and fresh installation failed. The existing session kept its installed panel. Native route
tests also covered conflicting idempotency payloads, unauthorized withdrawal, withdrawn dependencies and
pagination. [Native catalogue tests](../../services/kernel/test/launcher/distribution.test.ts)

The windowless Linux Host used the mounted Kernel catalogue on migrated PostgreSQL to install and
switch between two reviewed Fabric release pairs. Each pair contained the official Fabric API JAR
for Minecraft 1.21.1 and an exact dependent fixture mod.
A same-size update with the wrong digest left both installed JARs and the local save intact.
A valid retry updated both releases, and selecting the earlier pair restored the original bytes.
The Host rejected a stale review and repair when the catalogue withdrew the required release.
The built Linux Mods page used a replay of the catalogue to show the exact withdrawn release on the repair row
and kept the dependent mod in the installed list. A licensed Minecraft world launch with these
curated releases remains open.
[Fabric API 0.116.1](https://maven.fabricmc.net/net/fabricmc/fabric-api/fabric-api/0.116.1%2B1.21.1/) ·
[Fabric API 0.116.2](https://maven.fabricmc.net/net/fabricmc/fabric-api/fabric-api/0.116.2%2B1.21.1/)

The packaged Launcher kept two Minecraft preparations visible from Extensions and after reloading its
window. Cancelling the queued preparation left the active download running. Cancelling and retrying that
download completed installation and enabled Play for its instance. The check used a compact dark window
and a desktop-width light window.

While a controlled Java game was running in the packaged Linux Launcher, an install and a repair for
other instances entered the preparation queue. Cancelling the install left the same session and repair
active. Reloading Launcher kept the repair visible and the damaged client stayed untouched until the game
exited normally. The original repair attempt then restored the official Vanilla 26.3 client digest, and
the Java fixture's final save appeared in its automatic backup history.

The packaged Launcher prepared official Vanilla 1.21.1 on Linux. An obstructed asset directory reported an
asset failure and offered retry. The progress count covered 3,890 distinct assets and remained visible after
a window reload. Cancelling after a completed batch and retrying preserved the client JAR and the digests
and modification times of the sampled cached assets. The final verification enabled Play. Both layouts
displayed the shared progress bar.

The packaged Electron archive ran with Microsoft, Xbox and Minecraft fixture responses on Linux.
The account panel recovered the same device code after a window reload. Approval while the player was
on the Settings tab updated its account selector automatically. A denial remained visible after leaving
the page. Cancelling stopped the pending polls and the next reconnect kept the existing profile. These
checks passed at compact dark and desktop-width light sizes.

In a Linux network namespace with only loopback, packaged Launcher reused a cached entitlement-checked
fixture profile after two complete desktop restarts. It started a Java fixture through the Minecraft launch
path with 5,149 indexed assets, made no provider requests after sign-in, and backed up the fixture's world
after each exit. Corrupting an asset without changing its size stopped Play before the game process started
and opened installation repair from the launch log. Restoring the valid asset allowed an offline launch and
preserved the earlier world bytes and backups.
The account provider and protected storage used isolated test fixtures.

The packaged Launcher used a controlled Overlay process and a running local fixture game on Linux. The
shortcut remained hidden on registration failure after a renderer reload. Two consecutive crashes reached
the retry control, and restarting a ready Overlay retired the previous child before sending the same session
to its replacement. The game PID stayed live. Both themes passed. Under Wine, the cross-built Win32 host
reported a shortcut reserved by another Win32 process. After release, it passed registration and reached
WebView2 initialization. The Wine environment had no working WebView2 runtime.

The NSIS-installed Overlay from `1707758584c` reported `webview2-unavailable` before Microsoft WebView2 was
available in its Wine prefix. With Microsoft's official x64 Fixed Version 158.0.4370.33 supplied in the
same prefix, the browser started and wrote a crash dump before Overlay sent a ready frame. Using a separate
browser data directory did not reach ready. In the installed Host's game path, startup failure left the
Win32 fixture playing with the same session ID and PID. The CLI retried and disabled Overlay,
re-enabled it with Ctrl+Shift+F9, and stopped the game. Quitting released the profile and retained the
alternate shortcut. The live WebView2 panel and its focus and input behavior still require native Windows evidence.
[Microsoft WebView2 runtime distribution](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)

The installed Windows Host under Wine reported `webview2` with no runtime and `webview2-startup` when
the loader detected Microsoft's Fixed Version 158.0.4370.33 and initialization failed. The retry kept the
same Win32 fixture process in each case. Playwright in packaged Linux Electron exercised the two responses.
The unavailable state opened the official download on request. The detected state kept Retry Overlay
across a window reload, and a ready reply restored the controls for the same game. The diagnostic
and action layouts were checked at compact dark and desktop light sizes.
[WebView2 loader version query](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/webview2-idl#getavailablecorewebview2browserversionstring)

The Windows-target tests ran under Wine and distinguished a browser or main-renderer exit from failures
that WebView2 can recover. The rebuilt Windows installer contained the matching sidecar and loader.
In Linux Electron, its application archive reattached a controlled sidecar once after an exit, exposed
manual retry after a second exit, and bound every replacement to the same live game. The packaged native
fixture now stops the browser in its isolated Overlay profile and checks focus, click delivery, and
replacement. This WebView2 crash and recovery has not been exercised on native Windows.

The standalone Linux Host, Linux Electron and Windows x64 Host under Wine replaced an exited fixture
sidecar while a descendant still held its pipes. Each kept the game PID and session, reported the
fixture's WebView2 startup failure, accepted a manual restart and released the profile with all four
fixture descendants alive. Native WebView2 pipe inheritance and shutdown have yet to be checked.

The packaged Launcher also kept the shortcut hidden after the WebView ready frame, after an attachment reply
for a different session and across a renderer reload. An attachment rejection offered Retry Overlay. A successful
retry restored the shortcut for the same running game in compact dark and desktop-width light layouts.

Under Wine, the packaged Overlay with its loader reported a hotkey conflict while another Win32 process
held the shortcut. After release, the same binary reported a separate typed WebView2 startup failure.
The packaged Linux Launcher exercised that frame with a controlled sidecar. The failure persisted across a
window reload, and the download button opened only the fixed Microsoft page when activated. A manual retry
after the fixture became available restored the shortcut on the same game process. The compact dark and
desktop-width light layouts wrapped the recovery controls within the sidebar.

The packaged Launcher selected F10 when the default and F9 were reserved by its sidecar fixture, kept the
same game process, and selected F10 again after a full Launcher restart. Switching back to the default
reused the running game. A preference write failure left the previous shortcut and sidecar state in place.
Under Wine, the packaged Win32 binary independently reported a conflict for the reserved default and F9,
and each available alternate reached WebView2 initialization. The bundled HUD displayed the selected preset
from its native view event in a browser fixture.
The Windows qualification runner reserves the default shortcut in its controlled fixture, requires the packaged
Launcher to report the conflict, and opens Overlay with the saved alternate on the same game. It releases the
reservation and verifies the original shortcut again. The evidence gate requires this observation for the candidate.
The Win32 fixture reserved and released the default when its pipe closed under Wine. PowerShell checks verified
alternate key dispatch, window restoration after a failed selection, and rejection of a report without the observation.

Linux desktop qualification used The Question 7.0 from the official Ren'Py 8.5.3 SDK. The installed sample
exercised readable metadata, compiled engine detection and an unknown working folder. Through the packaged
application archive on Linux, a player launched the game, wrote two save slots, restored the selected save
root and loaded the restored slot in the game. The other root kept its newer slot. A separate run exercised
the real Linux file and folder choosers. The reference source is pinned in the [clone index](../../.reference/INDEX.md).
[Ren'Py 8.5.3 release](https://www.renpy.org/release/8.5.3)

The NSIS-installed Windows x64 Host under Wine discovered The Question 7.0 built for Windows from the
same SDK and 99 fixture installations. Piped JSON through a Windows command pipe imported the reviewed
batch and returned the same 100 instance IDs on replay. The Host read The Question's title and version,
queried a local catalogue fixture on request, and kept the confirmed Subject association.
The Windows game wrote real save slots to AppData and its game-local folder. The Host backed up both
roots on exit. A reviewed restore recovered the damaged slot in AppData byte for byte and kept the
newer game-local slot. With the matching local copy moved outside the save folder, the game loaded the
restored slot and displayed the same scene. The original instance ID and Subject association survived.
Native Windows and live REZICS CLI or MCP interoperability remain unverified by this run.

In a separate copy of the Linux release, the packaged Launcher read The Question's title and version from
the original build manifest after the game's `.rpy` sources were removed. The title and version appeared
in Import and Overview. Searching the detected title sent one filtered lookup to a local HTTP fixture
after the player requested it. The selected Subject and explicit save folder survived reload. The game
opened its native window and the Launcher created a local save snapshot on exit.

The packaged Linux Launcher also started The Question with two ancestor folders named `Ren'Py Data`. The
previous package omitted the profile in the nearer folder from its automatic backup. The update previewed
that path before launch and backed up the slot written there by the game. A second run inherited
`RENPY_PATH_TO_SAVES` while both ancestor folders existed and used the override for preview and backup.
In both runs the player linked the detected title through a catalogue fixture and restored only the
external profile. The restored slot matched the original bytes and the newer game-local slot was preserved.

Two more packaged Linux runs moved The Question's content into an executable-named folder and into `data`.
The old package used a decoy title and save folder in the conventional layout. The update read the actual
title and game save folder in both layouts, even when the player selected a separate working folder. The
player linked the detected title through the catalogue fixture and restored the original game-local slot.
The newer external slot and the decoy files were preserved. Core coverage also restores the same game-local
backup after the content folder changes and rejects a preview of the earlier folder.

The official KiriKiri Z 1.4.0r2 runtime wrote saves for a loose KAG test project under Wine, using the
game-local path configured in the executable's `.cf` file. The packaged Launcher on Linux detected the
project's Japanese title and save directory, requested the title from a catalogue fixture after explicit
search, and stored the selected Subject. The player backed up the saves and restored the original bytes
after removing the save directory. Core tests also cover legacy CP932 titles, standard XP3 headers and
the earlier `game/saves` snapshot root.
[KiriKiri Z 1.4.0r2 release](https://github.com/krkrz/krkrz/releases/tag/1.4.0r2)

The same runtime under Wine loaded a KAG test project from an XP3 appended to the Windows executable
and wrote two save files. The compiled Linux Host discovered and registered 100 copies of that packed
layout without a window. A repeated import kept the same installations. The Host read the Japanese
title and game-local save folder, then restored both engine-written files byte for byte. Core coverage
also checks standalone XP3 archives, a companion archive and fallback when packed metadata is protected
or malformed. Native Windows testing of the packed layout remains open.

The packaged Linux Launcher opened a portable backup with two save folders from the KAG test installation.
The player restored the KiriKiri files to a chosen folder and left the second folder in the backup.
Replacing the chosen folder at the same path invalidated the preview. After another review, the restore
copied the original save bytes and put the displaced files in a recovery checkpoint. The player restored
that checkpoint to a directory discovered from the executable's `.cf` file. Editing the `.cf` after preview
required another review. The source backup and the receiving installation's other saves kept their bytes.
A separate packaged run prompted before restoring a newer Minecraft world to an older instance and preserved
the other world in that instance.

The packaged Launcher also recovered the same The Question installation after its folder was moved. The player
opened Settings from the failed launch report, used the picker for the replacement executable and saw the
Ren'Py version in Overview. REZICS search used a fixture response and the selected Subject opened its canonical URL.
The instance ID and save history survived the move. The sample relaunched and loaded a save made before the move.

With a separate local Kernel and its PostgreSQL and OpenSearch services, the packaged Launcher exercised a real
`index_not_ready` search response and the picker retry. The player entered the canonical Subject ID, saved the link
and reopened Settings. The displayed title came from the native public Subject read. An injected read outage
still allowed local settings to be saved. Retrying restored the title with the same Subject ID and local save.
The outgoing requests carried the search title, languages, type filter and limit or the canonical Subject ID.
The successful search result and same-title exclusion passed with recorded responses.

The packaged Launcher detected The Question's local Ren'Py title and sent no title search during inspection.
Activating Search detected title with the keyboard sent one filtered lookup and focused the shared picker.
Typing the same title also worked. Selecting the result, reopening settings and retrying a catalogue outage
retained the Subject ID and the local save. Clearing the saved link and reopening Settings let the player use
the detected title again and save the same Subject. These checks used a recorded catalogue response.
The packaged Launcher also kept the canonical link and local save when the player cleared a different search
title and saved a local name change. Explicit removal and relinking worked in the same journey.

With The Question and a local HTTP fixture, clearing the query, replacing it, leaving Settings and reloading
the window each closed the outstanding request at the server. The packaged client accepted the next result
and kept the existing Subject ID and local save in both themes.

With an isolated Kernel backed by PostgreSQL and OpenSearch, the packaged Launcher imported the same Ren’Py
installation using a pasted REZICS Subject link while title search returned HTTP 503. The exact public
read supplied the title for explicit selection. Pasting the same-title book link left the selected VN
unchanged. In Settings, choosing a second VN by its ID and saving persisted the new link and preserved the
local save. The requests reached Kernel with only the exact Subject IDs and no query parameters.

Clean Kernel stacks returned `503 index_not_ready` for both text-only and type-filtered search, while native
public reads by Subject ID succeeded. The repository Search driver reconciled all 4,096 homes and adopted
sealed Source coverage. During activation the prepared result was exhausted and no home had acknowledged
that baseline yet. The publication job did not acquire its fence or publish an active Subject generation
within the 12-minute observation. The public API probe from this host also ended during TLS setup, before
the server returned an HTTP response.

With a catalogue fixture, a packaged Linux Launcher using the `zh-CN` desktop locale displayed a
Traditional Chinese title when the Subject offered English and Traditional Chinese translations. The picker and
the saved link showed the same title. During a simulated catalogue outage, the local name remained editable
and the existing save remained readable.

The packaged Launcher exercised both kinds in the shared import form. The Visual novel contribution detected
The Question 7.0, restored the draft Ren’Py save name after changing the kind, and used the selected save folder
when both were supplied. Its shared Subject picker saved and reopened a localized fixture result. Another visual
novel supplied its save name manually when engine metadata was unavailable. Other local game imported
independently with only the common fields.

The Windows x64 NSIS candidate built on Linux. The installer payload matched the unpacked Launcher,
application archive, Overlay and WebView2 Loader byte for byte. The Overlay and a Win32 fixture also
cross-built on Linux. A Wine run exercised pointer input
in the mapped fixture window, kept the packaged Launcher window unmapped, and stopped at Overlay WebView2
initialization. Native layout, hotkey, focus and input
qualification requires the packaged app on Windows x64 with WebView2. Minecraft Windows qualification also
requires the approved Microsoft public client and a licensed Java account.
[Windows qualification runner](../../apps/overlay/README.md#standalone-window-fixture) ·
[Packaged Launcher and account lanes](../../apps/launcher/README.md#windows-release-qualification)

The packager from `807efeb0727` refused a fresh GNU x64 Overlay with its loader missing and with the upstream
x86 DLL in its place. With the x64 DLL, the NSIS archive contained the matching desktop executable, app
archive, console Host, Overlay and loader. Under Wine, that Host moved the ninth panel into the current
session, skipped a missing VN save folder, and backed up and restored the first save. The Overlay reported
the unavailable WebView2 runtime while the game stayed running. The candidate's evidence check reported the
approved Microsoft application ID and native fixture and licensed runs as outstanding. The static-loader
branch was checked with a PE fixture. An MSVC package and native Windows WebView2 remain unverified.
The normal Overlay build from `c155f90be58` cross-built GNU x64 into a target directory with spaces and staged
the exact loader reported by Cargo. A cached build restored an absent DLL and replaced a stale copy without
rebuilding the executable. The Linux host build produced no loader and all ten Rust tests passed. The fresh
NSIS candidate contained the pair directly from the Overlay build. The packaged Host replay passed under Wine.
The native Windows build path and the licensed Minecraft runs remain unverified.

The earlier NSIS setup reported Launcher running in an empty Wine prefix. Wine's PowerShell stub returned
success without running the probe command. The updated setup uses CIM when PowerShell returns the expected
output. The fallback finds the desktop and terminal Host by their complete executable names and asks the
user to close them. A silent run cancels while either process is active. Under Wine, setup installed
beside a similarly named fixture and the installed console Host answered commands with its packaged
resources. Setup refused to replace the package while the exact desktop fixture or the serving Host was
open. The serving Host accepted commands and quit normally. Retrying setup preserved its profile.
Native Windows setup and WebView2 remain unverified.
[electron-builder process check](https://github.com/electron-userland/electron-builder/blob/e2a8604535bdc626bd068ddf5b6afb67bed45725/packages/app-builder-lib/templates/nsis/include/allowOnlyOneInstallerInstance.nsh)

Using the Windows candidate's application archive in a packaged Linux Electron process, the sign-in request
used the packaged client ID with and without a conflicting environment value. Missing and blank client files
reported configuration before any request. The test intercepted the device endpoint locally. The evidence parser
rejected synthetic passing reports for an unconfigured candidate and for a changed client file.

Under Wine, the Win32 placement and visibility routines kept a pinned HUD hidden over another window of the
same process. An injected key sequence produced the registered Win32 hotkey message over that sibling window.
The native target check kept the HUD suspended and left the sibling in the foreground. The hotkey check discarded
the saved foreground handle after focus changed, and a fresh hotkey on the original game window was
admitted. The HUD returned at the moved game bounds and after the game was restored from minimize. The
game kept foreground focus and won the pointer hit test in both cases. The interactive state stayed closed
after focus loss. These checks used native windows without a WebView. The Windows fixture includes the sibling
window check with WebView2 and records it alongside pointer delivery to the game.

The cross-built Win32 probe received top-level deactivation under Wine after a child control held keyboard
focus. It hid the Overlay and the new foreground window retained focus. A bundled renderer check replaced an
opening without rendering an intermediate hidden view. Both themes moved focus back to the title, preserved focus
within live panel updates, and sent the new opening ID with Escape, Return to game, pin and destination commands.

Under Wine, the Win32 probe rejected the fixture's actual MessageBox as an Overlay target while it owned
foreground and its game window was disabled. Dismissing it restored the game window and its shortcut target.
The probe also checked a borderless game, an enabled owner of a modeless window, and the pinned HUD state
before and after the modal prompt. These checks exercised native window selection and visibility without
WebView2. The Windows qualification report now requires the real WebView2 journey in hidden and pinned modes.

At 100% and 150% scale under Wine, an ordinary game window and a mirrored, DPI-unaware sibling each moved
and resized while the cross-built Win32 probe followed the client bounds. The registered hotkey and keyboard
input reached the probe. With the game in the foreground, both fixture windows received pointer clicks through
the pinned window. The probe restored game foreground through the fixture to check click-through. Automatic
focus return through WebView2 and a move between displays at different scales have separate native fixture checks.

Under Wine, the Win32 fixture switched the foreground game from windowed to topmost borderless mode at the
same client bounds. The previous placement routine left the HUD behind the game. At 100% and 150% scale,
the updated routine kept the HUD above the game through both mode changes and left the game in the foreground.
Hit testing still reached the game, and a separate topmost utility above the HUD kept its place. The native
WebView2 qualification requires a click through the borderless HUD and repinning from its interactive panel.
