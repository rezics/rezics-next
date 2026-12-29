# Play with a Thunderstore profile

Open an imported local game in **Library → Mod profiles**. You can create and inspect profiles offline.
Saving a profile leaves the game untouched. Choose the packages for this installation and review
the setup before switching. Check the game, build, loader and publisher first. Mods execute with your access
to the computer. A checksum verifies bytes and cannot establish compatibility or trust.

## Create or import

- Choose **New profile**, enter the community from the package page and give the profile a new name.
  Select the Windows BepInEx pack, mods and their dependencies with **Choose ZIPs**. Check the
  publisher namespace against the source. A renamed ZIP may need a namespace entered by hand.
  Use **Package page** for a missing version and **Add more ZIPs** after downloading it.
  Only an explicit link opens Thunderstore in your browser. Launcher never fetches these ZIPs.
- Choose **Import .r2z** for a share made by REZICS with the recipe below. Other manager exports,
  share codes and disabled package records need a new profile from the original ZIPs. Review the
  pins and use **Read file** before including any optional settings. Choose **Collect packages**,
  then **Choose file** for each missing ZIP. [Task Hub](manual-mods.md) keeps verified files across
  restarts. A draft and its file choices last only in this window. After a restart, select the same
  share and collect again to reuse the files.
- Choose **Review profile**. Check the files, package versions and hashes. A shared profile can
  differ locally if you leave out a setting. Expand **Settings included in exports** to opt in
  file by file. Use **Read file** to check the contents for credentials and machine paths. Choose
  **Update review** after a change. Importing a setting leaves it private by default.
  **Save profile** rechecks all inputs and creates a separate folder. Existing profiles stay intact.

**Check files** reports the installed files and the ability to rebuild independently. A manual
collection may be missing even when the profile is usable. **Rebuild a copy** starts from the saved
share under a new name. If private settings prevent an exact rebuild, keep the installed profile.
**New profile → Starting settings** can copy those settings within the same community.

Choose **Export profile** and read the selected settings again before sharing. **Save .r2z file**
writes a new file with the locked package list and selected settings. It excludes the package ZIPs,
per-game switches and later session changes.

## Choose what Play loads

