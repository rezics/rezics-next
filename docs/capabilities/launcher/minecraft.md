# Minecraft maturity

Open **Minecraft** in the [local library](library.md). Use **Add** in the collection header to attach a registered
installation, create one, [import a recognized folder](minecraft-folder.md) or bring in a Modrinth pack.
Choose **Accounts** for [Microsoft and offline players](minecraft-accounts.md) or **Browse mods** to
select a destination by instance and loader. Two installations on the same version remain independent.

Use the selected instance's [Mods](minecraft-mods.md), [Resources & shaders](minecraft-content.md) and
[Mod resources](minecraft-models.md) for different kinds of content. The latter resolves the owning
mod inside the selected installation before offering a file change. [Creation research](../../research/launcher/minecraft-creation.md)
and [account and content research](../../research/launcher/minecraft-installation.md) cover PCL-CE, HMCL,
Prism, Modrinth App and XMCL.

The Windows x64 maturity target is the complete common Java player journey. A player chooses and retains an
exact game version, compatible loader and Java policy per instance, signs in, installs or imports into an
isolated instance and enters a world. They can see progress and errors, cancel and retry an install, repair
files with verification, relaunch an existing instance, manage compatible mods and a Modrinth pack, and
restore a chosen world while keeping sibling worlds and instances separate.

Each instance records its installation, repair or version change. The desktop host publishes the current phase
and cancellation state. Libraries and game assets have separate phases with counts of completed checks.
The asset count includes each distinct asset once, including valid cached files. The Launcher keeps active
preparations visible across pages and after a window reload, and opens the relevant instance from each entry.
A queued job shows that it is waiting for shared files. If a different Minecraft instance is running,
the first job in the queue waits for that game to close and then starts automatically. Players can cancel
while waiting for either the game or shared files. Cancelling work already writing files waits for it
to stop before releasing the installation lock. Minecraft launches wait for preparation to finish before
Play becomes available.
A retry reuses verified files. After a restart, [Task Hub](tasks.md) opens an interrupted attempt's installation
or version controls. Launcher reads the saved attempt ID and recognizes an install, repair or version change
already committed before the interruption. A successful verification records the launchable version and its
Java requirement. The managed Java policy
uses the game release's runtime metadata. A player can choose a local Java executable and a memory limit for
an instance. The host verifies the executable's Java major and architecture when saving the choice, including
for an instance that has yet to be installed. An installed instance uses its recorded Java requirement. A new
instance reads the exact release's metadata without downloading assets or the game. Settings and the Host CLI
can check the selected Java separately. The check reports a compatible runtime, the need for initial
preparation, or an actionable repair or setting change. Managed Java uses the same runtime verification as Play.
Changing the settings leaves the game's installation and save files in place.
Before contacting the account service, Launcher checks the cached client, libraries, asset index and logging
configuration needed for launch. Preparation saves the exact version and loader descriptors in a shared
cache addressed by their digests. Play verifies those copies and resolves their version chain from the
checked bytes. Missing profile checksums require repair before Play. Play also verifies the
published size and hash of every distinct indexed asset and
each regular file in the installed managed Java manifest. The manifest must match the digest recorded for the
instance before Launcher runs managed Java. Preparation and Play restore missing directories, published
runtime links and executable permissions. Play restores this layout from the verified cache before probing Java,
so an existing installation gets the same layout without downloading the runtime again. Older releases that
read virtual assets get a named copy of each asset from the verified download cache. Preparation and Play
fill missing names and replace damaged copies or hard links. Editing a named copy leaves the downloaded
object available for repair. For Forge and NeoForge, Launcher verifies the generated loader files against the
exact output list captured during preparation. The installation records the output list's digest, so a missing
list, missing digest or a change to its entries opens repair. A first preparation can resume processors
from its checkpoint. Play requires the verified output list. A damaged or missing resource opens installation
repair from the launch report. An unusable managed Java runtime leads to repair, and a custom Java problem leads to
the instance's Java settings.
Each launch extracts the selected platform's native libraries from checked archives into a new temporary
directory. Failed preparations and finished Java processes release their own directory. Play can therefore
recover when an older extracted cache is incomplete or blocked.

