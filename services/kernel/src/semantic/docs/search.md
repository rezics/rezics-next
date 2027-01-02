# Search projection and facet preparation

[Kernel Semantic](../README.md)

[Kernel Search](../../search/README.md) owns the request and physical reader. Semantic owns [native Source capture](../public-filter-source-contract.md), projection and reduction.

## Search

[Filtered lists](../../../../../docs/capabilities/search/filtered-lists.md) is the shared authority for complete indexed observations,
current disclosure, direct/prepared admission, freshness, canonical list identity and cost. Semantic owns the
selected-fact projection and complete disclosure dependencies consumed by Search, including compact/expanded
conformance, datatype/unit normalization, same-statement qualifiers, ranks, adoption, suppression, retraction,
public consent and foreign target/source-tuple fences. Private Library facts remain owner-local PostgreSQL data.

Search compiles the one released grammar and owns preparation and source-to-searchable freshness. The pure shared
matcher (`current-filter-plan.ts` and `current-leaf.ts`) is the conformance reference. It is not a requirement to
replay all selected facts for every request. Typed parameterized range/qualifier index predicates may implement the
same semantics. Samples, witness hints and overflow markers do not establish complete negative coverage. Missing
essential coverage stays unknown under NOT and produces preparation/readiness until a complete admitted plan exists.

Search remains the sole predicate interpreter. Semantic supplies the selected native `Statement`, its
disclosure dependencies and a lossless `indexed` form when available; `indexed: null` remains unresolved evidence,
including under NOT. Collection members preparation uses the existing `FacetPopulationRequest` capture and verified
Source binding, so it shares the admitted predicate and population identity instead of defining another contract.

### Selective current native evidence

`readScopeLeafEvidence` reads a known live source and one admitted Search leaf. It prepares viewer Access before
source checkout, verifies the public floor on the same repeatable-read source observation, and emits only public
normalized statements with native candidate identities, recording revisions, releases and current Global ranks.
Its selection and normalization helpers are shared with `subjectSource`; it does not interpret filters. Internal
public evidence ignores ambient owner and moderator statement overlays.

Descriptive slots use exact native slot keys, at most 33 compact operations and at most 32 expanded selections.
Relation point leaves seek the canonical fact and candidate possible-pair ranges before current selection,
moderation, retraction, consent, provenance and target checks. Narrow partial indexes cover canonical writes and
existing data synchronously, including UUID-valued historical rows without a reliable relation flag. No sampled witness table or asynchronous visibility projection supplies absence.
Each bounded step consumes one possible witness, including rejected or duplicate keys, and continues strictly
after its native key. Compact relation progress uses the native fact record sequence; expanded witness progress
uses the actual UUID. Null and numeric zero remain distinct. Progress binds the source's own revision, security,
release and admitted leaf, never an unrelated partition position, remembered truth or a permission.

All six caller-reserved work axes include Access's actual producer receipts, pool and transaction operations,
source/home/slot points, native driver/body/provenance work, definition length guards, rejected data and foreign
observations. Explicit native plan bounds charge rows independently of returned rows. Driver payloads are guarded
before transfer and charged in UTF-8 bytes. A source checkout is released before any independent definition,
source-fence or target read; source authority is checked again afterwards. Exhausted reservations yield readiness,
while Access/deadline/dependency errors retain their typed unavailable behavior. A foreign work-mode producer
without a native work receipt refuses before IO rather than manufacturing an Actor or hiding its IO.

### Credited-name adapter

Credited-name observation is the work header plus `search_canonical_generation`, so paging stays stable
without expanding omitted creators; creator names and identity are bound by `nameRevision`, exact `current` witness
checks and whole-dependency `unchanged`, and an incomplete fourth page or name coverage keeps selection ready.

The installed port is `createCreditSearchSource` from `semantic/credit-search.ts`, a public Semantic entry outside
the barrel. Runtime defaults expose `createKernelCreditSearchSource` (re-exported by `server.ts`). Search composition
injects that producer into its rated Subject source; Semantic's `subjectSource` does not attach the Search port.
`page`, `current` and `unchanged` are the producer methods. It uses released `listWorkPlan` /
`workCreditProperties` outgoing credit properties, never a role roster or the three-entry work-context preview.
`receiveCreditSearch` and `receiveCreditSearchMatch` are the receiving entries; restart maps onto `changed`, so the
existing pipeline publishes preparing, incomplete, changed or complete. Hidden or concealed credits and creators are
omitted, not counted as incomplete. Identity `absent` follows the public redirect chain; pending identity is
preparing; any other unavailable identity (moved, bootstrap or missing owner) is unavailable, because a redirect
chain never stands in for unknown identity.
An empty raw credit selection carries the exact work and owner epoch. Revalidation checks the current work and
one selected key in a single snapshot. Selections containing any raw credit retain the catalogue dependency cut.

