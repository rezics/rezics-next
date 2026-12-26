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

## Retire a delivered Link copy

When the selected scan reaches a same-home `LINKS_CHANGED` slot, it writes the exact locator
to `core.semantic_link_history_work` in the cursor transaction. An earlier unsupported
artifact keeps its pending locator and records a home coverage gap while the scan advances.
A due relation unit uses its own local allowance and one bounded transaction to verify the
erasure barrier, retire the outbox payload and insert the exact receiving proof. A gap rolls
back effects to the copy savepoint and reschedules the same indexed key. A remaining key
blocks the home proof. Source and Library allocations are independent of this native work.

For a Link slot, History requires exactly the registered Semantic locator receipt. A direct
delivery must complete from coordinates. A birth companion can transfer only to slot zero
of the same home, epoch and position. Its own workflow barrier must be absent and the birth
locator must have completed with a closed barrier. In both cases the original delivery must
have a completed native cursor. Extra consumers, an unfinished relation publication or a
lagging Links or Effects checkpoint still prevent minimization. Canonical announcements
consume the native population counter and receive no Link payload.

In `durable.ts`, the eight-table physical inspection's complete 148/8/12/11888 bound (including its controls and
rollback slot) is reserved before checkout whenever it runs inside a Source frame. The mapping-only reservation is
also charged before `minimizeHistoryWork` checks out its first connection. `receiving.ts` command-resource calls
keep their local deadline while the reservation helper resolves the inherited original Source token and frame;
wrong-Pool and settled provenance therefore refuses before the next checkout or SQL dispatch.
