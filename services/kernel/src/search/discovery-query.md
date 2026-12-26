# Native mixed discovery query

This page records the adopted second-scope mixed-query contract and what the retained source currently executes. The
[universal search conditions](../../../../docs/search/conditions.md) document owns condition meaning, domain
applicability, authorization and privacy rules. The [Search area](../../../../docs/areas/search.md) owns the Goal
boundary. A source-level implementation does not prove native producer readiness or runtime acceptance.

Decision: Search owns the shared hit and summary union, ready kind directory and strict document codec; producer owners
supply their native populations and current disclosure. A kind is queryable only when its native current reader is
ready and cannot contribute a count otherwise.

Decision: The response reports omitted metadata kinds with their localized labels and `preparing` or `unavailable`
state. Facets and hits describe only the available kind directory; omission changes invalidate hit and kind cursors.

Decision: Render current viewer entry state and rating inline on each admitted Subject card; when the one viewer-facts
envelope is unavailable, suppress its private rows and show one localized page notice while keeping current public hits.

Decision: A false final `viewerFactsCurrent` check discards the entire assembly and returns
`search_restart_required`, including on an initial or empty final page; fresh traversal must precede disclosure.

Eligible Subject cards must offer inline Library entry and supported own-score actions through existing native command
ports, which reauthorize every write. Native destinations remain available for richer workflows. Entry facts alone
do not establish a writable profile or capability. Collection, Review, Realm, template and Account actions retain their native
owners. Conditional score actions remain unavailable when the native provider cannot enforce its atomic guard.

Decision: Mixed Search uses English when the caller omits languages; the web caller continues to send its selected
locale preferences, keeping every current label and alias projection bounded to the requested languages.

## Kinds and applicability

The closed registry supplies the kinds admitted to one `discovery-v1` request. The native query searches the full
registered population through one common generation, one ordered engine sequence and one opaque continuation.
New metadata kinds do not create endpoints or client-side federated searches.

| Kind                  | Primary identity                               | Conditions                                                                 | Retained-source readiness |
| --------------------- | ---------------------------------------------- | -------------------------------------------------------------------------- | ------------------------- |
| Released Subject type | Subject UUID plus registered type              | Text, kind, released type/subtype and applicable semantic conditions       | Registered                |
| Public Collection     | Existing Collection UUID                       | Text, kind, and `collectionDirectory` when the ready adapter advertises it | Default owner adapter     |
| Public review         | Existing thread UUID plus review discriminator | Text and kind; ordinary discussions are outside this slice                 | Default owner adapter     |
| Realm                 | Realm UUID                                     | Text and kind                                                              | Default owner adapter     |
| Public template       | Template UUID with kind `template`             | Text over the selected title, description and tags, plus exact kind        | Default owner adapter     |
| Account               | Account UUID                                   | Text and kind                                                              | Registered                |

The default registry adds Collection, review, Realm and template only when each native current-reader adapter is ready. Its
kind directory, population filter and cursor digest use that same ready set. The strict document codec keeps native
Commerce/Content identities separate from the closed public Library/Content/Community/Templates result keys. Collection cards
are projected only after current source and disclosure checks; review opening text and Realm destination/context are
read from current owner summaries. Private membership, curator predicates, private producer fields and inaccessible
parent text cannot affect matching, exclusion, ranking or displayed summaries.

A template candidate has one identity across editions. Its public key is `templates / template`. Search reads
the selected published revision again before returning its title, description, tags, language and board or document
kind. Only live, public personal templates with an active, unfenced owner qualify. A missing or superseded edition,
a withdrawn selection, a private or Realm selection, or a disabled platform or template kind removes the hit. A
saved draft cannot change the indexed text of an earlier published edition. Search never loads the definition,
subject bindings, creator identity, participation or edit state into the result. The destination resolves the current
edition independently.

The first page of an exact Book query on a published Book view admits the view's metadata owners before capture.
It observes other metadata owners while the native reader captures and ranks the page. Their current omission
states and order still enter the response and the registry digest carried by both cursor types. A request with a
cursor checks the full current registry before using its retained observation. Within each Book serving group the
fixed Collection, Review, Realm and template readiness reads can overlap. Search settles the whole group and classifies its
results in the declared kind order before using them. A failed observation still refuses the page. Maintenance
keeps its existing observation schedule.

`kind` applies to every registered kind. `type` and semantic statement predicates apply to Subject kinds only.
For a kind outside a leaf's declared domain, both truth polarities remain unproved: a Subject-only leaf and its
`NOT` cannot admit a Collection, review, Realm, template or Account complement. An independently true applicable `OR` branch
may still select its kind. Every referenced resource is authorized before execution, even under `NOT` or a true
`OR` branch. Universal condition evaluation and disclosure rules remain authoritative.

Decision: Retain catalogue type/property clauses unchanged; apply them only to discovery kinds whose registered domains support them, never match non-applicable kinds under `NOT`, and disclose partial effects while offering removal or an explicit kind switch for owner-only queries.

