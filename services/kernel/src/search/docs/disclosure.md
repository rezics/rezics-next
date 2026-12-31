# Current disclosure and query privacy

[Kernel Search](../README.md)

Check the **whole query**, including rows excluded by a negative condition. Recheck each surviving owner before disclosing a result.

## Indexed membership, current disclosure and convergence

[Filtered lists](../../../../../docs/capabilities/search/filtered-lists.md) owns the shared list contract. Search owns compilation,
preparation and freshness over existing OpenSearch/PostgreSQL machinery. Semantic supplies complete public facet
projections and disclosure dependencies; Commerce owns owner-local private plans; Performance sets numeric budgets.
State, labels, progress and holdings never enter public Search. Typed, parameterized SQL ranges and qualifiers
must conform to the shared pure matcher. Preserve same-statement qualifiers, datatypes, units and unknown under NOT.

`current-filter-plan.ts` exports the pure native hook `compileCurrentOwnerFilter(filter: FilterDocument):
CurrentOwnerFilterPlan`. `CurrentNativeLeaf` is `Readonly<{ kind: 'catalogue'; clause: FactClause }> |
Readonly<{ kind: 'owner'; leaf: OwnerLeaf }>`; the plan exposes `leaves: CurrentNativeLeaf[]`,
`indices: Map<string, number>`, `positive: Set<number>` and
`evaluate(values: readonly CurrentLeafMatch[]): RelationFacetMatch`. It shares the catalogue compiler's one
three-valued AND/OR/NOT interpreter. Both accept already admitted, saved-expanded filters, reject remaining saved
nodes and require one observation per deduplicated leaf. In addition to `true`, `false` and `not_proven`, only an
admitted [holder count](../../../../../docs/capabilities/search/conditions.md#conditions-and-resource-meaning) range with unit
`1` accepts the internal `absent_count` observation. A current projection without a value makes each signed
occurrence fail. An unresolved read still requires the ordinary readiness or restart handling.
Wrong cardinality, holes and unsupported evidence reject even with a true OR branch; unknown under NOT stays
`not_proven`. First occurrence orders leaves; `positive` records any occurrence under an even number of NOT nodes.

`currentOwnerClauseKey(leaf: CurrentNativeLeaf): string` tags catalogue and owner namespaces. Catalogue keys reuse
`currentClauseKey`; owner presence/state/label/session/holding keys retain every exact profile, state-set, lifecycle,
kind, status and ID pin, normalizing only the set-valued `state.in`. Existing `compileCurrentFilter`, its `FactClause`
leaves and keys stay compatible and reject every owner predicate before I/O. Neither compiler reads a Source,
SQL, an engine or raw private fields. Scalar owner evidence is not permission: native callers must bind viewer-self,
current source and identity, resolve and authorize every leaf before evaluation, and supply definitive false only
from complete native absence. Commerce owns native matchers; full scoped70/excluded/order/population observations
remain required. Compilation changes no HTTP grammar/admission, public Source scope, owner source/preparation
readiness, scope guard or execution budget, and implies no readiness.

Membership uses a complete, identified index observation for the admitted population/predicate, not a sample or
possible-witness hint. Ordinary catalogue edits become filterable within 60 seconds in healthy operation. More than
five minutes of actual source-to-searchable lag gives readiness. Engine refresh alone is not pipeline freshness.
Owner writes appear on the owner's next read. Privacy reductions, takedowns, consent/source revocation have no lag.

### Query-level privacy safety

Current disclosure covers membership, exclusion, order, fields, source metadata and cursor-visible information.
Check current source/Collection authority, original AND terminal eligibility, Access, consent, foreign targets and
tuple fences. An index revision, prepared result or completed identity epoch is never permission.

Ordinary Search and mixed Discovery re-evaluate stale text candidates against current native labels,
aliases and descriptions; suggestions re-evaluate prefixes against current native labels and aliases, using the
queried generation's analyzers. This supplements retained whole-query checks; facet aggregates retain their own
complete native proof. If mixed Discovery has no current Subject-text producer, it omits unverified Subject
candidates while continuing to serve independently current owner results.

Query-level privacy-reduction invalidation and acknowledgement is required **in addition to candidate checks**.
Local reductions invalidate public use in their authoritative transaction. Foreign source-fence, target, consent
and Collection reductions invalidate affected public use immediately. Acknowledgement covers actual refresh-visible
projection repair including dependent foreign repair. Observe required current safety state before execution and
revalidate before disclosure. A relevant blocking barrier, incomplete routing or a missing observation means
preparation. Unacknowledged or changed heads that Source did not classify as blocking are trusted stale: they
recover ordinary permitted pages after current native membership and field checks, and they never certify
exclusion, order or aggregates by themselves. Ordinary checkpoints, `securityRevision`, complete ordinary
generations, returned-ID checks and omitted counts cannot certify this seam.

Facet pages retain each exact native execution through value validation and cursor signing, then make one
final query-level safety decision for all siblings. An unclean final observation withholds the complete facet
response; engine exhaustion alone never upgrades source-backed sample totals to exact counts.

Withholding a harem tag must protect positive harem results and **NOT harem**: returned-row checks miss the subject
excluded by a stale tag. Affected paused-indexer negative/order/count queries stay preparing until acknowledgement
covers that relevant blocking reduction and all affected foreign repair. Unrelated permitted queries recover. This is a required abstract producer/consumer contract, not a
certificate store, safety-token ABI, new permission authority or global identity/home sweep. Capture, query, repair
and refresh-visible acknowledgement consume Source blocking as the relevant barrier (`query-privacy.ts`). Incomplete
routing or a nonempty blocking list prepares; trusted stale heads recover ordinary permitted pages after current
native checks. An admitted cursor, a positive kind witness and an exact aggregate stay distinct proofs; sampled hits
never certify totals. Omit unsafe engine totals/facet counts over unchecked populations; neither
approximate/as_of labels nor zero/row-length substitutes repair privacy.

### Book title selection

[Title grouping](../../../../../docs/capabilities/search/conditions.md#book-title-results) runs on disclosed
Subjects before useful-page selection. Read complete current Work links for at most 20 distinct
Editions per home per batch, with at most four batches in flight. Reuse an admitted Work from
the window or probe the original predicate once for the missing IDs, at most one per Edition.
Use the retained PIT without a seek or a locator change, or the same completed preparation's
output ordinals. For a scored literal, [probe each missing Work](../public-filter-literal-titles.sql) by
its unique Subject key under the same live reference and complete generation-one seal. A live seal
with no matching key leaves the Edition eligible. Missing custody withholds the page.
A probe cannot introduce a result or consume an ordinal. Check the Work's
current identity, disclosure and name, then recheck the supporting Subjects and links at close.
An unproven initial match leaves the Edition eligible. Lost authority during closure invalidates
the page. Count grouped Editions in raw progress and omit them from visible witnesses.

A short scored title turn can [retain a private prefix](../subject-page-progress.ts) on the same observation.
Only FINAL can commit it with a finished execution. Pin the request, active release, reader, viewer and
original public boundary. Keep ordered Subject IDs and the epoch and position of each supporting home.
Recheck the current links and names before saving, then compare those home cuts again when resuming
and at FINAL. A moved home must prove a complete bounded suffix containing only Subject page
publication progress. Any other change, including an unrelated edit in the same home, invalidates the page.
Reload the exact selected nominations under the fresh use and repeat live identity, viewer, text and
presentation checks. Clear the prefix on delivery. The normal literal expiry owner reclaims abandoned work.

## Owner snapshots and current text

Retained primary observations seed only the first read of each identity. Revalidation reads
through the same live Subject or Account owner; request-local snapshots cannot certify their own currentness.
Each catalogue kind gets its own initial reader so another kind cannot consume its initial observation.
Owner summaries are detached before nested hydration to detect replacement and in-place reductions alike.
The disclosed candidate map alone supplies page membership; attached indexed rows cannot revive refusals.
Final page selection, facet identities and kind witnesses share the surviving sequence, and unconsumed
lookahead cannot certify exhaustion or an exact aggregate. Public totals remain omitted. Native acceptance
extends the original query-privacy cell with hidden/taken-down useful pages, independent current Recipe
reads while Book predicates prepare, Collection public-to-private disclosure and ordinary relay recovery.
The worker observes both original tombstone handlers without replacing effects or stopping other services.

Construct one complete native disclosure application and pass it through both ordinary Subject and mixed
Search. `disclosure-application.ts` sequences owner admission, nested context hydration, exact owner revalidation,
concept preparation and final CURRENT disclosure through explicit capabilities. `discovery-hydration.ts` binds registry
owners and native readers; it does not decide the sequence. `disclosure/owner-current.ts` reads and compares owner
records through the supplied current reader, preserving the original request/reader/identity epoch. Missing final rows
withhold hits; changed rows restart the page. Owner batches remain 100 within a 200-candidate window, in input order.

`disclosure/admission.ts` owns pure text selection, concept selection and matching vocabulary; same-statement Boolean
rules stay in the existing pure current-leaf/filter planner. `disclosure/check.ts` consumes Source and release-observer
capabilities for bounded current and inverse witness checks. Character/Person context uses that checker and pure text
selection without importing hit hydration. `disclosure/current-text.ts` consumes an analysis capability, with one cache
per matcher; `current-text-adapter.ts` supplies the physical analyzer for isolated callers.
`createKernelRuntimeDefaults().searchDisclosure` binds the same complete application through `search/index.ts`;
`default-discovery.ts` passes it to candidate checks, owner hydration, concept preparation and final disclosure.
`operation-outcomes.ts` declares every native refusal class, including unavailable, coverage and owner restart, without
importing adapter implementations or evaluating foreign inheritance. Compatibility entries re-export those exact
constructors. Only `searchHttpExecute` and `http/operation-problems.ts` construct HTTP problems from native refusals.

Current-text concurrency stays 16. Projection precedes CURRENT final; useful-page continuations, receipts and
native/replay reservations retain their owners. Query privacy heads consume Semantic's public `PrivacyReductionHead`
and `PrivacyReductionObservation`.
canonical Search admits self only from a published mapped-self row supplied by revision-1 creation or bounded original recovery;
absent mappings use the existing preparation path. Four native HTTP cases pin executed-request recovery.

`disclosure/check.ts` rejects missing, hidden, redirected or security-revision-mismatched candidates and evaluates
current filter evidence in the existing partial implementation; hit data is projected from the current source snapshot. Suggestions
and item facet labels also use current source checks. This suppresses stale results while relay repair catches up,
subject to the pending real-source/composition proof in [Indexed membership, current disclosure and convergence](#indexed-membership-current-disclosure-and-convergence).
Match evidence is unavailable when an engine excerpt cannot be mapped uniquely to one current public title, alias or description value and language; locale fallback is never evidence. Positive named field probes retain the installed text query as the sole required clause and add no score. Engine excerpts are parsed on the server and only bounded safe text spans leave the service.
Names, descriptions and copied text retain source character offsets and languages, including `und`; locale/ICU
never rewrite evidence. `engine-analysis.ts` supplies generation `_analyze`, offsets and OpenSearch 3.x/`analysis-icu`
inventory. Malformed replies are `SearchUnavailableError` without bodies. Current analysis retains a literal 16-way bound.

Current text admits whole language/value pairs within 32 KiB with explicit coverage: names/descriptions
for terms/phrases, names for prefixes. Witnesses are true; absence requires complete coverage, otherwise `not_proven`.
Tokenless queries are false. The current-filter algebra preserves unknown through NOT/AND/OR; false decides AND,
true decides OR. Disclosure retains decided hits and flags unknown text. Search/suggest require readiness for unknown: it cannot disclose, certify empty/exhausted pages, counts/facets or advance continuations.
Omitted aliases supply no evidence.
current disclosure sends distinct current names/descriptions and parsed query leaves through OpenSearch's
multi-value Analyze API in 4 KiB analyzed-text batches; an admitted value larger than one batch stands alone.
Cumulative UTF-16 offsets are mapped back to each input and token positions restart per value, so phrases stay within
their original value. A 32 KiB current scan plus the 512-byte query limit needs at most nine requests per analyzer
per Subject; each response keeps the 4,096-token cap and concurrency stays 16.
the existing engine-analysis, current-text and disclosure-application tests are the minimal acceptance set
for multi-value grouping, local offsets and positions, duplicate/empty values, batching and the invocation cache; no
story is added because this interface change introduces no public state. Engine fixtures use OpenSearch's one-unit
offset gap between array values.
client declarations expose the same readonly text batches, positional token groups and batch limits;
native current-text coverage uses `analyzeInstalledMany` directly, retaining native source ownership and disclosure assertions.
`cjk_bigram_v2` and `name_prefix` omit empty terms: an empty returned token is unavailable, since accepting it
would let an empty prefix match every current name. This boundary rule does not reject empty normalized keys.
The native CJK case independently re-reads current source text before the writer catches up, checks that retired
aliases lose disclosure and evidence immediately, then checks the refreshed engine's search and suggestion results.

Projection runs inside the existing bounded candidate and current-source pass; it adds no per-hit search or history scan. Limits are 128 zero-score field probes per query, three 128-character fragments per field and hit, every current public title, alias and description within 32 KiB scanned per hit, 256 KiB of engine evidence per page and 128 KiB of serialized evidence per page. An exceeded input byte budget makes evidence unavailable. For flat fields, a fragment must identify one current source value and language before it can produce a reason. A different unique fragment can still supply evidence when another is ambiguous. Validate the complete fragment, then publish up to eight spans per reason and three distinct reasons per hit.
It does **not** establish immediate count privacy: general search totals and facet bucket counts can still include
stale source subjects despite current hit/value checks. The initial Search public response omits all totals,
including verified rating lower bounds. Unsafe engine totals and facet counts must be omitted under [Filtered lists](../../../../../docs/capabilities/search/filtered-lists.md), without approximate/as_of, zero or row-length fallback. The immediate suppression authority remains
[Deletion](../../../../../docs/capabilities/accounts/deletion.md), whose immediate suppression requirement remains authoritative. The existing
relation-facet lower-bound behavior does not resolve general totals or bucket counts.
