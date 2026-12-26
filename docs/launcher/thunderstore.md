# Prepare a BepInEx profile from local Thunderstore packages

Use the [headless Launcher host](../../apps/launcher/README.md#headless-launcher-host) to assemble a
profile offline. It writes a new folder under the selected Launcher data directory. It never contacts
Thunderstore, opens a game installation, runs an installer or loads the DLLs. Keep the data directory
outside the game. Use trusted archives and check compatibility with the exact game build separately.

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
  The host strips that prefix and keeps loader files such as `winhttp.dll` inside the profile. The loader
  needs a DLL under `BepInEx/core`. If no selected package depends on the loader, include it in `roots`.
- Choose a new lowercase profile name. Community and profile names start with a letter or digit and
  can include hyphens and underscores, up to 64 characters. Use original files and folders without links.

Run the [example](../../examples/launcher/thunderstore.ts) from the workspace root with the desktop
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

| Output        | Contents                                                                                                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `overlay/`    | The isolated BepInEx tree, plus any root files from the selected loader. No launch or deployment is configured.                                                                   |
| `lock.json`   | Exact versions, dependencies, archive and file hashes, file actions and the review revision. Keep the original ZIPs for offline reuse.                                            |
| `profile.r2z` | A portable ZIP with an `export.r2x` manifest of enabled pins and only the config files explicitly selected for export. The receiving manager must obtain the packages separately. |

## Receive a shared profile

Inspect a local `profile.r2z` before choosing any packages. This example reads the archive with
`host.core.thunderstore.inspect(file)` and prints the community, profile name, pins, config paths
and hashes. To read one UTF-8 file privately, add `"showConfig": "BepInEx/config/Compass.cfg"`
to the inspection request. Treat the text as untrusted.

```sh
echo '{"inspect":"/home/player/Downloads/profile.r2z"}' | \
  bun apps/launcher/scripts/host.ts --data-dir .temp/player run examples/launcher/thunderstore.ts
```

In the original request, choose a new local `profile`, keep the matching `community` and supply your
own `packages` for every listed pin. Replace `roots` with `"importProfile": "/home/player/Downloads/profile.r2z"`.
Omit `copyConfigFrom`. The incoming profile cannot specify local source paths or designate a loader.

The first review uses local package defaults. To accept particular settings, add
`"importConfig": ["BepInEx/config/Compass.cfg"]` and review again. Compare `preview.imported.sha256`
with the inspected archive and check the entries marked `import` in `preview.files`. Apply the new
revision using the same command above. The next portable archive omits these settings unless you also
select them in `exportConfig`.

Import accepts the JSON `export.r2x` format produced here with enabled Thunderstore pins and optional
`config/` files. Disabled packages, other sources, YAML manifests, bundled plugins and local dependencies
missing from the shared list stop the import. No profile code lookup or live profile import occurs.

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
