# Cast and read votes

[Kernel Rating](../README.md)

Start with [vote commands](../votes.ts), [HTTP routes](../routes.ts) and [counted readback](../vote-readback.md). Use [guarded provider writes](provider-votes.md) for a separately reviewed import.

## Questions, votes and populations

Trace the [two ratings of a novel](../../../../../docs/capabilities/catalogue/scores.md#which-book-rating-changes)
by the identity each operation uses.

| Operation | Logical key | Evidence |
| --- | --- | --- |
| Read the question | Question ID | [Definition](questions.md), revision, target grain and scale. Equal labels or scales cannot pool answers. |
| Change a vote | Voter account, question ID, original Subject ID | One current answer in the voter's partition. The standard 8/10 is 16 stored units. The club's 6 on its integer 1–10 scale is 6 units. |
| Compare aggregates | Question ID, counted Subject ID, population ID | A separate [count, sum and histogram](figures.md#aggregates) for each population. Accounts under one controller count once, with the latest vote. |

[Personal questions](personal-questions.md) belong to a single reader. Only answers to shared
questions, including the standard question, participate in populations. Both use the
[exact target type](#target-types) of the resolved Subject when admitting a new score.

### Audience and population

For shared questions, the **audience** (`private` or `public`) controls attribution in the [public profile](my-ratings.md).
Both audiences count equally in every eligible aggregate. When a PUT omits `audience`, it preserves the
current counted answer's audience and defaults a new answer to private, including after a clear.
The [interactive editor](../../../../../docs/capabilities/library/visibility.md#defaults-and-later-edits) can send a
different saved preference. A change to either score or audience advances the revision.
An audience-only edit retains the score timestamp and counted revision. Its account-bearing event omits
the units and produces no aggregate delivery, preserving the ordering among a controller's votes.
Changing a rating leaves existing review citations and Library membership alone.

A **population** identifies whose answers count. [Vote delivery](../voter-realms.ts) uses Global
and each eligible Realm membership for that vote key. A voter in two counted clubs answers once.
After leaving one, the same answer can still count in Global and the other club.
[Membership changes](membership.md#voter-realm-membership) recount existing votes in pages.
Up to 100 Realm memberships occupy counting slots, including transitions. Later joins wait for
promotion. During a recount, use the aggregate's [freshness](figures.md#bounded-scale-delivery).

The [authoring Realm](questions.md) controls question disclosure. An aggregate reader also needs
access to the requested population. The general [HTTP read](#http) checks these independently.
[Protected ranking](realm-order.md#search-order-and-evidence) accepts a Global question for a
Realm population but restricts a Realm question to its own Realm. Neither operation creates an
extra answer when the reader changes clubs.

### Original and counted targets

A vote keeps the target it was cast on. Its `counted_target` equals that target until a merge changes where it counts;
it is NULL when the vote counts nowhere. Aggregates use the counted target, and a partial unique index allows at most
one counted vote per voter, question and target. When two subjects merge, a person's vote or clear on the survivor
wins; otherwise their vote on the merged subject counts there. If several merged subjects feed one survivor and the
person has no survivor vote, the latest-changed merged vote counts. Equal change times choose the vote whose original
target id sorts first. A later vote on the survivor replaces the merged vote that counted there, while both vote rows
keep their original targets. Unmerge does not exist in the kernel. Because targets stay on the votes, a later unmerge
can recount them; one vote never becomes two.

## Target types

Web and Kernel use the same [exact type map](../../../../../packages/definitions/src/rating-target.ts).
The [Kernel check](../question-target.ts) uses Semantic’s live terminal row during admission, including
guarded writes, reapplying a value and changing visibility. No caller supplies the type.
A non-null score on the wrong grain fails with an invalid target before any vote or counting effect.
This includes zero. An exact receipt remains a replay of the original decision. A clear still requires
the ordinary authority, target identity and applicable revision checks.

| Grain | Catalogue evidence | Decision |
| --- | --- | --- |
| Work | [Book](../../../../../packages/definitions/catalogue/book.yaml), [games including visual novels](../../../../../packages/definitions/catalogue/game.yaml), [anime](../../../../../packages/definitions/catalogue/anime.yaml), [music](../../../../../packages/definitions/catalogue/works.yaml) | Each book, game, independent add-on, TV series, season, movie, album, composition or recording has a work identity. A second genre keeps the same rating target. |
| Work | [Assets](../../../../../packages/definitions/catalogue/asset.yaml), [parts](../../../../../packages/definitions/catalogue/parts.yaml), [software](../../../../../packages/definitions/catalogue/software.yaml), [recipe](../../../../../packages/definitions/catalogue/recipe.yaml) | A creative asset, document work, video work, application or recipe can be judged independently. A package describes distribution. |
| Release | [Book editions](../../../../../packages/definitions/catalogue/book.yaml), [game releases](../../../../../packages/definitions/catalogue/game.yaml), [game editions](../../../../../packages/definitions/catalogue/parts.yaml) and [software versions](../../../../../packages/definitions/catalogue/software.yaml) match the [Web release picker](../../../../../apps/web/src/ratings/work-sources-config.ts). | Use the edition (`bf:Instance`) or version. The same distinction covers game releases and editions, anime releases, asset versions, package releases and music releases in the linked definitions. |
| Episode | [Episode](../../../../../packages/definitions/catalogue/anime.yaml) | Only `schema:Episode`. A chapter, scene or season is a different unit. |
| Character | [Fictional character](../../../../../packages/definitions/catalogue/character.yaml) | Only `wd:Q95074`. Characterization of a book answers a work question. A score for one named character answers a character question. |

The [book series](../../../../../packages/definitions/catalogue/series.yaml) and
[manga](../../../../../packages/definitions/catalogue/manga.yaml) readers share the book layout.
`schema:BookSeries`, `schema:ComicSeries` and `schema:PublicationVolume` have no work rating grain.
Broad CreativeWork inheritance, labels and URL shape cannot distinguish those grains. Other types are
unsupported until their catalogue semantics warrant a decision. [Repair](identity-repair.md) checks the
destination again before placing a count. A terminal clear can still win over an older redirected vote.

## Observe the current vote

`VoteObservation` is the public type contract at `rating/index.ts` and `rating/vote-observation.ts`; Library list-import consumes that type rather than Rating internals.

For the standard question, the HTTP `x-rating-observation` JSON can include `ownVoteRevision`. A positive
integer identifies the visible vote read at the exact Subject. `null` means the voter saw no vote, including
after a clear. A fresh PUT or DELETE compares this field with the locked row and refuses a different visible
revision or a vote counted from another original with 409. The observation participates in the receipt digest.
An exact retry can return the previous acknowledgement after a later edit. Omitting this field leaves the
question and Subject observation unchanged. [Launcher Activity](../../../../../docs/capabilities/launcher/activity.md)
uses this condition for separately reviewed votes.

## Reviews

A review is a content item about one target. It may cite the author's vote on that target; a review never requires a
score, and a score never requires a review. A cited vote is cited at the revision the author had when writing, so
changing a vote later never rewrites an old review. Permitted readers see the immutable citation's units, question
ID and vote revision. Only the authenticated author sees a differing current vote beside it, using the existing
private own-vote GET. The request never selects a public author vote. A missing, cleared or unavailable private
read adds no comparison; a review without a citation is unscored. Post history uses each revision's stored citation
and references, independently of today's thread references or vote.

## HTTP

Vote routes require an authenticated account with `rating:vote` behind the `personal_library` gate. Vote reads are
private to the authenticated account; the target and question identify a vote but never select its owner. Aggregate,
population and source-statistics reads are public under subject and Realm read rules. Question point and directory
reads use current Global `definitions:read` for legacy definitions, including its native anonymous public floor
and authenticated denials. Realm definitions instead require current native Realm readability, including protected
Realm grants, active hosts and bans. The same provenance check guards vote admission, aggregate/population HTTP
reads, review-context selection and citation disclosure.

- `PUT /v1/subjects/{id}/ratings/{questionId}/vote` requires an `Idempotency-Key` and integer `units`.
  The [strict body](../schemas.ts) also accepts `audience` and `expectedRevision`. Both participate
  in the idempotency digest. If supplied, the expected revision must match the exact visible vote
  under lock, with `null` meaning absent. A mismatch returns 409. Success returns
  [`{ audience, units, revision, at }`](../vote-response-schemas.ts). A changed or replayed write
  returns the session token. A no-op omits it.
- `DELETE` on the same path also requires an `Idempotency-Key`, writes a tombstone for a cleared vote, and returns
  `204 No Content`. To clear the answer just read, send its positive vote revision as the optional query
  `?expectedRevision=3`. The command compares it with the exact visible vote under lock, including on Realm
  questions. A missing, replaced or changed answer returns 409. The revision participates in the receipt
  digest. Replaying a successful clear with the same key and revision preserves any later answer.
- `GET` on the same path returns the caller's current vote in the same shape. An absent or cleared
  answer returns `404`. Zero remains a valid answer when the scale includes it.
- `GET /v1/rating-questions/{questionId}` returns `{ id, revision, label, grain, scale }` with
  [additional fields for a Realm question](questions.md). The scale gives integer `min`, `max`
  and `displayStep` in stored units. The standard question maps 0–20 in steps of 1 to a visible
  0–10 in steps of 0.5.
- [Find active Work questions](questions.md#find-a-work-question-across-realms) across readable
  Realms with `GET /v1/rating-questions/work`. Each question includes its current community label.
- `GET /v1/rating-questions?limit=1..20&cursor=<opaque>` returns exactly
  `{ ratingQuestions: RatingQuestion[], next: string | null }`, with default limit 20. Every entry uses the same
  current stored-unit metadata as the point route. This default selection contains only definitions without Realm
  provenance. Global entries use ascending UUID order. The partial Global index
  seek consumes at most `limit` entries and probes one unconsumed lookahead; the signed continuation starts after
  the last consumed key. Every page rechecks Global authority before and after reading question rows. Denial preserves the
  point route's `404`; unavailable authority or data reads retain ordinary problem responses, never empty choices.
  The cursor binds the directory operation, limit and native viewer/credential authority, with the existing
  4,096-character cap and 15-minute expiry. Expired or mismatched tokens return `invalid_cursor`.
  Unknown, repeated and invalid query fields are rejected. Only [explicit Realm selections](questions.md#find-a-question-in-one-realm)
  accept `grain` and `prefix` to find current captions. Clients request each page explicitly.
  Choices are metadata, not feed membership, candidate eligibility or Source readiness. The cursor retains only
  a position and does not freeze question revisions or hydrate entries. Selected identity can be refreshed through
  the point route; separate requests do not certify a shared snapshot. The existing Home caller consumes the default
  Global directory. Explicit Realm selection remains separate from Home's Global controls. The complete generated
  client exposes both selections; metadata conveys no feed predicate or Source readiness. See
  [Selectable directory Cost](question-lifecycle.md#selectable-directory-cost) for the shared Global and Realm bounds and outstanding
  physical-plan measurements.

- `GET /v1/subjects/{id}/figure` is public under `subject:read`, with `404` for an unknown or unreadable subject.
  It returns `200 { figure }` using the reusable OpenAPI `PublicFigure` component:
  `{ questionId, populationId, scale: { min, max, displayStep }, count, state, mean, score }`.
  It selects only the published Global figure for the standard question. `scale` matches the question's stored-unit
  scale; `mean` is the producer's published display mean on 0–10 and `score` its Bayesian score. Both numbers are
  null unless `state` is `ready`, and score is also null without a published active prior epoch. No figure row
  returns zero count, `insufficient_data` and null numbers. Below threshold a pending apply reports `updating`;
  an already ready figure retains its published numbers and `ready` state. Its ETag is the SHA-256 digest of the
  deterministically serialized complete `{ figure }` response, including its computed state, so pending-state changes
  before publication change the validator while identical representations retain it. The route uses
  `Cache-Control: no-cache`, matching other public subject reads.
  The route never reads votes, shard totals or Realm populations. `subject.get` continues to follow the subject's
  head revision and carries no figure; search can reuse `PublicFigure` unchanged.

The generated client publishes `OwnVotesPage`, `VoteRead`, `RatingQuestionRead` and `PublicFigureRead`
from these HTTP 200 bodies. Web consumers re-export those types; they do not use Treaty `data` unions or Kernel
schema imports.

Vote request bodies reject unknown fields and units outside the question's integer scale.
Errors use RFC 9457 problem responses.

The [aggregate and population routes](../routes.ts) check `subject:read` and the exact question's
disclosure first. An unknown or unreadable Subject or question returns `404`. A reader who can
read both but lacks access to a requested Realm population gets a masked figure with `count: 0`,
`asOf: null` and `updating: false`. That response cannot establish that the club has no votes.

- `GET /v1/subjects/{id}/ratings?question={id}&population={id}` accepts 1–20 `population` values; repeated
  query parameters request multiple populations, and Global uses the Global Context id. It returns one independent
  figure per requested population. Each figure has `population`, `count` and `freshness` (`asOf` is the latest applied
  shard time, or `null` when no shard has been applied; `updating` reports active Realm membership jobs). A work or
  release score appears from 5 votes; an episode or character score appears from 10. At the threshold the figure
  includes the mean in stored units, rounded to two decimals, and the histogram over the question's units. Below the
  threshold a positive count includes `remaining`, and no mean or histogram. A zero count has no `remaining`.
- `GET /v1/subjects/{id}/ratings/populations?question={id}&cursor=` pages every population with a positive
  count in population-ID order. Each page consumes up to 20 candidates. The encrypted 15-minute
  cursor binds the Subject, question and reader authority. Global qualifies when it has votes.
  One [current Realm batch](../../community/docs/discovery.md#resolve-known-realms) filters inaccessible
  populations. Keep the continuation even when no visible candidates remain on that page.

## Vote and Semantic application boundary

[Vote readback](../vote-readback.md) owns the required application ports, native composition, counted phases and acceptance choice.

## Internal own-vote batch

See the [bounded own-vote protocol](../vote-readback.md#internal-own-vote-batch).
