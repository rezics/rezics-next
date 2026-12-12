# Portable game profiles

Open **REZICS online**, choose **Game profiles**, select the local installation and choose
**Read private profiles**. The [application data service](../../services/kernel/src/application-data/README.md)
requires permission for this account. Reading makes no local game changes.

## Connect two computers

On the first computer, create a separate profile. Enter a name, edition and patch that will help you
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

Missing, additional or changed artifacts block reconstruction. Check the publisher, licence and
digest for each missing release before obtaining it separately. A withdrawn artifact must remain
unresolved until an exact trusted copy is available. There is no automatic download, installation,
removal or substitution. With matching bytes, **Apply next change** confirms one local operation
through the normal loader or Minecraft review. Check all dependent changes before confirming.
Compare again until the enabled files and order match. A cancelled review leaves completed steps
in place. Reopening reads actual installed state.

The service accepts at most 512 distinct artifacts and 64 requirements per artifact, 2,048 manual
collection members and 192 KiB per record. Repair unidentified or damaged files before exporting.
A manifest contains no executable, device root, Java configuration, save data or grant.

## Verification sources

[Desktop reviews](../../apps/launcher/src/main/profiles-cloud.test.ts) cover two editions on two
computers, explicit remapping, hidden journal fields, stale copies, cancellation and missing artifacts.
[Library tests](../../packages/launcher-core/test/library.test.ts) cover replacement under revision control.
[Workbench tests](../../packages/launcher-core/test/workbench.test.ts) cover ordered file fingerprints.
