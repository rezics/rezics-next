# Retention work and account deletion

[Library](README.md)

Separate ordinary due pages from terminal account cleanup. Start with [record policy](deletion.md) for user-facing behavior, then follow the [inventory](retention-inventory.md) and [participant](erasure-participant.md).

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

## Ordinary label expiry

`purgeLabelRetentionPage({pool}, {partition, limit, after})` is private maintenance, called by the single
Library WorkModule's registered `library.labelRetentionSweep` UTC schedule every ten minutes. It needs no user
grant. Service clock injection follows Core's native time adapter; neither a cursor cutoff nor request time can
make a row eligible for deletion. Each actual write uses the owning Core partition fence and current account
share fence before examining the exact deletion episode. Account T wins; ordinary cleanup cannot restore or
reconstitute an account, and leaves terminal cleanup to its existing owner.

Discovery walks the sixteen routes of one physical partition, seeking the existing partial
`personal_label_purge_due` and `label_assignment_purge_due` indexes by exact route, original deadline and tuple.
There are at most thirty-two empty index seeks per page. Raw discovery plus selected child keys is bounded by
`limit` (1..100); parent/fence/CAS/absence metadata points are additional fixed indexed work. A returned cursor
uses at most 2048 bytes and the entire result at most 4096. An empty partition returns an exhausted null cursor.
Internal base64url cursors contain only version, partition/route, source kind, native cutoff, exact technical
identity/revision/deletion timestamps and child highwater. They never carry a name or public list authority.

A captured parent is rechecked and locked exclusively before its owner/label child keyset is read. Child identity,
revision, slot and deletion timestamps are exact CAS predicates. A live child of the deleted parent, or an
independently expired child, is removed; a later independently deleted episode retains its original window. The
parent remains only until indexed child absence permits its exact physical delete. A later sweep retries skipped
children; restore/redelete and admission/reclamation defeat old captured episodes. No slot is released in another
row and no retained metadata is recreated. Purging already-hidden rows does not advance `fact_source_head` again;
the delete hooks still invalidate physically deleted live facts under a live parent.

No new persistent field, row or index is introduced. A sweep segment runs at most 100 page steps and checkpoints
its small cursor in existing DBOS history; a deterministic maintenance-queue continuation carries an unfinished
frontier. Commit before checkpoint is safe to retry: all SQL predicates recheck source truth, and only a real
physical deletion emits the minimal private `label.retention-purged` event. There is no user command receipt or
new permission on this internal path. Existing catalogue/assignment command receipts remain with their producers.
Shared copies added here are owner/label IDs in the Core outbox event and exact technical cursor keys in DBOS
workflow input, output and step history. The event declares the actual shared-history personal subject contract.
Their owners must minimize these private identities through shared custody; workflow age alone is not erasure and
missing durable-work custody stays pending. No new account-erasure participant or NoData acknowledgement is added.

Incarnation cutover adds personal owner custody in the same shared DBOS stores: page step inputs and outputs carry
the private raw-key boundary (route/account/subject), continuation step input and child workflow input copy that
boundary, and segment/workflow output checkpoints may retain it. Root/sequence IDs and aggregate counters are
technical progress; they do not remove the personal status of a copied owner key. Discovery's revision,
transaction ID and `xmin` stay in memory and are never checkpointed. The cutover creates no receipt/outbox payload
and no parallel custody registry or erasure participant. Accounts' shared-history minimizer owns all actual DBOS
status/input/output/operation/message/checkpoint copies and their exact locators. Until producer coverage supplies
that custody, minimization stays pending; neither a successful sweep nor workflow age proves None or permits ACK.

Native tests cover original expiry, child pages, source/commit crash cuts, stale parent and assignment episodes,
slot reuse, account T and fixed-page growth including raw SQL, control, SDK, bytes and occurrences. These outcomes
prove ordinary local expiry; the terminal inventory below still owns all live/deleted rows and incomplete shared
custody. Generated-client and full page acceptance remain with the catalogue/assignment command slice.

## Collection ordinary cleanup implementation

`collection-retention.ts` is registered once by `libraryWorkModule` on the existing maintenance queue
(concurrency two). Its ten-minute schedule visits the fixed 4,096 partitions by the generated `partition_no`
and `collection_retention_due` index. Each seek returns at most eight exact owner/Collection/deletion/revision/
original-deadline identifiers, with PostgreSQL timestamp precision preserved. Each durable input/result is capped
at 4,096 bytes. Segments contain at most 32 discovery or cleanup steps; continuations retain only those exact
identifiers and the indexed cursor. Inactive partitions are explicit pending observations and retried by fresh sweeps.
A deletion with outstanding custody stays due for the next sweep. The current sweep continues from that deletion's
exact index key so later eligible deletions can be processed.
The cursor is a direct index tuple lower bound, including on prepared generic plans; the initial seek starts at
negative infinity rather than filtering already-examined predecessors through a nullable-cursor disjunction.
No payload, permission claim, source readiness or foreign disposition enters a checkpoint.

