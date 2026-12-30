# Mixed discovery and indexed population

[Kernel Search](../README.md)

Start with [the query](../discovery-query.md), [the index](../discovery-index.md) or [the document format](../discovery-document-format.md). A kind witness and an exact population count require different proofs.

## Mixed-kind foundation

[discovery.ts](../discovery.ts) is the shared type home for `AccountDiscoverySource`, `AccountSnapshot`,
`IndexedAccount`, the owner-discriminated registry/document/summary unions, `KindCountEvidence`, and the opt-in
`DiscoveryRequest`/`DiscoveryPage` (`representation: 'discovery-v1'`). It reuses native Subject, avatar, reader
deadline/authorization and token types. The [Accounts source contract](../../access/account-discovery-contract.md)
continues to own eligibility, current-T exact claims and the native census. Source reads/pages are bounded to
100 Account keys; `count` is generation census only and cannot supply query kind-count evidence.

`createDiscoveryRegistry` in [discovery-registry.ts](../discovery-registry.ts) registers the pinned release's actual
catalogue type IDs and the reserved `account` kind. Each entry carries its owner source, current summary hydrator,
localized labels/icon, summary discriminator and supported domains. Account supports text/kind; Subject domains
retain their meanings. `evaluateDiscoveryCondition` consumes an expanded, admitted planner tree with domain-tagged
leaves and preserves `not_applicable`/`not_proven` through NOT. It is predicate evaluation, never permission:
resource authorization and current whole-query/native eligibility remain mandatory outside this pure boundary.

The shared filter package exposes separate `parseDiscoveryFilter`, `admitDiscoveryFilter`, validation and
visitor functions. Only this opt-in grammar accepts the closed `kind.in` leaf. Saved catalogue filters still
expand through the catalogue parser, so they cannot introduce Account predicates. All expanded leaves retain
the existing global limits. [discovery-filter.ts](../discovery-filter.ts) compiles both truth polarities into one
registry-bounded native predicate and specializes them for the current catalogue matcher. An Account has neither
truth polarity for a catalogue-only leaf; negation cannot turn that unsupported domain into membership.

The native [consumer factory](../public-filter-consumer.ts) now consumes the same closed mixed compiler and strict
result decoder. Its full operations view adds `captureDiscovery`/`queryDiscovery` on the existing consumer; legacy
Subject callers retain their original operations view. Mixed capture requires the fixed registry, a complete native
generation with exactly its configured kinds, the immutable mixed mapping/comparator and the current physical UUID.
The native [Source binding](../../semantic/public-filter-source-binding.ts) checks the original population and current
whole-query disclosure, including excluded rows, order and counts. Missing owner composition returns readiness.

During factory retirement, consumers on one pool [limit simultaneous observation closes](../observation-retirement.ts)
to the configured pool width. An observation waits outside checkout under the original absolute deadline.
The limit covers the entire operation, including the shared reader lock and terminal settlement. Every
observation still owes its own admission fence and custody decision. The factory waits for all attempts
and reports failures in ownership order. A failed close leaves its durable obligation intact.

Completing an attached Discovery window can consume its opening claim while the cursor still
owns its snapshot. The [PIT worker](../public-filter-custody.ts) scans expired claims and
[expired observations](../discovery-window-due.sql) independently. Each observation pass leases
up to eight requests from the configured prefix and runs up to sixteen finite cleanup steps per request.
A live reference or uncertain physical deletion defers that request. After the exact reader has closed
or transferred and its execution and page records have drained, [final cleanup](../discovery-window-remove.sql)
rechecks the original Search and Source binding and removes those two request records together.
The shared registration, read definition and publication remain available to other cursors.

[discovery-documents.ts](../discovery-documents.ts) constructs bounded actions from an already authorized source
snapshot, without additional source enumeration or profile reads. Ordinary projection requests the Subject's
current released kind and retained `discovery_copy` kinds for the same ID, prefix and generation. For
[one routed ID](../discovery-single-subject-keys.sql) in the requested home, both stores enforce the route
encoded in the UUID. Read both at that exact key in one statement, even when the Subject has disappeared.
The [batch reader](../indexer.ts) keeps the home range for each page of up to 256 IDs, including a final singleton.
The matching kind indexes at the snapshot position. Every other requested kind deletes at that position.
Account keys that share the UUID remain a separate native identity. Account projection copies only native ID,
account kind, current claim-approved handle, displayName and revision plus internal identity/position fields.
A null handle retains displayName. Revisions and snapshot positions remain exact bigint internally and canonical
decimal strings in documents. `discoveryBulkBody` serializes the exact native signed-bigint external version as
raw NDJSON; do not send that string through the legacy `OpenSearch.bulk` JSON-value serializer.