CreditSearchSource is a public Search contract; the native producer is a public Semantic entry composed
by `createKernelCreditSearchSource`, not the Semantic barrel, `subjectSource` or `createRatedSubjectSource`, so it
stays outside the existing value-import cycle. Landing tests keep the existing native adapter, fourth-page,
preparation and growth assertions and pin that composition; Search-owned writer, facet, source attachment and
native user-case proof stay with the receiving Person Search outcome.

Modules: `credit-search-cut.ts` holds the installed ceilings, observation, cursor and digests;
`credit-search-selection.ts` holds the work cut, selected-credit seeks, release plan, parsing and native disclosure;
`credit-search-creators.ts` holds public labels/aliases and identity terminals.

The page cursor is the last selected row returned, so the next strict seek resumes after it. The lookahead row only
proves another page exists; a cursor on it would skip that credit.

#### Cost: credited-name page

- Touches: one work cut, one selected-credit seek of at most 33 rows on `search_selected`, native fences for the 32
  returned rows, then for at most 32 targets one creator subject read, one name read of at most 33 rows and identity
  mappings in batches of 100.
- Bound: 32 credits and 16 names per creator before expansion; 256 bytes per name; 64 KiB per page; 128 KiB per
  document; four pages. An unfinished fourth page returns incomplete without a fifth read.
- Growth check: `test/semantic/growth-credit-search.test.ts` measures page, current and unchanged at 256/1024/4096 while
  unrelated subjects grow in another partition.

#### Cost: credited-name current

- Touches: one work cut, one exact statement seek of at most two rows, one fence check, then one creator with its
  names and identity mapping.
- Bound: constant per witness; a stale observation or missing statement returns before any name read.
- Growth check: the growth test validates the matched witness at each scale.

#### Cost: credited-name unchanged

- Touches: two work cuts, one selected-credit seek of at most 129 rows, fences for the four-page window, and creator
  names and identity for at most 128 creators.
- Bound: at most 128 creators with 33 name rows each, independent of catalogue size; the observation is checked
  before and after the reads.
- Growth check: the growth test checks unchanged at each scale.

Selection coverage requires the complete selected slot in this observation. Partial selections and witness
revalidation do not prove negatives. Empty-pair coverage requires both complete canonical possible-witness ranges
to be empty from the beginning for every requested pair in this observation. Historical witnesses rejected by
current authority, continuation range end and matcher misses never prove empty pairs; they remain unknown even
when quiescent. Final witness reads repeat native selection and all applicable public checks. Broader relation
range plans and composed-release work adapters remain typed unavailable until their native bounded ports exist.

### Complete facet population preparation

`createFacetPopulationSource(config)` in `facet-population.ts`, additively exported by `semantic/index.ts`,
implements the separate closed [population contract](../facet-population-contract.ts). Each call joins the
canonical retained consumer through `PublicFilterSourceBinding.join`; `population` must equal that native
immutable read definition. A fingerprint detects retained-input mutation but supplies no authority.
The three existing Source readers remain unchanged. The agreed binding/key-page modules currently contain
visibly provisional fail-unavailable adapters; native availability and acceptance require their real producers.

Preparation seeks one native home at a time, retaining its first key-page position and a finite final
key-page position. It drains every ordinary outbox event between those positions, including creation behind
the key frontier. Event subjects are only locators: an exact native subject point establishes the anchor.
Event sequence/count gaps and epoch changes invalidate the build. Empty homes advance only on native complete
key pages. Missing, moved or identity-pending homes preserve readiness rather than completing empty.
Later ordinary changes belong to replacement preparation; the captured window never grows while draining.

Opaque UUID frontiers retain one bounded page and scalar phase/cursor state. A unique predecessor CAS retains
the winning next page atomically; retry reads that page and charges its subjects. No population or home vector
is encoded into the cursor. Native consumer/Source currentness is revalidated before every step, including seal.
Completion certifies finite population enumeration only. Search must exhaust each subject's full projection,
perform its current matcher/disclosure work and publish through its own retained consumer; no permissions,
public values, ordinary purge completion or receiving acknowledgement are supplied here.

### Projection safety and freshness obligations

Semantic must supply complete facet projections and disclosure dependencies. Query-level privacy-reduction
invalidation/acknowledgement is required in addition to candidate original/terminal and Access checks. Local
reductions invalidate public use in the authoritative transaction. Foreign source-fence, target, consent and
Collection reductions invalidate affected public use immediately. The consumer acknowledgement must cover actual
refresh-visible repair, including dependent foreign repair. Observe the required current safety state before
execution and revalidate before disclosure; missing, pending, unsafe or changed state means preparation/readiness.
A local security revision or ordinary relay checkpoint cannot certify query privacy.

