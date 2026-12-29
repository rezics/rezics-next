# Launcher in REZICS Library

[Library](library.md#cross-device-acceptance) owns the cross-device resource and device
association. This area owns launching and managing specific installations and tools.

## Outcome

A person can open games and installed software from one local library, organize overlapping
[workspaces](../capabilities/launcher/workspaces.md) and return to a preferred view without changing what each app can do.
A player can start with a disconnected computer, import a local game and manage it without a REZICS account.
The same workbench handles demanding games such as Minecraft Java. Players can replace parts of their
workspace and add a new game's loader without waiting for a Launcher upgrade. A person or agent can build,
test, share and improve that support. Another player can use it without an agent or developer tools.

The [Launcher owner contract](../capabilities/launcher/README.md) defines shared UI, plugins, game support, data custody and
distribution. [The six stages](../capabilities/launcher/workbench.md#delivery-stages) connect local use to community
distribution. [Game qualification](launcher.capabilities.md#stock-game-qualification) covers visual novels
and Minecraft Java.

## Done when

- A player can put a tool beside a game and retain game controls. A creator can start with tools,
  hide Games, inspect local workflows and reach all installations through search. Workspace names, appearance,
  pins, rules and launch destinations survive restart. Deleting a workspace leaves the applications intact.
- A fresh profile offers sign-in and offline mode. Development uses a clearly labeled mock. Restart, loss of
  connectivity, sign-out and switching modes preserve local installations, settings, mods and backups.
  Explicit online actions explain their requirements. Game-specific authorization remains separate.
- A local player can keep the game list visible, filter and sort a cover grid, import Steam and standalone
  games, and create manual or dynamic collections. A provider's collection can offer its own actions.
  Detaching an instance survives restart without changing launchability, save history or other memberships.
- An independent author can use the [SDK](../capabilities/launcher/extension-sdk.md) to add game support. A second author
  can target that game with a separate loader, change its rules, test on fixtures and ship a portable package.
  A player can review the source, change an enabled mod, reorder a list, recover a configuration and disable
  either provider. An invalid update, script error or missing provider leaves the local library usable.
- Players can replace the default library view, invoke contributed commands and inspect game and Overlay
  contributions. Agent and desktop operations enforce the same review and file boundaries. The stock game
  integrations migrate to public extension points as those contracts gain equivalent capability.
- A missing, inactive, incompatible or cyclic requirement explains which extension is waiting and why.
  Resolving a blocker restores eligible contributions. Updating a transitive provider invalidates stale
  file reviews. Optional integrations remain optional.
- An author can publish a reviewed package on GitHub Releases and share its URL directly. The client pins
  the repository and release, detects a replaced asset and retains the installed version offline. The same
  package works through file transfer. REZICS discovery can refer to the external release.
- An authorized player can transfer explicitly chosen preferences through REZICS. A stale writer must
  review conflicts. A new device cannot inherit credentials, paths or permission to run code.
- A caller can operate the Library host without opening its window. A batch of local visual novels can be
  inspected, selected and imported with stable instance IDs on retry. Local games can link to online
  entries by Subject ID and remain usable when REZICS is unavailable.
  Agents can combine Library host commands with authorized REZICS CLI or MCP operations where provisioned.
- Desktop and Overlay use the shared theme and interaction components. Native session, focus and window
  behavior have fixture coverage. Every stock feature remains reachable through the actual packaged entry.
- Multiple bundled plugins exercise the same contribution contract. A game plugin supplies its instance and
  settings UI and its backend adapter. A shared plugin supplies another surface or operation. Main owns
  process, filesystem, credentials and IPC authority.
- The selected Windows Minecraft lanes support exact version and Java selection, authorized sign-in, install
  or import, progress and cancellation, file repair, world entry and a second launch. A player's exact
  compatible mods and pack state survive interruption and retry. The Launcher explains an incompatible
  selection or failed process using its actual evidence.
- Two editions of a visual novel can share a Subject while retaining different local catalog records,
  launch presets, routes, private notes and saves. A reader can import several recognized engines,
  filter by progress, revise a save location or restore an archived edition with the same identity.
  A fixture and a representative Ren'Py installation exercise known and unknown metadata paths.
- Two Minecraft instances can use different player profiles, change their own mods and manage resource
  and shader ZIPs independently. A mod-owned resource manager must verify the target mod and grant
  before changing data. An offline player cannot bypass ownership checks or inherit a Microsoft token.
- A curator can publish an exact open-source game release with a source commit and declared licence.
  A player reviews and installs the compatible executable, starts it, then repairs a failed start and
  resumes the same save in the original instance. Reject a same-size invalid artifact before publication.
- An explicitly admitted Web reader can hand the exact published release to REZICS Library with the
  HTTPS download still available. Cold and warm activation open the existing Review, withdrawal and a wrong
  version block a new install, and confirmation opens the same installed release receipt on replay.
- Players can browse, retain or delete backups, recover a specific selected Minecraft world or VN save,
  and move a portable backup to another local installation. Tests preserve unrelated worlds, instances
  and files across restore and interruption.

- A player can follow a disclosed [external release](../capabilities/launcher/player-services.md), review one
  protected run of a compatible portable game and resume a reviewed local save on a second installation.
  A separately registered browser game can request scoped slot access. Denial, revocation, conflicting
  versions, an unavailable sandbox and missing cloud access preserve ordinary play and private data.

## Connected desktop outcomes

- A player grants a named device only the operations they choose. The selected device can be removed
  without ending the browser or a second device session. Signing out keeps local play available.
- A player selects ordered Library sources, opens either of two installations linked to the same Subject
  and chooses which edition to take to a second device. Review independent journal and save conflicts.
- Pending edits and transfers survive interruption. A cleared cloud namespace refuses older pending writes.
  An account switch hides the old reviews, transfer history and private account controls.
- A player reviews completed runs independently of personal status, progress and rating. An agent can
  propose a match and selected changes. The player controls confirmation and sees the result.
- A local task remains inspectable after interruption and can be retried where its owner supports retry.
  A disconnected player can still recover locally. An extension author can publish a signed release
  and a player can inspect its identity, report it and recover from a withdrawn release.

## Scope

The [capability inventory](../capabilities/launcher/workbench.md#capabilities-and-gaps) distinguishes usable features,
unfinished platform work and the next verification for each. The [native sync plan](../capabilities/launcher/cloud-sync.md)
owns portable data classes. [Public scope](../products/scope.md) still governs access to online services.

## Ownership and verification

`apps/library`, `apps/overlay`, `packages/launcher-core` and `packages/launcher-contract` own desktop entry
points, lifecycle and bundled features. Reuse `packages/ui` and `packages/client` within their existing ownership.
Auth owns device grants and renewal. Kernel Access owns account preferences, admission and account erasure.
[Application Data](../../services/kernel/src/application-data/README.md) owns portable Launcher preferences.
[Library](library.md#cross-device-acceptance) owns personal and team resource definitions.
[Private files](../../services/kernel/src/private-files/README.md) owns snapshot storage and quota.
The [distribution module](../../services/kernel/src/launcher/README.md) owns publisher admission, catalogue,
artifact metadata and reports. Each desktop Host owns local task progress and recovery.
The [acceptance matrix](launcher.capabilities.md) maps player and author journeys to executable checks.

Verify the shared UI at desktop widths in both themes. Use a fixture executable and recorded provider
responses to exercise process output, per-instance recovery, plugin and search paths, and denied or damaged
artifacts. Verify the Windows target with the packaged Library app and a native fixture. Record real-game
qualification independently from fixtures.

## External conditions

Release qualification still needs an installed Windows x64 run with WebView2 to verify Overlay hotkeys, focus
and input. Licensed Minecraft qualification also needs the REZICS public-client app approved for Minecraft
Services and a licensed Java account to verify sign-in, world entry and a second launch. Provider integrations
follow their own approval and distribution rules.

A connected release also needs an admitted Auth issuer and Kernel. Follow the
[device flow](../capabilities/accounts/clients.md#library-device-authorization), the [two-computer journey](../capabilities/launcher/cloud-sync.md#acceptance)
and [extension discovery](../capabilities/launcher/marketplace.md) against the installed application. Public service exposure
and release qualification retain their own decisions.