Use the Windows Unity executable in its own working folder beside its matching `_Data` directory.
This workflow supports the [BepInEx Windows layout](https://docs.bepinex.dev/articles/user_guide/installation/index.html)
with a core DLL, `winhttp.dll` and `doorstop_config.ini`. Keep the game and Launcher data separate.
Back up and move any existing loader first. Close other mod managers and game updaters.

1. The **Play** button names the active profile or the original game. Saving or viewing a different
   profile leaves that choice in place. Check the community when names repeat. Switch individual mods
   on or off. Required dependencies follow their consumers. The selected count includes the loader.
2. Choose **Review switch to** for another profile, **Review changes to** for edits or **Review current
   setup**. Compare **Current** and **Proposed** for this game. Check the executable, packages, files,
   omitted platform files and **Setup folder**. Choose **Use profile** and confirm the native prompt.
   Cancelling the prompt leaves the review open. **Back** returns to your package choices. If the active
   selection changed, review again. After confirmation, check the profile on **Play** and the enabled count.
3. Choose the correct [session tracking mode](local-game.md#when-another-program-starts-the-game) and
   press **Play**. When another program starts the actual game, track the child processes or confirm
   closure manually. A [Steam shortcut](steam-shortcuts.md) and the terminal use direct tracking.
   Use them only if the selected executable stays open for the whole game.
4. Close the game and let tracking and automatic backup finish before switching. **Switch to original
   game → Use original game** stops loading this setup. The last confirmed choices for each profile
   and game remain available for review. Switch back to original before moving the installation,
   changing its save location or using protected play.

### Files and recovery

Launcher keeps each setup outside the game directory on the game's volume. It uses the local instance
folder when possible. For another volume it uses a sibling of the game folder. This requires write
access, stable file identities, hard links and room for a separate copy per distinct file selection.
The setup folder is named `.rezics-bepinex-<digest>`. It retains generated settings, logs and caches
for that selection. Switching leaves the other setups on disk.

At launch the host checks the approved executable, recorded Steam build when available, reviewed
package tree and prepared files. It reserves the installation, records the session, moves the
`BepInEx` directory into place and links the configuration and then the loader. When tracking and
backup finish it removes the owned links in reverse order and moves the directory back. A modified
loader or plugin blocks the next modded launch. A game update may require a fresh review.

After an interruption, close the game and helpers before confirming closure. Open **Mod profiles →
Recover files**. Launcher checks identities before returning files. If a file was replaced, preserve
both copies and resolve the conflict before retrying. Keep the session record and original registration
in place. Once recovery completes, review the setup or switch to the original game.

## Use the host

The [headless Launcher host](../../../apps/launcher/host.md) exposes the
same profile store and Play selection. Use the commands below with your local profile.

| Command | Input and result |
| --- | --- |
| `list-thunderstore-profiles` | Lists community and profile names. |
| `read-thunderstore-profile` | Pass `community` and `profile`. Include `instanceId` for that game's remembered custom `previousRoots`. |
| `preview-thunderstore-play` | Pass `instanceId` and `selection`. Use a community, profile and roots as shown below, or `null` for the original game. |
| `select-thunderstore-profile` | Add the returned `revision` to the same request only after reviewing the files. This authorizes the selection for subsequent launches. |
| `recover-thunderstore` | Pass the instance ID after closing all processes and confirming any interrupted session in the desktop. |

For example, use the following selection after creating the profile below. `roots` lists the exact
mod pins to enable. The loader and all required dependencies follow automatically.

```json
{
  "instanceId": "<imported installation ID>",
  "selection": { "community": "riskofrain2", "profile": "co-op", "roots": ["Example-Team-Compass-1.2.0"] }
}
```

## Review the local ZIPs

Save a request as `.temp/thunderstore.json`. Replace the illustrative names, versions and absolute
paths below with your own. Include all the dependencies listed by the selected packages and their
dependencies. Put the packages you want in `roots`. In this example the mod depends on the loader.

```json
{
  "community": "riskofrain2",
  "profile": "co-op",
  "roots": ["Example-Team-Compass-1.2.0"],
  "packages": [
    {
      "pin": "Example-Team-Compass-1.2.0",
      "file": "/home/player/Downloads/Example-Team-Compass-1.2.0.zip"
    },
    {
      "pin": "bbepis-BepInExPack-5.4.0",
      "file": "/home/player/Downloads/bbepis-BepInExPack-5.4.0.zip",
      "loaderRoot": "BepInExPack"
    }
  ]
}
```

- Use an exact `Namespace-Name-major.minor.patch` pin. A namespace can contain hyphens. Use letters,
  digits or underscores in the package name. Each ZIP must contain `manifest.json`, `README.md` and
  `icon.png` at its root. The manifest supplies the package name, version and exact dependencies.
  You supply the namespace and community. Verify both against the source of the download.
- Supply an optional lowercase `sha256` on each package when you have a trusted digest. Without one,
  the review shows the observed digest and `pinned: false`. A digest confirms the bytes you reviewed.
  It cannot establish publisher identity or code safety.
- Set `loaderRoot` only on the loader itself. Use its exact internal directory without a trailing slash.
  Use `.` when the loader files are at the ZIP root. The host strips a folder prefix and keeps files
  such as `winhttp.dll` inside the profile. The loader needs a DLL under `BepInEx/core`. If no selected
  package depends on the loader, include it in `roots`.
- Choose a new lowercase profile name. Community and profile names start with a letter or digit and
  can include hyphens and underscores, up to 64 characters. Use original files and folders without links.

Run the [example](../../../examples/launcher/thunderstore.ts) from the workspace root with the desktop
closed for this data directory. It uses `host.core.thunderstore.review(request)`. Only the packages
reachable from the roots are opened. Missing pins, incompatible versions, custom installers and
conflicting paths stop the review. There is no automatic upgrade or download.

```sh
bun apps/launcher/scripts/host.ts --data-dir .temp/player run examples/launcher/thunderstore.ts \
  < .temp/thunderstore.json
```

Check `preview.directory`, the dependency list and SHA-256 for each package, every source and destination
in `preview.files`, and `preview.portable.config`. Ordinary plugins, patchers, core and monomod files
go under `BepInEx/<folder>/<Namespace-Name>/`. The first recognised folder sets the route. Otherwise the
basename goes under plugins, or monomod for `.mm.dll`. Package config defaults share `BepInEx/config/`.
Two packages claiming one path block publication even if both provide the same bytes.

## Create the reviewed profile

Pass the reviewed `preview.revision` separately. The host calls
`host.core.thunderstore.apply(request, revision)`, reads the inputs again, checks the revision and
stages the complete folder before publishing it. Changed inputs require another review.

```sh
REZICS_THUNDERSTORE_REVISION='<reviewed revision>' \
  bun apps/launcher/scripts/host.ts --data-dir .temp/player run examples/launcher/thunderstore.ts \
  < .temp/thunderstore.json
```

Look in `applied.directory`, under `thunderstore/<community>/<profile>` in the Launcher data directory.

| Output        | Contents                                                                                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `overlay/`    | The isolated BepInEx tree, plus root files from the loader. Choose a setup separately for Play.                                                               |
| `lock.json`   | Exact versions, dependencies, archive and file hashes, file actions and the review revision. Keep the original ZIPs for offline reuse.                         |
| `profile.r2z` | A portable ZIP with a locked `export.r2x` manifest and only the config files explicitly selected for export. The receiving player obtains the ZIPs separately. |

## Receive a shared profile

Inspect a local `profile.r2z` before choosing any packages. This example reads the archive with
`host.core.thunderstore.inspect(file)` and prints the community, profile name, pins, config paths
and hashes. To read one UTF-8 file privately, add `"showConfig": "BepInEx/config/Compass.cfg"`
to the inspection request. Treat the text as untrusted.

```sh
echo '{"inspect":"/home/player/Downloads/profile.r2z"}' | \
  bun apps/launcher/scripts/host.ts --data-dir .temp/player run examples/launcher/thunderstore.ts
```

Check the exact ZIP size and SHA-256, dependencies and loader root for each pin. The shared
manifest also fixes the roots, dependency traversal order, layout recipe and expected file tree.
The share cannot choose a local source path. The host checks the exact ZIP digest even when a
different download has the same package name and version.

To collect the ZIPs over several sessions, start a [manual file collection](manual-mods.md).
This reads the locked requirements and returns a job with the missing IDs and source pages.

```sh
echo '{"acquire":"/home/player/Downloads/profile.r2z"}' |
  bun apps/launcher/scripts/host.ts --data-dir .temp/player run examples/launcher/thunderstore.ts
```

After supplying the files, save a receiving request like this with the returned job ID. Use the
review and apply commands above. To use existing ZIPs directly, replace `job` with a `packages`
array of local pins and paths. The host takes the loader root from the recipe. Check it during
review. A contradictory local loader root or SHA-256 stops import.

```json
{
  "community": "riskofrain2",
  "profile": "friends-copy",
  "importProfile": "/home/player/Downloads/profile.r2z",
  "job": "JOB"
}
```

The first review uses local package defaults. To accept particular settings, add
`"importConfig": ["BepInEx/config/Compass.cfg"]` and review again. Compare `preview.imported.sha256`
with the inspected archive and check the entries marked `import` in `preview.files`. Apply the new
revision using the same command above. The next portable archive omits these settings unless you also
select them in `exportConfig`. Check `matchesImported` to see whether the chosen settings reproduce
the incoming tree. A different choice can give you an intentionally different profile.

Import accepts the locked JSON `export.r2x` format produced here with enabled Thunderstore pins and optional
`config/` files. Disabled packages, other sources, YAML manifests, bundled plugins and local dependencies
missing from the shared list stop the import. No profile code lookup or live profile import occurs.

## Check what can be rebuilt

Use the host to verify an existing profile without modifying it.

```sh
echo '{"check":{"community":"riskofrain2","profile":"friends-copy"}}' |
  bun apps/launcher/scripts/host.ts --data-dir .temp/player run examples/launcher/thunderstore.ts
```

- `available` checks the current overlay's exact file inventory and bytes against the receipt.
  Changing a setting can make this false.
- `rebuildable` checks whether the original reviewed overlay can be recreated. The host reads the
  retained portable archive, checks the recipe and replays the layout from the matching manual
  queue. Alternatively put a local `packages` array inside `check`. No downloads occur. The host
  compares the generated file tree with the locked output before reporting success.
- `unavailable` lists separate reasons for a changed overlay and a blocked rebuild. An intact
  profile can outlast its ZIPs. A missing plugin can be recoverable from a completed queue.
  `externallyConditioned` stays true because the game installation, build and runtime are external.
  Neither check certifies game compatibility or authorizes a launch.

To rebuild, use the retained `profile.r2z` as `importProfile` with a new name, review the
config selections and confirm `matchesImported`. Your original profile stays intact.

The `rezics.thunderstore.bepinex/1` recipe hashes the community, roots, ordered archive records,
dependency lists, loader roots and selected config digests. Its output hash covers sorted
relative paths, byte counts and SHA-256 values. The host checks these against the actual ZIPs and
generated layout on import. The independent local `overlaySha256` includes private overrides.
`portable.matchesLocal` is false when the share omits a private change, so the share alone
cannot recreate that profile exactly. A changed recipe requires a fresh selection and review.
Review the sender and archive fingerprint independently. These hashes do not sign the manifest.

## Carry settings forward

To change a version or remove a mod, edit the request, choose a new `profile` and set
`"copyConfigFrom": "co-op"`. The host reads only `overlay/BepInEx/config/` and
`overlay/doorstop_config.ini` from that profile in the same community. Close other writers while
preparing the new profile. Existing settings, including additional config files, appear as
`preserve`. Missing defaults appear as `seed`. The older profile stays intact.

The portable archive omits settings by default. To include a specific file, add
`"exportConfig": ["BepInEx/config/Compass.cfg"]` to the request. Review its contents for keys,
personal data and machine paths before sharing. The archive uses `config/Compass.cfg`.
No upload occurs. Keep the full profile folder and command output private.

The host accepts up to 256 archives, 256 MiB per ZIP, 128 MiB per entry and 256 KiB per manifest.
Combined limits are 20,000 entries, 512 MiB of ZIPs and 512 MiB expanded. Copied settings are limited
to 2,048 entries and 32 MiB. Export accepts up to 256 selected files totaling 8 MiB. After an
interruption, inspect the named folder before retrying. An unfinished `.staging-*` folder is private
work in progress. The host never adopts or overwrites an existing profile.
