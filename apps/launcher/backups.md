# Back up and restore saves

[Launcher](README.md)

Use the [terminal host](host.md) with the installation’s Launcher profile. Review the chosen source
and destination before a restore. For desktop instructions see [saves](../../docs/capabilities/launcher/saves.md).

## Select and inspect a backup

Use the instance ID from `list-installed`. These commands print JSON and work with a desktop or terminal
host that already owns the profile. The game must be closed to create or restore a backup.

| Command                  | Argument and result                                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `list-backups`           | Instance ID. Returns the readable snapshot records.                                                                               |
| `backup-history`         | Instance ID. Returns `snapshots` and `issues`. Issues set exit status `2`.                                                        |
| `read-automatic-backups` | JSON array of objects with `instanceId`. Returns each instance's current automatic backup state or a row error.                   |
| `retry-automatic-backup` | Instance ID. Runs the automatic backup with the game closed and returns the resulting checkpoint.                                 |
| `list-worlds`            | Minecraft instance ID. Returns the selectable world IDs.                                                                          |
| `create-backup`          | JSON file with `instanceId`, optional `label` and optional `selection`. Returns the created snapshot.                             |
| `set-backup-pinned`      | JSON file with `instanceId`, `snapshotId` and boolean `pinned`. Returns the requested pin state.                                  |
| `delete-backup`          | JSON file with `instanceId` and `snapshotId`. Deletes an unpinned backup and returns `status: "deleted"`.                         |
| `export-backup`          | JSON file with `instanceId`, `snapshotId` and `folder`. Returns the exported bundle's `path`.                                     |
| `import-backup`          | JSON file with `instanceId` and `folder`. Returns the imported snapshot.                                                          |
| `preview-restore`        | JSON file with `instanceId` and `snapshotId`. Returns destinations, any version warning and a review when the selection is ready. |
| `restore-backup`         | JSON file with `instanceId`, `snapshotId` and the approved preview's `review`. Returns `status: "restored"` and `recoverySnapshotId`.     |

History reads snapshot metadata and leaves both backup files and the live restore journal in place.
An `invalid-metadata` issue means the record could be read but failed validation. An `unavailable` issue
means the folder or its record could not be read.

## Choose a world or export destination

To back up one world, pass `"selection": {"kind": "world", "id": "Exact world ID"}`. Omit it to back up the
instance. To choose visual novel destinations, pass the preview's `visualNovel.choices` with the intended values
as `choices` in another preview request. A local source with `changedLocation: true` has no default
choice because its configured path changed. Check `visualNovel.destinations` and add a choice for
that source, such as `{"sourceId":"selected","targetId":"selected"}` to use the current selected folder.
A `null` target leaves that source in the backup. Review the new
`targets` before applying. If the approved preview contains `minecraftVersionRisk`, pass that object as
`confirmation` when restoring. If any target has `sharedWith`, review the other installations and
overlapping paths with the player. Only after explicit approval add `"confirmShared": true` to
`review` in the restore request. A changed target or sharing relationship requires a fresh preview.

For an export, supply an existing parent folder. Launcher creates a new bundle inside it. For an import,
supply the bundle folder itself. A relative `folder` is resolved from the request file's directory. Import
adds to the receiving instance's history. Use `preview-restore` and `restore-backup` to apply the backup to its saves.

## Check automatic backups

Use `read-automatic-backups` to inspect a batch without reading each snapshot history. A successful row has
`status: "ready"` and a `backup.state` of `idle`, `running` or `failed`. Failed backups provide a message.
A row error sets exit status `2` and leaves the other rows available. After resolving the failure, use
`retry-automatic-backup` for the selected instance. A retry can reuse the latest valid unchanged automatic
checkpoint.
Game exit with no save folder creates no checkpoint and reports `idle` unless an earlier automatic backup
failure is still recorded. An explicit retry reports the missing folder to the caller.

## Review an installation

Use the [terminal host](host.md#choose-a-profile) with the selected profile. Keep reports,
saved links and journal files private. From the checkout root, set `PROFILE` to the
absolute profile folder and `GAME` to the instance ID from `list-installed`.
Use the profile only from a trusted local host. In a Unix shell run `umask 077` and
`set -C` before redirecting output. The commands below neither restore saves nor update a journal.

```sh
bun apps/launcher/scripts/host.ts --data-dir "$PROFILE" backup-setups "$GAME"
bun apps/launcher/scripts/host.ts --data-dir "$PROFILE" read-game-atlas "$GAME"
bun apps/launcher/scripts/host.ts --data-dir "$PROFILE" check-installations source.json
bun apps/launcher/scripts/host.ts --data-dir "$PROFILE" draft-route-note route.json > journal.json
bun apps/launcher/scripts/host.ts --data-dir "$PROFILE" preview-replaced-backup receipt.json
```

- **backup-setups** compares every readable visual novel snapshot with the current setup.
  A preset retains its ID across a rename. `changed-labels` means that ID matches and its
  name, patch or language changed. A different ID stays different even with the same labels.
  Manual and imported backups without a session stay unknown. Exit 2 flags an unavailable
  setup or unreadable history. Recheck actual paths and compatibility in **Preview restore**.
- **read-game-atlas** returns only the chosen installation's saved reader link and revision.
  A null link means no usable shortcut. Exit 2 flags invalid stored contents. No browser opens.
- **check-installations** takes `{"subjectId":"SUBJECT_UUID","platform":"steam"}`. Use the
  exact base game Subject from **Games I own**. It lists each linked local installation,
  its recorded source and whether the source matches. An empty list proves nothing about
  ownership. Check the platform selection and any expansion rights separately.
- **draft-route-note** takes a private request such as
  `{"instanceId":"GAME","guide":"Route B, save 7","slot":"03","snapshotId":"BACKUP","includePrivateNotes":true}`.
  It requires a readable backup of that installation. The result includes the saved
  journal's notes, checklist, rating and status, with a new line for the supplied guide
  reference and slot, local backup ID and recorded session. Choose a new private output
  path. Inspect the whole file before **Import journal**. Save existing drafts first.
  Regenerate after any journal edit. This command never inspects in-game slots or saves the draft.
- **preview-replaced-backup** takes the exact JSON receipt from `restore-backup` and
  previews its `recoverySnapshotId` on the recorded installation. A null ID means no
  save folders were replaced. Missing backups cannot be substituted by date or name.
  Check the destination and source again. The preview makes no second restore.

Use only your own receipts. A copied file cannot verify the operation or its origin.
