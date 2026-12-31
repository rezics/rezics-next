# Changing the charge on existing resources

A new `chargePolicy` selects a calculation for future resources. Existing resources retain
their revision, including when a file gets a new version. An administrator can review and
change those revisions separately. A calculation changes who pays for storage. It grants
no file access, publishing rights or retention guarantee.

## Review, commit and resume

Use the [Bun client](../../../../../examples/assets/drive-reprice.ts) with the same
`REZICS_ORIGIN` and `REZICS_ACCESS_TOKEN` environment as [Drive](README.md).
The client reads `capabilities` and requires `drive:admin`. Use a private parent
directory and a new directory name for each preview. Run one process per directory.
These commands select all game projects of one account.

```sh
bun examples/assets/drive-reprice.ts preview .temp/game-review game "$ACCOUNT_ID"
bun examples/assets/drive-reprice.ts commit .temp/game-review "$APPROVAL"
bun examples/assets/drive-reprice.ts resume .temp/game-review
```

Omit the account for a category across accounts. Add a resource ID after the account
to select one resource. Preview reports the batch ID, counts by status, signed changes in
account, distribution and archive bytes, and an approval digest. Inspect the changed
rows in the private page files. Use that preview's digest as `APPROVAL`. Preview and
resuming an unapproved preview leave server data unchanged.

A running commit checkpoints each command body and key before sending it. Resume with the
same operator and origin after interruption. A retry first replays any outstanding request.
The client verifies the current charge and batch after acknowledgement. Exit status 2
indicates a conflict, including a changed observation after a successful command.
Read the affected resource again and prepare a fresh preview. Exit status 1 indicates an
interrupted operation or invalid input. An expired or stale page cursor requires a new
preview. A completed preview can wait for approval because each mutation requires a fresh
matching observation. Retain the batch ID for recovery and remove private checkpoints when
finished. They contain account and resource identifiers and can contain a live quote.

## Undo

For each resource, the last successful change records one batch and the previous
calculation revision. To restore that revision, use the original batch ID and inspect
the new approval digest before committing.

```sh
bun examples/assets/drive-reprice.ts undo .temp/game-undo game "$BATCH_ID" "$ACCOUNT_ID"
bun examples/assets/drive-reprice.ts commit .temp/game-undo "$UNDO_APPROVAL"
```

Undo applies the previous calculation to **today's** files and releases. It preserves later
content edits, measurements and limit reductions. It clears the undo marker. A later
reprice supersedes the marker, a transfer clears it and disposal removes it with the
resource. Undo covers only remaining matches. It leaves newly created resources and the
selector for future creations alone. Change that selector separately if needed. Neither
action deletes data to satisfy a reduced quota. The new balance affects subsequent growth.

## API and cost

- Call `chargeReview` with `category`, a fresh `batchId` UUID and `mode` of `apply` or
  `undo`. Undo uses the original UUID. Optional `accountId` narrows the selection.
  An exact `resourceId` also requires its account. Only account resources participate.
  Each response includes at most 24 rows. Repeat the same filter with `cursor` set to
  `next` until it is null. Cursors and quotes expire after 15 minutes.
- Each page reads a new snapshot. The first page pins an upper serial number, so new
  higher serials cannot prolong a run. Concurrent edits, transfers or late commits can
  change later pages. Review again to reconcile. A review visits at most 25 candidate
  rows using an index for the selected category, account or undo batch. It reads the
  resource totals directly, without scanning file versions or chunks.
- Only `change` rows have a quote. Pending uploads, withdrawn resources, unchanged
  revisions and resources already processed in this batch have no mutation. Use
  decimal strings for revisions and byte values. Refresh an expired quote with an
  exact review of the same mode and batch. Check the returned `basis` against the
  approved value before sending a replacement.
- Send `category`, `accountId`, `resourceId`, `basis` and `quote` to `reprice` with a
  stable idempotency key. Each command locks the category policy for shared reading
  and one exact resource for update. It rechecks ownership, identity, version, current
  calculation, batch and topology before settling the charge. A stale quote fails with
  HTTP 412. Each resource commits independently. The client keeps one page in memory
  and stores only changed rows plus its checkpoint on disk.
