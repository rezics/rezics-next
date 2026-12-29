# Scope and composed-page admission

[Kernel Search](../README.md)

Apply a resource restriction before ranking, counts and continuation. [Membership sources](../scope-members-source-contract.md) own the keys and versions.

Admit filter + source + order together. The prose plan names are direct catalogue index, direct owner index,
prepared public result and prepared owner result; they are not new executable discriminants. A direct plan requires
a page-derived work bound, including engine work. Otherwise use bounded retained preparation on existing stores and
durable work, with finite input progress, quota and expiry; otherwise reject with 422 before enumeration. A composed
Zone page has aggregate admission, at most 16 distinct reads and 128 TOTAL output slots. No LIMIT or timeout proves
an engine bound. Current source checks remain required for ready results.

Successful pages fill the requested size or are genuinely exhausted final pages. If admitted work cannot establish
either, return explicit preparation/readiness. Sparse matches must produce useful pages after finite preparation;
no successful short/empty-page chain over raw nonmatches and no permanent preparing on finite ready input. Preserve
settled work after crash/replay; an essential unknown cannot become false, EOF or a silently skipped interval.

The service-bound Scope runtime must use the same real Search service/compiler and immutable released meaning,
including pin A after activation of B. Collection candidates are not fabricated Search Hits and Commerce does not
supply a second interpreter. `createSearchService` registers only its own returned object with the resolved pool,
client, prefix, Source and release reader. `createSearchScopeForService(service, options)` reuses that runtime and
passes the actual `LeafOptions` unchanged to `createSearchScopeSource`. Clones and injected services cannot bind.
This enables released-filter admission; constructor ownership does not establish native readiness.

`scope-ordered.ts` publishes the additive native output contract, re-exported by `scope-source.ts` on that same
service-bound Scope. `ScopeNativeOrder` is `name | collections`; `collections` means the actual public
`public_collection_count`, descending with missing zero, followed by `name_sort`/canonical routed UUID ascending.
`name` uses `name_sort`/UUID ascending. The exact readonly tuples are `[name:string|null,id:string]` and
`[count:number,name:string|null,id:string]`. Counts must be integers in 0..2147483647 without coercion. Names retain
the actual normalized key (at most 512 UTF-16 units/1536 UTF-8 bytes), including empty strings and native null
missing-last. Shared cursor encoding preserves null as `z` and empty as `s`, with at most 1537 bytes per encoded
name. It does not truncate, hash, replace or re-sort keys using display labels or locale comparators.

`prepare(filter, {nativeOrder, pageSize, allowance, ...})` requires size 1..100 and the existing caller allowance,
validated before I/O. A size without a native order is invalid. Output order and size are immutable capture, query,
basis and preparation definition material, separate from the structural `order` below and Library input sort.
The same factory adds `orderedPrefix(prepared, {order, after, quota, budget, allowance})`. Its order discriminates
the matching tuple in both the request and `SearchScopeOrderedPrefix`, whose hits retain real SearchHit fields
with the exact tuple sort, basis, covered frontier, exhaustion and
`usage:{candidates,work:WorkReceipt,public:PublicFilterCost}`. The canonical Semantic public cost is the native
public/engine breakdown of caller-root settlement, never a second charge, refund or authority. `work(prepared)`
remains the root preparation receipt; the native implementation must charge actual ordered preparation there.

Ordered preparation extends the existing structural worker. Public preparation retains the actual native
consumer observation, replayable population frontier and settled canonical hits in one revision-fenced write.
Ready reads seek the retained byte keys and revalidate the old observation, actual execution start and current
original/terminal Source before disclosure. Keyed native queries use the versioned count-free PIT template,
complete-shard validation and the existing iterator profiler. They never sort a UUID-limited response page.
Missing native Source proof remains `semantic_not_ready`; these algorithms do not establish native readiness.

