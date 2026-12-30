# Chapter discovery

Contents opens on the original ordered directory. Its search panel reads chapters only after the reader enters
a title or chooses a filter. The default directory keeps its jump, neighbouring entries and eight-row reveal.

## Native reads

The two public reads share [closed contracts](../../../../packages/composition/src/chapter-discovery.ts).
The [client](../../../../packages/client/src/chapter-discovery.ts) accepts the current reader and abort signal.
Every request supplies the parent Context, an ordered language preference and a spoiler ceiling of 0, 1 or 2.
Subject and statement permissions still apply. Never persist a private response as public navigation state.

| Operation | Purpose |
| --- | --- |
| `POST /v1/subjects/{id}/chapters:search` | Return matching placements in directory order. The page defaults to eight entries and accepts up to twenty. |
| `POST /v1/subjects/{id}/chapters:facets` | Return distinct disclosed choices scoped to the same chapter population. Open a selector with its own predicate omitted and the others intact. |
| `GET /v1/subjects/chapter-kinds` | Read the public reviewed chapter type vocabulary for editors, including kinds unused by this book. |

Use `scope.kind = catalogue` for the holder's direct placements and `volumes` for ordered series
memberships followed by each member's placements. An exact return uses the holder, placement statement and,
for a volume, the membership statement. Repeated titles, printed positions and Chapter IDs are allowed.
`hosted` also requires `catalogueId`, `revisionId` and `sourceRevisionId`. Only approved reader links with
a currently disclosed publication, occurrence and exact body can appear. An ambiguous placement needs an
explicit `rezics:chapterPlacement` on the reading link. The original Web directory still includes unlinked
occurrences. A reader link never substitutes for permission to open the text.

