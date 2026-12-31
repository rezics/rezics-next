# Search request and disclosure costs

[Kernel Search](../README.md)

## Live Book and Edition choices

In an ordinary typed visit with descriptions, the [List reader](../../semantic/docs/lists.md)
can add one addressed property per returned holder, on opening and close. The native catalogue
allows 100 holders. For a Book, the existing relation batch reads a prefix of at most four
locators. Only its first genre locator can reach selection and target disclosure. For an Edition
the scalar batch addresses its language slot. Charge up to one extra target per Book, without refill,
and keep the four-property card limit. Do not add a network read per row. The public preview,
prepared cards and explicit property lists keep their own budgets. Check the
[full card and active count cases](../../../test/semantic/list-presentation-privacy.test.ts).

For [Book result tags](requests.md#book-result-tags), run a separate live List observation
for the returned Books and Editions together, up to `n = 20`. At each observation the native slot batch
addresses at most `6n` slots. These come from the first three keyword locators and up to three
direct Concept addresses per Book, deduplicated before reading. Each Edition instead uses at
most three slots, the first translator, publisher and format. Retain at most `3n` targets
before original and terminal disclosure. Missing, stale or hidden evidence earns no refill.
Skip this read for metered work, a waiting queue, no spare admission or connection, or less
than 750 ms remaining. Allow it at most 150 ms and preserve 600 ms for closing. A
[shared public rank](book-publication.md#public-book-rank-publication) never stores these additional labels.

For [editions of one Work](../../../../../packages/filter/src/search-card-properties.ts), two
printings can have the same title, author, date and language. The earlier card left no room for
format or publisher. Reserve two scalar fields and two item fields within those same four slots.
The [List reader](../../semantic/docs/lists.md) keeps publication date and language and drops
the page and length slots. Its work context already addresses publisher, but that credit can fall
beyond the first four credits. Add one format range, at most four raw locators, and select up to
three locators independently for each item field. For `n` results, budget up to `6n` item targets
before deduplication, with original and terminal disclosure on opening and close. The work context
keeps its own bounded lookahead. At the Web page size of ten, up to 60 item targets fit the existing
100-key batch before redirects and other context. Larger sets use the same bounded batches.
Each continuation pays for its own returned rows. Neither the number of editions on the Work nor
the number of possible publishers adds a scan to card assembly.

## Current Book cards in a shared title order

For an authorized [title window](../collection-title-page.ts) of Books with at most a type condition,
[one cut](../collection-title-cards.ts) can cover up to 100 displayed holders and one extra.
Keep their admissions and order checks separate. Repeat the cut after summary hydration.
The closing proof includes every selected and excluded holder, raw relation admission, item
and qualifier targets, original language and display text. Keep published figure reads separate.

On 101 Books with a date, one shared author and one shared keyword, asking for those three
fields and illustrator probes 303 relation keys per phase. Reading every declared relation
would ask for 1,100 keys on the first 100 Books alone. The ordinary 1,000-key window can then
lose all credits for nine Books in one home. [The card reader](../../semantic/search-candidate-page.ts)
reads exactly the requested relation properties. With a warm release, current editorial values
and two direct targets, each phase needs three transaction controls, one guarded holder
stream, one [selection](../../semantic/search-selected-batch.sql), one target stream and a
fresh release pointer after commit. That is 14 statements across the two phases, down from
20 with separate headers and content. Count parent, membership, figures, analysis,
summaries and delivery separately.

The [opening](../../semantic/search-relations.ts) checks the warm digest and head before
reading holders. A cold release still needs its pointer and body. Both streams require
one eligible header per key before expanding [terms and selections](../../semantic/search-candidate-content.sql).
An absent last target declines the entire attempt even if every visible Book has a label.

An [imported scalar](../../../test/semantic/bulk-scalar-retraction.test.ts) can remain in the raw
Global selection after retraction, even after replay. Keep charging that prefix. Each selected
scalar can require one retraction existence probe by route, Subject and candidate even when
there is no consent record. The same rule applies to [full Source](../../semantic/search-source-statements.sql).
With only one date per holder and no target scalars, the two captures add up to 202 keyed
probes within the existing statements. The filter runs before the packet fingerprint.

Before dispatch reserve both release observations, every owner, header and scalar prefix,
and one row per term key and requested scalar property per Subject, including misses.
Charge further rows within each stream and all returned bytes. On the example with two
terms and one date per Book and one label per target in one home, the holder reservation
is 708 plus 101 extra terms. Add 303 relation keys, 202 raw relations, 13 for the two
targets and two pointer observations. That uses 1,329 of 1,680 units per cut. A wide
target set can exhaust this allowance before its read even below the target count limit.

Each cut shares 4 MiB and `64 + 16N` expanded rows and reserved probes for
`N` holders. Each header probes up to six active scalar keys, including unrequested ones.
The sixth declines the cut. Count raw relation rows before disclosure. Reaching 128 on a
property or `min(1000, 32 + 5N)` in total declines the whole cut. At most 150 distinct
direct dependencies join the snapshot. Historical meanings, imported relations, unavailable
identities and wider inputs retain ordinary handling. Include the failed attempt and any
scalar source fence or erasure reads. On full rated fallback for this shape, split a saturated
multi-holder group within the original snapshot before disclosing relations. Existing
single-holder limits, deadline and work meters still apply.

## Listing counts

- Touches: `subjectListingSource(pool).read(partition, ids)` runs `listing-counts.sql` once, selecting `subject_id,
  public_collection_count` from `library.subject_listing` by primary key `(route, subject_id)` for the ids in that
  partition. An id without a row is absent. The [initial Book input](cost-analysis.md#initial-book-input) can instead
  read one through four exact routed keys with one row per input, including zero for a missing listing.
  Grow N and the number of Collections, fixing b.
- Bound: One statement per call: primary-key lookups of at most b rows, constant in N stored subjects and in the
  number of Collections. The document gains one integer field, `public_collection_count`, and no field per
  Collection.
- Growth check: [test/search/listing-source.test.ts](../../../test/search/listing-source.test.ts): “the production
  listing source reads counts in the subject's partition”.

## HTTP authorization

- Touches: Search adds one `subject:read` check on the Global Context per request.
- Bound: One `subject:read` check on the Global Context per request. Its rows, blocks and statements are the Access
  bound in [src/access/README.md, Cost](../../access/cost-contract.md#cost). Search adds no further authorization SQL and
  inherits Access's uncapped Global grant/denial and organization-membership neighbourhoods.
- Growth check: [test/access/growth-permission.test.ts](../../../test/access/growth-permission.test.ts): “Permission
  preparation stays within its bound as O grows”; [test/access/growth-evaluator.test.ts](../../../test/access/growth-evaluator.test.ts):
  “evaluator rows/statements are constant in G and blocks logarithmic at fixed K” and “evaluator rows/statements/blocks
  are at most linear in admitted K through cap1000 at fixed G”.

## Search planning and engine page

- Touches: Route validation, `text.ts`, `filter.ts`, `query.ts` and `subjects-search-v2` compile named clauses. The
  existing non-rating path sends one alias `_search/template` request per round, at most three per page. The Global
  rating path uses native phases A and B against one pinned physical generation, at most two requests per round.
  Existing index fields are `search_text`, `names.exact`, `names`, keyword type/statements and nested `facts`; the
  current sorts are `_score` then id (relevance), `name_sort` then id (name), id, or `public_collection_count`
  descending with missing as 0, then `name_sort` and id (collections). The Global rating sort is described above.
  `_source` selects partition/security revision; ordinary totals track to 10,000. Relation positive and negative
  overflow clauses are compiled as safe candidate supersets. A named outer clause keeps exact-value and marker-only
  matches in the same matched-query lineage. Grow N/P/d, fixing s, query and current hits.
- Bound: A filtered request adds one active-release lookup (pointer read; release cached by digest); no lookup
  without a filter. Admission is linear in expanded leaves (`ell <= 32`) times the returnable types' bases; the
  all-types facet union is computed once per release. `O(h)` hit mapping, at most 600 hit documents, and at most
  three searches for the existing non-rating path; a rating page has at most six native phase searches and 600
  returned raw hits, with the 200-hit budget shared across phases per round. Native sorting and counting remain
  match-dependent engine work. Valid text is <= 512 bytes/64 leaves/depth 4; filters <= 32 leaves/depth 4, OR <= 16,
  `IN` <= 64 (bounded scalar sizes). Parsing rejected raw input still depends on input length. Nested leaves touch
  candidate subjects' facts only. Text syntax errors remain typed 422 errors. Released relation qualifiers use
  [bounded same-statement native evidence](../character-person.md); undeclared qualifiers return 422
  `unsupported_query` at the qualifier property pointer. Descriptive qualifiers retain their existing meaning. Code
  facets cost what item facets cost, minus value-subject reads. `descriptions` and `languages` project from the
  subject the final check already holds (no read; per hit, work linear in that subject's labels and descriptions,
  each description cut to 200 grapheme clusters).
- Growth check: [test/search/filter-overflow.test.ts](../../../test/search/filter-overflow.test.ts): “overflow candidate
  queries retain true positive and negated matches beyond the sampled prefix” and “overflow candidate queries
  preserve boolean grouping and same-statement qualifiers”; [test/search/relation-qualifier-admission.test.ts](../../../test/search/relation-qualifier-admission.test.ts):
  “undeclared relation qualifiers are unsupported without reaching the engine” and “unqualified relation
  facets and descriptive qualifiers retain their semantics”; [test/search/service.test.ts](../../../test/search/service.test.ts):
  “each request makes at most three index requests and reads only the partitions of examined hits” for the existing
  non-rating path; rating phase runtime outcomes remain pending. [test/search/overflow-service.test.ts](../../../test/search/overflow-service.test.ts):
  “overflow service work stays bounded at stored degrees 128, 512 and 2048”.

## Search hit facts

- Touches: The hit subjects the final check already returned (no new read for them); the request's single
  active-release lookup, shared with filter admission; and item targets of the page's kept values: at most
  `s × P × 3` distinct ids (`s <= 100`, `P <= 4` requested properties, at most 1,200 ids). `discloseFacetValues`
  deduplicates by anchor, then chunks each home to at most 256 IDs. For home `p` with `u_p` targets, it makes
  `sum_p ceil(u_p/256)` source calls; homes run with concurrency <= 8 and chunks within each home are sequential.
  No target read when no kept
  value is an item.
- Bound: Rows and statements are constant in N and P (partition rows) at fixed s and property count. Each source
  read has the Source snapshot bound at fixed ids; blocks are logarithmic. A same-home 320-target label operation
  makes two source calls; 1,200 hit-property targets in one home make five when admitted by the product. Multi-home
  input uses the sum of per-home ceilings, not a ceiling over the total. Empty input makes no calls; a later source
  failure rejects the operation. Chunking creates neither a privacy/absence certificate nor a cross-chunk
  transaction. Per hit, one scan of its statements.
- Growth check: [test/search/growth-facets.test.ts](../../../test/search/growth-facets.test.ts): “Search hit facts stay
  within their bound as N grows” at scale units `[1, 4, 16]`. Native `next_doc_count+advance_count` is summed from the
  actual template-search profile; unrelated Recipe engine documents grow with N while the Book neighbourhood stays
  fixed; admitted, denied, empty and deep continuation share that capture, and neighbourhood history is grown on a
  separate axis.

## Facet counts

- Touches: existing aggregation machinery samples matching subjects and reads item value labels through the native
  source. Those label checks do not check every contributing subject or fact.
- Bound: the initial public Search wire omits all totals, including verified rating lower bounds. Omit unsafe engine
  totals and facet counts over unchecked populations. Existing sample/overflow lower-bound behavior describes
  partial implementation, not a privacy-safe aggregate; approximate/as_of and zero/row-length substitutes are not
  permitted. Future safe aggregates require separately admitted complete disclosure dependencies
  and query-level privacy acknowledgement. The adopted count-free discovery wire is owned by
  [Public facet discovery](../../../../../docs/capabilities/search/facets.md); it does not make this preview complete.
- Resource-language refinement reuses that wire: the page requests `schema:inLanguage` in its one aggregate facet
  page at size 10, then continues one property at a time within the existing 64-cursor window. Its option predicate
  omits only the selected resource-language facet; Search retains that selection and every authored Boolean
  language condition. The UI adds no per-result reads, counts, aggregate producer or disclosure path.
- Growth check: existing facet/overflow tests retain their scoped evidence. Native paused-indexer local/foreign
  reduction, NOT and order/count cases and three-scale engine/native captures remain required before safe aggregate
  claims; the shared matrix in [Filtered lists](../../../../../docs/capabilities/search/filtered-lists.md#shared-acceptance-matrix) owns outcomes.

## Disclosure and result projection

- Touches: current source/Collection, original and terminal eligibility and Access; complete fact/source/target/
  consent/fence dependencies; summary fields; query-level safety observation before execution and before disclosure.
- Bound: derive per admitted direct/prepared plan, charging duplicates, rejects, lookahead, rereads, all dependency
  points and backend work. Existing per-call Source caps remain. The current `checkHits` sampled-witness/drop/refill
  path is partial implementation; it cannot certify query exclusions/order or useful pages. Missing, changed,
  unsafe or pending privacy acknowledgement means preparation/readiness. No cached permission or mandatory whole
  raw-fact replay is required by the replacement contract.
- Growth check: actual native/API first/deep/sparse pages at three scales, current fact/source/grant revocation,
  paused indexer with NOT/order/counts, dependent foreign repair, current cursor reauthorization and all owner pools.
  Existing relation-witness tests remain scoped evidence, not proof of the new complete list contract.

## Cursor and continuation

- Touches: The adopted Search contract uses the shared AES-GCM list-cursor Search profile, binding route/operation,
  canonical request hash and viewer, and encrypting generation, Global rating context, phase and last consumed native
  tuple. Each page uses `search_after`; no OFFSET, preceding-page enumeration or database cursor. See [Confidential
  cursor and bounded name sort](requests.md#confidential-cursor-and-bounded-name-sort). The runtime adapter migration and
  encrypted-token outcome proof remain pending.
- Bound: Zero SQL or engine I/O in the cursor codec; at most 8 tuple keys, 2,560 UTF-8 bytes per key, 3,072
  aggregate string bytes, 3,584 serialized bytes and 4,864 token characters. Position encryption uses a fresh random
  salt, a 15-minute lifetime including anonymous viewers and a 60-second future allowance. Codec and tuple size are
  independent of page depth; page consumption is `O(h)`. No kernel `O(d*s)` read from the start. Only settled result positions advance; an unresolved interval requires retained preparation/readiness.
  Acceptable lookahead stays unconsumed.
- Growth check: [test/search/service.test.ts](../../../test/search/service.test.ts): “pages continue through signed tokens
  bound to the request and the principal” and “each request makes at most three index requests and reads only the
  partitions of examined hits” for the existing path. Encrypted-profile confidentiality and native phase cursor
  outcomes remain runtime proof requirements.

## Global rating phases

- Touches: Each page resolves one physical generation and brackets its native epoch context; each refill round sends
  at most two phase searches, including count-only work, then checks current figures in bounded source batches.
- Bound: At most 200 combined raw hits per round and 600 per three-round response; current-figure reads are batched
  by anchor partition, at most 256 figure IDs per source call. The initial public response omits totals, including
  verified `lower_bound` ratings. OpenSearch sort and count work is match-dependent;
  no SQL, latency or O(1) engine-work claim follows from these request bounds.
- Growth check: [test/search/growth-rating-query.test.ts](../../../test/search/growth-rating-query.test.ts): “native rating
  candidate delivery remains within shared phase quotas as the real indexed matching population grows”. The test is
  present; its runtime pass status is unverified here. It records whole-tree `next_doc_count+advance_count` at 64/512/4096
  without converting match-dependent engine sort/count into a constant bound. Its native phase request and returned-key
  quotas do not prove default worker/native vote composition, the current disclosed total, PIT/live top-N behavior, or
  constant engine postings, sort or latency work.

## Ordinary native hit receipt admission

- Touches: `query-payload.ts` admits the complete bounded ordinary hit page before `query.ts` returns candidates
  to current Source disclosure or continuation signing. Every root has an exact canonical physical index name,
  a positive safe generation matching the requested generation when supplied, and a unique UUID aligned with its
  final sort field. Invalid receipts throw `SearchUnavailableError`; the service returns `503 index_not_ready`
  without a page or cursor. Direct malformed `after` tuples reject before engine I/O.
- Ordering uses the actual native fields: relevance score descending then id ascending; name ascending then id;
  collections count descending (missing zero), name ascending then id; or id ascending. Keyword comparison uses
  unsigned UTF-8 bytes, with missing names last. Each adjacent tuple strictly increases and the first strictly
  advances beyond a supplied frontier. Normalized-name ties, null-name ties resolved by id, and empty pages remain
  valid. Rating phases and cursor encoding retain their separate existing contracts.
- Bound: One identity set and adjacent tuple comparisons over `k <= 200` existing hits, `O(k)` identities and work
  linear in returned tuple bytes. No extra engine, SQL or Source request, per-hit I/O, refill round or fetch limit.
  Native sorting/counting work remains match-dependent; admission does not establish whole-index privacy.
- Evidence: `test/search/keyset-receipts.test.ts` retains the direct duplicate-root rejection.
  `test/search/query.test.ts` executes native ordinary keysets and corrupts only clones of their actual receipts;
  `test/search/service.test.ts` proves rejection before current Source or signing, valid keysets/refills/empty pages,
  and fixed returned-hit bytes, calls and Source rows at 64/512/4096 unrelated roots and overwritten native versions.
  Requests, original replies, mutations and counters are recorded in check output. Controlled Source counters prove
  this admission boundary only; native permission, Source privacy, physical population and erasure remain separate.

## Bounded native name sort

The helper reads engine analysis limits and the `name_key` normalizer only when non-empty names need native
normalization. Empty or delete-only action lists keep the no-analysis path; batch limits still come from the engine and
the serialized request envelope.

- Touches: The helper deduplicates distinct nonnull raw names and sends bounded multi-value `_analyze` requests before
  bulk; hidden/deleted action names are not analyzed. Each subject keeps one bulk action and its anchor external version.
  Normalization failure prevents bulk and checkpoint advancement. The existing integration and batch contracts are
  covered by `test/search/bounded-sort-indexer.test.ts` (“default index relay and rebuild bound native sort values
  before visible writes and do not checkpoint failed normalization”) and `test/search/canonical-coverage.test.ts`
  (“source cap stays 256 and publication waits for every real source chunk and checkpoint outcome”); their pass
  status is unverified here.
- Bound: Each request is limited by the engine token ceiling divided by maximum concurrency and by a 64 KiB serialized
  request envelope; one individually oversized name remains whole in its own request. The helper permits at most 16
  concurrent analysis requests and validates each single token's position and offsets; it does not infer alignment
  from multi-text output or cap its action set at 256. Helper work is `O(distinct names and their serialized bytes)`
  with zero SQL. Any eventual source chunking is a separate batch-contract bound. Retain only a complete normalized
  key of at most 512 UTF-16 code units; larger results use null. Display and exact names stay unchanged, and read-side
  sorting remains match-dependent with missing-last plus unique id.
- Growth check: `test/search/bounded-sort-keys.test.ts` (“native normalization bounds complete name sort values on
  writes while preserving full names and stable null pagination”) exercises the native helper; its pass status is
  unverified here. Pinned-engine/runtime evidence for overlong normalization becoming null, ordinary 250-CJK names
  retaining their full key, and replay repairing existing values before bounded-read readiness remains separate and
  pending. Source/replay/default-worker/native API readiness requires its own integration/runtime evidence.

## Empty Search recovery

A confirmed-empty first page may offer at most three current public near-title queries from two native Suggest reads of at most eight candidates each; only phrase editing and removal of URL-owned type, kind, facet or range selections are offered, while opaque filters, scope, rating population, ordered languages and principal stay unchanged. Each suggestion keeps the admitted filter and scope, and freshness mismatch or unavailable native authority yields an explicit component state without a global fallback. The recovery envelope is capped at 16 KiB UTF-8 and eight action projections.

- Bound: At most two Suggest reads return eight candidate ids each. Every read retains Suggest's existing native index and source checks and the batched current summary authorization for its candidate ids; there is no per-result refetch or automatic refill. The component returns at most three alternatives and eight actions within a 16 KiB UTF-8 envelope.
- A caught-up Subject generation reports PostgreSQL observation time. An empty ordinary page and its scoped Suggest reads can therefore have different timestamps over the same frontier. Only these compound reads also compare the active physical publication, native incarnation, definition activation, reset revision, grouped heads and checkpoints, and pending heads from the same SQL statement as each freshness observation. The opaque digest stays in the request. Every Suggest page must match the parent's coverage and its own observed timestamp before contributing an alternative. Standalone Suggest and nonempty pages keep their normal freshness reader.

- An exhausted, empty first Discovery window can also compare its active allocation with the Subject publication
  used by Suggest. At the original freshness read, each caller independently proves zero lag for its own consumer.
  Its SQL snapshot binds both checkpoint vectors, common folded and pending heads, reset revision, writer fences,
  Subject publication and incarnation, Discovery allocation and capability, current release and any Book registration.
  Each of the three grouped streams has at most 64 shards. At most 4,096 pending homes replace folded heads.
  Discovery resolves the Subject alias and UUID, and each prefix checks that same generation and UUID in addition
  to its normal final alias and disclosure checks. Each caller keeps its actual observation time and deadline.
  An unavailable required witness or a moved frontier prevents alternatives. Real pending observations still require
  matching oldest-envelope timestamps. A Book window sampled before filtering raw hits keeps that original sample.
- `test/search/empty-recovery.test.ts` pins envelope limits and refusal rules. The mounted
  `test/search/empty-recovery-http.test.ts` exercises the count and keyword filters, a write between observations,
  the same pending envelope and an explicit opt-out.

## Suggest

Qualified suggestion dates in [suggestion-context.ts](../suggestion-context.ts) retain the narrower four-digit `YYYY`,
`YYYY-MM` and `YYYY-MM-DD` grammar, matching their authored year, month or day precision. Missing month/day components
stay absent. Signed or extended years and timestamps are rejected. After that bounded grammar check, the public
`@rezics/filter` `isCalendarDate` pure rule owns Gregorian validity, including leap centuries and year zero; the
broader `readCalendarDate` parser does not define this wire format.
Both date adapters do constant work on at most three privately parsed numeric components. Validation introduces
no source read, native call, cache or observation.

The request-only Realm and Collection prefix path uses the same operation and retained native prefix producer; its
predicate, readiness, caller and finite refill bounds are specified in [scoped suggestions](../scoped-suggestion.md).

`:suggest` consumes the existing `readListPresentationFacts(..., {workContext: true})` projection through one optional batch adapter over at most ten admitted Subject IDs. The adapter maps only its disclosed creator, same-statement qualifiers, labels, target identities, partial dates and boolean overflow; overflow has no destination because the producer publishes none.

Search calls that adapter once for the accepted page, then re-read the same bounded projection after ordinary summary completion and compare source identity, disclosure, release and projected context before returning. The producer retains its full-key seeks and bounded fan-out; Search adds no per-hit detail read. Global and already admitted scoped paths use the request's existing Access, actor, route key and deadline. Absent, not-applicable, empty, withheld and unavailable producer states remain explicit, and no concealed identity or cardinality reaches the shell. The page context envelope remains capped at 16 KiB serialized bytes.

GET validates 1–64 code points (at most 128 UTF-16 units) and a limit of 1–10, default 8.
The [unscoped ranking](../terminal-suggestion-window.ts) reads up to twice the limit from
`names.typeahead` and its 2/3-gram fields. Count two physical statistics reads around one
search, final UUID confirmation, alias and freshness checks, grouped disclosure and summary work.
An unstable physical cut can spend both statistics reads and the search before the
[retained PIT path](../public-suggestion.ts) starts its own capture and template query.

The terminal path reads population twice, with up to two identity batches over the same
`h ≤ 20` raw hits and at most `2h` original and terminal keys at FINAL. Include rejected hits.
For [a settled correction](../../semantic/docs/baseline-serving.md#a-fresh-title-search-after-a-correction)
budget five extra inputs for the opening evidence and fourteen per newer direct raw original.
The ranking cap bounds this by `5 + 14h ≤ 285` even on refusal. These keyed probes run inside the existing statements.
They add no engine retry, registration, writer work or retained state. A failed FINAL withholds
the page. [The count case](../../../test/search/current-text-coverage-native.test.ts) holds
the physical copy fixed and varies the opening snapshot and raw membership independently.

- Growth check: [test/search/service.test.ts](../../../test/search/service.test.ts): “typeahead suggests only subjects
  that pass the final check”; [test/search/disclosure.test.ts](../../../test/search/disclosure.test.ts): “partitions are
  read once each with bounded concurrency”; [test/semantic/growth-search-source.test.ts](../../../test/semantic/growth-search-source.test.ts):
  “Source snapshot stays within its bound as P grows” and “Source snapshot stays within its bound as a subject's
  history grows”.

## Search and facet counts across manifests

- Touches: `search` and `facets` each call `activeRelease`: one backward probe of `definition_activation_pkey` for
  route 0. The process cache is keyed by digest and stores the validated, frozen body, so a hit does not read
  `semantic.definition_release`. Admission uses the filter's type and that type's facets and bases. The all-types
  facet union is computed once per release object, not once per request. This shape sends one
  `subjects-search-v2` request and one `subjects-facets-v1` request; the immutable
  [subjects-search-v1 template](../../../db/search/templates/subjects-search-v1.json) remains available. Item values are
  read back through the source port. Freshness is one coalesced read per request. Grow M; fix the filter, facet list
  (at most 8), sample and hit neighbourhood. A changed digest reads the release body once, absorbed by the
  unmeasured warm-up.
- Bound: Rows, statements and engine requests are constant in M. Blocks follow the activation pointer and are
  logarithmic in activation history. Release-sized work happens once per digest per process.
- Growth check: [test/search/expansion.test.ts](../../../test/search/expansion.test.ts): “filtered search and facet
  counts stay within budget at 1, 10 and 100 vertical manifests”.

## Subject mapping across manifests

- Touches: [subjects.json](../../../db/search/indices/subjects.json) is a strict mapping with fixed fields (`type`,
  `statements`, nested `facts`, and one `relation_facet_overflow` keyword field). Indexing any vertical writes those
  shared fields. There is no mapping field per relation property; sampled values use the existing statement/fact
  fields. Activating manifests does not change the mapping. Mapping changes still use replay/reconcile/new-generation
  alias switch.
- Bound: Mapping field count is constant in M; relation sample contribution is at most 128 distinct values per
  declared relation property plus the one fixed marker field.
- Growth check: [test/search/expansion.test.ts](../../../test/search/expansion.test.ts): “indexing every vertical adds
  no mapping field”; [test/search/relation-overflow-mapping.test.ts](../../../test/search/relation-overflow-mapping.test.ts):
  “overflow markers are fixed keyword fields and declared relation values retain statement and qualifier matching”.

## Name-ordered Book shelves

For an unscoped mixed catalogue read, the [request](../discovery-request.ts) and
[retained filter](../book-keyword-pruning.ts) must both select exactly one positive Book type
and one direct keyword or genre value. Text, custom ordering, Realm and collection scopes,
Home populations and alternate kind-count predicates keep their normal candidate rules.

The existing bounded relation sample tracks both properties independently. Each can add one
internal term to `relation_facet_overflow` when the admitted raw selection is complete and every
selected item was disclosed under the same active release. A saturated window, missing proof,
unusable target or older copy without the term leaves that property conservative. The engine
keeps exact stored matches and every copy without that property's completeness term. Ordinary
current disclosure still decides every match.

The original opening and each resumed page charge one direct identity point before narrowing.
The check requires a visible singleton whose terminal is the selected ID. A narrowed execution
retains the property, ID and identity basis with its native window. Refills in the same page
share that proof. FINAL verifies the same basis after the ordinary Source check. Each point
reserves six dependency points and eight keys. A changed basis requires a fresh search.
An unpruned cursor stays unpruned. The query keeps the same PIT, ordering, continuation tuple
and raw window limits. The [native fixture](../../../test/search/book-keyword-pruning.test.ts)
covers missing markers, withdrawn and restored targets, distinct properties and ordered paging.

## Hit label choice

Search hits, item facts, facet values and suggestions use the same label choice.

- Touches: the labels, descriptions and `schema:inLanguage` fact of subjects the final check already holds.
- Bound: no read, statement or engine request added; per returned subject, work linear in R ranges (at most 8) times its labels and descriptions.
- Growth check: none; no read changes. `test/search/facet-counts.test.ts`: "facet value labels follow the reader's language chain" and `test/search/service.test.ts`: "typeahead labels follow the reader's language chain" prove the choice.
