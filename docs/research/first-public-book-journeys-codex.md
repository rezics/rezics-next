# What should a reader be able to do on a second visit?

2026-12-14 · J2 and J4 · Source reviewed at `83cceb0a010dd`. This is a product hypothesis
and an audit of the evidence available to [Performance](../development/performance/product-serving.md#which-book-visits-count).
[First public scope](../scope.md#public-systems) owns release inclusion.

This study addresses investment in the book experience. The [shared index](../architecture.md#reusing-the-common-index)
has independent requirements across kinds, including classification, ratings and reviews.

**Recommendation.** Give a reader a reason to keep a personal library before the community
is busy. A person who has already found a book should be able to find the same edition again,
read what is available, and return to the right place even when the author has published
another chapter. A contributor should be able to improve that experience once for many
readers. Test whether people actually return for it before buying more indexing capacity.

## A book can be useful in three different ways

Imagine two works with the same title. One has a translated edition and no hosted text.
The other has a serial in two languages. A friend links to an older chapter. A club has
corrected the name of a character. The next morning the author posts an update.

| Intent | What would count as success | What would break trust |
| --- | --- | --- |
| Find and keep the translation | Recognize the work, verify author, language and edition, save the intended identity and reopen it on another visit. A bibliographic record can fulfil this task. | Merging two works by title, substituting a printing or promising text the service cannot provide |
| Read the serial | Follow a direct link or open an eligible publication, turn the page and save a passage. Reopen that passage on another device. Offer the latest release as a separate choice where available. | Moving the position into a different translation or silently replacing an older passage with the latest text |
| Understand or contribute | Inspect the character and the source of the correction, follow a permitted discussion or reply and return to the passage. A club can keep its own selection. | Requiring a club to publish, showing a spoiler or private source through a public link, or losing the place in the book |

The [product overview](../README.md) and [independent journeys study](product-first-architecture-codex.md)
also allow a discussion without a book, a cited entry without a community and a publication
without a catalogue entry. Preserve those entrances. Connecting them is valuable when it
saves a person from reconstructing context. Test that claim by asking a reader to explain a
character's role and then resume reading. Opening three pages alone proves very little.

**Supply matters.** For a collector the relevant inventory is identifiable works and editions.
For a reader looking for text it is the subset with an accessible publication in an acceptable
language, plus directly shared publications reachable without a catalogue entry. An author
needs a dependable way to publish, correct and withdraw the intended revision. Editors need
a cited correction to survive subsequent updates. These are different measures of coverage.
A million imported titles would give no lower bound on the number of readable chapters.

## What other products and reader research suggest

* [Open Library](https://openlibrary.org/dev/docs/api/search) can surface different editions of
  the same work depending on the language and query. Its [reading log](https://openlibrary.org/help/faq/reading-log?show_page_status=1)
  supports planning and tracking books. For REZICS, verify the identity on the shelf as well as
  the relevance of the first card. A language preference alone cannot select a saved body.
* [Kakuyomu](https://kakuyomu.jp/guide/read) distinguishes shared reading history across
  devices from following a work for updates and unread counts. Ask separately where readers
  stopped and what has changed. Keep the existing explicit save and privacy contract.
  [Readium locators](https://readium.org/architecture/models/locators/) illustrate why a position
  needs a resource reference. REZICS also needs the exact release, occurrence and language.
* [Bogers and Petras](https://www.sciencedirect.com/science/article/pii/S2543925122000973)
  compared controlled descriptions and social tags on over two million records with more
  than 330 book requests. Each approach missed aspects of complex searches. Keep a
  known-title lookup, a constrained request and a recommendation from another reader as
  separate tests. A single filter benchmark cannot rank these needs.
* A [Qidian and WebNovel comparison](https://golemlab.eu/publications/chr2024_qidian/index.html)
  found interest in characters and story development across both language groups, alongside
  differences in discussion. A [Wattpad study](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0226708)
  observed reactions and explanations tied to individual paragraphs. These are reasons to
  test passage-to-context navigation. They do not establish demand for compulsory social
  features, a particular interface or an assumed fraction of REZICS traffic.

These sources describe other populations. The internal evidence below is from code and
controlled fixtures. We have no representative first-public supply count, cohort retention,
reader interviews or author workload measurements in this review. Confidence is high in
the routing distinction and low in any forecast of which activity will drive return visits.

## What the previous tests actually covered

I ran the [Web request builders](../../apps/web/src/search/search-request.ts) and the
[public Book](../../services/kernel/src/search/request.ts) and
[anonymous Book view](../../services/kernel/src/search/discovery-request.ts) shape checks
from the same checkout. I followed the [application selection](../../apps/web/src/search/search-application.ts)
and [HTTP dispatch](../../services/kernel/src/search/http/routes.ts). These are source
observations. No request was sent, cursor redeemed or production grant inferred.

| Input to the ordinary Web builders | Result request | Why it matters |
| --- | --- | --- |
| Browse Book, enter a title with Book selected, continue that query, or select Series or Edition instead | Subject request, 20 slots, exact type filter, no representation field | All five examples match the public Book shape. The [Books entry](../../apps/web/src/books/catalogue/README.md#discovery-and-reading) hands off to Search. |
| Untyped header text, or a Book title with only a word-count range | Discovery, 10 slots | Neither example matches the two special shapes. Check actual grants before scoring availability. |
| Anonymous Book title with a direct keyword and a word-count range in unit 1 | Discovery, 10 slots | With an admitted term and clauses, this matches the special Book view. Its publication proof is separate. |
| Word-count edit, keyword edit and the pre-hide name query in the [recovery fixture](../../services/kernel/test/search/freshness-recovery-user-cases.test.ts) | Direct Subject requests, two slots, ID or name order | None has the simple public Book shape. The recovery test is useful for the specific dependency path. |

To reproduce, use a plain title such as 夜車 and `["zh-Hant","en"]` as display languages.
Start with `facets: {}`, type `schema:Book`, and no sort. Vary one input per row. Check
`bookCatalogueSearchRequest` first, then `discoveryRequest` for the default mixed path.
For the combined example use one UUID literal under `schema:keywords` and
`{"gte":100000,"unit":"1"}` under `schema:wordCount`. Inspect the resulting request with
`hasPublicBookSearchShape`, `requiresAdvancedSearch` and, for Discovery, `isBookViewRequest`.
The [Source attachment](../../services/kernel/src/semantic/public-filter-source-binding.ts)
selects separate published and mixed coverage. The same endpoint does not imply the same work.
The [startup fixture](../../apps/web/tests/native/search-startup.host.test.ts) can exercise
the header on the Books page. Record the submitted form and actual body in addition to the URL.

The [receiver study](../development/performance/product-serving.md#incremental-catalogue-receiver)
established that one direct hide could settle for several attached filters on a fresh,
opted-in store. It also reproduced three failures with ordinary settings on both the control
and candidate. Neither result measures how often a guest can use the Book form to choose the
right edition. Preserve the failures as regressions to investigate in their own scope.
Do not widen the public grants to make the diagnostic run succeed.

## Where time went when the reader returned

I recomputed two earlier A observations from each of
[the first recorded pair](../development/performance/models/private/bceae7a/continue.csv)
and [the second pair](../development/performance/models/private/63ca37d/resume.csv).
The [driver](../../apps/web/tests/native/hosted-book-resume.host.test.ts) waits for the
exact Continue link, installs observers, then measures activation through a verified
paragraph. The subtotal adds the two measured intervals and excludes setup between them.
Desktop includes fresh sign-in. Phone starts in a new tab. These are four visits across
two revisions, with different starting conditions.

| Revision and start | Link ms | Activation to paragraph ms | Measured subtotal ms | Before activation | Position request as share of subtotal |
| --- | ---: | ---: | ---: | ---: | ---: |
| bceae7a phone | 2,173 | 916 | 3,089 | 70.3% | 3.3% |
| 63ca37d phone | 1,617 | 962 | 2,579 | 62.7% | 5.5% |
| bceae7a desktop | 20,491 | 936 | 21,427 | 95.6% | 0.5% |
| 63ca37d desktop | 24,092 | 1,000 | 25,092 | 96.0% | 0.5% |

For each completed phone or desktop row, divide `link_ms` and `positions_ms` separately
by `link_ms + paragraph_ms` before rounding. Even granting the entire position request
as removable serial time would save at most 143 ms here. The measured delay before the
link includes work outside Library. Separate sign-in, session restoration, document startup
and the actual Library read before assigning a cause. Never trade away proof of the owner.

The [chapter comparison](../development/performance/web-visits.md#does-a-faster-part-path-help-the-reader)
also removed 72 SQL submissions on each Next without establishing a faster stable paragraph.
All four sessions lacked proof on the final changed-publication visit. Close that observation
gap separately from timing. The existing [mixed workload](../goals/performance.capabilities.md#product-mix)
has no dedicated save-to-next-visit family. Keep its original denominator and add an
independent return observation before drawing conclusions about reading.

## The smallest decision worth funding next

Use **one retained, approved environment and two visits**. Start with the existing
[release sequence](../scope.md#release-sequence). Reuse the [edition and reading journey](../development/performance/web-visits.md#j2j4--edition-paragraph-and-return)
and [author and guest checks](../development/performance/web-visits.md#j5-and-j6--author-and-guest-observations).
Keep fixtures clearly separated from contributed inventory. These are proposed diagnostics.
The existing [acceptance criteria](../goals/performance.md#acceptance) remain in force.

1. **Inventory before timing.** Have an editor identify same-title works, a translated
   edition, a catalogue-only title and a serial with two releases. Include an ambiguous
   lookup and a genuine absence. Record expected identity, language, accessible publication,
   eligible reader and provenance independently of the index. Count missing supply against
   the reader's goal, and test retrieval separately on known eligible items. Preserve unknown
   or unavailable as distinct from absent. Use private evaluation data for withheld cases.
2. **Visit one.** Ask a guest to find a named edition and a separate reader to choose by
   description. Use the normal grants, Books form, header or a shared link as appropriate.
   Confirm the exact destination and an independent shelf read after saving. For an eligible
   hosted work, verify readable text, a chapter turn and a private saved paragraph.
   Record the first point of failure, including abandonment, wrong work, empty page, refusal
   and failed sign-in. Preserve every planned attempt even when an earlier failure blocks it.
3. **Between visits.** Ask the author to publish an update. Check the author's readback,
   the guest link and fresh search independently. Have an editor correct a credit. In a
   separate run revoke a referenced source while publication is delayed. Keep denied
   results out of cards, text, snippets and return links. A legitimate withheld result
   passes the safety check but cannot count as a successful read.
4. **Visit two.** Without supplying a search phrase or the original URL, ask each reader to
   return on another device. Observe which entrance they choose. Score exact shelf recovery
   for the collector, and the saved release, language, occurrence and block for the reader.
   Separately ask what changed. A correct response can offer a current destination without
   silently substituting it. Repeat with a different account and verify isolation.
5. **Test demand independently.** With consenting participants, first ask about the last
   book they actually tried to find or return to and the workaround they used. Observe one
   unprompted task before giving scripted tasks. A prompted second visit measures usability.
   Measure voluntary returns in a separate agreed observation window, keeping collectors,
   serial readers and authors distinct. Count eligible people once and report invitations,
   starts, first successes, returns and losses. Avoid storing private query or passage text.

For operations, track editorial minutes per corrected work, author failures per attempted
release, the age of the oldest unresolved publication and withdrawal, cleanup after a
restart, and human interventions per incident. Report CPU, bytes and retained rows per
completed journey **including the cost of failed attempts**. If none completes, report
the loss and raw work. A low average cannot cancel a disclosure failure.

| Observation that would change the priority | First owner and action |
| --- | --- |
| People name works missing from the approved set, or the requested language has no text | Editorial and Content verify coverage and how authors can supply it. Further ranking work cannot supply a missing release. |
| A direct link works but the corresponding eligible title is unavailable through Books | Search and Web isolate the first failing request and check the exact publisher, grant and cursor. Reconsider shared maintenance only if publication debt repeatedly explains this failure. |
| Readers find the right work but cannot tell which edition or text they are saving | Catalogue and Reader verify the edition, language and hosted release handoff. |
| Readers succeed after clicking Continue but give up before finding it | Web, Accounts and Library separate the signed-in and fresh sign-in waits. Prioritize the longest demonstrated avoidable interval. |
| Readers return for a club or a correction more often than for the shelf | Reorder the next investigation around the conversation or citation and preserve an independent route back to the book. |
| Prompted tasks succeed yet people do not choose to return | Revisit content selection, audience and author participation before committing to a new serving architecture. |

The [restored mixed runs](../development/performance/product-serving.md#restored-mixed-visits)
still warrant separate attention to discussion availability. In the first attempt 90 of
99 issued failures were forum 503s. That result matters for operating a community and cannot
estimate the fraction of future readers who will use one.
