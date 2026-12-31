# Advance consumer receipts and verify family coverage

[Kernel History](../README.md)

[Coverage](../adapters/family-coverage.ts) concerns all required artifacts for a home. Keep receipt advancement, the coverage checkpoint and physical minimization separate.

## Consumer receipt advancement

- Touches: `core.history_event_consumer` keeps its per-row identity enrollment before any mutation, including
  an attempted insert that conflicts. After insertion, the actual inserted rows supply the exact outbox
  coordinates. Each affected account receives one family invalidation carrying its full count of new
  associations. Conflicts add zero. Updates and deletes use the actual row pair so a moved consumer cannot
  borrow a different receipt's prior state. A state change wakes pending preference work before invalidating
  coverage. A coordinate-only update or deletion still invalidates coverage.
- Bound: one reverse lookup per distinct inserted event, one per update or deletion. A lookup examines up
  to 65 ordered roles and wakes at most 64. A fresh empty `access.erasure` observation excludes both effects
  because every preference job references its account barrier and only erased accounts have History coverage.
  The check never exempts identity enrollment. With barriers present the reverse lookup is planned against
  current directory size, including on a connection first used with an empty directory. The Effects owner
  keeps its 128-receipt admission limit and independent fresh and replay proofs.
- Growth check: `test/history/growth-consumer-advancement.test.ts` covers empty and live barriers, repeated
  consumers of the same event, multiple roles, conflict replay, address changes, rollback and unrelated
  outbox history at 256, 1,024 and 4,096 keys in the same partition. A separate same-session check grows
  the heap by 500 receipt locators after planning on three outbox roles and before statistics refresh.

## Select a job and recheck its home

Native History services drain runnable work at 25 ms intervals and recheck quiet inventories after 250 ms.
Family coverage checks for incomplete definitions, due scans and stale domain generations before entering its
claim transactions. Context provenance seeks the next pending home in its native delivery index, wrapping to
the first pending home when it reaches the end. An unresolved page stays durable while that home waits two
seconds before redrive. Record purges and selected History originals retain their native admission checks.

A family cursor that reaches a nonempty page at the account home releases its ordinary transaction before
admission to a native command there. That command must reread the barrier, inventory, fence and current page
before it can inspect receiving custody or install a watch. If another worker moved the cursor to a different
home, the next ordinary step handles it. An ordinary foreign receipt still lacks local custody and cannot
complete family coverage. Fencing or reactivating a home invalidates the previous coverage proof.
The receiving checkpoint commits at a new partition position with one
`com.rezics.history.family-coverage-advanced.v1` marker, including when recording a pending gap. It carries
empty data, no subject or account basis, and creates no receiving locator or consumer. Replaying a completed
cursor or verifying its proof leaves the head unchanged. The separate physical minimization marker never
serves as a family checkpoint or acknowledgement.