[Edition comparison](../../../../apps/web/src/features/catalogue/literary-reader/README.md#finding-and-comparing-editions)
uses separate unfiltered catalogue windows. Align only the disclosed Chapter IDs. An entry without a match
cannot establish that another edition omits the chapter. In hosted search, the publication association
establishes the holder. Use the [shared placement rule](../../../../packages/composition/src/chapter-discovery.ts)
with that holder’s current memberships. Only one exact qualifier can select a repeated placement.
Duplicate, mistyped or unknown qualifiers cannot act as implicit links.

## From a published reading to its Chapter

Use `exactReading` on a hosted search to find the first verified placement in directory order.
Supply `occurrenceId`, one of `targetPostId` and `targetDocumentId`, `targetRevisionId`, `targetSha256`
and the selected `language` when present. Omission means the body has no selected language.
[Content](../content/chapter-discovery.ts) checks the holder's current association and access to that
release and body on every request. A historical release can still qualify. Ordinary hosted browsing
uses the current publication.

[Match the exact selection](chapter-discovery-match.ts) before choosing a preferred link. Two occurrences
can cite the same Post at the same revision, even on one placement. Return the first verified match
immediately with `next = null`. Only an exhausted search can return an empty final page.

The [Web reader](../../../../apps/web/src/books/reader/chapter-record.ts) can first verify a return hint
or probe two entries at the hosted ordinal. The 21st hosted item might be printed as 100 or be third in
a tie. Either can fall outside the first twenty hosted results. The fallback uses the same four windows
of twelve placements per request and retains one cursor, with no accumulated results. Traversing n
placements takes O(n) candidate visits plus indexed seeks. A transient failure retries the same step.
[Reader navigation](../../../../apps/web/tests/hosted-book-chapter-record.test.ts) and
[native publication](../../test/content/hosted-chapter-releases.test.ts) cover sparse preparation,
duplicate occurrences, release changes and withdrawal.

## Match rules

Combine the supplied dimensions on the same placement. Search the localized title after Unicode compatibility
normalization and case folding. Use the ordinary printed-position jump to navigate by number.

* `placementKinds` accepts any selected reviewed Concept on this particular `rezics:chapter` assertion.
  An omitted kind carries no classification. Independently published side stories keep their work identities.
* `filter` accepts positive `schema:keywords` predicates from the shared statement grammar. A single
  `in` selects alternatives. Separate clauses under `and` require all of them.
* `characters` selects any or all of the supplied Characters. Admit a direct appearance on the Chapter,
  or a holder assertion whose own `wdt:P518` points to the Chapter. Keep scoped appearances on their
  exact part. Check the current rank, spoiler level and canonical subject on each assertion.

A missing annotation means the reader has no recorded match. Return matched IDs and their admitted labels
without inferred cast, total counts or chapter bodies.

For each [batch of up to 100 distinct statement locators](chapter-discovery-source.ts), the
[current relation read](current-relations-read.sql) tests retraction by route, Subject and candidate
independently of consent, moderation and record lifecycle. The first matching retraction suffices.
This adds at most one indexed existence probe per locator inside the same statement. Neither a stale
link nor an unchanged adoption can restore that candidate to a filter or facet. An independent
disclosed assertion can still supply the same Concept. [Bulk withdrawal](docs/cost-writes.md#sourced-bulk-write)
also removes the stale locators, which otherwise consume the expansion limit before eligibility.

## Character trails and stopping points

Search with `characters.match = all` for shared appearances. Redirects that collapse two selected
Characters to one cannot satisfy that selection. For each matched person, `matched.appearances`
identifies one current `schema:character` statement and its holder. Prefer a statement with a
nonempty reference, then an assertion on the Chapter. The `cited` flag only describes the presence
of a reference. These are independent appearance assertions. A shared scene, conversation or
relationship needs its own evidence.

For a recap, send `through` on [chapter search](chapter-discovery.ts) with the Chapter Subject,
membership statement and printed decimal position. Use the direct `catalogue` scope, spoiler
threshold zero and `characters.match = all` alone. Facets and other predicates cannot probe
the checkpoint. A work, edition and volume have independent orders. Never carry a checkpoint
across them or infer completion from reading history.

Each request verifies the exact disclosed stop by one inclusive indexed seek before evaluating
any saved witnesses. A missing or moved stop gives `not_found`. Traverse backward from the selected
placement, including that placement followed by at most 63 earlier entries in the first window.
Compare the exact decimal sort key, Chapter ID and statement ID again on current placement reads
before expanding their evidence. A second entry at the same number can be later than the stop.
Return only exact person IDs and their appearance evidence, with no aliases, labels, titles,
classifications or prose. The chapter label is empty with language `und`. A source opened from
the recap makes a separate disclosure decision.

## Bounded continuation

A request walks at most four native windows, each with up to 64 placements, or 12 for published readings.
The relation reader checks ordered membership and current adoption. Batched property and holder-part seeks
collect at most 1,200 candidate references per window with a 256-reference property bound. An excessive
expansion returns `unsupported_query`. Pending native coverage remains retryable.

On HTTP 202, pass `next` into `cursor` for search, or the first requested facet's `cursor` for facets.
Keep the rest of the query unchanged. The opaque checkpoint binds the viewer, subject, effective release and
selection. The two encrypted [relation seeks](docs/relation-visits.md#context-relation-page)
fit within 360 characters each. The frontier with its optional resume ID and three facet boundaries
uses under 1,024 bytes. Up to 22 supporting locators use at most 64 base64url characters each plus
21 separators (1,429 bytes). Both keys together fit the existing 3,072-byte limit independently
of compression or repeated identifiers. Resumption rereads the
evidence under current disclosure. An invalid or expired cursor requires a fresh search.

For HTTP 200 each returned facet has an independent continuation. Request that field alone with its
original size and text, or advance multiple fields together. A combined request shares a twenty-choice
page budget equally. Choices use canonical ID order so repeated appearances across windows yield one
entry. The authenticated search cursor resumes at the first unreturned placement. The final page has
`next = null`.
