# Universal search conditions

This document owns the adopted universal search contract. [Filtered lists](../filtered-lists.md) owns shared
admission, useful pages, disclosure, identity and numerical ceilings; [Search](../../services/kernel/src/search/README.md)
owns execution. [Universal search research](../research/universal-search.md) supplies evidence, not runtime proof.
This adoption does not deliver native producers, change a frozen ABI or certify unmeasured bounds.
The design is adopted for implementation. Native measurement that contradicts a Cost obligation reopens that
precise decision; another design or document-review round is not an implementation prerequisite.

## One request and configured kinds

One request searches all admitted kinds, mixed by default, with one condition tree, ranked sequence and opaque
continuation. Kind is a condition like scope or tags; multiple selected kinds are OR within that dimension.
Today's `POST /v1/subjects:search` already spans configured subject types and is the first producer of this
capability. New catalogue verticals add definitions and presentation configuration, not per-kind endpoints,
per-vertical indexes/queries or client federation. Preserve the existing catalogue `type` condition and its
released subtype meaning; each configured catalogue type is a kind, not one hardcoded subject category.

Home selectors and exact-result chips share the localized “Type” label; Search uses “Result types”, while
“Subject type” retains subtype expansion.

A configured registry declares canonical kind identity, producer, condition domains, localized label/icon and
summary capability. Deduplicate by kind plus canonical identity, never title, handle or supporting occurrence.
Catalogue Person/Organisation and a verified account are distinct kind hits: neither merges with nor suppresses
the other. A Realm's backing Space does not create a second hit. Undefined future identities stay unenabled.

Use a hybrid topology: shared derived public projection plus native private producers at actual authority
boundaries. Private Library/Collection facts and protected associations never enter the public
index, including hidden filter fields. A public resource's metadata and its private membership are different
capabilities. New account, Realm, thread, post, Collection or Zone kinds need their owner's actual native
projection, sorted result producer, current disclosure, explicit condition domain and Cost proof before going
live. Content owns Realm, thread and post producers; community is under Content. A label in the registry is
not a producer, and a resource point read does not establish search enumeration.

## Second-scope producer boundaries

Decision: Search owns the public Collection directory request, indexed predicates and ordering, continuation, and mounted consumer. Commerce remains authoritative for Collection disclosure, curator identity, current membership and selected public output, and native recency and follow-count popularity. The directory extends the existing mixed discovery path rather than adding a parallel listing authority.

The [second-scope plan](../research/search-second-scope-plan.md) sequences implementation; it adds no native
readiness or grant. The public Collection directory is a narrow named extension of the existing `collection`
identity: explicit presentation kind (including `mixed` for unset), canonical curator, canonical contained Subject,
and native recent or follow-count popular order. Subject matching uses current disclosed curated membership or the
selected last-complete public dynamic output, not previews or working rules. Other second-scope kinds remain
text-and-kind only; Subject resource/membership predicates remain inapplicable to them. Searchable fields are
limited to each owner's approved public metadata or disclosed review opening text. Their owners must supply complete
populations, revisions, reductions and current disclosure before activation.

The `template` metadata kind searches the selected public title, description and use tags. A template is its own
identity across editions. Search checks the published revision, active owner and platform availability at disclosure.
Private drafts, Realm templates, definitions and participant data stay outside this public population. Subject
predicates are inapplicable even if a template mentions a Subject.

Selected Realm rating order uses the standard question and that Realm population's own frozen prior. Keep all
Realm ordering native, including public Realms; no Realm rating fields enter the public index. Existing Global
rating semantics and its Global-only figure validator remain unchanged. A separate population-bound adapter
must check Realm authority and native figure eligibility, with typed readiness for missing evidence.

## Conditions and resource meaning

Decision: Search criteria reserve composing Enter/Escape (including native `isComposing` and keyCode 229) for the active editor; candidate confirmation cannot add a language, submit or dismiss Filters. Explicit Apply after composition uses the complete draft through the existing GET serializer. Request or locale replacement retires composition and language drafts under the current filter-surface owner.

Use the one released Boolean grammar, typed properties, units and same-statement qualifiers. Expand user,
saved and authorized private predicates together, then exact-deduplicate and admit the whole tree: at most
32 leaves, depth 4, OR 16, `in` 64 and qualifiers 4. Never truncate expansion or drop an OR branch to fit.

Decision: Preserve an item-valued operand across a property change only when both properties declare the same released target set; a different target set requires confirmation and resets the value.

Decision: Property replacement preserves inverse direction only when released filter admission supports the replacement operand shape. Otherwise confirmation explicitly resets direction to direct and reviews both complete conditions; cancel preserves the original occurrence. Retained unsupported inverse drafts, including ranges, remain visible and allow explicit direct repair. Confirmation retires with its exact occurrence, draft, metadata, reader or locale.

### Concept-valued statements

A concept predicate is a statement leaf with its property, one concept ID in `in`, and its selected scheme:
`{statement:{property,in:[id],concept:{scheme,includeChildren?},qualifiers?}}`. Omitting `includeChildren` matches the
exact concept; `includeChildren:true` matches the selected concept and its complete current descendant closure. The
optional qualifiers constrain that same statement. Include and exclude use the surrounding `and`/`or`/`not` grammar;
one leaf represents one concept so each selection can toggle descendants independently.

Decision: represent each concept as a one-value statement plus selected-scheme metadata; `includeChildren:true` selects the complete retained descendant closure while Boolean composition and same-statement qualifiers stay in the existing grammar.

Decision: the Web Concept reader retries only after an explicit action for the unchanged query or exact selected identity. Preparing and unavailable reads preserve the selected UUID, requested scheme and match mode; refusal, unsupported metadata and release restart remain distinct.

Decision: tag weight uses a released quantity qualifier range (`{property,range:{gte?,lte?,unit}}`) on the same fixed concept statement. Definitions owns eligible qualifiers and units; sourceTagWeight retains its source metric and spoiler evidence rather than creating a separate weight assertion. The mounted weight form commits through the existing tagQualifiers visit field and clears only hit continuation. Universal kind counts remain the designated-kind-leaf exception; property/value facets and public totals remain count-free.

