# Minecraft mod resources

Open a Minecraft Java installation and choose **Mod resources**. Each provider manages a separate
collection in that installation. The built-in **Yes Steve Model** provider works offline. If other
enabled extensions contribute resource collections, select one in the provider list.

## Use a local YSM model

1. Close Minecraft and wait for preparation to finish. Under **Mods**, install or enable one
   Yes Steve Model build for the selected loader and game version. Return to **Mod resources**
   and choose **Refresh**. The panel checks installed JAR metadata for `yes_steve_model` and shows
   the version and actual file name. A matching filename alone is insufficient.
2. Choose **Choose model** and select an original `.ysm` file or model ZIP outside Library storage.
   Check the destination, size and checksum. In supported ZIPs the review also shows the title
   and authors from the descriptor. Only import a model you have permission to use.
3. Choose **Import model** to copy the selected file intact. **Cancel** discards the review.
   Filter by file name or local ID. **Open folder** opens this installation's existing
   `config/yes_steve_model/custom` directory.
4. Start the game and select the model in singleplayer. The default menu shortcut is **Y** on
   Fabric and **Alt + Y** on Forge and NeoForge. Server installation belongs to the server
   operator. See the [YSM FAQ](https://yesstevemodel.github.io/en/wiki/faq/).
5. With Minecraft closed, choose **Disable** or **Enable** and confirm the proposed rename.
   Disabling adds a `.disabled` suffix. Enabling removes it after another resource check.
   The original bytes stay in the same folder.

The local ID shown in the panel is the file stem or project folder name. It helps find conflicting
names across nested collections. An enabled entry describes its filename on disk. The game decides
whether to load it. A JAR descriptor establishes the mod ID and loader format. It cannot prove that
a particular release, model or dependency set will run successfully.

## Accepted formats and boundaries

- YSM reserves separate folders for authorized, built-in, cached and exported material. Launcher
  leaves them alone and rejects imports from these locations. It never changes model permissions,
  decrypts `.ysm` files or runs resource code. An opaque package can be checked for size and digest
  only. Newer packages may require a newer YSM release. See [YSM model formats](https://yesstevemodel.github.io/en/wiki/type/).
- A modern model ZIP has a root `ysm.json` with player model, arm and texture references to included
  assets. A legacy ZIP contains root `main.json`, `arm.json` and a PNG. The import checks paths,
  entry types, bounds and checksums without extracting the ZIP. It does not render the model or
  validate every optional feature. The [project structure reference](https://ysm.cfpa.team/wiki/struct/)
  describes these layouts. Existing folder projects are detected by their layout and listed read-only.
- The host lists up to 512 resources and descends up to 16 folder levels. It limits each package
  to 256 MiB and each ZIP to 8,192 entries and 512 MiB expanded. It rejects encrypted ZIP entries,
  executable file types, nested archives and unsafe or ambiguous paths.
- The panel leaves modpack-owned resources read-only. Resolve a conflicting ID or name before retrying.
  Local models require regular files and unlinked folders. Publication requires hard links and
  never replaces a destination. If an interruption leaves linked files, preserve both names and
  inspect their contents before resolving the conflict.
- Every import and toggle requires a fresh, single-use review. The host checks the selected
  installation, matching active mod, resource provider, pack ownership and file identity again
  before publishing. A missing mod, only disabled copies or duplicate active copies block changes.
  Reopen the provider and review again after external changes.

## Duplicate an installation

**Duplicate** copies custom model files and folder projects from `config/yes_steve_model/custom`,
including disabled packages. It skips links, hidden entries and protected folders inside that tree.
YSM authorization data, settings, caches, built-in models, exports and other files outside `custom`
stay in the original installation. The filter matches names regardless of case and applies with or
without worlds. Unrelated mods keep their configuration. This is a path filter. It cannot determine
whether a model contains sensitive information or whether you have permission to share it.

The same rules apply to desktop and CLI duplication. A protected YSM path in retained pack originals
or rollback data stops duplication before the new installation appears. Use a pack without those files
to keep repair and rollback complete. World-only copies and exports read saves. A
[Modrinth pack export](minecraft.md) uses verified original overrides and excludes local game edits.
Launcher refuses to export a pack containing a protected YSM override, even when its live copy has
been deleted. Removing an override from the exported file could silently change how a pack works.
External instance scans also exclude protected YSM configuration from selectable files.

## Contribute a data ZIP collection

An extension can declare a ZIP collection for another mod, using a dedicated folder below
`config/<modId>/`. Include this contribution in a [Launcher extension](extension-sdk.md).

```json
{
  "resources": [
    {
      "id": "costumes",
      "title": "Wardrobes",
      "game": "rezics.minecraft",
      "modId": "wardrobe",
      "folder": "config/wardrobe/costumes",
      "format": "zip"
    }
  ]
}
```

The example mod ID is fictional. The host resolves the active extension and its reviewed folder
from the provider ID. Overlapping grants, YSM directories and private or reserved paths are refused.
Generic collections require a nonempty data ZIP. Only the built-in adapter accepts encrypted YSM
packages or interprets model metadata. The author supplies no native handlers, archive extractor or
filesystem callbacks.

## Verification scope

The [core tests](../../../packages/launcher-core/test/minecraft-models.test.ts) exercise the registered
service against local files, generated Fabric metadata, synthetic ZIPs and opaque fixture bytes.
The [instance lifecycle tests](../../../packages/launcher-core/test/instance-lifecycle.test.ts) cover model
duplication, mixed-case paths, aliases, both world choices and retained pack originals.
The [desktop tests](../../../apps/library/src/plugins/minecraft/models.test.tsx) cover review, cancellation,
filtering, read-only entries and token handling. These checks do not launch Minecraft, verify real
encrypted models or establish compatibility with a live multiplayer server.
