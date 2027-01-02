# Visibility and viewer facts

[Library](README.md)

Resolve the actor, audience and current owner before hydrating a row. Keep viewer-specific overlays independent of public listing and search.

## Privacy

Private state stays out of public text search, counts and audience displays. A record needs its own
public audience and current disclosure checks. Public Collections and published logs have separate
publication paths. Knowing an unlisted Collection ID permits direct reading without listing. A private
Collection requires a live grant-capable curator. Conceal other requests as unknown IDs.

Events about private state use the account or Collection id as `subject`, never a subject id. Collection updated, deleted, member-changed and listing-changed events use the Collection id. Entry, follow, progress-session, copy and published-log events use the account id. A member change carries the occurrence ID and its typed resource target. Only Subject targets drive the public catalogue listing. An entry or follow payload may carry an id in `data`. The public listing event `com.rezics.library.subject.listed.v1` uses the subject id because that projection is public. Follows are never counted in public. A published log shows the subject id, the session state, the start and completion times, and the owner's note. It does not show amount, cursor or the completed-unit set.

FULL published-log views add `attribution` from Access `readContributionAttributions`: live `{id,kind,displayName}`, an id-free Deleted account/organization label, or null unknown. A live actor or organization with an id remains live when displayName is Deleted account or Deleted organization. Missing and pending identity stay unknown. The existing `account` summary remains the live handle/name overlay.

## Live Library records

