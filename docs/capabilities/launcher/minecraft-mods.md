# Minecraft Mods

Open **Mods** for a [Minecraft Java instance](minecraft.md). The heading identifies the destination by
instance name, Minecraft version, loader and build. Use **Switch instance** to change destination
when the host offers other Minecraft instances. Identically named choices with the same build include
their full instance IDs in the picker and the review. Vanilla offers a link to change the loader.

The installed list and folder scan are local. Configured modded instances can receive mods before game
installation. Install the game before playing. While the game is running or Launcher is preparing it,
you can inspect the list but cannot change mods.

## Find and install a release

1. Choose **Find mods**. In offline mode, **Browse mods online** allows online lookups for this panel
   when a connection is available. Opening Mods alone does not request provider data.
2. Search Modrinth by name or try a suggested search. **Next projects** shows up to 25 more projects
   for the instance's Minecraft version and loader. Check the project ID when titles repeat.
   Open **Versions** for several projects to compare builds. Each list shows 12 at a time
   and keeps its own filters. Find older builds by version, title or release ID.
   **Stable releases only** filters every compatible release in the response,
   even when the newest builds are all previews. Use Page Down and Page Up in the filter or page
   controls. Fabric also offers the REZICS catalogue. Check each release's Minecraft version.
3. Pick an exact release. Review the destination, provider, requested mod, required changes, release IDs
   and any re-enabled mods. Inspect sizes and digests where supplied. Mods run code when you play.
4. Confirm the installation. **View installed mods** returns to the local list. **Versions** on an
   installed provider mod opens other available builds, including older ones.

