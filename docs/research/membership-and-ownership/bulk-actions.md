# What a bulk confirmation actually covers

[Current contract](../../capabilities/library/bulk.md)

A changing selection can turn a bulk operation into a different command. These examples explain when to bind a membership snapshot and when to ask for a fresh choice.

## Three primary systems and their specific lessons

**PostgreSQL, documented facts.** Read Committed modification predicates are rechecked against a concurrently updated row; Repeatable Read retains its earlier snapshot. Serializable can reject a nonserializable transaction, but does not unite independently committed transactions. Row locks last until transaction end; locking existing rows does not lock absent predicate matches. See [isolation](https://www.postgresql.org/docs/18/transaction-iso.html) and [locking](https://www.postgresql.org/docs/18/explicit-locking.html). These support native conditional target writes, not a job-wide transaction.

An [exported snapshot](https://www.postgresql.org/docs/18/functions-admin.html#FUNCTIONS-SNAPSHOT-SYNCHRONIZATION) is importable only while its exporting transaction remains open. Pinned [`src/backend/utils/time/snapmgr.c`][pg-source] removes exported files at transaction end and rejects import from another database. **Inference:** retaining its textual ID across preview, user think time and restart cannot supply the required durable population or fresh permission. Keeping a connection/transaction open across those stages would violate this journey's bounded native placement.

**DBOS, documented/source facts.** [Steps](https://docs.dbos.dev/typescript/tutorials/step-tutorial) checkpoint results and may execute more than once before checkpoint. Pinned [`src/dbos-executor.ts`][dbos-step] records output after the step body returns, leaving a commit/checkpoint crash gap. [`src/client.ts`][dbos-client]'s `enqueueInTransaction` uses the caller's system-database transaction: intent and local state can commit together. **Inference:** reuse REZICS's Core/WorkClient same-client enqueue and exact native receipts; a DBOS checkpoint is neither target authorization nor an effect receipt for a different native transaction.

**OpenTofu, documented/source facts.** A [saved plan](https://opentofu.org/docs/cli/commands/plan/) records intended changes; saved-plan [apply](https://opentofu.org/docs/cli/commands/apply/) consumes that plan without replanning. Plans may contain sensitive values. Pinned [`internal/backend/local/backend_local.go`][tofu-source] locks/refreshes state before comparing saved lineage/serial; `backend_apply.go` retains the state lock through apply. **Inference:** the useful pattern is an exact plan plus native currentness coordination. Its state serial works because participating state writers share that state/lock boundary; a Library source digest over multiple independent homes has no equivalent guarantee. Saved plans also do not freeze provider permissions.

The shared pattern is retained intentions, explicit commit, native concurrency controls and recoverable evidence. None of these systems supplies REZICS's admitted-source authority or complete cross-home population currentness. They constrain this design; they are not an impossibility proof for other primitives.

## Four separate bindings

| Binding | Retained evidence | What must remain live |
| --- | --- | --- |
| Frozen selection / intention | Exact source definition and explicit original IDs; canonical subjects; actual occurrence IDs where applicable; per-target expectations, action arguments, stable receipt locators; immutable manifest generation | Never append or re-query into a sealed generation. A fresh preview is a new operation, not replacement rows under an existing confirmation. |
| Structural / semantic / identity freshness | Source identity/incarnation, admitted filter and order, immutable accepted profile/state meanings, complete original closure and dependency observations, preparation/output generation | Shared owners revalidate complete affected scope, including exclusion/NOT/order and arrivals behind the frontier. A header revision, hash, cursor or list of returned subjects is insufficient. |
| Current admission / disclosure | Retain the admission's provenance and applicable source/mount/resource identities, not an allow token | Source gate, viewer/account lifecycle, current original **and** terminal disclosure, foreign dependencies and permitted mounted use at every relevant read/attempt. A source observation never grants authority. |
| Target execution | Exact expected incarnation/revision or absent-slot generation; member lifecycle expectation; immutable command request/key/digest | Current action/resource authority, current profile acceptance for new values and native target CAS. One target conflict does not redefine the selection. |

Everything/state views retain generic accepted `(profileId, stateSetId, stateId)` and immutable release pins; labels and active-head positions are not identities. Historical facts retain their meanings. New status intentions use the real current native validator; no closed five-state set, type-name inference or legacy fallback. Label-only presentation changes need not change membership, although an existing stricter source revision check may conservatively reject. A changed accepting meaning is never silently substituted.

[dbos-client]: https://github.com/dbos-inc/dbos-transact-ts/blob/980dc55095f445b189aecb59e7f3334345179f65/src/client.ts
[dbos-step]: https://github.com/dbos-inc/dbos-transact-ts/blob/980dc55095f445b189aecb59e7f3334345179f65/src/dbos-executor.ts
[pg-source]: https://github.com/postgres/postgres/blob/700b422af7e26cf310caf3fb76d78f4c8ca39c1f/src/backend/utils/time/snapmgr.c
[tofu-source]: https://github.com/opentofu/opentofu/blob/6356fbe3f4049fd2a87081875f23d2f9285d1ce1/internal/backend/local/backend_local.go
