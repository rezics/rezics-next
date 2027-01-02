# REZICS Overlay

The Windows x64 host draws a separate transparent window over the active game client area. It uses WebView2 for its
bundled React UI. Ctrl+Shift+Space opens the panel by default. Escape or **Return to game** hides it and returns focus to the
game. **Pin compact view** switches to a click-through HUD. The hotkey reopens the interactive view from the HUD.
Switching away or minimizing the game suspends the pinned HUD until the same window returns to the foreground.
The hotkey leaves a suspended HUD on its original window even when another window of the game process has focus.
When the game opens a modal prompt, the hotkey leaves the prompt in control and the HUD waits for the game to return.
The host drops a queued hotkey when the foreground window changes before the host handles it.
The interactive panel closes when its top-level window loses activation, including when a WebView control held focus.
Keyboard focus starts at the game title on every opening. Commands from a superseded opening are discarded.
Closing the tracked window clears the pin.
The host tracks the Win32 client rectangle in screen coordinates, including for mirrored windows and games that
Windows scales on their behalf.
If WebView2 loses its main renderer or browser process, Overlay closes and returns focus to the game when
it still owns the foreground. Launcher restarts Overlay once for the current session.

## Controller input

The optional `--controller` argument accepts `south`, `east`, `south-large` or `east-large`.
Without this local opt-in the host does no controller polling. While attached it checks the
foreground window before reading the first available XInput slot. A neutral frame arms a
held View + Menu chord. Opening uses the same window and process checks as the keyboard shortcut.
Only named navigation events reach the current interactive panel. The game can still receive
the buttons. No input hooks, device IDs or raw input recordings are used. See
[Windows qualification](../library/windows-qualification.md) for hardware evidence.

## Keyboard navigation and return

The [panel](ui/main.tsx) wraps plain Tab and Shift+Tab at its ends. From the title, Tab reaches **Return to game**
and Shift+Tab reaches the last available control. Include the scroll region even when all the notes are read-only.
On Windows, reverse tabbing from the title could otherwise leave WebView2 focused on the document with no visible
selection. Leave modified shortcuts, composition and focus outside the panel alone.

