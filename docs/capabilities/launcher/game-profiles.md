# Portable game profiles

Open **REZICS online** and choose **Game profiles**. Private profiles load automatically.
Select the local installation to see its links and compatible options. The [application data service](../../../services/kernel/src/application-data/README.md)
requires permission for this account. Reading makes no local game changes.

## Connect two computers

On the first computer, create a separate profile. Check the suggested game name and enter an edition and patch that will help you
recognize this copy later. Review the game type, optional Subject and portable fields, then choose
**Create and link**. A second installation gets its own profile even if both editions have the same
Subject. You can also create a profile without any Subject link.

On the other computer, compare a saved profile with the selected installation and choose
**Link installation**. Check the edition, patch and ID before confirming. A different game type or
two conflicting Subject IDs block the link. The player decides whether an unlinked game matches.
The account's profile UUID is independent of a computer's installation ID. One installation can
use only one profile for that account, and a profile can have only one installation on this computer.

**Review link** offers **Disconnect locally**. This frees the link before reassignment and preserves
both the local game and its cloud data. Keep a profile until you have reviewed its journals, mod
manifest, collection memberships and cloud saves. The profile deletion review checks the current
application records. Saves reside in a separate store and retain their original profile ID.

## Choose the records to transfer

Each cloud record has its own revision. Review the two copies before choosing **Save to cloud** or
**Use cloud copy**. Backing out leaves both copies alone. If the game, link, local revision, cloud
revision or cloud generation changes during review, compare again. If delivery is uncertain,
check **Data and sync** before sending another change. A queued creation can finish after the
connection returns. Read the profiles again and explicitly link the saved ID if necessary.

- **Reading journal** compares status and rating for one visual novel. Routes and private notes
  have separate checkboxes. Leave a box clear to keep the destination's existing field and hide it
  in the comparison. Selecting routes replaces the complete list, including checks. A transferred
  empty note clears the destination. An absent note preserves it. Closing the comparison or leaving
  the window hides revealed notes. Deleting a cloud journal removes the whole cloud record.
  [Local journals and recovery](visual-novel-journal.md)
- **Player collections** transfers a title and either a manual list of profile IDs or a dynamic
  filter. Link every manual member before transfer. A missing member blocks import instead of
  silently shortening the list. Pulling replaces the selected collection in one local library edit.
  Filters run on this computer, so a dynamic collection can show different games here. Local covers,
  provider groups, favorites, history and provider exclusions stay on this computer.
  [Local collections](library.md)
- **Mod configuration** keeps one manifest for the selected loader per profile. Compare again
  after changing a provider, adding files or applying a change. Saving another loader replaces
  this profile's previous manifest.

## Reconstruct mods

Close the game. For Minecraft Java, compare the game version, loader version, managed mod sources,
release IDs, checksums, requirements and enabled states. Identified manual and pack JARs have
separate fingerprints. This inventory covers mods, without world data or pack overrides.
Use the [Minecraft controls](minecraft-mods.md) for unmanaged changes and repairs.

For a [contributed loader](mod-providers.md), compare game and loader contributions, exact provider
versions and package digests, required providers, file fingerprints and enabled order. A file ID
uses a hash of the loader's file name, so a renamed file needs review even with identical bytes.
The actual file names and generated configuration text stay local. Provider references grant no
permissions and transfer no extension switches or settings.

Missing, additional or changed artifacts block reconstruction. If the game and loader match,
choose **Collect missing files** to start or resume a [local collection](manual-mods.md). This
preserves both copies of the profile. **Save to cloud** replaces the cloud mod list with the
local one after confirmation. Review providers separately in Extensions. Check the publisher,
licence and digest for each missing release before obtaining it separately. A withdrawn artifact must remain
unresolved until an exact trusted copy is available. There is no automatic download, installation,
removal or substitution. With matching bytes, **Apply reviewed changes** confirms one operation.
For list and script loaders, review the complete enabled order, disabled files and configuration
before and after the edit. Launcher checks each installed file and provider again, writes the new
configuration atomically and keeps one exact checkpoint. Use the loader’s restore action before
another edit to return to that checkpoint. A changed configuration stops restore.

Rename loaders and Minecraft still require individual reviewed operations. Check all dependent
changes before confirming and compare again until the enabled files agree. A cancelled review
leaves completed steps in place. Reopening reads actual installed state.

The service accepts at most 512 distinct artifacts and 64 requirements per artifact, 2,048 manual
collection members and 192 KiB per record. Repair unidentified or damaged files before exporting.
A manifest contains no executable, device root, Java configuration, save data or grant.

## Verification sources

[Desktop reviews](../../../apps/library/src/main/profiles-cloud.test.ts) cover two editions on two
computers, explicit remapping, hidden journal fields, stale copies, cancellation and missing artifacts.
[Library tests](../../../packages/launcher-core/test/library.test.ts) cover replacement under revision control.
[Workbench tests](../../../packages/launcher-core/test/workbench.test.ts) cover ordered file fingerprints.

## Collect missing files offline

Choose **Task Hub → Portable mod list** and select the game on the original computer. Review
the list for the installed loader, expand the artifact count to check the contents, then choose
**Export mod list**. Save a new `.json` file. Move it to the other computer and select the
destination installation under **Portable mod list**. Choose **Choose mod list**, check the game,
loader, versions and warnings, then choose **Collect missing files**. A changed list or installation
requires another comparison. No account is required. The [collection](manual-mods.md) stays on the
receiving device when you leave Task Hub.

### Headless exchange

With the desktop closed, use the [portable manifest example](../../../examples/launcher/portable-mods.ts)
on the original host. The instance ID comes from `list-installed`. For a contributed loader, replace
`fabric` with its full extension and loader ID. Inspect the inventory before sharing. It includes
provider identities and exact file digests, but no file contents, device paths or grants.

```sh
echo '{"action":"inventory","instanceId":"game-mc","loader":"fabric"}' |
  bun apps/library/scripts/host.ts --data-dir .temp/player run examples/launcher/portable-mods.ts
```

On the receiving host, send `{"action":"collect","instanceId":"game-second","manifest":...}`
with the inventory object in place of `...`. Use the destination's local ID. This explicit request
checks the game and loader, rejects incomplete dependency lists and starts or resumes a
[manual file collection](manual-mods.md) for absent or different digests.
A provider in `providers` needs separate review in Extensions. No manifest can enable a provider.
An empty queue means no more mod bytes were requested. Check the remaining version, source and
dependency warnings before installation.

Supply the files through the manual collection. Use the ordinary reviewed import or exact release
installation for this game, then compare again. A cached JAR alone cannot reproduce a managed
release's provenance. A profile that plays today can still need a withdrawn archive, an external
game build or a particular provider to rebuild elsewhere. The inventory never certifies launchability
or backs up a game's external installation.