A withheld harem tag must not influence membership, NOT harem exclusion, order, fields, source metadata, counts or
cursor-visible information. Checking returned subjects alone misses excluded subjects. Omitting counts is also
insufficient. Complete ordinary generations and published identity epochs are never grants or acknowledgement of
pending privacy repair. This is an abstract producer/consumer seam, not a new safety-token ABI, certificate store,
global home sweep or permission authority; current ports do not yet establish it.

Ordinary catalogue edits become filterable within 60 seconds in healthy operation; actual source-to-searchable
lag over five minutes yields readiness. Engine refresh alone is not pipeline freshness. Privacy reductions have no
lag allowance. Owner writes appear on the owner's next read. Semantic supplies the source-side events/dependencies;
Search owns complete searchable visibility and preparation. Unsafe totals/facet counts over unchecked populations
must be omitted without approximate/as_of, zero or row-length substitutes.

### Native privacy-reduction log cost

- Touches: wired subject, candidate, selection, consent, source-tuple and Collection reductions lock one authoritative
  home head and append one immutable log row in the same command transaction.
- Bound: append input is at most 1,000 total affected identities and impacts; each home page examines at most its
  requested 1–1,000 log rows, including gaps as unknown rather than empty.
- Growth check: `test/semantic/privacy-reduction-log.test.ts` covers monotonic per-home history and all 4,096 native
  homes. [Privacy log pagination](../../../test/semantic/growth-privacy-reduction-page.test.ts) varies history
  in one home. Seek the numeric `(partition_no, position)` key before converting position to text. For page
  size k this takes constant statements, O(k + 1) rows and O(log N + k) index and heap blocks excluding
  out-of-line payloads. Returned bytes include the affected identities and impacts. A real gap still blocks
  disclosure. The log does not establish population cut or original projection readiness.

### List and Zone acceptance

Selective evidence covers the addressed native facts. A list still requires a population and a bounded
execution plan. Preserve independent slot, graph, history and command bounds. For [Zones](../../../../../docs/capabilities/zones/README.md)
exercise membership, actual pages and default composition, withholding, purge, account cleanup and scheduled
work. Require two release pins, the shared Search runtime, current grant, source and fact revocation,
canonical cross-page order, native cursor restart, session and cache behavior, API personas and growth.
The shared common-page limit is 16 reads and 128 total output slots.

## Native Source composition

Source query metering uses the existing database query-accounting scope with the original Pool and client methods.
It charges SQL strings and PostgreSQL query configurations without replacing pg callbacks or Reylo decoders. Restoring
a checked-out client's query method cannot leave a promise-only wrapper on the pooled connection. Source availability
failures retain their dependency reason during public-output acceptance; only a resolved definition change is `changed`.
Bounded Source binding and immutable release queries execute the declared SQL through Reylo's Standard Query
encoder and text decoder. Runtime catalog freshness probes and source comments cannot add undeclared statements to
an accepted native work plan. Unknown SQL, including additions to transaction controls, remains refused.
Native receiving fixtures finish all 4,096 homes through the existing bounded preparation continuation and retain
the original bootstrap; their full-domain timeout covers those native steps. Unexpected SQL errors propagate.
The shelf deletion race fixture takes internal action metadata from Access's public catalogue; its account deletion
authority and native race assertions are unchanged. Every command pool receives the trusted receipt-key configuration
before constructing its command entry points.
The bulk no-effect fixture queries the encoded receipt key for the same account principal, command kind and
idempotency key submitted to the command. Its original no-effect and authorized replay assertions remain unchanged.
Source-funded Core commands open one serializable transaction inside Core's cleanup scope. Binding the live query
surface requires no preceding transaction; a second BEGIN would conflict with the native ledger's retained COMMIT
and ROLLBACK funding. The existing public-output capture and deferred-COMMIT rollback assertions retain this contract.

Public-filter Collection reduction exposes `adapters/collection-reduction.ts` contract statement declarations
without command-work implementation. Native reduction executes that exact SQL/bind plan; Library composes complete
retention cost without loading execution. Publication, currentness and terminal fences stay authoritative.

Semantic composition installs one constructed public-filter Source binding application for Source creation,
binding, bootstrap and retained repair. Semantic keeps native SQL and custody execution; Search supplies capture
planning, consumer/generation custody, state encoding and repair allowance through `search/composition.ts`; Access
supplies Account repair/enrollment, authorization and deadline classification through the composition port. The
runtime defaults compose this application before Search runtime factories are used. Existing pool, route key, Access,
request deadline, transaction, reached-child work and publication writer ownership flow through unchanged.