Every ordinary physical page holds the native active-account share fence before locking the owning Collection.
It rechecks the current owner, deletion ID, revision, original strict 720-hour deadline at Core authoritative time,
and public/native capture custody. Restore/redelete therefore defeats an old page. A terminal/fenced account is left to the one
terminal participant. Each cleanup transaction removes at most 64 raw children from the first remaining indexed
prefix, so a commit lost before a DBOS checkpoint can safely repeat that exact episode. No live fact generation,
public count or listing decrement is emitted at physical purge. Expiry cannot extend Undo.

For never-public private/unlisted graphs, all `collection_member` rows (live and independently retained episodes,
including notes, subject support, ordinal, times and transaction metadata) precede all generations of
`canonical_source_fact` (full primary-key order), then `canonical_source_state`, then
`builtin_state_reference_source` (the existing Collection-leading support index). The built-in reference row and
the owner's bounded pin array are removed next, and the Collection head is last. Parent deletion rechecks empty
child prefixes and revision/source generation. Its title, description, visibility, presentation/cover, curator,
member/order counters, profile/built-in pins, transaction and all times disappear together. The Collection PK,
curator indexes, sitemap and due indexes follow normal row deletion. A listing-history row is public custody,
not permission to drop evidence. No cross-home transaction, global/history scan, OFFSET, JSON discovery or cascade
is used. The fixed empty probes plus one nonempty 64-key page stay below 100 raw keys per transaction.

`purgeTerminalCollectionPage` consumes the actual terminal participant's authorized command and native current
erasure scope; `erasure-owned-graph.ts` calls it through its existing receipted workflow. It rechecks the exact
current owner/head and erases independent local work without a second participant or account runtime. Its local
result never acknowledges Access erasure. Public/previously-public source evidence stays retained in both paths.
The native factory now exposes the closed [`retireCapture` owner operation](../../../../docs/library/collection-source.md#native-capture-retirement).
Ordinary never-public private/unlisted due cleanup calls it before its capture guard. The operation rereads the
exact capture identity, current owner/incarnation/partition and current source generation under the same live
Core command and native T. Ordinary eligibility requires the original deletion ID, revision and strict 720-hour
deadline; terminal eligibility requires the actual deleted/fenced account and current Library erasure obligation.
Active-source repair is refused. Restore/redelete and captured Undo semantics remain unchanged.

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
After a never-public private/unlisted head is removed, ordinary cleanup also removes its exact provably owned
Collection control, after the final DELETE hook. This adds one control-key point and two indexed empty-prefix
probes; the cleanup result retains its business-graph row count. Shared active-account controls are preserved.
Account controls derive ownership from their exact native account key. Collection controls with no surviving
native provenance remain unattributed pending, never guessed from a route or globally searched/backfilled. Public,
foreign or still-referenced controls remain retained. The erasure probe inventories the capture/receipt/hold FK
family and known fence locators; capture absence proves local child absence by FK, never shared custody closure.
Output generations and immutable publication receipts have indexed actual account locators. The same positive probe
inventories their head/member FK family and publication receipt after source curator minimization. Every output
copy blocks ordinary/terminal parent/control removal until shared disposition exists, including pending/cancelled
copies. Neither output absence nor these family obligations certify global no-data or destination release.
A capture-family pending entry does not assert a receipt or hold row exists for every unfinished capture.

General Source holds and foreign destination disposition remain pending at the terminal recovery boundary.
The Source sweep resumes terminal cleanup of a frozen built-in generation after its exact committed successor
becomes current. Ordinary scheduled sweeps retry released private due captures. These
guards create no capture, permission evidence or second Source engine.
Require exact destination disposition independently of [Source capture](collections.md). Metadata,
raw readers, listing stamps, DBOS success or an empty destination page cannot establish public purge.
Access owns resource and grant cleanup. Core owns receipt, outbox and work-payload minimization.
Library cannot delete their records or fabricate acknowledgement. Check crash recovery, public
disposition and native worker growth separately.

Cost: a fixed route-led due seek and account/head points, followed by one bounded child prefix and exact deletes:
O(k log R) indexed blocks and O(k) rows for k <= 64, plus fixed account/partition/empty-prefix work. Total work
follows the removed local graph. The retained native tests cover local exact episodes, non-revival, child-first
expiry and explicit public pending; the shared growth test measures the due seek. These tests do not establish
public custody, terminal completion, default-runtime crash recovery or whole-graph growth proof.

Adding ordinary Collection Undo also requires extending the exact route inventory in `test/kernel.test.ts` with
`POST /v1/collections/:collectionId/$restore`. Its `Missing` type and exact served-route equality intentionally reject
any new route absent from that inventory. The public custom-method spelling is `:restore`, as for existing lifecycle
routes. A delivery that freezes the current inventory while requiring this new route has incompatible acceptance;
neither hiding the route from the inventory nor erasing its generated client type is a valid correction.
Measurements use 256/1024/4096 rows, actual examined source keys/SQL plans/shared blocks/statements, fixed P, and
ordinary retained/future-due/ineligible predecessor rows. Counting only returned/deleted rows is insufficient.
Native page receipts, child/parent checkpoints and stale-generation guards must remain inspectable after crash/restart.

Use the existing command, effects and DBOS surfaces with indexed owner pages. Completion requires
all phases and shared-store acknowledgements. Empty ordinary reads or local purge alone cannot establish it.
See the [participant’s current coverage](erasure-participant.md) and [retention inventory](retention-inventory.md).