The inert [discovery.json](../../../db/search/indices/discovery.json) supplies the single canonical native family
with the existing `cjk_bigram_v2` analyzer. Its mapping constructor always includes precise calendar facts and
credited-name projections. Mapping `_meta.discovery_document_format = 1` pairs with `_source.document_format = 1`
and native `_id = discovery-v1:<encodeURIComponent(kind)>:<canonical UUID>`. Every owner supplies the same identity,
exact source position and comparable names/descriptions/name-sort fields; owner-specific field allowlists remain
closed. `discoveryDocumentId`, `parseDiscoveryDocumentId` and `parseDiscoveryHitIdentity` share that identity
contract. Raw UUIDs remain the separate Subject index's native identity, not a second Discovery document codec.
Mixed-public-v1 ties use `id, kind, identity`.

Both Subject and Discovery writers always retain calendar intervals and complete credited-name projections.
Missing creator coverage is represented by `credit_search_complete: false` and an empty names array; it never
publishes partial names. Ordinary readers do not perform creator indexing work. Fresh physical mappings contain
all canonical fields; older development indexes require a complete coordinated rebuild before this source is
promoted. Generation IDs, physical UUIDs, population completion, readiness and publication authority keep their
existing native meanings and are not renumbered or inferred from mapping fields.

The existing search route opts into the mixed-owner response with `representation: 'discovery-v1'`. Omission
preserves the Subject-only response and its domain semantics. Native consumer assembly still supplies current
owner hydration, bounded refill, confidential continuation and final whole-query status. These implementations
do not establish default Source readiness or a native product pass before actual owner composition and activation.

## Producer integrity and population checks

The mixed public index lifecycle and second-scope producer readiness contract live in
[discovery-index.md](../discovery-index.md).

[Identity writer custody](../identity-epoch-participant.md) documents the native ordinary-writer enrollment installed
by the runner, its structural close, generation-publication barrier and bounded copy/recovery exports, and the exact remaining
owner support/receiving dependency. The fixed
canonical participant still refuses completion at that boundary; this guard is not canonical/prepared coverage,
privacy-reduction acknowledgement or whole-identity publication.

The discovery consumer components are `discovery-request.ts` (closed mixed admission and count population),
`discovery-query.ts` (one native query and complete mixed comparator validation), `discovery-current.ts`
(shared current row reads and nonnull owner summaries), `discovery-hydration.ts` (actual Semantic/Accounts
reader assembly), `discovery-frontier.ts` (one consumed head and the existing three-round allowance) and the
discovery codec in `cursor.ts`. They consume the existing `discovery.ts` registry types. They do not authorize
publication or activate the HTTP representation independently of native whole-query safety.
`disclosure/discovery.ts` places final native Source validation after the complete projection, consuming
the canonical consumer execution and its retained start rather than a diagnostic status or per-hit verdict.

The existing POST `/v1/subjects:search` accepts `representation: 'discovery-v1'`, `kindPage` and
`kindCountLeaf`, returning the closed owner-tagged `DiscoveryPageSchema`; omitted representation retains the
Subject wire. `createDiscoverySearch` composes admitted capture, the same native consumer's `queryDiscovery`,
current owner hydration and final `readStatus` plus Source validation for every contributing execution. Its confidential cursor
retains the actual execution, consumed raw prefix and native repair-job locator, not an engine frontier. Native exhaustion requires the
required retained window and consumption through `examined`; empty filtered output is never end evidence.
Three rounds share `min(600, 6s+3)` raw candidates; sparse direct output advances actual repair and returns readiness.
When `kindCountLeaf` is designated, kind metadata performs a separate bounded disjunctive candidate pass and
revalidates current disclosure before exposing distinct positive witnesses as `N+`; zero and exact counts require
separate proof and are not inferred from the candidate prefix. Source census and page length are never query counts.
Tagged-work requests (`tagged-work-plan.ts`) keep that designated kind as a direct top-level AND leaf, compile the
remaining catalogue predicate (`tagged-work-query.ts`) and prove kind chips from those current rows (`type-facet.ts`).
selected kinds occupy AND leaf 0; native Tag acceptance measures retained raw progress and its actual frontier against named preparation budgets, while count execution retains credited text and qualifiers.
Capture overflow includes statement and same-statement qualifier properties. Concept statements compile to a property
superset; same-statement weight/metric/spoiler stay current native proof. Name and id execute directly through a
bounded disclosed-candidate walk of `min(600, 6s+3)` raw rows in three `2s+1` windows. Spending that bound without a
filled page or certified exhaustion retires the PIT and captures a prepared snapshot of the same admitted predicate
(100-row steps, 1,000 raw-row cap, including rejects and duplicates). Prepared serving walks at most 600 retained raw
rows in 200-row windows, revalidates current owners and the remaining predicate, and pages `s` hits. Continuations
resume that observation; replacement and settlement close it through the existing observation path. Rating sort is
finite preparation until mixed rating seek is installed. Web Concept type labels read Search
kind metadata rather than substituting admission maps. Catalogue mounts Search's public weight control for the shared
numeric grammar. Released Book word/form/weight identities come from Definitions; Concept UUIDs and crossed
platform/language tuples stay Semantic fixture handles.

