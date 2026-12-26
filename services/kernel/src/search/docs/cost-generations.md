# Generation lifecycle costs

[Kernel Search](../README.md)

## Discovery generation custody

Suggestions and property/type facets resolve and admit the active native generation before querying, then admit
that physical index's supported mapping format. Every native discovery operation uses that concrete index;
current grouped Source disclosure and the existing freshness reader complete before a fresh, request-owned final
alias observation. An observed generation change returns `409 search_restart_required` without discovery payload.
Missing, malformed, partial or unsupported generation/mapping metadata returns `503 index_not_ready`. Empty native
results retain the pinned generation; they never infer a generation from hits or read freshness for a later alias.
`as_of` always comes from the queried generation's consumer. This does not establish physical incarnation or
population completeness, or expand the existing preview's disclosure guarantees.

- Touches: two bounded native resolve requests, one concrete mapping request, one existing suggestion/facet query,
  existing grouped Source disclosure and one freshness observation for the pinned consumer. Start observations may
  coalesce across concurrent calls; final observations never coalesce with them.
- Bound: three metadata calls independent of population, at most three physical generation records per resolve;
  charge every metadata response byte. No new SQL, Source enumeration or per-hit request. Existing per-call
  Source256 and page point/row/block/byte/read bounds remain unchanged.
- Growth check: [query generation tests](../../../test/search/query-generation.test.ts) execute both native callers
  with 64, 512 and 4096 unrelated documents and retained outbox history, recording every native path, metadata byte
  count, Source key group and consumer. The same suite covers distinct real generation watermarks, empty results,
  switches after start/query/Source/freshness, concurrent in-flight start observations, malformed actual metadata at
  start/final and unsupported mapping formats. Controlled Source isolates this lifecycle; existing real Source
  discovery suites remain separate evidence.

## Freshness

- One statement compares the shared committed outbox heads with the queried generation's checkpoints.
  The reader compares stored groups of up to 64 homes, then applies pending head changes by their individual home keys. An unchanged group needs no expansion when one of its homes has a pending change. Checkpoint groups retain exact positive native bigint
  positions. A missing home starts at zero. A head group retains the smaller of the native head and one past
  the largest checkpoint ever observed on that home. Every current checkpoint is at most that ceiling,
  so both equality and lag match the native comparison. Equal groups need no home expansion. For each
  behind home in a differing group, the reader seeks exactly `(home, checkpoint + 1, event_seq = 0)` in the
  live outbox. It returns the behind count and minimum retained timestamp. A positive count with no retained
  timestamp fails. Other consumers of this reader compare native partition heads with their own native checkpoints.
- Each home maintains its exact head and checkpoint ceiling in one transactionally updated
  `search.freshness_home` row. A command whose bounded head changes writes only its own home in
  `search.freshness_positions`. Earlier readers compare that table's single-home shards directly.
  Any consumer can raise the ceiling. An advance writes the single-home and grouped Search positions
  before folding a pending head in the same statement. Neighbouring homes share a group. A roster that
  folded the head after its first consumer could wait for the second consumer while a neighbour held
  that group and waited for the head. [Order the changed slots](../../../db/search/migrations/20261226192454_search_pending_head_folding.sql)
  by phase. Raise ceilings for all consumers in ascending home order, write Search groups in byte order
  by consumer and then home, and finally try to fold each affected head in ascending home order.
  Skip a head locked by another writer. Its pending value remains authoritative for all readers, and
  a later checkpoint can fold it. Waiting here can deadlock when that writer needs the group already
  held for a neighbouring home. With n updated checkpoints, compare only the n old and n new
  transition rows on their unique keys. A move can withdraw one slot and add another. At most n
  ceilings, 2n consumer slots and n pending heads need sorting.
  Registration leaves the head pending for the first advance. Most successive
  advances of an already-behind head leave the bounded head unchanged. A key move clears the previous
  checkpoint slot. Backfill and rollback lock both native sources. Replica-mode writes and truncation
  use the same triggers.
