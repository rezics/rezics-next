# Launcher and Overlay

[Launcher](../../products/applications/launcher.md) is the installation and execution module in
[REZICS Library](../../products/applications/library.md). Use its [workspaces](workspaces.md) to run games and desktop tools.
Start in Games for [visual novels](#visual-novels) and [Minecraft Java](#minecraft-maturity), switch to Work
for [installed tools and ComfyUI workflows](creative-tools.md), or put both in your own workspace.
The [workbench](workbench.md) keeps each application's launch and management capabilities intact.
An unfamiliar game can gain support through the [extension marketplace](marketplace.md).
[Delivery stages](workbench.md#delivery-stages) · [Extension SDK](extension-sdk.md) ·
[GitHub Releases](github-releases.md) · [Native sync](cloud-sync.md) ·
[External games and player services](player-services.md)

**Language** in Settings, Task Hub and the welcome screen selects English, Simplified Chinese or Traditional
Chinese for game installation, storage and transfer decisions. An explicit choice applies on this computer.
**Follow app or system** uses the shared interface locale, then the system language. Chinese script subtags
take precedence over region. Taiwan, Hong Kong and Macao use Traditional Chinese by default. Other Chinese
regions default to Simplified Chinese. Other languages fall back to English. Changing language preserves
the reviewed release, game identity and saved bytes. Publisher text, unknown diagnostics, filenames and
personal workspace names retain their original wording. Some other desktop and extension screens use English.

The desktop target is Windows x64. Overlay is a separately startable Rust host with a bundled React panel
for windowed and borderless games.

Use [Servers](game-servers.md) to browse saved addresses, recent launches, the REZICS index
and extension lists. Players can copy a destination or join with a prepared Minecraft Java installation.

Launcher can export completed process periods for [REZICS Footprints](../library/footprint.md#local-game-capture).

Use [Steam import](library-import.md) to bring an existing installation into Launcher.
To start an installation from Steam, [review a shortcut](steam-shortcuts.md) for one Steam account.
For a Windows Unity game, [create or import a Thunderstore profile](thunderstore.md) in
**Mod profiles**. [Collect missing ZIPs](manual-mods.md), review the exact dependencies and
choose the BepInEx setup for Play. Switch to the original game from the same panel.
Extension authors can [supply a WebAssembly command or loader](extension-sdk.md#webassembly-providers)
and [inspect local diagnostics](extension-trust.md#extension-activity).

## Desktop ownership

[REZICS Library](../../../apps/library/README.md) owns Electron Main, preload actions and the React desktop interface.
The [resource model](../../architecture/library.md) keeps shared definitions independent of installations.
[Launcher contract](../../../packages/launcher-contract/README.md) defines the shared command, instance, plugin
and Overlay vocabulary. [Overlay](../../../apps/overlay/README.md) owns the native sidecar and its bundled panel.
[Launcher core](../../../packages/launcher-core/README.md) owns local files, session identity and game adapters. Minecraft
downloads game and runtime assets through XMCL, with an [optional mirror](minecraft.md#use-bmclapi-for-minecraft-downloads)
for files with published checksums. It signs in through the REZICS Microsoft public application. Minecraft entitlement and profile checks precede launch. The instance owns its worlds and mods.
Electron and the [headless command](../../../apps/library/host.md) compose the same
host and acquire one write lock for the local library. Headless callers can inspect or import a batch of visual
novels, use explicit Subject IDs, and call the same typed core operations and Overlay controls from a module.
A running desktop or terminal host accepts the local library and VN automation commands on loopback.
Its private profile descriptor and per-connection challenge authenticate both peers. The host serializes
automation imports, publishes successful installation changes to the desktop, and drains accepted operations
before releasing ownership. Local script execution uses an exclusive host.
The command-line entry accepts a JSON file or one piped JSON value for automation commands with a JSON
argument. The explicit `-` argument reads up to 16 MiB of UTF-8 input before opening the profile. Relative
paths resolve from the command's working folder for piped requests and from the JSON file for file input.
The command manifest identifies which commands accept piped JSON. `read-library` keeps its query in a
file and reserves standard input for the REZICS credential. Both input forms use the same profile and
review checks for automation.
[VS Code explicit standard input argument](https://github.com/microsoft/vscode/blob/60385084191c4017b47890036eabef4a92e1b570/src/vs/code/node/cli.ts#L268-L285)
The Windows installer includes `rezics-library-host.exe` as a console executable that can start the same
host without Electron. The desktop and packaged command read the same shipped Microsoft public-client ID.
Folder discovery reuses local engine inspection and reports each directory's candidate executables and
matching existing instances. It continues into nested directories beside a recognized game. It skips only
the content and runtime directories identified by that game, as well as linked directories and the Library
profile. Ren'Py contributes its resolved content directory and bundled `renpy` and `lib` directories. When
the package root contains the scripts, its local `saves` directory is skipped. KiriKiri contributes its
resolved loose content directory and standard `system`, `plugin` and `plugin64` directories. An archive-only
KiriKiri installation can have independent games next to its archive.
[Ren'Py content resolution](https://github.com/renpy/renpy/blob/5444c2dfed103a6300d1cb9f299900a5c6d1adb3/renpy.py#L40-L92) ·
[Ren'Py distribution runtime](https://github.com/renpy/renpy/blob/5444c2dfed103a6300d1cb9f299900a5c6d1adb3/launcher/game/distribute.rpy#L1286-L1287) ·
[KiriKiri plugin locations](https://github.com/krkrz/krkrz/blob/fd5c4baa6a2ef5978db1bd043634351f48667daf/base/win32/PluginImpl.cpp#L540-L551)

The Host reports `platformMatch` for Windows executables on Windows and for scripts with execute permission
on other platforms. A Ren'Py executable or shell script can identify its entry point through a same-stem
Python bootstrap. A KiriKiri executable can supply entry-point evidence through its own embedded XP3 archive.
The Host recommends an executable when there is one eligible candidate or when only one of several eligible
candidates has entry-point evidence. Registered games, scans with errors and equally supported choices
remain for explicit review. All examined candidates remain in the scan.
[Ren'Py distribution filenames](https://github.com/renpy/renpy/blob/5444c2dfed103a6300d1cb9f299900a5c6d1adb3/launcher/game/distribute.rpy#L678-L683) ·
[Ren'Py bootstrap](https://github.com/renpy/renpy/blob/5444c2dfed103a6300d1cb9f299900a5c6d1adb3/renpy.py#L284-L304)

Agents choose entries for the separate import operation. Desktop folder imports
and agent batches use the same Host queue and reuse an existing installation when its executable and working
folder match. If one selected game fails validation, the other selected games can still be registered.
Agents can update the Subject associations of existing visual novels in a batch. Each change checks the
expected Subject ID under the instance lock. A conflict returns the current instance and a retry with
the desired association already in place succeeds without writing. The local change keeps save history.
An agent can submit up to 100 ordered queries with `search-vn-batch`. Each query accepts the same title,
Subject ID or canonical REZICS URL as `search-vn`. Each successful row includes up to eight matches and
the next cursor or `null`. [Send the original query with its cursor](../../../apps/library/games.md) to
continue even after an empty page. Results keep the input index and report row errors separately.
Equal trimmed queries with the same cursor share one lookup, up to four distinct lookups
run concurrently per batch, and interruption cancels the in-flight lookups. The batch sends query
text or a Subject ID and any continuation through the shared public Subject client. The agent chooses which results to
apply separately through `link-vn`.
For cross-device profiles, saves and reviewed transfers, see [Data and sync](cloud-sync.md).
On first use, choose **Sign in to REZICS** or **Offline mode**. Both open the local Library.
Use [device access](rezics-shelf.md) to select permissions. [Task Hub](tasks.md)
shows work and recovery options on this computer, including interrupted transfers.
The [startup contract](workbench.md#startup-and-identity) separates the remembered choice, network
availability and account authority. The local Subject link joins records on the device. Agents can use authorized
REZICS CLI or MCP operations for online records and pass selected Subject IDs to the Library host for local
work. The host also supports an authorized shelf read directly.
Both [online game shelves](rezics-shelf.md) query `schema:VideoGame`. For Visual novels, the host first
resolves the public `visual-novel` member through `GET /v1/subjects/game-genres` without a credential.
It passes the native genre ID to the full Library query. Kernel applies the disclosed genre while paging.
The shelf route requires `library_entry:list` and `progress_session:list` and the corresponding Kernel
exposure gates. [Kernel shelf authorization](../../../services/kernel/src/library/shelf-admission.ts)
The native page and cursor come from REZICS. The command uses its caller-provided credential in its own process
and joins the installation list from the running host when the profile is open. Only the installation list
request crosses the automation connection. Installed is applied locally. A page with no matching installs can
still have a continuation. If the profile cannot supply its installation list, the unfiltered read keeps the
authorized entries and cursor and marks the installation annotations unavailable. The Installed filter requires
the installation list and reports `installations-unavailable` when it cannot read it.
The **Video games** shelf can retry `semantic_not_ready` in basic view, retaining IDs, cursor and local matches.
The **Visual novels** shelf needs the current genre and `view=FULL`. Missing classification data
returns `unavailable`. An empty page with a cursor still has a next page.
REZICS Library reads the Microsoft public-client ID packaged with the candidate. Development builds
can take the ID from the environment. Windows qualification binds the packaged client file to the other
candidate artifacts and requires an approved application for the licensed checks.
In direct play the host can force stop the current game after explicit confirmation. A stop request
is bound to its exact live session and child process. [Child tracking and manual confirmation](local-game.md#when-another-program-starts-the-game)
keep imported games active after the starter closes. Only desktop can opt into these modes and confirm
closure. They reject stop requests from every caller.
Through the desktop or terminal host, the command line can start an installed game, read the live session
and Overlay status, read filtered launch diagnostics, and stop the exact session. Overlay restart and
shortcut changes use that session ID and the same sidecar bridge as desktop.
[Game session commands](../../../apps/library/games.md#start-and-stop-a-game)
**Quit REZICS Library** in the tray offers to wait for a starting or running game. The player can cancel the scheduled quit
from the tray. Once the game closes, Launcher finishes
its launch report, automatic save backup and session recording before quitting. A quit requested while this
work is finishing waits for it directly.
The terminal host accepts `quit-host` through its own authenticated automation connection. It schedules
exit after the current game and its after-exit work, including report, backup and session recording, and
after any accepted Minecraft preparation. While it waits, the agent can inspect or stop that exact
session, inspect or cancel a preparation by attempt ID, and read the library, backups and diagnostics.
Other new operations are rejected while quit is pending. A termination signal delivered to the
terminal host follows the same shutdown path. The host releases the profile after its Overlay sidecar
closes, so a replacement host can register the shortcut.
A Visual Novel uses an imported executable and working directory. Local preview reads literal Ren'Py title,
version and save-directory declarations from the resolved content folder's options file. A standard Ren'Py
package uses its executable's folder and checks the executable name and its space or underscore suffixes,
then `game`, `data`, `launcher/game`, and the package folder. Inspection can use the selected working folder
for a layout without the packaged runtime marker. The bundled `cache/build_info.json` in the content folder
can supply a missing title or version, including for releases that contain only compiled game scripts.
A chosen save folder overrides automatic discovery. Launcher can otherwise check `saves` in the resolved
content folder and the per-game Ren'Py folder using a user-specified or literal save name when available.
The named folder follows the game process's `RENPY_PATH_TO_SAVES`, then the nearest `Ren'Py Data` folder
at or above the executable's folder, and then the platform's default Ren'Py directory. Import and Overview
show the resolved folder when available. A missing save folder can be identified before the game creates it.
For Windows KiriKiri, Launcher recognizes loose KAG projects and standard XP3 archives in `data.xp3`,
a companion `data.exe` or the selected executable. The reader follows the engine's data source
priority. It scans the first 256 KiB beyond the executable sections for an aligned embedded archive.
Loose scripts and small, unprotected XP3 entries can supply a literal `System.title` from
`system/Config.tjs`. A standard archive header can still identify the engine when the scripts are
unavailable. The game-local save root can come from a literal relative KAG save path or an
executable-relative `datapath` in the executable's `.cf` file. The detected directory joins the existing
local backup flow. Use the save-folder picker for other locations.
[KiriKiri startup order](https://github.com/krkrz/krkrz/blob/fd5c4baa6a2ef5978db1bd043634351f48667daf/base/win32/SysInitImpl.cpp#L1088-L1159)
[XP3 reader](https://github.com/krkrz/krkrz/blob/fd5c4baa6a2ef5978db1bd043634351f48667daf/base/XP3Archive.cpp#L226-L521)
[Windows executable section layout](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#section-table-section-headers)
The Overview shows detected information after import. Settings lets the player choose a relocated executable,
change the working or save folder, rename the entry and update its REZICS association. A missing executable links
to Settings from the launch report. The instance keeps its ID and save history. Launcher recovers interrupted
restores against the previous roots before changing the settings, and restore previews use matching root IDs.
The Host CLI reads and edits visual novel settings in batches. Each reviewed edit carries the local settings
revision and keeps the installation ID and its backups. A replay returns unchanged when the desired values
are already saved. A conflicting edit reports the current instance and revision. The desktop refreshes
settings after CLI changes and preserves a draft for review if the saved settings have changed.
[Visual novel settings commands](../../../apps/library/games.md#visual-novel-settings)

[Overlay](../../../apps/overlay) owns Windows window selection, hotkey, focus, bounds and input. There is one active
Launcher game session. The [shared contract](../../../packages/launcher-contract) sends its current snapshot as a
versioned bounded JSON line over Launcher-owned pipes. Launcher requires the registered shortcut and 32 KiB
session limit in the sidecar's `ready` frame. Actions and status replies remain limited to 16 KiB. Only the Launcher resolves REZICS destination IDs to
URLs. Closing the Library window leaves the tray and session active. The active game panel lets the player
choose `Ctrl+Shift+Space`, `Ctrl+Shift+F9` or `Ctrl+Shift+F10`. Launcher saves the choice locally and replaces the
Overlay process for the current game. Extensions and the Host CLI also expose the shortcut and the option to
start Overlay with games before a session begins. Disabling Overlay releases its sidecar and shortcut while
the game continues. Enabling it during play attaches to the current session. The profile keeps both choices
across restarts. New profiles start Overlay by default. Unreadable settings keep it off until the player enables it.
When registration fails, the panel names the attempted shortcut and offers
another choice or a retry. Overlay confirms the registered shortcut and game attachment before reporting ready.
A failed attachment or WebView2 initialization also offers a manual retry while the game continues.
When the WebView2 loader detects a runtime version after an initialization failure, the game panel reports
the startup failure and the Host returns `webview2-startup`. A failure without runtime confirmation can
open Microsoft's runtime download page from the active game panel.
Launcher retries one unexpected exit automatically. If WebView2 loses its main renderer or browser process,
Overlay hides the panel, returns focus to the game when it still owns the foreground, and exits for the same
session retry. GPU and utility process recovery stays with WebView2. Players can restart a ready Overlay from
the active game panel. The Overlay uses local assets and presents only built-in and declarative content.
After the sidecar process exits, Launcher briefly drains its diagnostic frames and closes its pipe endpoints.
A descendant still holding a pipe cannot delay restarting Overlay or releasing the Library profile.
[WebView2 process recovery](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/process-related-events)

## Visual novels

Use **Visual novels** in the [game list](library.md) or open its collection cover. The add menu
accepts an existing installation, a single new title or a folder of games. A user can always pick an
executable manually. [Inspection](visual-novel-engines.md) handles Ren'Py, KiriKiri,
TyranoScript and NScripter layouts. Review the proposed executable and choose a dedicated save folder
when the engine's storage cannot be verified. [Research and engine references](../../research/launcher/visual-novels.md)

- Save local [catalog metadata](visual-novel-catalog.md) or explicitly look up a title on VNDB.
  A REZICS Subject link is separate. Both editions can reference the same work.
- Store a [reading journal](visual-novel-journal.md) per edition. Check off routes, rate a game,
  take private notes or use the current status in a dynamic collection.
- Choose a [launch preset](visual-novel-presets.md) for a patch, working folder or arguments.
  The underlying installation retains its [backups](saves.md), sessions and journal.
- Archive an edition without moving its game files. Restoring the same ID recovers its library references.

## Shared desktop UI

REZICS Library and Overlay consume the shared REZICS design tokens and reusable React controls from
[`@rezics/ui`](../../../packages/ui). The desktop shell owns tray, window and session affordances. The Overlay owns
its transparent composition and input modes. A pinned HUD hides while the game is minimized or in the background
and resumes over the same foreground game window without activating the Overlay. Interactive mode closes when its
top-level window loses activation. A game-owned modal prompt keeps its own focus and suspends a pinned HUD until
the game window returns. The Overlay shortcut cannot open an interactive panel over that prompt.
Placement uses the full client rectangle in screen coordinates. A mirrored window's layout and Windows-managed
scaling leave the Overlay attached to the drawn client area when the game moves or resizes. For a foreground
topmost game, Overlay tracks the stacking order even when the client area stays the same. A pinned HUD stays
above that game and keeps passing pointer input through.
Moving focus within the panel keeps it open. Each opening starts keyboard focus at
the game title, and only commands from that opening can close it, pin it or open a destination. Panel updates within
an opening keep focus on an unchanged choice. A removed link or a [replaced Atlas view](atlas.md#when-the-selected-revision-changes)
returns focus to the title. Both desktop apps build their frontend assets locally from the workspace.
The Windows packager checks the x64 Overlay executable before creating a candidate. It reads the PE import
table and includes the adjacent x64 `WebView2Loader.dll` when the Overlay imports it. The pinned WebView2
bindings use that DLL on GNU targets and statically link the loader on MSVC. A missing or incompatible
required DLL stops packaging before the Windows candidate is created.
[Windows PE import directory](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#import-directory-table) ·
[WebView2 binding linkage](https://github.com/wravery/webview2-rs/blob/edc2caf886175ccaebe86078c9cfe1ae2a187328/crates/bindings/src/lib.rs#L12-L23)
The Overlay build stages the loader beside the Windows executable using the artifact and build-script output
paths reported by the same successful Cargo invocation. This works when Cargo reuses those outputs and when
the build uses a separate target directory. Overlay overrides still need the companion DLL when they import it.
[Cargo build messages](https://doc.rust-lang.org/cargo/reference/external-tools.html#json-messages)

The VN importer keeps filesystem discovery in the desktop host. Players can link any public game.
Title searches use the public `visual-novel/all` filter, which selects games with the disclosed visual
novel genre. When local inspection finds a title, the player can search that title with one action. Inspecting the installation does not start a search. Typing or clearing another
search keeps the existing association. Selecting a result or explicitly removing the link edits it. The picker
uses the shared EntityPicker and public Subject APIs through [`@rezics/client`](../../../packages/client).
Use **Next page** and **Previous page**, or Page Down and Page Up in the search field, to compare
matches by their descriptions and exact references. Arrow keys move between matches and Enter chooses one.
Pasting a game ID or a Subject link from the configured REZICS website reads that exact public game,
even when the title index is unavailable. Changing a game's genre leaves the installation, link and local
journal intact. Choosing the importer or linking a game never sets its public genre or grants access.
The client extracts the ID from the link before making the request. Settings reads the public title for the exact ID stored on the
instance. Both operations follow the shared locale chain so a related translation can appear before the
English fallback.
If the title cannot be read, the existing link and local settings remain usable. The local paths and saved
files stay in the desktop host. Clearing or replacing the query, leaving its page, or reloading the window
cancels the outstanding lookup.
From the local Library, the bundled visual novel importer can scan a selected games folder and preview the detected
installations. It preselects the recommendation from the Host for review and keeps other eligible choices
available. Unknown games remain available through single game
import. The host accepts selections from the current scan and rechecks their paths before registering them.
The scan identifies archived matches and shows their original local instance. An import of that match
reports its archive state so an agent can restore it with its existing ID.

An imported game can be archived from its game page or through a batch Host command. Installed drops the
archived instance from the device view. The archive holds its settings, REZICS Subject link, and Launcher
backup history. The executable and live saves remain at their original paths. Restore from Archived instances
or use the Host command to return that same instance to Installed. The host rejects attempts to archive a
running instance and accepts retries when the requested archive state is already in place.

## Bundled plugins

These are the current compiled integrations. For independently installable providers and the boundary
between the two mechanisms, see the [workbench contract](workbench.md#extension-ownership).

First-party plugins ship with Launcher. A shared declaration identifies the plugin and its contributions. The
desktop build compiles its React and main-process entries separately. React contributions consume components
and theme tokens from `@rezics/ui`, and receive a typed slice of the existing desktop bridge. The backend
uses explicit host ports. The host owns the file pickers, account secrets, instance locks, process lifetime
and Overlay session. A plugin can declare a Library panel or observe a completed game session. A session
observer selects whether to record before launch and receives the wall-clock start and monotonic duration
after the host observes process exit.

To add a bundled plugin, declare its contributions in the shared manifest and register its React, desktop main
and core entries. The manifest determines the available panels, instance forms, import fields and session hooks.
A local import contribution supplies the fields for its game kind and converts their draft options into the shared
import input. Add a desktop command's signature to the typed desktop API and implement its handler in the
plugin's desktop entry. Declare the command name in the plugin's manifest. The same name registers the main
handler, generates the isolated preload call and makes that call available to the plugin's React contributions.
The main entry validates renderer input and receives host ports for actions such as picking a path or writing to
the clipboard. Host commands and desktop subscriptions remain available to the contributions through the typed API.
Declare headless commands in the same plugin manifest with their input form and any running-host requirement.
Register the matching handlers in the Host registry. The registry checks that declared and implemented names
match and that command names are unique. The terminal help and the versioned JSON command list use these declarations.
[Manifest](../../../packages/launcher-contract/src/bundled-plugins.ts) ·
[React registry](../../../apps/library/src/plugins/builtin-plugins.ts) ·
[Desktop main registry](../../../apps/library/src/main/rpc.ts) ·
[Host command registry](../../../apps/library/src/main/automation-commands.ts) ·
[Core registry](../../../packages/launcher-core/src/plugins/builtin-plugins.ts)

Minecraft, visual novels, [other local games](local-game.md), Footprints and diagnostics use
the same registries. A provider contributes its collection and actions. The shared import form owns
common paths, the name and submission. Providers contribute their own inspection, game panels and
settings. [Plugin architecture](plugin-architecture.md) describes the public boundary.
Diagnostics contributes the Logs panel and one bounded
local report per instance. It masks the Minecraft token before retaining output and records the exit status.
Recognized failures can open the relevant accounts, installation, settings, mods or packs panel. Copy diagnostics
puts a bounded report on the local clipboard after filtering common credentials and known local paths. The Kernel
catalogue supplies declarative Overlay panels and game artifacts. Bundled executable plugins ship as part
of the Launcher build.

Minecraft Java opts into a last-failure notice beside Play. On return, including after restart, and
on report completion it requests only the latest failed outcome and its recovery action. The notice
has no output, arguments or crash text. A category describes that attempt and does not attribute a
failure to a recent edit. Unknown exits link only to Logs. A later normal exit or player stop clears
the notice. Dismissing it remembers the finish time locally for this instance and leaves Logs intact.
Repair links in the notice and Logs focus the built-in controls for that visit, preserving any
preferred extension layout for normal navigation.

An open Logs panel follows the selected instance's launch report, including failures before a process starts
and reports that finish draining output after the process exits. Desktop and Host CLI launches use the same
report. Each attempt publishes one completion. In direct play the observed child's close settles the result
and final output. Child tracking reports the starter's exit code at job completion or player confirmation.
If no child was observed, the startup failure completes the attempt directly. The diagnostics plugin notifies the
desktop with the instance ID, and the panel reads the updated report through its existing command. Logs shows up
to two completed launches in start order, with the finish time,
result, exit code and recognized issue when present. After a repair and retry, the player can see which
outcome changed. Only the newest report retains process output. Prism also keeps an open instance log
bound to its launch task.
[Prism log page source](https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/ui/pages/instance/LogPage.cpp#L206-L226)

After a Minecraft process closes, Launcher can attach a bounded excerpt from a new report in that
instance's `crash-reports` folder. Launcher records which files were present before starting the game
and checks the standard crash report header. A new report marks the launch as failed even if the
process returned exit code zero. The report retains the actual exit code. An explicit Stop records the
process exit and skips crash diagnosis. The Host and Logs panel show the same evidence and recognized
recovery action. Copy diagnostics includes the excerpt within its existing size limit and applies the
same credential and path filtering. An unreadable report leaves process diagnostics available.
[XMCL launch result](https://github.com/Voxelum/x-minecraft-launcher/blob/14b1ac11e52377ee0ab34f5485d1e2758495b34f/xmcl-runtime/launch/LaunchService.ts#L614-L658)

Game Footprints contributes its opt-in and export controls to Installed and the Host CLI. Its backend records
completed Subject-linked runs through the session observer. The CLI uses the same local settings and export
format, and the desktop reflects CLI changes to the recording setting.
[Footprints commands](../../../apps/library/games.md#game-footprints) ·
[Local capture](../../../packages/launcher-core/src/plugins/game-footprints.ts)

## Minecraft maturity

The [Minecraft Java contract](minecraft.md) covers runtimes, installation, sign-in, loaders,
modpacks and recovery. The default collection includes [instance folder import](minecraft-folder.md)
and [account management](minecraft-accounts.md). Each instance offers [Mods](minecraft-mods.md),
[resource and shader packs](minecraft-content.md) and [mod-specific resources](minecraft-models.md).
The [comparison of mature launchers](../../research/launcher/minecraft-installation.md) records these separate
responsibilities. The
[public SDK](extension-sdk.md) documents the entry points external authors can use today.

## Local saves

The [local save contract](saves.md) owns backup, world selection, import, restore and crash recovery.
Use [Cloud saves](cloud-sync.md) to move a reviewed backup between explicitly linked installations.

## Online package distribution

For open-source game releases, Minecraft mods and Overlay panels, see [package distribution](distribution.md).
See [permission review](extension-trust.md), [dependency resolution](extension-dependencies.md) and [agent authoring](agent-sdk.md).
The [GitHub Releases flow](github-releases.md) handles workbench extensions without a catalogue entry.

## Acceptance

Use the [capability inventory](../../areas/launcher.capabilities.md) and [hidden Electron checks](native-checks.md)
to reproduce current behavior. The Windows installer and real game checks have separate prerequisites.

The earlier runs below document specific fixtures and releases. Use their platform, runtime and provider
boundaries when comparing them with a new build.

- [Host, local games and saves](host-evidence.md)
- [Catalogue, desktop, Windows and Overlay](desktop-evidence.md)
- [Minecraft versions, packs and worlds](minecraft-evidence.md)

### Recovery and reconstruction

See [shared installation locks](local-game.md#shared-installations-across-library-profiles),
[manual file collection](manual-mods.md), [portable mod inventories](game-profiles.md#collect-missing-files-offline)
and [the evidence for reconstruction](../../research/launcher/reconstruction.md).
The [interruption cases](../../areas/launcher.capabilities.md#interruption-and-recovery) identify remaining real-device checks.