Owner input still runs through the existing Collection source and current native matcher. Only an actually
exhausted bounded input admits the direct native output path. Larger owner results require Library's admitted
owner/namespace preparation. Its current `MembersPreparationWorkDefinition.definition` has only filter,
structural sort and release; it needs retained `nativeOrder: ScopeNativeOrder` and `pageSize: number` plus an
admitted native ordered frontier/result read/write port. `CollectionKindWorkDefinition` additionally lacks the
retained filter/output definition itself. Search does not persist those private memberships in its public result
store, restore an Actor, substitute generic Source locators for admission or modify Library's native bodies.

One ordered owner step admits quota 1..99 and quota+1 <= budget <= 100, within the supplied candidateKeys
reservation. Every raw key, duplicate, reject, lookahead and reread is charged; unused lookahead never advances
coveredThrough. All [filtered-list budgets](../../../../../docs/capabilities/search/filtered-list-cost.md#cost) still apply: direct
`min(600,6s+3)` candidates and at most three refill rounds, ready `2s+2`, composed 16 reads/128 total slots, with
their independent work axes. The returned receipt settles the actual supplied root once. Native Source
availability and Library's missing admitted preparation fields/ports remain explicit integration dependencies.

`scope-application.ts` owns native source ordering orchestration. `service-scope-order.ts:createSearchScopeOrder({pool,
options: LeafOptions, clock, library})` binds that application to the supplied Library capability. `SearchScopeOrder` is
`{kind:'id', source?: NativeSourceIdentity} | {kind:'ordinal', source: NativeSourceIdentity}`. These are native
locators; they confer no authority. `prepare(order, allowance)`
returns `{collection, work}` with the complete `CollectionSourceObservation` and native prepared Source.
`rawOrdinal(collection, after: NativeOrdinalKey|null, limit, allowance)` returns the canonical Library
`RawOrdinalCollectionPrefix`; `prefix` and `contains` preserve the native ID APIs and actual work receipts.
`contains` also accepts the native optional `CollectionAliasProgress` as its fourth argument.

Scoped Search membership, continuation and ordinal execution use the Search-owned `SearchLibraryScopePort`;
Kernel composition binds Library's complete native Source, fixed bounds and limits, ordinal page capability, and
Members definition reader. Search retains current work admission, observation revalidation, disclosure and receipt
settlement.
The adapter adds no public Search sort and manufactures no Search Hits from Collection rows.

Each scoped Search application closes over a complete supplied Library capability constructed at the
installed root. `search/adapters/library-scope.ts` builds native operations; `composition/search-library.ts`
wraps ordered-source and members-definition application facades and `createKernelRuntimeDefaults` installs that
instance. The port is consumer operation vocabulary (`open`, `readWorkState`, `readWorkGroup`, `createWork`,
`readWorkDefinition`, constructed `limits`) over Library contract types, not `typeof` private functions.
Membership preparation, ordered continuation and current-work orchestration go through that instance. There is
no process singleton and no module-load read of Library implementations. Application refusals are
`SearchOperationError`; HTTP mapping stays on the installed Search problem mapper. Semantic Source contracts
stay with the existing Collection Source owner. Fewest tests: one construction suite pins instance capability,
ordinal limits and native unsupported refusal.

`createSearchScopeForService(service, options)` remains the sole resolved-service boundary with the original two
arguments. `prepare(filter, {releaseDigest?, order?, allowance?, type?})`, `prefix` and `evaluate` retain their
existing calls. `sourcePrefix` returns actual canonical Collection candidates; `ordinalPrefix` returns canonical
subject/order locators with a native ordinal frontier. The exact requested/saved-expanded filter, immutable release,
projection profile, full native source/sort, authenticated reader and full committed scoped observation bind each
factory-local handle. Indexed plans also bind the real physical name/UUID/generation. A pure native owner Collection
plan instead binds `nativeOwner:{source,observation}` and never discovers a public index or invents its generation.
Mixed plans retain indexed authority and a separate actual public projection capture; every final scope comparison
revalidates both captures. Native owner evidence delegates to Library's complete-original closure and current
native points before using the shared Boolean interpreter, and is reread before settlement. A clone or a handle from another factory cannot execute.

`ConceptBrowseState` uses one canonical v1 internal envelope: selection, complete currentness binding and the
exact retained locator. Scope workers reconstruct it from the existing retained definition; neither the stored
scope identity nor `retained.revision` is a format generation or renumbered by this contract.

`scope-preparation.ts` advances complete public structural capture or Library native custody and the agreed
`createIdentityScopedObservations(pool)` registration/revalidation protocol. The existing Search WorkModule runs
bounded capture steps and discovers sixteen due locators per tick. A request can advance one step with its actual
deadline and shared allowance. Capture progress is durable; neither raw count, allocated epoch nor an empty prefix
makes it ready. Expired work retains unknown native custody instead of disposing it; a later reader renews the
retained locator and resumes its native frontier. No consumer arms identity
attempts or constructs receiving receipts. A current native scoped observation is checked before and finally
around prefix, evidence evaluation and ready preparation, including empty/exhausted results.

Curated ordinal input includes deleted and excluded rows. Current reader steps retain a finite raw frontier and
canonical DISTINCT order keys before output selection. Every original and terminal is resolved through native
membership/current evidence; the one shared current-filter matcher/interpreter handles catalogue leaves. Output
uses the retained ordinal index before LIMIT, then repeats native current membership/evidence and the complete
scope guard. A sparse unfinished scan returns readiness, not a short successful page. Reader authority is never
serialized into work; background capture work holds only native structural locators.

`scope-execution.ts` shares one root allowance across source, alias, metadata, leaf, refusal, replay and lookahead
work. Candidate keys and native dimensions remain independent. A native leaf selects at most 101 remaining
candidate keys. A signed-in reader's inverse and grant lookups draw from the same root's identity metadata
allowance, including on revalidation. Both use the shared point, witness, row, byte and empty-seek limits.
Witness revalidation uses the original `LeafOptions`. Partial facts never prove absence. Native progress keeps the
exact subject, leaf ordinal, composite basis and separate retained native leaf basis; unfinished native membership
keeps its own `CollectionAliasProgress`. Both resume through their original producers. The resolved engine transport
also consumes actual UTF-8 request/response bytes and the same absolute deadline from this root. There is no copied private fact store,
second interpreter, replacement client or Boolean authorization callback.

`scope-work-context.ts` owns the server-only `ScopeWorkContext` union. Curated Members work uses
`{kind:'members-preparation',tx,locator}` and its original Library episode getter. Native Kind work instead uses
`{kind:'collection-kind-preparation',tx,locator}` with the exact `CollectionKindPreparationLocator` and whole
`CollectionKindWorkDefinition` from `library/collection-kind-work-admission.ts`. A Kind preparation ID never
becomes a Members episode ID. Both branches require live Core work-step resources, the same pool/client, current
command time and the exact fenced owner/partition before calling their actual native admission and getter.
Core liveness is necessary, not permission. The Kind producer owns verification of the COMMITTED preparation or
repair intent, namespace, current source generation, pinned release, current Type audience, observation, repair
receipt and source custody. Search also checks the returned source/observation/custody bindings and repeats the
whole native result comparison before settlement. Neither getter data nor a successful admission scalar grants
reader access.

The Members branch retains the entire native `{definition,sourceIdentity,observation}` result in its factory-local
handle. Caller filter, release and structural order are exact compatibility checks. Search rereads the immutable
release on the admitted operational client, compiles with `compileCurrentOwnerFilter`, and uses
`evaluateScopeSubjects` and Library's existing native fact points and owner matcher. It never constructs a reader
Actor or runs ordinary read permission to admit background work. Pure owner plans use the exclusive native
`ScopeBasis` branch, with the actual native source and Collection observation; they have no public index,
generation or UUID. A plan requiring public catalogue evidence refuses `dependency_unavailable` before opening
OpenSearch or another checkout. Native owner truth cannot supply that independent public authority.

`scope-members-work.ts` reads the actual `library.canonical_source_scope.capture_id` and `committed_revision` on
that same client, at the complete current canonical generation and exact source fence. The complete native
identity, Collection basis and capture/revision digest must agree. Semantic revalidation receives the live `tx`.
Original-to-terminal mapping comes from the actual READY scoped enrollment's forward directory and ticket,
including its original, registration and capture; Search creates no association, History position, custody or
physical release. A complete bounded canonical original group supplies Library's shared owner-fact evaluator.
The terminal original is included even when it has no stored occurrence. Historical profile predicates read
their actual immutable accepting releases. Full raw fact windows and incomplete groups remain `not_proven`.

Members ID continuation uses the existing native `sourcePrefix`. Ordinal continuation consumes one fixed raw
window, advances past deleted and rejected positions, and returns the earliest live occurrence of each canonical
group. It never refills to fill output. Unknown evidence stops before its raw slot and cannot establish exhaustion.
Raw group keys and leaf progress remain private to this live factory/transaction; supplied continuation is
validated against the native composite basis and never restores a verdict. A fresh factory reconstructs the
bounded group from the real source instead of trusting a serialized alias list. Members uses no retained Search
preparation, ordinal table, pooled progress read or save. Admission, complete definition/source observation,
Scope70 and the native owner-fact fence are reread after dependent work and before any result is used. A changed
episode, release, source/capture, deadline or completed transaction refuses and requires fresh preparation.

Every Members operation transfers the remaining caller original across all eight work axes. Native definition
SQL is metered on the same transaction before dispatch, including locking reads and repeated admission. Existing
Source operations receive a disjoint allowance while native admission retains its own declared ceiling. Narrow
Search SQL, scoped metadata, original mapping, raw groups, fact points, pinned releases and final rereads reserve
their physical bounds before I/O. Dispatched failures settle their full bound; repeats add to the same receipt.
Cold release projections first read their native size and conservatively require the maximum expansion bound for
compressed data; a warm immutable cache still checks existence on the same client. Unknown native admission SQL
without a declared footprint refuses before dispatch. The opaque result and additive receipt grant neither
Commerce admission nor final episode completion. Commerce still owns its independent final fences and storage.

`test/search/members-native-scope.test.ts` authors real configured Members admission, useful ID/ordinal owner
evaluation, rejected/deleted positions, hostile hints, stale/expired admission, transaction reuse, final currentness
and cumulative cost controls, plus unrelated owner data at 1/10/100. Connected native execution uses the admitted
source and the Members fixture's current grant/eligibility snapshot; Search does not substitute a ready certificate
for genuine producer delivery.

Whole-query publication has its own additive `{kind:'collection-publication',tx,locator}` branch,
`CollectionPublicationWorkContext`. It imports the original `CollectionPublicationLocator`,
`CollectionPublicationWorkDefinition`, `admitCollectionPublicationStep` and
`readCollectionPublicationWorkDefinition` from `library/collection-publication-work-admission.ts`.
`readCollectionPublicationScopeWorkDefinition` requires the genuine live work-step client, original deadline,
pool, partition, fenced owner and command time before calling both native functions on that client.
It compares the entire returned locator, pinned definition, immutable rule, original creation source,
private input, target, Source/identity observation, repair receipt and custody. The actual input is the same
Collection's `private_working_source` / `private_builtin`, even when complete A remains selected.
Output B must remain building with no complete receipt; A cannot supply B's input or exhaustion proof.
Search compares the committed creation data and its commitments without rebuilding it or restoring an Actor.

Publication dispatch pins the complete filter/release and ID order in the existing Scope compiler and Source
path. Whole native data is detached for comparisons, reread after foreign evidence and before progress settlement,
and kept only in the factory-local work handle. Private owner rows never enter public Search storage.
Public clauses still require independent physical/query proof. These guards do not implement Library's
unavailable native publication episode/admission/getter, same-client owner closure or scoped leaf producer;
they establish no native completeness or C5 proof. The final ordinary reader still checks current Access,
original/terminal subjects, Source and identity. Accounts' final `collection:update` authorization, restored
initiator at the actual command time, write basis and Library's atomic complete publication remain separate.

Kind dispatch uses the existing Source preparation, plan compiler, evaluator and ledger. It selects the native
pinned release and exact ID-ordered source; the Kind default predicate remains Library-owned. Private predicates
stay within the admitted owner/source namespace; a public-output source cannot select private owner leaves.
A pure owner plan uses the actual native source basis. Mixed public clauses still require the real index and
separate current public Source capture. Local Source preparation holds no additional checkout when foreign public
evidence runs. A final same-client native comparison includes the whole audience/episode/source/custody result.
Kind leaf continuation stays private to the factory-local work handle; it never writes an Actor, transaction,
permission verdict or native result into retained Search state. Ordinary readers continue to use full current
source, original/terminal subject and scoped-identity checks.

`library/native-source-output-types.ts` owns the public-output identity and immutable activation locator, re-exported
by `native-source-custody.ts`. Its public branch has no account ID. Current source generation, immutable activation
source generation, output generation and canonical decimal Core position remain distinct. The existing account
custody adapter refuses that branch before account predicates; only the actual public-output producer can prove
its complete selected output and committed activation. These consuming declarations do not implement activation,
output storage or frozen custody.

The native Members and Kind episode producers are absent in this checkout and their original adapters explicitly
report unavailability. Kind dispatch reaches the same native Source adapter; its metadata/canonical readers
still require their same-client work body. Getter data cannot construct a ready Source or replace current Type
audience evidence. Native traversal, owner closure, public capture and leaf completeness require their original
producers; no empty result, sampled evidence or synthetic index stands in for them. Declaration and dispatch coverage do not establish native readiness.

The agreed Semantic scoped observation/public capture declarations are installed with typed unavailable producers
until their native bodies integrate. `readScopeLeafEvidence` still reports native not-ready; the complete Collection
Source body and Library current owner-leaf authorization/evidence remain integration dependencies. Owner filters
cannot obtain a ready handle while that authorization boundary is absent, including under true OR/NOT. Public
Source binding also remains typed unavailable. These dependencies do not certify public catalogue capture through
Library metadata or point mappings. Native outcome/growth verification remains integration work; compilation alone
asserts no native readiness.

Existing code and frozen tests remain until replacement
native acceptance permits removal. The old universal 256 raw-key ledger, whole-selected-slot observation,
one-pending-leaf final replay and bans on derived query/index state or typed SQL are removed as list rules.
Unrelated native batch/string/byte/cursor limits remain in force.

## Collection comparison and following

The live mixed Collection card carries current native curator attribution, bounded admitted member context and source
incarnation through Library's [public producer](../../library/cost-collection-reads.md#collection-comparison-context-and-private-follow-discovery).
A separate `collectionFollows` envelope carries the requesting actor's native account-home state and exact action advice,
never index/private card fields. Its rows match the page's Collection identities, native source generation, revision and
order epoch or published output generation in order. The real closed HTTP schema, generated client and Web receiver
admit those same shapes. Signed-out and unavailable follow states do not pretend to know the edge.

Cost: the mixed reader admits <=200 current candidate keys in partition-local batches <=100, with a final page <=100
rows. Each Library summary batch adds <=409600 UTF-8 bytes of public context and <=400 raw member keys; the current
public guard repeats producer disclosure before cursor publication. Private preparation adds two home snapshots with
<=100 exact follow-key probes each and two native direction checks per round. The native Search private source token
is bounded by full UUID, decimal generation/revision and native epoch/output IDs; the envelope is <32768 bytes and
shares Web's existing 65536-byte private page allowance with viewer facts and capabilities. There are no per-row follow
GETs, index following projections, new association tables or new mutation owners. These are derived bounds, not growth
measurements; broader acceptance remains with integration.
