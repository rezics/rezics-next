# Deletion, restoration and private copies

[Library](README.md)

Check which record a command changes, what remains independently retained and whether exact Undo is still available. Terminal account erasure overrides ordinary recovery.

## Deletion and restoration

Record withdrawal and [account deletion](../../../../docs/capabilities/accounts/deletion.md)
have separate authority. A record remains private in its source store. The same transaction
adds an exact owner, kind, target and deletion ID to `core.trash_item`. The index carries no
user payload. The [Library adapter](trash.ts) authorizes a single preview or restore against
the live account, native scope and capability. A Collection member also binds its parent.
Reusing a live slot after withdrawal leaves each previous episode independent.

Owners have 720 hours from kernel command time to inspect or restore a withdrawn record.
The deadline is exclusive. Clearing the ticket early or reaching the deadline hides it
from the owner and ends every self-service restore path, including direct resource APIs.
The retained row and its children stay intact. Authorized staff can return an exact
episode to the owner's Trash with a fresh ticket and window. Only an owner restore
can reactivate the record. Local `restore_until` and `purge_after` columns describe the
original window. The current ticket controls eligibility, including after staff recovery.

A restore consumes one eligible ticket in the same transaction as native mutation,
revision checks, publication effects and counters. A duplicate, missing dependency,
changed permission, full capacity or stale episode leaves both source and ticket intact.
Restore does not confer a new right to publish, read a restricted Subject or admit a
previously revoked member. Copyright withholding, moderation, public references and
editorial history have independent disclosure rules. Terminal erasure at T supersedes
both record states through the [account participant](erasure-participant.md).

| Record | Native withdrawal and restore |
| --- | --- |
| [Entry](entry-retention.md) | Move the complete incarnation to its owner archive. Preserve its canonical clear register. Restore only into a free live slot, with the original pin and fresh sequence. |
| Copy | Keep each holding and its original edition distinct. Details follow below. |
| Collection | Hide the complete graph, including saved rules, occurrences and published snapshots. Restore against the same curator, exact revision and current resource permission. |
| Collection member | Retain this occurrence and its notes. Recheck the live parent, current access, target and capacity. A parent restore never revives a separately withdrawn occurrence. Bulk removals register every affected occurrence. |
| Personal label | Hide the definition and assignment-derived facts immediately. Keep the ID and name. Restore requires name availability and only still-valid assignments can contribute. Unassigning an individual relation uses its own reservation and Undo. |
| Published log | Retract the public snapshot, preserve its note and original values privately, and leave only a deleted marker at a public reference. Restore the exact snapshot independently of the current session. |
| Progress session | Retirement keeps the private journal, units, state transition and change history. Restore the pre-retirement state under a new revision and the current Subject and version checks. Completion, abandonment and unit corrections remain separate. |
| Private Fic, reading day, reading feedback | Move the exact private record to `library.private_withdrawal`. Restore the original draft and links or date if still available. Restored feedback starts private. Sharing and creator declarations need a new choice. |
| Hosted reading position, passage bookmark | Keep the saved locator privately and revalidate current Content on restore. A replacement position, duplicate bookmark or full list blocks overwriting newer choices. |
| Portable resource | Retain the draft, identity and target reservations. Restore only under current ownership or organization authority with available dependencies. |
| Asset workspace | Keep the workspace and its uploaded assets in quota. Restore requires current management authority. Revoked seats stay revoked. |

Removing a subscription, follow, grant or invitation changes an independent relationship.
Temporary job inputs, incomplete upload retries, derived indexes and caches follow their
own bounded cleanup. None of these operations grants authority to dispose of retained
user records.

## Retained independent copies

A copy is an independent owner-local identity, even when several holdings refer to the same edition.
`copy.deletion_id`, `deleted_at` and `restore_until` retain one exact deletion episode in that existing row;
`partition_no` is generated from its route. A fresh DELETE requires its numeric revision. Its exact native receipt
keeps the existing original Copy result; HTTP remains empty `204` and derives `Library-Copy-Deletion-Id` from that
receipt's transaction ID and `Library-Copy-Deletion-Revision` from its original revision plus one. An omitted guard
can only replay an already authorized old receipt. The closed `POST /v1/copies/:copyId:restore` body is
`{ deletionId, revision }`, using `copy:update` and `personal_library`, without a new role or scope. The shared
caller problem catalogue in `http/problem.ts` defines `copy_restore_stale`, `copy_restore_occupied` and
`copy_restore_expired`. Missing/foreign identities remain concealed. DTOs expose no retained state or accepted pin.

Delete advances the revision and live fact head once. The live read/list/raw-source SQL excludes retained rows.
Undo restores the same original subject, accepted pin, kind/status,
user values and creation/update times, with a higher revision and a fresh transaction ID. Current original and
terminal disclosure still apply, but an absent/retired current profile cannot reject the original accepted pinned
value. Exact authorized receipt replay precedes deferred source/profile failures and produces no new fact/receipt/event.
Native current admission and the owning account fence precede receipt lookup. Terminal account deletion cannot be undone.

Live partial indexes lead with `(route, account_id)`. The all-state owner index
continues to serve [account cleanup](account-fact-purge-copy.sql) for both live and
withdrawn holdings. The account worker erases complete private copies under the terminal
barrier. The [retention inventory](retention-inventory.md) tracks shared receipts,
events, workflow payloads and other stores independently.
