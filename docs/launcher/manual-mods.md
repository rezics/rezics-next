# Collect missing mod files by hand

Use this when a mod has to be obtained on the publisher's site or you have your own archive.
The [headless host](../../apps/launcher/README.md#headless-launcher-host) keeps a private queue
across restarts. It never opens a link, downloads a file, scans Downloads, signs in or uploads
the collected files. Check the publisher and rights before obtaining a file. A matching digest
only verifies the specific bytes in the request.

## Start or resume

Start from a [Thunderstore share](thunderstore.md#receive-a-shared-profile) or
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

## Use a verified file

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
hexadecimal `digest`. Include `size` in bytes, a suggested `filename` and a public HTTPS `page`
when available. Keep access tokens, expiring links and personal paths out of requirements.
Page URLs cannot have credentials, a query or a fragment. Up to 512 files of 2 GiB each are
accepted. Files must be regular, unlinked, complete downloads.

The [core service](../../packages/launcher-core/src/manual-mod-acquisition.ts) derives the job ID
from the requirements in ID order. Submitting the same set resumes it. A changed source ID or
fingerprint gets a separate job. `status`, `provide`, `list`, `reviewExport`, `export` and
`cancel` correspond to the operations above. `files(job)` rechecks the complete set and returns
a map of IDs to private file paths for trusted host code. Recheck the expected digest when
consuming each file because the cache can change after this read.
