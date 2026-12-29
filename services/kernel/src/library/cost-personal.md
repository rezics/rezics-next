# Personal operation budgets

[Library](README.md) · [Cost index](README.md#cost)

Combine caller and transaction terms for loans, entries, Copies, progress and rebuilds. Each retry consumes its own attempt.

## Portable resources

Website and the Library desktop use [the same routes](resource-routes.ts) under
`/v1/accounts/{accountId}/library-resources`. The account in the path is always the signed-in actor.
Require the personal Library gate, an undelegated first-party client and the `library_resource:read`
or `library_resource:write` scope for the operation. Personal records belong to the actor.
For `organization:<id>`, active members and owners can read. Only current owners can write.
[Authority](resource-authority.ts) checks both homes, the account fence and the membership interval
on reads, writes and retries. An unavailable home fails closed. Responses are private and uncached.
Use exact operation markers from platform exposure for discovery. Generic account viewer actions
cannot identify a private resource by scope and ID or grant organization access.

GET by ID uses one owner and resource key. Missing and retired records return a null resource.
GET on the collection seeks the live owner index, optionally by kind, in ascending ID order.
Each snapshot reads one generation and at most `limit + 1` records (default 24, maximum 50 plus
one lookahead). Search checks the name, description, tags and target names of the first `limit`
records using the [shared matcher](../../../../packages/library-contract/src/portable.ts).
Follow `next` even after zero matches. For N live records of the requested kind, a stable full visit
takes `max(1, ceil(N / limit))` requests. Repeat the original query and account with each cursor.
A changed client, account, membership interval or query invalidates it. A scope edit, partition
epoch change or expiry requires a restart after 409.

With `repositoryId`, [the repository index](resource-repository-page.sql) seeks only active
component references in this scope after the last resource ID. One resource can contribute
up to 64 keys. Group them in ID order and stop at `limit + 1` unique resources before reading
their drafts by primary key. Apply any kind and text filters to the bounded window. Here N
counts distinct referring resources before those filters, independent of other projects in
the scope. The cursor binds the repository ID as well. Removing the last component releases
the resource from this index, while the allocation table keeps the retired target ID.

PUT by ID carries a quoted command UUID in `Idempotency-Key` and the scope, expected revision
and draft in the body. Revision zero creates. A matching positive revision replaces the draft or,
with null, removes it. A replay returns the committed ID and revision. Read again for current
content. Changed input on a reused key returns 422. Conflicts return 409. Resource kind, target
kind and repository identity stay fixed for their IDs. A component requires a live repository
in its own scope. Detach all incoming references before retiring that repository.

[Each write attempt](resource-store.ts) takes one generation lock for the scope, reads and
compares one record, then writes one revision. A repository deletion probes the reverse index
for one incoming reference. Two bounded batches release up to 64 old references and allocate
up to 64 new targets, each with at most one repository lookup. The receipt contains only ID
and revision. The change event contains no draft. [History](../command/docs/history.md)
guards at most two accounts and associates each with the receipt and event. Either the writer
or organization can reach its erasure barrier first. [Owner cleanup](retention-inventory.md)
removes target IDs, records and generation in that order.

The [search and revocation case](../../test/library/resources.test.ts) forces an empty first
window and a match on the last. [Terminal cleanup](../../test/library/erasure-owned-graph.test.ts)
crosses the page boundary for records and targets.

## Private physical-copy loans

The mounted loan routes expose one whole-request work seam carrying the original request, actor and absolute deadline; the sole manifest owner supplies the original funded frame with zero worker allowance, while Library keeps loan SQL and producer-owned costs at their existing owners.

Preserve authenticated generation-bound cursor meaning by resolving legacy sentinel cursors against
their exact retained loan; newly emitted cursors carry an explicit due-state discriminator and seek raw dated/null
index branches.

`loan-operation-bounds.ts` owns immutable declarations for copy and loan locks, loan-to-copy location, open-copy
uniqueness, generation read/advance, writes, copy/loan point reads, ambiguous legacy-cursor resolution and all
first/continuation pages. It freezes the exact scalar bind array used on the caller's live client. The public
`declareBound`, `sumBounds` and `repeatBound` arithmetic includes literal SQL bytes, JSON-serialized original
binds and schema-valid returned projections. When the existing command work association is active, it consumes
each declaration before dispatch; the charge remains on misses, negative probes, failed CAS and rollback. The
mounted routes pass the original HTTP request, actor and absolute deadline through one optional whole-request work
seam, covering command retries, page revalidation and current disclosure. The manifest owner must bind the original
funded frame there; Library creates no ledger or allowance. These leaves do not establish authority or receipt
success. Their eight-axis `WorkDimensions` translation explicitly drops only `engineRequests`, which is zero for
SQL-only leaves, from the declared public nine-axis vector.

Copy and joined-copy projection widths come from the existing admitted copy writer: kind and status IDs are
1–64 ASCII characters. The schema has no maximum width, so bounds use the writer's admitted vocabulary and do
not truncate stored text. Private names keep their exact Unicode and whitespace and admit at most 300 Unicode
scalars; the projection example uses four UTF-8 bytes per scalar. Loan dates, IDs and revisions use the existing
date-only Gregorian, UUID and int32 contracts. Original command SQL operands include the original name, dates,
revision, command time and transaction ID. No name lookup is performed.

The open-copy probe counts the partial unique-index result and the separate LIMIT node. Fresh insert work counts
the heap row and primary, open-copy, due, direction/due and owner index entries. Extension counts old and new heap
and index tuples. Return and void replace the open-copy and due entries with both history indexes. Generation
upsert includes the conflicting old tuple and the inserted or updated tuple. These relations have no foreign
keys, deferred constraints or mutation triggers.
The local leaf formulas keep logical rows, examined candidates, points, statements and bytes separate; empty
seeks retain the bounded miss slot. No leaf builds an identity witness or invokes Search.

Open pages are capped at 100, history pages at 50, and presentation at 100. First-page and history continuation
use their existing partial ordered indexes. Open continuation uses raw `(due_on, loan_id)` seeks for dated rows
and a separate bounded null-due seek. Each branch reads at most `page limit + 1` candidates, the union is ordered
and limited again, and current copies are joined by their exact routed primary keys only after the page is chosen.
The branch candidates, final page, copy probes, sentinel and repeated page reads are all charged. `LIMIT` is not
treated as an examined-row bound. History continuation uses the descending
`(COALESCE(returned_on, voided_on), loan_id)` index key.
Direction adds the matching leading key to each open or history seek. An open due-through predicate is inclusive
and reads only the dated range, skipping the undated branch. Both predicates are applied before the lookahead
and copied into the authenticated cursor binding and each response revalidation when supplied.

New open cursors retain the same account/filter/order binding, generation ceiling 2147483647 and 15-minute lifetime,
with a third `dated`/`undated` field to distinguish a real `9999-12-31` due date from NULL. Existing two-field tokens remain
valid. A sentinel token is normalized with one exact loan point read after the existing generation check; a
missing generation-current loan is an internal invariant error, not a new stale-cursor refusal. The resulting
raw index branches preserve due-ascending/nulls-last order without a restart or wider page. History uses the
closing day descending, then loan ID. A void advances the generation before the new closing key is admitted.
Listing captures the supplied token before awaiting and revalidates the
same generation at each mounted presentation read; changed generations retain the existing stale-cursor behavior.

The exact mounted Loan read uses the existing loan point plan for each of two observations, with owner admission
in both bounded read transactions. Each SQL leaf charges at most two native rows and point seeks, including the
Copy join, and one statement with the frozen routed Loan and account operands. The request uses the existing work
seam once. Person and Copy presentation receive one selected Loan, then the same exact Loan and Copy revision
and source are rechecked under the original deadline. The point path performs zero generation or page seeks,
and creates zero receipts, mutations or events.

The surrounding journey keeps its current owners: account/action/group and Entry admission, original/current
Library profile/source and copy revision evidence, Person mapping-before/after plus summary disclosure, command
receipt lookup/write/replay, partition/floor/epoch, Shelf effects, History/outbox events, native transaction,
checkout, time and terminal cleanup, and HTTP serialization. Person IDs are deduplicated only where the caller
already coalesces them; raw loan and current-copy page projections remain separately bounded. Current Person
disclosure can conceal `semantic_not_ready` or semantic `dependency_unavailable` while preserving the loan, but
overload, partition, retry-exhaustion and deadline failures retain their classification. Authorization precedes
receipt replay; replaying a return receipt remains distinct
from issuing a fresh return against an already-returned loan. Original parsed operands and the one absolute
request/attempt deadline survive retries and uncertain outcomes. Native composition remains at existing command
and source roots, not in an alternate scheduler or a receipt-derived plan. Copy-before-loan locking, exact revision
CAS, open uniqueness, disposal conflicts and retained history remain with the existing command owner.

Choice summary: The only cursor normalization change is the exact due-state discriminator and point lookup needed
to preserve the existing signed cursor while making dated-sentinel and null-due traversal complete.

## Entry

This attempt delivers immutable direct SQL plans for Entry point reads, lists, history pages and reviews;
the Entry mutation lifecycle composition continues separately. Keep SQL plans on the existing native association and
preserve authorization, exact receipts, source fences, deadlines and transaction custody.

### Read operations

`entry-operation-bounds.ts` declares the direct Entry SQL work for point reads, lists, state-history pages and
reviews. `entries.ts` reserves each declaration before its existing snapshot dispatch. Point reads include both
possible Entry lookups. Lists include their actual page branches and partition epoch lookup. Cursor limits include the sentinel; a cursor can dispatch both Entry
page branches. The state-history caller validates the public 1–50 limit and adds one sentinel before constructing
the plan. Its frozen operands are the same operands dispatched by `pageEntryStateChanges` on the authorized snapshot
client. Review includes the current Entry point and selected transition projection.

### State-history page

History page work can examine all 64 retained transitions, including discarded revisions and other incarnations;
the requested result limit does not bound those rows. Its direct SQL declaration charges the sentinel and all
projected rows. States use the existing 64-character vocabulary limit, command kind uses the longest native writer
name, JSON escaping uses six bytes per character, and timestamp projection reserves 64 characters for the
PostgreSQL range and timezone representation. The Entry cursor routes now select only the integer partition epoch
they consume. State history budgets both accepted pins separately.

The plan's zero identity metadata, witnesses and engine requests apply to these local SQL statements only. It is not
the complete Entry command journey or a native grant. Mutation preparation/currentness, action/group admission,
command receipts and retries, transaction controls, history append/prune/coverage, Shelf work, events/outbox,
rollback and response serialization still need composition at their existing owners. The command runner continues
to own execution and replay. Read-only history cannot repair an Entry; no-op and exact receipt replay cannot append a
transition. Retention and the public history/page limits are unchanged.

### Complete private Copy operations

Keep empty updates as ordinary revision/event writes; bind immutable Copy plans at the existing command,
read and inventory owners, preserving one original deadline and current Source/profile meaning through retries.

`copy-operation-bounds.ts` composes all nine axes with `@rezics/bounds`. SQL leaves retain compiled SQL, detached
original operands and escaped schema projections. Text uses the admitted 64/200/1000-character limits, profile labels
80 Unicode code points, timestamps and revisions their native widths, and pinned Type/Profile identifiers the immutable Definitions release ceiling.
Logical result rows, examined candidates, negative seeks, points, statements and bytes remain distinct. SQL and
Source observations invoke no Search engine; the explicit eight-axis native bridge retains that zero in the plan.

Each existing command attempt consumes its declaration before useful preparation and the tracked write transaction.
Its original runner, owner, client, admission, deadline and retry policy remain in charge. Current account/action/group
admission uses Access's accounting port, including the group exposure observation on the original attempt time.
The command envelope includes owner floor/share, time, partition, receipt candidates (including the transitional raw
key), Shelf, input/response serialization, History basis/outbox, and commit or rollback. Deadline-bounded recovery
probes and every dispatched retry remain charged. Creation binds one original copy ID through planning and retries.
Copy triggers include the indexed migration probes, owner-support live/absent arms, owner activity initialization and
the 64-state pin cascade. Native frame/connection owners retain single drain/release custody.

Create and update compare independently collected original/current Source anchors and accepted profile pins before
fresh mutation; preparation errors remain deferred until an authorized receipt miss. Empty patches still advance
the exact revision and emit `copy.updated`. Delete retains the locked revision and open-loan evidence. Restore reads
the retained original row, original accepted pins and current original subject, then performs the exact deletion,
revision and expiry CAS. Replacement subjects, copies, Entry incarnations and later deletion episodes do not replace
that evidence. Current authorization precedes exact original receipt replay; no declaration grants authority.

Point/detail roots compose owner transactions, migration fences, two current detail observations, original/current
Source reads, up to four distinct retained releases and mounted response projections. Optional current presentation
keeps its existing unavailable/retired behavior. Inventory keeps both raw filtered observations and epoch/cursor
comparison, all nine indexed variants, the raw createdAt/copyId frontier, and no hidden-page refill. The 100-row
maximum uses a separate one-row sentinel; options read at most 65 candidates for 64 values per dimension. Empty,
withheld and discarded rows remain charged. Only the actual distinct-release loop coalesces option release reads.

Native suites retain maximum filtered-page continuation, sparse/current-profile withholding, exact Undo, replacement
and expiry assertions. Added causal checks cover source/profile change during preparation, the ordinary empty update
and the mounted physical state/condition, filtered inventory, lost-delete-ack and exact Undo journey. These declarations are not native evidence; integration retains the named Copy, five
Search and root acceptance with `acceptance.failing=true`. Entry lifecycle, imports, loans/archive and scheduled
retention retain their existing owners; this composition introduces no scheduler or public edge.

## Progress

Progress discovery hydrates current Subject summaries after its session-list command completes, using the
resolved request Access capability and the admitted job's original absolute deadline. Summary hydration stays
inside the same admission permit; completing the command does not start a fresh request budget. The focused
route regression observes these inputs at the summary reader and retains the existing native assertions.
Continue, Feed, native growth and rendered seeded journeys remain unaccepted pending a whole-feature outcome.

Mounted Progress HTTP acceptance creates Semantic subjects through `/v1/subjects` with the existing
signed credential fixture, preserving producer-owned Access and command-history evidence. Parser witnesses keep
an invalid subject paired with a valid mode and test invalid mode separately, without asserting validation order.

The existing Progress and Continue descriptors retain their native session commands and response contracts.
An operation declaration describes work; it supplies neither owner authority nor evidence of execution.
Native owner admission still precedes receipt lookup. A completed mutation receipt and its current presentation
are independent: failure to present current source evidence cannot erase or acknowledge a mutation.

### Command identity and currentness

`session-operation-bounds.ts` supplies closed nine-axis SQL and native composition declarations using pure
`@rezics/bounds` arithmetic. The existing `createLibraryCommandRunner` remains the command boundary. Session
commands now bind its existing Access port, retain one absolute preparation/authorization/execution deadline,
and consume one immutable whole-operation declaration per native attempt. Included SQL, preparation and transaction leaves execute on the original resources without a second charge. Account/action/group preparation and final
native authorization keep their original Access producers and accounting. No declaration opens a connection,
changes an owner, manufactures execution evidence or grants another allowance.

Bind immutable original operands at the session store and existing command owner, preserve public
journal identity, and use causal native journey assertions for repeated measures, preparation replacement,
independent presentation failure and first/next pages. A source observation, including an independent version source, is checked again at the end of preparation before the owner connection is acquired;
a redirect, identity/profile replacement or hidden source cannot admit a value prepared against obsolete meaning.
Preparation failures remain deferred until the fresh body, so an exact authorized replay remains independent of
later source changes. A matching current value is never a receipt for an older command.

`patchSessionJournal` retains principal, command kind, key, session ID and normalized patch including expected
journal revision, with public `admission: null`. Trusted import identity remains outside the digest. Private
assertion runs only in a fresh mutation transaction after session locking and owner admission. Failure rolls back
without a successful receipt; replay preserves its original response after later corrections/clear without
reasserting an obsolete review. The journal revision remains independent of progress revision.

### Execution derivation

Each SQL plan freezes a deep copy of the original operands and dispatches those operands on the caller's live
client. Its declaration separates raw candidates, examined rows, points, identity metadata, empty seeks,
witnesses, statements, serialized bytes and engine requests. Literal compiled SQL and original serialized binds
are separate byte terms. There is no observed-row repricing. The explicit eight-axis adapter retains a documented
zero ninth axis for this SQL-only family; Search's engine calls stay at Search's native root.

Session reads include UUIDs, int32/bigint projections, 64-character PostgreSQL timestamps, 128-character unit IDs, 256-character escaped
locators, the native numeric range, the independent 4096-byte additional-measure JSONB ceiling and immutable
Definitions release ceilings for pinned identifiers. Journal projection includes its 2000-character/4096-byte
reflection and nullable dates/assessment. Change projection includes both original add/remove lists and cursor
or lifecycle intent. No fixed 8192-byte projection or population estimate substitutes for these terms.

Mutations include old/new heap/index entries, owner source/fact/discovery heads,
consumption and reported-year statistics, assessment/year/profile/subject counters, owner member scope and
current-progress refresh. Refresh removes every old measure and inserts every new measure, up to eight per side,
including same-state writes and journal updates. Sparse adds/removes price original inputs, conflicts and child
source-fence triggers; clear prices the retained 20000-key native cap. Start also declares accepted meaning rows
and the second refresh after meaning insertion. Failed CAS, stale revision and rollback retain dispatched work.
Nested statistics bytes use their bigint, UUID and escaped profile-key projections for every reached tuple;
current-progress values include the complete projected meaning and numeric operands on both refresh sides.

The command control declaration includes authoritative time, native account hold, original receipt candidates,
replay projection, transaction controls, commit/rollback, no-effect and event fences, History attribution,
outbox, original receipt input and repeated response serialization, including the primary measure repeated in the public measures array. Executor retries retain native custody and
the original deadline; declarations do not introduce a runner, scheduler, retry or permission protocol. Shelf
gate/owner composition includes first initialization, existing durable backfill run/step creation, run reads,
head locks, activity and Entry activity effects. The future backfill pages retain their own operation owner;
creating its durable continuation does not claim those pages have executed.
Core's pre-preparation time mint and post-rollback partition checks include their read-only transaction controls.
Fenced recovery probes are bounded by the original remaining deadline divided by Core's existing 25ms pause;
each probe uses a released checkout, and the attempt declaration includes failed-read rollback work.

### Current presentation and continuation

Current presentation and first/next page roots consume complete immutable read declarations before dispatch. Current presentation includes original-release, current Source/profile, version-disclosure and final verification, including a changed active profile after rendering. Rendering is charged before invocation, including failure after a completed command.
Released owner snapshots surround the render and final source/epoch/fact comparison. Expired snapshot cleanup rolls back on the original raw connection before its single release. The original command's
receipt remains replayable if rendering fails. Historic meaning never selects a replacement release. Discovery
uses one bounded release batch and independently serializes all repeated measure presentations.

Subject/session/unit/change pages retain default 20 and maximum 100; owner discovery remains maximum 50.
First subject pages price one range; next pages price both timestamp ranges before their merge discards raw
candidates. Owner discovery prices candidate IDs and joined facts separately. At the capped helper's maximum,
the separate one-row sentinel probe is its own SQL plan. Raw sentinel work is charged even though no sentinel
is returned. Cursor scope, epoch, discovery generation, order and exact raw frontier are unchanged; there is no
hidden refill or unrelated-history scan.

The existing native session/profile/activity/HTTP/growth suites own behavioral evidence, including maximum
repeated measures, sparse units, correction/clear, stale journal revision, replay after later edits, private
assertion rollback and independent current presentation. Five Search suites retain their Source contracts and
scales. Verify mounted behavior separately.

## Shelf rebuild invocation custody

Compose costs at the existing request/page/recovery/segment owner, preserve exact Core replay and
publication/retirement, and select Core's existing one-attempt maintenance hook beneath DBOS's eight attempts.
Retain one original five-second deadline through released preparation and the one conflict reconciliation. Use the
existing maintenance/page/activity suites for receiving, adding only causal interruption, source-change, replay and
retirement assertions; retain their growth scales and all five Search suites.

`shelf-maintenance-bounds.ts` owns immutable nine-axis SQL and command declarations. Each dispatch retains literal SQL,
serialized original operands, schema-specific escaped projections, logical result limit and examined-work bound.
The eight-axis native translation names every shared axis explicitly. These producers execute native SQL and the
existing DBOS enqueue; they issue no engine requests. Trigger/deferred work, empty probes, discarded contributions,
collision retries and terminal cleanup remain charged independently of returned row counts. Statements returning one
aggregate are not one examined row. No population constant or post-dispatch rowCount repricing supplies a bound.

The runner uses the original Pool and transaction, current account/gate/run evidence and private allocator WeakMap
provenance. Its declarations supply neither authorization nor execution evidence. The command scaffold is reserved
before checkout, separately from phase and Access work, and settles after Core drains and releases its transaction.
Its terminal reserve includes failed COMMIT and expired ROLLBACK. Existing Access accounting retains action/group
costs. The released account anchor uses the native account SHARE query; the live command still calls `shareAccount`.
A released Access client is not a CommandTransaction.

Source observation retains the page deadline and RR snapshot. Narrow size points precede otherwise unbounded full
Type/address projections. Root comparison and old-reservation retirement likewise derive bytes from indexed native
length metadata before useful work. Full source input and final publication stay proportional to exact input bytes;
continuations transfer at most 25,600 staged bytes. Metadata observations never retransfer the full Type. The allocator
uses the same live client, original run/epoch/build and existing bounded UUID/edge retries; public plans cannot mint it.

Request owner/kind/key, page owner/run/epoch/sequence/segment, fixed header, recovery keyset and enqueue locator are
retained across awaits. Already advanced pages reach ordinary Core replay without fresh source preparation. Source
change before useful work cannot attach mixed identities. Page effects, source frontier, receipt and successor intent
commit together; rollback leaves the same resumable header. Only whole-build native validation permits publication.
Old-generation counts/reservations and scratch retire through their bounded phases before the terminal receipt.

Page100 and segment100 bound invocations, not future durable pages or a whole-account rebuild. Purge remains the
separate erasure owner's command retry and worker policy. Native receiving must exercise interruption/retry, full-page EOF, source changes,
duplicate/out-of-order replay, publication and acknowledged retirement with unrelated population growth. Compiler
output and arithmetic declarations are not receiving passes; affected Kernel/root receiving remains required after
integration. Search's five receiving suites remain unchanged.
