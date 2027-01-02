# Request admission and continuation

[Kernel Search](../README.md)

[Search request types](../http/search-request.ts) fix the transport. [Query repair](../text-query-repair.md) handles invalid text and recovery.

## HTTP response families

`http/discovery/` separates Subject, Account, Collection, Review and Realm schemas, native identity admission and
detached serialization. `page.ts` composes the closed union and preserves page byte budgets, duplicate identity
checks and the ordered private overlay admission before cursor signing. `viewer-overlays.ts` binds Library facts
and follows to the exact public rows; native Library, Rating, work-context and Realm contracts remain their owners.

Collection discovery follow controls retain Library's exact native intent through transport uncertainty. Only an
explicit retry may resend it with the same target, direction, key and reader/credential binding. Definitive denial
closes the action; conflict requires deliberate current-page review. Accepted settlement and review use the host's
bounded aggregate refresh, never a per-target read or an optimistic following value. The host retires private
rows and focus with its reader/source episode; public Collection cards remain usable during recovery.

Collection directory runs only when a ready Collection adapter advertises `collectionDirectory`;
missing capability is `index_not_ready` before admission. Recency/popularity order the complete hydrated frontier;
identity-ordered `source.page` is the indexing walk, occupying bound 600 so a tail past the first owner batch of
100 can finish. Selected public catalogue A is the pinned generation/uuid/index plus stored identities; lookup
reads those identities from that generation, a lost engine response rereads that native observation and retries,
and working B cannot replace it. Owner: [collection discovery](../collection-discovery.md).

`discovery-http.ts` retains the stable exports. Catalogue, grouped releases/children, facets and suggestions own
their response definitions and adapters in `http/{catalogue,releases,facets,suggest}.ts`; `http/routes.ts` registers,
admits and dispatches requests. Family changes belong in their module. Shared envelope or route changes must name
an after dependency on their current owner.

[Search request schemas](../http/search-request.ts) define the SDK and OpenAPI variants for Subject pages, mixed
Discovery, grouped releases, release children, [Event timelines](events.md) and map clusters. The route validates field syntax at ingress
and checks the selected mode's fields after its access gate. A release group page takes `cursor`. A child page
takes `work` and optionally `childCursor`. Sending either child field to a Subject or Discovery search fails.

The mounted Search host retains query execution and reader/cursor lifetimes; `search-regions/results.tsx` receives
the admitted page, continuation permission, recovery callbacks and current personal-action renderer as bounded props.