- After an observation finds at least 128 behind homes, a physical connection records its committed PostgreSQL
  snapshot and the first unapplied timestamp for each behind home. Its next statement checks changed positions
  by top-level transaction ID against that snapshot, including transactions that were still in progress.
  Removed position keys and outbox retention or timestamp edits invalidate the cut. An incomplete first-envelope
  set, a replacement connection or a generation change requires a full read. The database statement supplies the
  observation time for both full and incremental reads.
- At most 64 stored head groups and 64 checkpoint groups qualify for one named Search generation.
  An index locates the pending homes, up to 4,096 if every home has advanced since its last checkpoint.
  Only differing groups expand into home rows. Each behind home adds one indexed envelope seek on a full read. A dense incremental read examines at most
  the two consumers’ current position rows (4,096 homes each), seeks changed homes and updates at most 4,096
  pending timestamps per physical connection. A long-running transaction can keep the index range wide.
  Each `current()` call receives a read started after the call. At most one read runs per reader, with waiting
  callers sharing the next read under their own deadlines. Rebuild polls default to 500 ms until caught up or
  the deadline (default one hour).
- [Native position tests](../../../test/search/freshness-positions.test.ts) cover concurrent homes, retained
  positions beyond JavaScript integer precision, replay, withdrawal and a dense 4,096-home generation.
- Growth check: [test/search/freshness.test.ts](../../../test/search/freshness.test.ts): “the reader answers each call
  from a read that began after the call”; SQL: [test/search/growth-query.test.ts](../../../test/search/growth-query.test.ts):
  “Freshness stays within its bound as H grows” (rows/blocks, also P/N).
  [Dense observation](../../../test/search/freshness-observation.test.ts) compares each incremental answer with a
  new full query across concurrent commits, rollback, retention and connection replacement.

## Generation discovery and bootstrap

- Touches: Runner resolves `subjects*` at startup and by default every 5 s, reads active mapping activation time,
  and restarts partition relays when the live generation set changes. Empty deployment: PUT index, PUT mapping, POST
  alias. Each listing resolves and pins the active generation, reads its bounded-sort mapping format, and resolves
  the alias afresh after all query, Source, cursor and freshness work, including empty results. Only concurrent start
  observations coalesce; the final observation belongs to that request. Grow N/P with generation set fixed.
- Bound: One resolve plus <= 1 mapping read per discovery; bootstrap adds three requests; zero SQL except
  separately listed retirement. At most three generations per prefix, so discovery enumerates at most three; no
  subject-document enumeration. Definition uses one shard/zero replicas; that does not prove kernel locality.
- Growth check: [test/search/indexing.test.ts](../../../test/search/indexing.test.ts): “the runner creates the first
  generation, feeds every generation and follows pause and new generations”; no new SQL check for metadata-only
  requests.

Runner pause marks intent immediately, suspends automatic discovery and relay schedules, and drains the already
admitted discovery chain and projection before settling. Explicit `refresh()` remains legal while paused: it may
read discovery metadata, ensure mappings and replace the live generation set, but replacements start paused before
their first partition scan. Resume waits for the pause drain and resumes the actual current set once; a later pause
cancels a queued resume. Stop seals admission immediately and shares one drain promise across repeated calls,
including when a native response fails. It waits for admitted discovery, replacement and projection; later refresh
or resume cannot create work. These controls do not close the supplied pool, Source or engine.
Discovery indexing uses that same latest-intent drain: in-flight maintenance and relay pauses finish, then the
current pause, resume or terminal stop is applied to every retained or newly created relay. One serialized
maintenance chain and one schedule stay owned; stop drains owned work once and a delayed pause or resume cannot
schedule or revive it.

The [native lifecycle controls](../../../test/search/runner-discovery-lifecycle.test.ts) hold actually executed discovery,
bulk and conflict-refresh responses before delivery, and hold controlled Source reads. Real PostgreSQL outbox and
checkpoints plus engine visibility establish drain order and external-version replay. At 64, 512 and 4,096 unrelated
history envelopes, two explicit paused refreshes make exactly four metadata requests and no projection scans or
checkpoints; one resumed envelope across two generations makes two partition scans, Source reads, bulk requests and
checkpoint updates. Controls add no per-subject native request, population count or polling while paused, and drain
only the existing serialized discovery chain and bounded relay work over at most three generations. The controlled
Source isolates lifecycle behavior; this is not Semantic Source, permission or privacy proof.

