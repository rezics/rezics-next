# Resource packs and shaders

From a [Minecraft instance](minecraft.md), open **Resources & shaders**. Close the game and let preparation
finish before changing files. This panel works offline and manages ZIPs for the selected instance only.

1. Choose **Resource packs** or **Shader packs** and pick a local ZIP. Review its filename, destination,
   size, file count and SHA-256 checksum. Resource packs also show their declared format. Compare the
   checksum with one from the creator when available. Use packs from sources you trust.
2. Confirm **Add resource pack** or **Add shader pack** to copy the original ZIP into `resourcepacks/`
   or `shaderpacks/`. Cancelling the review leaves the game folder unchanged.
3. In Minecraft, open **Options → Resource Packs**, move the resource pack to Selected and choose Done.
   Shaders require a compatible shader mod such as [Iris](https://shaders.properties/current/reference/overview/).
   Install the mod and its dependencies for your game version and loader, then choose the shader pack in
   the mod's video settings. A vanilla installation alone cannot load these shader programs.
4. **Disable** adds `.disabled` to a local ZIP's name. **Enable** checks the ZIP and restores the original
   name. This controls which files the game can discover. Minecraft and the shader mod manage activation
   and order. The Launcher leaves their options files alone.
5. **Open folder** reveals the existing pack directory. **Refresh** picks up changes made outside the Launcher.
   Files provided by an installed Modrinth pack are read-only here. Use **Packs** for updates and repair.

## Find a release on Modrinth

1. In the selected instance and pack type, choose **Find on Modrinth**. Opening this search form
   does not contact the service. Enter a name or leave the field empty for popular results, then
   choose **Search Modrinth**. The request includes the query, pack type and Minecraft version.
   The instance name, local paths and Minecraft credentials stay on this device.
2. Choose **Releases** on a project. Select **Review** beside a release, checking its channel,
   runtime tags, date and file size. Results use the selected Minecraft version. A release tagged
   for a shader runtime still needs that runtime and compatible graphics hardware.
3. Review the exact release publisher and ID, project, destination relative to Launcher data, size,
   SHA-512 digest and declared dependencies. The project author shown in search and the person who
   published a specific release can differ. Required, optional, embedded and incompatible entries
   use the identifiers supplied by Modrinth. Check your setup before proceeding. Launcher does
   not resolve dependencies, install a shader mod or change Minecraft options.
4. **Download and add** rechecks the exact release and publisher online and the destination on
   disk. Changes require a fresh review. It downloads only the selected ZIP, verifies the published
   byte count, SHA-512 and SHA-1, runs the same ZIP checks as local imports and checks ownership
   again before publishing. The new ZIP then appears among local files. Select it in-game.
5. **Cancel** discards a review or requests cancellation during a lookup or transfer. Switching
   tabs or losing the connection also closes discovery. A ZIP already published remains available.
   If Modrinth is unavailable or rate-limited, return to **Local packs**. Reconnect or wait before
   searching again. There is no automatic retry or background update.

The [catalog](../../../packages/launcher-core/src/plugins/minecraft-content-catalog.ts) uses public
Modrinth v2 [search filters](https://docs.modrinth.com/api/operations/searchprojects/) and
[release lists](https://docs.modrinth.com/api/operations/getprojectversions/). Only approved projects
of the chosen kind and listed releases with a matching game version and eligible primary ZIP are
available. If there is no primary flag, the first file is used as specified in the
[version metadata](https://docs.modrinth.com/api/operations/getversion/). The release author ID
is checked against the [publisher profile](https://docs.modrinth.com/api/operations/getuser/).
Requests share the launcher's [Modrinth client and rate limits](https://docs.modrinth.com/api/).
Metadata comes from `api.modrinth.com`. Downloads and any redirects must stay on `cdn.modrinth.com`
over HTTPS. The renderer receives a single-use review token. It cannot supply the download URL,
digest or destination path.

## ZIP checks and limits

The [host](../../../packages/launcher-core/src/plugins/minecraft-content.ts) reads the archive directory and
compares local entry headers. Resource ZIPs need a root `pack.mcmeta` and files under `assets/`.
The host reads up to 256 KiB of metadata into memory and checks its CRC. It recognizes the older
`pack_format` and newer [format ranges](https://feedback.minecraft.net/hc/en-us/articles/38407004270605-Minecraft-Java-Edition-Snapshot-25w31a).
Shader ZIPs need at least one nonempty [shader program](https://shaders.properties/current/reference/programs/overview/)
under a root `shaders/` directory. A ZIP wrapping a pack in an extra directory needs repackaging by its creator.

The host accepts stored or deflated entries and rejects encrypted, linked, overlapping or conflicting entries,
unsafe paths, common executable file types and Modrinth archives. It never extracts assets to disk, executes
files, compiles shaders or fetches dependencies. Structural checks and a digest cannot establish that all assets
are valid, trustworthy or compatible with the selected game. Compatibility still needs an in-game check.

- Each archive can contain up to 16,384 entries and 2 GiB of declared uncompressed data in a ZIP up to 512 MiB.
  Archive paths use the portable pack limits of 12 components and 240 UTF-8 bytes.
- The manager examines only the top level of the game directory and the selected pack folder, up to 2,048
  entries in each and 512 ZIPs including disabled files. Refresh reads file information without decoding
  every archive. Loose folders are outside the ZIP controls.
- The [native picker](../../../apps/launcher/src/main/plugins/minecraft-content.ts) keeps the source path in the
  main process. Import consumes a single review token. Selecting another file or leaving the tab releases
  the earlier review. Changes to the instance, reviewed source or relevant modpack reservations can require
  a new review.
- The instance lock serializes changes with game launch, preparation and pack operations. Import checks
  the source again, verifies the staged SHA-256 and publishes without replacing an existing name. This
  requires local hard-link support. The host refuses linked or ambiguous targets and reserves both enabled
  and disabled names for managed downloads and overrides, including missing files awaiting repair.
  If another application changes a file during an operation, stop that application and refresh before retrying.

The [filesystem checks](../../../packages/launcher-core/test/minecraft-content.test.ts) use real archives and
a temporary Launcher profile. The [desktop checks](../../../apps/launcher/src/plugins/minecraft/content.test.tsx)
exercise the panel, review lifecycle and picker boundary with fixture calls. Catalog tests use
synthetic Modrinth responses and generated ZIPs. They cover both pack types, publisher and digest
changes, unexpected redirects, cancellation and destination conflicts. They do not certify a live
Modrinth release or in-game compatibility.
