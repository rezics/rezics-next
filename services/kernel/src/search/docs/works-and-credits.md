# Work context, editions and credited names

[Kernel Search](../README.md)

Keep the selected work, its qualified appearances and the precise name that matched the query. [Release groups](../release-search.md) own the separate grouped representation.

## Editions of one Work

Use a live `discovery-v1` request with descriptions and no explicit property list. Intersect
`bf:Instance` and one forward `schema:exampleOfWork` ID. Add optional text, language code,
publisher ID, distribution format ID and an inclusive year range on `schema:datePublished`
with equal numeric bounds. The [released filter](../../../../../packages/definitions/test/book-recipe-facets.test.ts)
already admits `wdt:P437` through the shared relation. Enumerate only language and the two
item fields as choices. Keep the Work predicate, reader and both Search grants on every page.

On this [selection](../../../../../packages/filter/src/search-card-properties.ts), the
[current list reader](../../semantic/docs/lists.md) supplies the printing’s own disclosed
`facts`. The hit’s `listPresentation.keyFacts` names the returned fields in order. A card is
a bounded preview. Its values cannot prove completeness, a matching statement or a reading
destination. The [page cost](cost-queries.md#live-book-and-edition-choices) is independent
of which native inverse page contains that printing.

## Qualified work context in discovery-v1

The optional `workContext` on a Semantic discovery hit is the current native list projection; Web owns its
row interface and navigation. Generic `facts`, Character/Person `contexts`, public figures and private viewer facts
keep their independent contracts. No Subject page is hydrated. The mounted aggregate Search API exposes this field,
with `WorkContextSchema` as its wire authority. Client and OpenAPI publication use the normal kernel publisher;
receivers must keep the capability unavailable until those generated artifacts are published.

An absent field means this producer did not request it or the current native Type is not a CreativeWork. A current
context has `subjectId`, `type: {id, labels}`, `kind: work | release | recording`, and `creators`, `relations`, `dates`.
Each section is exactly one of `{state: empty}`, `{state: withheld}`, `{state: unsupported}`,
`{state: unavailable, reason: native | limit | response_limit}`, or `{state: current, items, overflow}`.
The whole capability can instead be unavailable. Empty means an admitted native range had no selected entries;
unsupported means the Type admits no property of that category. Withheld carries no identities, items or counts.
A denied target, including a qualifier or the lookahead, withholds its entire category.

Every item retains `statementId`, `sourceId`, `direction: outgoing`, `property: {id, labels}`, `revision`, `release`,
`rank`, `value`, and `qualifiers`. Qualifiers remain an ordered list of `{property: {id, labels}, value}` on their own
statement, with independent empty/unsupported/unavailable states. Values distinguish `somevalue`, `novalue`,
`unsupported`, and `value`. Actual values are `item` (asserted `originalId`, current terminal `id`, Type identity and labels), `text`, exact
signed-decimal `quantity` (string `amount` and `unit`), or Gregorian `time` (`year`, optional `month`, optional `day`).
Quantity bounds must denote the same point as the stored amount. A range is unsupported in this wire projection.
Missing calendar components are precision; unsupported calendars are explicitly unsupported. No credited name or
role is borrowed from another credit. The property's identity is the role: contributor stays contributor.
Associations are only the stored forward statement, with the actual target Type; inverse links are never inferred.

Overflow reports only a currently disclosed fourth entry; it is not completion. No more-context destination
is published because this native list owner supplies no admitted destination. Clients must not guess one. Each
category emits at most three statements; at most four qualifiers are retained per statement. Oversized qualifier
sets make their category unavailable without exposing a qualifier count or unexamined target identity. Labels select at most one requested language and retain at most 256 UTF-8 bytes;
no shortened identity text is fabricated. Oversized context is unavailable at 16,384 serialized bytes per hit and
262,144 bytes across a page, including unavailable envelopes. The wire rejects false precision, duplicate statement
identity, mismatched source/Type, concealed entries, malformed overflow and extra fields.

Semantic's [current list presentation](../../semantic/docs/lists.md#qualified-list-work-context) owns meaning, native reads
and Cost. On this retained release MusicAlbum is a work; MusicRelease and MusicRecording Types are absent. Their
future released identities are recognized by this reader, but no album is promoted and no release, recording or
association is synthesized. Current Edition, VideoGameRelease and AnimeRelease producers supply real release
identity today. The separate Web homonym journey must consume the generated field; its mounted receiving and
navigation acceptance remains an integration check, not evidence supplied by source review or native tests.

## Reader coverage and freshness

Catalogue and mixed result pages optionally publish `freshness.state`: `current`, `catching-up`, or `unavailable`.
It projects the same generation-bound native observation used for `as_of`, once per response lifecycle, before the
existing final disclosure/context guards. `current` means native `catchingUp` is false (including lag below sixty
seconds), not that every source is indexed. `as_of` retains its native meaning: database observation time when no
partition is behind, otherwise the oldest unprocessed envelope time. It is never a globally complete watermark.
Missing or malformed presentation evidence is unavailable; it cannot make a result ready. Catalogue's existing
five-minute stale public-filter refusal remains authoritative. The ordered Realm reader currently supplies only its
native timestamp: its freshness capability is explicitly unavailable rather than inferred or measured twice.

First-page Refresh uses the existing reader-owned retry; continuation Refresh navigates to the same
executed first-page URL, retiring the document and its requests, with no scope, predicate or credential repair.
The explanation reads executed predicates, Boolean/qualifier structure, resource scope and result language
preferences, separately from pending form edits. Language preferences select result text, not an implicit language
predicate. Count evidence retains exact/lower-bound/unavailable semantics. Empty and terminal pages prove neither
index completeness nor permission; current final native disclosure still removes stale or concealed results.

Cost: reuse one coalesced `createFreshness` observation per pinned generation. The indexed freshness query
returns one aggregate row. Each behind home contributes one native checkpoint lookup and one outbox lookup.
One read runs per reader; arrivals share the following read. Catalogue retains its
bounded reader cache; mixed likewise retains four generation readers by LRU (in-flight readers keep their generation). The public addition
is at most 36 UTF-8 JSON bytes (`freshness` object plus separator), constant per page, without consumer, partition,
backlog, raw event time or relay detail. Existing request deadlines and result fan-out limits are unchanged.

### Realm entry composition

The mixed aggregate includes Community's current Realm `presentation` and a private `realmEntries` envelope
bound to the actual reader. Each row retains the Realm ID and its current destination, entry advice, join advice
and follow observation. A changed Realm, address or source binding restarts disclosure. Optional action, media
and follow failures have explicit unavailable states. Anonymous readers receive sign-in advice on public
Realm results. A listed protected Realm supplies a [preview entry](../realm-discovery.md) with an identity,
a native link, no avatar and unavailable follow and join advice regardless of the reader.

Search asks Library for exact Realm follow edges with the hash of each native Realm observation and rechecks the
answer at final disclosure. Each observation submits up to 100 Realm keys. Community supplies at most one
selected avatar per key and a current viewer-action batch. Library reads the bounded account-home edge set before
and after its action observation. The final response limits presentation and entries to 524288 UTF-8 bytes and
the private envelope to 65536 bytes. Aggregate responses use `Cache-Control: private, no-store`.

## Credited-name projection consumer

Credited-name coverage is all-or-readiness per work; an incomplete credit or creator-label prefix
publishes no searchable names. Ordinary names/descriptions keep their installed meaning.

[The bounded consumer](../credit-search.ts) supplies `CreditSearchSource`, a minimal native adapter contract, and
an additive successor [mapping](../credit-search-mapping.ts). The installed native producer is
`createCreditSearchSource` from `semantic/credit-search.ts`, composed as `createKernelCreditSearchSource`.
Search composition injects that producer into its rated Subject source; the rated decorator only forwards the
supplied port to HTTP and default-worker consumers. An absent adapter returns `unavailable`. The existing
three-entry work-context preview cannot implement this complete-input seam. Semantic's released `listWorkPlan`
credit-property selection is the shared meaning; this consumer interprets no generic statements or fixed
author-role roster.

The adapter must seek complete selected outgoing credits and public creator labels/aliases, preserve each
statement's exact target and qualifiers, and bind its observation to the work and every creator dependency.
Source literal credits are outside this native identity contract. Native disclosure owns concealment and merges.
The index adapter must retain complete projection witnesses, and actual engine match evidence must select one
of those witnesses before `currentCreditSearchMatch` revalidates it. Its observation must remain bound to the
receiving page's existing final disclosure guard. This helper alone does not authorize a public response.

Cost: anchor one work; at most four indexed credit seeks, each examining at most 32 selected credits, with at
most four qualifiers and 16 public labels/aliases per creator, including nested producer work. The native adapter
must enforce these ceilings before expansion, and report incomplete label coverage explicitly. Each label has
at most 256 UTF-8 bytes; each returned page at most 64 KiB; accumulated witness material at most 128 KiB.
An unfinished fourth page returns incomplete without a fifth read. Final projection validation performs one
whole-dependency observation; one selected match adds an exact supporting-credit/name read and a final
whole-dependency observation. Population growth outside these anchored seeks must not increase examined rows.
Native 256/1024/4096 growth measurement, relay/rebuild invalidation, coverage publication and receiver/browser
acceptance remain required for the mounted producer; the focused search tests do not replace seeded acceptance.

A Subject generation with the credit mapping publishes `credit_search_complete` and nested `credited_names`
from the index-only snapshot (`readForIndex` or the `CreditSearchSource` port). Every non-complete state publishes
`credit_search_complete: false` with no names when the writer has an indexable cut. A moving credit observation
retries the snapshot because a foreign-home change can leave the Subject's external version unchanged. The default relay,
identity guard, coverage projector and generation reconciler select this writer from the immutable physical mapping;
historical generations retain their existing shape.

`textField: credited_creator` admits `text` against complete credited names, with up to four
`creditQualifiers` whose properties are released and whose item values are UUIDs. The query compiles one nested
`credited_names` clause: the name leaves and every qualifier are evaluated in the same credit document, and the root
requires `credit_search_complete`.

The discovery family's successor (format 4, calendar and credit mapping) is allocated for new mixed
generations; its Subject documents carry complete or explicitly incomplete credited-name cuts, read through
`credit-index.ts` (the producer's `readForIndex` when present, otherwise one projection per visible Subject). The
direct discovery path serves credited text on a credit-codec generation: each candidate's inner credit hits are
nominations only, and a hit is shown when `CreditSearchSource.current` and `unchanged` confirm one exact witness of
its complete projection, carrying a factual `creditMatch`. A changed cut restarts the window, absent evidence is
omitted, and incomplete or unavailable producer evidence stays at readiness. Credited text is refused as not ready on
older generations and without `discovery-v1`.

A creator change nominates works found by their indexed creator IDs across
Discovery homes. Release activation finds indexed names with stale release
stamps. Both lookups depend on names still being present. An incomplete
cut or a work published behind a live page cursor can escape this lookup.
The Subject index has no foreign reverse walk.

For subject visibility changes the [link receiver](../../semantic/links.ts)
also walks present inverse addresses whether or not the creator has public
keys. Each turn reads 100 rows plus one lookahead. It carries the complete
five-part address into the next turn. Unfiltered Global links nominate the
holder once per page and home. This deliberately includes non-credit links.
A late installation at a target with a security revision also nominates
the holder during the existing exact install check.

The [Semantic link receiver](../../semantic/docs/links.md#receiver-ownership)
records one `com.rezics.semantic.links.holder-refresh.v1` notice per touched home
and page. Both indexes check the holder addresses and reopen current Source
at the new home floor. A refresh alone never starts another reverse walk.
No name, creator identity or permission is copied into the notice. A repeated
delivery can entail another write. Score and count by document identity,
never by the number of events. See the [paged walk](../../../test/semantic/links-projection.test.ts)
and [empty reverse lookup](../../../test/search/discovery-type-change-projection.test.ts).

To measure freshness, record the visibility position, inverse continuation,
holder home floor and both index checkpoints. Compare first page, suggestion
and continued reads at the same visibility cut. Report time to suppression
and time to the first correctly ordered restored hit separately. A checkpoint
alone proves neither the serving latency nor complete coverage of missing
links, incomplete selection or concurrent release changes.

Listing counts and standard public figures affect only the local document. When these
are the only Subject changes, [Discovery](../indexer.ts) still reads current and old
local keys but skips the reverse creator lookup. This avoids even the first empty
search on a direct lookup. Mixed Subject batches retain their full creator set.
Release sweeps run independently.

For a single creator chunk or one stale-release lookup that fills the first
500-hit page, `credit-dependent-run.ts` retains addresses by home in the
strict ascending identity order supplied by the index. Reject a repeated,
misrouted or malformed address. No projection starts before the last page
and the local read have completed. The origin's local keys take precedence.
Project at most 256 Semantic addresses together, followed by Accounts on
the origin. Other homes keep first-seen order and their own position floor.
Re-read all ordinary projection evidence before writing. Separate walks
can overlap and still require the ordinary union. Failure leaves the relay
position pending for an independent walk.

Retain one validated UUID string per address and one group per nonempty
home and kind. Each tagged address is validated before grouping. A local key
suppresses its exact kind and UUID only. At `D` addresses over `H` homes and
`K` kinds, charge `D` UUIDs, up to `min(D, H × K)` groups, the home directory,
the 500-hit page, local prefix and writer work. These are logical counts.
The [memory comparison](../../../../../docs/development/performance/launch-costs.md#a-credited-creator-changes)
shows why representation matters. The retained set still grows with fanout.
Cross-page snapshot consistency remains open.

### A nominated work already has the current home version

The active mixed relay used by Home can encounter a changed creator while
the work home is still at position `p`. Only a foreign Semantic group can
request a [new position](../discovery-credit-replay.ts). Require a settled
positive copy or an existing pending positive Book attempt at `p`. Require
a complete search response with the exact index, key, version and canonical
document. Both credit cuts must be complete, with names on the old winner.
Only `credited_names` may differ. A complete empty cut can remove names in
the [fixture without statements](../../../test/search/discovery-type-change-projection.test.ts).
Hiding a real author can also remove a [disclosed relation](../../semantic/search-relations.ts)
and change `statements` and `facts`. Refuse that wider change. Keep repair,
candidate and retained retiring writers strict.

On the first pass [inspect an equal pending Book](../discovery-copy-intent.ts)
before rotating its attempt. An identical winner, a proved older copy or
a complete empty result permits ordinary strict dispatch with a new attempt.
A delayed request can still win. A different winner on that dispatch leaves
the origin pending for a later inspection. Never settle an ambiguous attempt
from a changed body, absence or conflict alone.

Finish the group's ordinary effects under physical custody and release
the client. A [conditional command](../discovery-credit-position.sql)
reacquires the home and generation keys and checks the active allocation,
work epoch and position. Recheck the triggering copy and every pending
attempt skipped for a credit difference. Each such attempt must still be
pending with the same identity. Advancing to `p + 1` consumes the opportunity
once, leaving those copies pending. Its empty maintenance event records only the
advance and nominates no work. Reopen the entire group once from Source
at or above the new position in the same epoch. Require complete fresh
credits for positives on this immediate retry. Use ordinary intents,
rank settlement, strict positive versions and withdrawal proofs. The
creator checkpoint still waits for all groups. A lost acknowledgement,
changed custody or failed retry leaves it pending for independent replay.

For one live walk returning `D` hits allow `floor(D / 500) + 1` pages,
plus any shared absence probe. For `D_h` unique foreign keys per home,
budget `sum(ceil(D_h / 256))` groups. For `U` equal pending positive Books
in one group, add at most `U` keyed winner reads and up to `U` additional
intent statements for ordinary dispatch. The first inspection uses the
existing intent statement. A group can add one command attempt checking
at most `min(256, U + 1)` copies and one full fresh projection of at most
256 keys, including credit expansion, listing, sort preparation, copy
intents, bulk and visibility recovery.
Each pass that reaches the additional physical checks adds one allocation
read and two engine requests for the writer and serving alias.
Under stable conditions the first advance covers subsequent groups on
that home. It adds no reverse walk. On interruption, another relay turn
can pay the full walk again. Repeated interference has no finite retry bound.

### Credited queries and facets

Facets and kind refinements preserve credited name text and same-credit qualifiers in generation, cursor
and query bindings. Facet preparation evaluates the complete nested predicate in its retained PIT, then verifies the
current producer witness before a value is returned. Kind-count requests rerun the same credited predicate as bounded
positive lower-bound evidence; incomplete current producer evidence stays readiness. Credited works place selected
kinds in AND leaf 0 so `kindCountLeaf` remaining-predicate counts keep the nested same-credit text; a bare kind
filter is not an admitted count leaf. Credited share documents retain
name, role, kind selection, languages, spoiler threshold and ordering, and reopen works mode without a cursor.

The mounted Web works mode exposes kind facets, current query sharing and a return address for each opened work.
The `CreditSearchSource` remains the producer boundary: when it is absent or cannot prove a complete current cut,
direct results, counts and facet values fail closed. Seeded browser and native producer acceptance remain deferred.
the fewest focused tests pin credited request/facet/share agreement, same-credit qualifiers, current
incomplete cuts, subject-family credit writes and works-mode role selection.
kind-count credited admission fixtures a discovery registry that lists the selected kind; text-only
admission does not consult entries. Works mode consumes published KernelClient credit request and hit fields.
Search consumes the Semantic producer through `createKernelCreditSearchSource` and `semantic/credit-search.ts`,
never the Semantic barrel; writer-guard receives `creditFormat` from callers so it does not import mapping readers.
