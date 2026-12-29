# Book input and text analysis costs

[Kernel Search](../README.md)

## Initial Book input

Subject and Discovery can request the same initial Book projection. A ticket
records order only. The [input window](../credit-index.ts) starts at the first
ready read on the same Source and database pool. Subject must already have
committed its enrollment. Seal before reading, after at most 20 ms of waiting
or at four distinct homes. Each home can have one writer of each kind for the
same Book. The first ready writer pays for the read. Followers can release
their relay grants while they wait. The writers receive separate mutable
inputs and check their own minimum positions. A late, conflicting, missing or
behind-floor input uses an independent read. No document, dispatch authority,
external version, acknowledgement or checkpoint is transferable.

The [rated opening](../../semantic/search-source.ts) reads active home positions, epochs
and routed Subject headers in one statement on its original read-only snapshot.
An inactive home cannot supply a cut. Terms, released property plans, selection,
disclosure, provenance and rating still belong to that snapshot. After any
tuple-owner reads, [relation targets](../../semantic/search-relations.ts) on multiple
homes can be reanchored in one fresh statement. The release and the final
[empty-credit check](../../semantic/credit-search-selection.ts) are still independent.
When a composed release needs more evidence, discard the entire one-statement
close and recompute it on one read-only transaction within the original deadline.
A previously accepted sibling cannot cross that boundary. Metered callers keep
distinct transaction controls. Fixed statements can reuse plans under the
database's normal planner. No permission, prior result or selected key survives
a read. [Publication costs](../../../../../docs/development/performance/search-service.md#publication-work)

Ordinary, unmetered creation on the native rated Source and Library reader
can request the [complete first revision](../../semantic/book-index-opening.ts)
for the sealed keys. The one-statement opening requires an active home,
a visible, security-zero Book at revision one, ready selection, direct
creation without imported provenance, the verified base release and
[absence of any standard Global figure row](../../rating/search-index-figures.ts). Read
at most nine ordered fact keys, term rows and active selections per original.
Only one through eight original assertions, each at most 8 KiB as JSON text,
qualify. The ninth means that the short reader cannot prove completeness.
Match direct assertions and disclosed compact selections in both directions.
Descriptive agent dependencies and active credits keep their ordinary paths.
Reapply the released property plan. Close relation targets, release and the
empty-credit observation independently as above. A later change cannot use
the creation record to override current concealment or an incomplete close.

After that close, an eligible writer can share a [routed collection count](../../library/listing-counts.ts)
with another admitted writer of the same key. Only an observed absent
listing supplies zero. A missing reply does not. The lookup belongs to the
delivered input and the exact Library reader. The ordinary path still handles
a changed reader, an unsupported shape or an unproved observation. Discovery
keeps its prior inventory and reverse checks. Each writer still prepares,
dispatches and verifies its own physical copy.

## Analysis and transport

After validation, a scheduled singleton Book birth can share the
[installed analysis request](../book-birth-analysis.ts) with up to three other
inputs ready on that event-loop turn. The Subject writer binds its current UUID
and write alias. The Discovery writer binds its UUID and allocation. Each index
reads its own name keys, and only Discovery reads its eligible CJK term counts.
The roster closes before transport. New arrivals, other allocations and retries
need their own analysis. No timer or extra relay admission funds a group.

Keep each value separate. The installed adapter restores local UTF-16 offsets
and positions. Check one final independent value at the expected slot of every
input, including punctuation-only and empty groups. Discard these extra values
before validating full normalized names or counting distinct terms per Book.
The combined input admits at most 64 values and 4,096 JSON bytes including the
extra values. A singleton, excessive input, token-limit response or unproved
final slot takes the original per-Book path. Transport failures and malformed
offsets still fail the turn. Listing reads, native qualification, physical
checks before and after writing, visible winners and all checkpoint obligations
stay independent. [Native comparisons](../../../test/search/book-rank-terms.test.ts)
check token streams and exact outputs. [Writer tests](../../../test/search/subject-relay-actions.test.ts)
cover rotation, late arrival and loss of an earlier response.

The [relation reader](../../semantic/search-selected-batch.sql) preserves each
original's ordered prefix, up to 128 raw active keys per property and 1,000
per home. The bundled Book release declares nine relation properties. Their
combined maximum is 1,152 even for a Book that has only one tag. Apply the
limit to actual keys before disclosure and keep the complete-keyword evidence
separate for each home. Hitting either relevant cap prevents a claim of a
complete sample. A late creator credit invalidates that Book's opening while
a sibling can retain its own [rating and credit evidence](../../../test/semantic/credit-search.test.ts).

The scheduled Subject relay can share a physical refresh across independent first
Book writes. Each home commits its own dispatch before joining the
[window](../subject-birth-window.ts). One alias, distinct homes and distinct IDs are
required. Seal at 32 items, each at most 64 KiB including bulk metadata and newlines.
The first page goes on the next event loop turn. A waiting page leaves on the
preceding response, on reaching capacity, on a conflict or two allocation intervals
(48 ms) after the previous launch, whichever comes first. A page opened after that
deadline goes on the next turn. Each group still waits for its own refresh reply
and checks its own allocation. The default scheduler allows 32 homes parked for visibility. Active
SQL grants remain bounded separately.

For a dispatched initial Book, a positive bulk result and the subsequent
[allocation GET](../writer-guard.ts) share one visibility wait. Start the GET
after validating that very response. It must still match the original
incarnation and write alias. No second grant or ordinary admission is
required between these two external calls. A full parking budget keeps
the original ordinary reservation. In either case, reacquire before any
native settlement or receipt retention. Compare the current gate, owner,
token, dispatch intent and exact receipt under the original locks. A
failed lookup can retain a positive reply for recovery. If the gate
has changed even that retention must fail. [Writer controls](../../../test/search/subject-guard-drain.test.ts)
cover both interruptions and the ordered readmission.

Validate the complete bulk reply before splitting it by item. A successful sibling
cannot settle a rejected or uncertain dispatch. An invalid response leaves every
member under its own recovery guard. Replay, uncertain dispatch, oversize and other
document types keep the individual transport and visibility checks. See the
[relay recovery cases](../../../test/search/subject-relay-recovery.test.ts).

- Touches: `documentActions` builds one action per requested ID in its anchor partition; visible nonredirected
  subjects index into `subjects-g<generation>` by `_id`; missing, hidden, taken-down or redirected subjects delete by
  `_id`. External version is the snapshot partition position. After the subject snapshot, indexing reads public
  collection counts once per chunk for visible, nonredirected subjects it will index (one primary-key statement, at
  most 256 rows; no read when none will be indexed). At most one `_bulk?refresh=wait_for` request per nonempty chunk
  (none without relevant IDs). Sparse homes occupy a relay slot until their bulk becomes searchable. Subject
  generations refresh at 100 ms so independent homes can share refreshes at the relay polling cadence. Relay
  installation upgrades the previous one-second allocation setting. Each bulk contains at most 2b NDJSON lines. It adds no target
  traversal or SQL write. Grow N/P/H with b and subject payloads fixed.
- Bound: At most b root documents written/deleted. Each indexed subject costs 1 + F Lucene documents: the root
  plus one nested document per facet-capable statement. A relation property's contribution is at most 128 distinct
  values plus its overflow marker; repeated relation witnesses for the same pair do not multiply indexed facts.
  Bulk size still includes each fact's Q qualifiers, existing descriptive/name payloads and the subject's declared
  property set. For `c` nonempty source chunks, each indexing batch adds at most `c` listing reads, each one
  primary-key statement for at most 256 rows, constant in N stored subjects and number of Collections. There is no
  listing read when no documents will be indexed. Requests stay `c` snapshot reads, at most `c` listing reads and
  at most `c` bulks whatever F. No SQL writes.
  Kernel work is linear in selected fact/value bytes except sorting each subject's labels; there is no document byte
  cap, so growth checks fix payload sizes. Bulk item validation is `O(b)`; failure prevents checkpoint advance. The
  document adds an overflow property list only when needed and one integer listing-count field.
- Acknowledgement binds every native item, in submitted order, to the action's operation, `_id` and selected
  physical `_index`. A successful index/delete must return exactly the submitted safe external `_version`, a
  consistent status/result pair (`201/created`, `200/updated`, `200/deleted`, `404/not_found`), safe native sequence
  and primary-term metadata, and complete successful shards with no failures. Optional `forced_refresh` remains
  native metadata; ordinary `refresh=wait_for` success does not require that field. Success with an error, wrong or
  missing identities, duplicate/reordered/partial items, partial shards and contradictory top-level `errors` fail
  the entire batch. A native missing-document delete proves a delete operation, rather than a generic 404 success.
- A keyed `409/version_conflict_engine_exception` retains the actual engine error shape, including its physical
  index and shard identity. It has no winning version or success shard metadata. Only this native failure is
  accepted, followed by the existing whole physical-index `_refresh` and explicit complete shard validation.
  Neither the error text nor a guessed winner body is interpreted as proof. No per-document Source reread or new
  database relation is introduced. Malformed responses, native failures and response loss leave `projectBatch` at
  its old checkpoint; genuine replay can conflict with already executed writes and settles only after visibility.
- Added adapter cost: inspect the submitted actions and aligned native response once, `O(b)` items and response
  bytes with fixed native fields per action. One bulk plus at most one existing conflict refresh per chunk;
  no target-population or historical-receipt traversal. Explicit refresh still performs native engine work.
  [Native receipt tests](../../../test/search/bulk-visibility.test.ts) record full request/result identities and parsed
  response byte/call accounting at unrelated populations `[4, 32, 256]` with fixed actions, multi-key conflicts,
  rejection and response-loss/replay. This measures the adapter request bound, not Lucene ingestion cost or timing.
  [Indexing tests](../../../test/search/indexing.test.ts) cover batch reads and writes.
  [Source batch tests](../../../test/search/indexer-source-batches.test.ts) cover chunk limits and retries.
  [Checkpoint recovery tests](../../../test/search/indexer.test.ts) exercise real PostgreSQL replay after partial
  native item failure or response loss after a write. Their controlled Source isolates this boundary.
  It does not certify Source completeness, Auth/Access, disclosure,
  physical incarnation or prevention of resurrection after native delete-version pruning.
- Growth check: [test/search/indexing.test.ts](../../../test/search/indexing.test.ts): “cost per batch is one snapshot
  read and one bulk request at every batch size” and “a later takedown deletes the document and replays are harmless”;
  [test/search/relation-overflow-mapping.test.ts](../../../test/search/relation-overflow-mapping.test.ts): “relation
  markers stay on the source subject document and keep external versions” and “the document keeps all 128 sampled
  relation values and omits empty overflow markers”.
