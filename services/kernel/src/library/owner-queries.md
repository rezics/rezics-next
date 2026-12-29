# Private filters, search and bulk operations

[Library](README.md)

Choose the owner-authorized scope before filtering. Preserve the admitted query and its evidence through preview, confirmation and recovery.

## Default owner-query composition

The kernel passes its registered Search service, real Access, pool, clock and trusted route key through the
Collection and Continue factories. `builtin-runtime-query.ts` opens the actual native Collection Source with a
Core-minted read time and one transferred direct-owner reservation. Everything, state and Liked members consume
that Source's canonical prefixes and current membership; reaction-only Liked uses the Content source version,
independently of Library's fact head. Empty native Everything/Liked and Continue unions remain pure logical reads.
Raw metadata and retained scope identity discovery never execute a built-in members query recursively.
Each built-in descriptor, directory listing, proof of an empty member page, and source version observation uses one
bounded repeatable-read snapshot with its original deadline. The retained original-input primitive keeps its
no-deadline contract.

Admitted built-in filters use `createSearchScopeForService`, native id/source order, `sourcePrefix` and current
`evaluate` on that same service. Search's additive `work(result)` returns the actual preparation/evaluation receipt
without changing its existing opaque result shapes. The read-only option requires an already published scope and
never retains a definition, prepares a scope or saves evaluation progress. All refill, negative, lookahead and final-disclosure work shares
one reservation. Final reads mint a fresh native time and compare source, identity and exact source-version fences.
Continue seeks originals with active pinned entry roles or active sessions. The owner writer updates that
support with the original's activity. An unresolved role is pending until the release worker settles it.
Private Everything also carries both possible activity keys for each non-self reference in its published
generation. This covers a more recent inactive alias or terminal when another original supplies eligibility.
Each index seeks the rest of an exact timestamp by ascending ID and then earlier timestamps. Merge only
through the first saturated range. Repeated references at that pair are skipped together on the next seek.
For each terminal, seek distinct stored originals using the generation key, probe actual current membership
and fold only disclosed facts under the existing state and session precedence. A candidate must match the
resulting activity exactly. An incomplete group cannot prove absence. See [Continue costs](cost-progress.md#signed-continue).
GET creates no persistent source header or grant, touch, receipt or work intent.

Continue HTTP SQL observation attaches once to each physical client on the Pool's `connect` event and captures its current
query implementation. Preserve real Pool/client identities and method replacement: native work accounting wraps
`connect` and `query` in place. A forwarding proxy that dispatches through the mutable target method recursively
reenters the installed wrapper. The focused HTTP suite checks the process lifetime RSS peak against 1.5 GB.

Continue owner snapshots use a local deadline-bound checkout and query client for the same repeatable-read
owner proof and result. The original deadline covers checkout, `BEGIN`, every statement, `COMMIT` and cleanup; a late
checkout starts no SQL, and unresolved or uncertain native I/O discards its client without queuing rollback behind it.
Snapshot failures retain their original error, and owner connections are released before native Source or other foreign
preparation begins.

The existing Continue GET also accepts optional `view=BASIC|FULL`. An omitted view and `BASIC` preserve the original
closed response exactly. `FULL` adds nullable `subject` using the native `SubjectSummarySchema`; `continue-query.ts`
calls the existing `readSubjectSummaries` once with only the shown canonical IDs (at most 100), the request Actor,
current Access binding, deadline, trusted route key and `Accept-Language` ranges. The summary reader retains its
per-partition anchored batches and 256-ID ceiling. Unknown or currently withheld summaries remain `null`. The existing
final owner, complete Source, disclosure and version comparisons run after this batch; a changed source returns the
existing unavailable response without delivering either the page or its headers. Successful BASIC pages keep
their existing shape and order. A bounded scan still seeking lookahead can return a
[private preparation position](../../../../docs/capabilities/library/continue.md) after comparing the same source fences.

For revision-zero private Everything, the owner's current shelf count can admit an ID-ordered direct read of up
to two requested pages of explicit Entries. Indexed probes must establish that Entries cover the whole
population. Each original must map to itself and the bounded Entry seeks must reach EOF at the admitted count.
The reader can apply one released statement range using Semantic's complete public selection and the shared Search
matcher. The signed continuation binds the owner fact version, partition epoch and evidence for the complete
population, including exclusions. FULL presentation and viewer overlays retain their final currentness checks.
The shared owner directory retains annotations and reviewed observations under the unpinned entry family after
a state clear. Its worker repairs earlier personal rows and deleted-label child ranges in pages of 100 under the
fact writer lock. When the only physical assignments belong to deleted parents, a completed directory with no
pending parent repair and no support can establish an empty Everything in the same owner snapshot.

Outside the entry-only plan, a nonempty logical Everything needs its published canonical generation and
complete original groups. The [canonical Source](builtins.md#required-built-ins-and-personal-space) owns that publication.
The [reservation contract](members-preparation-contract.md#local-api-and-authority) still requires an active
curated header. A read-only Search preparation uses the published scope and the admitted query and release.

For an admitted catalogue-plus-owner request, Search passes its retained filter, public binding, queried observation and execution to Library's native owner reader;
Library revalidates that execution and its privacy-reduction closure. Owner-only and mixed predicates use the
same captured Library Source and same caller reservation for native identity, preparation, candidate work and
final disclosure. A catalogue-source owner filter without that actual Search query remains unavailable; a
Library capture never substitutes for the public Catalogue population. Missing readiness or insufficient
complete work still cannot become a successful partial page. No synthetic actor, private Boolean evaluator,
replacement index, global identity sweep or shared custody completion is supplied here.
Check native user cases with the current source both available and unavailable.

Search obtains owner fact locators and the owner-fact fence through installed Library native ports backed by the
public `owner-filter-native-closure.ts` and `owner-filter-native-binding.ts` entries. Library owns the fact SQL,
fence query and locator mapping; Search charges each bounded read to the existing member-work reservation before
dispatch. Search does not import Library owner SQL or reimplement its native fact mapping.

## Scoped Subject search

[Owner search](../../../../docs/capabilities/library/owner-search.md) requires `subject.search` with a Library or
Collection scope alongside catalogue, owner and text conditions. Follow the [shared grammar](../../../../docs/capabilities/search/conditions.md).
Verify logical owner authorization, exactly one Library scope, Everything basis reuse, indexed text,
ranking, Source privacy and identity. Successfully resolving a Collection filter alone does not establish
support for native owner text search.

## Required filtering, actions and cross-owner dependencies

Evaluate complete identified catalogue or private owner observations. Admit filter, source and order together:
bounded direct plan, otherwise bounded prepared indexed results, otherwise `422` before enumeration. Pages are filled
or final, or preparing, never chains of successful empty pages. Use per-plan derived row/statement/buffer/byte
allowances including label parents, native authority and preparation; no universal candidate multiplier or 256-key
cap. Preserve shared grammar and pure matcher semantics, same-statement qualifiers, units and unknown under NOT.
Owner-only NOT state includes no entry; missing catalogue evidence never proves a property. Current disclosure covers
membership, exclusions, order and fields, including NOT; an index revision grants nothing. Healthy catalogue freshness
is <=60 seconds; >5 minutes behind returns readiness. Privacy reduction is immediate and owner reads see own writes.
Private facts never enter public indexes; unchecked public totals/facets are forbidden.

Follow a readable unlisted Collection through the same abstraction. ItemList export preserves permitted curated
occurrence notes/order/multiplicity and emits unique dynamic subjects without private facts. Mount through Semantic's
Collection source contract. Bulk preview/execution bind the same admitted filtered/selected population, reject stale
selection, prevent replay effects and retain inspectable partial failures. Existing stub factories satisfy none of these
runtime obligations; no new bulk/export ABI is defined here.

Use the [native persona contract](../../../../docs/capabilities/library/continue.md#native-authorization-boundary): no valid
suspended bearer exists. Suspension advances the authentication floor/fences before Auth revokes sessions. The actual
pre-suspension token receives `401`, JSON `invalid_credentials`, and
`WWW-Authenticate: Bearer error="invalid_token"`. Correct-password sign-in receives `403 ACCOUNT_SUSPENDED` with no
session. Kernel's defensive `403` is not a fixture scenario; never invent SQL/token personas. Preserve missing,
invalid and revoked `401`, scope `403` with `insufficient_scope` challenge, and unknown/private concealment.
Invalid credentials never downgrade to anonymous on public/unlisted reads.

Capability acceptance uses the same scenarios across curated, Everything, state, public/unlisted/private and
mounted Zone sources, varying definitions and fixtures. Include membership, bulk, ItemList export, unlisted follow,
mount, lifecycle and actual cost, not membership alone. Real filters are harem-tagged light novels, books strictly
over 1,000,000 words (equality/absent counts excluded), both together, sparse matches and withheld harem under positive
and NOT predicates. Validate the combined native and cross-surface journey separately.

## Producer responsibilities

- **Semantic/Definitions:** immutable accepted pins and state-set meaning, current original/terminal disclosure,
  canonical mapping and source-scoped concurrent identity currentness, complete catalogue projections, and Zone composition
through the Collection source.
- **Search and performance:** shared admission/preparation/freshness, per-plan measured allowances and public-safe
  disclosure dependencies; Commerce supplies owner-local indexed plans. Catalogue owns harem/light-novel concepts,
  word-count properties, mappings and fixture configuration, including manual platform filtering.
- **Content:** current owner-scoped SUBJECT like/love reaction index/read adapter, not a Library reaction mirror.
- **Accounts and shared store owners:** the terminal coordinator, account read/write fence, actual participant
  acknowledgements, minimal completion outside DBOS history, and exact receipt/outbox/work payload minimization.
  Library and financial Commerce are separate participants; payment retention stays with financial Commerce.
- **Web:** shared members rendering, preparation/restart UI, Collection navigation and bounded Continue consumption.

## Bulk library operations

One private durable operation prepares the admitted explicit or filtered selection, enumerates it, captures exact
native intentions, seals a complete preview, awaits explicit confirmation and executes independently receipted
targets from the same immutable `bulk_target` manifest. This covers curated and built-in/state sources and permitted
mounted use through shared Source/filter admission. Browser layout and page contents/cursors cannot redefine all
matches; admitted source/filter/order and accepted profile meanings remain bound. See the owning
[native bulk contract](bulk-contract.md).

Filtered selection now captures through the installed Collection descriptor and Members readers before creating a
preview. The source ID/revision/membership/exposure, viewer authority, exact canonical filter/order and complete
selected population digest bind the captured result. A changed source during capture refuses the preview; later
entry or occurrence changes yield their individual stale outcomes, while accepted effects remain. Confirmation
never re-queries the selection or promises rollback across independent effects, and no cross-home confirmation cut
is claimed.

The native review identity and manifest are independent of result-page cursors: the Web phone and desktop flows can
show different bounded pages without changing the confirmed population. A target written on a remote Collection home
keeps its original target-home command receipt. The source worker then verifies that receipt against the stored
operation, target and receipt locator before acknowledging the supplied result under the source operation lock.
Unknown dispatches stay `reconciling`; a retry keeps the same target key and operands. Cancellation checks pending
remote receipts before closing the remaining manifest, preserving a result that committed before the checkpoint.
Outcome reads remain owner-authorized and page at most 20 rows (`limit + 1` for continuation); a state-filtered result
group uses its own indexed page and does not narrow the operation.

Cost includes the full target population: each reached row pays its current target authority and native-writer bounds,
including unchanged, conflicting, refused and failed outcomes. A remote target adds one target-home dispatch/receipt
and one source-home acknowledgement; recovery adds the bounded operation/manifest lookup and exact target-home
receipt read before that acknowledgement. Each worker page examines at most 100 manifest rows. Every result group
page performs the existing indexed `limit + 1` seek for at most 20 returned rows, and each terminal cleanup command
examines/deletes at most 100 manifest rows before checking whether the root can be removed. No second target manifest
or effect ledger is created. The existing `bulk_effect` table is not populated: Accounts' terminal erasure contract
still lacks an account-home locator and late-disposition fence for target-home effects, so no remote receipt
minimization or full account-erasure acknowledgement is claimed by this journey.

`collection-bulk-capture.ts` follows every Members continuation, up to 100 pages and 10,000 candidate rows; it
refuses the 1,001st unique Subject, while occurrence actions independently refuse the 1,001st captured target row.
Requests are limited to 64 KiB and each operation stores at most 1,000 effects. Pending Members pages stay
`202 {preparing:true}` and unavailable source authority stays `503 dependency_unavailable`; neither becomes a
successful empty selection. The API now accepts query capture for status, Collection add, occurrence removal and
Library removal through the existing common operation and action writers. Whole-caller native acceptance and
physical cost measurements remain integration obligations.

Bulk add atomically skips active subject presence and appends at most one occurrence per missing subject; ordinary
intentional duplicates and existing capacity/respacing remain. Subject-based removal captures every matching real
occurrence before seal and removes only those lifecycle-bound IDs; later additions survive. Entry removal uses
exact incarnation/revision and deletes only the entry. Progress sessions/history, copies, follows and Collection
members remain; confirmation names that scope. Full erasure is a separate explicit action.

Preview and outcomes are private and currently disclosure-safe; public candidate totals are not preview counts.
Incomplete/unknown is never zero, and no terminal summary is valid while selection or outcomes remain unresolved.
Current source/mount, original AND terminal disclosure, foreign authority and account lifecycle remain independent
of retained freshness evidence. Reads/attempts/replays use current gates/scopes/permissions and the authentic durable
initiator; authorization precedes receipt access and exact replay precedes fresh profile validation. Cancellation
and expiry stop new dispatch, reconcile exact receipts and retain prior effects. Missing native producers, absolute
24-hour execution/48-hour results, byte admission and bounded shared/native cleanup are detailed in the contract.

### Type filter identity

Shelf facets return `{types: [{type: fullCURIE, count}], next}` and shelf list/summary requests accept
`type=fullCURIE`. Web retains the exact CURIE/IRI in its URL and saved per-type preference; no extra resolution request
or public UUID key is needed. Unknown, foreign-account or stale values return `400 invalid_argument`, so web drops the
filter and rereads. A retained known value with zero entries remains valid: the list is empty and shown counts are zero.
Read lookup never allocates an identity.

Exact ASCII source values have no per-identifier character or byte cap. The release-wide size bound is not a type limit.
Full values live in unindexed private dictionary storage in the owner's partition. SQL predicates, counters and opaque
cursor bindings use a stable account-scoped UUID `typeId` resolved by exact equality. This internal identity is immutable,
one-to-one and never reused, including after its count becomes zero; it grants no authority and is never a public filter.
Digest hits require full-value equality; collisions use bounded exact chunk-trie edges, never digest aliases or an
unbounded collision scan. Facets seek by that private UUID and return every byte of each emitted CURIE, within both row
and response-byte budgets. See [the shelf contract](shelf-contract.md) for the resolver, continuation and erasure plan.