Changing instance, Minecraft version or loader build discards search results and outstanding reviews.
Opening [Task Hub](tasks.md) during a confirmed install keeps the original destination and lets the
download continue there. Leaving the review for another destination requests cancellation of that attempt.
The host can finish publication
once the transaction has started. A changed plan requires a fresh review. The
[distribution owner](distribution.md#mods-and-overlay-panels) describes revalidation, transfers, recovery
and corresponding CLI operations.

## Workshop on Fabric

Open **Versions** on a compatible REZICS mod and choose **Subscribe**. This records a release
for this installation on this device. Open **Workshop** to review that release or check
subscriptions for compatible updates. Following a different version changes the reference.
**Unsubscribe** drops the reference and keeps the installed JAR, its dependencies, worlds
and your creations. No check runs in the background. Each install still verifies the exact
requirements, incompatibilities and installed revision. Review licences and changes from
the publication in the list and the dependency preview. If a required release was withdrawn,
the review identifies the missing release. Retain the last known working combination.

Before changing a working installation, close the game and choose **Pin current setup**. Check
the installed mods and required releases. The operation makes a [duplicate](minecraft.md)
including worlds, the installed ledger and game configuration. It verifies the loader, enabled
state, dependency references and file digests in the duplicate. Use up to 512 Library-managed
mods. Resolve damaged files, duplicate IDs and unmanaged or pack-owned JARs before pinning.
Leave the named copy unchanged. Pinning a later setup keeps previous installations in Library.

**Recover pinned setup** verifies that combination again and creates a separate installation.
The current installation and its newer progress remain available. No catalogue or mod download
is needed. Restore archived copies locally first. A game or loader may still need preparation.
The subscription list (up to 128 projects) and pin reference live in the local Library UI profile.
Clearing those preferences leaves all installation files in place.

### Prepare a release

Import a Fabric JAR you can distribute. In **Workshop**, open **Prepare a Fabric publication**.
Choose the JAR, declare its public HTTPS URL, package and release IDs, publisher, licence and
changes. Include up to 16 exact REZICS dependencies. Check the generated package and release,
size and SHA-256 against your build. The document stays local until you give it to a curator.
[Curator publication](../../../services/kernel/src/launcher/README.md) checks authority, game
compatibility and dependency availability before accepting the release. Use the
[extension workflow](workbench.md) for a new game integration or loader.

## Check for updates

**Check for updates** reads up to 20 provider release pages per batch, one at a time. Use the installed
filters to narrow the selection. **Continue checking** advances to the next batch. **Stop checking**
prevents further requests after the current one. The check downloads no JARs.

Modrinth suggestions consider all stable releases in the compatible version response. REZICS suggestions
require an exact Fabric game match across the project's release pages. A partially checked project
keeps its cursor and best match until you continue or change the installed selection. The checked count
and suggestions include only completed projects. Launcher compares one to five
numeric components with up to nine digits each, treating missing trailing components as zeros. It suggests
a different release only when its version compares higher than the installed version. For qualifiers,
custom labels or other builds, inspect **Versions** directly. An empty suggestion list does not guarantee
that every mod is current. Each suggestion needs its own review and confirmation.

## Manage local files and dependencies

Filter by name, version, mod ID, file, source or state. **Needs attention** includes managed file issues,
unidentified or ignored files and repeated active mod IDs. Duplicate warnings retain all involved filenames
even when a filter hides a row. In the default view, **Refresh** and **Rescan files** both reread the
installed records and folder.

**Mods folder** counts top-level `.jar` and `.jar.disabled` entries before filters. A managed filename
can still be damaged. A missing file can still have an installation record. Check **Installed mods**
for repair options. The folder must exist before you can open it. Installing a mod creates it even
before Minecraft is ready to play.

The field kit’s **Local mod files** view scans just the folder. Select **Manage mods** to switch
instances, import a JAR or check managed files without changing your saved view. **Restore default
Mods view** clears this instance’s Mods view preference and leaves the files alone.

- **Modrinth and REZICS** manage exact provider releases. Expand **Files and dependencies** for the
  recorded file, IDs, requirements, conflicts, reverse dependencies and expected digest when available.
  Enabling or disabling one mod may affect others. Review grouped changes before applying them.
  **Repair mod** downloads the installed release again when the online catalog is open.
- **Import JAR** opens a local review before installation. Keep the original file for offline repair.
- **Manual files** already in the instance's mods folder can be inspected and toggled when eligible.
  The host checks the scanned revision. Rescan if a file has changed. Linked or ignored files cannot
  be toggled here.
- **Modpack files** appear in the inventory under their pack owner. The manual toggle cannot change them.

### Recover a blocked launch offline

Choose **Open mods** from the failed launch and confirm the instance in the Mods heading. **Blocking Play**
isolates enabled managed files that failed the host's checks. **Needs attention** also lists disabled files
and other warnings. Check permissions or file links first for an unavailable file.

For a damaged or missing provider file with a recorded digest, choose **Repair from JAR** and select an
exact copy of that release. The host checks the file locally and preserves the provider, dependencies and
enabled state. A different build bearing the same name and version can fail this check. Cancel or choose
another file without changing the installation. Missing package details require a fresh installation.
For a local import, choose **Choose original JAR**.

Use **View installed mods** to see the restored file in the full list. When the blockers are gone, retry
**Play**. Logs keep the earlier outcome for comparison. A successful file check cannot guarantee runtime
compatibility.

### Trace a local Fabric requirement

**Needs attention** shows active files requesting an ID without an active match and the disabled
candidates for that ID. The requester names the first match. Search for a required ID to compare
the candidates, including files that provide an alias. Check the declared version alternatives
against the file version. A manual toggle shows a review when active mods request an ID the file
provides, or when enabling a file with its own requirements. Confirm the instance and filename.
Only enable JARs you trust. If you cannot find an ID, check the publisher's instructions.

**Undo** in **Mods folder** reviews the latest manual toggle in this instance, even after switching
instances, filtering out the file or restarting. Check the filename, timestamp and instance, then
review the current requirements before confirming **Enable file** or **Disable file**. Cancel keeps
Undo available. Use **Rescan files** after outside edits. A replaced file or changed ownership can
remove the action. An occupied destination blocks the rename.

The instance stores one revision and timestamp outside the game folder. A new manual toggle clears the
previous action before renaming. An interruption can leave no Undo. Rescan and review the current
file names before retrying. Undo changes one file once. It does not roll back other mods, versions
or worlds.

The folder and local import review use [Fabric manifest](https://docs.fabricmc.net/develop/loader/fabric-mod-json)
schema 1 client and universal declarations. The scan compares required `depends` IDs with top-level
IDs and `provides` aliases. An active match takes precedence over a disabled file. Runtime IDs
(`minecraft`, `java`, `fabricloader`), optional dependencies and server-only manifests are excluded.
Diagnostics consider the first 128 entries per field, up to 16 version alternatives of 128 characters
each and up to eight active requesters. Invalid or oversized entries can be omitted.

These hints do not evaluate version ranges, nested JARs or loader overrides. They cannot determine
compatibility, install prerequisites or prevent play. Managed provider requirements retain their own
review and enforcement. Other loaders retain their existing inventory and provider checks.

## Review a local JAR

1. Choose **Import JAR** and **Choose JAR**. The native picker selects one local file. The host
   reads the loader manifest, checks the file size and calculates SHA-256. This inspection uses the
   committed installation records without running recovery, extracting the archive or writing files.
2. Check the instance name and ID, Minecraft version, loader build, mod IDs, release, size, digest and
   managed filename. A matching local ID replaces its previous version. The review shows the previous
   enabled state, IDs, filename, size and SHA-256, or marks the old file missing. The new copy is enabled
   even when its predecessor was disabled.
3. Resolve any reported conflicts and choose the JAR again. Launcher checks known managed requirements,
   recorded conflicts, occupied destinations and repeated IDs in identified active JARs. It lists active
   files it could not identify separately. This check cannot establish the safety of the code, infer
   every dependency or guarantee compatibility with the game. Check those details with the publisher.
4. If you trust the file, grant permission for it to run code when you play. Choose **Install and enable**.
   Choosing another JAR clears permission. **Cancel** discards the choice or requests cancellation before
   journal publication. Once publication starts, Launcher finishes or recovers the transaction.

The desktop keeps the selected path in the host. A single-use token binds the confirmation to the
instance and the reviewed selection. The host checks the source identity, the SHA-256 and manifest of
the staged copy, instance metadata, installed records and destination files before publishing. If these
change, choose the file again. The [Host CLI](../../../apps/library/minecraft.md#review-and-install-mods)
retains its explicit single-import command.

## Checks

The [focused tests](../../../apps/library/src/plugins/minecraft/mods.test.tsx) use synthetic instances and
a test desktop API. They exercise destination changes, delayed responses, provider review identity,
update suggestions, local file revisions, permission, dependency changes and offline access.
[Desktop RPC tests](../../../apps/library/src/main/plugins/minecraft-jar-review.test.ts) cover native picker
results, one-use tokens and cancellation. [Core tests](../../../packages/launcher-core/test/minecraft-jar-review.test.ts)
use synthetic archives and real local transactions. These tests do not launch Minecraft, query live providers
or operate the native picker.