[Launcher](../../packages/launcher-core/src/index.ts) can remove an Atlas link or refresh extension panels
within one opening. Keep focus on an unchanged choice. A [different Atlas selection](../../docs/capabilities/launcher/atlas.md#when-the-selected-revision-changes)
replaces the focused choice even when both maps show the same revision. An extension button
that switches destinations also loses its old identity. If the focused choice disappears or changes,
return to the title and explain how to choose again in the existing hint area. Moving straight to another
button could make Enter open an unintended link.
Only recover a lost selection while the document still has focus. A click on empty space or a window switch
isn't a request to focus a control. See [W3C guidance on persistent focus](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/#discernibleandpredictablekeyboardfocus).

The [Windows host](src/windows.rs) owns return to the exact game window. It checks foreground ownership,
process membership and usable client bounds before requesting focus. A sibling window can belong to that same
process. Choosing by PID alone could activate the wrong one. Windows can [deny a foreground request](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setforegroundwindow).
There is no forced activation, game injection or pause guarantee. Missing sessions and unavailable shortcuts
leave the panel hidden. [Player guide](../../docs/products/applications/overlay.md)

After a permitted link request hides the panel, Launcher owns
[recovery for the current game](../../docs/research/product-visits/guiderecovery.md).
A failed browser handoff leaves the shortcut and attachment alone. The desktop
reports the destination name beside the current choices. Keep raw browser errors
and addresses out of this feedback.

### Reference decisions

Both overlay shells are closed source. These official samples and public SDKs show the integration boundary.
They don't establish how either shell restores focus internally.

- [Xbox Game Bar click-through guidance](https://learn.microsoft.com/en-us/xbox/game-bar/guide/click-through)
  recommends hiding controls that can't receive input. Microsoft's
  [Widget1.xaml.cs](https://github.com/microsoft/XboxGameBarSamples/blob/bd53d41dce2590727bd393cbafe9425a7e0cb3ae/Samples/WidgetAdvSampleCS/Widget1.xaml.cs#L51-L58)
  observes pin and display changes separately, and
  [App.xaml.cs](https://github.com/microsoft/XboxGameBarSamples/blob/bd53d41dce2590727bd393cbafe9425a7e0cb3ae/Samples/WidgetSampleCS/App.xaml.cs#L50-L97)
  creates the widget only on launch. Keep one WebView, give each interaction a fresh focus start and render only
  the title and shortcut when pinned.
- [Steam Support](https://help.steampowered.com/en/faqs/view/3978-072C-18DF-FBF9) documents a configurable
  shortcut in supported games. [Steamworks](https://partner.steamgames.com/doc/features/overlay) separates
  availability from activation. Valve's Source SDK
  [econ_sample_rootui.cpp](https://github.com/ValveSoftware/source-sdk-2013/blob/20709ee115380dea9bdab5da70243262d25ae1dd/src/game/client/econ/econ_sample_rootui.cpp#L384-L397)
  checks Steam utilities and overlay availability separately before opening the store.
  [isteamfriends.h](https://github.com/ValveSoftware/source-sdk-2013/blob/20709ee115380dea9bdab5da70243262d25ae1dd/src/public/steam/isteamfriends.h#L513-L522)
  describes activation callbacks. Here Launcher owns availability and recovery. A registered hotkey alone
  gives Overlay no right to take input from another window.

## Tracking games started by another program

The [desktop choice](../../docs/capabilities/launcher/local-game.md#when-another-program-starts-the-game) can launch
a separate invocation of this executable with `--track-game`. This observer runs independently of the
hotkey, WebView and Overlay preferences. Main supplies the reviewed executable, working directory,
argument array and random session UUID over a private input pipe. The observer creates an exclusive
session-local [Windows Job Object](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects)
and joins it before spawning the game. Ordinary children inherit membership. The observer sets no
breakaway or termination flags and gives the game private null streams.

The observer reports `started` once the starting program belongs to the job. After that program exits,
[accounting queries](https://learn.microsoft.com/en-us/windows/win32/api/jobapi2/nf-jobapi2-queryinformationjobobject)
check the active count every 250 ms while descendants remain. Only the observer stays permanently.
A successful `drained` result requires a child still active after the starter and the count later
returning to one. An immediate return to one needs player confirmation. A job creation refusal
before launch allows a manual launch. Unknown outcomes never trigger a replay.

A native session frame with `gameJob: true` identifies the observer by PID and start time. Overlay
opens the corresponding job for query only, checks the pinned observer's membership and checks
[window owner membership](https://learn.microsoft.com/en-us/windows/win32/api/jobapi/nf-jobapi-isprocessinjob)
on the exact foreground or pinned window. It never searches the process list. A closed observer
invalidates the session. Manual confirmation without an attached process has no Overlay session.
The [Windows fixture](tests/game_job.rs) runs a short-lived starter, a longer-lived child and an
unrelated process. Qualify focus and hotkeys separately on a Windows x64 desktop.

## Build and check

Build on Windows x64 with Rust, Bun and the WebView2 runtime. The Bun build creates the embedded assets before Cargo
compiles the host. Launcher starts the executable with piped standard streams.

```sh
bun run --cwd apps/overlay build
bun run --cwd apps/overlay check
```

The native Windows output is `apps/overlay/target/release/rezics-overlay.exe`. The build stages the x64
`WebView2Loader.dll` beside the executable from the selected Cargo build. Library packaging includes the DLL
when the executable imports it. Protocol and visibility tests run on the ordinary Rust host.

On a machine with the Rust GNU Windows target and linker, build the Windows distributable files together.
Use the resulting `target/x86_64-pc-windows-gnu/release/rezics-overlay.exe` as the Library packaging override.

```sh
bun run --cwd apps/overlay build --target x86_64-pc-windows-gnu
```

## Standalone window fixture

Run the [Windows qualification fixture](tools/qualify-windows.ps1) in an unlocked Windows x64 desktop
with WebView2. Use 64-bit Windows PowerShell and an x64 developer shell with `cl.exe` or MinGW
`gcc.exe`. Pass `-Fixture` to reuse an executable built from the current [fixture source](tools/window-fixture.c). Keep the
test windows unobstructed and leave desktop input to the script while it exercises them.

```powershell
powershell.exe -NoProfile -File apps/overlay/tools/qualify-windows.ps1 -Mode Overlay -Overlay apps/overlay/target/release/rezics-overlay.exe
```

The script sends the same v1 session frame as Launcher and records the WebView's ready reply, the attachment
confirmation, exact game client bounds, Ctrl+Shift+Space, Tab, Escape, Return to game, a destination reply and
click-through HUD.
It also reverses from the title to the guide, verifies that the guide keeps focus through a large update,
then withdraws it and checks that focus returns to the title and Tab reaches **Return to game**.
It also checks that the HUD resumes over the same moved or restored game with game focus and click-through input,
while the interactive panel stays closed until the hotkey. The hotkey must leave both an unrelated process and
another window of the game process alone while the HUD is suspended. A game-owned native modal prompt keeps
focus in both hidden and pinned modes. Dismissing the prompt allows the HUD to resume over the original game.
The fixture switches the foreground game to a topmost borderless window at the same client bounds, then back
to windowed mode. The runner checks Overlay's stacking order, game focus, pointer delivery and repinning.
The second game window uses right-to-left layout and Windows-managed DPI scaling. After dismissing the previous
interactive panel, the runner opens Overlay over this window and checks its client bounds, Escape and pointer input.
With multiple displays, the runner moves the main game between displays during an interactive opening and checks
placement, DPI and focus. It records `mixed-dpi-bounds` when the game crosses between different display scales.
Further checks cover a stale timestamp
for the controlled PID, a session update with eight large panels, and game and pipe closure. Each run writes artifact digests,
passed observations and process diagnostics under
`.temp/windows-qualification`. Run the [packaged Library fixture](../library/README.md#windows-release-qualification)
against the sidecar shipped beside its application archive as well.
The packaged fixture stops the WebView2 browser for its isolated Overlay profile while the panel is open.
It checks that the original game gets focus back and that the Launcher opens a replacement Overlay for
the same running game.
The same command's [Evidence mode](../library/README.md#windows-release-qualification) checks that both
fixture reports and the licensed Minecraft record match that candidate's packaged files.

Start a local test window with a visible client area, note the process ID of the window itself and run
`rezics-overlay.exe --fixture <pid>`. Add `--shortcut ctrl-shift-f9` or `--shortcut ctrl-shift-f10` to test a preset.
Focus the fixture and press the hotkey. Verify keyboard navigation, Escape,
the compact HUD, repositioning across monitors, and hiding when switching to another application. Closing the
fixture exits the host. Launcher integration uses the same native host and a live session supplied by the pipe.

The launcher pipe is newline-delimited UTF-8 JSON. Actions, status replies and WebView commands are limited to
16 KiB. The host sends `ready` with its registered shortcut and 32 KiB session frame limit when the WebView is
running. Launcher then sends a session snapshot with up to eight enabled panels. Launcher replaces unpaired UTF-16 code units in
display text before encoding the snapshot. It sends the whole snapshot only after confirming the selected shortcut
and the 32 KiB limit. The host holds a Windows process handle and checks
its creation time against the reported start time before replying with `session-status` containing the session ID
and an `attached` boolean. Only confirmation for the current session makes the shortcut available. The WebView
receives the session title, permitted destinations and declarative panels. The host validates actions against the
active session and writes destination IDs to Launcher. Atlas requests also include the session's current
selection number. Launcher resolves approved browser URLs.
[Process creation time](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getprocesstimes)

The host registers the selected shortcut before starting WebView2. It reports a registration failure on the
Launcher pipe and exits. To check recovery on Windows, reserve Ctrl+Shift+Space in another app, then launch
the fixture game through Launcher. Select Ctrl+Shift+F9 from the active game panel while the original shortcut
is still reserved. Check that the selected shortcut opens Overlay over the same game process. Release the
original shortcut and select it again to test switching back. Restart REZICS Library and check that the preference
is retained for the next game session.

If the WebView2 builder reports a runtime startup error, the host sends `webview2-unavailable` before exiting.
When the loader can read an available runtime version, the frame includes `runtimeDetected: true`.
Launcher offers a retry for both failures. It offers Microsoft's download when the frame has no runtime
confirmation.
[Microsoft WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)