Decision: mounted Concept works use configured released work kinds and Universal Search kind metadata/counts, with the kind leaf directly under the top-level AND. They do not translate catalogue work kinds through the obsolete `subject` alias.

Decision: M1 Path 7 keeps this mounted Concept-work contract: exact tags are the default, descendant matching uses the complete retained scheme closure, weight/metric/spoiler predicates stay on the selected tag statement, and only the designated kind leaf may carry certified counts.

The mounted Concept visit uses the existing locale-prefixed `/subjects/:id/:slug/concepts` route. Its bounded query
state keeps the selected property, source scheme, work type, admitted name or rating sort, descendant choice, spoiler
threshold, additional condition and opaque continuation together with the fixed Concept. Changing a selection,
condition, sort or page creates a browser history entry; browser back/forward therefore restores the original Concept
visit and its committed filters. A readable work tag chip supplies its exact property and carries a readable spoiler
qualifier on the same concept statement.

When released saved-filter metadata has no localized label, identify the authored `{saved: id}` reference by its exact ID.
An empty editor group is a repair state: keep it visible and prevent applying until a child is restored or the group is explicitly removed.
Condition error actions use one localized navigation label and focus the matching field, nearest condition group, or error summary in that order without changing the draft.
Unfinished numeric text belongs to an editor-local condition occurrence across Boolean edits; replacement documents and incompatible property changes retire it, while compatible property changes retain it.
An unsupported condition is an admission error. A recognized condition outside a kind's declared domain is
not-applicable/unknown, including under NOT; only proven true selects a hit. Withheld or incomplete evidence
cannot become false under NOT. True OR cannot bypass authorization of any referenced resource.

Resolve and authorize every resource leaf, including under NOT or an independently true OR, before candidates.
Unknown and not-visible resources retain their owner's concealed outcome; they are never Boolean false.
Collection, Zone and Realm resource references are request-only closed UUID operands. Stored saved/dynamic
resource references remain rejected, without recursion. No query-time account selector is added.