[Shared History work](../adapters/shared-history-work.ts) calls
[`advanceSelectedHistoryOriginal`](../adapters/work.ts). It admits the selected
`core.preference_history_job` phase and scan/verify
cursors through a released native command. The command's real transaction identity, immutable account barrier,
registry generation and absolute five-second deadline are persisted before its private callback. The job lease
only schedules this work. Durable original admission, one-shot entry, immutable allocations and recorded native
progress provide its execution provenance; neither a UUID nor the lease supplies Source/Library funding.
[Access's selected original contract](../../access/history-contract.md#transfer-original-and-private-history) owns the
callable signatures and disjoint allocation/control declarations.

`advanceSharedHistory` and nested `receiving.ts` readiness retain their operational transactions. Their query-only
liveness adapter does not manufacture `currentCommandResources` or an authorization principal.
`verifyAgentIdentityRecoveryArtifactReadiness` therefore retains
`agent-identity-recovery-command-resources-unavailable` before readiness SQL in that context. A caller with a real
live `CommandTransaction` independently retains its own admission and the same verifier bounds. The selected
identity SDK branch requires genuine additional Source/History and Library partitions and the installed prepaid
private caller. Their absence refuses only the affected child dispatch. It cannot enter the configured independent
`withAgentIdentityHistoryUnit` under a new reservation or fund a child from spent local controls.

## Retire a selected local copy

The [selected scan](../adapters/shared-history.ts) records one exact local obligation in
`core.local_history_work` with its cursor progress. A receiver and binary locator distinguish
the Link, Library resource and account-copy paths. Earlier unsupported copies keep their own
pending associations and coverage gaps. Outstanding work blocks the home proof. Only the last local
disposition may wake a job waiting on that specific gap. Other gaps keep their own redrive.

[Shared History](../adapters/shared-history-work.ts) alternates Link and Library resource work
when both are due. A separate service drives account copies. Each service tries one copy per
poll. A missed lock or failed attempt leaves durable work. The selected original still runs
independently. These attempts use their own reservations.

### Account copies

The [account-copy worker](../adapters/account-copy-work.ts) locks a selected original, its home
and the exact role union. Its registered owner checks the receipt or outbox event before the
worker may minimize the payload. The receiver version participates in the registry digest.
An earlier role association, a completed business request or a queue lease alone cannot retire a copy.

For [identity recovery](recovery.md), Main reads the sealed receipt and event pair, releases
the connection and obtains a Search observation. The final transaction verifies the selected
original again, including its epoch, the original event slot and the completed coordinate-only
`account_discovery_redrive` receipt. Missing Search evidence keeps the obligation pending.
The Platform-only process lacks this inventory and cannot certify its absence.

### Library bulk targets

The [receipt owner](../adapters/library-bulk-receipts.ts) resolves kind 4000 by its native
key, principal, operation, ordinal, request digest and destination transaction. For status,
entry removal and same-route Collection changes, the locked Library writer commits
`localTarget` in both the private receipt and terminal target evidence. The receipt and actor
locator must share their original transaction. Either retained source row must agree.
This still works after Library discards both rows and for eventless outcomes without a write basis.

Different routes can share a partition. A remote target requires the exact acknowledged
evidence, its [retained acknowledgement](../../library/bulk-contract.md#result-expiry-and-remote-receipts)
after expiry, or the initiating account's committed erasure barrier while the matching
manifest is locked. An acknowledgement digest cannot override a retained target. Another
participant may reuse prior minimization only with a current receiving proof for the same
locator, complete role union, erasure and partition epoch.

For an unused preview or cancellation before confirmation, erasure may release the remote
manifest after locking the fenced account and active destination. Both source reads must
show a null confirmation time, no result or evidence and a pristine pending target or
explicit cancellation. Every retained receipt key and the raw key must be absent. A confirmed
target or unavailable destination cannot use this disposition.

The [event owner](../adapters/library-bulk-events.ts) requires that receipt's current receiving
proof for the erasing participant. It checks the original write transaction and entire event
sequence. A status change ends in `bulk.changed`, optionally preceded by `entry.updated` and
an implied `follow.updated`. Deletion and Collection membership changes each use one slot.
The effects checkpoint must cover the slot. The follow activity or both Collection feed and
listing deliveries must have completed with coordinates only. Other slots have no deliveries.

Each lookup takes one header, target and acknowledgement key and at most three account
roles. The event checks read at most two transaction receipts, four event slots and three
deliveries, including an extra row in each lookup to reject ambiguity.

If a curator or delegating principal erased first, live expiry can
[observe the existing proof](../adapters/library-bulk-retired.ts) in its locked source
command. One read probes at most 100 ordinals, five candidate keys per ordinal and four
roles per unique minimized receipt including overflow. It verifies the participant's
sealed barrier and role digest at the current destination epoch. Library must match
the returned transaction to its locked acknowledgement, request digest and destination.
This observation grants no new receiving authority and writes no acknowledgement.

### Semantic Link

For a same-home `LINKS_CHANGED` event the [Link worker](../adapters/semantic-link-history-work.ts)
uses its own allowance and one transaction to verify the erasure barrier, retire the payload and
insert the receiving proof. A gap rolls back to the copy savepoint and reschedules that key.

For a Link slot, History requires exactly the registered Semantic locator receipt. A direct
delivery must complete from coordinates. A birth companion can transfer only to slot zero
of the same home, epoch and position. Its own workflow barrier must be absent and the birth
locator must have completed with a closed barrier. In both cases the original delivery must
have a completed native cursor. Extra consumers, an unfinished relation publication or a
lagging Links or Effects checkpoint still prevent minimization. Canonical announcements
consume the native population counter and receive no Link payload.

### Personal Library resource

One personal save creates two independent selections. Each original advances past exactly one
`library.resource.put` account receipt (4004) or `com.rezics.library.resource.changed.v1` event.
Only the personal owner, actor and principal on the account home qualify, with the existing optional
acting-human role. The [owner declarations](../adapters/library-resource-consumers.ts) include the
selected receiver version in the registry digest. A new generation revisits older positions one job
at a time. A new selection refreshes an existing slot under lock. Replaying an unfinished admitted
original remains forbidden even after a registry reset.

The [handoff](../adapters/library-resource-history-stage.sql) saves the original ID and active home
epoch in the same transaction as the recorded successor. An already minimized association with its
current barrier, epoch and role digest needs no new slot. The [worker](../adapters/library-resource-history-work.ts)
leases one key for ten seconds and releases that connection. A single native maintenance command
then [locks the same key and job](../adapters/library-resource-history-lock.sql) and checks the paid,
entered original, earlier scan key and exact recorded successor. Later selections can move the job
cursor while this key waits. The registry generation, barrier, active epoch, seal and source must
still match. An epoch change can reopen a pending scan. A stale ticket cannot consume a replacement.

The command locks the complete one-account role union and refuses independent identity custody.
It verifies the exact tokenized receipt or the original single-event slot, Effects checkpoint and
absence of other consumers. Subject retention still gates payload removal. The native minimizer,
receiving proof, current verification, exact slot deletion, conditional wake and empty
`com.rezics.history.minimized.v1` marker commit together. A gap aborts the command. A lost commit
reply leaves either that committed disposition or a retryable slot. This proves only this copy.

### Website progress receipt

The same lane handles one additional copy, the `progress_session.record` receipt (4005).
[Library](../../library/progress-record-receipt.ts) recognizes a bare, single-measure percent
amount written by the Website. It reconstructs the exact command digest from the accepted session,
previous revision and amount. An explicit measure ID can yield the same displayed result and a
different digest. It remains pending, as do clears, archive writes and other unsupported commands.
This disposition covers neither the update event nor ordinary record purges.

[Selection](../adapters/library-progress-record.ts) requires one account with exactly owner, actor,
principal and acting-human roles. It [reads the original](../adapters/library-progress-record.sql)
at the active home by token, matches its transaction, position, epoch and principal to the Website
write basis and excludes a requester or independent identity copy. It records a coverage gap for
an unsupported form without scheduling it. The leased command repeats the checks under lock before
minimizing a present response and issuing its proof in that transaction. A minimized response can
only be verified against its existing proof for the same account, barrier version and time, home
epoch, locator and complete roles. Verification checks the current header, basis and JSON null.
The old request cannot be reconstructed after minimization. A failed recheck leaves an outstanding
slot unresolved.

### Library work per attempt

The [local selection allowance](../../access/core/original-work.ts) reserves eight rows, eight
points, three statements, 4,096 bytes and eight empty seeks for slot and proof probes, both
foreign keys and progress invalidation. Progress classification adds 136 rows, eight points,
two statements, 24,576 bytes and eight empty seeks. Up to three attempts are prepaid.

The inverse locks at most two roles and checks identity exclusion. The five source points are
the receipt, basis, partition, current proof and independent identity exclusion. A response must
be uncompressed and fit 1,024 binary bytes. At most 128 key/value pairs fit their two four-byte
entries per pair. Flat scalar types and bounded integers limit text expansion before the 2,048-byte
projection cap. The byte allowance includes inspection, escaped output, transfer, decoding and
the canonical command digest input. A header-only verification reserves five rows, five points,
one statement, 1,024 bytes and five empty seeks.

Each separate five-second due attempt prepays 4,166 rows, 4,037 points, 1,177 statements,
235,520 bytes and 1,453 empty seeks before checkout. It covers the lease, one command and rollback,
three bounded role reads, two custody checks, fresh classification and header verification,
physical retention, [watch, locator and receiving invalidations](../adapters/agent-identity-inventory-work.ts)
and retirement. No collection candidates, identity metadata sweep, witnesses or engine requests
are admitted. An unsuccessful attempt consumes the full reservation.

## Durable Source inspection

In `durable.ts`, the eight-table physical inspection's complete 148/8/12/11888 bound (including its controls and
rollback slot) is reserved before checkout whenever it runs inside a Source frame. The mapping-only reservation is
also charged before `minimizeHistoryWork` checks out its first connection. `receiving.ts` command-resource calls
keep their local deadline while the reservation helper resolves the inherited original Source token and frame;
wrong-Pool and settled provenance therefore refuses before the next checkout or SQL dispatch.
