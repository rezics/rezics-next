# Subject reading and current disclosure

[Kernel Semantic](../README.md)

Start from the original Subject, the requested Context and the current release. Preserve the selected statement, source and disclosure proof through presentation.

## Semantic label policy

Definitions' public root owns pure `languageRanges`/`chooseLabel`, including browser exports and stored-tag behavior.
`semantic/language.ts` remains the native compatibility entry; no general pickText or model change is introduced.

## Summaries and authorization

Disclosed Subject and cover summaries live in `contract/summaries.ts`. Transport schemas re-export those same pure schemas through
`adapters/public-summary-schema.ts`; the native reader adapter is `adapters/public-summary.ts`. Content Home
and Library Continue consume the contract entry. Content composition binds the native summary host once and passes
the current actor, exact keys, languages and deadline on every read; Content does not select the native reader. `http/summaries.ts` re-exports the schema for existing
routes. Wire shapes are unchanged. Cover credit obligations stay the CC literals; schemas stay TypeBox objects
so callers can spread `.properties` and `.anyOf`.
The inward-layer import check permits the declared Definitions contract entry and TypeBox in contract schemas.
Native public-output journeys bind the independently read published release body to its digest and retain Source
refusal reasons in setup failures; compiler intermediates do not substitute for the published JSON body.

Native Subject detail, related summaries, current documents and covers, and correction advice execute through
one injected `SubjectReadingApplication`; HTTP keeps parsing, cache/ETag headers and one-hop redirect mapping, while
native adapters supply current Content and release/context reads. Request-local detail and summary Access preparation is
passed as a `SubjectReadingAuthorizationPort`; selected synopsis and Character document reads use Content's public
adapter capability. Nested reads use the same application instance and retain their existing Access, evidence,
deadline, bounds, disclosure and redirect behavior. `subject.ts`, `summaries.ts` and `viewer-actions.ts` remain
compatibility facades for installed callers.

An ordinary Subject page prepares one current `subject:read` decision handle for related disclosure. Related
visibility uses exact-key probes batched by partition, and Access decisions run in chunks of at most 200 ids. This
keeps the current visibility floor, one-hop redirect disclosure, release identity, deadline, summaries, and viewer
action meanings within the existing Subject request and native budgets.

## Subject introductions

The optional one-sentence Summary is the `description` identity term. Subject creation writes it in
`descriptions` alongside `labels`. The ordinary terms patch edits or removes each translation independently.
An omitted language is unchanged and a null value removes that translation. A Subject may have a Summary,
an authored `schema:abstract` synopsis and a longer introduction at the same time.