`DiscoveryConsumerCaptureInput`, `DiscoveryEngineHit` and `DiscoveryConsumerQuery` live in `discovery.ts`;
`public-filter-consumer-contract.ts` adds `captureDiscovery`/`queryDiscovery`, optional refill and required windows
while preserving two-argument Subject calls. Root AST/text/meaning/principal/source registration stay immutable;
every derived batch retains its own execution/start/own rows under the root allowance. The native factory fixes
its registry at construction and must reject incomplete mixed generations, never fall back to Subjects.

Mixed-public-v1 uses the canonical Discovery mapping and comparator described in the
[mixed-kind foundation](#mixed-kind-foundation).

The [native runtime](../public-runtime.ts) composes the Search consumer with Semantic's Source binding. The opt-in
operation returns `index_not_ready` while its configured registry, physical allocation or Source proof is unavailable.
The [terminal lexical path](../public-filter-consumer-contract.md#terminal-lexical-discovery-reads) uses the same
native ownership and disclosure boundaries.

Check the following producer and default-runtime requirements.

- Complete Source chunking at **at most 256 IDs per native call**, including every tail and exact per-chunk source
  external version. No checkpoint before all actual writes are refresh-visible; later-chunk failure/replay cannot
  silently lose earlier or remaining work. The 64-envelope batch remains a separate native limit.
- Exact keyed sink operation results, rejecting wrong keys and success-with-error bodies. A 409 alone cannot prove
  visible success: establish the real superseding winner's refresh visibility and shard success before checkpoint.
- Actual bounded native name normalization in every default writer and replay/rebuild, preserving full display
  names, exact source versions and null/missing-last ordering for oversized normalized keys. Helper and cursor
  capacity proof does not establish default wiring or analyzer/ICU behavior.
- The canonical routeKey and current source-fence filtering in default worker, CLI and rebuild. Default composition
  must actually start the Semantic producer; no fake source or no-op module starter establishes that integration.
- No late older-write resurrection after real native delete-version pruning. A lost core CAS does not undo an
  external sink effect. Native competing-worker, ambiguous-response, crash/replay and actual pruning schedules must
  prove fencing under the adopted epoch/index lifecycle; do not invent a safety-token store to fill this gap.
- Complete identified new-generation population before atomic alias publication, including missing and extra keys,
  native partitions and actual physical identity. Empty targets or equal metadata counts do not prove correct keys.
  Preserve actual engine UUID, generation/name lifecycle and prevention of late accidental auto-creation. Keep
  per-partition reconciliation; counts alone cannot certify population.

Bind the new physical UUID before opening writers. A no-write settlement must preserve existing
certificate fields. Identity-basis counters and home certificates on their own cannot establish complete
population or authorize a generation switch.
Actual native acceptance/default composition/growth remain required through real commands, Access, source, engine,
worker and production rebuild, including pause/drain/restart/retirement and all owner pools. Existing adversarial
outcomes remain useful evidence; old protocol-specific home-certificate proof is not the replacement gate.

### Producer and generation maintenance cost

- Touches: shared outbox/runtime, actual bounded source chunks, normalization, keyed sink actions and refresh,
  checkpoint settlement, complete population/reconciliation, identity-epoch mapping/index maintenance and retirement.
- Bound: retain 64-envelope batches, 256 IDs per Source call and at most three live generations per prefix.
  Separately admit each step's actual keys, points, rows, statements/connections, bytes and engine operations and
  retain durable progress. Total replay/audit may follow finite source/log/index input; refresh/deletion are engine
  work, not constant metadata operations. No transaction holds a database connection across external I/O.
- Growth check: three geometric scales with real native/default-worker/API captures, all pools, first/deep/sparse
  pages, history/alias/duplicate axes, source tails, wrong-key outcomes, actual winner refresh, late writes after
  pruning, crash/replay and privacy changes. Performance supplies numeric allowances and captures. Existing
  certificate storage, helper or 256-proof checks do not establish this acceptance.

## Account population

Handleless Account rows withhold biography because the native public profile requires an exact live handle; a proven native Subject mapping remains independently followable.

Account result hydration requests [Account context](../../access/account-discovery-contract.md#read-and-hydrate)
from Access. Attribution, curators and repeated review authors retain summary-only reads.
Biography is public context, excluded from indexed text, eligibility, counts and cursors. The
native Account batch projects at most 1025 code points per row before foreign hydration (at most 4100 UTF-8 bytes),
then retains a scalar-safe 1024-byte excerpt with explicit truncation. Absent, withheld and unavailable remain distinct.
An Account context is at most 8192 serialized bytes; a selected page has at most 100 contexts (819200 bytes).
The extra character detects truncation even for single-byte text. No unbounded biography crosses the native seam.

Follow targets require the stored exact Account-agent link, reciprocal verification pointer/receipt when verified,
and installed native identity mappings of both original and terminal with equal positive epochs. Derived IDs are
lookup keys only. Missing, ambiguous, pending, concealed or unavailable mappings expose no target. Anonymous Semantic
hydration supplies the label/type; indexed hints cannot fill a gap. Native binding observations bracket hydration,
and final Account/claim revisions guard the reply. The composed Search page repeats these reads after private
Follow preparation and restarts on replacement. A single Library private batch supplies Collection and Account
advice, split into envelopes bound to exact disclosed target/source tuples. Subject follows keep the original
native command operands and expected reader; there is no Account follow kind.

Finite added cost per selected page K <= 100: two context hydrations in composition, each with two Account/claim
rounds and two binding rounds; each binding round probes <=K native agent links and <=K verification pointers,
plus <=2K native identity keys in batches of 100 through the existing bounded mapping reader. Subject/avatar work
is deduplicated into batches of <=K. Each binding round has <=K source/control homes; no Account transaction spans
foreign reads. Private Collection/Account advice shares two home snapshots, <=K exact edge probes per snapshot and
32768 serialized bytes, inside the existing 65536-byte private page allowance. These are finite derived bounds,
independent of unrelated populations of 256/1024/4096; focused native growth cases pin fixed selected-page reads.

The mounted Search host owns Account Follow controls alongside Collection and Realm controls. Reader, credential,
locale, executed query, disclosure and source replacement retire advice, pending commands and feedback permanently.
Public biography remains separate from the private envelope. The existing Library control and transport retain
idempotency operands and uncertain-write recovery. Generated OpenAPI/client publication belongs to integration.

The default starter and rebuild CLI install the actual Accounts source and current-summary readers in the closed
Discovery registry. Both owners write canonical `discovery-v1` identities into the same `discovery-gN` family;
legacy Subject callers retain their existing family and ABI. Account documents use only current handle/displayName,
kind and exact native revision. Summaries remain owner reads. Current Account disclosure admits each bounded native
chunk through `validateAccountSnapshot` with no indexer envelope obligation, then checks candidate source-position
coverage against that admitted position; a later invalid chunk fails the whole response before Account hydration.
Source census is used only for generation reconciliation.

A generation registers its replay consumer before bounded native enumeration. Independent Account/Subject frontiers
advance after visible keyed settlement. Reconciliation checks every engine identity against current owner documents
and both native censuses, then rechecks native Account/claim heads and partition positions before alias publication.
Incomplete or mismatched generations retain their frontier and never replace the prior alias. Physical UUID and
allocation incarnation bind every write. A permanent native per-key deletion high water and serialized physical
writer prevent delayed replay after engine tombstone pruning. Writes require the generation's native write alias.

Account copy locators commit under the Account erasure fence before external writes. Terminal cleanup uses the
versioned Access late-item/acknowledgement protocol, purges every located generation and reclaims engine segments.
Retirement drains relays, deletes the physical index, then reclaims locators/checkpoints; allocation names persist.
These generation observations grant no query/count authorization. Mixed query owners must bracket all participating
Account and claim partitions with the native witness and use current owner hydration, including for retained reads.

Each bounded Account projection redrives stale claim homes once, rereads the Account snapshot and bindings once, and leaves the existing population cursor replayable if claim evidence still lags.