Native metadata admission requires HTTP 200 and complete object/collection shapes. Resolve accepts at most three
unique exact `subjects-g<positive safe integer>` physical names, at most one exact `subjects` alias with one target
in that observed set, at most one allocator-created `{physical}-writer-{32 lowercase hex}` alias bound to each
observed generation, and no data streams. Physical attributes must describe an open index, optionally hidden;
closed, frozen and data-stream indices are unavailable. Native omission of an empty per-index `aliases` field is
valid, including legacy generations without writer aliases; inventory never mints a missing writer alias. A present
public or writer alias must agree in both the physical index's aliases and the alias receipt. Foreign names,
duplicate records (even identical ones), contradictory memberships, malformed or missing fields and oversized sets
raise `SearchUnavailableError` before admitting a query or rebuild. Empty namespaces and bounded initial,
rebuilding and retained older sets without an active alias remain valid discovery observations. Read helpers issue
no creation requests.

Set `KERNEL_SEARCH_PRIMARY_SHARDS` on the HTTP server, worker and rebuild command so both owners allocate
new Subject and Discovery generations with the same layout used by their serving paths. The value is a
positive decimal integer supported by the OpenSearch cluster. The installed definitions default to one
primary shard. The count is fixed when the physical index is created. Change it through the ordinary rebuild so both owners can
replay, reconcile and publish their successors. The rebuild checks the actual count on each published target.
Documents use OpenSearch's default ID routing. A multi-shard layout uses the ordinary rank path because the
optional Book rank receiver requires one primary shard. [OpenSearch index settings](https://docs.opensearch.org/latest/install-and-configure/configuring-opensearch/index-settings/) ·
[OpenSearch routing](https://docs.opensearch.org/latest/field-types/metadata-fields/routing/)

A concrete mapping response must contain exactly the requested physical name, an object mapping and object
properties. Missing legacy `_meta`/format or a well-formed unsupported nonnegative integer format yields no supported
format; malformed metadata is unavailable. The existing supported format check remains mandatory before queries and
rebuild publication. Mapping admission inspects metadata structure, not every field's schema or document population.

The native controls in [generation tests](../../../test/search/generations.test.ts) and
[query generation tests](../../../test/search/query-generation.test.ts) clone actual executed responses and retain raw
and corrupted receipts in the check log. They cover refused query starts with no native search or Source work,
refused final observations with populated and empty native hits, rebuild refusal, valid lifecycle states, physical
query pinning and restart409 after alias switches. Metadata observation uses one resolve, or one concrete mapping
request, with work linear in returned bounded metadata; unrelated index populations of 1, 4 and 16 add no requests.
This structural proof does not establish complete physical incarnation population, same-name/new-UUID safety,
source key equality, copy completeness, late-write pruning or erasure. No name/UUID cache supplies that proof.

## Rebuild replay and activation

- Touches: Explicit `rebuildSubjects` invocation creates/resumes a generation, refreshes runner, replays outbox from
  zero checkpoints using the batch paths, polls freshness, reconciles, then PUTs activation mapping and atomically
  switches alias with one POST. Existing live generations also receive each change. Mapping changes, including the
  fixed overflow field, reach a running deployment through replay/reconcile into a new generation and alias switch.
  Grow H/N, fixing batch size and generation count.
- Bound: Whole-index maintenance: `O(H)` replayed event rows per partition over the run, `O(ceil(H/b))` batches
  for fixed batch occupancy plus their indexed probes; not `O(1)` per rebuild. Two activation writes and two fresh native observations (physical mapping and final generation/alias resolve), zero
  activation SQL. At most three generations per prefix, so the runner feeds at most three; rebuild exclusion uses a
  PostgreSQL session advisory lock keyed by alias, with two lock statements on one held connection; alias switching
  is delegated to OpenSearch and is constant-size.
- Growth check: Batch calls: [test/search/indexing.test.ts](../../../test/search/indexing.test.ts): “cost per batch is
  one snapshot read and one bulk request at every batch size”; SQL replay: [test/growth-events.test.ts](../../../test/growth-events.test.ts):
  “Batch log stays within its bound as H grows” and “Full batch log reads only the batch's outbox rows at every
  partition history”.

## Reconcile

- Touches: Per explicit rebuild, default <= 5 rounds: `reconcile.sql` reads native heads/checkpoints before and
  after one Source count snapshot per observed nonempty partition (<= 4,096, concurrency 8) and one physical
  generation `_search` with size 0 and partition terms aggregation size 4,096. Newly observed partitions receive
  one count for diagnostics and remain pending until a later round. No history scan or hits enumeration is added.
- Admission: Each Source receipt contains exactly a bigint position in PostgreSQL's nonnegative bigint domain
  and a nonnegative safe integer count. Missing or malformed evidence is unavailable. Quiet means both native
  head/checkpoint observations and that same Source position agree. Stale or moving observations remain pending
  and exhaust the existing busy bound; a quiet count disagreement is mismatch. Real zero counts remain valid.
  The native aggregation must have integral zero `doc_count_error_upper_bound` and `sum_other_doc_count`, unique
  valid home keys and safe counts, with complete shards and no timeout/termination. Missing/incomplete evidence
  is unavailable, including on an empty generation.
- Activation: After certification, write activation metadata on the exact physical generation, read it back with
  the same sort format/timestamp, then atomically switch the alias and resolve the final bounded native generation
  set. Even acknowledged writes require these observations. Negative, malformed or lost replies can succeed only
  when a fresh definitive observation establishes their actual effect. Otherwise return unavailable without retrying
  the write or rolling back a concurrently changed alias. An unavailable result can therefore leave an applied
  alias switch; subsequent discovery/rebuild uses the actual native state. This optimistic per-round proof does
  not claim that concurrent writes cease globally at switch or establish complete Source key equality.
- Bound: Two reconciliation SQL statements: `O(4096)` rows, indexed `O(4096*L(P))` blocks; one engine aggregation;
  <= 4,096 Source count calls per round. Each native `subjectSource.count` reads one `core.partition` position and
  one `semantic.partition_subjects` row by primary key: constant rows/statements, logarithmic blocks. Activation
  adds constant native metadata requests and retains the original advisory lock and generation limits.
- Growth check: [rebuild-custody-native.test.ts](../../../test/search/rebuild-custody-native.test.ts) captures actual
  rebuild SQL rows/blocks, engine requests/bytes, exact Source keys and eight-count concurrency at 64/512/4,096
  unrelated histories and separately nonempty partitions. Its controlled body/count adapter includes native core
  position reads; Semantic count/indexed maintenance cost is additional, owned by
  [growth-search-source.test.ts](../../../test/semantic/growth-search-source.test.ts). Actual runner replay and external
  version writes, receipt rejection, interleavings, native activation effects and recovery are tested separately
  from growth. These controlled receipts do not prove native Semantic publication, permission or whole-query deletion.
  Existing [generations.test.ts](../../../test/search/generations.test.ts) and
  [growth-indexing.test.ts](../../../test/search/growth-indexing.test.ts) retain lifecycle and metadata growth coverage.

## Retire

- Touches: Each discovery after default 15-minute activation grace deletes each old generation by index name, then
  `retire.sql` selects <= 4,096 checkpoints by consumer and deletes matching PKs; failures retry at later discovery.
  Newer generations/no activation timestamp remain. Grow unrelated N/P and other consumers, fixing retired consumer
  and `k <= C` checkpoint rows.
- Bound: One engine DELETE and one SQL statement per generation; k rows deleted with `O(k*L(P))` indexed mutation
  blocks. The consumer-leading index examines the retired consumer's k checkpoints in `O(k + L(C))` rows and
  blocks. Engine index deletion is whole-generation erasure, not per-hit work.
- Growth check: [test/search/retire.test.ts](../../../test/search/retire.test.ts): “an older generation is retired
  after the grace period with its checkpoints, and the active one keeps indexing”; [test/search/growth-indexing.test.ts](../../../test/search/growth-indexing.test.ts):
  “Retire stays within its bound as P grows” (unrelated consumers' checkpoint rows, selected k fixed).
