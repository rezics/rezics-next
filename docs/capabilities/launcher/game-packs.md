# Install a desktop game pack from a verified ZIP

Close the game and any other mod manager. Use the existing game data directory on Windows, Linux or
macOS. Check the game version, publisher, rights and exact source before installing. Pack review and installation
run locally without a shop session or network request. Choose the game, data directory and version
yourself. The game may load a new pack automatically the next time it starts.

## Choose the format

- **Factorio** accepts a locale mod under one ZIP folder with `info.json` and at least one
  `locale/<language>/*.cfg`. Enter the three-part game version. The first two parts must match
  `factorio_version`. The only supported dependency is the base game with an optional version check.
  The result is `mods/<name>_<version>.zip`. Lua mods need a separate review outside this tool.
  [Mod structure](https://lua-api.factorio.com/latest/auxiliary/mod-structure.html) ·
  [Data directory](https://wiki.factorio.com/Application_directory)
- **Mindustry** accepts declarative content, sprites, sound, music and translation bundles at the ZIP
  root or inside one folder. The manifest must use strict JSON in `mod.json` or `mod.hjson`. Choose a
  standalone pack without Java, scripts or required mods. Enter the numeric build such as `160.3`.
  Quote builds with a revision in the manifest. The declared minimum build must be at least 137 and no newer than the supplied build.
  The result is `mods/<lowercase-name>.zip`.
  [Mod format and locations](https://mindustrygame.github.io/wiki/modding/1-modding/) ·
  [Recognized manifests](https://github.com/Anuken/Mindustry/blob/master/core/src/mindustry/mod/Mods.java)
- **Terraria** accepts desktop 1.4 releases from 1.4.2 onward. Use a root `pack.json` with name,
  author, description and pack version. Supported files include PNG images, numbered MP3, Ogg or
  WAV tracks and localization JSON or CSV under `Content`. The pack version describes the pack itself.
  Check that its resources match your game. The result is `ResourcePacks/<original-name>.zip`.
  [Resource packs](https://terraria.wiki.gg/wiki/Resource_Pack)

Both the game data folder and its `mods` or `ResourcePacks` subdirectory must already exist.
Select the parent of that subdirectory. Choose an original directory,
without links. Launcher checks the manifest, ZIP paths, entry sizes and checksums. It leaves the ZIP
intact. It does not decode resources, resolve in-game IDs or change save files, settings or load order.
Other installed packs, including mods with different filenames, can still conflict in the game.

## Review and apply

For an admitted development shop buyer, the [pack receipt workflow](../../../examples/assets/SHOP.md#review-a-pack-using-its-exact-delivery-source)
carries the ZIP size, digest, source, licence and release into this review. Select the game data
directory and local file independently. Keep credentials out of Launcher. A local receipt cannot
grant delivery, prove the current state of an order or bypass compatibility checks.

### In desktop Library

Open the imported local installation and select **Game packs**. If a mod profile is active,
switch to **Original game** first. Choose the format and enter the installed game version.
The Library record identifies the installation. It cannot infer the game format, data directory
or version from the title.

1. Select **Choose receipt and ZIP**. Pick the private JSON receipt from the completed download,
   its ZIP, then the existing data folder containing `mods` or `ResourcePacks`. A shop preview
   without a downloaded ZIP has no receipt.
2. Compare the release, dependencies, ZIP manifest, checksum and licence. Check current access
   in the shop. The local receipt records the source at download time.
3. Confirm permission and select **Confirm destination**. Check the executable, order or subscription,
   both source paths and the new file in the native dialog. Cancel if the installation or folder is wrong.
   Select **Install pack** to recheck the settings, receipt, source and target before writing.

The host keeps local paths, payment references and file contents out of the pack comparison sent
to the window. Closing the window or changing the installation requires a new review. Use the
inventory and removal commands below before reinstalling. Library never starts the game for this step.

### From a terminal

From the workspace root, use the local file, size in bytes and SHA-256 from a
[reviewed download](../../../examples/assets/README.md#choose-releases-and-inspect-files). The example
uses Factorio. Set `DATA` to the existing game data folder and `PACK` to the source ZIP outside it.

```sh
bun examples/assets/game-pack.ts --game factorio --root "$DATA" --version 2.0.16 \
  --file "$PACK" --size "$SIZE" --sha256 "$SHA256"
```

Review the platform, game version, destination directory, name, publisher-supplied manifest details
and digest. Repeat the command with `--confirm "$REVISION"` using the returned `preview.revision`
to install. A different source, folder, digest or version needs a fresh review. Existing files are
preserved. Choose `--game mindustry --version 160.3` or `--game terraria --version 1.4.4.9` for the
other formats, substituting your installed version.

```sh
bun examples/assets/game-pack.ts --game factorio --root "$DATA" --list
bun examples/assets/game-pack.ts --game factorio --root "$DATA" --remove "$NAME"
```

Use the exact name from the inventory. Check the removal preview and repeat the removal command
with its own `--confirm "$REVISION"`. Reopen the game to inspect available content and activation.
The same operations are available as `reviewGamePack`, `applyGamePack` and `listGamePacks`
in [Launcher core](../../../packages/launcher-core/src/game-packs.ts).

## Limits and recovery

Each install uses an exclusive hidden `.rezics-<game>-<digest>-<name>.data` file in the destination and a hard link from
the final ZIP name to those same bytes. Keep both names together on a filesystem with stable file
identities and hard links. After interruption, use `--list` before retrying.

- `installed` means both names share the reviewed bytes. A removal deletes both names.
- `detached` means only the verified hidden file remains. A fresh removal review can release it.
- `changed` means verification failed. Preserve the files and inspect them manually. A replacement
  ZIP with the same digest still has a different identity. Unmanaged files have no removal action.
- `unchecked` means verifying that file would exceed the inventory read budget of 1 GiB.

The limits are 128 MiB per ZIP, 2,048 entries, 128 KiB per manifest, 32 MiB per expanded entry and
512 MiB expanded overall. The folder supports 1,024 managed packs totaling up to 1 GiB and 4,096
directory entries including receipts. [Source cases](../../../packages/launcher-core/test/game-packs.test.ts)
cover stale reviews, unsupported contents, replacements, folder links and interrupted removal.
