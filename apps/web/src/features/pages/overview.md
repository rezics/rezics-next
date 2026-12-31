# Read the Overview, reviews and purchase options

[Subject pages](README.md)

Identify the work before presenting its actions. Keep aggregate ratings
separate from a personal ballot. A link to an external shop cannot prove
purchase, ownership or Library membership.

## Reading-first Overview

The [Subject page owner](../../../../../docs/capabilities/catalogue/overview.md#reading-first-overview) defines the shared policy.
`SubjectDetailLead` shares the cover, identity, description and action layout across ordinary Subject pages.
`GameLeadLayout` gives landscape media more space. `SubjectDetailTabs` keeps the identity and visited panels
mounted. TanStack Query loads the selected view using its native request and reader scope. A failed background
refresh keeps the last successful panel and offers retry. In a single-window Works or Appearances directory,
a proven empty default can select one populated role already disclosed in Overview. The destination must
declare the same inverse property. The directory still links to every admitted role at its canonical URL.

`OverviewFactLinks` shares its admission and counts with the view directory. `WorkRatingHeadline` links the
public figure to Reviews. `BookReviewCount` only presents an exact Global count for the same subject and
unfiltered first window. The personal and imported scores never supply that figure or count.

### Place a Reviews section

To add reviews to a Subject type, place the existing [`ReviewList`](./overview.tsx) in its document.
The [composition adapter](./subject-community-view.tsx) binds that node's projected request and destination to
[`ReviewSection`](./review-section.tsx). The same component serves `placement="overview"` and `placement="page"`.
Use the [routed examples](../../stories/community/reviews/review-section.stories.tsx) to compare a guest
on a Game with a member reading a Book. The [product contract](../../../../../docs/capabilities/catalogue/community.md#browse-and-narrow-reviews)
owns what appears and what survives a change.

- The [community window](./subject-community-window.ts) binds reader, occurrence, return address and native cursor.
  The [feed](./subject-community-feed.tsx) shares status, ordering, row actions and continuation with Discussion.
  A standalone list has no work-level controls. A reading Overview without a review node uses `RatingsOnly`.
- The section owns the preview bound and [introduction](./review-ratings.tsx). It can keep an admitted score
  when the list fails. [Page filters](./review-filters.tsx) reuse the current public rating sources or observe
  the dedicated page's rating queries. A private author subset changes rows without changing the public score.
  Return focus only after the mounted reading becomes current. Keep the active control visible as the Post loads.
- One `BookRatingProvider` owns the standard vote, pending state and recovery with the Subject actions,
  including the Game lead. Match the exact Subject against the [rating grains](../../../../../services/kernel/src/rating/docs/votes.md#target-types).
  A series can share the book layout without a work editor. Only the bound Book opens **My questions**.
  The section binds one `WriteReviewLink` to the Subject, place and reading.
  An absent personal rating control leaves valid sign-in advice usable.

A public Global read can supply sign-in advice for a signed-in visitor. The browser session determines
navigation and the [review composer](../../threads/authoring.md#writing-a-work-review) checks current publishing rights.
The composer identifies the posting destination separately from the source of an optional rating.
Show author identity with actual reviews. Keep denial and retry guidance by the list.
The full Reviews view places the link beside its heading. Both visits open the dedicated composer with
`subjectPublicationHref` and preserve `communityRegionReturnTo` through sign-in and the published Thread,
including the mounted list query, cursor and region. In the composer, page through joined Realms even
when a page has no visible choices. Retry the failed page or return to the first page.
For a known destination, [look up a joined community](../../subject/write-review-lifetime.md)
by address, link or ID. The [rating source picker](rating-source-field.tsx) reuses that lookup
for long membership lists in review citations, edition comparisons and release ratings.
Selecting a source leaves the publication place unchanged.

### Compare the selected criterion and public figures

Only the matching Subject page supplies the Reviews destination. A standalone rating has no route.
On a book without featured groups, keep source details available beside the shared review chart.
Reviews owns the chart for its list. Omit the separate RatingSummary there, including on Realm visits.
Show a withheld mean with the known vote count and any supplied remaining count. A failed figure
offers recovery without inferring a publication threshold from the distribution.

On Reviews, keep the selected criterion visible even if no rows match. Text, the standard rating criterion
and its star band can coexist. Selecting a different criterion replaces incompatible stars. Offer a return
to the first page with the same filters on continuation. Keep the Global chart independent of matches.
Keep the review's publication time by the reviewer. Open the compact age for the exact time.
The review's own score and any cited source stay with the review text.
On Back from a review in either Overview or Reviews, restore the matching row's title or untitled link.
If it disappeared or became ambiguous, return to the section heading.

[Overview](work-ratings.tsx) leads with the standard Work question. A Realm visit can show
that Realm's admitted overall figure. Keep the short review preview and a route to Reviews.
[Advanced ratings](advanced-ratings.tsx) in Reviews opens with one page of active Work questions
across visible communities. [Search by title prefix](../../../../../services/kernel/src/rating/docs/questions.md#find-a-work-question-across-realms), keeping the source and native scale with each
result. Open a single answer in the same panel. Read its exact population and the viewer's answer
only on selection. **By community** reads a separate directory or the current Realm on demand.
Compare the same overall scale with Global and browse that community's questions. Keep the public
review filters independent of voting.

`WORK_RATING_SOURCES` is an optional Web binding. Its `press` object maps a domain to a Realm UUID.
Its `questions` object can nominate one additional Work question per Realm for the optional invitation.
Use one draw per visit. Start in the current Realm, otherwise sample the first twenty follows and
the configured press. With no nomination, sample up to twenty active Work questions there.
A refused or empty choice needs no replacement. [Discovery](work-rating-directory.ts) has its own
current-reader checks, search, exact addresses and continuation independent of that sample.
Keep the last choice and query on return. Retire work and answers when the viewer changes.

### Read a complete page in context

The ordinary page projects the supplied summary once. People profiles supply their own biography. Domain
components retain their statements, ordered members, continuations, evidence and return addresses.
The [routed story index](../../../../../docs/design/detail-page-story-acceptance.md#routed-subject-examples)
lists the primary examples. Reserve Reader for experiences that open content for reading. A subject's main
Storybook example is its routed detail page. Isolated examples name the section or recovery state they exercise.

`SubjectViewPage` supplies its own compact `SubjectFrame` identity around the framed `SubjectPage`; that frame keeps
its existing placement.

Search owns page definitions and templates. Library owns personal records, Commerce owns
purchase actions and Content owns reactions and votes. Each domain keeps its exact releases,
facts and citations. Use the admitted page data in the lead. A panel opens its canonical view on demand.

The original document still owns planning, admission and counts. Projected detailed populations remain reachable in
canonical views. Reviews retain native order, authors, thread destinations, admission, lifetime and provenance;
full reviews own reactions, reporting and continuation. Synopsis retains language, spoilers and exact return.
Context, names, tags and editorial tools stay in Details after primary reading. Sources remains visible below
the tools. Collect the admitted image credit with the work's references there, preserving distinct licence
scopes. The [image viewer](../../../../../docs/design/README.md#image-credits) shows the same
credit with the enlarged artwork. Standalone route templates, Zone pages and published previews
displaying the primary subject’s credited cover or synopsis append its Sources once if the template omitted them. A list or a
reference to another subject never supplies this footer. Keep action-specific warnings with their owning
component.

### Choose a synopsis

When a literary introduction has only the short description and no retrievable document, show the
description on its own. Keep a selected version’s unavailable notice when there are competing versions.
Keep recovery for a failed document read even when a short description is available.

The synopsis picker names the language when the reader can switch languages. It numbers only competing
versions in the same language. All displayed versions have already passed the same rank selection. Keep the
selected citations and exact return bound to that document in the [Sources footer](../../../../../docs/capabilities/catalogue/sources.md#selected-fact-sources).
The mounted passage owns disclosure. Its footnote list moves into Notes with the same targets and return focus.
The general Sources link opens a separate reader. The [Anime example](../../stories/subjects/screen-works/anime-showcase.stories.tsx)
switches between English and Japanese and follows the evidence address.

The [composition checks](../../../tests/subject-reading-composition.test.tsx) cover reading order, one personal
standard rating per Subject and independent public recovery. The Book header shows an admitted public mean. Reviews owns the retry
for a failed score or distribution. On Overview the personal form owns question recovery. A host
without a rating source, including a standalone Zone, omits the personal form. An admitted pending
request or explicit failure keeps its own state. A missing figure stays
absent. The [personal rating journey](../../../tests/subject-personal-reader-rating.test.tsx) covers private
draft preservation and retirement.

## Rating presentation

The shared Subject, Book and discovery controls offer public or private visibility for each shared score.
The Book dialog also opens [My questions](../../ratings/personal-questions/README.md) for private
criteria. The [same owner commands](../../ratings/personal-questions/actions.ts) handle the book and
the exact original clear in My ratings. Personal answers have no visibility selector.
New ratings use the account preference, initially private. A current score uses its saved audience.
The score editor saves the visibility and value together. Choosing a point or changing the audience on
a Book stages the change until the reader saves. A script-free form offers explicit public and private choices, preserving
the existing audience or defaulting a new score to private. Retrying an uncertain command reuses the
original audience and key. Reviews continue to cite only an explicitly selected answer.

The [community question](work-question-answer.tsx) opens from Reviews or an invitation.
The [source read](work-rating-sources-read.ts) requires a separately disclosed Realm label even at
zero votes. The [command](work-question-vote.ts) checks the active definition, Realm, exact work
and current reader before using the native vote and [original-pair readback](../../ratings/own-votes/readback.ts).
Only an invitation tied to a configured nomination needs to recheck that nomination.
The standard observation header and script-free cover form stay specific to the standard question.
See [the two-question book example](../../stories/book/works/ratings-and-reviews.stories.tsx)
and [source and target cases](../../../tests/work-rating-sources.test.ts).

[Edition and release details](release-ratings.tsx) use the same dialog and command.
The [Realm directory](release-question-options.ts) supplies active release questions for explicit
selection. A joined community is a discovery path. The native reader, question, target and vote
grants still decide each operation. Verify the exact original `bf:Instance`, `rezics:SoftwareRelease`,
`wd:Q20631656` or `rezics:GameEdition`
against both Subject and summary. Keep Work configuration, review citations and the standard
question separate. See [same-title examples](../../stories/subjects/library-and-rating/release-ratings.stories.tsx).

The human question leads distinct public, imported-source, population and own-answer regions. Public
figures retain their published scale and suppression; each imported score keeps its source scale, count, date and
expandable evidence. Imported failures and retries remain visible independently of publication explanations.
The standard Subject headline, personal control and Library answers display scores out of ten.
A standard score is selectable in half-point steps. Custom questions keep
their own units and bounds. Both preserve exact command units, including zero. Readback after an uncertain
command reports current state without confirming that intent. Exact replay remains deliberate. Population disclosure stays client-only under the current
reader lease, with no private payload added to SSR. Library facts supply no public count or authority. Review
entries stay manually editable. The [private inventory](../../ratings/own-votes/README.md) owns original-pair edits.

The shared personal rating control explains preparation, signed-out sign-in and unavailable current
answers with distinct localized text beside the personal heading. Unavailability establishes neither permission
nor an absent vote; only an admitted answer displays zero or unrated. Both ordinary rating consumers retain
independent public figures and question context. Keep sign-in visible on guest actions. Show saving feedback
while a score change is provisional, then the confirmed personal value or recovery controls.

The [personal reader](subject-personal-reader.tsx) owns the private answer and its retry. Only an admitted
unavailable answer from the current reader offers a retry on the work. Retry refetches that observation once,
independently of public sources and preferences. Withdrawal of `rating.vote_get` retires the lease and the
retry. A missing session or denied read never offers it. An uncertain write keeps its separate recovery.
Keep the original intent, sender, key and CSRF together. A failed write never triggers a GET to infer delivery.
The shared [rating recovery panel](../../ratings/answer-recovery.tsx) separates a deliberate check of the current
rating from resending the original save or clear. Even a matching read cannot confirm delivery. Source, reader, credential,
exposure and locale retirement keep their existing authority; question/scale changes never rewrite original intent.
Compare [public rating figures](../../../tests/rating-control.test.ts) with
[personal form recovery](../../../tests/rating-control-form-identity.test.tsx). Verify
that zero and missing results stay distinct. Keep the original retry available when
the answer becomes unavailable or the scale changes. Replace the viewer and locale
and recheck the form on a mounted page.

## Subject purchase entry slot

Ordinary and Zone Subject pages share the same **Buy** control. A Book or edition keeps it under the
cover, with private records in reading tools. Games pair it with Play in Contents. Software keeps it
next to its own actions. Buy appears only when the current Subject has an actionable destination.

- One actionable REZICS offer opens its localized `/offers/{id}` checkout review. When there are several,
  Buy first asks which REZICS offer to review. The arrow lists REZICS offers first, then external stores.
- With only external stores, **both** controls open the chooser, even for one store. Each link shows the
  platform, actual HTTPS host and available market, language and item details. The store receives no
  referrer. External sites open separately and leave the original Subject or Zone address in place.
- [Channel selection](subject-purchase-channels.ts) uses the current Subject's visible, best-ranked
  `rezics:distributedOn` statements in the current relation preview. Rank applies independently per
  platform and market slot. Each row needs a disclosed Platform label and one safe
  `rezics:purchaseUrl`. Qualifiers stay on that statement. Market and language labels come from the
  related Subject and the listing language respectively. A related work or representative edition
  cannot supply a store for this Subject.

[SubjectPurchaseSlot](subject-slots.tsx) passes the successful public read's `subjectId`, `subjectType`,
`locale` and optional `channels` through [feature slots](../../shell/feature-slots.tsx).
`AppShellProps.subjectPurchase` accepts optional `publicRegion` and `privateRegion` components.
`useSubjectPurchaseContext()` returns these public fields inside the slot and null elsewhere.
A missing provider renders nothing. The slot makes no reads and derives no entitlement from Library.

Only the external catalogue choices can appear while native Commerce is closed or unknown.
The site admits native discovery through `subject_offers.list` and private records through
`entitlement.list` after hydration and sign-in. [Commerce](../../../../../services/kernel/src/commerce/docs/discovery.md#subject-offer-entry)
owns offer admission, terms, checkout consent and the session-bound reads.

The shared pattern is `Patterns/Subjects/Purchase entry slot` (empty, populated, private pending). It uses
recorded public Subject composition and an owner-region fixture that makes no business claim. Source
integration and this prepared pattern establish neither native journey acceptance nor full page/visual
review. [Shell navigation](../../shell/README.md#navigation-contributions) records root composition with
contributed creation links and a Commerce-owned private component.
