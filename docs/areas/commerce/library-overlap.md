# Library questions in the historical Commerce inventory

For a current task, use [Library and Collections](../library.md),
[Library capabilities](../library.capabilities.md) and the
[Library owner guide](../../library/README.md). These questions explain
older mixed reports. [Commerce remains closed](../commerce.md). A
shared engineering owner supplies neither shared product authority
nor a common release decision.

| The report mentions | Find the relevant distinction |
| --- | --- |
| Entries, labels, sessions, personal copies or status | [Personal records](#released-profile-journey) |
| Collections, aliases, filtering or the user’s own state | [Membership](#built-in-discovery-and-population) and [ordering](#canonical-own-state-order) |
| Book, Recipe or platform predicates | [Query controls](#book-word-count-query) and [fixture keys](bindings.md#which-fixture-supplied-each-fact) |
| A write over filtered results | [Captured population](#bulk-captured-population) |
| Publication, removal or Undo | [Listing freshness](#completed-output-and-listing-freshness) and [deletion](#ordinary-delete-and-undo) |
| Following, management or access | [Private counts](#private-follows-and-owner-counts) and [viewer actions](#current-viewer-actions-and-delegation) |
| Work under load, public discovery or privacy | [Counted work](#composed-native-cost-progress-and-privacy) and [cache isolation](#public-discoverability-and-cache-isolation) |

## Contract reconciliation and remaining producers

The old inventory repeated six questions for each job. A case marked as
applicable might check for the **absence** of private information on a public
surface. It did not mean every surface could edit the data or carry the same
private predicate. See the [current list matrix](../../filtered-lists.md#shared-acceptance-matrix).

| Context | Meaning in the mixed cases |
| --- | --- |
| Catalogue | Public factual filters and eligible public listings. No private completion or bulk selection. |
| Curated Collection | Ordered occurrences can repeat. An admitted viewer can separately apply an owner predicate to their request. |
| Everything without state | An owner population supported by several independent facts, including Subjects without an Entry. |
| Own state | The owner’s explicitly accepted state and supported profile. Clearing it can change this set without removing other personal facts. |
| Mounted Zone | A public configured or mounted view with current disclosure. Mounting cannot transfer private facts or grant edit authority. |
| TypeList | A configured vertical shares public definitions. It cannot acquire viewer history through a saved public filter. |

Payment, statement and provider observations have their own order or
account boundary. A purchase report on a Subject is one observation,
independent of how many lists contain that Subject. The
[old suite titles](scenarios.md) identify the retained tests. The
[driver guide](bindings.md) describes the limits of each binding.

## Curated Collection lifecycle

A curator can distinguish two occurrences of the same Subject by position
and note. The historical cases covered public, private and unlisted
visibility, stale revisions, moves, duplicate occurrences, 200 insertions
causing key redistribution, refusal of the earlier cursor and the 5,000
member boundary. Public Subject listings counted the Collection once while
preserving multiplicity. Access for another account, a delegated editor and
an anonymous visitor must be evaluated separately.

[Occurrence editing](../../library/collections.md) preserves identity,
notes and order. [Canonical browsing](../../library/collections.md#logical-identities-and-canonical-browsing)
can combine equivalent Subjects. Everything and state membership are
derived. Neither gives the curator editable occurrences. A
[Collection user case](../../../services/kernel/test/library/collection-user-cases.test.ts)
can establish its exact native behavior without proving every export,
mount or delegated action.

## Released profile journey

Read [accepted profile meaning](../../library/profile-consumers.md) for
states, progress modes and holding kinds. An existing record keeps the
meaning accepted with its release. Compare two immutable releases, a value
changed or retired in the second, rollback, reread and correction.
A fresh operation still needs current admission. A custom compiled release
cannot demonstrate coverage of the actual bundled Book, game or Recipe.

## Independent labels

A person can organize a Subject through a [private label](../../library/labels.md)
without creating a state, changing a public Concept or publishing a fact.
An effective assignment needs its live label. The old assignment path used
`POST /v1/libraryLabels/{labelId}:assign`. Compare removal of one
assignment with removal of the last remaining support. A label called
“vegetarian” cannot change public Recipe results.

## Typed progress and Continue

[Progress](../../library/progress-measures.md) follows the admitted mode
and pinned units. Separate bounded numeric change from [sparse episode
correction](../../library/episode-progress.md). Inspect the targeted unit,
not just the largest number or total. Finishing, abandoning or restarting
a session can change [Continue](../../library/continue.md) without removing
retained history. A completed session can support Everything even after
the user clears an Entry.

## Independent holdings

Two [copies](../../library/copies.md) of one edition can have different
kinds, conditions, statuses and histories. Compare correction or removal of
one copy with the unchanged other copy, a reported loan and the original
accepted meaning. An inadmissible kind and status pair must fail without
partial change. A recorded holding supplies no purchase entitlement,
reading progress or publication right.

## Built-in discovery and population

Use [built-in membership](../../library/collections.md#built-in-membership)
to distinguish a live state, annotation, reviewed provider observation,
effective label, retained session or Copy. One live supporting fact suffices
for Everything. An empty shell, label definition, deleted snapshot, Follow,
curated placement, score, reaction or published Log alone does not qualify.
[Liked](../../library/liked.md) depends separately on current Content
reactions.

Only a supported accepted state set can supply its sibling views, including
empty ones. A label can keep Everything populated while supplying no state
set. In the historical empty-sibling case a separate live pinned Entry,
session or Copy retained the set. After the final support disappears, an old
opaque ID cannot promise a permanently empty view. Reading a derived view
cannot create a header just to make the result look stable.

## Canonical own-state order

After a merge, the [owner’s state-write order](../../library/records.md#owner-state-write-order)
selects the highest committed `owner_write_seq` across original Subjects.
Timestamps, UUID order and a canonical redirect cannot replace that
sequence. Preserve original references, accepted pins and independent
session and copy history.

The [native write record](../../../services/kernel/src/library/owner-write-sequence.md)
covers Entry set, clear, restore and bulk state changes. An authorized Undo
writes a fresh sequence. Archived state never competes as live state.
The older description of only an allocator and nullable columns predates
those writers.

## Book word count query

For the original **more than one million words** query, use the released
`schema:wordCount` on a Book. Include `B-long`. Exclude equality,
short, unknown, character-only and edition-page controls. A fixture value
cannot certify a measurement of a published text. That requires its own
holder, version, language, measurement method and provenance.

## Book form and harem query

The form and tag are independent public facts. With the [controlled
Book cases](bindings.md#which-fixture-supplied-each-fact), expect
`B-long`, `B-edge` and `B-characters`. Neither a light novel without
the tag nor a tagged Book of another form belongs in this set. A private
label or title match cannot satisfy the public Concept. Withheld or
foreign evidence must remain safe under filtering and ordering.

## Combined Book query

Intersect the word threshold, form and tag on the same eligible Book.
Only `B-long` survives before the selected Source’s own restrictions.
Compare direct and prepared catalogue reads, Collection populations,
a mounted Zone and the configured Book TypeList. The shared
[composed discovery case](../../../services/kernel/test/performance/composed-discovery-user-cases.test.ts)
also distinguishes multiplicity in a curated Collection from canonical
deduplication and a captured bulk target.

## Recipe diet and time query

Use a public vegetarian Concept and actual cooking duration of at most
30 minutes. Exclude preparation and rest. The controlled set contains
`R-quick`, `R-edge`, `R-cooked` and `R-other-cooked`.
The 31-minute, unknown-diet and meat controls are excluded. A public
fact filter and the [Recipe’s authored evidence](../../../packages/definitions/src/released-discovery-fixtures.md)
answer different questions from the owner’s private cooking history.

## Recipe own completion absence

The owner request uses Boolean `NOT` over [completed-session existence](../../library/owner-queries.md#session-history).
Alice’s completed `R-cooked` stays excluded after she clears its Entry.
Bob’s completion of `R-other-cooked` leaves it eligible for Alice. A
no-Entry `R-edge` can remain eligible in her curated or Everything
population but falls outside the fixture’s own-state population.

The three private request contexts are curated, Everything and own-state.
An anonymous caller cannot borrow the owner predicate. Public catalogue,
Zone and TypeList views keep their original factual meaning.

## Platform same-statement query

A platform, language and date must match one eligible statement. A Switch
statement and an unrelated PC release cannot combine their qualifiers to
produce a false hit. A hidden foreign target remains hidden. See
[platform and distribution modeling](../../../packages/definitions/docs/software.md#platforms-and-distribution).
This control does not establish a link from the person’s holdings or
a working query on every surface.

## Common query text, sort, layout and paging

Use the [owner predicate](../../library/owner-queries.md) and
[Collection Source](../../library/collection-source.md) for their actual
filter and ordering contracts. Compare a text change, a sort change and
a layout change separately. Preserve stable ties and canonical continuation.
A sparse raw window full of rejected candidates cannot stand in for a
short final page. Distinguish preparation, refusal, genuine exhaustion and
a useful page. Recheck the viewer on continuation and return.

## Bulk captured population

The [Library operation](../../library/bulk.md) captures a Source, filter,
order and eligible targets before confirmation. The old
`bulk-user-population` question included a set larger than 100, a
self-shrinking filter and live edits during discovery. Only the sealed
targets may be changed. A `201` preview with pending outcomes is inert.

Compare [the native operation](../../../services/kernel/test/library/collection-bulk-operation.test.ts)
with the filtered Book capture. Check independent confirmation, retry,
per-target conflicts or denial, partial completion and cancellation with
a commit in flight. A queued job or new attempt cannot prove a mutation,
compensate over a newer edit or turn unknown receipt evidence into absence.
Keep [paged outcomes](../../../services/kernel/test/library/growth-bulk-outcome-page.test.ts)
and interrupted recovery distinct.

## Follow, export and mounted Source

A public Collection, an unlisted Collection known to a reader and a
private Source have different disclosure rules. Following cannot grant
access. A permitted curated ItemList export preserves order, duplicate
occurrences and their individual notes. A dynamic result uses its own
canonical membership. A private [Library archive](../../library/export.md)
is a different product operation. A [Zone](../../zones.md) can reference
a Source without owning it. Removing that reference cannot delete the
original Collection.

## Completed output and listing freshness

A complete public generation A can remain visible while a private
replacement B is preparing, subject to current authorization. Only a
completed eligible public output can survive terminal de-identification.
Withdrawal takes effect immediately. Private pending output cannot
become public because the curator was deleted.

For the [publication boundary](../../library/dynamic-collections.md),
compare the same released Source snapshot, its revision and the target’s
atomic update. Include first publication with zero members, repeated
observations with the same stamp, revocation and a stale worker. Changes
to a never-public private or unlisted collection must leave no public
trace. The [native source](../../../services/kernel/test/library/listing-source-native.test.ts)
and [version guards](../../../services/kernel/test/library/listing-version-guards.test.ts)
are narrower than the full published journey.

## Ordinary delete and Undo

[Library lifecycle](../../library/lifecycle.md) distinguishes hiding a fact
from erasing an account. A deleted fact disappears immediately. Restore
requires the original deletion identity and revision, current authority
and the matching incarnation. The 720-hour interval ends at the exact
deadline. Replay cannot renew it. Compare repeated episodes, replacement,
a competing edit, a paused purge and a retry after a lost response.

Keep original references, pins and dates. Entry restore allocates a new
owner sequence. A previous live [state-history record](../../library/entry-state-history.md)
cannot extend Undo. The separate [terminal closure record](../commerce.capabilities.md#terminal-library-and-financial-closure)
covers the financial boundary and independent custody.

## Private follows and owner counts

A person controls their own Follow edge. A target’s follower count belongs
to its authorized manager. [Private follow counts](../../library/private-follow-counts.md)
require current management over the exact Collection, Realm or account.
A personal edge, title, pointer or another managed account supplies no such
permission. Check initial and final management authorization separately
from the number of followers. Revoked credentials and unavailable state
must not disclose a count as zero.

## Current viewer actions and delegation

[Viewer actions](../../library/viewer-facts.md#offer-actions-on-one-occurrence)
are private, viewer-specific and subject to change. Discovery alone
cannot authorize the command. Check the current actor, principal, assignment,
consent, resource and scope at use. Compare curator, editor, assigned actor
and unrelated account. A protected-context ban must hold even with an
independent grant. Public Realm readability cannot establish that boundary.
See the [Access entry](../../../services/kernel/test/access/viewer-actions-outcomes.test.ts)
and [credential cases](bindings.md#shared-personas-and-released-fixture-contract).

## Composed native cost, progress and privacy

A useful page includes the cost of looking for it. The
[filtered-list budgets](../../search/filtered-list-cost.md#budgets) include examined
and removed rows, buffers, statements, connection holds, transferred bytes,
Access and dependency work, aliases, rejected candidates, lookahead, rereads
and engine requests. The composed case uses 16 reads and 128 total output
slots. At [64, 512 and 4,096](../../search/filtered-list-cost.md#three-scale-checks),
grow unrelated populations, history, matches, nonmatches, aliases, owner
pools and cursor depth independently.

Finite input must finish in bounded resumable steps. Withhold unsafe results
until the relevant local or foreign repair is visible. A row count alone
cannot establish that withdrawal, consent or target changes have reached
ranking, order, negative results and continuation. Follow
[Performance](../performance.md#large-data-acceptance) for the distinction
between measured work and deployment capacity.

## Public discoverability and cache isolation

The [sitemap SQL](../../../services/kernel/test/library/sitemap-discovery.test.ts)
and [native HTTP feed](../../../services/kernel/test/library/sitemap-http.test.ts)
are separate observations. Follow eligible continuations to the public
URL and its correct modification time. Exclude unlisted, private, pending
and removed outputs. Compare a response warmed by Alice with what Bob
and an anonymous visitor receive. Public HTML, structured data, XML and
caches cannot contain private Source identities, predicates, labels, votes,
status, progress or copies. Reauthorize any subsequent private hydration.

## Private Entry Source correction

A [source observation](../../library/entry-provenance.md#web-source-review)
begins with Preserve for each field. Setting or clearing a value needs a
deliberate field choice and review of the complete before-and-after set.
Keep source timestamps distinct from native observation time. If the
observation changed, fetch it again before a new decision. Retry an
uncertain response with the same key and body, then read back the Entry.
A source’s visibility metadata cannot publish that Entry on REZICS.