Fabric preparation retains the library sizes and SHA-1 digests published in the profile. For a library
without an inline digest, it reads the checksum on the official Maven repository. Both installation repair
and Play use the resulting checksums.
For libraries with a published SHA-1, preparation tries the provider URL first, then the two official Maven
Central HTTPS endpoints. Each attempt starts with an empty staging file and must match the original checksum
before it can replace a cached library. The same rule applies to Forge and NeoForge installer dependencies.

Players can rename and duplicate an instance from its settings. A duplicate has its own game folder, mod and
pack state, and optionally copies the current worlds. Both instances can reuse verified common game downloads.
Removing an instance from the library moves its files and backup history to the local archive so it can be
restored. Players can permanently remove an archived instance after a separate confirmation.
The Host CLI uses the same instance lifecycle. The archive listing returns a revision for each row.
Permanent deletion checks that revision before removing the archived instance. Restoring and archiving
an instance again creates a new revision. The desktop refreshes Installed and the archive after a CLI
change, and returns to Installed if the open instance is archived.
On Linux and Windows, duplication, version copies, pack imports and archive moves publish only to a free
instance directory. A directory created during staging stays in place, even when empty. Launcher clears
its unpublished copy or import so the operation can be retried. Linux reuses the same exclusive directory
operation as world import.
[Minecraft instance commands](../../../apps/launcher/minecraft.md#manage-instances)

Open **Version** on the instance to change the release or loader. Mod compatibility links and interrupted upgrades open this page even when a custom view replaces it.
After a failed, cancelled or interrupted version change, **Overview → View version change** shows
the previous request and the version still selected. The fields start with the current game and
loader when there is no active job. Play uses the current installation. **Current Java settings**
opens the runtime controls for this instance. Checking its Java does not retry the version change.

Choose **Review last request** to load the requested version, Java choice and copy options without
starting work. For a copy, refresh the list if selected worlds have moved or deselect unavailable
entries before continuing. A separate version copy receives the chosen worlds without mods or
modpack files. **Apply to this instance** always asks for confirmation. The desktop sends the
reviewed source version and loader for both operations. A changed source requires a new review.

In offline mode use **Load online versions** to request the catalogue. Choosing a different release
or loader reveals **Reset to current version**. Reset clears the draft and its Java and world choices.
Copy and apply actions appear once the new selection is complete. Neither choosing nor resetting a
draft changes the installation. Without a network connection you can still review or reset the
draft. Preparing a copy or applying a different selection needs a connection. Resetting a draft cannot
undo a published version change. A world backup contains saves and the recorded setup, without game
or loader binaries.

A version change prepares and verifies the exact requested selection before publication. Failed or cancelled
work leaves the previous instance available. Applying the selection to the same instance requires an instance
without installed mods, a modpack or unmanaged mod files. The version picker checks the instance when the
player selects a change. It explains when mods, a modpack or worlds in a downgrade require a separate copy.
Preparing a copy stays available while the in-place check runs or needs a retry. Launcher takes a backup of
its existing worlds before changing the selected version. When preparing an independent upgraded instance, players can copy all
worlds, choose individual worlds or start with no worlds. The copy carries the account choice and memory limit.
A version change can keep the instance's current Java, use managed
Java for the selected version, or use an executable chosen with the desktop picker. Launcher verifies Java for
the destination release before publishing the selection or copying worlds. An explicit runtime choice remains available
when retrying a failed or interrupted change. The choice takes effect with the prepared version, and a separate copy
keeps the original instance's Java settings. Launcher rechecks the selected world directories before copying
and retains the choice for retry after a failure or cancellation. When switching to an earlier stable release,
an instance with worlds requires a separate copy. An in-place change also requires a separate copy if a saved world
records a newer stable release than the destination. Launcher rechecks the applicable in-place restrictions before
preparing the release and again before applying it. The version picker starts a downgrade copy with no worlds.
Version copies and separate Modrinth pack instances compare the selected worlds' recorded releases with the
destination. A player can confirm the warning before preparing the copy. Launcher checks again before publishing the
staged worlds. Minecraft determines whether a world can open in a given version.
The Host CLI uses the same checks and preparation process. It previews the exact current and requested
selections, selected worlds, Java policy and any blocker or version warning. Starting a reviewed change
rechecks those choices and admits the attempt against the reviewed source selection. The existing preparation
events keep the desktop current when an agent makes a change.
[Minecraft version change commands](../../../apps/launcher/minecraft.md#change-the-minecraft-version)

Players can save several Microsoft Minecraft profiles when the host has protected storage. They choose a
default profile and can select a different saved profile for an instance. The host keeps tokens encrypted,
checks the game's entitlement and profile, and can reuse a verified Minecraft token until it expires. Reconnect
requires the same Minecraft profile. Expired credentials require authorized online renewal, and a failure on
one profile leaves other saved profiles available.
Launcher starts polling for device authorization when it displays the Microsoft code. The desktop host
keeps the pending sign-in while the window reloads or the player moves to another page. Returning to an
instance's account panel shows the same code, the saved result or an actionable error. A player can cancel
before the profile is saved. Cancelling stops the authorization and leaves saved profiles available.
The Minecraft plugin exposes the same release selection, Java policy, account authorization, install, repair
and progress through the profile's host CLI. Preparation cancellation uses the selected attempt ID. The account
holder completes sign-in through Microsoft's verification page. A terminal-owned host retains authorized
profiles in memory until it closes. [Minecraft commands](../../../apps/launcher/minecraft.md)

The game picker labels the latest stable release from Mojang's catalogue. Selecting it pins its exact version
to the instance. Forge uses the exact Minecraft release group from its official catalogue starting with the
Java 17 generation. NeoForge maps exact releases from Minecraft 1.20.2 onward to its official version lines,
including the full version prefix used by 26-series releases. The existing 1.21.1 and Fabric 0.16.14 defaults
remain available when the catalogue is unavailable.
The Forge picker distinguishes the newest compatible numeric build from the optional
[Forge recommendation](https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json).
Show a recommendation only when that exact build is in the selected game's list. A missing
recommendation leaves the list usable. An explicit pin never depends on the promotions service.
If only pre-release builds exist, choose an exact one or switch versions. The host never silently
selects a beta when the version was omitted.
Forge and NeoForge preparation verifies the official installer checksum and resolves its client profile under
shared resources. Launcher uses the Java major required by the selected release and checks the resolved loader
profile against it. It checks published hashes when provided and records generated output hashes as each step
completes. Repair reuses verified files and restores the output record for the installed loader profile.
The pinned XMCL transfer package explicitly uses its npm Undici entry in both module formats. The Bun host
otherwise resolves the bare import to its runtime facade, whose stream API cannot download the game files.
The launcher-core suite exercises the actual XMCL metadata and client download with published fixture hashes.

Qualify the current stable Vanilla lane, Fabric on 1.21.1, Forge on 1.20.1, and NeoForge on 1.21.1 with exact
releases. Record Windows packaged results for initial installation, authorized sign-in, world entry, failure
recovery and second launch in each lane. Java requirements come from the game metadata and the supported
loader combination.
See the [maturity comparison](../../research/launcher/minecraft-repair.md) for source and acceptance detail.

A [Modrinth archive](https://support.modrinth.com/en/articles/8802351-modrinth-modpack-format-mrpack) preview
shows the game's exact version, loader and the client files that will be installed.
The user can choose a local archive with the native picker or browse Modrinth and select an exact release.
Launcher verifies the published hashes of remote archives, then asks the user to confirm the same preview
used for a local archive before it changes game files.
The Host CLI can perform the same local or online pack operations. Its preview revision binds the archive
digest, destination, requested world IDs and Java choice. Install rechecks those choices and the bytes.
Interrupting the CLI before publication cancels staging, including when the desktop owns the profile.
[Minecraft pack commands](../../../apps/launcher/minecraft.md#install-and-update-packs)
Import creates a new instance. Applying a different pack release to an existing instance requires the same
exact Minecraft and loader versions. A new instance uses managed Java by default. The pack preview also accepts
a local Java executable through the desktop picker. Before publishing, Launcher checks its major version and
architecture against the target release. The same preview keeps the choice available after an error or cancellation.
Before an in-place update, the preview compares required managed downloads from the installed ledger
with the verified candidate manifest. The review lists added, changed and removed paths and shows the
published download bytes for additions and changes. Missing or damaged files outside that list can add
downloads. The Host binds the comparison to the selected instance and installed transaction, then
rechecks that baseline under the pack lock before staging. A changed baseline requires a fresh review.
Updating a pack in place uses the instance's configured Java. Staging and recovery apply changes to pack-owned files and protect saves,
other instances and independent mods from replacement. Required resources are checked against both manifest
digests. Optional and server-only resources are listed when present and skipped for the desktop client.
Updates keep edited `options.txt` and `config/` settings, including settings that predate the pack. New and
unchanged settings take the new pack defaults. Repair checks downloads as before, and a portable export uses
the packaged defaults.
Players can cancel while Launcher stages files or copies selected worlds. Launcher stops the work and clears its
staging area before offering a retry of the same preview. Once publication begins, the existing journal or
atomic instance rename controls completion and recovery.
If an external edit or a newly occupied path stops publication, Launcher rolls back the changes it already
made and keeps the external files. Recovery verifies staged file identity before removing a published file.
If the original has already moved into staging and an external file blocks its return, both files are kept.
Launcher recovers the other paths immediately and can finish the blocked restore once the path is free.
Play checks the installed pack's required downloads. When a file is missing or damaged, the launch report
opens the Packs tab. Repair pack uses the saved manifest for the installed release without asking for the
original archive. It verifies replacements against both published hashes, restores missing overrides from
their verified originals and preserves existing override edits, independent mods and worlds.
A player can install a pack into a separate instance and choose which worlds to copy from the closed source
instance. Launcher installs the pack and copies those worlds before publishing the new instance. The source
pack, mods and worlds stay available. The new instance carries the source account choice and memory limit.
Minecraft determines which copied worlds its target version can open.
A portable export carries the exact versions, pack references and original client overrides. Exports keep
the user's local changes and saves outside the archive.

## Join a multiplayer server

In [Servers](game-servers.md#check-or-join), choose **View** on a listing and select a prepared
Java instance. If the instance uses an offline player, switch to a
[Microsoft player](minecraft-accounts.md#choose-a-player) before joining.
The server address applies to this launch only. The next ordinary **Play** opens the
instance with its usual settings. The game handles connection, server rules and player access.
Starting Java cannot confirm a successful join.

[Minecraft Java 1.20 introduced Quick Play](https://www.minecraft.net/en-us/article/trails-tales-update-out-today-java).
Launcher checks the installed game's and loader's combined launch arguments for multiplayer support.
Compare the launch profiles for [1.19.4](https://piston-meta.mojang.com/v1/packages/0b276990dc2fe4c1af284f05ad14aa6edb6272a1/1.19.4.json)
and [1.20](https://piston-meta.mojang.com/v1/packages/2802f60f4db5b8ff4914564aaab2a5b3eb53cbbc/1.20.json).
An unsupported profile or a conflicting destination stops the launch. Choose a compatible instance
or use the address in Minecraft's multiplayer menu.

During Quick Play the Launcher report keeps the exit status and diagnosis. It omits process output
and crash excerpts because either can contain private server details. Minecraft can keep its own logs.
[Launch argument and privacy case](../../../packages/launcher-core/test/minecraft-quick-play.test.ts)

## Use BMCLAPI for Minecraft downloads

Open an instance’s **Overview → Installation → Download source**. Choose **Official sources** (the default)
or **BMCLAPI first**, then **Save source**. The same choice appears on **Version** when preparing a change.
You can change it offline. The setting applies to every Minecraft instance in this Launcher profile, including
new ones. An install, repair or version change keeps the source it had when queued. A retry uses the current
setting. Changing the source starts no downloads and leaves verified files in place.

During preparation and when you return, **Overview** shows the last install or repair for this instance.
**Version** shows a version change on its source instance. Task Hub links back to the instance and panel.
Check the result above the file count. If the repair finished **Ready**, a rejected mirror file alone
does not require another repair. Expand the count for download details when available.
The report separates files verified in the cache from files verified after transfer.
It shows how many files came from each source, how often Launcher
tried [BMCLAPI](https://bmclapidoc.bangbang93.com/), rejected mirror files that failed verification or
retried the original source. A cache-only repair can finish without a mirror request. A cancelled or failed
attempt can include verified files, and an interrupted attempt shows the last saved counts.

The [Host CLI](../../../apps/launcher/minecraft.md) reads and changes the same setting
without a restart, including when the desktop owns the profile.

```sh
bun run --cwd apps/launcher host --data-dir /absolute/launcher-data minecraft-download-source
bun run --cwd apps/launcher host --data-dir /absolute/launcher-data set-minecraft-download-source bmclapi
bun run --cwd apps/launcher host --data-dir /absolute/launcher-data set-minecraft-download-source official
```

Until a source is saved, the owning host can supply the initial choice with
`REZICS_MINECRAFT_MIRROR=bmclapi` or `REZICS_MINECRAFT_MIRROR=official`. A saved choice takes precedence.

Mojang and loader providers still supply the catalogues, profiles, asset index, Java manifest and checksums.
For supported files with a published SHA-1, Launcher can request the client, logging files, assets, Java files,
libraries, Forge and NeoForge installers and client mappings through BMCLAPI. The mirror and its download
nodes see the requested files and your network address. Account requests, mods, modpacks and libraries
without published hashes stay on their existing routes.

Launcher checks the cache first. A failed transfer, an unrecognized redirect or a checksum mismatch sends
the download to the next source, including the original URL. Libraries retain their Maven Central fallbacks.
Only verified files replace cached copies. Cancelling stops further attempts.

The host announces BMCLAPI on the first mirror request. When a preparation downloads eligible files,
`minecraft-resources/mirror-receipts/<attempt-id>.json` in the profile records the game version and each
verified transfer's original URL, requested URL, chosen source and SHA-1. These records omit cache hits,
failed transfers and temporary redirect links. A receipt can include completed files from a cancelled or
failed preparation.

## Recover launch profiles offline

When you open a prepared instance, Launcher checks its game and loader profiles locally, even if
the version catalogue is unavailable. **Overview** and **Version** share this result. The check
does not run Java, sign in or verify other installation files.

If a profile is missing or damaged, **Open Installation** replaces **Play**. It takes you to the
recovery control without starting a repair. Cancelling a repair leaves this shortcut available
if the profile is still missing. Once the profiles match, a previous launch failure alone does
not prevent you from playing.

If **Restore launch profiles** appears, check the release and loader shown and choose that action.
Launcher restores the matching copies to the shared cache, then checks the profile chain again.
Instances using the exact same profiles can reuse them. Version selection, Java choice, worlds,
mods and version drafts stay unchanged. Retry **Play** to check the rest of the installation.
The previous failure remains in Logs until another launch.

The host requires the recorded SHA-256 of each normalized descriptor and a valid inheritance chain.
It checks all replacement sources before writing, binds the reviewed repair to the instance, selection,
profile digests and affected files, and rechecks under the shared Minecraft resource lock. Each cache
entry is written by atomic replacement. If interrupted, choose **Recheck local profiles** to identify
the remaining files. A changed or absent local source cannot supply a replacement. On **Version**,
choose **Open Installation for repair** to go to **Overview** without starting a download. Once
connected, choose **Verify and repair** to check the installation and replace missing or damaged
files.
