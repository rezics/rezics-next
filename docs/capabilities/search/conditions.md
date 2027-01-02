# Universal search conditions

[Search](README.md) · [Source predicates](sources.md) · [Facet values](facets.md) ·
[Execution](../../../services/kernel/src/search/discovery-query.md)

## One request and configured kinds

`POST /v1/subjects:search` accepts [distinct request shapes](../../../services/kernel/src/search/http/search-request.ts).
Omit `representation` for the Subject response. Use `representation: "discovery-v1"` for a single
ordered sequence across admitted result kinds. For [release groups](../../../apps/web/src/search/results.md#release-child-windows)
use `release-groups-v1` with separate child cursors. Select multiple kinds as alternatives inside
one condition tree. Keep one hit continuation. The kind directory has its own cursor.

**Result types** selects exact kinds. A catalogue `type` condition also has the released subtype
semantics. Home and exact-result chips use **Type**. Changing a vertical adds released meaning
and presentation. It must not require the browser to combine result sets.

The [active registry](../../../services/kernel/src/search/discovery-owner-registry.ts) identifies
the available producers, applicable predicates and summaries. Deduplicate on kind and canonical
identity. A catalogue Person or Organisation and a verified Account may both match. A Realm uses its own
identity. [Space](../../products/model.md#spaces) contributes no separate result. Use current owner disclosure for every field and destination.

| Result                  | What can match                                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| A released Subject type | Public catalogue text, kind, released type and applicable semantic conditions.                                                   |
| Account                 | Current handle and display name. Check [Account eligibility](publication.md#accounts) for both hits and counts.                  |
| Public Collection       | Public text and kind. The [directory](#second-scope-producer-boundaries) has its own selection and order.                        |
| Review                  | Public review identity and disclosed opening text. Replies and ordinary discussions are outside this result kind.                |
| Realm                   | Approved public metadata and kind. A [Realm filter](sources.md#subjects-discussed-in-a-realm) instead selects catalogue entries. |
| Template                | Published title, description and use tags for the selected public personal edition.                                              |

Metadata kinds participate only with their ready owner adapters. Use the same admitted set for
population, metadata and cursor binding. A registered label, point lookup or checked subset
cannot establish a complete producer. See the [native kind table](../../../services/kernel/src/search/discovery-query.md#kinds-and-applicability)
for ownership and [current opening rules](../../products/scope.md#public-systems) for access.

## Second-scope producer boundaries

For a [public Collection directory](../../../services/kernel/src/search/collection-discovery.md)
request, select only the Collection kind. `collectionDirectory` admits the presentation kind
(including `mixed`), canonical curator and contained Subject, with `recent` or `popular` order.
Omit text, general sort, Realm, kind page and designated count leaf. Search owns indexed
selection, order and continuation. Library proves disclosure, curator, current curated membership
or selected complete public dynamic output, recency and follower counts. A card preview cannot
prove membership. A private working rule must never enter the index.

Content owns [Review](../../../services/kernel/src/search/review-discovery.md) and
[Realm](../../../services/kernel/src/search/realm-discovery.md) disclosure. A hidden parent cannot
supply ranking or an excerpt. A template keeps its identity across editions. Recheck the selected
published revision, platform availability and active unfenced owner. Withhold private drafts,
Realm templates, definitions and participant data.

[Global rating order](../../../services/kernel/src/search/docs/rating-order.md) uses the
standard public question, eligible figures, active population, frozen prior and unrated phase.
A Realm requires its own admitted native population, authority and prior, even for a public
Realm. Keep its figures out of the public index. Missing population evidence requires readiness.

## Conditions and resource meaning

Use the [released grammar](../../../packages/filter/README.md#admission-and-saved-filters).
Admit the entire expanded tree, including saved and authorized private predicates. After exact
deduplication the limits are 32 leaves, depth 4, 16 alternatives per OR, 64 values per `in`
and four qualifiers per statement. Reject excess work before candidate enumeration.

- Authorize every referenced source first, under NOT and even when a different OR branch is true.
- Reject unsupported syntax. A valid leaf outside a kind's domain proves neither polarity.
  A Subject-only statement under NOT cannot select an Account. An independent true branch can.
- Missing or withheld evidence cannot establish a negative. Do not drop a branch, widen the
  request or reveal the existence of a concealed source.
- For admitted word, chapter and character counts, test the current value on the selected holder.
  A missing or withdrawn count satisfies neither a range nor its negation. An explicit zero is a
  value. A current count outside the range satisfies its negation. A complete current tag set
  can independently prove that a particular tag is absent.
- Keep original typed values, units and qualifiers on the same statement. Follow
  [source rules](sources.md) for private membership, saved filters and geographic windows.

### Game genres

Use a [released visual novel filter](../catalogue/games.md#find-a-visual-novel) as the Subject
search's saved condition. Its preview explains which Game must carry the classification and
which release supplies the date. The reader verifies those links against current public facts.
Keep **Next** available on an empty checked page with a continuation. A missing genre never
qualifies a game by title, source catalogue, installation or file format.

### Book character bands

Guests and ordinary accounts can filter Books by their own recorded character count.
Use the Subject response of `POST /v1/subjects:search`. Send a two-child `filter.and`
with `{"type":{"in":["schema:Book"]}}` and one [band](../../../packages/filter/src/book-character-bands.ts)
or a flat `or` of two to five distinct bands. Each is a `rezics:characterCount` statement with
a `quantity` range, unit `"1"` and inclusive decimal strings. Omit the unbounded endpoint.

| Characters | `gte` | `lte` |
| --- | --- | --- |
| Under 100,000 | — | `"99999"` |
| 100,000 to under 200,000 | `"100000"` | `"199999"` |
| 200,000 to under 500,000 | `"200000"` | `"499999"` |
| 500,000 to under 1 million | `"500000"` | `"999999"` |
| 1 million or more | `"1000000"` | — |

All five require a recorded count. Remove the band group and keep the Type alone to include
Books with unknown length. A Book cannot borrow a count from an Edition. Basic text is optional.
Omit `sort` for default relevance with text or name order without it. Keep `languages`,
`descriptions`, `limit` and all conditions unchanged when passing `next` as `cursor`.
See the [agent example](../../../apps/web/public/agents/skills/rezics-subjects/SKILL.md#choose-exact-book-character-bands).

Custom endpoints, extra predicates, explicit ordering with a band, scopes, facet previews and
property selections remain subject to the existing Search and Advanced Search grants.
Editing counts and saving filters keep their own permissions.

### Concept-valued statements

Use one Concept per leaf so each choice can independently include descendants.
For example, construct a statement with its released scheme and optional qualifiers.

```ts
const leaf = { statement: { property, in: [id], concept: { scheme, includeChildren: true }, qualifiers } };
```

Omit `includeChildren` for an exact match. When true, require the selected Concept and the
complete retained descendant closure in the chosen scheme. Express inclusion and exclusion
with normal Boolean operators. A released tag weight is a quantity qualifier
`{property, range: {gte?, lte?, unit}}` on that same tag. Keep its source metric and spoiler
evidence attached. Never combine values from separate assertions.

At `/subjects/:id/:slug/concepts` keep the fixed Concept, property, scheme, released work
kinds, descendant choice, spoiler threshold, additional conditions, admitted name or rating
order and continuation in the localized visit. A tag chip carries its actual property and
readable qualifier. The weight form changes `tagQualifiers` and resets hit continuation.
Put selected kinds directly in the outer AND for [kind counts](facets.md#kind-count-exception).
Each committed filter, order or page has its own history entry. Preparing and unavailable reads
preserve the selected ID, scheme and mode. Retry only on explicit action for that query or
identity. Distinguish refusal, unsupported metadata and release restart.

### Change a criterion

In the [condition editor](../../../apps/web/src/search/criteria.md#filters-and-condition-authoring)
preserve unfinished numbers by occurrence through Boolean edits. Keep an item value only across
properties with the same released target set. Confirm before clearing incompatible values or
resetting inverse direction to direct. Compare both complete conditions. Cancel keeps the
original. Replacing the occurrence, draft, metadata, reader or locale retires confirmation.
Unsupported inverse ranges remain visible for explicit repair.

Keep an empty group visible until repaired or removed. Name an unlabeled saved filter by its
exact ID. Focus an error's field, nearest group or summary in that order. During text composition
reserve Enter and Escape for the editor, including `isComposing` and key code 229. Apply the
complete draft after composition. Replacing the request or locale retires language drafts.
Correcting or removing malformed shared input resets the hit cursor.

## Search introductions

Use **Search introductions** or `POST /v1/subjects:searchAbout` to search text in a
selected public `rezics:aboutPost` revision. Submit the preferred language and up to 24
whitespace-separated literal alternatives. The result links to the exact revision when
the post supplies the evidence. Set `includeNames` to also consider catalogue text.
A `filter` always applies. An `alternativeFilter` expands the text match to include
matching catalogue conditions. Normal advanced admission applies to both filters.

Keep every operand unchanged when following `nextCursor`, including on an empty page.
The [native reader](../../../services/kernel/src/search/docs/documents.md#search-within-selected-about-posts)
rechecks current publication, selection and visibility before returning an excerpt.
The [scene picker](../catalogue/open-music.md) consumes this same API.
No model is required for literal search.

## Text and order

[Text admission](../../../services/kernel/src/search/text.ts) distinguishes omission from empty
or whitespace-only input (`422` at `/text`). Limit UTF-8 text to 512 bytes, group depth to
four, leaves to 64 and phrases to 32 counted tokens. Use implicit AND, `|`, unary `-` and
quoted phrases. Escapes cover backslash, quote, pipe, parentheses and hyphen. Bind the validated
raw text to the cursor before analysis.

Index current public labels, aliases, descriptions and adopted `schema:name` and
`schema:alternateName` from the same source snapshot. Deduplicate exact strings, preserve
language metadata including `und`, and keep phrase boundaries between values. Retain
`cjk_bigram_v2` with ICU NFKC_CF, standard tokenization, Traditional/Simplified and Kana
folding, bigrams and stopwords. Highlight only current attributable text. Select localized
display independently of the matching alias. Private notes, progress and labels supply no
public text or ranking signals. Check the [installed analyzer](../../areas/search/runtime.md#installed-analyzer-acceptance)
and [served titles](../../areas/search.capabilities.md#find-the-right-book) separately.

`textField: "credited_creator"` requires text and complete public outgoing credits. Apply up to
four same-credit qualifiers. Keep them in facets, sharing, kind refinements and cursors. Missing
creator coverage requires readiness. Do not combine this choice with Collection directory or
Realm selection. See [credited names](../../../services/kernel/src/search/docs/works-and-credits.md#credited-name-projection-consumer).
[Public documents for a Subject](../../../services/kernel/src/search/http.ts) use
`GET /v1/subjects/{id}/knowledgeDocuments`. The mixed parser accepts no `public_document` text field.

Default to relevance with text and name without it. Preserve descending score and ascending ID,
exact-name and phrase boosts and the owner's missing-value rules. The
[mixed parser](../../../services/kernel/src/search/discovery-request.ts) admits ID, name, relevance
with text and rating only for the designated tagged-work shape. Catalogue, distance, Collection
and Realm orders have separate admission. Each participating source must seek in the same total
order with deterministic identity ties. Independently normalized engine scores, per-kind quotas
or the intersection of private IDs with a public top page cannot establish that order.

### Book title results

For literal text in relevance order, group matching Editions under an independently matching
Book in ordinary mixed Search and in the literary Type family that includes both Books and
Editions. Keep each Book at its own rank. A current name or alias on the Book must contain
the title phrase. A description alone cannot stand in for a title. Unrelated Works keep
their own results even when their names coincide.

Keep a visible Edition at its own destination if only its title matches, the current
`schema:exampleOfWork` target is uncertain or the Book does not independently qualify on
the same observation. Keep ISBN, explicit Edition, Work-only and additional criteria
unchanged. Apply numeric conditions to the record that owns them.

## Global consumed frontier

Seek strictly after the last candidate consumed in the common order. Each source must expose
its next head or prove exhaustion before consumption. Count duplicate supports and rejected
candidates even if only one canonical result survives. Do not advance past a prefetched row
until it reaches the head. Leave the next eligible unreturned row available for continuation.

Return a full page or prove exhaustion of the identified observation. Otherwise retain finite
progress or report unavailability. A live keyset has no cross-database snapshot guarantee.
Recheck authority and release for every page. Pending identity or unsafe currentness requires
readiness. A changed authenticated generation, comparator, producer set or published identity
requires `409 search_restart_required`. A malformed, tampered or wrongly bound token gets 400.

Use the [confidential cursor](../../../services/kernel/src/search/docs/requests.md#confidential-cursor-and-bounded-name-sort).
Bind operation, raw request, principal, language order, release, sort, registry, physical
observation and identity epoch. Preserve rating phase, question, population and prior. Reject
excess length before decryption. Decode with bounded attempts and no I/O. The limits are eight
keys, 2,560 UTF-8 bytes per key, 3,072 aggregate string bytes, 3,584 serialized bytes, 4,864
token characters and 15 minutes. A digest alone cannot recover the underlying observation.

## Kind facets and generic hits

[Kind metadata and certified counts](facets.md#kind-count-exception) have a separate traversal.
An unseen kind remains eligible for the hit page. A generic result needs a canonical identity,
registered kind and label, a title with its actual language, canonical destination inputs and,
when disclosed, an image with aspect class. Use approved owner summaries for additional facts.
Do not synthesize a missing summary from private fields, erased content or a hidden parent.

## Cost

Admit the complete [physical read plan](filtered-list-cost.md#budgets), including authorization,
hydration, count work, metadata, cursor handling and every discarded fetch. Each independently
invoked Collection read consumes its own slots even on the same backend. One read gets a single
allowance across all its producers. Never reset remaining slots to create a count budget.
Report unavailable counts when the broader population cannot fit.

Measure first, deep and sparse pages with one dominant kind, overlapping candidates, missing
owners, source changes and page sizes 1, 2, 20 and 100. Vary corpus, matches, history and enabled
kinds independently. Include worst-case cursor encoding and continuity across prefetch.
[Three-scale checks](filtered-list-cost.md#three-scale-checks) and
[native observations](../../areas/search/runtime.md#measure-the-work) determine whether the actual
composition fits. A limit on returned rows alone cannot establish bounded engine or SQL work.
