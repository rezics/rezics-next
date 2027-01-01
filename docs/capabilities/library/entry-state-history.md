# Library entry state history and recovery

Personal state history belongs to the native entry owner. It records actual state or profile-pin transitions made by
the ordinary entry writer, including installed importers that already call `putEntry`, and explicit state recovery.
Notes, priorities, progress, copies, follows, source uploads, audit records and public contributions remain with their
existing owners.

## Installed contract

The private Kernel command methods are:

- `listEntryStateHistory(actor, subjectId, options)` returns the current live incarnation, revision,
  bounded newest-first changes, coverage and a signed continuation. Use an optional `limit` for
  the first page. To continue, add either `cursor` or the pair `beforeRevision` and `incarnationId`.
- `reviewEntryStateChange(actor, subjectId, changeRevision)` — returns the selected recorded transition and the
  current live state, then says whether its before-state is currently admitted.
- `restoreEntryState(actor, subjectId, changeRevision, { incarnationId, currentRevision }, requestKey)` — applies
  the selected before-state as a new revision-guarded command with the caller's original idempotency key.

The owner-only HTTP routes are `GET /v1/libraryEntries/{subjectId}/state-history`,
`GET /v1/libraryEntries/{subjectId}/state-history/{changeRevision}`, and the AIP-136 restore action
`POST /v1/libraryEntries/{subjectId}/state-history/{changeRevision}:restore`. Reads require
`library_entry:read`; restore requires `library_entry:update`, current personal-library admission and the ordinary
entry owner's command receipt. Other owners, anonymous readers and terminal accounts receive no history payload.

Restore conflicts use `library_entry_state_restore_stale` when the reviewed incarnation or current revision changed,
`library_entry_state_restore_unavailable` when the selected record has no prior live state or its state is no longer
admitted by the current identity and released profile, and `library_entry_state_restore_unchanged` when applying it
would have no effect. Missing, deleted or foreign live entries and missing changes remain `not_found`. These routes
never restore a deletion receipt or extend its 720-hour window.

## Recorded evidence and coverage

Each changed native effect stores its prior and resulting state and profile pin, prior and resulting revision,
incarnation, native command transaction ID, command kind and native command time in the same transaction as the entry
write. A creation is represented as an absent-to-state transition. A write with the same state and pin stores no
change row; receipt replay returns the original result and writes no second row. Importers do not receive a separate
capture adapter.

Rows are indexed by account, subject, incarnation and revision. History pages return at most `P+1` rows for
page size `P` (default 20, maximum 50), while the examined retained set is bounded by 64 rows. Continuations bind
the owner, subject, incarnation, page size, current entry revision and partition epoch; a changed current entry makes
the cursor stale. At most 64 changes are retained per
account and subject across incarnations. An insert beyond that cap prunes the oldest row and marks any affected
retained incarnation incomplete in the same transaction.

For a long pause, save the last processed change revision and live incarnation. Resume with
`beforeRevision` set to that number and `incarnationId` set to the same ID. Omit `cursor`.
The reader checks current owner access and seeks strictly below the revision using the same
bounded index range. Mixing both forms or omitting half the pair returns `400 invalid_request`.
A different live incarnation or a current revision below the boundary returns `409 conflict`.
New edits to the same entry can advance `currentRevision` without moving the boundary.
Keep the original upper revision separately for the next visit. The same pruning policy
applies during a pause. An empty range has unknown coverage when no retained row supplies it.

Coverage is `complete` only when the retained rows prove state-change coverage from the entry's captured creation;
it is `partial` when the first captured transition followed an older entry or retained rows were pruned; it is
`unknown` when the incarnation has no captured change rows. No migration fabricates an empty complete history for
pre-installation entries. A captured before-state from a later edit is still exact evidence, but it does not fill the
earlier gap.

Review binds one selected change to the currently live incarnation and reports its current revision and state. It
checks the historical state ID against the currently released profile and current Subject identity. Restore repeats
that admission after receipt lookup, locks and rechecks the current entry and selected change, and writes the old
state ID with the current profile pin. Historical pins are evidence only; they never grant permission or define the
new write's meaning. The caller's command ID and time describe the restore, while source, audit and consumption
timestamps remain their existing separate records.

## Retention, erasure and cost

Entry deletion makes history unreadable because every read first requires the live owner entry. Deletion Undo keeps
the same incarnation's retained history; expiry of the existing deletion receipt removes that incarnation's history
with the archived entry. Account-fact purge removes history for each indexed account/subject, and terminal erasure
probes the history table before acknowledgement. History is not emitted in outbox events, public DTOs, Search or
error bodies.

For one state transition, the writer adds at most one change row and prunes at most one row after the 64-row
account/subject cap is reached. A page returns at most `P+1` indexed history rows and examines at most 64 retained
rows, plus the current owner entry and fixed authority checks. Review reads one selected change plus the current
entry/profile; restore reads one selected change and the current entry/profile, then uses the ordinary native edit,
owner sequence and support transition.
Account cleanup examines bounded subject pages, with at most 64 retained changes per subject. These are derived
storage bounds. Native growth, buffers, bytes and cleanup still need measurement.

Focused native coverage is in `services/kernel/test/library/personal-http.test.ts` and
`services/kernel/test/library/account-fact-purge.test.ts`.

## Web receiving

The signed-in [status management page](../../../apps/web/src/library/records.md#manage-one-subjects-status)
uses the [generated Kernel client](../../../packages/client/src/kernel/http/kernel.d.ts) for
`library_entry_state_history.list`, `.review` and `.restore`. Discovery supplies each visible operation to
accounts with its corresponding scope. The native request independently authorizes the current reader.
The public Subject actions issue no history read.

The page previews the three newest transitions with timestamps and released labels. Matching labels on
different states get short references. Review shows their exact values. Change details keep the original
command and profile references available for copying. An identical pin on both sides is shown once.
Expanding the list
reveals the rest of the received page and its navigation. The reader retains one newest-first page at a
time, with an explicit signed continuation and a 20 or 50 row choice. Pruned coverage is partial and
pre-install coverage is unknown. An empty page does not establish completeness.

A stale continuation, conflicting restore or changed history reads the same owner Entry once.
If the incarnation still matches, accept a nonregressing revision, discard the old review and open the
newest history page. Only an admitted page renews this recovery budget. Never replay the restore.
A missing record, changed incarnation or failed read leaves an explicit recovery action.
An addressed review must still match the visible entry incarnation, revision and selected change before the restore button appears.
Restore sends the reviewed incarnation and current revision with one idempotency key. An uncertain response retains
that exact command for an explicit retry. A recorded restore receipt remains distinct from the following current-entry
readback, including when that readback is unavailable. Slot reader, source, entry basis and operation admission retire
the page and review before late responses can disclose or act on them.

The installed page and review HTTP schemas expose the recorded before/after profile pins alongside state IDs,
revisions, command IDs, command kind and change time. Each pin carries its stored provenance, release digest,
accepting type and profile ID, including the admitted legacy form and a nullable before-pin. Web displays those
exact fields as historical evidence and marks a missing before-pin honestly. A matching label from the current
released profile is visibly presentation only; restore still uses current admission and its original reviewed key
and operands.
