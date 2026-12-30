# Retention work and account deletion

[Library](README.md)

[Record withdrawal](deletion.md) preserves the source through both stages.
The shared Trash deadline limits owner access. Reaching it never queues deletion of
entries, copies, labels, assignments, logs, members or Collection graphs. No Library
retention schedule scans those episodes. Live read paths continue to use their
existing state and visibility predicates. The [inventory](retention-inventory.md)
and [participant](erasure-participant.md) track terminal custody independently.

## Account deletion

Account deletion is terminal at T. The account-delete result for this contract contains only `deletedAt`; there is no
account restore, account restore window, account-generation counter or account-restoration event/port. Ordinary
private/unlisted reads, exports, counts and producers must be fenced immediately at T, including workers before
any effect. Accounts owns one erasure coordinator with a fixed versioned participant list: Access, Auth, Library,
financial Commerce, content/media, community/ratings/notices, Semantic/Zones, Search, Imports, and shared history and
delivery. Library acknowledges actual complete cleanup or no applicable data, never dispatch. Minimal completion
persists in PostgreSQL outside DBOS history to prevent late resurrection. Financial Commerce acknowledges its own
retention/minimization separately. Accounts emits `account-tombstoned.v1`; Library's registered terminal consumer
performs bounded child-first cleanup and withholds completion while evidence is incomplete.
Private and unlisted Collection reads recheck the curator tombstone. Keep the T fence and private cleanup
independent of asynchronous dispatch, platform grants, hold support and the ordinary 30-day delay.
See [terminal participation](erasure-participant.md) for the local phases and outstanding shared custody.

Account-retention and child-before-parent outcomes drain actual durable cleanup at unchanged T. They inspect native
rows and persisted work state; advancing 30 days is not part of account-erasure eligibility. Crash tests arm the
failure before account deletion, then restart against the same durable stores. Ordinary per-record tombstones retain
their independent 30-day undo deadlines and can never reopen a deleted account.

The retained Collection set is **only active PUBLIC Collections at T**. These Collections remain visible with
stable Collection/member identities and de-identified account attribution; no ownership transfer or new account
identity is created. Private, unlisted and already-deleted
Collections are withheld and their personal/private payload is erased by bounded durable cleanup from T, including
previously-public Collections whose visibility is private or unlisted at T. Already-deleted Collection graphs are
erased and produce no public output. Freeze a public dynamic
Collection's LAST COMPLETELY PUBLISHED GENERATION A; discard pending B and never evaluate a fresh query at T over
undisclosed private facts. Erase private query/source data. Curated output freezes its last published
occurrences/notes; keep stable identities and de-identified attribution, with no ownership transfer or new
publication. No unlisted Collection is retained. Published-log payloads and private source sessions are erased by
bounded cleanup from T; do not revive an unpublished or retracted snapshot. Account deletion cannot be restored;
independent record tombstones keep their original deadlines but cannot reopen a deleted account.

The existing privacy contact remains the assisted removal/data-copy channel; add no legal timetable or self-serve
export. Native completion and overall evidence custody are separate claims. The inventory below lists required
cleanup, not an implemented guarantee. Logs, caches, exports, replicas and backups lack a complete Library-specific
custody inventory and enforced erasure deadline; do not make a blanket physical-erasure claim while those boundaries
remain open.

## Collection cleanup at account erasure

`purgeTerminalCollectionPage` consumes the actual terminal participant's authorized command and native current
erasure scope; `erasure-owned-graph.ts` calls it through its existing receipted workflow. It rechecks the exact
current owner/head and erases independent local work without a second participant or account runtime. Its local
result never acknowledges Access erasure.
Public and previously public source evidence stays retained pending independent disposition.
The [native capture operation](native-source-custody.md#native-capture-retirement)
validates the exact capture identity, current owner, incarnation, partition, generation
and terminal erasure obligation. A deleted Collection or elapsed record deadline
cannot authorize retirement of its capture. Superseded derived generations have
independent eligibility under their Source owner.

An unreleased hold blocks retirement even after source/writer generations advance. Retained revalidation and
release can use the exact deleted source or real terminal account scope without granting fresh reads or holds.
Only committed native releases with the receipt's transaction binding can be retired; a release written in this
command remains pending until a later command. One attempt examines at most 80 raw hold keys and the fixed native
account/partition/source/control/capture/receipt points (at most 100 raw keys including default discovery), deletes
released children first, then the native receipt, then the capture. A full child page leaves parents for the next
attempt. Every operation reserves actual plan bounds and returns its consumed work receipt; discovery composes
with that same fixed local allowance and absolute command deadline. Neither a locator nor an opaque capture brand
supplies authority. Non-cascading FKs and parent/control locks serialize late holding against retirement.

The existing owned-graph runner also pages the account-leading capture index, invokes the same owner operation,
and checkpoints bounded release progress through its original receipted pages and finite continuations. Blocked
captures/graphs remain pending. After the last source-writer hook and fact-source-head barrier it removes bounded
provably owned writer controls, repeating full control pages. Future Collection writes preserve the actual native
curator locator on the fence, including parent deletion; capture initialization supplies the same native owner.
Account controls derive ownership from their exact native account key. Collection controls with no surviving
native provenance remain unattributed pending, never guessed from a route or globally searched/backfilled. Public,
foreign or still-referenced controls remain retained. The erasure probe inventories the capture/receipt/hold FK
family and known fence locators; capture absence proves local child absence by FK, never shared custody closure.
Output generations and immutable publication receipts have indexed actual account locators. The same positive probe
inventories their head/member FK family and publication receipt after source curator minimization. Every output
copy blocks terminal parent/control removal until shared disposition exists, including pending/cancelled
copies. Neither output absence nor these family obligations certify global no-data or destination release.
A capture-family pending entry does not assert a receipt or hold row exists for every unfinished capture.

General Source holds and foreign destination disposition remain pending at the terminal recovery boundary.
The Source sweep resumes terminal cleanup of a frozen built-in generation after its
exact committed successor becomes current. These guards create no capture, permission
evidence or second Source engine.
Require exact destination disposition independently of [Source capture](collections.md). Metadata,
raw readers, listing stamps, DBOS success or an empty destination page cannot establish public purge.
Access owns resource and grant cleanup. Core owns receipt, outbox and work-payload minimization.
Library cannot delete their records or fabricate acknowledgement. Check crash recovery, public
disposition and native worker growth separately.