Except for the [public Book requests](runtime.md#default-public-runtime-composition), the route checks
`search` before field validation. Advanced requests also require `search_advanced`. Search, suggest and
facets use one typed problem family: invalid, invalid-cursor, session, closed,
denied, restart, index-not-ready, source-not-ready, unavailable and ready. `503 semantic_not_ready` is preparation;
generation/identity changes restart execution. Suggest documents that 503. `searchHttpExecute` applies these families
to HTTP search, releases, facets, typeahead and discovery, omitting absent optional fields.

Search admits filter, order and resource scope once, then binds continuations to that request, the current
HTTP principal, native generation and identity epoch. Preparation/source unavailability keeps the submitted request
available for a deliberate retry after `Retry-After`; generation, identity, principal or resource changes cannot
continue a stale cursor.

Search HTTP authorization checks use the original request deadline to bound connection acquisition and the current check, mapping expiry to `deadline_exceeded` while preserving false grants as forbidden.

## Game genre lists

For a visual novel title search, send `filter: { saved: 'visual-novel/all' }` and the title in `text` to
`POST /v1/subjects:search`. The catalogue accepts these exact [saved selectors](../game-genre.ts),
their released trees and a TypeList conjunction of the matching type followed by the saved selector.

| Selector                   | Candidate type     | Required current public evidence                                                                  |
| -------------------------- | ------------------ | ------------------------------------------------------------------------------------------------- |
| `visual-novel/all`         | `schema:VideoGame` | Selected `schema:genre` equals the reviewed visual novel Concept                                  |
| `visual-novel/releases`    | `wd:Q20631656`     | Selected `schema:exampleOfWork` points to a Game satisfying the first row                         |
| `visual-novel/before-2000` | `wd:Q20631656`     | The linked Game qualifies and the release's selected `schema:datePublished` has a year below 2000 |

For either release list, request `properties: ['schema:datePublished']` to distinguish same-title releases.
Only the publication's own disclosed date can fill that field. Keep the exact Subject ID for selection.

The ordinary Search grant applies. Advanced text still needs `search_advanced`. Arbitrary statements, extra
operands and other search modes cannot use this exception. The active definition or the Zone's pinned definition
must contain the exact released selector. Its portable URI resolves through the [reviewed scheme](../../semantic/game-genres.ts)
for this installation. An absent public binding yields an empty first page. Titles, aliases and matching labels
cannot establish classification.

Search checks a [bounded candidate window](cost-filters.md#game-genre-windows) at a time. A window of unrelated
releases can yield no visible subjects and a non-null `next`. Keep the request unchanged and use that cursor.
Only `next: null` establishes exhaustion. Search omits candidate counts and unscoped suggestions. Continuations
also bind the released definition, resolved Concept and, for configured Zone lists, the Zone consumer.
A changed predicate or withdrawn binding cannot continue the old selection.

## Language and request ownership

The optional `languages` request field is the reader's language chain, in priority order. Search follows semantic's
label choice rule for hit labels, requested descriptions and item fact labels, returning one entry per nonempty map.
Omitting `languages` keeps every language.
Subject search, facet and suggestion entry copy bounded public request JSON (query, filters, language order, properties
and cursors) before the first await so later caller mutation cannot change the admitted invocation or continuation
binding. Live Access, read-context and release objects stay by identity.

### Book result tags

For a standalone Book catalogue request or `discovery-v1` with descriptions and no
explicit property list, a `schema:Book` hit may carry `bookTags`. Each entry is an item
with a Concept ID and public labels chosen in the reader's language order. Keep the
ordinary four `facts` properties available for author, date, length and genre.

[Search](../book-card-details.ts) asks for up to three current direct `schema:keywords`
per Book. A [positive exact selection](../../../../../packages/filter/src/search-card-properties.ts)
can put a disclosed tag first. The selection supplies no link, label, scheme membership or
evidence about a descendant. Exclude inverse, qualified, negated and alternative branches
from this priority. Omit the field when [current disclosure](../../semantic/docs/lists.md)
cannot supply labels or the [optional batch](cost-queries.md#live-book-and-edition-choices)
does not fit. Omission says nothing about whether the Book has tags. It leaves the selected
rows, order, counts and cursors unchanged.

For an Edition (`bf:Instance`) the same batch can supply `editionDetails`. Each of
`schema:translator`, `schema:publisher` and `wdt:P437` (distribution format) may carry
one current item. Keep properties already present in the ordinary facts there. An
Edition never inherits the Book's credits or tags. Omit a qualified credit that would
lose its meaning in a short label.

An explicit `schema:keywords` request, including a Collection card, uses one ordinary
`facts` property. The [projection](../hits.ts) admits only direct, publicly labelled
Concepts. It applies the same [level-zero rule](../../semantic/book-topics.ts) before
dropping qualifiers. Withheld values still count toward the first three distinct
candidates. Never refill the prefix or widen it for a selected filter.

### Public All Books preview

The [Books Zone](../../../../../docs/capabilities/catalogue/book-discovery.md#visiting-the-books-zone) sends
`bookPreviewDay` with one exact `schema:Book` Type, descriptions, one language and up to
20 slots. This integer counts UTC days since 1970-01-01. The caller omits text and sort.
Repeat the day and the other inputs with the returned cursor, even across midnight.

The [published Book reader](../type-collection-rank.ts) starts at a different point each day
in a shared order over Book IDs. An opening without a ready Book publication uses the
[title and ID order](filter-repair.md#books-preview-in-title-order). A continuation retains
its original path. If the publication changes, restart the preview. A failed admission or
current disclosure check cannot switch orders. Neither path changes a saved Search or the
ordinary Catalogue.

Only the first anonymous preview can use spare display slots for topic suggestions.
After the normal card facts, [catalogue completion](../http/catalogue.ts) samples up to four eligible Books
evenly in admitted order. It reads the first selected keyword and genre link per Book once, without refill.
A direct, currently disclosed `skos:Concept` with a public label can supply an item in `facts` under
`schema:keywords` or `schema:genre`. The normal four-property cap still applies. These labels describe
the sampled Books. They carry no scheme membership, counts or evidence of absence.

This optional batch has at most 150 ms inside the request deadline and leaves at least 600 ms for closing.
Skip it under pressure or with insufficient time. Unavailable or changed evidence omits suggestions and
keeps the original card facts and pagination. Ordinary Search disclosure still closes the response.

### Canonical lists and transport

Maintain canonical-ID indexes, one public terminal document and unique prepared result rows per generation and
canonical ID. The shared identity epoch stays pending throughout serialized durable merge/unmerge/repoint work;
lists prepare while pending and cursors restart after publication changes. Group admission is at most 4,096
originals before effects, with direct published redirects to active terminals. Do not walk all aliases or repeat
all-home identity-basis sweeps at request time. Original and terminal disclosure still applies. Stored personal
IDs/notes/multiplicity remain; canonical browsing and occurrence editing have distinct obligations under the
[identity authority](../../semantic/docs/identity.md).

Preserve Search's encrypted cursor profile, stable request/viewer binding, exact native tuples and fresh-start
behavior for unusable Zone POST progress. Reauthorize the principal and sources on every continuation. Zone POST
uses the existing transport: complete common page 200, explicit preparation 202 `{next}`, or no-progress/unavailable
503 Problem + Retry-After without cursor. No partial common page. Web follows at most four 202 steps then renders
private/no-store preparing with continuation retained. Progress names retained preparation/current generation,
never cached permissions, per-leaf verdicts or a client result vector. No schema/codec/status change is selected.
The [Search supervisor](../../../test/search/support/outcome-supervisor.ts) calls `createSemanticDriver` in the
[Semantic outcome driver](../../../test/semantic/outcome-driver.ts), which creates its own named `suspended` account,
issues an ordinary Auth bearer, then calls the real `createSuspensionCommands.suspend` with an authenticated
governor and native Access. The [Pages outcome driver](../../../test/presentation/outcome-driver.ts) wraps that driver.
None calls `createPersonas`; the canonical [personas fixture](../../../test/support/personas.ts) demonstrates the same
native suspension contract with a separate builder and account instance. These drivers do not synthesize SQL
suspension state or tokens. Accounts suspension advances the
[authentication floor](../../access/authenticate.ts) before session revocation
([suspension command](../../access/suspension.ts)), so Search and Pages reject the pre-suspension bearer with JSON
401 `invalid_credentials` and `WWW-Authenticate: Bearer error="invalid_token"`; it never downgrades to anonymous.
Auth mints active accounts only. A correct-password sign-in for a suspended account returns 403 `ACCOUNT_SUSPENDED`
without issuing a session, while a wrong password remains ordinary 401; Accounts owns that native producer case,
pending its native acceptance receipt. Kernel 403 `account_suspended` for a hypothetical verified suspended bearer
is a defensive branch, not the native suspended-persona outcome.

Exercise actual membership, default page execution, withholding, purge, account cleanup and scheduled publication
against the [Zone contract](../../../../../docs/capabilities/zones/README.md). Check native two-release pins, canonical cross-page order,
current grant, source and fact revocation, cursor restart, session and cache behavior, actual sign-in and growth.

## Confidential cursor and bounded name sort

Confidential Search continuations also bind the published identity-epoch digest; a changed epoch
restarts the executed query. Canonical pages emit one terminal after original AND terminal admission.
Search reads the digest through Semantic's public [identity mapping reader](../../semantic/identity-adapters/read.ts)
and owns generation publication pins.

The Search cursor contract uses the shared encrypted list-cursor Search profile with AES-GCM. Its authenticated
binding covers the route/operation, canonical request hash and viewer. The viewer is a real lowercase account UUID
or null for anonymous readers. The encrypted position carries the concrete generation, selected Global question
and epoch, operation/sort-template version, phase and last consumed native tuple; authenticate the original request
first, then restart with HTTP 409 on a valid cursor whose current rating context has changed. Do not change the
authenticated request hash to the current epoch. All search positions use fresh random salt,
15-minute expiry including anonymous viewers and a 60-second future-time allowance. Profile cross-decode fails.
The service factory accepts the kernel's optional domain clock, defaulting to the actual system clock. Search
and facets sample it once at their request boundary; an explicit numeric `now` keeps its existing meaning and
bypasses that default. HTTP search (including rating order) and facets pass the resolved kernel clock to the
service. Cursor lifetime comparisons remain inclusive at 15 minutes and 60 seconds of future skew. Facets
currently return values without continuation tokens. Source timestamps and `as_of` remain native observations;
authorization evidence and wall-time request deadlines keep their existing clocks and guards. Sampling the clock
adds no SQL, engine request or Source read.

There is no HMAC-readable position or legacy plaintext fallback. The Search adapter still needs the encrypted
profile migration and outcome proof; this contract does not claim that runtime work is complete.

The bounded profile accepts at most 8 tuple keys, 2,560 UTF-8 bytes per key, 3,072 aggregate string bytes,
3,584 serialized bytes and 4,864 token characters; the HTTP cursor limit derives from this profile, with no legacy
4,096-character cap. Native tuples preserve exact type and value using the profile's `s` string, `n` finite-number
and `z` null encodings. Phase and tuple arity are validated; score zero remains a number, and neither tuple values
nor names are truncated, hashed or reconstructed from display data. Base64 inspection cannot recover a hidden sort
key or subject id. If an acceptable B hit is lookahead before any B hit is consumed, retain the last consumed A
tuple; the next request may confirm A exhaustion and request B within the same two-search budget. The cursor changes
to B only after a B hit is consumed.

For native name ordering, Search stores the full normalized name key only when it is at most 512 UTF-16 code units;
missing and oversized keys use null with native missing-last behavior and unique `id` ties. Do not truncate or hash
the key. Full names and `names.exact` remain unchanged. Decision: deduplicate distinct nonnull visible names and pass
each complete raw name to the installed `name_key` normalizer in multi-value `_analyze` batches, preserving each local
token group and the original action order. Each request carries at most 256 values and a serialized JSON body of at
most 65,536 bytes;
an individual name above that byte limit stays whole in a singleton request. Up to 16 requests may run concurrently;
the 256-value cap is the 4,096-token ceiling divided across those requests, with at most one normalized token per
input. Empty input and empty normalized keys remain exact empty keys. Do not send hidden or deleted action names to
analysis. Keep existing source chunks and one bulk action with its anchor external version per subject. If
normalization fails, do not partially bulk or advance the checkpoint.
Mapping `ignore_above: 512` is only a defense: OpenSearch checks raw string length before applying the normalizer, so a
short input can expand past the normalized bound. See the pinned OpenSearch 3.10.1
[keyword mapping implementation](https://github.com/opensearch-project/OpenSearch/blob/8f41a7a09efd4fc25dfb52f8fa392a1bb930c260/server/src/main/java/org/opensearch/index/mapper/KeywordFieldMapper.java#L1023-L1031).
Existing oversized indexed keys require replay into a real new generation before bounded-read readiness; a mapping
update does not rewrite existing terms.
