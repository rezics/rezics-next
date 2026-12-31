# Current list presentation facts

[Kernel Semantic](../README.md)

Use a selected work’s current evidence when preparing cards for Search or recommendations for Home. Preserve the relevant release and candidate identity through final disclosure.

`readListPresentationFacts({pool,access,actor,routeKey,deadline}, originals, {languages}?)`, exported
from `semantic/list-presentation.ts` and `semantic/index.ts`, returns a `CopyWorkListPresentationResult`
keyed by original ID. Each visible result carries the terminal ID and a record of `CopyWorkListFact` arrays.
Library and Search share the [schema for each disclosed value](../contract/summaries.ts).

The server supplies the trusted 32-byte route key. The reader rejects more than 100 **raw** originals
before I/O, counting duplicates. Invalid, unknown or independently undisclosed originals or terminals
produce null. A visible subject with complete evidence and no selected representable values produces
`facts: {}`. Missing or changed native identity/source proof produces `semantic_not_ready` (503);
the existing deadline classification remains `deadline_exceeded` at HTTP boundaries.

The active immutable release is resolved once, with its current activation rechecked before return.
Generic reads use the actual terminal Type's effective `listPresentation.keyFacts`, at most four
properties and three distinct actual values per property. Releases without hints have no fallback.

Search cards with descriptions and no requested property list can opt into `bookCounts`.
For an original Book or Edition, read the same holder's released single-value character, word
and chapter counts in the existing slot batch, including its closing proof. Each count needs
one disclosed, non-deprecated, exact nonnegative integer with unit `1` and no withheld candidate.
Keep the four-property limit. Reserve room for authors, date and the Edition's Work first,
then active count ranges and finally other counts or page count when applicable. The filter
supplies only property priority. Never display a bound or a related record's amount.
Prepared cards bind their count profile to the private publication. A mismatch uses the
ordinary current reader.

Live Search cards with `bookChoices` may reserve one remaining property for a direct Book genre
after its first length, or the Edition's own released language code before inactive counts. One
genre locator can supply one current, labelled, unredirected Concept. Apply the same
[qualifier and disclosure checks](../book-topics.ts) as the separate public preview. A withheld,
stale or unlabelled first value never triggers a replacement seek. Keep the four-property limit
after disclosure. Exclude this live profile from prepared cards and the sampled preview.