[Record audiences](../../../../docs/capabilities/library/visibility.md#public-and-private-records) live with each producer.
`GET /v1/libraryRecords` selects owner entries by state and audience. Owner Everything uses the native member index
when other facts can support membership. `GET /v1/accounts/:accountId/libraryRecords` always selects public
entries. Both readers bind the selector and reader to a sealed cursor, present a bounded window, then compare
a fresh source observation before returning. Membership grants no Subject access. The profile projection omits
entry revisions, incarnations, timestamps, progress and profile pins. The existing PUT owns state audience changes
under its incarnation, revision and receipt guards. A visibility-only write leaves activity ordering unchanged.

[`GET /v1/workAudience?subjectId=…`](../../../../docs/capabilities/library/visibility.md#public-statuses-on-a-work)
uses the Collections read gate and returns a private, non-cacheable response even for an anonymous request.
Omit `role` for both totals with up to three people each. Select `active` or `planned` for pages of twenty.
A signed-in reader with personal Library access and `follow:list` can add `following=true` to a selected
role. An explicit unfollow at the current target overrides a Follow at the original account agent. Only a
current disclosed account binding supplies a Follow target. The cursor binds the work, type, role, filter,
viewer and admission epoch. Full pages order by account ID, independent of preview priority.

The partial `entry_public_work` index restricts reads to the exact Subject and accepting type. Resolve original
state roles from verified release bodies in batches of four. Count and select from the same live entries,
account eligibility, handle claims and Collections settings on the serving database. Each observation reads
the distinct release digests and computes exact totals over that work's public entries. Only the page and
one continuation witness supply account IDs to the caller. Hydrate at most twenty identities and recheck
the population, Subject and private Follow admission
before returning. The two-person preview below has a separate purpose and never supplies a total.

`GET /v1/followedLibraryRecords?subjectId=…` returns a private, non-cacheable preview of
[followed readers](../../../../docs/capabilities/library/visibility.md#public-statuses-from-people-you-follow).
It requires `personal_library` with `follow:list` and `collections` with `collection:read`. Take at most twenty
actor edges in the caller's existing Follow order. Verify exact Subject access, current account binding,
profile visibility and public state. Probe the full Library entry primary key per person, grouped by active
owner partition. Resolve the accepted profile pin with at most four cold release bodies. Recheck disclosure,
the Follow window, owner admission and the public entry before returning up to two people with public
identity and localized state. The response carries no cursor, total, private pin, revision or dates.

## Private read admission

Private Follow point/list reads admit the active, unfenced actor account and current authentication floor
with its active home epoch before selection; native reads recheck after selection, and mounted reads recheck the same
epoch after enrichment immediately before serialization. Account locks end before foreign target work.
Private label point, catalogue and assignment selection lock the current account and read its active unmoved home from the same repeatable-read snapshot; mounted assignment responses re-admit after enrichment against the same home epoch, with initial and final admissions priced separately.

## Bounded viewer facts

An admitted present entry includes its own audience in the private snapshot and final currentness check.
A vote has a separate audience. Neither can supply the other. Keep unavailable and absent results value-free.

`viewer-facts.ts` uses [Rating’s counted vote reader](../rating/own-votes-counted.ts) for the standard
question on each requested Subject, including survivors with inherited source votes. `prepareViewerFacts` runs
before the caller checkout; `readViewerFacts` uses the existing account-home repeatable-read client;
`viewerFactsCurrent` invokes the retained reader's finish after release and rechecks Library's own authority terms.
Each preparation binds one private snapshot read; retries prepare afresh so another read cannot replace its witness.
Preparations and selected rows stay instance-local; callers keep the exact actor and ordered input and must discard
provisional facts on false currentness. `readViewerFactsPage` performs that sequence for actual Library list and
Collection member consumers. Search retains admission, source witnesses, private assembly and its final guard.

`viewer-personal-actions.ts` adds the callable `readViewerPersonalActionsPage` over those same facts and the kernel's
live mounted Access action runtime. Serializable facts and action-page values live at the Library contract entry.
Its caller supplies each admitted occurrence key, original Subject ID and
disclosed resource type. It preserves duplicate row keys, deduplicates native action references only after raw row
and byte validation, distinguishes current empty actions from unavailable admission, and returns typed unavailable
action state when final action currentness is not proven. Home receives the callable as
`FeedDependencies.viewerPersonalActions`; its Content caller retains feed disclosure and rechecks source membership
after the helper's foreign work. The separate Collection continuation composes the same seam under its own fence.
Only Entry put/delete, progress create/record and manual vote put/delete belong to the row. Each pair must be
mounted under the expected authority and gate. Progress uses the account. A vote requires a current account
with the rating scope and personal Library exposure. A hidden question leaves unrelated Entry controls intact.
Score operations are limited to `rating.vote_put` and `rating.vote_delete` while the standard question
meaning is current. Entry and vote command writers remain unchanged.
Home and Collections own publication of their private page envelopes. Other callers must narrow the
returned data to their own decision.

`POST /v1/libraryEntryStates` is a private, read-only [Book, Edition and Game lookup](book-entry-states.ts).
A current account with both Entry read and update scopes supplies up to 50 distinct Subject IDs from
one visible result page. The server confirms each exact disclosed creative work and its actual type,
then uses the bounded viewer action reader and rechecks the Subject observation. The response includes
a stored state or confirmed absence only where `library_entry.put` is currently available. Omission
is unknown. Changed disclosure or stale personal facts withhold the batch. Never expose the reader, vote,
audience, incarnation or revisions in this result. [Caller cost](cost-entries.md#book-result-shelf-states)

The mounted Kernel can compare the exact identity evidence for a page on one physical pool. The opening
and both closing visits must use that same pool. Independently routed consumers keep the separate home
reads. Each action visit admits only mounted operations this page can expose, including the current
standard-question restriction. It packs generic and typed Subject references into mixed batches of at
most 100 keys. Both resource decisions must still be current for each original occurrence.

The [owning wire and complete caller cost](../../../../docs/capabilities/library/README.md) preserve zero and
unavailable disclosure/meaning. Native clear and true absence retain distinct private row/fingerprint evidence;
clear deliberately maps to an absent score on the unchanged wire. Requested/original/counting identities and
original/counted revisions retain their native meanings in the retained preparation/read result, while present
wire revision remains the original vote revision. Exact requested Entry precedence is unchanged. Nonstandard
questions explicitly return vote unavailable/question without rescaling. See
[shelf ordering](shelf-ordering.md) for the separate personal score index.

Selected Collection prefixes use fixed caps of 2 candidate groups for Members preparation and 16 for publication;
their state, group and seek SQL dispatch uses the declared static bounds instead of CollectionSourceLedger allowances.

`test/library/viewer-facts.test.ts` uses actual native vote and merge commands and the existing figure worker to
exercise survivor/redirected/duplicate rows, Entry precedence, zero/clear/absence, pending identity and late selected
row, account/scope and disclosure changes. The personal-action cases cover duplicate rows, allowed and denied mounted
operations, failed action dependencies, action catalogue changes, Entry/account/question/identity finalization races,
and response/input limits. Verify native growth independently. The viewer response exposes neither
raw vote slots nor an alternate reader or GET repair.