## Request, ordering and currentness

The caller uses the existing `POST /v1/subjects:search` endpoint with `representation: "discovery-v1"`. Text,
filter, sort, limit, language and presentation options are admitted and bound as one request. Kind selection stays
inside that tree. The hit cursor is bound to the principal, admitted request, registry and native observation; the
metadata cursor pages the fixed configured-kind directory independently and never removes unshown kinds from hit
search.

The ordinary anonymous Book submission with a literal title, top-level Book type, tags and word-count range
can omit display properties. Mixed Book cards obtain their released facts through current native disclosure.
When an omitted request continues a page previously issued with the Web card defaults, Search can authenticate
the retained token with that exact same-release ordered list. It preserves the actor, predicates, all other
options, release and registry checks. Explicit property lists still use their own strict binding. An authenticated
continuation with a changed release still restarts. Newly issued cursors use the properties from the current
request, including omission.

A filter picker can send `kindPage: { metadataOnly: true, limit, cursor? }` with the Discovery representation and
optional languages. The Search gate and current read authorization apply on each page. The directory reads the
active generation and verified release, checks owner readiness and the live alias, and confirms the observation
before returning. The response contains only `kinds` and `as_of`. No result snapshot, hits or counts are needed.
The cursor binds the principal, languages, page size and directory observation. A changed generation or directory
requires a restart. Hit-query options are invalid in this mode.

The engine assigns one sequence to every kind. `id` order breaks ties by UUID, kind and canonical identity;
`name` and relevance use their primary key followed by those same deterministic ties. Each page rechecks whole-query
eligibility and current disclosure before publication. A withdrawn result cannot be carried onto a continuation.
Same-UUID hits remain distinct when their registered kinds or canonical identities differ.