[Long introductions](../../../../../docs/catalogue/text.md#long-introductions) use the ordinary candidate slot
for `rezics:aboutPost` on every Subject type. Content owns [living review summaries](../../content/reviews-contract.md#living-review-summaries).
The single proposal endpoint checks the exact published revision through Content
for the caller and an anonymous reader before opening the Subject transaction. The command compares that
observation with the target Subject, Post, revision and language. Compact creation and bulk submissions
cannot place an About Post. Adoption requires accepted candidates with distinct languages in the same
whole-slot replacement. A citation grants no Post access. Content still decides disclosure on each read.

## Subject community quotation candidates

The Global reverse relation projection provides chronological candidates for `schema:Quotation` from its
work (`schema:about`) and speaker (`schema:spokenByCharacter`) links. The indexed key is the quotation's
creation time and identity. The projection obtains that time from the exact initial Semantic revision.
For an undated imported reference, an available time-bearing identity supplies the ordering key. Remaining
undated references sort behind dated entries. A seek advances from one quotation identity to the next
even if it has multiple statements about the same Subject. Each selected quotation still requires an
ordinary current Subject read, visible text, and a current direct relation.

## Current editorial revision

The [identity check](../read-subject-identity.sql), [holder](../read-subject.sql),
[Search headers](../search-source-subjects.sql) and [public filter points](../public-filter-identity-points.sql)
use the [committed revision head](cost-model.md#editorial-revision-head) from their own routed Subject read.
A null head or an assigned transaction ID on this reader requires the original latest-history probe.
This local check neither allocates an ID nor scans other transactions. Missing history stays missing.
Detail takes the release from the same source as the revision. Search retains the independent holder
release and its erased-agent visibility rule.

Each covered holder avoids one latest-history point per observation. A direct signed Detail with covered
Links avoids two, one in preflight and one in the body. The final check for a matched synopsis can avoid
a third. Keep the fresh snapshots, historical term support, current Access and Link evidence, redirect and
source fences. The retained anonymous body has its own proof and saves no point here.

[Display states](../subject-summary-states.sql) keep the same visibility, security and redirect observations.
Each numbered Subject on a reader without an assigned transaction ID saves one latest-history point.
Reserve the full fallback for every key. [Current summaries](../current-subject-summaries.ts) first read
up to 100 distinct originals and then their distinct visible redirect destinations. The authorization
check and each final verification reread the union. With one verification, 100 covered originals save
300 points without redirects, 303 with one shared external destination or 600 with 100 distinct external
destinations. The [single-home display helper](../public-subject-facts.ts) separately accepts up to 256
IDs per call. Statement counts, response fields and snapshot lifetimes stay unchanged.

## Item identity metadata

`readItemIdentityVersion` is an internal validation helper for callers that already read the full type through
`readItemTypes`. Call it on the same repeatable-read client used for `readItemTypes` and `readPartition`; it opens no
connection or transaction. It returns the latest existing `create` or `identity` revision and its recorded
transaction id, plus the source's current redirect target. It returns null for invalid, missing or nonvisible ids. A
redirect is metadata for that source only: the caller reanchors and rechecks the target in its own partition, and
compares version stamps only when both reads name the same source. The helper neither follows redirects nor proves
Access. Editorial revisions do not alter the identity version, and a redirect change is checked independently.

- Touches: one visible-subject point read, one latest identity/create index entry, and one latest redirect index entry.
- Bound: one statement and a fixed three-column, one-row result independent of type length; the revision integer has
  its ordinary decimal width. B-tree probes grow logarithmically with their indexed relations.
- Growth check: `test/semantic/growth-item-identity-version.test.ts`: `metadata point reads stay bounded as unrelated
  revision history grows`.

### Subject artwork and frame selection

Each adopted Global `schema:image` statement points to an existing Content file. `rezics:imageRole`
identifies the semantic use (`avatar`, `cover`, `icon`, `logo`, `banner`, `background` or `gallery`).
An unqualified image is eligible as a cover. Each role may have several alternatives, including crops
of the same media. `rezics:imageAspectRatio` is optional. It records width and height as `W:H`, each an
integer from 1 to 64. Omitting it uses the file dimensions. Horizontal and vertical focus are integer
percentages from the top left and zoom is 100–300 percent. Every selection retains the original file
dimensions, credit and variants. The projected `statement` identifies an adopted crop. `aspectRatio`
is the numeric width divided by height, and `zoom` is the percentage.

Summary and observation callers may set `coverAspectRatio` on the entire bounded batch. Ordinary
summaries use the released Type frame (default 5:7). The shared `chooseArtwork` function in
`@rezics/composition/display` narrows to the requested role. An available pinned statement wins,
then an exact frame, then the closest proportions measured by the larger of the two reciprocal ratios.
Ties retain preferred rank, explicit role and adoption order. The renderer decides whether to fill the
frame or show the entire crop. For example, a 4:3 cover is closer to 16:9 than a 5:7 cover even though
both would be contained. A banner never displaces a cover. Other roles leave representative edition
fallback available. A published Book card with a single media witness cannot certify a competing crop
or a changed set of alternatives. Those summaries read the current choices and their sources.

A cited correction for either `schema:image` or `rezics:galleryImage` may
reuse a currently disclosed image belonging to the same Subject. Gallery corrections keep their own
caption, ordering, purpose and spoiler qualifiers. Only `schema:image` offers role and crop controls. The command binds that selection to the observed revision, rechecks its Content
reference and rejects nested media. Adding new files still requires the sourced Content claim.
Normal proposal, acceptance and adoption apply. To keep multiple roles, select their individual
candidates together. A local Post override never edits these selections.

`GET /v1/subjects/previews?ids=…` admits up to 32 original UUIDs per request, retaining the original
key for a visible redirect. Missing or withheld Subjects are omitted. It uses the current reader,
summary access checks and final revision verification. Only the preview read additionally looks up
the optional gallery slot. It omits deprecated, hidden, spoiler-bearing and unavailable artwork.
All 32 adopted image slots remain addressable separately from the first seven gallery entries.
Each disclosed choice passes the candidate-source and exact media-source fences on the summary snapshot.
For one Subject, optional `artworkStatement` reserves one gallery slot for an existing Global selection by
statement UUID. Even a missing selection leaves only six regular gallery slots. The same checks apply
before the image is shown. A proposal checks its media value against the full set of eligible
selections on that Subject before bounding the roles to verify. A value in a proposal never
supplies a new candidate source or media lookup key. Native
dimensions, variants, credits and focus are projected with the selected crop. The response is
private and uncached. It carries neither variant URLs nor reusable permission.

A preview page addresses at most 32 × (32 image statements + 7 gallery entries) choices and
one Global gallery slot per requested terminal. Ordinary summaries skip the gallery slot and project
one selected cover. Candidate provenance and distinct Content references are read in chunks of up to
256, with source fence probes of up to 100 under the same deadline. A 150-Subject board uses five
pages with at most two in flight. The regression in `test/semantic/subject-artwork.test.ts` exercises
frame selection on a shared source, cross-Subject and nested-media refusals, adoption and withdrawal.

### Context slot reads

An explicit Context choice takes precedence over the property default. Suppression returns
`suppressed`. Replacement uses the local selection in its adopted order and rank. Compact slots
have no local adoption, so the default determines whether their facts appear.

For non-Global Subject reads, keep the observed scalar choice with the exact candidate row through
source checks, target disclosure and merged-holder deduplication. Only surviving current statements
contribute to `statementSelections`, keyed by statement ID. Inheriting a Global replacement still
counts as inheritance. This reuses the batched slot observation and adds no candidate or history reads.
Relations have separate target slots. Their individual choices cannot be inferred from this map.

When a Context inherits an expanded slot, [the slot reader](../slots.ts) applies local rejections to
the input for that read. Display can include recent Global rejections as deprecated history within
the 32-candidate limit. Effective reads use the current Global selection alone and report retryable
`contention` if a selected candidate is missing.

Rejecting every candidate in a nonempty input yields `unresolved`. For example, if Global corrects
a credit and rejects the original, a club that rejects the correction can still see the original
in history while its effective credit is unresolved. An empty input stays empty. Both reads apply
visibility after this decision and collect source evidence only for disclosed facts.

### Shared scalar display

For Subject detail and the opening and closing reads of a Wiki Overview, [the display reader](../slots.ts)
addresses the effective release's scalar slots on the authorized holder snapshot. It uses the existing
ordered Global adoption as the shared choice. [A sparse Context overlay](../slots-read-operations.sql) resolves
each expanded slot to the current local replacement, suppression or Global head before fetching bodies.
An explicit inherit wins over a suppress default. Only inherited expanded slots add Global rejection history
and then [apply current local rejections](../slots-read-inherited-rejections.sql). Empty or compact slots still
respect defaults. The effective reader, ordered relation previews and editorial history retain their own rules.

Group at most 256 slot addresses. For each address seek one latest fact and, only on expansion, one local
head and at most one Global head. Load compact histories in one batch with at most 32 rows per slot. For
S selected occurrences use ceil(S/256) candidate batches. Fill available display space with one bounded
Global rejection query. For I inherited expanded occurrences including history, use ceil(I/256) local
decision batches. Check the remaining V candidates against current viewer, lifecycle, retraction and
moderation in ceil(V/256) visibility batches. None of these limits charges a suppressed slot for body
hydration. Preserve original ordering and rank, revision, release and citations. The existing Source,
target, consent and final publication checks remain mandatory. No reader result, private payload or
permission survives the snapshot. This adds no writer work or per-adopter materialization.

[Slot comparisons](../../../test/semantic/slots.test.ts) use the independent single-slot reader through
suppression, correction, local rejection, missing selections and hiding. The [mounted correction](../../../test/community/character-correction-reach-http.test.ts)
keeps pins independent of the Global selection through the same Subject and page endpoints.

### Qualified relation display

`/links` may include `assertion` and `related` for a qualified statement; `/relations` keeps its native
`statement` and adds `related`. These are current selected source statements, resolved in the selected Context
from compact facts or the current adoption, with their own stored release, revision, rank and Snak datatypes.
Projection rows are locators and ordering keys, never qualifier bodies. Related item values use the shared current
summary authorization and tuple fences, in the same bounded batch as row labels. A related item that a merge redirected
keeps its original id and carries `redirect` with the survivor id; its summary is then the survivor's, and the survivor
is authorized separately. Receiving routes follow that survivor, so a merged Character or Person stays reachable from its
links. A hidden original or an unauthorized survivor omits the entry. The survivor lookup is one batched redirect read
per `/links` and `/relations` call, capped at 256 ids. Concealed item qualifiers and
references are omitted. Source tuple takedowns omit the statement. Related display fills retain the 256 raw-ID
bound: main rows take priority and qualifiers without an admitted display fill are omitted. A public page retains
its aggregate only when an unfiltered first page exhausts and currently discloses the entire counted set. Internal
readers retain skeleton counters. Native cursors still advance by the last examined row.

Credits keep their main role property and credited subject together with that statement's `wdt:P1932`,
`schema:position` (the release's P1545 mapping), `wdt:P3831` and `wdt:P453` qualifiers. Appearance rows keep
`schema:character` (P674) and their own qualifiers. No label or role is inferred from another statement.

## Source Concept reader

This reader reads current source state only, explicitly identifies unsupported historical pins, and retains at most eight opaque hierarchy cursor addresses; revisiting an address rechecks current disclosure. Inverse genre and keyword membership pages independently from that current source; exact empty requires caught-up exact-zero count evidence.

Correction entry comes from the mounted `subject.propose` operation and is evaluated at its actual Global Context authority, with the current subject visibility and revision checked again in the same native viewer-action read.
