# Entry lifecycle costs

[Library](README.md) · [Cost index](README.md#cost)

Trace one private entry from its active slot through clear, Undo and collection. Include the owner counter and invalidation hooks.

## Book result shelf states

A public result alone cannot establish whether even the first Book, Edition or Game is on the reader’s shelf.
A separate private request per row would repeat account admission and Subject disclosure for every
result. [One request](visibility.md#bounded-viewer-facts) instead covers a complete Search window.
It accepts at most 50 unique UUIDs, before work, and never scans the reader’s Library. Each submitted
ID goes through one batched Subject opening and a final exact currentness check. At most 50 original
and 50 corresponding identity keys enter the existing viewer-facts reader. Its Entry reads use
[owner and Subject keys](viewer-facts-entries.sql). Generic and typed references fit one 100-key
Access batch per action visit. Keep the producer’s 16 KiB input, 64 KiB output and currentness
limits, including its counted-vote and identity checks. The visible output and temporary lookup
maps are linear in requested rows. Refuse the 51st ID and keep public results readable on failure.
Home already owns this reader and issues no additional request.

## Native entry incarnation cutover page

- Touches: one partition metadata point and at most 100 materialized raw live entry keys through the route-leading
  primary key; each legacy candidate separately pays Core's native gate/time/partition/account fences, an exact
  row lock and the existing NULL-incarnation CAS. Native fact-version hooks stay installed. Nonlegacy rows, failed
  CAS and fenced/terminal candidates remain charged; no history, catalogue, NULL count or payload scan is admitted.
- Bound: at most 100 raw keys, cursor at most 512 encoded bytes, complete page output below 4,096 bytes; fixed SQL and
  control work per candidate plus indexed depth. The page service performs at most one source page per turn.
  Only the schedule and lease persist outside the native source. The transient source versions stay in process.
- `entry-incarnation-cutover-growth.test.ts` independently grows unrelated live entries and native command receipts
  at 64/512/4,096. It captures rows, blocks, statements, request and response bytes, controls, background work
  and statement occurrences for dense, sparse and nonlegacy pages, route discovery and a native serialization retry.
  `entry-incarnation-cutover-worker.test.ts` exercises UTC scheduling, source and post-commit crash recovery,
  concurrent replacement, failed CAS, account T and recovery on the next pass after a partition moves or is fenced.
  Shared-history erasure and global readiness require separate evidence.

## Terminal whole-graph cleanup

- Touches: every indexed participant-owned child namespace in the retention inventory, exact cross-store private
  payload locators and fixed coordinator acknowledgements, including all old/building private generations.
- Bound: bounded child-before-parent pages/checkpoints and finite workflow segments through existing durable work;
  no cascade, broad principal/JSON/history scan or completion before all phases/store owners acknowledge. Remove
  `fact_source_head` last after deletion hooks can no longer recreate it.
- Growth check: native whole-graph exhaustion, immediate private/unlisted read/export/count concealment, crash/replay,
  public COMPLETE A versus pending B, producer races and no resurrection are required. Full graph/coordinator and
  exact shared-payload cleanup coverage are absent; entry/copy/follow-only evidence cannot establish them.

## Owner state-write order

- Touches: one owner-partition counter primary-key update/lock plus the addressed entry/archive and existing account
  authorization, receipt, source hooks and outbox transaction; no global counter or owner-history scan.
- Bound: constant native counter rows/statements per actual state write plus indexed depth, including initialization,
  bigint fields, rollback and contention. Serializes only that owner's state writes; no free ordering metadata or
  hidden `noEffect` mutation. The [delivered allocator's cost and primitive captures](owner-write-sequence.md#cost)
  remain separate from whole-command evidence. Entry put, retained clear and Undo integrate the allocator;
  their whole-command measurements below include it.
  Every changed fact row also pays [automatic invalidation work](owner-fact-version.md#cost), including a separate
  sequence-stamp UPDATE. One allocator increment is not a bound of one head increment.
- Growth check: require native same-kernel-time writes across two merged originals, concurrent same/different owners,
  clear/Undo fresh order, denied/CAS/replay/overflow rollback and terminal no-resurrection, with three-scale
  owner/entry/history captures. The entry lifecycle checks below cover clear/Undo fresh order, rejected/replayed
  envelopes and live-slot contention. They do not establish every state writer or the terminal graph obligation.
  [Filtered lists](../../../../docs/capabilities/search/filtered-lists.md) retains ownership of filter-plan numeric budgets.

## Book shelf pages

- An owner can resume a [Planned review](../../../../examples/agents/continuity.md) after a page cursor
  expires. `afterSubjectId` seeks strictly beyond the last observed Subject on the live tracked index,
  even after removal. The same predicates, admission, two observations and disclosure checks apply.
  One step returns up to six owner records, preserving the ID when the label is unavailable.
  A private host stores the frontier and appends the reviewed outcomes in one local transaction.
  Resume examines no earlier records. Changes behind this position belong to a later review.
- Touches: owner `library_record.list` keeps the existing authenticated, rechecked index window
  of at most 21 keys per observation. A smaller limit of 1–20 bounds the presented records and
  binds continuation to the requested size. An exact tracked selection requires both list and read,
  two observations of one owner entry key, no other filters or cursor, and at most one FULL
  presentation. Failure to present that row cannot prove absence. The optional `expectedState`
  clear condition compares the locked entry in the existing transaction and binds its receipt.
- Bound: [Books by work](../../../../docs/capabilities/library/reading-shelf.md) spends one Everything request
  and up to six exact Subject reads, six outgoing relation pages, six copy pages and six session
  pages. Explicit selection replaces Everything with up to six exact status reads. Comparison
  reads a selected Subject, its optional outgoing page and work, one inverse page of four
  editions, up to eight verification reads and up to eighteen personal pages. For each edition
  that could still be untouched, one BASIC history probe checks the exact version index. A
  positive answer can need one current session window on the verified parent work. Bound the
  extra reads by twelve in Everything or an explicit selection and ten for a comparison with
  at most five editions. The maxima are 37, 42 and 40 native reads respectively. Each copy or
  session page selects at most six records. The Web may add one queue header and one viewer-actions
  read. A queue page uses two header reads, one member page, one viewer-actions read and up to
  42 selected-book reads. No automatic refill or total.
- Growth check: exercise sparse owner pages, exact lookup and receipt replay across unrelated
  entries, editions and retained sessions. The [HTTP cases](../../test/library/full-views.test.ts)
  cover selection isolation and replay. These bounds describe source paths, without measured
  whole-journey database costs.

## Picking a book

- [Selection](../../../../packages/client/src/reading-choice.ts) reuses authenticated
  shelf, copy, session, Collection and Continue windows, plus public book lookups and
  one exact signal summary per distinct candidate. Everything presents up to six
  checked rows, with up to 37 personal and six signal calls. An explicit selected page
  for the picker uses up to five subjects with up to seven native calls each and five
  signal summaries. The private queue adds up to four header, membership and authority
  calls. A catalogue, collection or inactive source instead adds one originating page.
- A series reference uses one anchor and one outgoing membership window with at most
  one inverse window of five ties. A continuation from history additionally uses one
  completed-entry or session key and its inspected reference. Enumerating editions reads
  the root, a page of four inverse relations and their own direct links. A requested
  private overlay rechecks each direct link before using it. Include the possible
  initial work lookup for an edition reference. No cursor applies to a different source.
- The reader sees at most five matches and five uncertain choices. An opening walk
  visits up to four pages, stopping early on a completed source or five fully preferred
  matches. Compare more keeps the current frontier. An explicit walk of a selected list
  runs one bounded step at a time until pause, failure, backoff or exhaustion. Each
  occurrence is evaluated in source order using current evidence. A later placement
  updates its matching visible ID. This is a live selection without snapshot guarantees.
- A private taste suggestion walks one report page per authorized request and keeps
  only fixed vocabulary counts, generation and continuation evidence. Discard mixed
  years, changed revisions and stuck cursors. Only a complete pass can suggest values.
  Public selection and taste review perform no paid requests. A reader starts
  [hosted inference](../ai/README.md) separately.

### Personal series review

- [The full walk](../../../../packages/client/src/agent/series-window.ts) keeps a native
  `wdt:P179` inverse key for one BookSeries in Global, ordered by position, holder and
  statement. The first known volume after a gap or empty disclosure window remains reachable.
  Keep that one member key while draining `schema:exampleOfWork` inverse windows of four.
  Forward evidence must identify a unique work. Then advance the outer continuation, including
  ties. Empty windows advance their own index. Exhaustion describes visible results only.
- Each step reads the series head twice, one outer window, at most one edition window,
  four edition assertions, and the selected shelf for up to five Subjects at seven reads
  each. Recheck the current membership and any cited previous boundary with up to two
  exact position seeks of two records each. For M membership windows, E additional
  edition windows and A additional adjacency checks the walk takes M + E + A bounded
  steps. The continuation holds up to two native cursors and two placements, capped at
  32,768 characters. During an unfinished adjacency check keep the current member key
  and defer editions and private evidence. Match both placements on resumption.
- [Checking adjacency](../../../../packages/client/src/agent/series-order.ts) needs more
  than one seek when an exact two-row request returns only 2 with a continuation, then
  an empty page, then 4. Follow up to two one-row windows after that seek. For longer
  runs refresh the same bounded prefix, then resume at the saved position for up to
  two more windows per call. For N > 0 continuation pages on a stable source this takes
  at most ceil(N / 2) calls. A new 3 in the refreshed range invalidates the earlier pair.
  The reader, language, release, series revision and chosen placement and edition bind
  the continuation. Recheck disclosure on each page.
  Restart on source change. Never replay a growing prefix or a whole Library.
- [A proposal](../../../../packages/client/src/agent/series-review.ts) has one to five
  distinct Subjects. Check the series twice, seek at most five exact memberships
  with up to ten additional adjacency windows and check at most five edition assertions
  plus the same selected shelf. A resumed check takes just one item, one position seek
  and up to four additional adjacency windows. The Web reviewer
  can also read a queue header and current actions. Each confirmed step rechecks one
  choice, reviewed order window and destination before the [ordinary Read next command](../../../../packages/client/src/read-next.ts).
  Preserve the exact revision, key and payload on an unknown response. Stop on change or
  interruption. The reader can review the unsaved suffix. No measured throughput claim.

## Entry put

- Touches: One subject resolve, then own-account `library_entry:update`. A missing revision inserts one `entry`
  primary key. A supplied revision compare-and-swaps that primary key. A successful revisioned write to a legacy
  NULL-incarnation row stamps a fresh incarnation in that transaction and returns it; its caller-supplied body and
  digest remain unchanged. A fresh profiled create may commit one `library.type-preparation.create` receipt and
  one `library.type-preparation.revalidate` receipt before the entry receipt; revalidation emits no event, and exact
  replay repeats neither preparation effect. State `in_progress` also runs one follow upsert in the same command
  and may emit a second event. The event subject is the account id.
- Bound: Constant exact-key rows and statements, logarithmic index blocks, including the native profile,
  owner sequence, fact hooks and command envelope. Revisioned writes add one locked current entry point before
  their existing state CAS. In-progress writes retain their existing follow upsert/event envelope.
- Growth check: `test/library/entry-incarnation-precondition-growth.test.ts` measures complete success, missing/wrong
  guard rejection, replacement ABA and exact historical replay at 64/512/4096 unrelated live/retained/receipt histories,
  including native physical/control work. It uses cost-folded plan evidence to stay inside the fixed 32 MiB capture
  budget without changing measured rows, blocks, statements or backends. `entries.test.ts` keeps the existing
  statement-count regression. Each scale unit adds one retained entry from a fresh native account on a shared
  subject and one live entry for the same owner on a unique subject; this preserves the growing account, archive,
  live-entry and receipt populations. Shared native actors refresh every sixteen units to keep the long fixture
  inside Access's admitted identity freshness window, without redundant delete/refill rounds.

## Retained entry clear

- Touches: Native actor admission and personal-library gate before owner checkout, current owner share/authorization
  before receipt, one exact live PK/CAS, optional legacy NULL-incarnation stamp, one retained snapshot/due-index
  insert, one owner sequence allocation, native fact hooks and one deletion event/envelope. Exact replay skips the body.
- Bound: Constant keyed rows/statements; logarithmic live, archive, counter and receipt index blocks. Clearing needs
  no source or active-definition lookup. Copies, sessions, labels and follows remain independent.
- Growth check: `test/library/entry-retained-delete-growth.test.ts` captures whole admitted commands, rejection and
  replay at 256/1024/4096 native live/archive, account/counter/source and immutable-definition populations.

## Original entry restore preparation

- Touches: Native admission/gate, one addressed archive in a short owner read-only RR, then immutable original pin
  and original/terminal source authorization after owner release. Fresh errors are deferred past current-authorized
  exact receipt lookup; owner admission failures are immediate. Historical unmapped legacy facts carry no reference.
- Bound: Constant indexed archive and immutable-meaning points plus the bounded Semantic source resolver. No history,
  active-profile lookup or nested owner checkout. Native T and the caller's finite deadline bind each attempt.
- Growth check: `test/library/entry-restore-preparation-growth.test.ts` charges all pools for ready, rejected, denied
  and replayed preparations at 256/1024/4096 native populations, including denial before private archive reads.

## Exact entry Undo and HTTP

- Touches: Preparation and normal owner/receipt boundary, one locked exact archive witness with native SQL expiry,
  empty-live-PK insertion and addressed consumption, one new owner sequence/stamp, existing fact hooks and one update
  event/envelope. Original fields remain in native INSERT SELECT; no old meaning is revalidated against active definitions.
- Bound: Constant keyed rows/statements, logarithmic live/archive/counter/receipt blocks; strict current
  Trash eligibility. HTTP formats safe entry DTOs and receipt-bound deletion headers without database work.
- Growth check: `test/library/entry-restore-growth.test.ts` charges successful, occupied/stale/expired/missing/foreign,
  owner-denied and replayed commands at 256/1024/4096 native populations; it also covers concurrent arbitration and
  sequence commit/replay/rollback. `entry-undo-http.test.ts` proves the real caller and published contract. Terminal account
  coverage remains separate.

## Scheduled maintenance across sparse routes

Bulk expiry seeks the next populated route in the operation index. Entry incarnation cutover,
annotation correction retention and label consolidation retention use their own indexed partitions.
An empty source takes one indexed probe. Each occupied page applies its existing custody, eligibility and expiry
checks. A retained local cursor resumes in its original partition. Rows arriving behind the frontier are eligible
on the next scheduled sweep. Each turn releases its connections before continuing.

## Retained entry cost

A withdrawal registers one owner ticket next to the archive. Undo locks that exact
episode and consumes its ticket with the live insert. The owner deadline has no
worker cost or scan of archived incarnations. Account erasure uses its existing
owner-leading page even for episodes hidden from the owner.

## Rich personal entry

- Owner-only DTO: `GET /v1/libraryEntries/{subjectId}/personal`; note/priority CAS: `PUT /v1/libraryEntries/{subjectId}/annotations`; reviewed source admission/correction: `POST`/`PATCH /v1/libraryEntries/{subjectId}/sourceObservations`. All private reads and write responses are `no-store`.
- Annotation revision and each provider/record observation revision are independent. Notes are at most 4,096 UTF-8 bytes; priority is 1–100. Source observations are limited to 32 per Subject, provider keys to 64 ASCII identifier characters, record IDs to 192 UTF-8 bytes, unknown privacy tokens to 192 UTF-8 bytes and source timestamp strings to 64 UTF-8 bytes. Timestamp values preserve lexical precision and zone knowledge; bounded uninterpreted timestamp tokens remain reviewable.
- Annotation-only and provenance-only facts use the existing `entry` owner support family with no state pin. Everything sees nonempty annotations and retained reviewed observations; State Collections still use only accepted explicit state pins. Source privacy cannot grant public disclosure. Terminal account fact pages delete the parent and cascade every source observation.
- Focused cases are `test/library/entry-personal.test.ts` and the retained-value extension in `test/library/account-fact-purge.test.ts`. Check Everything and the Web journey separately.

## Entry read

- Touches: A repeatable-read snapshot, one account admit, and one `entry` primary key. A missing or foreign row is not found. There is no write.
- Private entry and source-observation reads carry one visit deadline through canonical Subject resolution and the snapshot; expired or uncertain native work is discarded without queuing rollback behind it.
- Deadline transitions: `test/library/entry-personal-read-connection.test.ts` covers late checkout, blocked `BEGIN`/read/`COMMIT`, rollback failure, and the next visit.
- Bound: The entry point is `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus the account read and begin and commit.
- Growth check: `test/library/growth-personal-reads.test.ts`: `Entry read has constant rows and statements as entries grow`. Whole-read rows and statements stay constant and blocks stay logarithmic at scales 1, 4 and 16 as the reading account's entries, other accounts' entries in its partition and another partition, Access accounts, receipts, outbox and write-basis rows grow by 500 rows per population times scale.

## Entry page

- Touches: A snapshot, an account admit, a partition-epoch read, and one keyset. The unfiltered order uses `entry_account_updated` on `(route, account_id, updated_at, subject_id)`. A state filter uses `entry_account_state`. Two `LIMIT` branches fetch at most `s + 1` rows, `s` at most 100. The cursor is bound to the account and the selected state.
- Bound: `R` `O(s+1)`, `B` `O(L(N)+s)`, `S` 1 for the page, plus the admit and the partition read.
- Growth check: `test/library/entries.test.ts`: `put, delete and list statement counts stay equal at three scales of unrelated account entries` lists with limit 20 and compares statements at 1, 8 and 64. `test/library/entry-store.test.ts`: `entry write, entry page and copy page touch the same rows and statements at three scales` pages entries with limit 1 at scales 1, 4 and 16 with 500 x scale seeded rows per relation (500, 2,000 and 8,000), with no planner setting: one statement, constant rows, logarithmic blocks and no sequential scan. `test/library/page-growth.test.ts` measures the HTTP page at a fixed limit and deep cursor through native Access at 1, 8 and 64 across the documented history axes.
- Measurement choice: Grow the same owner's entries, sessions and follows separately, then grow entries, sessions and follows for other owners together.

## Private label point, catalogue and assignment reads

- Touches: Each selection locks the current account row, reads its actor state, authentication floor and fence, and reads the account's home state, epoch and position in that repeatable-read snapshot. The label point or bounded page uses those same admitted facts. Valid missing points and empty pages remain admitted results.
- Bound: `labelReadAdmissionWork` prices transaction controls, account-share/current-state reads and the home point read for both initial selection and final admission. Mounted assignment pages run a separate read-committed admission after all FULL enrichment, require the selected home epoch to remain current and retain the request deadline; the selection connection and account lock are already released before enrichment. Catalogue and assignment cursors remain bound to query, position and home epoch, with the existing 1..100 page limit.

## Retained list-import metadata confirmation and recovery

- Touches: one owner-scoped upload or row, its at most two retained metadata reviews, current source/profile/incarnation evidence captured once under that persistence fence, and at most two existing native receipts (annotation and provenance).
- Bound: no scan of uploads or account history; selected fields, command keys and receipt digests stay fixed; first-phase eligibility is computed once from those locked facts.
- Growth: unrelated lists, identities and receipts may grow while the addressed row, history and selected fields remain fixed; native currentness and bounded recovery stay within those two reviews and two receipts. Existing label and privacy workers retain their outcomes.

Provider adapters pass locked source-review snapshot facts into `list-import-metadata-core.ts`; live profile currentness stays in `isCurrent` before a native send.
