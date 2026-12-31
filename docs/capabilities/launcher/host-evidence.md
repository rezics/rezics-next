# Host and local library evidence

## Windows x64 with Ren'Py 8.5.3

On 2026-12-12 the source CLI identified The Question 7.0 using a minimal fixture assembled from
the [official SDK](https://www.renpy.org/release/8.5.3). The SDK archive matched the
[published SHA-256](https://www.renpy.org/dl/8.5.3/checksums.txt). Discovery, inspection, repeat
import, archive and restoration retained the installation ID across separate host processes.
The inspection fixture used unmodified bootstrap and game metadata files. It did not run the sample.

A second check used the unpacked Windows host, the verified engine and a small local project with
its own save directory. The host imported the installation and launched the engine through
`serve` and `start-game`. The project wrote a marker, initialized persistent data under the isolated
save root and exited automatically. The host observed a live session, returned to idle and reported
exit code 0 after restart. A repeat import returned the original ID. This test used dummy video and
audio, software rendering and no Overlay. It leaves a patched commercial edition, visible presentation,
GPU selection and restoration of an actual save slot unqualified.

## Library and automation fixtures

The historical Subject and shelf checks below predate [genre-based discovery](README.md#visual-novels).
They do not qualify the current [Visual novels shelf](rezics-shelf.md) or [independent game measures](activity.md).

The [workbench checks](../../areas/launcher.capabilities.md) cover current startup, offline and extension behavior.
The earlier Linux fixture opened the configured Web Library and displayed linked and unlinked local games.
The headless CLI read an authorized fixture shelf while the local profile was unavailable. The online page
kept its title and continuation, while the Installed filter reported the unavailable profile. With an empty,
readable profile, the filter returned an empty page and kept the same continuation.
The display-free host inspected 100 Ren'Py fixture installations, reported one missing executable separately,
and imported the selected 100. Repeating the import returned the same instance IDs. A second host received a
busy result while the first owned the same data folder. The same host returned the configured REZICS Library
URL through its external-link port.
Folder discovery found the official The Question 7.0 release and 99 Ren'Py and KiriKiri fixtures without a
display. It reported multiple executables and unknown packages, skipped links and the Launcher profile, and
reported an unreadable folder alongside its results. After the selected 100 installs were imported, it
returned their existing instance IDs.
The standalone Linux host and Windows x64 host under Wine each discovered 100 installations in a nested
collection with The Question 7.0 at its root, a packed KiriKiri game, and 98 Ren'Py fixtures. Both skipped
candidate executables inside engine content, runtime directories and the Launcher profile. Both imported the
100 selected games and returned the same instance IDs on replay and rescan. A built Linux Electron app opened
the configured online Library URL and imported a parent game and its nested neighbor through Installed with a
supplied picker result. Native Windows folder discovery remains unverified.
The Linux Host and Windows x64 Host under Wine each recommended 100 new installations in a fixture with
extra helper programs and kept a separate two-entry-point game available for manual choice. Replaying the
reviewed import returned all 100 existing IDs. The tests used The Question 7.0 on Linux and its same-stem
bootstrap with the Ren'Py Windows SDK executable under Wine. The Windows Host also recognized a packed
KiriKiri launch executable. Built Linux Electron preselected `the_question.sh`, kept the eligible helper
selectable, and left the ambiguous game skipped. Starting the imported game through the Host opened
The Question's X11 window. The recommendation review was checked in compact dark and desktop-width light.
Two CLI processes imported the same 100 games through a display-free running host and received one set of
instance IDs. The fixture also exercised discovery, inspection, linking, an unauthorized request and replay.
A built Linux Electron app refreshed Installed after a CLI import while its window remained open, persisted the
link, and released the profile on quit. Windows desktop automation has not been exercised.
Linux Electron reviewed 103 fixture folders in the batch importer with a supplied folder-picker result. It showed
the installed, ambiguous, other-platform and unrecognized cases. A game path replaced with a link after the scan
failed by itself. Desktop and CLI batch imports overlapped and produced one record per installation. The file
picker and folder-import journey have not been exercised on native Windows.
The Windows x64 NSIS payload contained the matching standalone console host. Under Wine that executable ran
without opening Launcher, loaded an external module, and used a Windows command pipe to read a fixture Library
credential. A second process discovered and imported a fixture through the serving host and returned the same
instance ID on retry. Native Windows terminal and running desktop checks remain pending.
The display-free host updated 100 associations using explicit fixture Subject IDs while the catalogue was
unavailable. Replaying the batch kept the same records. A stale edit returned the current association,
two concurrent edits had one winner, and removing a link kept local saves and snapshot history. Live
REZICS CLI and MCP integration has not been exercised by this fixture.
The display-free CLI reviewed a batch of 100 imported fixture games with the shared Subject client.
It returned duplicate titles from one lookup, kept both candidates for an ambiguous title, and
distinguished no match from an invalid query and an unavailable provider. Pasted IDs and a canonical link
resolved exact records. The selected links applied to all 100 installations and replay returned unchanged.
Interrupting a separate batch cancelled four in-flight lookups and left its pending queries unsent.
An agent inspected 100 local installations from piped JSON through a running Linux Host and supplied a
confirmed Subject association the same way. In compiled Linux and Windows console runs, a Japanese title
went from local inspection to a public catalogue fixture, repeated import kept the same instance, and a
reviewed link appeared on the fixture's authorized shelf. The shelf query used a file and its credential
came from standard input. Linux cancelled an incomplete pipe before opening the profile. The Windows
check used the exact NSIS Host under Wine with a Windows command pipe. Native Windows and a provisioned
REZICS CLI or MCP remain to be exercised for this flow.
With a migrated local Kernel and its Subject link projection caught up, the compiled Linux Host returned
two public visual novels by their exact identifiers and excluded a same-title book. The confirmed link
was then visible on the authorized online shelf with the matching local installation.
The Windows x64 installer contained the matching standalone Host. Under Wine, that Host queried a
canonical link from the running profile while another query returned HTTP 503. It kept the successful
rows, applied the selected link separately and replayed it unchanged. The batch command has not been
exercised on native Windows.
The same installer opened the Web Library in Linux Electron. Linked and unlinked CLI imports appeared in Installed. Keyboard
and navigation checks covered the online view in dark mode and the local view in light mode.
The display-free host also reviewed and edited the settings of 100 imported fixture visual novels.
It applied valid rows beside a conflicting edit and an invalid row, and an already applied edit returned
unchanged. A moved game retained its instance ID and Subject link and restored an earlier backup to its
new save folder. The packaged Linux desktop preserved an unsaved draft during a CLI edit and accepted
a new edit after reloading the reviewed settings. The CLI then launched the relocated official The
Question 7.0 package, refused settings changes during play and kept the earlier backup after exit.
The packaged Windows console host under Wine resolved relative settings paths and restored an earlier
backup after moving a Ren’Py fixture.
The display-free CLI archived and restored 100 imported visual novels through a running host. The
batch reported a missing ID separately and retries returned unchanged. A scan and repeated import
identified an archived game with its original ID and Subject link. Restoration kept the executable,
live save and backup history. The CLI also refused to archive a running local game and archived it
after it stopped. A built Linux desktop reflected CLI archival while the game page was open, restored
the same game from Archived instances, and marked its archived scan match. The same build used the shared
EntityPicker to put the detected title into the search field and focus it on keyboard activation. The
Linux desktop sent the configured online Library URL to the system browser port. The 14 EntityPicker
browser stories passed. The UI package type check still reported errors in CoverCard and Rating.
The Windows x64 NSIS package built from `f41e7a75db5` contained the tested console host. Under Wine, it
archived and restored a visual novel and another local game, preserved the Subject ID and backup, and
returned the archived ID from discovery and re-import. Imported-game archival has not been exercised on
native Windows. This run used fixture Subject IDs. Live REZICS CLI and MCP interoperability remains unverified.
A built Linux Electron app refreshed Save history when the CLI created and restored a visual novel backup.
The CLI read backups while the game ran and received the same game-closed error on writes. It preserved a
replacement directory when a preview became stale, then restored the backup after a new review. A separate selected
Minecraft world restore preserved the sibling world. The CLI reopened the history after the window closed.
The CLI read automatic backup status for 100 installed visual novels and returned one invalid ID as a
separate row error. A fixture game hit a real snapshot storage obstruction after exit. The running host
reported the failure and used one unchanged checkpoint on repeated retries after the obstruction was removed.
The built Linux desktop showed the same failure and refreshed Save history after a CLI retry. The Windows
x64 Host from `e4d96c8640` ran the same failure and recovery under Wine and reported a stable executable
issue after its game file was removed. This recovery flow has not been exercised on native Windows.
In the Linux desktop and Host CLI, a Ren'Py fixture exited before creating a save folder. An older
missing-folder warning read as idle, and the exit created no checkpoint. An explicit backup reported the
missing folder. The next launch wrote its first save and the desktop showed the automatic checkpoint.
Obstructing snapshot storage then produced a failure. A CLI retry reused the intact checkpoint after storage
was restored. The missing-folder case has not been exercised on native Windows.
The running-host CLI round trip exported a pinned selected-world backup, imported it under a second
instance, and preserved the second instance's live world until its reviewed restore. Deletion required
unpinning and removed only the chosen history entry.
The packaged Linux desktop reflected CLI rename and duplication while open. Archiving the open instance
returned to Installed. Restoring it through the CLI cleared its open delete confirmation and preserved its
world and backup history. A new desktop confirmation deleted the new archive entry. The Windows console
host under Wine independently refused a confirmation from before a restore and rearchive, then deleted
only the current archive and preserved the copy.
The standalone Linux Host kept the exact empty instance directory created at the publication syscall
during duplication. The Windows x64 Host under Wine kept a directory created during staging. Both hosts
cleared staging and retried successfully, then archived and restored the copied XMCL world with matching
level and region bytes. Core fixtures exercised the same conflict during a version copy and Modrinth
import. Built Linux Electron applied CLI duplication, archive and restore through its bundled helper.
Native Windows instance publication has yet to be verified.
Linux Electron reflected a CLI-started and CLI-stopped game and a shortcut change in its active session.
A fixture sidecar confirmed attachment after a restart. Diagnostics returned filtered output. In the same
desktop fixture, a portable VN import appeared in Save history, could be reviewed and restored, and
disappeared after unpinning and deletion. The source history retained its pinned backup.
The Linux desktop saved an idle shortcut and disabled Overlay from Extensions. Starting a game did not
spawn the fixture sidecar. Enabling through the CLI attached it to the current session and refreshed the
desktop switch. Disabling through the desktop retired it while the same game process stayed active.
The Windows console host from `a912725168` under Wine kept the idle choices across host start and reported
the disabled state for the running fixture game. Re-enabling the packaged sidecar reported its WebView2
failure while the game stayed active. The new settings have not been exercised with native Windows
WebView2 window attachment or focus restoration.
The Host CLI installed a reviewed Overlay panel with its required releases. A withdrawn release, a changed
published digest and corrupt artifact bytes each left the previous installed list and session intact.
Disabling an earlier panel promoted the ninth panel into the same running session. A reviewed curated
Fabric mod installed only in its selected instance. The packaged Linux desktop refreshed Extensions after
CLI installation, disable and removal, and its fixture sidecar received the corresponding panel lists.
The packaged Windows console host under Wine verified the same catalogue commands against a trusted
loopback HTTPS fixture.
The Linux desktop from `90692306b7` reviewed an extension and its required package before downloading
either artifact. Cancelling preserved the installed state. After a concurrent CLI change, confirmation
refused the stale preview without downloading again. A new review installed a different release with the
same display version and sent its panel to the running fixture Overlay. The Installed mods list opened and
applied a curated Fabric release change. For a real Fabric API release from Modrinth, it marked the exact
installed release and reviewed another compatible release. Cancelling kept the current release. The Windows
console host from the same candidate verified the exact replacement and stale-preview refusal over
trusted HTTPS under Wine. Desktop package review has not been exercised on native Windows.
The Linux desktop from `2aff05439e` showed a same-size damaged panel separately from panels outside the
Overlay limit. The running fixture Overlay filled the vacated slot with a usable panel. A damaged download
left the saved content in place. A CLI repair then refreshed the desktop and restored the exact panel to
the same running session. The desktop also repaired a missing panel. The Windows console host from that
candidate under Wine restored the installed release and kept its order and disabled state. Native Windows
desktop repair and WebView2 rendering of the recovered panel remain unverified.
In Linux Electron, a Modrinth API fixture rate limited the Mods tab. An early desktop retry and a Packs query
through the Host CLI preserved the same request count. After expiry, the desktop distinguished an HTTP 503
from the rate limit and displayed results after the next retry. A CLI mod repair left the installed file in
place during a CDN outage and repaired it when downloads resumed. A separate live search returned FerriteCore
for Fabric on 1.21.1. This response handling has not been exercised on native Windows.
The Linux desktop cancelled a reviewed Modrinth version change after staging its dependency and reading part
of the replacement JAR. The previous JAR and installed records stayed intact, staging was cleaned, and the
same review installed the exact replacement on retry. It also cancelled and retried a REZICS extension.
Closing Launcher waited for an in-flight download to cancel and removed its staging folder before exit. A
separate Linux Host CLI run interrupted staging with Ctrl+C and kept the installed ledger byte for byte.
These cancellation flows have not been exercised on native Windows.
The Linux desktop showed the replacement as the second of two reviewed mods and its received bytes
advancing from 5 to 12 while the stream was open. A REZICS extension showed its own received and published
sizes. The exact-release retry reported verification and publication, while a digest failure stopped at
verification and preserved the old file. Native Windows download progress has not been exercised.
The Linux desktop moved the ninth installed panel into the running fixture Overlay with the keyboard and
kept focus on the move button. A headless reorder refreshed the desktop and the same running session without
downloading artifacts or enabling a disabled panel. Reopening the profile kept the new order. The CLI refused
duplicate IDs and an outdated order. Reordering has not been exercised in the native Windows WebView2 panel.
With a fixture sidecar that paused reading its pipe, the standalone Linux Host and Linux Electron each applied
79 extension order changes and delivered the final eight panels to the same game session. The fixture received
19 update frames from the standalone Host and 13 from Electron. The previous Host sent all 79. Native
Windows sidecar backpressure remains unverified.
A windowless host fixture selected releases through the CLI, reported progress, rejected a stale cancellation,
cancelled the active attempt and retried as repair. After test device authorization and entitlement verification,
the same host launched a Java process and returned filtered diagnostics. Linux Electron showed the CLI's
device code, shared cancellation, and reflected the signed-in profile and its selection. These fixtures
used synthetic provider responses and game files.
In the Linux desktop, starting an unprepared Minecraft instance through the CLI updated its open Logs tab
without a game session. Open installation focused the preparation controls. A failure on that instance did
not change the local game's Logs tab. The local fixture then exited with code 7 and the same tab showed the
last output from its descendant process with the authorization value removed. This refresh has not been
exercised on native Windows.
In Linux Electron, the CLI started a Java fixture that wrote a new Minecraft crash report and returned
exit code zero. The open Logs tab showed its heap diagnosis and opened Settings. The CLI kept the exit
code and reported a truncated excerpt. Its filtered log matched Copy diagnostics, including the excerpt
and process output with the fixture's credential and local path removed. These checks covered light and
dark desktop layouts. A clean relaunch omitted the previous crash. Core fixtures rejected linked files,
invalid report contents and reports from a user-stopped attempt. Crash report capture has not been run
on native Windows.
An HTTP fixture with synthetic credentials exercised the host's real Kernel client for both shelf kinds. It kept multiple
local installs per Subject, preserved the next cursor on an empty filtered page, and reported expired
credentials, denial and stale cursors. The fixture also checked that requests carry no local paths or local
Subject filter and that a second reader receives no previous session header. Live device authorization and
authenticated desktop shelf rendering have not been exercised.
An open Linux Electron profile and, separately, a Windows console host under Wine supplied local installations
for an authorized command-line Library read against an HTTP fixture. The Linux run preserved multiple local
matches and an empty filtered page's continuation. An exclusive profile without an automation endpoint returned
`installations-unavailable`. The fixture could still read a remote page with zero entries without touching that
profile.
The mounted Kernel HTTP route and a migrated PostgreSQL fixture verified both game shelf kinds with signed test
credentials. Kernel refused a credential without `progress_session:list`. The full view returned
`semantic_not_ready` while the basic view returned the typed entries. Launcher retried the same query, marked
metadata unavailable and joined the recognized installation from a running host. The Windows console executable
exercised the same recovery with an HTTP fixture under Wine.
The Windows installer's application archive ran in Linux Electron. Launcher opened on REZICS online and
passed the configured Web Library URL to the system browser port. The Installed filter showed both a
Subject-linked game and an unlinked game added through the running Host. The search and matched game's
keyboard focus survived a trip into its detail page. Switching to REZICS online and back kept the search,
and clearing a search with no matches returned focus to the search input. The run covered compact dark
and desktop-width light layouts. It used a fixture Web origin.

A fixture executable exercises import, launch, session, game exit and backup. The native Overlay accepts the
same session shape and independently exercises window placement and input over a controlled window. Verify
that one instance's backup or update cannot alter another, an untrusted artifact cannot become an installed
package, and an interrupted operation recovers the previous state. Exercise catalog lookup, authorized
publication, install, update and withdrawal with fixture artifacts. Record real-game qualification, including
Microsoft sign-in and the Ren'Py journey, against the [desktop brief](../../areas/launcher.md).

Two earlier Linux packages exposed the same 95 named commands and five subscriptions.
The newer of those packages dispatched all four bundled plugins through their declared main entries. The official Ren'Py
sample kept its Subject and local save, and clearing, editing, leaving or reloading the picker closed the outstanding
lookup. Inspection required the native executable selection. Game Footprints exported using the chosen save path,
and Diagnostics copied the bounded report to the clipboard. A real Mercury Forge pack retained its preview after
rejecting Java 21, imported with Java 17 and copied only the selected world. Forge preparation then completed and
Play reached account selection.

The Game Footprints plugin in the packaged Launcher retained its previous settings and exported an existing
record with a newly completed Subject-linked run. Export immediately after exit included the completed run.
A run started before opt-in produced no local record. A blocked footprint directory surfaced an error in
Library while the game still reported its normal exit. This passed in the compact dark and desktop-width
light layouts on Linux.
The Host CLI exposed the four bundled plugins' declared commands in versioned JSON and terminal help
without opening a profile. The packaged Linux desktop reflected CLI opt-in and opt-out while open,
and the desktop and CLI exports contained identical bytes for a completed Subject-linked fixture. The
Windows installer's application archive repeated the same desktop and Host checks in Linux Electron.
The packaged Windows console host under Wine listed the same plugin owners, recorded and exported a
completed game fixture, and preserved the existing export on a repeated request.

Packaged Linux runs left the game active when the player declined quit or cancelled it from the tray.
Scheduling quit again with the window hidden kept the same process and persisted its terminal log and
automatic backup before Launcher exited. A separate quit requested just after game exit waited for the
same files while a descendant held the game's output pipe. The saved log kept the final line and marked
the bounded output as truncated.

The Linux terminal host kept the same game and Overlay session reachable during a `quit-host` request
and when a termination signal was delivered to the Host process. The CLI rejected a new launch and a
stale stop request, stopped the selected game, and reopened its final log and backup from the released
profile. A controlled sidecar held its retirement open and the profile stayed locked until the sidecar
closed. A separate preparation accepted before the quit request was still visible and cancellable by its
attempt ID after it acquired the instance lock.
The matching Windows x64 installer included the same console Host. Under Wine, its `quit-host` kept the
selected game queryable and stoppable, persisted its log and automatic backup, and reopened the profile.
The terminal quit flow has not been run on native Windows.

The packaged Launcher reported a failed automatic backup after a fixture exited with code 17. The same
game launched again with the snapshot folder still obstructed. After the folder was restored, a manual
checkpoint preserved the automatic failure. Retrying the automatic backup cleared it, and restoring that
backup recovered the fixture bytes and created a pre-restore snapshot.

The packaged Linux Launcher reused a pinned automatic snapshot across repeated game exits, a full Launcher
restart and retry after an obstructed snapshot folder. A named manual backup stayed in history. A same-size
save edit produced a new checkpoint, and damage to that checkpoint caused the next automatic run to create a
verified copy without removing the damaged record. The original checkpoint still restored and made a recovery
snapshot. The history and retry results were checked in compact dark and desktop-width light layouts.

The packaged Launcher also reopened with a fixture representing an interrupted restore. It kept an
independently replaced save directory and the original rollback copy, then linked the launch diagnostic
to Save history. Once the interrupted restore's staged directory was returned, retry restored the
original checkpoint before starting the fixture game, which read the original bytes.

The standalone Linux Host imported The Question 7.0 with a separate save-folder fixture. At the publication
syscall for restore and again for rollback, a new empty destination kept its inode. The saved checkpoint,
the latest player save and the journal stayed available. After the destination was freed, retry recovered
the player save, then restored and exported the reviewed checkpoint. The Windows x64 Host under Wine
returned a partially applied save to staging, recovered the original and round-tripped a portable snapshot.
Built Linux Electron checked damaged and intact Minecraft backups through Save history. Native Windows
restore publication and recovery remain unverified.

In a visual novel fixture with 104 snapshot folders, the standalone Linux Host and Windows x64 Host under
Wine returned 100 readable records. They identified truncated JSON, a missing manifest, a mismatched ID and
an invalid timestamp individually. The read left the unresolved restore journal and the live save in place.
After the fixture cleared the journal, the Host restored the reviewed checkpoint. Built Linux Electron let
the player expand a damaged record by keyboard in the compact dark layout and restore the intact backup in
the desktop-width light layout. Native Windows desktop history has yet to be verified.