- Library uses existing viewer-self `owner.presence`, with the existing qualifying union in
  [owner queries](../library/owner-queries.md#presence), not all curated occurrences or an implicit account selector.
- Collection is `{collection:{id:UUID}}`, with no other selector. Manual membership is canonical eligible-occurrence
  EXISTS, unique despite duplicates; curated-only members absent Everything still match. Own dynamic reads use
  current authorized private facts and pins; another reader uses the complete currently disclosed published
  output, never curator-private predicate expansion. Own combined expansion consumes the same grammar limits.
- Agent uses the literal OR over the pinned release's actual `relation.group` credit roster, currently twelve
  roles. There is no family leaf. Its twelve leaves count in full admission. The captured literal OR is unchanged
  on continuation; a later release must not silently recompute that subtree.
- Zone is `{zone:{id:UUID}}`: only actual configured readable PAGE-LIST predicates at current head/release.
  It is not all membership, mounts, starter scope IDs or rendered samples. `TypeList` uses its actual type
  predicate; `SubjectList` uses its bound inverse links predicate, and a null page subject remains `subject:null`.
  Do not invent a generic filter for a nonrepresentable list. Unsupported unions return 422 before enumeration.
  Semantic maintains head/release-keyed compiled page predicates on configuration change: head plus at most
  sixteen compiled rows, not up to 256 raw descriptors re-derived on each request.
- Realm is `{realm:{id:UUID}}`: subjects discussed by currently readable linked discussion or review threads
  on its boards (both kinds participate), including granted protected boards natively. Raw `subject_thread` presence is not listing truth.
  Content checks current thread, opening post, board, place, subject reference and Access disclosure. Every Realm
  leaf requires current Realm read and ban checks, including under NOT. Ban is not a public-index predicate or
  public privacy-head fanout. A known-candidate batch alone is not a Realm-to-subject enumeration anchor.

  Content's `content/realm-subject-source.ts:createRealmSubjectSource` owns the native port and
  `RealmSubjectSource`, `RealmSubjectDisclosure` and `RealmSubjectMaintenance` types. Search consumes those
  exports directly. `resolve` and `current` check Realm read/ban and bind every disclosure dependency;
  `prefix` enumerates the complete linked discussion/review subject population; `match` distinguishes
  discussed, complete not-published, withheld and unknown. All operations share the caller's work ledger.
  Native observations are opaque factory handles: Search retains their object identity, including during
  revalidation, rather than cloning their visible Realm/revision locator.

  The request caller uses `createSearchScopeForService(service, actualLeafOptions)` and its
  `realm.prepare`, `realm.sourcePrefix` and `realm.evaluate` methods. Content exports
  `createRealmSubjectSearchSource` from its `index.ts` boundary and the default Search service creates it for
  each actual reader. Injected `realmSubjects` remain a test/composition seam, not a request operand. Search
  retains the source's opaque current observation only within its request-bound scope.
  Decision: retain Search's 100-candidate evaluation API by splitting into native batches of at most 32 on
  one unchanged caller root; raw preparation prefixes accept only 1–32 and retain Content's opaque frontier.
  Catalogue leaves use the existing native current matcher and the shared three-valued Boolean planner.
  The closed operand is admitted only by the request discovery parser; saved/dynamic filters reject it.
  Realm scope applies to Subject candidates only. Mixed-kind public index compilation still rejects it.

  Content composes its structural census, current disclosure and live maintenance in the request-bound adapter.
  Missing maintenance coverage or uncertain authority still returns typed unavailability and supplies no
  population or negative. Search consumes finite Content Realm prefixes into retained canonical candidates,
  refines the complete current text/catalogue predicate, then publishes first/next/final pages from indexed
  actual-name tuples. Raw prefixes are input only. Search refinement advances bounded 32-row prefixes under one
  fixed allowance; scoped facet discovery may consume at most 16 bounded prefixes per retained step and resumes
  the full raw frontier when sparse. Both paths reobserve the current Realm, subject identity, indexed tuple and
  catalogue predicate before disclosure. Unknown or withheld evidence remains unavailable, including under NOT
  or a true OR branch. Realm facet membership is evaluated against the same committed predicate as its rows.

  Decision: Realm-filtered Search defaults to canonical name order and supports explicit `name`; other sort orders
  stay unsupported until their retained native tuples are delivered. A `population_ready` observation remains
  preparation input only. No Home Space publication membership, `subject_thread` scan or known-candidate batch
  substitutes for Content's prefix. Native association, disclosure and maintenance behavior has focused owner tests;
  real production route, seeded-corpus and browser verification remain part of the integrated acceptance.

  Decision: Search owns Realm catalogue query, facets and continuation; Content owns native subjects-discussed
  membership/disclosure and community composition; Web keeps the shared page shell and mounts Search's section with
  the actual Realm identity.

  Decision: Realm catalogue visits bind the route's Realm before comparing query addresses, including anonymous
  readers verified by the installed session resolver. Canonical Space redirects preserve Search intent and keep
  shelf and work cursors separate. Continuations replace a single 20-row window; pending or failed reads retain
  only the prior rows, while facets and counts require the current response's aggregate proof.
  Decision: focused Realm entry, scoped-reader and recovery regressions pin that committed window, concealment
  and reader restart; no extra stories. Workspace typecheck and seeded or hydrated Realm matrix stay deferred.

- Review-backed Context is `{ratingQuestion:{id:UUID}}`, request-only with a server-resolved exact native
  definition revision. Original `definitions:read` precedes enumeration for every reference, including under
  NOT or true OR. A Semantic Subject, including a catalogue Agent, requires a live readable review of that
  exact Subject and a current readable opening revision citing the selected question. Review threads need
  their own qualifying citation and readable target; posts/replies also need their own disclosure. Accounts,
  Collections and ordinary discussions have no membership. Private votes, scores, credits, grain and attached
  reason targets cannot witness membership. See [feeds](../../services/kernel/src/content/feed-delivery.md#native-review-question-witnesses) for the
  same-primary kind/Space conjunction, independent witness threads, bounded choices and sparse frontier.
  The closed parser and native resolution bridge are implemented; native population/default feed activation
  remains unfinished. Existing engine admission rejects the leaf until that branch is installed.

Subject scope meanings do not automatically apply to non-subject kinds. Collection metadata is not its own
member, Realm/thread/post containment is not the subjects-discussed relation, and Zone metadata is not its page
population. Each future owner declares applicability before admission; undefined capabilities cannot broaden NOT.

### Geographic criteria

Catalogue Search accepts a closed `geo: {window}` operand alongside its existing filter. A window is a viewport,
radius, containing point, intersecting Earth GeoJSON region, or readable administrative Subject. Administrative
membership requires the current immediate parent adopted by the geographic directory and a disclosed location
for the result. It has independent meaning from a GeoJSON intersection. The saved rule and URL use the same
normalized operand capped at 16 KiB. [Geo query rules and coordinate limits](../geo.md#earth-api)

Geo admission requires the current direct `geo_read` platform grant and the caller's normal Search, Zone, or
Collection and Subject authority. Search can apply a completely proved small geographic cohort in the native
ranked query. For a larger or unknown population, it matches exact geography within the native rank's current
admitted Subject batches. Explicit `distance` requires a radius and uses exact native distance and Subject ID.
Search evaluates its other conditions and resource disclosure against each bounded prefix before forming a page.

Continuations bind the normalized request, reader, native rank or source cut and the geographic projection.
The native result rechecks Subject and Geo disclosure before exposure. Each Geo-qualified hit carries the admitted
location version. A map can batch-read only those Subjects and display only the matching immutable versions.
If a bounded geographic turn cannot prove a useful page or its end, it checkpoints the native raw position and
already selected Subject locators in existing Scope preparation and returns readiness. A retry with the same
request and current reader resumes that position. A configured Zone sends its existing private 202 continuation
after a checkpoint commits. A successful page rehydrates the selected Subjects and
rechecks the native Search and Geo cuts. Geo-bearing saved Collection rules remain private while Geo
requires a direct platform grant. Configured Zone lists keep their pinned source predicate and Zone revalidation.

Each preparation turn consumes at most three ranked or geographic windows. A geographic window seeks at most
two raw prefixes of up to 100 points or geometries. A completed turn may rehydrate up to 100 retained Subject
locators. Preparation expires after 15 minutes. A reader can hold up to 32 unfinished page records. Retried
requests reobserve the covered physical Search cut, the effective Geo validity cut, and the reader's current
Subject authorization. Current geometry disclosure and the explicit Geo grant still apply at output.
The Geo basis includes the latest effective location validity boundary. Passage of time can change eligible
locations without a projection write. Ranked cursors and retained checkpoints start a new cut after that change.

#### Scoped map clusters

Search and configured Zone pages opt in with `geoClusters: {viewport, zoom, limit?, cursor?}` on their
existing POST routes. Search sends the same Geo operand and catalogue predicates. Zone sends its authored
route and the strong `If-Match` revision from the displayed Zone page. The render viewport clips the
proved member selection after its native geographic and catalogue conditions have run. Use the cluster
cursor only with the same reader, selection, render window, and exact current cut.

The first supported cut proves the native selection exhausted with at most 100 disclosed Subjects. As
needed, prepare it in bounded Search turns and retry `503 index_not_ready` with the same request. A proved
101st current readable Subject returns the terminal `422 geo_cohort_limit` for that cut. The map can keep its
independently admitted list and exact pins. The problem body exposes no membership, totals, or cursor.
A successful private response contains only cells and their continuation. Aggregation uses admitted
immutable location versions and rechecks current authority before publication.

#### Evidence for retained cluster preparation

A Search Scope checkpoint binds the normalized member request, selected release and Zone, physical Search
coverage, Semantic identity basis, current reader, and Geo projection validity. A command that changes
Gazetteer adoption, source fences, or Subject disclosure advances the native outbox in the same commit.
A home can become unavailable with its outbox position unchanged. Reobserve the Semantic identity basis
before saving progress and before disclosing an aggregate or a terminal limit. Check current native pins,
including source and Subject authority, even while Core still contains the retired geometry. Search
coverage does not identify the Core relay's applied position. An adoption whose immutable geometry
version has yet to reach Core requires a separate projection acknowledgement to prove inclusion.

Keep CAS progress and its covered frontier on the existing Search Scope writer. A later capacity profile
must show that earlier admitted and excluded windows remain valid under one current owner cut, or replay
those windows with bounded private evidence before claiming exhaustion. A positive locator remains subject
to current disclosure. A denied or unresolved candidate provides no reusable decision. A changed cut
restarts from the original query; a signed cell continuation on an obsolete cut requires a restart.

Before increasing capacity, exercise a saved frontier across an earlier positive withdrawal, an earlier
negative becoming readable, and a source or Subject home changing ownership without incrementing its
outbox position. Hold the Geo relay across a native retirement and check the old projection with current
native authority. Race two same-cut completion attempts against the same CAS revision and require complete
membership or readiness. Keep the current cap until the cases establish both completeness and bounded work.

## Text and order

Keep actual `body.text` and [parseText](../../services/kernel/src/search/text.ts): 512 UTF-8 bytes, group depth 4,
64 leaves, phrases of at most 32 counted tokens, implicit AND, `|` OR, unary `-` and quoted phrases. Escapes are
closed to backslash, quote, pipe, parentheses and hyphen. Empty/whitespace-only input is typed 422 at `/text`;
omitted text differs. Bind raw validated text to the cursor without transport trimming, NFC or casefolding.

Catalogue text includes complete public labels, aliases AND descriptions. Keep `cjk_bigram_v2`: ICU NFKC_CF,
standard tokenization, Traditional/Simplified and Hiragana/Katakana folding, CJK bigrams and stopwords within
analysis. Preserve multivalue phrase boundaries and description-only matches. Native owner evaluation must
preserve this text, analyzer, phrase/Boolean meaning and ranking, not title-only, substring/ILIKE or private-corpus
scores. Private notes, progress and label names add no public text fields.

Decision: searchable names combine public display terms with every currently adopted public `schema:name` and
`schema:alternateName` value from the same native snapshot. Retain monolingual language metadata for evidence;
Semantic still selects display labels and canonical identity. Deduplicate exact name strings for indexing, keep
each value separate for phrases, and attribute highlights only to unique current source text. Evidence scans the
complete bounded native names, rather than refusing a valid match after 32 values; excerpt, span and page limits
remain unchanged. The existing 512-slot × 32-candidate source ceiling and native field limits bound traversal and
write bytes; no additional native read or catalogue replay is introduced. The unchanged mapping uses ordinary
bounded rebuild/certify/activate to publish retained names and default relay for subsequent title/alias edits.

### Retained cross-script query matrix

Source inventory: Bangumi `dump-2026-10-20.210332Z` subjects 10380, 51 and 84148; VNDB
`vndb-db-2026-11-04` `vn_titles` and `vn.alias` rows v2002 and v4. Resolve canonical UUIDs from the seed's
provider identities, never title equality: the VN, anime and manga remain distinct works. Run each query for
`en`, `zh-Hant` and `ja` readers; assert inclusion of the named identity, independent of other legitimate matches.

| Source identity | Exact accepted text                                            | Stored language                        | Queries                                     |
| --------------- | -------------------------------------------------------------- | -------------------------------------- | ------------------------------------------- |
| VNDB v2002      | 命運石之門; 命运石之门                                         | zh-Hant; zh-Hans                       | Each exact title and its quoted phrase      |
| VNDB v2002      | シュタインズ・ゲート; シュタゲ                                 | und (source alias has no language)     | Exact kana; しゅたいんず・げーと; しゅたげ  |
| VNDB v2002      | Shutage                                                        | und                                    | Shutage; shutage; Ｓｈｕｔａｇｅ            |
| VNDB v2002      | Mingyun Shi zhi Men                                            | zh-Latn for both Chinese source titles | `"Mingyun Shi zhi Men"`; `Shutage -CLANNAD` |
| VNDB v4         | クラナド; 团子大家族                                           | und                                    | クラナド; くらなど; 团子大家族; 團子大家族  |
| Bangumi 10380   | 命运石之门; シュタインズ・ゲート; シュタゲ; 石头门; 斯坦因之门 | zh for title; und for aliases          | Each exact value; 命運石之門; しゅたげ      |
| Bangumi 51      | CLANNAD -クラナド-; クラナド; 小镇家族                         | und                                    | クラナド; くらなど; 小镇家族; 小鎮家族      |
| Bangumi 84148   | シュタインズ・ゲート                                           | und (accepted schema:name)             | Exact kana and Hiragana fold                |

These selected work records have no Japanese-language kanji title; do not relabel Chinese Han names or invent a
Japanese spelling. Japanese kanji coverage uses an actual accepted title when the verifier's retained seed includes
one. For the above records, `ja` readers retain the available Japanese label or existing fallback; matching `und`
aliases do not become translated labels. VNDB v2002's `zh-Hant` label remains 命運石之門 for kana/Latin queries.
Decision: discovery rows keep every current alias language in native order; the Search row picks among them with
existing locale fallback, independently of the matched alias and of the requested label languages.

Integration verification owns real OpenSearch and production localized Search at 390/1440 in light/dark, including
mixed-kind rows and canonical destinations. Refresh affected Bangumi records through normal registration and
accept/adopt their new proposals, then rebuild through ordinary publication. Edit a title/alias through the native
command, wait for normal relay freshness, and assert the new text matches without stale evidence for the old text.
Retain the existing raw-query cursor binding, old-cursor behavior and current disclosure during publication lag.

Decision: `textField` defaults to this existing all-catalogue text; `credited_creator` is an explicit choice limited
to complete, currently public outgoing credits and remains part of query-share, facet and cursor bindings. The direct
discovery path serves it on credit-codec generations with producer-confirmed hits. Facet pages and kind refinements
retain the same nested predicate and qualifiers; bounded kind counts stay lower bounds and incomplete current
evidence remains readiness ([Search](../../services/kernel/src/search/README.md#credited-name-projection-consumer)).

Search composition injects `createKernelCreditSearchSource(pool, routeKey)` into its rated Subject source. Semantic's
`subjectSource` remains independent of Search, and the rated decorator only forwards the supplied producer to HTTP
and default-worker consumers; no second credit producer is introduced.
Decision: Search consumes that producer through `semantic/credit-search.ts`, never the Semantic barrel; writer-guard
receives `creditFormat` from callers; works-mode return hrefs stay in subject-visit-navigation.
Decision: credited works place selected kinds in AND leaf 0 so remaining-predicate kind counts keep the nested
same-credit text; a bare kind filter is not an admitted count leaf.
Decision: the fewest focused tests pin credited request/facet/share agreement, same-credit qualifiers, current
incomplete cuts, subject-family credit writes and works-mode role selection.
Decision: kind-count credited admission fixtures a discovery registry that lists the selected kind; text-only
admission does not consult entries. Works mode consumes published KernelClient credit request and hit fields.

Decision: public document text is an explicit `textField: public_document` choice; catalogue text remains the default
and the selected field is bound to opaque cursors.

Default remains relevance with text and name without text. Preserve today's relevance `_score DESC, id ASC`,
exact-name/phrase boosts, name, ID, public-Collection-count and both rating phases with their existing ties,
missing treatment and guards. Ordinary mixed Library/scope, tag, quantity over one million words and text
queries remain required; missing native text support does not make normal search permanently unsupported.

Every participating source must natively sort AND seek a versioned comparable PER-HIT total-order key from the
hit, query and identified ranking context. Include kind and canonical identity as deterministic global ties;
today's catalogue producer preserves its existing ordering. Equivalent owner ranking uses the same public text
and ranking context/statistics, not its private corpus. No raw BM25 versus PostgreSQL `ts_rank` comparison,
rank/set-dependent RRF, min/max or z-score direct keyset, per-kind round-robin or quotas. A formula without native
seek/equivalence evidence is insufficient. Complete authorized retained evaluation may supply the same order.

## Current authority and preparation

[Library preparation admission](../library/owner-search.md#native-preparation-admission) is the sole existing
owner exception: exactly ONE viewer-owned `collection.id` OR one positive viewer-self presence, never both or
several, may reuse Members GET derived preparation. The complete Boolean population must be eligible; a presence
inside OR does not authorize dropping the outside branch or constraining it to Everything.

Use the actual verifiedActor, `principalCommandIdentity`, native eligibility and `accessCommandAuthorization`
for `collection:read` on the ACTUAL resource and source home, including routing beyond four homes. Preserve same
viewer/source-home locality, own fences on viewer and at most two Accounts participants. Endpoint `subject:readGlobal`
admission is independent operationally; it grants no private preparation authority. A viewer string or an
Actor reconstructed from `account:ID` is insufficient; the verified request/deadline bridge remains missing.

Positive presence uses the REAL [Everything identity helper](../../services/kernel/src/library/builtin-identity.ts),
owner namespace/route and `['library.collection.builtin', 1, 'everything']`. Never fake an ID, materialize a
Collection or override Access. Native logical-owner read authorization as an operational input remains missing;
the derived ID supplies no permission. Presence, explicit Everything and Members GET reuse the same preparation
basis, quota, rate, dedupe and fences. Locators plus basis fit 4096 UTF-8 JSON bytes with no raw text. Retained
text enters shared-history custody/minimization and viewer erasure.

Foreign Collections NEVER prepare, even when co-located. Other shapes, negative presence, anonymous or string
viewers use direct admission and write ZERO derived rows/workflows. No new operational executor, queue, grant,
receipt, event, outbox, position advance or write permission follows. Admit a bounded direct plan, else an actually
authorized finite preparation, else 422 BEFORE enumeration. Missing producers and honest admission rejection do
not complete ordinary query capability. Successful pages fill the requested size or prove final exhaustion;
unchanged finite input must progress to useful pages, never endless preparation or empty successful continuation.

Public anonymous direct reads do not require authentication. Missing required credentials give
`401 authentication_required` with bare `WWW-Authenticate: Bearer`. Invalid, expired, revoked and pre-suspension
bearers give `401 invalid_credentials` with `Bearer error="invalid_token"` BEFORE route execution, without
anonymous downgrade. Verified suspended 403 is defensive only. Keep existing native suspension personas; do not
fabricate a valid suspended bearer.

The `/v1/subjects:search` route passes the verified request Actor, concrete Access instance, route key and fixed
deadline to its returned Search service. Search expands the filter against the active release, passes that pinned
filter and the same remaining work allowance into the service-bound Scope, and binds the current Scope basis into
Search cursors. A changed basis fails cursor admission before old hits can be returned; the existing invalid-cursor
response applies. The allowance covers preparation, scoped evaluation or ordered paging, and final currentness
checks.

The route-to-Scope bridge is delivered, but Library's native current owner Collection source and owner-leaf
evidence producers remain an integration dependency. Until those native producers supply current authorized
evidence, owner-scoped Search stays explicitly not-ready; Search never manufactures ready evidence or falls back
to a broader catalogue query.

Realm Scope exposes a bounded refinement step over Content's population port. Each step reads at most one
32-row native prefix, evaluates the entire current catalogue/Realm predicate with the caller's remaining work,
and returns preparation input only. Sparse input advances its native frontier; unknown or withheld evidence
refuses both the window and its successor. The factory retains the exact Content observation handles and
revalidates every resource even for empty output. These handles and refinement frontiers are factory-local;
they cannot be serialized into authority or used as public Search cursors.

Decision: finite Realm refinement uses one covering AND child and every covering OR child; unanchored complements
remain unavailable until a complete catalogue population source is connected.

The retained canonical writer and public page consumer must still be connected. They must atomically retain
refined identities with their native successor, deduplicate across windows, acquire actual indexed canonical-name
tuples after complete text/catalogue refinement, and reobserve all dependencies at final consumption. Refinement
input is not `ready`. Content's live disclosure adapter remains an integration dependency; native discussion,
review, protected grant, ban, withdrawal and hidden-reference outcomes and the 1x/4x/16x connected-source growth
measurements remain unmeasured until that adapter and the retained consumer are installed.

## Whole-query disclosure and Accounts discovery

Current authority protects the full query: membership, NOT, exclusion, order, zero-hit populations, counts,
labels/images/URL inputs and cursor information. Check original AND terminal eligibility, source/Collection
Access, consent, foreign dependencies and tuple fences. A returned-ID check cannot certify excluded rows.
Observe safety before execution and revalidate after all query/count/summary work, including a reduction that
arrives and is ACKed during execution. An old PIT plus a live repair ACK is not a safe queried observation.

Content reductions originate in Content's OWN authoritative transaction and register shared heads. Semantic
owns its selected-public-facet reduction log; Search owns refresh-visible dependent repair/ACK. The literal
Semantic-log port is not frozen for Content pending its actual native plan. Protection, unlink, move, removal,
takedown/lift and erasure cover every query dependency, including local/foreign and original/terminal support.
Protected associations stay native even when the Realm is public. Current Realm read/ban checks are separately
charged within existing work, not extra public privacy probes. Whole-query privacy producers remain missing.
Ordinary public lag remains 60 seconds healthy, readiness beyond five minutes; owner writes affect next read,
while privacy reductions are immediate.

Accounts discovery hits AND counts use exactly `state = 'active' AND NOT authn_fenced`. Any authentication fence,
including suspension, removes discovery from T; no field, reason or order reveals WHICH fence. Attribution by
`ids` presenting suspended as ACTIVE is separate. Pending, deleted and erased identities are not discovered.
Lifting a fence is ordinary publication; verification reversal is a field reduction.

First account text is ONLY handle and displayName; biography/links require a later Accounts decision. Catalogue
descriptions remain searchable. Never index email, credentials, consent, controller, birth date or preferences.
Account summary preserves the exact public `ids` identity item (`id`, `kind`,
`handle`, `displayName`, active public `state`, `automated`, `operatorId`), avatar under the profile guard and
verification while the actual agent read still returns that account. Exact handle treatment uses only the
ACTIVE claim, case-insensitively under the owner rule. Former-handle forwarding/`movedTo` serves direct lookup,
not search alias ranking. A catalogue Person may link an account only under that same agent-read guard.
Copies enter shared-history custody/minimization through the existing fixed identity
participant; fence, deletion and erasure remove discovery immediately, without ordinary projection lag.

## Global consumed frontier

Use ONE opaque last-CONSUMED frontier F. Seek every source strictly after F in the common order. Before consuming
or emitting the next candidate, every source supplies its next head or proves EOF; an unresolved source cannot
be omitted. Deduplicate canonical hits with equal keys while charging every supporting candidate. Prefetch does
not consume: discard unused buffers and re-seek F on the next request, never each buffer's last fetched key.
Consume rejected lookahead only when it reaches the global head, stopping before the next eligible unreturned
head. Unconsumed prefetched hits remain reachable. No false exhaustion or empty successful continuation.

For an unchanged identified observation, every unconsumed head is after F, so seeking after F loses no hit.
Live keysets do not promise a cross-database snapshot under arbitrary edits. Ordinary row writes do not change
order meaning or trigger registry-wide restart. Actual physical generation, comparator/producer-set or published
identity meaning changes retain `409 search_restart_required`; pending identity/currentness requires readiness.
Decision: confidential Search continuations bind the published identity-epoch digest with principal, operands,
operation and physical generation; canonical pages emit one terminal per maintained original-and-terminal path.
Search consumes published identity meaning and native publication types only through Semantic public entries.
Decision: published identity-basis digest reads live on identity-adapters/read via the mapping-read module so Search
does not import identity-basis or close a value-import cycle through semantic/read.
Re-resolve current resource heads, release and authority on every continuation within the fixed budget.

Preserve the confidential [Search cursor profile](../../services/kernel/src/search/README.md#confidential-cursor-and-bounded-name-sort):
8 keys, 2560 UTF-8 bytes/key, 3072 aggregate string bytes, 3584 serialized bytes and 4864 token characters,
15-minute expiry, constant decode attempts (currently two compatibility bindings), length rejection before decrypt
and zero-I/O decode. Bind raw request, viewer, languages, sort, release and static meaning; authenticate before
dynamic checks. Malformed/tampered/mismatched cursors retain 400; authenticated expired/changed context restarts.
Preserve all rating phase/question/population/prior guards. Hashes do not recover authoritative guards or PITs.

Research's compact six-plus-two keys at proposed Smax=2 derive 1877 aggregate bytes, 3536 plaintext bytes and
4760 token characters; these are capacity PROPOSALS, not native codec proof. Today's rating already uses eight
keys. Actual maximal control/non-BMP/score forms, observation recovery and current privacy must be measured.
No free public retained observation store follows: principal-class quota, global cap, expiry, custody and erasure
need actual authority before writes, including anonymous requests.

## Kind facets and generic hits

[Search facets](facets.md#kind-count-exception) owns the narrow count exception. Disjunctive counts remove
ONLY the designated kind leaf directly under top-level AND. Nested OR/NOT kind leaves and ALL other predicates
remain untouched; without a designated leaf the count query is unchanged. Authorize and budget that potentially
broader population separately. There is no AST distribution or removal of every kind predicate.

`{value, exact:true}` requires certified complete canonical membership. `exact:false` means ONLY a certified
positive lower bound displayed `N+`; unknown/unavailable is omitted or marked unavailable, never zero. No zero
lower-bound badge. Exact zero requires authorized complete absence. Count logical hits, not occurrences,
unchecked engine buckets, page length or estimates. Fixed maintained counters must match the exact population
and change atomically with membership/privacy; checked enumeration is exact only on complete exhaustion.

Metadata is a fixed bounded PAGE in configured order, never count order: data kind ID, localized label and icon.
One More types control uses metadata continuation without excluding unshown kinds from hit search. For a
designated kind leaf, recompute counts from the bounded disjunctive query on each hit or metadata continuation,
and revalidate its current disclosure before presenting them. Only distinct current canonical rows are positive
lower-bound evidence; unavailable evidence stays unavailable and zero is never inferred. Changed conditions
retire the prior cursor and count work.
Later metadata can have unavailable counts. K_page=8 is a research proposal pending first native measurement,
not a frozen output/engine allowance. Existing property/value facets and public totals remain count-free. Facet traversal belongs to the current refinement query; a repeated opaque cursor preserves accepted values, stops further paging and offers the existing restart action. Failed reads remain retryable.
Result Type browsing keeps the initial eight options and one replaceable eight-option continuation window;
selected off-window IDs submit once, and count evidence belongs only to the accepted initial options.
A mounted query allows at most 32 successful continuation reads; cycles, duplicate progress and exhaustion offer
an explicit return to its accepted initial directory, preserving selection and without claiming a fresh checkpoint.
Local restart resets traversal history but does not renew that mounted query's 32-read budget.

Every hit has a generic base sufficient to render/link without an additional read: canonical ID, registry kind
and localized kind label, title label with actual BCP47 language, optional currently public image plus aspect
class, and public canonical URL inputs. Kind summary extends this with approved catalogue description/type,
Collection description, Realm/Zone context or readable thread/post excerpt and context. Unknown newly configured
kinds render the generic base. Inaccessible parents, erased text and private counts cannot supply fields.

## Cost

Every operation uses [Filtered lists budgets](filtered-list-cost.md#budgets), without per-source/kind/leaf allowances.
Charge fixed metadata, authorization, counts, cursor, failed/rejected/duplicate/lookahead/discarded work and rereads.
These are acceptance obligations; native SQL, Access and engine feasibility are not established by this adoption.

### Condition admission and resource resolution

- Touches: complete text/condition trees, pinned credit roster, resource identities/heads/release, current Access,
  own private expansion or foreign published output, compiled Zone pages/readability, Realm read and ban.
- Bound: parsing is linear in bounded request bytes; expanded 32 leaves/depth 4/OR 16/in 64/qualifiers 4 apply.
  Resolution shares 16 fixed points, 64 fixed examined rows and the page statement ceiling with ALL fixed work.
  Zone head plus at most 16 compiled page rows replaces raw descriptor enumeration. Overflow returns 422 before
  candidate enumeration, without truncation. Re-resolution on continuation has the same budget.
- Growth check: 64/512/4096 catalogue, owner history, Collection, mount, board/thread and configuration populations;
  fixed rows/points/statements, logarithmic blocks, expanded 32 admitted and 33 rejected with zero candidates.
  Maximal supported compiled Zone and changing current authority must fit the same fixed terms.

### Mixed subject read

- Touches: native positive anchor and remaining predicates, complete text, Collection membership, compiled Zone,
  Content candidate disclosure, original/terminal eligibility, source/viewer Access and summaries.
- Bound: direct candidates `c <= min(600,6s+3)`, three rounds, `2*remaining+1` candidates/round; six engine searches
  including counts, at most two/round; three owner seeks, at most one/round. Points `16+8c`, SQL rows `64+16c`,
  six blocks/budgeted row, response `16KiB+4KiB*c`, request `64KiB+1KiB*c`. One read uses at most 12 SQL statements
  per backend; composed pages use `8+4R_reads`, `R_reads<=16`, sum slots<=128 and ONE caller connection/backend.
  Composed maxima remain 816 candidates/6784 points/14080 rows/96 searches. Each distinct other-reader Collection
  output is a ready-result read: `2s+2` candidates/two index reads. Agent is ONE indexed EXISTS per candidate over
  the pinned roster, not twelve probes or a statement-list scan. Realm requires one multi-home batch/backend/round
  on the PAGE's caller connection: at most 201 candidates TOTAL across homes and both kinds, within 256/call,
  at most four thread checks TOTAL/subject INSIDE eight points and at most three rounds. Unknown remains unknown
  under NOT. A real Realm-only anchor requires public prepared listed projection or actually authorized native
  enumeration; a known-candidate batch cannot substitute. These Realm native producers remain undelivered.
- Growth check: 64/512/4096 credit/noncredit statements, manual/dynamic/published members, compiled lists and Realm
  boards/threads/homes/backends, including granted protected boards. Measure large-owner/sparse-text AND
  many-text/small-owner, full scope/tag/quantity/text, descriptions/aliases/phrases/default order, all sorts/depth,
  unknown OR/NOT and full/final pages. Prove bounded advancing progress when the first four threads fail and the
  fifth is eligible, without silently declaring absence or returning endless unknown.

### Realm projection and drain

- Touches: public listed subject/Realm/thread associations; link/unlink, revise, move, protection, removal,
  takedown/lift, erasure and visibility reductions originating in Content's authoritative transaction/shared heads.
- Bound: thread changes follow the owner's bounded linked subjects; board/Realm fanout uses paged retained
  frontiers, linear total in affected threads, never synchronous request fanout. The SAME whole-query privacy
  observation covers 4096 homes once/page: two SQL statements, `64+2*(behind homes+changed homes)` rows. No head
  vector or per-Realm/board/thread safety probe. Separately charge native membership/current read/ban; bans do
  not fan out public heads. Projection/dependency rows enter erasure inventory and bounded reclamation.
- Growth check: 64/512/4096 boards, threads, linked subjects and Realms; bounded steps/linear total, crash/replay,
  local/foreign original/terminal dependencies, NOT/exclusion/order/zero-hit populations, old PIT after live repair
  and reductions arriving/ACKed during execution. Actual served share must not fall as reduction rate grows.

### Preparation and maintenance

- Touches: authorized complete public/owner evaluation, structural owner directory, text positions/provenance/rank
  input, compiled Zone predicates, dependency indexes, activation/catch-up, retained frontiers, erasure/reclaim.
- Bound: existing step ceilings: 1000 input keys/candidates, 1000 result writes, one frontier write, eight points/input,
  `64+16*input` rows, 16 SQL statements/backend, four searches, one connection/backend, four MiB response. Stronger
  Library 100-row steps still apply. Total is linear in finite relevant input; replay rereads at most one step.
  At most 32 live owner outputs, 24-hour idle expiry; public one current/one building generation per admitted
  definition, not permission for a per-request public store. Private owner preparation requires the exact
  authorized one-owner exception above; it grants no protected Content preparation authority. Public preparation
  retains its existing admitted-definition authority. Config changes maintain compiled Zone rows; new-query
  release admission resolves Agent roster, never mutating captured literal OR. Subject text copies update holders
  in paged steps; changed dependencies
  locate affected definitions through indexes. Storage includes heap/TOAST, all indexes/positions, MVCC/WAL,
  abandoned generations and cleanup; directory/result/frontier/intent copies require custody and viewer erasure.
- Growth check: 64/512/4096 inputs, holders and dependencies; bounded steps, linear total, interruption/replay,
  coherent complete activation, source withdrawal and behind-frontier changes. Verify same-basis dedupe, actual
  routing beyond four homes, native eligibility/fences and zero writes for unauthorized shapes. Fixed finite input
  must settle useful pages without skipping unexamined potentially better-ranked hits.

### Mixed-kind ranked page and kind counts

- Touches: actual physical read inventory, comparable native seek streams, global frontier/dedup, whole-query
  privacy, summaries, configured metadata and initial broader disjunctive count evidence.
- Bound: no new allowance. Native composition must fit 12 SQL/backend for one read or `8+4R_reads` composed,
  16 reads/128 total slots, existing round/candidate/engine/Access/byte ceilings and one connection/backend.
  S counts distinct physical reads induced by the request, not configured kinds or registered stores. Each
  independent Collection output consumes actual reads/slots even on the same database; sixteen OR outputs
  remain sixteen reads until an actual indexed coalesced producer replaces them.
  Research Smax=2, C=2 and K_page=8 remain PROPOSALS until first implementation measures the complete envelope.
  Its proposed one merged read requests n slots once; internal fetches share that read's envelope. Independently
  invoked reads retain composed accounting. This planner boundary is not an implemented source or allowance.
  Proposed staging fetches `n+1` from each of two sources in separate rounds before consumption, then shares
  `2r+1` across competitive exhausted buffers in round three, where r is unfilled slots. It derives `H<=4n+3`
  for n=1..100, proving candidate algebra, not native SQL/Access/engine bounds. Every round still fits at most
  two engine calls and one owner seek, including rating phases and any split refill. All heads/EOF are required
  before consumption; no equal per-kind share substitutes for dominant-source top n+1.
  The proposed count plan permits only one physical enumeration when round three is spare, at most
  `min(C,2r+1)` raw candidates TOTAL across kinds: a full page permits ONE, not two. Never reset remaining slots
  to buy count work. Hit refill makes C=0/unavailable; broader count source sets that do not fit also give
  unavailable counts. Fixed maintained evidence must fit the same fixed/statement/byte budget. Count source,
  SQL, engine and privacy work share the envelope; no match-linear direct aggregation, repeated continuation
  counts or `terminate_after` fiction about sparse/shard iterator work. Unresolved hit work cannot become a short
  successful page; direct/prepared admission and useful finite progress remain required.
- Growth check: Search owns the merged-page native capture using Performance's harness at 64/512/4096. Measure
  actual S=1 and proposed Smax, n=1/2/20/100, dominant kinds, overlap/rejects, all sorts/phases/depth, Collection OR
  read multiplication, source failure and broader count authorization/privacy. Include common-page 16 reads/128
  slots. Grow matches/corpus/history/configured kinds independently; record iterator steps, raw candidates,
  SQL examined/removed rows, blocks, Access, bytes, retention and cleanup. At logical ten million matches only
  exact fixed maintained evidence, capped fully checked witnesses or unavailable counts are admissible. Rare
  unseen kinds are unavailable, never zero. Measure cursor maximum/recovery and prefetch continuity too.

## First implementation slice and native delivery gaps

Implement today's `subjects:search` kinds through the existing type condition, kind facets and generic base,
with growth proof. This document does not change runtime, types, routes, tests or immutable templates. The first
S=1 producer must stop discarded `track_total_hits:10000` via a NEW versioned hit template/parser with total
tracking disabled and omitted-total handling; immutable v2 stays unchanged. Preserve complete payload validation,
shards, final generation/privacy checks and separately measure overflow aggregation. Disabling totals alone
establishes no iterator bound. Capture whole-tree/all-shard `next_doc_count+advance_count` for relevance, name,
ID, Collection count and both rating phases, first/deep/sparse pages, with matches, corpus and history independent
at 64/512/4096. Actual native contradiction reopens the precise Cost decision, not another prose review round.

Required missing producers and their native failing/unsupported cases are:

- Search: versioned count-free hit producer, comparable multi-source planner, global cursor and merged-page capture;
  currently no heterogeneous stream proves dominant-source top n+1, exact ties, rejects/refill or maximal recovery.
- Semantic with Search: complete public text/rank/currentness and whole-query reduction/repair seam; description/
  alias/CJK/phrase/default-rank conformance, exclusions and an old PIT after repair remain required native cases.
- Commerce with Search/Semantic: structural directory, equivalent owner text/rank, finite complete evaluation and
  activation/custody; both sparsity axes, manual-only members, label/history-only presence, original/survivor
  disclosure, interrupted activation and paged text-holder updates remain required.
- Commerce with Search: owner/Collection count evidence; private, manual, dynamic and foreign published
  populations need exact counter/privacy atomicity or fully checked witnesses, without exposing owner facts.
  Existing exact subject-Collections counters certify only their own population, not arbitrary query counts.
- Accounts/Access with Commerce: actual logical Everything operational authorization/native source eligibility;
  more-than-four-home routing, same-viewer fences and OR branches outside Everything must be tested. Search with
  HTTP/Access owns the verified request bridge; anonymous/string/foreign cases must write zero.
- Content: multi-home Realm batch, real Realm-only subject anchor and Realm/thread/post result/count producers;
  201 total candidates, both kinds, four checks inside eight points, fifth-eligible progress, protected grants,
  unlink/move/takedown/erasure and ban under NOT are still native requirements, not delivered bounds.
- Accounts: account discovery text/result/count producer; active/unfenced hit-count equality, every fence at T,
  pending/deleted/erased absence, active exact handle, avatar/verification guards, distinct Person/account hits
  and shared-history erasure need native cases. Attribution reads do not supply discovery enumeration.
- Search with Semantic/Commerce/Content and Zone owners: configured registry/summary/metadata and truthful count
  evidence. Grow kinds without per-kind queries, render unknown configured kinds without extra reads, prove
  designated-leaf removal, exact/lower-bound/unavailable evidence and whole broader population privacy.

These cases are future native delivery requirements, not tests supplied or passed by this documentation change.
No invented callable ABI closes them. Full Scope, original acceptance and main/root gates remain unchanged.

When a reader corrects or removes malformed shared-search filter input, clear `cursor` because either change alters the hit set.

Decision: the default discovery relay dispatches native events to their owning producer before routing UUID
identities. Unrelated handle events have handle-string subjects and do not invalidate Search documents; Space
invalidation keeps its native event resolver instead of passing through Subject UUID routing. Search consumes
that resolver through Community's public Space-discovery entry and retains only Spaces whose routed identity
belongs to the current relay partition.
