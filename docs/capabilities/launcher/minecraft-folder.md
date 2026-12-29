# Import a Minecraft Java instance folder

From the Minecraft collection’s **Add** menu, choose **Import instance folder**. Close the original game and
keep its folder unchanged until the copy finishes. The desktop picker opens a single local folder. The
original stays in place. The [library](library.md) owns collection membership.

## Choose the source

| Source                                             | Folder to select                                                   | How Launcher determines the release                                                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Prism                                              | The instance containing `mmc-pack.json` and `.minecraft`           | The Minecraft component and the exact Vanilla, Fabric, Forge or NeoForge selection. Unknown components and conflicting loaders stop review. |
| PCL or HMCL                                        | One isolated game directory, often `versions/<name>`               | A single `<name>.json` or `version.json`. Recognized release labels, component patches and loader coordinates identify the game and loader. |
| Isolated game data without a complete version pair | The folder containing `saves`, `mods`, `config` or `resourcepacks` | Select an exact stable release and loader in the normal picker and confirm they match the original.                                         |

Each folder needs at least one supported data file. The metadata reader ignores inheritance paths,
download URLs and launch instructions. It cannot
reconstruct all custom clients. Bedrock, snapshots, custom loaders, multi-instance discovery and launcher
archives are outside this importer. Use the separate Modrinth importer for a `.mrpack`.

## Review the copy

Nothing starts selected. Choose individual items or a whole category. Expand **Review paths and SHA-256**
to see the relative file names, destination changes, sizes and digests. Only these files enter the new game folder.

- **Worlds** need readable Java `level.dat` metadata. The copy includes standard DAT, DAT_OLD, MCA, MCC, MCR,
  NBT, JSON and PNG files. Locks, hidden entries, scripts, embedded data packs and other formats stay behind.
  A newer recorded stable release requires confirmation. An unknown version does not establish compatibility.
  Modded worlds can need missing data or mods. Keep the original safe and check dependencies before playing.
- **Mods** are top-level `.jar` and `.jar.disabled` files. Both arrive disabled and unmanaged. Vanilla cannot
  import mods. Check the loader and dependencies before enabling a trusted JAR in Mods.
- **Configuration** includes UTF-8 JSON, JSON5, CFG, TOML, INI, properties and YAML under `config`. Launcher
  skips recognized account, credential, session, log and hook names and screens settings and world JSON
  for secret and startup fields. A filter cannot identify all private data in arbitrary mod files. Choose
  only settings and folders you trust.
- **Resource packs** are top-level ZIP files. JARs and ZIPs stay opaque. A checksum identifies reviewed bytes
  and does not establish authorship or safety.

The skipped count covers excluded entries inside the four data folders. An excluded directory counts once.
Launcher ignores all other root content, including accounts, logs, installed libraries, Java runtimes and
launcher commands. No source executable or hook runs. The new instance starts unprepared with managed Java.
[Installation, account selection and Play](minecraft.md) are separate actions.

## Verification and recovery

Review reads local data. Minecraft 1.21.1 with Vanilla or Fabric 0.16.14 can be saved entirely offline.
Other selections require the usual official catalogue verification. No instance contents go to a catalogue.

The host retains the picked path and review behind a temporary token. Picking again or cancelling invalidates
the previous request. A retry after a failed copy rechecks the reviewed metadata and files. The importer
hashes files while staging, compares the review again and checks source identities before publishing.
A changed review requires a fresh scan. A failure or cancellation before the final move discards the staged
copy. The publication step claims a vacant instance directory. Matching source path, exact selection and
selected file hashes identify the same import across retries, including after restart or archival. Use
Duplicate for another independent copy.

The source must be separate from Library storage. The importer rejects links, hard-linked files, reparse
points, non-portable paths, name collisions and mounted subfolders on a different device. Windows uses a
fixed, non-interactive system PowerShell file-attribute query for reparse tags unavailable through Node.
It receives paths as data on standard input and fails closed when attributes are unavailable.

Review allows 20,000 entries across the data folders, 16 path components and 400 UTF-8 bytes per relative
path, 4 MiB per metadata, settings, world JSON or level file, 512 MiB per other file, 2 GiB per world and
8 GiB total. Platform file-system limits also apply. Stop import is available while files are being checked
and copied. Once publication begins the final move determines the result.

[Core fixtures](../../../packages/launcher-core/test/minecraft-folder.test.ts) and
[desktop interaction tests](../../../apps/library/src/plugins/minecraft/folder.test.tsx) use synthetic folders,
metadata and file contents. They check review, isolation, cancellation, replay and failure recovery.
Real game compatibility and world entry remain part of [Minecraft verification](minecraft-evidence.md).