Search can request `bookCardDetails` independently, pinned to its release digest and activation head.
The public Zone preview takes one locator each for keywords and genre on up to four sampled Books.
[Book result tags](../../search/docs/requests.md#book-result-tags) take a short keyword prefix
in one batch of up to 20 original Books and Editions. For target-keyed relations only, additional exact addresses can put
a selected tag before the prefix. Read its current Global slot in the same batch and require the
statement itself to name the requested Concept. Apply the same provenance, visibility, spoiler
level zero and label checks to every candidate. Redirected holders or Concepts cannot supply tags.
For an Edition take the first raw locator for each released translator, publisher and distribution
format. Require the exact visible target and its admitted Type. Apart from an explicit spoiler level
of zero, qualified statements stay in the full context. Never refill a missing or withheld property.
Neither mode contributes to stored cards or changes the card's ordinary fact selection.

For [one Work’s Editions](../../search/docs/works-and-credits.md#editions-of-one-work), the
`workEditions` choice reserves all four slots for the Edition’s language, distribution format,
publication date and publisher. Use only released public fields. Select format and publisher
independently of the first credits in the work context. A public label and an admitted target Type
on the original item are required. Skip redirected holders, withheld fields and spoiler-qualified
links above level zero. No missing value can come from the Work, the query or a title.
See the [batch bounds](../../search/docs/cost-queries.md#live-book-and-edition-choices).

Global Detail display uses the same addressed batches. For each expanded slot it also reads the latest rejected candidates up to the remaining display limit, excludes selected IDs after the limit, and applies the current visibility witness to the selected and rejected facts together.

`effectiveGlobalSlotFactsBatch` reads up to 256 addressed slots on each existing snapshot.
It folds compact history in log order, reads expanded candidates in adoption order, and checks
candidate disclosure in batches of up to 256 under the public statement audience.
The existing Search statement and Fact formatters supply item, time, quantity
and patterned-code values. Quantity facts keep exact decimal text, without rounding.
Items independently resolve and authorize both original and terminal; unavailable items supply no
ID or label and are not replaced by later values. Only actual current label facts are filled.

Relation prefixes use the existing ordered outbound index solely as bounded locators. Their native
checkpoint must cover the source revision's own write position. For initial Book inventories
without an editorial position, [an empty range proof](../list-pristine-books.sql) requires the links
checkpoint to equal the current active owner's epoch and head on each observation. The visible Book
must still have only its original creation, a current selection state and no redirect, statement,
candidate, selection slot, selected value or outgoing link. A lagging consumer or any missing proof
keeps the list unavailable. This read never advances the checkpoint or assigns a write position.

A locator may retain the revision that last changed its link. Its revision must be at or before
the current source revision and its security revision must match. Values come from the current selected slot. Unrelated later partition
positions do not make a finite unaffected source wait. Before disclosure, the closing observation
rechecks originals, terminals, selection, provenance, consent, accounts and source fences. Source tuple
fences retain the native security revision, including an absent fence observation. There is no
reusable authorization verdict, cached native time, whole-subject hydration or all-home sweep.
Each observation binds its routed keys and active logical homes in one physical snapshot for up to 100
keys. Native Subject Access evaluates the page against visible security revisions prepared independently.
A physical-pool list reader observes the admitted original mappings inside the original authorization
snapshot. A terminal already admitted on that same snapshot can supply its current selection and provenance there. The reader independently observes additional terminal IDs. When the combined original, terminal and related keys fit one page, the final snapshot confirms
the original and item mappings, authorizes every requested identity, checks the terminal facts
and fills the related labels. Each role compares exactly the fields it consumed initially, including
absent and denied outcomes. Larger dependency sets retain the separate bounded collections.
For a fully mapped page, the opening snapshot also records the active epochs and title-input revisions
of its source, control and immediate-terminal homes. The closing snapshot confirms those stamps and
the selected directory state and native registration transaction, including its PostgreSQL writer XID.
A missing or changed stamp, directory or registration requires the full mapping evidence comparison.
Identity support jobs always use the full comparison. Item mappings, permissions and Subject headers
retain their closing reads. For terminals whose facts were observed on the opening snapshot, the
reader can reuse the selected bodies when the database restore lineage, their covered home epochs and
title-input revisions, the current headers and the ordered slot inputs all match. The reader still
checks the live relation prefix and its checkpoint before reusing a body. A changed or missing
observation uses the complete fact read.
Relation checkpoints and provenance retain the home of each exact Subject. Account states and exact
source fences share a physical snapshot when their combined dependencies fit one page. Larger sets
retain bounded reads for each owner. Both observations remain part of the final currentness check.
Each observation binds its routed keys and active logical homes in one physical snapshot for up to 100
keys. Native Subject Access evaluates the page against visible security revisions prepared independently.
Relation checkpoints and provenance retain the home of each exact Subject. Account states and source
fences have independently bounded pages and remain part of the final currentness check.

Commerce still owns attaching these facts **beside** `subject` on FULL members and checking the
returned terminal against its selected member. This helper adds no summary fields or HTTP endpoint.
Web consumes the existing exact Fact shape. Unpublished identity changes remain honest readiness
failures until the identity owner's native mapping/publication work completes; no fixture seeds a
successful mapping or participant receipt.

## Published Book search cards

The Semantic worker takes ordinary Book creation, revision, merge, Subject visibility and statement
visibility events from managed effects delivery. Its private card packet serves exact anonymous language
orders for English, Traditional Chinese and Simplified Chinese. Search reads cards by ranked original and
uses exact live assembly for a missing or ineligible profile. The retained page checks the current
Summary and List inputs, Access, covers and lookahead before disclosure. The stored List result contains
display facts and equality digests for native closing evidence.
The existing bounded sweep can upgrade a packet's language profiles at the same Source position and
active definition release. The profile revision records the publisher's attempt. If the added profile
cannot fit or close its live owners, the publisher can retain the existing three profiles under the same
byte, authority and account-custody checks.

After independent Summary and List admission, a page of original Books with scalar facts and no related
label or item mappings can [close three List reads](../book-list-scalar-close.ts) on the same final snapshot. Each
current header, home revision, mapping guard and ordered scalar input must match. For each Book, the
links checkpoint must cover its write and the complete present Global range must end within eight
rows with no requested unfiltered relation. A ninth row, an uncovered write or another uncertain
input returns to the ordinary readers. The statement still checks selected historical authors,
consent, retraction and active account homes. The reader compares every account's state, fence and
minimum epoch with the published observation. The page remains bounded to 100 Books, 512 relation
requests, 256 selected revisions, 100 accounts and 64 KiB of arguments. Source dependencies,
independent publication and metered reads keep their own checks.

B diagnostic `mxnhf12c-0a6505e8` observed one statement in place of three on mounted First and Next.
The [native card case](../../../test/semantic/book-card-publication-store.test.ts) fenced the author after
preparation and rejected the card. For one tagged Book with a word count, four balanced pairs of 16 fresh
preparations and closes after warmup reduced mean elapsed time from 12.86 to 8.63 ms and process CPU
from 5.77 to 4.70 ms per close. Elapsed time improved in all four pairs and CPU in three. These timings
cover Summary and List in a one-connection fixture and exclude Search ranking and HTTP.

Publication compares the event's source position within its epoch and current restore lineage. A later
publication or retirement takes precedence over an earlier delivery. The worker rechecks the packet on
the receiving transaction before it replaces the payload and its indexed account ownership in one commit.
Ordered account row locks serialize that write with the Access erasure barrier. The local Semantic
erasure workflow deletes bounded pages through the owner index before it advances local cleanup.
A delete of the Book's native Subject cascades only to its derived card and ownership rows.

## Retained Kind Type dependencies

Collection presentation no longer derives a dominant Type. An unset choice uses each member's Type hints immediately;
an explicit owner choice supplies Collection presentation. Neither journey waits for `kind-type-evidence.ts`,
per-viewer audience evidence, preparation or kind currentness. Explicit Type/catalogue publication and real Semantic
subject disclosure retain their existing contracts.

The native dependency helpers and retained immutable bodies remain available to shared callers and cleanup. Their
existing original/terminal disclosure checks, same-home transaction binding and writer fences still apply when
invoked. A retained body cannot renew a permission or restore a principal.

## List presentation cost

- Touches: at most 100 raw originals, native current identity/control points, original and terminal
  Access/source headers, active Type metadata, at most four configured properties and three output
  values per property, their bounded selected slots, exact candidate/revision/author/consent/account/tuple points, bounded related
  identity/label fills and the same finite dependencies at final currentness. Compact slot logs and
  expanded selections retain their existing native 33-log/32-selection limits; these reads and any
  withheld or unrepresentable candidates are charged, not free hydration.
- Bound: O(k log N) point and ordered-prefix work in the admitted page/slot/value neighborhood;
  no subject-history, unrelated population or full-degree scan, no cross-partition join and at most
  one held native backend. Existing point, byte, row, statement and caller deadline limits remain.
- Growth check: `test/semantic/growth-list-presentation-facts.test.ts` uses the shared inclusive
  native capture at unrelated subject/statement/history/account/tuple populations 64/512/4096 and
  requested widths 1/8/100. It charges Access, identity, selection, related, fence, reread, failed
  attempts and native race restoration/relay work; every observed relation uses the actual strict
  greater-than-eight-pages access-path guard. Native privacy cases are in
  `list-presentation-privacy.test.ts`; released book/film/recipe and withholding cases remain in
  `list-presentation-facts.test.ts`. Verify native execution and quantitative fit independently.

### Standalone public Books responses

The [catalogue adapter](../../search/http/catalogue.ts) can open List on the anonymous Summary
snapshot for 1–100 distinct, fully disclosed original Books from an exact Book query with
descriptions. The installed guest reader, actor, pool, deadline, requested IDs and Types must match.
The Summary rows prove visibility for the native permission formula on that snapshot. Its activation
must match the request's digest and head, including when no row survives. Only the observed activation
and an active route-zero home on that same snapshot replace the List pointer read. An activation
change requires a Search restart. The singleton language query remains restricted to one Subject.

Capture the guarded self mappings and selected facts before Summary commits. Release the connection
before foreign preparation and publish only the result of the ordinary List close. A changed close or
`semantic_not_ready` withholds optional facts. Mixed Editions, incomplete disclosure, derived readers,
metered work, composed pages, previews and missing mapping guards keep the independent List path.

For a warm First or Next page of 20 such Books in English, count SQL statements including transaction
controls from response fill only. Assume stable guarded self mappings, covered editorial writes and
no media, selected values, links, account dependencies or fences. Ranking, admission, the route's
initial release and the final Search checks have separate costs.

| Observation | Independent | Shared |
| --- | ---: | ---: |
| Summary including representative slots, requested language, Access and homes | 9 | 9 |
| List opening including homes and headers, mapping and relation checkpoint with scalar heads | 8 | 3 |
| List close including fresh floors, Access, guarded headers, relation checkpoint and current release | 8 | 8 |
| Total with editorial write positions | 25 | 20 |
| Total with pristine creation proofs on both observations | 27 | 22 |

The warm Summary pointer replaces the separate visibility read. Sharing saves five statements per
response by removing the opening release and floors query, permission time and formula, BEGIN and
COMMIT. These are source counts. The [focused case](../../../test/search/book-summary-opening.test.ts)
compares both paths with a disclosed count and checks a security revision change before closing.

## Qualified list work context

`readListPresentationFacts(..., {workContext: true})` supplies Search. The default supplies generic facts to Commerce.
[Home](../../content/feed-delivery.md#subject-introductions) uses
`prepareListPresentationFacts(..., {recommendation: 'introductions'})` for a bounded set of Subjects.
The reader selects the Global About slot and the released name and language properties needed for language
fallback. It retains at most one exact Post revision per Subject. Content checks publication, the Subject link
and reader access before using a candidate. It repeats those checks for the selected page and publishes the
body only if the Semantic observation still confirms the same selection.

The existing `recommendation: 'authors'` read requests optional credits for up to 20 selected creative
works. For Books the same relation packet includes the released `schema:keywords` prefix. At most
four raw locators per property enter the packet. The four **selected slots per work** go first to
authors, including their lookahead. Up to three remaining slots can supply tags under the same
[direct link, label and spoiler rules](#current-list-presentation-facts) as Search. No refill or
per-Book lookup runs. Author and qualifier identities take precedence in the existing 100-key pages.
Skip optional tags that would require another mapping page or push closing reads past one page.
Credit and tag availability never decide admission.

The complete Search plan uses the following selection rules. It reads the current terminal Type's admitted credit properties,
forward order/derivation/world/membership/association properties and time properties. The Type owns each category;
no credit graph or inverse traversal runs. Exact candidate, originating immutable release, revision, rank, main value
and that candidate's qualifiers stay together. Only current original AND terminal disclosure supplies related IDs,
Types and labels. Account, consent, retraction and exact Source-tuple fences apply before projection, and the same
finite observations (including selection bases and all locators) repeat before return. Default Search repeats that
native reader again before its retained execution's final publication observation.

Preserve explicit unknown/no-value and unsupported values; withhold an entire category if a selected
statement or any examined item/qualifier/lookahead is concealed, so no concealed identity or cardinality is emitted.
Empty, unsupported and unavailable are distinct from withheld.
Work-only pending or unavailable identity mappings make their category unavailable; they do not change the
independent generic-fact availability contract. Concealed targets still withhold their category.
The wire is documented in
[Search](../../search/docs/works-and-credits.md#qualified-work-context-in-discovery-v1). A fourth disclosed candidate establishes bounded
overflow without a guessed destination. MusicAlbum stays a work. The current release has no MusicRelease or
MusicRecording; the optional Type-identity seam recognizes those exact Types only if Semantic later releases them.
No definitions, detail reader, relation writer or index are added here.

### Qualified list work context Cost

For k <= 100 raw original keys, immutable Type admission bounds each subject to 104 properties. The existing ordered
Global outbound range seeks `(route, subject_id, property, context_id, filter_value)` and reads LIMIT 4 per relation
property, at most 384 locators per hit. Its checkpoint must cover that source's write position, and each locator must
match current source revision/security. These rows are locators, never qualifier authority. Across the whole hit,
only four creator and four association candidate locators open selected slots; generic facts independently retain
three locators for each of four configured properties (at most 12). All time/descriptive slots add at most 96 more
addresses, giving a conservative ceiling of 116 slot resolutions per hit per observation. Each 256-slot batch reads
the current heads and compact histories together. Candidate and disclosure queries accept up to 256 selected entries
at a time. Each resolver retains the existing 33 compact log / 32 selection bound (3,828 compact log rows or
3,712 selected rows per hit). Exact provenance reads
are grouped by native home and chunked at 256 candidate/revision keys. No history or degree-dependent scan occurs.

Only four statements per category reach related preparation: at most 12 mains plus 48 qualifier item keys, plus
12 generic item keys = 72 raw related keys per hit / 7,200 per page. Each key independently resolves original and
terminal (at most 14,400 related headers) through full-key batches of 100 grouped by native home. Labels use the
existing finite native label reader. Account and Source-fence points are deduplicated from these finite source and
related observations; source fences retain their native 100-tuple chunks. Every checkout closes before foreign
preparation or another home. The staged list reader captures originals, terminal selection/provenance, related
identity/labels, accounts, fences and release activation. Its finish operation recollects the entire basis and
releases the page only on agreement. Search takes two observations of this finite set. Suggest takes a third
observation at its final gate when it uses the staged display to assemble suggestions. Serialized delivery is separately bounded to three entries per category,
four qualifier facts per statement, one 256-byte localized label, 16 KiB per hit and 256 KiB per page. There is no
per-I/O pricing protocol or second writer. Native and mounted-route growth/acceptance remain deferred to integration.

Explicit inverse credit groups retain the original disclosed assertion even when it has no qualifiers. Their optional
`creditSlot` supplies current slot identity only; it grants no operation and carries no draft. A concealed slot-key
qualifier never becomes an unqualified correction slot. Other unqualified inverse groups remain compact. The same
batched current-statement and summary reads supply this projection; it adds no row hydration or history scan.

The response bound follows the existing native 100-row link cap and statement admission: one main Snak, at most
16 qualifiers and 16 references with 16 parts each, hence 273 Snaks per row. Let A be the maximum UTF-8 JSON
size of an admitted Snak under its released value schema and native input budget, S the existing disclosed-summary
bound, and F the fixed assertion/reference/slot framing. The credit payload is bounded by
`100 × (273A + 257S + F)`: each row has one holder summary and related entries drawn from the existing 256-ID
summary budget. This is a response ceiling, not another truncation rule. Explicit inspection adds one keyed revision
read with its existing finite change/reference budgets; correction adds one existing exact-holder/Context authority
projection with at most three Subjects. Neither operation grows with obsolete history or unrelated Subjects.
