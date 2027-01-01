# Online package distribution

REZICS owns curated package identity, releases and compatibility. The Kernel exposes published lists and exact
release reads. GitHub Releases and other configured HTTPS origins can own artifact bytes. The client selects
an exact release, checks compatibility and the digest, and updates the selected instance using staging and
recovery. A withdrawn release disappears from new online installs. Existing local files remain under the
player's control. The first Launcher add-on format is a declarative Overlay panel. Fabric, Forge and NeoForge
instances can browse and install exact versions from Modrinth and import local JARs with compatible metadata.
The curated REZICS Minecraft releases target Fabric. See the
[Kernel catalogue contract](../../../services/kernel/src/launcher/README.md) for publication and withdrawal.
For a signed workbench listing, follow [extension publication](../../../services/kernel/src/launcher/README.md#publish-a-workbench-extension)
and [reporting and retirement](../../../services/kernel/src/launcher/README.md#report-and-retire-an-extension).
The [GitHub extension installer](github-releases.md) works independently of this catalogue.
See the [capability inventory](workbench.md#capabilities-and-gaps) for remaining work.

The Launcher renderer ties each catalogue result and continuation to the requested selection and cursor.
Changing either starts a fresh read. Retrying the same read can retain the last result for those operands.

For a local Factorio, Mindustry or Terraria ZIP, use the [game pack installer](game-packs.md).

## Download locations

Review the preferred download origin and any ordered mirror origins for every selected add-on or
native game build. The shared [artifact reader](../../../packages/distribution/ARTIFACTS.md) supports an
exact GitHub Release and other public HTTPS file hosts. Reordering, adding or removing locations
changes the installation revision. Confirming an old revision requires a fresh review.

The transfer progress names the active origin. If the first copy is unavailable or its bytes fail
verification, Launcher can try another reviewed location. All attempts share the published
size and SHA-256. Only a verified file can move from staging to the selected installation. Cancelling
stops further attempts. No temporary redirect URLs appear in the review or progress.
Modrinth packs and signed workbench extensions keep their own provider checks.

## Open-source games

A curator can publish an exact native-game release with a declared source licence, a public GitHub repository,
a full commit ID, and one to four executable builds. The catalogue retains the source declaration and SHA-256
for each build with the immutable release. The review links to the exact source commit and displays the publisher,
version, licence and selected build digest. The catalogue verifies curator authority and the Launcher verifies
the delivered bytes against that record. Source-to-binary build attestations are a separate qualification.
[Artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations)
The optional visible Subject link uses the current catalogue identity seam. Install rights and any tradable
items have independent admission in their owning modules.

**REZICS online → Open-source games** and the Library host list exact versions and their platform and architecture pairs.
Select an exact release and confirm the build matching the current Linux or Windows x64 or arm64 host. This
lane accepts a standalone executable or a [multi-file ZIP with a block index](game-builds.md). A game uses its instance game folder as its working
directory and its `saves` subfolder for Launcher-managed saves. Review performs no artifact download.
Confirming reads the exact release again and rejects changes to the review. Launcher verifies size and SHA-256
in staging. After a transfer it rechecks the reviewed package and release before committing an
installation or online repair. A withdrawal, changed offer or unavailable catalogue stops publication
and leaves the download available for review or discard. Repair from intact local files stays offline.
Launcher publishes the verified game tree, private recovery copy and instance record together. Replaying the same
install returns the existing instance. Another release is a separate explicit install. The profile retains one
private verified copy per installed release. Where the filesystem supports copy-on-write, Launcher can share
storage blocks with the executable. Launch reads one executable to verify the pinned digest.

### Declaring saves

A native artifact can include `saves` with `directory`, `format` and `portable`. For example,
Linux can declare `{"directory":"saves/linux","format":"puzzle-1","portable":true}` and
Windows can use `saves/windows` under the same release. Use `saves` or one portable child
directory. Match the format across builds only after verifying that each can load the other’s saves.
Keep unrelated files outside it. This declaration is part of the exact release review. The Web
activation proof contains only platform, architecture, byte count and SHA-256. No declaration or
`portable: false` keeps backups local. See [player controls](saves.md#publisher-declared-native-saves).

### Manage local storage

Open **Storage** on an installed game. A local review compares each managed file with the verified release.
The byte estimate uses allocated blocks where available. Copy-on-write and other sharing can reduce space freed.
Close the game before confirming. Storage actions require a fresh review when the installation changes.

- **Archive** hides a game and keeps its data. Restore it from **Archived instances** without downloading.
- **Unlink game** removes an external shortcut. The external installation and its saves stay in place.
  **Relink game** reuses its local record if the executable is still available.
- **Move game** copies the game folder, including saves, into a separate game directory in the selected
  location. The local record switches only after verification. Original personal files stay on the old
  volume. If copying stops, select the same destination to reuse matching files. Move conflicting files
  aside before retrying. Do not discard the original until the copied saves open correctly.
- **Uninstall** retains saves, modified files, settings, and history. Only unchanged release files and their
  verified recovery copies qualify for removal. **Reinstall** in **Archived instances** reviews that exact
  published version again and restores missing files without overwriting retained data. A withdrawn release
  cannot be downloaded. Backups and personal files stay on disk.
- **Finish cleanup** reviews source files left after an interrupted move or uninstall. Unavailable drives
  must be connected again. Linked paths, modified indexes and mismatched files never authorize removal.

### Pause and resume

There is no game-specific size or duration limit. Publication, Web handoff and Library use positive
safe integer byte counts. The filesystem, provider and available storage still matter. Review estimates
the additional space for the executable and recovery copy after accounting for retained bytes. Library
rechecks space before transfer. It can stop for insufficient space or an inactive source.

Use [Task Hub](tasks.md#resume-a-game-download) or the [Host CLI](../../../apps/library/packages.md#resume-or-discard-a-download)
to find, resume or discard an interrupted installation or repair. The profile stores the partial file
separately from installation staging. The local index identifies its package, release, version, platform,
architecture, size, checksum and repair target where applicable. It holds no download URLs, Web tickets
or install authority. Listing and confirmed discard work offline. A discard checks the observed file
revision and never queues behind an active transfer.

A new attempt checks the current release and [requests the missing bytes](../../../packages/distribution/ARTIFACTS.md#resumable-files).
An origin without range support may send the entire file again. A completed download interrupted during
verification can be checked locally after review. Only a file with the exact published size and SHA-256
can become the recovery copy. The staged playable copy is checked separately.

### Repair

Choose **View release in catalogue** on an installed game to check its exact receipt independently
of **Other compatible versions**. Check the release ID, compatible build, change notes and transfer size
before choosing **Review install**. Each version installs alongside the original and keeps separate saves
and settings. Installing a new version does not copy mods or replace the old version. Use
**Switch installed version** to return to another copy, including after a failed update.

**Stable** suggestions follow the publisher's channel and rollout. An unconfigured stable channel can
suggest the newest compatible stable release from the first page. **Preview** and **Test** require an
explicit choice per installation. **Pin this version** turns off suggestions. Browsing remains available.
These choices never install an update. A page without compatible builds can still have a next page.
The host exposes `installed-game-releases` and `set-game-update-channel` for the same decisions.

Close the game and choose **Verify game files** to check every publisher file and the recovery copy
against the installed build offline. The check skips saves and personal files. It requires a matching
file index for ZIP builds and reports a missing or damaged ZIP separately. You can cancel even while
checking a large file. The report groups missing, changed and blocked files and shows up to five
examples. Move links or conflicting folders aside before checking again.

Play checks the pinned executable before starting a process. A missing or damaged executable leads from Logs
to **Repair game**. Back up edits to publisher files before confirming repair. Repair verifies the local
recovery copy before replacing publisher files, so it works offline and after the release is withdrawn
when the recovery data is intact. If the copy is unusable, Launcher can fetch the exact still-published
build with the same pinned size and SHA-256. The instance ID, save history, current saves and independent files
remain available. The previous failure remains in Logs. The Host exposes the same review, install, report and
repair commands.

### Web release handoff

The package path and alternatives for an unavailable release list published versions. When versions match,
each choice shows a short release reference and uses the same reference in its link name. Copying the
reference gives the exact release ID. The selected release page names the game and version first. Open
**Continue on a computer** below the downloads to check or copy the full release ID and each platform
and architecture’s SHA-256 checksum. A copied build link opens a public Web release page. Its fragment
identifies the version, platform, architecture, byte count and digest. It contains no activation ticket.
An unmatched fragment stops handoff. Choose a published build explicitly to start again. If the system
has no handler, the original direct downloads remain available.

On the existing exact Web release page, a signed-in account with the explicit Global Context grant
`gate:launcher_release_handoff` can prepare a link and then choose **Open in REZICS Library**. The browser
passes the exact Subject, package and release IDs to the installed app. A short-lived Kernel ticket binds
that address to its version and published build identities. The release page keeps its platform-specific
HTTPS downloads, byte sizes and SHA-256 digests available. Preparing the link requires no purchase.

The Windows installer registers `rezics-install` for system activation. A cold or warm activation opens the
existing installation Review for the exact compatible build. For a copied build link, Library also
compares that specific selection to the compatible build in the resolved ticket before review or
receipt lookup and again at confirmation. A mismatch stops the request. Launcher checks the ticket and live release
again at confirmation before transferring bytes. An expired or mismatched link, a withdrawn release awaiting
installation or an unsupported platform and architecture stops that handoff. After confirmation, Launcher
opens that installation's existing release receipt. A valid matching link can reopen the same receipt,
including after withdrawal. The installed game's receipt remains reachable from its local catalogue panel.

## Mods and Overlay panels

Modrinth mod and pack operations share the profile host's request state. After a Modrinth `429`, the host
uses `Retry-After` or the API reset header and reports when to retry. An interval of ten seconds applies when
neither header supplies a valid interval. An early retry returns the remaining delay locally. Catalogue and CDN
requests keep independent intervals. Service outages, missing releases and local verification failures have
distinct messages. Users retry the operation explicitly, and a failed request leaves the installed state in place.
[Modrinth rate limits](https://docs.modrinth.com/api/#ratelimits) ·
[Modrinth App response handling](https://github.com/modrinth/code/blob/0444aa6d1f98d017b8bd608c06796f973093c805/packages/app-lib/src/util/fetch.rs#L265-L289)

The desktop and Host CLI browse the same categories and exact releases. Both review the planned changes
before applying them. The preview binds dependencies and artifact hashes to the selected instance and
installed state. Installation resolves the plan again before downloading. The installed list opens the
available versions for each REZICS package or Modrinth mod, and identifies the current release by its
provider ID. The review shows when replacing a disabled release will enable the replacement.
When the catalogue no longer exposes the selected, required or installed REZICS release, the command
identifies that exact package and release. For a missing requirement, review a release whose required
versions are published. A catalogue outage is reported separately from an unavailable release.
The CLI also lists installed
Overlay panels in order and uses the listed revision to enable, disable or remove the selected release.
[REZICS package commands](../../../apps/library/packages.md#rezics-packages-and-overlay-extensions)

The Modrinth version picker previews the requested release and required managed changes before it downloads
any JARs. It shows new installs, version replacements, re-enables and reinstalls. Confirming checks the same
instance, installed state, exact releases and artifact digests again. A changed plan requires a refreshed
preview before Launcher stages files.
When a Modrinth requirement names a project and the plan keeps its already enabled release, Launcher
checks that JAR and its retained requirements using their recorded fingerprints.
The Host checks during review, before downloads and again after
downloads finish. A missing or damaged dependency directs the player to repair the named mod. A failed
check keeps the previously installed releases and leaves unrelated mod files outside this check.
[Modrinth App's installed-project handling](https://github.com/modrinth/code/blob/0444aa6d1f98d017b8bd608c06796f973093c805/packages/modrinth-content-management/src/install/mod.rs#L146-L162)

For reviewed Modrinth and REZICS installations, the desktop shows the current package, its position in the
review, and received bytes out of the published size. Separate states cover checking release metadata,
verifying the downloaded file, preparing the change, and publishing it. The desktop can cancel before
publication. The Host CLI accepts an interrupt at the same boundary. Cancelled work removes its staging
files and leaves the previous installed release and enablement available. The desktop keeps the review open for
another confirmation. Once Launcher starts writing the transaction journal, it finishes or recovers that
transaction. Prism likewise reports transfer progress and retains the old resource until the replacement
download succeeds.
[Prism resource download task](https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/ResourceDownloadTask.cpp#L92-L127)
For one new Minecraft mod in a reviewed plan, the Host reports available bytes on the target volume
and the staging floor for the downloaded JAR, the staged successor and the publication copy. The floor
rounds each copy up to an allocation block. Confirming the same review measures available bytes again
immediately before transfer. Insufficient space blocks the download, and players can refresh the measurement
after freeing space. The transaction publishes by same-volume rename. When the filesystem cannot report
free space, the review shows that state and the usual filesystem checks apply at install time.

The Host CLI can browse those releases, review and apply the same install and state plans, or import,
repair and remove managed mods. A command that changes mods refreshes the open desktop Mods panel
for the affected instance. [Minecraft mod commands](../../../apps/library/minecraft.md#review-and-install-mods)

The Mods panel shows missing, damaged and unavailable files managed by Launcher. Before starting a modded
instance, Launcher checks enabled managed JARs and links a detected problem to Mods in the launch report.
Enabling a managed mod can enable its installed requirements. Disabling a managed mod can also disable the
enabled mods that depend on it. When several mods need to change, the Mods panel lists their names and versions
for confirmation. The Library host binds the review to the instance, requested state and installed records.
If these change, review the new plan. Enabling checks the required installed releases and files, and applying
the plan puts the related state changes in one package transaction.

Provider repair downloads the installed release again by default. With a player-selected JAR it stays
offline and requires the installed size and SHA-256 or SHA-512 digest. The host checks the staged copy
before reading its mod metadata. Local imports require the original JAR for repair. The operation
checks the expected bytes and mod IDs, keeps the selected release, and preserves dependency rules and
enabled state. A missing fingerprint or list of mod IDs blocks Play and requires a fresh installation.
An interrupted mod change rolls back only files that match its staged copies and protects unrelated files.

The Mods folder view inspects top-level JARs for the selected loader. It identifies files using the Launcher
and Modrinth pack ledgers and shows manual files alongside pack files. It marks disabled files, skips reading
linked archives, and lists exact file names for repeated mod IDs from active archives. These results help the
player investigate loader failures. If the loader logs a duplicate-mod error, Logs opens the Mods panel.
Players can disable a manual JAR directly from the duplicate warning and re-enable it from the file list.
The Host checks the scanned file revision and uses the `.jar.disabled` name while the game is closed.
Both names of a Launcher or pack JAR remain under their package owner. The destination must be free or
refer to the same file after an interrupted change. The operation uses an exclusive hard link and then
removes the old name, preserving the JAR bytes. A rescan allows retry after interruption. Players can
open the Mods folder in their file manager, including on filesystems without hard-link support.
The CLI can scan and change manual files through the same Host.

An Overlay panel artifact is a UTF-8 JSON document of at most 16 KiB. Its title and text appear in the bundled
panel component. An optional destination is one of `info`, `guide` or `community`. Installations retain
both the published artifact digest and a digest of the saved panel content. Extensions distinguishes a missing
or damaged panel from one outside the display limit. Launcher hides panels missing either digest.
Repair fetches the exact installed release, checks its published size and digest,
and preserves its local enablement and position. A withdrawn release, changed digest, or stale repair request
leaves the installed record in place.
Overlay displays the first eight usable enabled panels in Extensions order. Players can move a panel up or
down. The Host CLI can submit the entire desired order. Both operations check the reviewed membership and
order before saving, and preserve enabled states and exact releases. Reordering, disabling and repairing
panels refresh the current session. Moving views within the same container is also supported by VS Code.
[VS Code view placement source](https://github.com/microsoft/vscode/blob/60385084191c4017b47890036eabef4a92e1b570/src/vs/workbench/browser/parts/views/viewPaneContainer.ts#L1010-L1043)
Game startup reads the committed extension ledger while downloads run. Each successful edit publishes its
committed panels to the current session. An edit that completes during the startup read takes precedence in the
first snapshot. The game and built-in Overlay controls remain available if the extension ledger cannot be read.
While a snapshot write is pending, Launcher combines subsequent updates and sends the latest state when the
write completes. A pending update stays scoped to the sidecar and its game session.

```json
{
  "schemaVersion": 1,
  "title": "Guides",
  "text": "Find guides for the active game.",
  "destination": "guide"
}
```
