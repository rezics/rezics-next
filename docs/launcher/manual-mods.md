# Collect missing mod files by hand

Use this when a mod has to be obtained on the publisher's site or you have your own archive.
Launcher keeps a separate copy on this device across restarts. It never scans Downloads, signs in,
fetches the file or uploads the collected bytes. Check the publisher and licence before obtaining
a file. Matching a checksum verifies only the bytes in the request.

## Start or resume

- For a [Thunderstore share](thunderstore.md#create-or-import), open the imported local
  game, choose **Mod profiles** and inspect the shared `.r2z` file before collecting its ZIPs.
- For a [linked game profile](game-profiles.md#reconstruct-mods), compare mods and choose
  **Collect missing files**. To use a JSON list offline, choose **Task Hub → Portable mod list**,
  select the installed game and choose **Choose mod list**. Review the comparison before collecting.
- To return later, open **Task Hub → Mod file collections**. Check the first requested ID, count
  and collection number, then choose **Open collection**. A saved copy can change on disk. Opening
  the collection or choosing **Recheck files** verifies the bytes again.

Use **Still needed** on long lists or filter by ID, filename, release or checksum. Expand the
checksum to inspect the expected digest and source address. **Modrinth** and **Thunderstore**
open the listed site in your browser only when you choose them. For another source, check the
address yourself. When no page is supplied, look for an original from your own archive.

Use **Choose file** for a completed download. A different build can have the same filename.
An incorrect size or digest leaves the request pending. For **Copy changed**, choose a fresh copy
of the exact file. If a release was withdrawn, leave its request open until you find a trusted
copy. Closing the picker or leaving Task Hub preserves previously verified files.

## Use a verified file

After every file is verified, choose **Resume profile** for the game if the draft is still open.
Otherwise return to **Mod profiles** and select the same share again.

For a manager that needs a file picker, choose **Export copy**. Select a new name outside Launcher data
and away from the game, then check the ID, size, checksum and destination. **Create copy**
rechecks the file and writes a separate copy without replacing an existing file. Open your
game's normal mod import review to install it. A managed release may need its original source.
Compare installed mods again after installation.

Choose **Remove collection** in Task Hub to delete the private copies. Downloads, exported
files and installed profiles remain. Keep the collection if you need the ZIPs to rebuild a
profile. Starting the same collection after removal requires collecting the files again.

## Headless host

With the desktop closed, the [headless host](../../apps/launcher/README.md#headless-launcher-host)
can use the same collections. It never opens a link. Start from a [Thunderstore share](thunderstore.md#receive-a-shared-profile) or
[portable game profile](game-profiles.md#reconstruct-mods). Keep the returned `job` and use
the same Launcher data directory for the remaining commands. The examples below use
`.temp/player` from the repository root.

To find a request again, send `{"action":"list"}` to the
[manual acquisition example](../../examples/launcher/manual-mods.ts). Replace `JOB` with
a returned ID to see each requested source ID, digest, optional size, filename and page.

```sh
echo '{"action":"status","job":"JOB"}' |
  bun apps/launcher/scripts/host.ts --data-dir .temp/player run examples/launcher/manual-mods.ts
```

- `missing` means the host still needs a file. Check the source ID and version. Open the
  publisher's page yourself, or locate the original file in your own archive.
- `changed` means a cached copy failed verification. Supply a fresh exact copy.
- `available` means the host verified the cached bytes. The job itself becomes `available`
  only when every item passes. A file can remain unavailable indefinitely if the publisher
  withdrew it. The queue never substitutes a similarly named release.

For each item, pass the exact `id` from the result and the completed download's absolute path.
An incorrect size or digest leaves the request pending. You can close the host after any item.
Repeat the status command to verify the retained copies.

```sh
echo '{"action":"provide","job":"JOB","id":"Example-Team-Compass-1.2.0","file":"/home/player/Downloads/Compass.zip"}' |
  bun apps/launcher/scripts/host.ts --data-dir .temp/player run examples/launcher/manual-mods.ts
```

### Export from the command line

For Thunderstore, feed the complete `job` directly to the profile review. For a manager that
requires a file picker, export a single verified copy first. Choose a new absolute filename in
an existing folder outside Launcher data and away from the game. In `.temp/export-mod.json`
save a request like this, replacing the placeholders.

```json
{
  "action": "export",
  "job": "JOB",
  "id": "MOD_ID",
  "file": "/home/player/Downloads/verified.jar"
}
```

```sh
bun apps/launcher/scripts/host.ts --data-dir .temp/player run examples/launcher/manual-mods.ts \
  < .temp/export-mod.json
```

Review the ID, digest, size and destination. Set `REZICS_MOD_EXPORT_REVISION` to
`preview.revision` for just the second invocation.

```sh
REZICS_MOD_EXPORT_REVISION='<reviewed revision>' \
  bun apps/launcher/scripts/host.ts --data-dir .temp/player run examples/launcher/manual-mods.ts \
  < .temp/export-mod.json
```

The host verifies a staged copy, then creates the chosen name exclusively. The destination
filesystem must support hard links. The exported file is independent of the cache. Use your
manager's usual import review to install it.

Send `{"action":"cancel","job":"JOB"}` to remove the queue and its private copies, including
a completed queue. This leaves downloads, exports and installed profiles intact. Profiles that
need these ZIPs for rebuilding will need another source. Starting the same request again after
cancellation creates an empty queue.

## Add another source

Call `core.manualMods.begin(requirements)` or send `{"action":"begin","requirements":[...]}`.
Each requirement has a distinct `id`, an `algorithm` of `sha256` or `sha512`, and a lowercase
hexadecimal `digest`. Include `version`, `releaseId`, `size` in bytes, a suggested `filename`
and a public HTTPS `page` when available. Keep access tokens, expiring links and personal paths out of requirements.
Page URLs cannot have credentials, a query or a fragment. Up to 512 files of 2 GiB each are
accepted. Files must be regular, unlinked, complete downloads.

The [core service](../../packages/launcher-core/src/manual-mod-acquisition.ts) derives the job ID
from the requirements in ID order. Submitting the same set resumes it. A changed source ID or
fingerprint gets a separate job. `summary` counts saved files without verifying their bytes.
`requirements` reads the validated request without returning local paths. `status`, `provide`, `list`, `reviewExport`, `export` and
`cancel` correspond to the operations above. `files(job)` rechecks the complete set and returns
a map of IDs to private file paths for trusted host code. Recheck the expected digest when
consuming each file because the cache can change after this read.