For an anonymous Book relevance search with one tag and a word-count range, an authenticated
`complete-book-window` cursor follows the original sequence for the remaining lifetime of that search.
Only an exhaustive rank of at most 32 raw candidates qualifies. A Book published or newly eligible after
the first page can join a new search. It cannot move, remove or add a row in that sequence. Recheck all
originals, the current request, reader, view and disclosure on every page. Refuse an unproved page without
returning results or a successor. A changed original can force a restart even if the reader already passed
it. [Retained rank checks](docs/book-continuation.md#complete-book-continuations)

An anonymous public Book search can publish a complete two-page relevance result for at most
five seconds from the start of its original HTTP read. The first request, both closing checks
and any time waiting for a visitor to continue all count against that interval. Reuse never
extends it. The order and `as_of` describe that original observation. A disjoint publication
may change corpus statistics. For this interval the order uses the original OpenSearch BM25
statistics and exact tie breaks. The response offers no live relevance score.

Every independent first page must prove the complete predicate still has exactly those members
on the same reader identity, even after pending or completed writes. Every page checks current
rights, readiness, release, current copies and disclosure for every original, including passed
rows. A changed holder or tag, a possible new winner, an uncertain exclusion or a lost proof
prevents sharing an opening. The ordinary path handles that request. A continuation issued from
the publication remains bound to the original authenticated rank and expiry. Other queries,
including non-exhaustive results, keep their ordinary scoring and publication rules.
If a visitor changes listeners, the signed continuation still names the original rank
and carries its `as_of` and freshness. Replaying it checks current disclosure again.
[Public Book rank publication](docs/book-publication.md#public-book-rank-publication)

Kind counts are never inferred from a producer census, engine bucket, index row count or page length. The initial
page may show only a certified positive lower bound from current returned witnesses; otherwise the count is
unavailable. Continuations and incomplete kind-filter populations keep counts unavailable.

## Producer readiness and retained-reader execution

`createNativeDiscoveryRegistry` supplies released catalogue types, Accounts and ready owner adapters. The shared
reader captures one observation, consumes the ordered mixed engine frontier, checks whole-query current eligibility,
hydrates summaries and finishes disclosure before it publishes a page. Its cursor binds the principal, admitted
request, ready kind directory and observation; counts use only bounded positive current witnesses and never a census.

Commerce exposes `CollectionDiscoverySource` and current public Collection summaries. Community exposes the native
Realm source and current Realm summaries, including the current destination. Content exposes
`ContentReviewDiscoverySource`; the default adapter is ready only when the configured native review source covers the
complete eligible population and current summaries. A Realm without a current public address is excluded from the
public result union. Missing or malformed current owner evidence rejects the page instead of producing an empty
result.

New-kind integration must keep the existing Search/Home invocation and its `search`, positional
`currentPrimaryCandidates`, `finish` and `close` custody. Collection raw pages advance by the last examined full key;
a short raw page exhausts even when no row is eligible. Collection census and unverifiable dynamic Publication
witnesses remain unavailable. Missing current owner evidence or withheld complete hydration stays typed
unavailable; it never becomes a false empty page or count.

Current Subject and Account summaries are assembled in deduplicated batches of at most 100 identities. A current
source row whose complete summary is withheld, malformed, foreign or inconsistent refuses the whole page; an absent
source row still excludes that candidate. Summary objects are copied before later owner reads. The installed reader
admits the closed transport shape, full identity ties and metadata even for an empty final page before signing its
cursors, and the endpoint applies the same admission at serialization. Hit pages and metadata-only pages retain
separate shapes.

## Complete-page work and retained state

For an admitted hit limit `L` from 1 through 100, the retained Search reader examines at most
`R = min(600, 6L + 3)` raw candidates across at most three windows of at most 200. The `examined` total includes
rejected rows, duplicate identities, replayed candidates and empty lookahead; refill does not restart that allowance.
The existing current-candidate and owner-hydration bounds apply within those same raw windows. The response retains at
most `H = L` complete mixed hits, eight kind rows and one existing hit cursor plus the independent kind cursor.

For a window whose Subject predicates use only kind, type and ordinary text, Semantic reads the exact routed
Subject headers, terms and adopted text/language statements in one bounded snapshot per database. The Book
catalogue uses the same projection when it requests descriptions or runs ordinary text disclosure. Each call
accepts at most 256 candidate keys. Read work follows those keys and their admitted current values, with no
population traversal. A wider or relational text definition uses the complete Source path. For a serving PIT with ordinary text and no filter or a kind filter, the
retained consumer checks original/terminal identities and revisions in one read-only Subject batch.
Search checks the text predicate against current public values using the queried generation's analyzer.
A separate snapshot rechecks the selected Subject anchors after hydration. It compares the original per-home position and the exact
type, visibility, redirect and security revision without repeating term, statement or rating projection.
The [native growth check](../../test/semantic/growth-search-source-current-visit.test.ts) compares projected rows
against the complete reader as unrelated Subjects grow.

Enrichment receives `S <= H` Subject identities. Search passes the ordered **raw** list, including duplicates, to
`readListPresentationFacts` once for display and once immediately before Search's final guard. Each call admits at
most 100 raw originals, and its own complete mapping, original/terminal, selected fact, provenance, consent, account,
source-fence, related-item and active-release rechecks are bounded by the Semantic producer contract. The second
original-keyed result must match both terminal identity and display facts or the retained Search cut restarts. Public
figures cover at most `F <= S` creative works, use the Global standard question on one page snapshot, and are read
again before the final guard; each producer call admits at most 256 IDs. No per-result reads are added.

For an authenticated principal, the one Library envelope has at most `V <= S` ordered rows, at most 100 inputs and
16,384 UTF-8 input bytes. `readViewerFacts` uses the caller-owned account-home repeatable-read client; the client is
released before `viewerFactsCurrent`, which rechecks the actor, identity mappings and question. The producer enforces
65,536 UTF-8 output bytes. An input or output response-limit outcome withholds all private rows while retaining the
public Search page if final authority remains current. Ordinary producer unavailability also withholds private rows
and permits one notice on an independently current public page. Failed viewer currentness is an authority change,
not an unavailable overlay: Search returns neither hits nor hit or kind cursors from that assembly.

The admission lifecycle performs one assembly and at most one final viewer check, followed by the retained public
`finish` guard only when viewer authority is current. It always closes the retained read, including assembly errors,
guard failures and cancellation. Closing a refused assembly settles the original native execution; it does not open
a replacement read. Search adds no automatic retry, extra connection checkout, per-row read, or cursor protocol for
this outcome. Preparation still precedes account-home checkout, and the repeatable-read connection is released before
the final viewer check. Empty pages use the same admission lifecycle and cannot bypass either final authority.

The web page retains only the current `H` hits and their at most `V` viewer rows; cursors remain transient under the
existing request owner. Inline actions must retire the affected private assembly after successful or uncertain work
and obtain one authoritative bounded page, reconciling duplicate occurrences together. Command lifetimes bind the
viewer, credential, full row and resolved Subject identity, question revision and scale, locale and page/request owner.
Retired lifetimes cannot dispatch or publish into a newer reader. A score of zero remains distinct from absence;
entry and score commands are independent.

Native all-pool accounting and connected browser inspection remain controller acceptance; no per-seek cap, second
cursor or runtime funding protocol is introduced here.

The Search-only current private rows may include `resolvedSubjectId`, copied from the already prepared identity
mapping. This field is private envelope evidence, never a public summary or cache field; adding it must still fit the
65,536-byte private output limit. The native vote PUT/DELETE accepts an optional bounded `x-rating-observation`
(2,048 UTF-8 bytes) containing the resolved Subject and explicit question ID/revision/grain/meaning/scale. The existing
writer verifies it against each native prepared attempt before receipt disclosure/execution. Only the immutable Global
standard provider is supported through this seam; conditional providers retain `atomic_guard_unavailable` without an
unlocked preflight. Entry and vote still use their existing authorization and native command writers.