Public-filter projection resolves missing base-release rows through the immutable release owner, matching
Source binding's support for persisted composite releases. Selected-statement digests are deduplicated within the
bounded page and resolved in its release snapshot; malformed stored base bodies remain unresolved. Caller release
bodies, current extension heads and process startup never substitute for stored meaning or privacy coverage.
Queried reduction starts use the native population reader. Final reads recover the original start from the exact
execution through Source binding, charge that join and retain every population/current-owner check. A diagnostic
status is not a start. Search must retain the execution's complete `consumer_window` before final observation;
Suggestions' `appendExecution` own-row list alone does not supply that authority.

Retained Source repair receipts batch up to `min(inputLimit, 128)` contiguous empty Semantic/Account homes
and empty creation windows. Each immutable step stores the exact scanned-prefix digest; creation batches additionally
retain compact per-home window tuples so settlement can revalidate the acknowledged home without replaying the whole
batch. Search fixes repair `inputLimit` at 64 and reserves its existing meter for independent producer and replay
reads. Initial retained preparation receives Search's live remaining input allowance after a 128-input reserve,
then batches up to 16 contiguous Account homes using a conservative 96-fixed-input estimate plus compiler-key
closure. It may return preparing without advancing a home when none fits. Every home is still enrolled, adopted,
and cursor-advanced independently; contention resumes the original bootstrap without treating a home as empty.
Retained preparation retries reuse the immutable definition already loaded from the retained cut and keep cursor
reads bounded per call rather than multiplying them for every home. The first raw subject, Account or outbox event
still becomes ordinary repair owner work, and terminal proof remains separate. When a batch finds an open
window after a closed prefix, its first event resumes at the captured window home. The retained batch start
stays part of the verified predecessor, and the next scan starts after the drained home.
Bound Subject publication also batches creation windows containing only unrelated events. Its proof re-reads
every position, sequence, group count and owner epoch through the retained per-home cut within the original
allowance. A gap, oversized window or Subject event keeps that home in ordinary repair.
The publication ACK step may fill its existing bounded page across adjacent verified compact ranges.
After the terminal root and full ACK, the native population read accepts the pinned maintenance execution's
original bootstrap start. It checks that exact retained start, execution and seal before running the same
current pending, fence and receiver summary checks used for public population reads.

## Selected Events

[Event authoring](../../../../../packages/definitions/docs/events.md) defines the released clock and
relation vocabulary. Ordinary Subject indexing retains the native time, precision, calendar and
uncertainty for `wdt:P585`, `schema:startDate` and `schema:endDate`. Uncertain native dates remain
unproven for generic exact-date facets. The story clock travels as qualifiers of one
`rezics:storyWork` assertion. Search owns calendar interval comparison, narrative progress and ordering.

[readSelectedEvents](../selected-events.ts) accepts an authorized Search request with at most 16 unique
holder IDs. A zero-ID opening resolves the same release and Context authority as a populated call.
Search must compare that digest across pages and verify the returned event again before disclosure.
Global and local selections can differ in dates as well as relationships. A local relation needs a
visible Context and a non-deprecated item term in its active extension with an Event domain.
Generic Global Search gains no additional property from that local choice.

The reader observes each holder through ordinary Summary access. It waits for the required link
checkpoints, then uses [current card fields](../selected-card-fields.ts) on the holder snapshot.
Compact and expanded values share the effective adoption, source-fence and statement visibility
rules. A Context can replace, inherit, reject or suppress. A parent slot with a concealed selection
cannot become an undated occurrence. Deprecated alternatives remain available through editorial
reads. Foreign targets, item qualifiers and cited Subjects need their own current Summary decisions.
Concealing an item qualifier suppresses the assertion. Concealing an item source suppresses
its entire citation group, including a URL that could disclose that source. Access to a
related Event still requires Search to check that Event’s own disclosure progress.

One field admits 128 active values plus an extra locator to detect overflow. Each native chunk
admits at most 1,024 relation candidates, 512 related identities and 2 MiB of selected values.
A large aggregate can split into smaller holder groups under the original deadline, with at most
nine attempts, 2,048 distinct targets and 8 MiB across a call. An overfull field, unproven range
or changed authority produces no partial match. Release comparison keeps its 32-value field limit.
The [native fixture](../../../test/semantic/selected-events.test.ts) uses ordinary creation, Context
publication and adoption, then hides a work used both as a story parent and as a cited source.
