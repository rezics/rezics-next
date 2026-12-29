# Manage Minecraft from the terminal

[REZICS Library](README.md)

Use the [terminal host](host.md). Run `list-installed` to identify the exact instance you intend to
change. See [Minecraft Java](../../docs/capabilities/launcher/minecraft.md) for the desktop flow.

## Prepare a runtime and account

The profile uses official sources by default. Choose [optional BMCLAPI downloads](../../docs/capabilities/launcher/minecraft.md#use-bmclapi-for-minecraft-downloads)
in the desktop or through the Host CLI. Each queued preparation keeps its original choice.

Start `serve` to keep authorization, preparation and launch in the same host. These commands also work
against the running desktop. For selection, use the exact game and loader releases returned by the catalogue.

| Command                                                | Argument and result                                                                                                                                           |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `minecraft-versions`                                   | No argument. Lists stable game releases and marks the latest.                                                                                                 |
| `minecraft-loaders`                                    | JSON file with game `version` and `loader`. Returns the available Fabric, Forge or NeoForge releases for that game release.                                   |
| `create-minecraft`                                     | JSON file with `name`, `loader`, optional `version`, and the matching `fabricVersion`, `forgeVersion` or `neoForgeVersion` if selected. Returns the instance. |
| `set-minecraft-settings`                               | JSON file with `instanceId` and any of `maxMemoryMiB`, `accountId` and `useManagedJava`. Returns the updated instance.                                        |
| `set-minecraft-java`                                   | JSON file with `instanceId` and an absolute Java `executable` path. Saves the path after checking compatibility with the instance's release.                  |
| `check-minecraft-java`                                 | Instance ID. Checks the selected runtime and returns its compatibility, preparation requirement or repair action.                                             |
| `minecraft-download-source`                            | No argument. Returns the current profile's preference, `official` or `bmclapi`.                                                                               |
| `set-minecraft-download-source`                        | Pass `official` or `bmclapi`. Saves and returns the choice for new installs, repairs and version changes across all Minecraft instances in this profile.      |
| `prepare-minecraft`                                    | JSON file with `instanceId` and `mode` of `install` or `repair`. Returns the tracked attempt.                                                                 |
| `minecraft-preparation`                                | Instance ID. Returns the attempt, including its current phase and progress, or `null`.                                                                        |
| `cancel-minecraft-preparation`                         | JSON file with `instanceId` and the active `attemptId`. Returns the current attempt after requesting cancellation.                                            |
| `start-minecraft-sign-in`                              | JSON file with `{}` for a new sign-in or an `accountId` to reconnect. Returns the current authorization state.                                                |
| `minecraft-sign-in-status`                             | No argument. Returns the live state. A failed sign-in returns a JSON error state and exit code 2.                                                             |
| `cancel-minecraft-sign-in`                             | No argument. Cancels the pending authorization before the profile is saved.                                                                                   |
| `minecraft-accounts`                                   | No argument. Lists public profile details and the active account.                                                                                             |
| `select-minecraft-account`, `forget-minecraft-account` | Exact account ID. Returns the resulting profile list and default.                                                                                             |

The preparation's `downloads` reports the choice in `preferred`. For files with published checksums,
`cached`, `bmclapi`, `official` and `mavenCentral` count verified files by source, excluding metadata.
`mirrorAttempts` counts files requested from BMCLAPI, `mirrorMismatches` counts files for which a mirror
response failed checksum or size verification, and `mirrorFallbacks` counts files retried at the original
source. These counts can overlap. Only the verified counts describe files available for reuse.

Checking Java uses the installed release's recorded Java requirement. For a new instance, it reads the exact
release's metadata. The check returns `ready`, `needs-preparation` or `invalid`. The `invalid` state
includes a recovery action and exits with status `2`. Close Minecraft before checking a managed runtime.

In the waiting state, the account holder visits the displayed Microsoft address and approves the displayed user code.
Account and entitlement checks use the approved Microsoft client ID configured for the host. The terminal host
keeps credentials in memory for its lifetime. Credentials held by the desktop use its existing protected store
when available. When preparation reports `ready` and sign-in has completed, use `start-game` for the instance.

## Manage instances

Use `list-installed` to get instance IDs. Close Minecraft before managing an active instance.

| Command                      | Argument and result                                                                                                                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rename-minecraft`           | JSON file with `instanceId` and `name`. Returns the renamed instance with its original ID.                                                                                                    |
| `duplicate-minecraft`        | JSON file with `instanceId`, `name` and explicit `copyWorlds` set to `true` or `false`. Returns the new independent instance with its own ID.                                                 |
| `archive-minecraft`          | Active instance ID. Moves the instance, worlds and backups into the archive and returns `status: "archived"`.                                                                                 |
| `list-archived-minecraft`    | No argument. Returns archived instances with their current `revision`.                                                                                                                        |
| `restore-archived-minecraft` | Archived instance ID. Moves the same instance, worlds and backups back into Installed.                                                                                                        |
| `delete-archived-minecraft`  | JSON file with the reviewed `instanceId`, its current `revision` and `confirmInstanceId` matching the selected ID. Permanently removes the archived instance and returns `status: "deleted"`. |

Duplicating keeps the original instance and makes independent settings and mod files. World copies are opt-in.
The new instance starts with its own backup history. Review the current archive row before permanent
deletion. Restoring and archiving the same instance again gives it a new archive revision.

## Change the Minecraft version

Pass a JSON file to `preview-minecraft-version-change` with `instanceId`, exact `selection`, and a `mode` of
`in-place` or `copy`. Use `{"version":"1.21.1","loader":"vanilla"}` for Vanilla. Include the exact
`fabricVersion`, `forgeVersion` or `neoForgeVersion` when selecting that loader.

For a copy, supply `worldIds` from `list-worlds`. Use `[]` for a clean instance or omit the field to resolve all
available worlds at preview time. The preview returns the exact IDs it will copy. To override the instance's
Java policy, pass `{"kind":"managed"}` or `{"kind":"custom","executable":"/absolute/path/to/java"}` as `java`.

The preview returns the source and destination release, Java policy, any `inPlaceBlocker` or
`worldVersionRisk`, and a review `revision`. If a blocker is present, preview a separate copy. After reviewing
a world version warning, add its value as `worldVersionConfirmation`. Pass the reviewed JSON to
`start-minecraft-version-change` against `serve` or the running desktop. Both modes require the game to be closed.

`minecraft-preparations` lists active and interrupted work across instances. Use `minecraft-preparation`
with the source instance ID for progress or `cancel-minecraft-preparation` with the exact attempt ID to cancel.
A successful version change reports `resultInstanceId`, which identifies the new instance for a copy.

## Review and install mods

Use the instance ID from `list-installed`. Search and version listing use the instance's game release
and loader. Close the game before changing its mods.

| Command                         | Argument and result                                                                                                  |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `minecraft-mods`                | Instance ID. Lists managed mods, exact online release IDs, enablement and any file issues.                           |
| `search-minecraft-mods`         | JSON file with `instanceId`, `query` and optional `cursor`. Returns up to 25 compatible projects in `items`.         |
| `minecraft-mod-versions`        | JSON file with `instanceId` and `projectId`. Lists all compatible release summaries in the Modrinth response.        |
| `preview-minecraft-mod-install` | JSON file with `instanceId` and `versionId`. Returns the exact release and dependency changes with their `revision`. |
| `install-minecraft-mod`         | Same fields plus the reviewed `revision`. Installs that plan and returns `status: "installed"`.                      |
| `preview-minecraft-mod-state`   | JSON file with `instanceId`, `packageId` and boolean `enabled`. Returns the affected managed mods and a `revision`.  |
| `apply-minecraft-mod-state`     | Same fields plus the reviewed `revision`. Applies the group and returns the requested state.                         |
| `import-minecraft-mod`          | JSON file with `instanceId` and an absolute JAR `file` path. Adds a managed local mod.                               |
| `repair-minecraft-mod`          | JSON file with `instanceId` and `packageId`. Supply an absolute JAR `file` for local or offline repair.              |
| `remove-minecraft-mod`          | JSON file with `instanceId` and `packageId`. The host checks whether another enabled mod requires it.                |

For another page of Modrinth projects, pass `nextCursor` as `cursor` with the same query and instance.
A null cursor ends the search. If `truncated` is true, narrow the search to reach a project outside the
available window. A known project ID also works directly with `minecraft-mod-versions`. The version
list keeps older builds and includes each release's exact ID and channel.

Review the new plan if the provider release or installed state changes. Use the distinct managed
`packageId` from `minecraft-mods` for state changes, repair and removal.
For a provider mod, omit `file` to download the installed release again. With `file` the host stays
offline and requires an exact match against the saved size and digest. Local imports always require `file`.
Press Ctrl+C during `install-minecraft-mod` or `install-rezics-package` to cancel staging. If the host
has started publication, it finishes or recovers the transaction. Read the installed list after an
interrupt to see the committed release. On desktop, **Cancel installation** keeps the review available for retry.

Use `minecraft-mod-folder <instance-id>` to inspect the actual JARs and repeated IDs in a modded
instance. Identified Fabric v1 files can include `fabric.provides`, `fabric.requires` (declared versions and
an optional top-level ID match) and `fabric.requiredBy`. See [scan limits](../../docs/capabilities/launcher/minecraft-mods.md#trace-a-local-fabric-requirement).
For manual files with a `revision`, pass a JSON file to `set-minecraft-mod-file` with
`instanceId`, the exact current `name`, boolean `enabled` and that `revision`. The reply contains the
resulting file name and state. Rescan after an external change. If `minecraft-mod-folder` returns
`lastChange`, match its revision to a manual file and review its current dependencies. To reverse that
change, use the same command with the file's current name and revision, the opposite enabled state and
`"undo": true`. The host rechecks the last revision and consumes the action. A successful file change with
`undoUnavailable: true` means the host could not save its history. Do not retry the rename.

## Install and update packs

`search-minecraft-packs` reads a JSON file with `query` and optional `cursor`.
`minecraft-pack-versions` takes `projectId` and optional `cursor`. Both return a page and its next cursor.

Pass a JSON file to `preview-minecraft-pack` with a `source` and `target`. A local source is
`{"kind":"file","file":"/absolute/path/pack.mrpack"}`. An online source is
`{"kind":"modrinth","projectId":"…","versionId":"…"}`. Choose one target.

- `{"kind":"new"}` creates a separate instance.
- `{"kind":"existing","instanceId":"…"}` applies a pack to a closed instance on the same exact game and loader versions.
- `{"kind":"copy-worlds","instanceId":"…","worldIds":["…"]}` installs into a separate instance and copies only
  the selected worlds from the closed source. Get world IDs with `list-worlds`.

New instances use managed Java by default. Include an absolute `javaExecutable` in the request to select
custom Java for a new or copied instance. The preview returns the pack, its selection and files, the target,
and the review `revision`. Pass the reviewed output as the JSON input to `install-minecraft-pack`.
If the copy preview includes `worldVersionRisk`, add that value as `worldVersionConfirmation` after approval.
Install checks the same archive and choices again. An online install fetches and verifies the selected archive
again so the preview can release its staging files.

`minecraft-pack <instance-id>` reads the installed pack. `repair-minecraft-pack <instance-id>` verifies and
repairs its files. `export-minecraft-pack` takes a JSON file with `instanceId` and an absolute `.mrpack` `file` path.
The export contains the pack references and original overrides. Ctrl+C interrupts install or repair before
publication. Once publication starts, the host finishes the transaction and the installed pack reports its outcome.

## Import and move worlds

Pass a JSON file to `preview-minecraft-world` with `instanceId` and either
`"source":{"kind":"folder","path":"/absolute/path/to/world"}` or
`"source":{"kind":"zip","path":"/absolute/path/to/world.zip"}`. Add `name` to choose the destination
folder name. Without a name, the preview suggests an available folder name for the source. The preview
returns the name being reviewed, the exact destination release, the world details and a review
`revision`. Close the game that owns the source folder and the game that will receive the copy.

Pass the preview JSON to `import-minecraft-world`. If it contains a `versionRisk`, review the two releases
and pass that value as `worldVersionConfirmation` to proceed. The host checks the source and the destination
release again and requires an available world folder name. Changes to the reviewed choices require a fresh
preview.

Use `list-worlds` to get an exact world ID. Pass `instanceId`, `worldId` and an absolute ZIP `path` to
`export-minecraft-world`. The parent folder must exist and the ZIP destination must be available. Use the
resulting ZIP as the source for a preview in a different instance.
Press Ctrl+C to interrupt preview, import or export before publication. The host clears staged files.
Once it submits the final file operation, check `list-worlds` or the ZIP destination for the outcome.

For a recoverable copy of one world or the whole installation’s configured saves, see [backups](backups.md).
