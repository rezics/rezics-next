# Listing and sitemap costs

[Library](README.md) · [Cost index](README.md#cost)

Follow changes from the listing producer through public discovery, sitemap pages and foreign copies.

## Member listing effect

`library_member_listing` consumes actual member events. It observes the source partition epoch/position and
Collection/public-history/member truth on the same repeatable-read client, then releases that client before a
single subject-home command. Unavailable/moved/fenced source ownership fails instead of supplying zero.
`listing-apply.sql` replaces one version and positive pair using monotonic bigint source stamps. Old observations
are ignored; an equal-stamp payload conflict aborts. Public-history zero versions survive withdrawal and deletion,
including a withdrawal delivered before the first positive. Never-public private/unlisted zero observations retain
no target record, receipt or event. Duplicate occurrences contribute one Collection, independently of multiplicity.

Pair/count changes and the existing `{subjectId}` listed event commit together. A newer source stamp with unchanged
multiplicity rolls back the command attempt, then updates only derived ordering metadata through the existing fenced
operational transaction. It changes no count, public revision or event, and never conceals writes in `noEffect`.
Registered work reuses its native WorkClient; direct callers own a short-lived client on the supplied pool.
There is no receipt: the retained source version supplies replay ordering, including public/private/public
cycles. It reads neither personal Library facts nor curator labels.

The source examines only occurrences of this subject in this Collection through `collection_member_subject`
(a finite original occurrence population, paged by the registered worker); apply uses point keys on version, fence, pair and subject aggregate.
Statements and examined rows are constant plus this bounded multiplicity, with B-tree depth in storage size.

## Listing changes and publication visibility

Visibility changes/deletions keep the existing source-local command and atomic `collection.listing.changed` event.
[Native admission](native-projection.ts) reserves only the new event coordinate in the same transaction
as its open receipt. The worker reopens that exact original before every page. A page uses at most
100 indexed successor seeks to distinct subject IDs. It releases the source connection before syncing
each affected subject home. The worker holds only the last completed page's subject key and renews the
lease during long pages. A transient failure retries that page. A replacement executor can repeat the
interrupted event against current source truth. Only the last successful page allows the consumer
receipt to close. Earlier SDK deliveries retain their own independent dispatch and proof requirements.

The maintained exact count becomes visible after publication finishes, not synchronously in the Collection command.
A page that encounters a withdrawn positive returns dependency-unavailable readiness instead of certifying its stale
count. Subject reads retain one maintained subject-key count and a fixed candidate page; they do not count Collections
or enumerate all subject pairs. Current active-unfenced account public-view discovery filters public list candidates;
known-ID public/unlisted readability remains separate native Access authority.

One page costs one indexed subject-keyset statement plus two source statements and one apply statement per subject,
with the native transaction envelopes. A stamp-only advance pays a rolled-back apply plus one operational apply;
a concurrent public change retries in the command envelope within the original deadline.
Total finite work follows only the changed Collection's distinct subjects
and their occurrences, never unrelated Collections, subjects, member history or partitions.
`collection-publication-growth.test.ts` exercises actual commands, default work-module effects, retained observations,
zero-first/reverse delivery, retries, duplicate occurrences, deletion, finite continuation, native rows/blocks/statements
and three-scale growth. `collection-reads.test.ts` retains the fixed-statement subject-read regression and awaits
actual effect/workflow completion before asserting the new published count. `collection-http.test.ts` uses native
Auth registration/suspension to prove old bearer401, no-session sign-in refusal, anonymous known-ID readability and
current curator discovery. Check terminal erasure independently.

## Public Collection discovery source

`collection-discovery-source.ts` exports `publicCollectionDiscoverySource({pool}): CollectionDiscoverySource`
and the local types `CollectionDiscoveryKey`, `CollectionDiscoveryPosition`, `CollectionDiscoveryQuery`,
`CollectionDiscoveryOperands`, `CollectionPresentationKind`, `CollectionDiscoveryRecency`,
`CollectionDiscoveryIndexableValue`, `CollectionDiscoveryItem`, `CollectionDiscoverySnapshot`,
`CollectionDiscoveryPage` and `CollectionDiscoveryCensus`. Search imports these through the installed native
adapter without treating a Collection as a Subject. Content consumes the resulting Collection variant through
Search's existing union. Commerce owns native operands and disclosure; the Search adapter owns receiving and
current-card readback.

- `read(partition, ids, query?, {deadline})` accepts 0..100 full `{route,id}` keys in one partition, deduplicates
  and sorts `(route,id)`. It returns `status:'available'`, a native `stamp:{partition,epoch,position}` and one
  item per distinct key. Query and deadline are optional native composition inputs from Search.
- `page(partition, after, limit, query?, {deadline})` accepts a full key or null and 1..100; it reads at most
  that many raw active-public keys from `collection_sitemap_public_page`, in `(route,collection_id)` order.
  Every raw key consumes the bound, even without an indexable witness. full pages continue after the
  last examined key; short pages end, allowing one final empty page at an exact multiple. Rebuilding starts again
  at null using current native truth. Query ranking never changes the raw identity frontier.
- Available items are `status:'indexable'` plus `value:{kind:'collection',key,revision,title,description,
  presentationKind,coverMediaId,membershipKind,output,operands}`. The explicit `operands.presentationKind` is
  either `{kind:'mixed'}` or `{kind:'owner',id}` and is separate from curated/dynamic `membershipKind`. Curated
  `output` is null. Saved dynamic output is only `{route,collectionId,generation}`, verified by the installed
  `collection-source-output-head.sql` Publication witness, its Core commit and current source fence. No rule,
  personal population, private totals or member lists cross.
- `operands.subjectMembership` is null unless requested, then it tests the exact currently selected curated
  membership or exact dynamic output generation with indexed `EXISTS`; `operands.popularity` is null unless
  requested, then it contains the exact public follow aggregate as decimal text. Missing/stale aggregate authority
  returns `follow_count_unavailable`, never an inferred zero. The root health observation and count values are
  carried in the source stamp/operand observation for currentness. `operands.recency` is
  `(updatedAtEpochMicros,route,id)`: curated committed `updated_at` is calculated as exact SQL integer microseconds
  serialized to decimal text; dynamic is null until the publication authority supplies a committed timestamp.
- Search orders recency newest first with nulls last, popularity descending, and all ties by ascending full
  `(route,id)`. It preserves the source's raw ascending identity page frontier and can sort only admitted
  candidates with the operands.
- Hidden/deleted/absent keys return `status:'withdrawn'` with the key alone. Public dynamic rows without a current
  witness return `status:'unavailable',reason:'selected_publication_witness_unavailable'`, also without metadata.
  Built-ins without a saved output witness and de-identified retained dynamics remain unavailable: the installed
  head reader does not supply their needed retained-output discovery witness. Pending B leaves verified A selected.
- Missing/fenced/moved native partitions return `status:'unavailable',reason:'native_partition_unavailable'`;
  page `next` is null in that case and must not be interpreted as successful exhaustion.
- `count(partition)` returns `status:'unavailable',reason:'native_collection_population_evidence_unavailable'`.
  There is no installed maintained native census producer. This performs no scan and certifies neither zero nor
  a query count.

The raw-key limit also bounds native publication probes: `read` and `page` use one read-only owner snapshot, one
partition read and one key/page statement, then at most one installed selected-output point statement per
eligible saved dynamic key (100 maximum). Optional exact Subject filtering adds at most two set-based indexed
membership statements; popularity adds one aggregate batch and one root health/currentness observation. Returned
candidate and publication rows remain input-bounded; publication join row visits and buffer blocks are not
inferred from result cardinality. Search's installed mixed reader admits 200 identities total, groups by native
partition and calls this source and card hydration in batches of at most 100 (two batches for a same-partition
full lookahead). Each hydration repeats two current snapshots with two Access batches, bounded member-preview
reads, optional exact membership and popularity operands, Account/Subject disclosure observations, and a final
source currentness read. Repeated caller retries repeat this work; the read-only discovery path creates no command,
receipt, write lock, cleanup or background job. These are source-derived bounds, not measured growth results.

One repeatable-read native transaction supplies the existing public-listing stamp and values; the position is
Core's actual partition position serialized as decimal text, never a timestamp/revision substitute. Work is
bounded by one partition read, one key/page statement and at most 100 installed Publication point probes.
Collection updated/deleted/listing-changed events already carry Collection IDs; use their routable keys to reread
current truth on delivery. Search must apply snapshots by `(epoch,BigInt(position))`, withhold unavailable values,
and never let an older positive overwrite newer withdrawal. There is no transport authority flag/store/clock.
The existing terminal public-output custody and de-identification inventory remains unchanged.

The following **constructed examples** document response shapes for Search and Content; they are not runtime
proof. For a curated public key `K`, a read can return:

```ts
{status:'available', stamp:{partition:2,epoch:1,position:'42'}, items:[
  {key:K,status:'indexable',value:{kind:'collection',key:K,revision:3,title:'Books',description:null,
    presentationKind:null,coverMediaId:null,membershipKind:'curated',output:null,operands:{
      presentationKind:{kind:'mixed'},subjectMembership:null,popularity:null,recency:['1793870400000000',K.route,K.id]}}}
]}
```

After withdrawal the current read can return `{status:'available',stamp:{partition:2,epoch:1,position:'43'},
items:[{key:K,status:'withdrawn'}]}`. A public saved dynamic uses the same value shape with
`membershipKind:'dynamic',output:{route:K.route,collectionId:K.id,generation:G}` only after native verification.
No member count accompanies it. Current viewer hydration belongs to the separate Commerce
`readPublicCollectionDiscoverySummaries(dependencies, ids, context)` delivery; no summary placeholder is exposed.
`test/library/collection-discovery-source.test.ts` exercises native product-created curated/saved output,
exclusions, selected A/pending B, replay/rebuild paging, bounds and delayed delivery after withdrawal.

The receiving signatures are `publicCollectionDiscoverySource({pool}): CollectionDiscoverySource` and
`readPublicCollectionDiscoverySummaries(dependencies, ids, context, query): Promise<PublicCollectionDiscoveryResult>`.
Only a current `status:'indexable'` candidate is eligible for Search indexing, and even then its full key is a hint;
the installed adapter obtains a current `state:'ready'` summary before returning a card. A `state:'unavailable'`
batch has no cards and must retain its reason. The summary fixture also covers a withdrawal/re-publication crossing
two fresh snapshots, where final disclosure returns `changed`, then a fresh read resolves the still-selected A
while its new episode is pending. Retained dynamic output without its native witness remains unavailable; no
second Home writer or output engine is introduced.

## Collection sitemap candidate discovery

- Touches: one partition-local route/id partial B-tree range, at most `B` active/public candidates, `B <= 4000`; no member or private-state relation and no all-partition enumeration.
- Bound: `O(B)` rows, one statement, `O(log N + B)` blocks independent of private/unlisted/deleted population. This is candidate discovery; the eventual feed separately budgets partitions and live anonymous authority checks.
- Growth check: `test/library/growth-sitemap-discovery.test.ts`: `Collection sitemap discovery cost stays bounded as public and hidden Collections grow`, `[256, 1024, 4096]`, first and continuation pages, no planner pins.

## Collection sitemap page

- Touches: At most four partition-interval partial-index seeks yielding at most `4L` candidates, bounded partition epoch reads and existing anonymous disclosure/gate probes per candidate. No member, subject, progress, copy or private-state population scan.
- Bound: `O(Q + L)` rows and statements and `O((Q + L) log N)` blocks, with `Q <= 4` and `L <= 1000`, independent of the total Collection, member or curator population. Sparse traversal work carries across pages.
- Growth check: `test/library/growth-sitemap.test.ts`: `Collection sitemap page cost stays bounded as Collections and hidden candidates grow`, first and continuation pages with listed, filtered and denied candidates grown separately, including empty partitions and routes. Rows and statements stay constant; blocks stay logarithmic. The shared growth classifier counts catalog probes.

## Native foreign listing copies

The finite positive Source producer records raw drivers, retained references, mapping claims, generation/frontier updates and its writer/capture fence in the native transaction that seals the copy. The Source consumer follows exact effect-key and disposition pages until an explicit short page proves exhaustion, then checks the same current seal. Missing, changed or unsealed evidence stays unavailable; failed reads preserve the prior committed result.

Positive retirement requires current Source and writer fences, durable Source custody and terminal transfer, committed receiving guards, current Account reversal settlement, exhaustive same-home verification and the current Library seal before History records completion. Final maintenance, root and all-copy closure retain their own authorities. No participant infers another owner's ACK or completion.

## Cost: foreign listing copy and negative cleanup

- Touches: one exact Collection/truth/write-basis/outbox-role source and released native role homes, then the
  exact Subject pair/version and listing aggregate through the live-copy gate. Local personal copies retain
  their existing local transaction. Negative cleanup seeks only the retained pair/version and aggregate;
  terminal cleanup may delete those identities, while nonterminal cleanup updates an existing exclusion cut.
- Bound: original live occurrences <=5,000; original events <=100 with 101 lookahead and <=65 original roles
  per event before the final <=64-account distinct roster refusal. Key/payload/roster bounds are 1/8/8 KiB.
  Source and Subject acquisition never overlap. All eight axes (`candidateKeys`, `identityMetadataRows`,
  `nativeRows`, `nativePoints`, `witnessKeys`, `statements`, `bytes`, `emptySeeks`) include the actual source,
  role holds, guard/inventory children and original command/event costs described in Access. Negative seeks,
  equal/stale results, failed admission and operational rollback followed by a public-change command are charged,
  including repeated/refused dispatch. No fully spent local Accounts admission or Semantic/History allowance
  funds those children; the complete composed native total remains unknown until actual child terms arrive.
- Growth check: `test/access/live-copy.test.ts` authors the actual foreign positive, immutable guard, repeated
negative/no-new-payload and deletion/recovery outcomes. Charge physical, failure, repeat and rollback
  work independently.
