# Subject page composition

The public Subject route loads the [Knowledge discovery panel](../../knowledge/discovery-panel.tsx)
directly. Its query admission, original visit and return link stay with Knowledge. Private document
authoring belongs to the workspace. [Candidate review](./subject-candidate-curation.tsx) keeps its
current reader and contribution transport on the Subject. Visitors and members share the proposal heading, entry
action and source navigation. Activating the guest action returns through the admitted Details address and review
fragment. Only an authenticated session can mount the private candidate reader. Opening a Subject does not require the
separate [presentation editor](./curate-view.tsx). The production startup graph reports those
dependencies for the overview, thread and private workspace independently.

Decision: Account and Agent list assembly uses the consumer-owned `AccountProfilePort`, installed by
`PublicProfilePage` through `AccountPageApplication` and the concrete Accounts `page-binding` adapter. The application
owns profile selection, planned response admission, window composition and the supported contribution
watch/reaction/reply/report/lifetime capabilities; Accounts, Threads and Report retain native reader, receipt,
engine and cursor/focus lifetimes. Ordinary routes bind live adapters. The [binding contract](../../accounts/public-profile/README.md) describes the seam.
`page-model.ts` and `overview-section.tsx` keep Agent reading and Account assembly out of the Subject renderer's value
dependency graph. The native outcomes, publication gates and work bounds are unchanged.

Decision: Search owns candidate-reading and page-visit identity behind `PageVisitHost`; Web installs the host at the
route root with session-observation and address-lease adapters, while each reader retains its native disclosure,
continuation, receipt and work-budget rules.

`candidate-reading-application.ts` owns visit identity, retirement and accepted-result binding to candidate, locale and
address. `visit-host-port.ts` defines its session, browser-observation, exposure-observation and address-lease
capabilities. `subject/page-visit-binding.tsx` installs the Web adapters at `routes/__root.tsx`; legacy Web readers
still enter through the subject compatibility wrapper until their own Goal moves them. Graph, producer history,
quotation and source-concept readers use the Search application directly, and keep their existing native outcome,
disclosure, continuation, return-receipt and work-budget behavior. Their return grammar stays page-owned; canonical
Subject base addresses use the already public `subject/load-subject` entry, and language labels use the local
`locale-presentation.ts` helper.

## Bounded page experience

A page supplies recognizable item identity, context, current viewer state and applicable actions together, so a
person can act deliberately and recover truthfully. Shared controls alone do not complete an experience without
page interaction state. Keep bounded public responses distinct from private overlays; missing producers, dropped
admitted fields and deliberately withheld fields require different remedies. Per-row point reads, invented zeros,
synthetic revisions, browser registries and client candidate scans do not supply missing page capabilities.

The [core-page audit](../../../../../docs/research/page-needs-api-render-audit.md) is supporting evidence from its
stated source revision. Earlier apps and reference-platform comparisons establish useful experience requirements,
without carrying over their transports or authority models. Its source findings establish neither current native
execution nor rendered, accessibility or publication success. Each new engine path retains derived cost and
three-scale growth checks in its owning journey; inspect the actual default journey after landing before calling
the experience complete. Prepared stories, source review and publication remain separately qualified evidence.

## Session preparation and retained readings

Decision: session preparation preserves an admitted public body; private controls bind to the first matching
prepared `browserObservation` and retire on later identity, credential, disclosure, source, descriptor, Context or
locale replacement. A new source establishes a new reading. Equal question/cache successes preserve rating selection;
actual source replacement retires it. Public DTOs may describe visible controls, but only the current prepared
observation and native admission can make a private action current. Public Person credit inspect reads that prepared
session cache and does not start another session fetch.

The initial unknown/server observation may settle to signed-out for a public source or to that source's matching
reader. This binds its existing lease without changing its generation, remounting facts or invalidating pending
callbacks. An initially mismatched admitted reader is unusable. Decision: Person, Character and nested PeopleFacts
pass optional spoiler and suitability preparation through the existing community lifetime, outside source/address
identity. Undefined keeps conservative rendering; each first prepared preference binds once without restarting
pending definitions or discarding eligible facts, selected windows or evidence. Game retains its optional spoiler
preparation. Later changes to either prepared preference retire the source, including returning to an earlier value.
Decision: ordinary Subject connections and mounted or managed Character associations also keep both preference fields
outside source, descriptor and local window identity. The route's shared `defaultReader` sentinel is conservative
preparation, not an admitted preference; actual settings bind each field independently. Preparation retains pending
native pages, selected relations and exact return frontiers without another read or visit mount. Later replacement
retires the retained window; recovery belongs to a fresh admitted source and keeps deliberate same-address restart.
Browser observation identity owns credential renewal and A/B/A,
including equal successful session replacement and temporary authority loss between React renders. A current
observation's first exposure success may prepare; its replacement, invalidation, removal or failure retires the
reading. Unscoped viewer exposure changes conservatively retire it. Recovery requires a fresh admitted source.

Shared callers reviewed: album tracks; album/music release/location; Person and Character; people facts; community
regions and connections. Their remaining address descriptors and native admission remain unchanged. The shared mounted
`subject-community-current-retirement.test.tsx` exercises stable preparation callbacks, private-action gating,
credential/account/exposure retirement and non-revival; the Game view/recovery regressions exercise facts, selected
evidence, release rows and late results. These are source regressions pending integrated execution.
Decision: extend the existing mounted fixture and parameterize authority replacements rather than duplicate caller
fixtures. `subject-community-current-retirement.test.tsx` imports that fixture from
`subject-community-participation.test.tsx`; its initial-preparation case now expects obsolete bodies to disappear
after account replacement or a fresh source still admitted for a signed-out reader. Other assertions remain intact.
Affected caller coverage also includes `album-track-reader-recovery.test.tsx`, `music-release-reader-view.test.tsx`,
`music-location-reading-recovery.test.tsx`, `person-reader.test.tsx` and `people-facts.test.tsx`. The existing mounted
Person/Character cases cover pending definitions, nondefault preparation, conservative gates, retained selection and
inspection, preference retirement and late-result rejection; their execution remains deferred. Cost remains one
definitions read per admitted visit, bounded local fact projection and one explicitly selected inspection.
The mounted cases in `m1-character-public-reading.test.tsx` and `subject-connections-navigation.test.tsx` also cover
joint and separate association preference preparation, pending reads, selected relations, exact return/focus and
terminal replacement with fresh-source recovery. Their original disclosure and sparse continuation assertions remain;
execution is deferred. Associations retain bounded native windows and selected inspection, one read per explicit
page action, without prefetch, per-row hydration, private snapshots or accumulated history.

## Rating presentation

The shared Subject, Book and discovery controls offer public or private visibility for each score.
New ratings use the account preference, initially private. A current score uses its saved audience.
The score editor saves the visibility and value together. Choosing a point or changing the audience on
a Book stages the change until the reader saves. A script-free form offers explicit public and private choices, preserving
the existing audience or defaulting a new score to private. Retrying an uncertain command reuses the
original audience and key. Reviews continue to cite only an explicitly selected answer.

Decision: the human question leads distinct public, imported-source, population and own-answer regions. Public
figures retain their published scale and suppression; each imported score keeps its source scale, count, date and
expandable evidence. Imported failures and retries remain visible independently of publication explanations.
The standard Subject headline, personal control and Library answers display scores out of ten.
A standard score is selectable in half-point steps. Custom questions keep
their own units and bounds. Both preserve exact command units, including zero. Readback after an uncertain
command reports current state without confirming that intent. Exact replay remains deliberate. Population disclosure stays client-only under the current
reader lease, with no private payload added to SSR. Library facts supply no public count or authority. Review
entries stay manually editable. The [private inventory](../../ratings/own-votes/README.md) owns original-pair edits.

Decision: the shared personal rating control explains preparation, signed-out sign-in and unavailable current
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
The [rating-control tests](../../../tests/rating-control.test.ts) assert visible availability and independent public
figures while retaining native zero/null assertions. The [form-identity regression](../../../tests/rating-control-form-identity.test.tsx)
now expects original-command retry/readback instead of obsolete same-value Save/discard recovery, and pins retained
intent through unavailable answers and question/scale changes, plus binding/locale retirement. Test execution, the
ordinary mounted failure/recovery visit, native acceptance, phone/desktop review and promoted acceptance remain
verifier obligations.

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
`entitlement.list` after hydration and sign-in. [Commerce](../../../../../services/kernel/src/commerce/README.md#subject-offer-entry)
owns offer admission, terms, checkout consent and the session-bound reads.

The shared pattern is `Patterns/Subjects/Purchase entry slot` (empty, populated, private pending). It uses recorded public Subject composition and an owner-region fixture that makes no business claim. Source integration and this prepared pattern establish neither native journey acceptance nor full page/visual review. [Shell navigation](../../shell/README.md#navigation-contributions) records root composition with contributed creation links and a Commerce-owned private component.

## Composition render identity

Decision: `CompositionRender` keeps its Puck render config while its registry has equal entries and its definitions, root and document root are unchanged, and each slot callback is invoked for its content, so composed controls stay mounted through sibling and route re-renders while a new document or registry entry still remounts them.

## Configured Type List

Subject and Zone Type Lists use the same native-window presentation with the order and links supplied by each
route. An empty window with a next cursor explains that more results may follow and keeps the exact continuation
link. A terminal empty window uses the shared `EmptyState` title as a polite status. Failed reads keep the
owning route's recovery message and action.

The shared [cover preview](../../../../../packages/ui/src/components/cover-card.tsx) mounts each row once. The
same named list snaps horizontally below the grid breakpoint and becomes a grid above it. The scroll
container has a keyboard tab stop at the narrow width. Dedicated full lists use the regular cover grid.

Native response admission retains the absolute minimum delay from the shared [Retry-After parser](../../kernel/retry-after.ts).
The [wait hook](../../kernel/use-retry-wait.ts) enables manual actions when the delay passes. The selected
Realm list still binds Retry, its exact cursor and focus to the current reader and visit.

## Composed member continuation

Decision: each mounted Members node retains first-admitted rows and supplied facts in native order per canonical
Subject ID; More/Retry appends one native page, transient failures preserve the exact cursor, and successful explicit
restart replaces the reading.

Collection and Library Members keep all explicitly revealed rows, including through duplicate-only and empty
intermediate pages. The renderer mounts at most 24 cards, the composition's maximum Members page size. Previous
and Next traverse loaded windows locally, while More reads from the current native frontier. Subject UUID
comparison ignores letter case. The first disclosed row owns its label, summary and facts together. Facts remain
supplied card metadata, with no derived total or authority and no extra lookups.

Each explicit More/Retry makes one existing bounded native page read. No prefetch, refill or scan runs. The node
retains only projected cards, their facts, a canonical identity set, the current cursor and the existing bounded
cursor-cycle detector; it keeps no page bodies or traversal history and has no row/page cap. Projection and retained
data grow with explicitly disclosed rows and canonical identities. A detected cursor cycle keeps the current
reading while offering Start again. Failed restart repeats the cursor-free request; admitted restart establishes
fresh rows, facts, identities and progress. Transient/invalid responses preserve the current reading and exact
retry. Native 401/403/409 retire it before cursor-free recovery; 404 conceals the node. Reader, target, node,
configuration, initial-section, Context or locale replacement retires all local rows, status and pending effects.
Each node owns its reading independently. Existing dedicated full-list route links keep their supplied destination.

The persistent polite status starts empty on hydration and clears completion while loading. Each admitted explicit
page announces the actual newly visible count, including zero, with the existing eight-locale completion/end
messages. Pending More/Retry stays focusable, ignores repeated activation, wraps, and keeps visible focus. A More
that keeps the same window retains focus until exhaustion, when focus moves to the visible end marker. A
replacement window focuses the section heading for keyboard traversal. Moved focus and retired requests cannot
reclaim it.

`member-list-continuation.test.tsx` pins retained order/counts, native facts, independent nodes, exact retry,
restart/retirement and keyboard exhaustion. Continued/Exhausted stories use illustrative native-format responses
through the default renderer. Their fixtures establish no native, visual or assistive-technology proof; source-only
delivery defers execution and the verifier retains those acceptance checks.

Completion and end messages use all launch locales. Failures keep the existing preparing, invalid, unavailable and
changed-reading meanings. Each node isolates its request-cache identity so a replacement reading cannot inherit
an old in-flight page. After the local end marker, Tab continues in document order. Observed native slot admission
deduplicates canonical identities only after enforcing the raw planned page bound.

The [continuation regression](../../../tests/member-list-continuation.test.tsx) and Continued/Exhausted stories
retain original integration, native, visual and assistive-technology acceptance separately from authored fixtures.

## Platform Home

The anonymous catalogue reads the active native `/` composition once and renders its supplied `TypeList` windows with the existing Search owner, limits and total read budget. A 404 is missing, rejected native requests remain rejected, and 5xx or fetch dependency failures remain unavailable with deliberate reload. The checked-in platform profile continues to declare the four intended populations; changing its source does not activate it. The publisher owns active profile delivery.

Decision: `ReactionSummary` renders public totals from the planned reactions leaf and the recorded native counts page. Each total is one text node (`Like 42`) so the visible label and count stay together. Viewer reaction stays on the header actions slot. A mismatched producer, malformed counts or Retry-After wait makes that leaf unavailable without hiding supported siblings. Mixed configured TypeList recovery uses the same declared slots: a waiting books leaf keeps its own hint while recorded recipes and reactions stay in document order. Zone TypeList uses the same configured Search admission as the catalogue TypeList. The renderer reads `OverviewContext` from the context leaf and admits kinds locally so it does not import overview or threads.

Decision: the fewest Web tests pin those states plus TypeList raw-limit admission. Composed Members use the
[canonical continuation contract](#composed-member-continuation).

## Work tag reading

The [catalogue reader](../catalogue/work-tag-reading/README.md) owns projection and paging. The Subject slot
passes its admitted read and matching release. A tag name opens the original Concept with the statement's
property and supported spoiler qualifiers. The Concept visit owns source inspection and membership filters.
Use the same slot in standalone examples and on the composed page.

A local return preserves the validated Subject address, including its locale, Realm, view, node and opaque cursor.
The fragment names a statement, property and spoiler preference. Restore the tag link on the relevant page only
if the current read still supplies that assertion at the same preference. A lost target restarts at the section
heading. Replacing the read or changing preferences cannot replay an already consumed return.

## Manga reading

Decision: present only released Manga part semantics through the ordinary Subject and existing contents/edition views; use generic facts/relations when a specialized chapter structure is unsupported. No new chapter type/property/profile is adopted by this interface.

The Manga reader is a public projection of the current composed Subject page. It groups admitted membership and edition rows by their native relation property, direction and statement identity, keeps source order, and links to exact disclosed subject IDs. Partial dates stay with the existing generic Subject fact and heading readers; relation summaries do not supply dates. The existing contents/edition views own their bounded windows and continuation. A current `via` address preserves the same localized subject, context, view and opaque window on a deliberate part visit. Public relation counts remain separate from private progress, copy ownership and parent state.

The existing generic facts, contents, editions and Relations readers remain reachable when specialized chapter configuration is unavailable. The reader does not infer a parent from a title or a row position, request each target, or read private session state for public presentation. Existing Manga correction and configured Library controls keep their owners.

Subject templates place review and discussion regions through the shared community reader. The native page owns
identity, order, continuation and disclosure. Web requires its Subject/place/kind context to match the exact
`planReads` descriptor before showing cards. Global and Realm remain independent native places, including on empty
pages. A missing or mismatched context withholds the dependent region. Realm membership remains with Accounts,
identity/context with Semantic, and disclosure/action authority with Content.

Review previews use up to six lines. Collapse blank lines between paragraphs and preserve the full
document when expanded. Show more opens the review. An up chevron at the far edge of the review,
separate from the reaction bar, collapses it and returns focus to Show more.
Show the collapse label in a tooltip on hover or keyboard focus. Place More immediately after Save.

The installed `GET /v1/subjects/:id/threads` operation remains public `subject:read`.
`SubjectThreadsResponseSchema` and `listSubjectThreads` add required current `context` and `reactionsAsOf`, while the
installed generated declaration still exposes ordinary ThreadView rows. The retained producer also projects
`reviewContext` through `feed-context.ts`: its question revision and scale are **current**, not a historical scale
snapshot. Neither that context nor the current question, personal vote or selected population supplies historical
provenance or action authority. See Content's [Subject threads contract](../../../../../services/kernel/src/content/README.md#subject-threads).

Decision: render Content's current card disclosures independently of historical citation; retain exact/lower-bound
public activity and at most two opening-post-owned images, and never fill withheld native authors from the public author batch.

The default composition consumes the installed `card.state`, `authors`, `presentation`, `media`, `comments` and
`currentness` fields from the existing generated Subject threads method. Native cards use their disclosed thread
author, document language and spoiler gate. Their media container is the exact opening post, not the thread;
images must also be declared and referenced by that opening document. Public comment coverage keeps its exact or
lower-bound count, including zero with a null activity time. Missing coverage displays no guessed count or date.
No native card starts author enrichment. The shared author batch remains available for ordinary rows; a native-card
page therefore makes zero `/v1/accounts` calls, and one ordinary-row region still makes exactly one.

The installed card does not supply historical scale/lifecycle/original-target provenance. Its reviewContext remains
current; a review's recorded citation therefore stays explicitly unavailable unless the separate historical extension
below is present. The default route does not manufacture that extension. Recorded `{questionId,units,revision}` stays
on the opening post and is shown as units with historical question metadata unavailable. Reply/reaction/watch retain
their existing owners; admitted overflow mounts `PostActions` with the route's existing verification configuration
and the original canonical thread target. Without configuration it links to that thread's owner. Opening-post
revision replacement retires the card even if its normalized advice is unchanged. Create-thread binds only native
`entry.current` Board advice from this page; a readable card's `boardId` is never a creation target.
Native `entry` uses the same `COMMUNITY_CARD_BYTES` bound as the historical card seam.

## Consumer card seam

`subject-community-card.ts` retains the minimal historical Web interface pending Content's historical provenance response. This is
not a generated declaration or a claim that the installed producer supplies it. Each optional `thread.card` has
`version: 1`, the exact `threadId` and first-post `postRevisionId`, and these closed fields:

- `citation` is `{state:'withheld'}`, `{state:'absent'}`, or `{state:'available',postRevisionId,recorded,question,originalTarget}`.
  `recorded` must exactly match the native first post's `{questionId,units,revision}`, including zero. `question`
  carries the historical `{id,revision,label,scale:{min,max,displayStep}}` and independently disclosed lifecycle
  `{state:'active'|'retired',revision}`. The units must belong to that historical scale. `originalTarget` carries
  `{id,label,mergedInto}` with nullable label and merge destination. A merge never replaces the original id.
  Only an explicit native null citation permits `absent`; withheld provenance contains no partial facts.
- `activity` is null or native `{replyCount,lastActivityAt}`. Zero replies remain zero; creation time and loaded
  window length cannot stand in for activity.
- `media` holds up to 32 `{alt,image}` entries in document order, followed by other declared attachments.
  Each `DocumentImagePresentation` must match the thread's container and the exact Post's attachment list.
  The [shared photo reader](../../threads/README.md#post-photo-previews) applies the document's visibility rules. The renderer uses `NativeDocumentImage`, including its failure,
  retry, credits and inspection. Web performs no media hydration. `RevisionProvenance` owns citation disclosure;
  the surrounding card shows its historical scale, question revision, retirement and original-target provenance.

Ordinary rows remain readable with bounded text. Null citation is unscored; a recorded citation without the above
provenance is unavailable. Reaction counts require a non-null watermark from the same native page. Counts retain
seven native kinds without a local total; omitted kinds inside an admitted object are zero. Omitted counts or
viewer slot remain unavailable; explicit null viewer reaction means no selection. Public projection removes viewer
slots. Reply, existing-thread post creation, reaction, watch and overflow controls require current native advice bound
to the exact thread and first-post revision; readable cards and Board destinations do not confer it. A new-thread composer stays unavailable until this page's native `entry` is `current` with create-thread advice.
Shared Board and command owners remain unchanged.

Every completed read gets one fresh local observation UUID, including same-URL replacement. Retirement observes
existing session/CSRF and exposure caches without reads. Account, successful session observation, exposure,
provider, locale, descriptor, same-source watermark or card-presentation replacement removes the entire card
subtree until a fresh native observation arrives. This includes citations, media inspection/retry and activity.
Away/back epochs do not revive a retired source. Each cleanup retires only its captured visit. A focused removed
card returns focus to the stable region heading; replacing the source remounts its cards and native disclosures.

## Cost

- **Session:** Retirement observes the existing session/CSRF and exposure cache owners; this slice starts zero
  session or exposure reads. A current card action carries only the actor identity needed by its existing command
  owner. Credentials remain owned by the existing session/command boundary.
- **Page:** One planned native page per placed region, at most five rows on overview or twenty in a full view,
  plus at most one shared public author batch for ordinary rows per composition page. Context, reaction freshness and current watch baseline
  come from that same page. A full view mounts at most twenty reaction controls and twenty watch controls. A sparse
  page retains its native continuation without refill; explicit retry repeats the same opaque cursor. Projection
  and cache subscriptions add zero session, media, activity, question, vote or per-card requests.
- **Commands:** Each deliberate reaction change uses the existing exact thread target and one idempotency key; an
  unresolved change retains one intent and retries that same key. A watch toggle uses the one desired-state
  PUT/DELETE currently admitted by the page; an uncertain write retries the same desired state. A confirmed watch
  transition spends that page's advice, so the inverse control waits for a fresh native page. Each card retains at most one pending reaction and one pending
  watch command, so a twenty-row region retains at most twenty of each. Reply opens the exact thread's existing
  `post.create` composer, and overflow opens that thread's existing report owner; neither adds a command here.
- **Readbacks:** Reactions use the page's counts/viewer slot without a mount read and perform at most one exact
  thread read after a successful write or one deliberate recovery check. At most twenty current reaction snapshots
  are retained, each with at most seven counters, one viewer slot and one freshness pair (140 counters total).
  Watch uses the page's current state without a mount GET, performs zero automatic reads after a write, and performs
  one GET for each deliberate Check again; at most twenty one-boolean watch states are retained. No read history or
  action polling is kept. A full region can have at most twenty reaction reads and twenty watch reads in flight.
- **Bound:** Admission limits each source row to 2 MiB + 64 KiB of serialized UTF-8 JSON, the whole page to
  `limit * rowBytes + 64 KiB` (43,319,296 bytes at twenty), each closed extension to 32 KiB and each normalized
  thread to 48 KiB. These are enforced admission limits, not promises about unaccepted transport input.
  Titles, historical labels and image alt text have at most 4096 UTF-16 units each; review summaries 280, discussion openings 2048, licences 128,
  language tags 64; timestamps 40; source/freshness decimal positions 20. Realm titles admit at most 2048 UTF-16
  units and 4096 UTF-8 bytes. Each image has at most twelve distinct format/width derivatives, dimensions 1–65536,
  placeholder strings 128/64 units, and four unique credit obligations; each credit text is at most 1024 units
  and its licence at most 80 ASCII characters. There are at most 640 images, 7,680 derivative entries and 140
  reaction counters per full region. Native ids are UUIDs; question/vote/lifecycle revisions are positive int32,
  scale units 0–4096, and counts nonnegative safe integers. One card's inspected action advice is at most 512 KiB
  of JSON, with at most two references and 256 operations per reference; action and operation-id strings are each
  at most 64 UTF-16 units. A twenty-row page admits at most 10 MiB of inspected advice. Web retains only four
  control states, at most 128 JSON bytes per row or 2560 bytes per full region; it never retains the operation list.
  Cursors are opaque, nonempty and at most 4096 UTF-16 units (at most 12,288 UTF-8 or 24,576 escaped JSON bytes).
  Native media admission inspects at most 32 supplied images within 32 KiB. Native authors retain only display name/handle (each ≤4096 units), presentation language ≤256 units, and one public count/source pair. One local observation UUID uses 36 ASCII characters. These maxima compose under the stricter JSON byte caps.
- **Retained memory:** One raw accepted native window (at most 43,319,296 JSON bytes), one normalized window
  (at most twenty × 48 KiB), one context/cursor, at most twenty distinct author keys, and at most 2560 JSON bytes
  of normalized action advice per region. Up to twenty pending reaction intents and twenty pending watch commands
  are retained, one of each per card; no command history or automatic retry queue is retained. Composition
  regions share the identity batch. Retirement retains no prior card subtree, cursor history or source registry.
  Admission temporarily materializes one page JSON string and UTF-8 buffer, then one source-row/card/normalized-row
  serialization at a time; each is bounded as above. Parsed source documents and JS object/string overhead remain
  real additional memory, not a claimed exact heap-byte measurement. The original composition response remains
  with its page owner. Rejected transport input is outside these accepted-window bounds.
- **Growth:** Projection and indexing are O(N + admitted bytes), N≤20; rendering, source comparison and retained
  card state have the same bound. The 1/5/20-row consumer checks retain one output per supplied row, with no
  accumulation, per-card hydration, reorder, refill or local totals. Native raw80 and independent 256/1024/4096
  growth evidence remains with Content and is not established by these fixtures. Action inspection is bounded by
  512 KiB per card × twenty rows; command and readback concurrency is bounded by one reaction and one watch owner
  per row, with no automatic retry or polling.

The connected Current Reading stories cover anonymous/member/writer, admitted actions with truthful recovery, zero,
changed current scale, retired/merged original target and concealed context through the native client and this seam.
Browser review at 390px/1280px, light/dark, keyboard open/action/return remains for the controller's browser check. All eight
locales share the same layout and localized historical provenance labels; continuation/retry, disclosure and media
controls retain wrapping. See [Subject pages](../../../../../docs/subject-pages.md#overview).

## Recording reader

On a Subject page, keep recording values, credit qualifiers and related destinations in reading order.
Use the shared credit labels, show the role first and keep a distinct credited name. Preserve the order
that distinguishes repeated credits. Album and edition entries use their own disclosed role targets.
An unavailable label carries no link. Keep native wording and order available in the recording inspector.
Use the [shared Sources section](../../../../../docs/subject-pages.md#selected-fact-sources) for notes,
evidence and verification. A return to a recording statement locates its row without opening an inspector.

In the standalone Recording reader, keep one inspector immediately after the selected statement’s Evidence
control in Details, Contributions or Associations, following the shared [local detail and focus rule](../../../../../packages/ui/src/components/list-presentation.mdx#member-reading).
Opening preserves focus and viewport; the next Tab reaches Close before the supplied actions. Close and unhandled
Escape return to the captured live opener with `preventScroll`. Replacement and unmount retire obsolete focus.

The ordinary Subject overview may mount the Recording reader only for `schema:MusicRecording`. It reads the exact
immutable release named by the current Subject read, and uses only that type's admitted properties and each
relation property's admitted qualifiers. Property labels and direction come from that release; relation targets
remain the exact disclosed Subject ids from the current read. Credit-group properties keep each statement's own
role, time, order and other admitted qualifier values. Work, album and release identities stay separate Subject
destinations.

If the exact release has no Recording definition, the overview gives an unsupported state and keeps Details and the
existing facts/correction controls available. A missing or mismatched release gives an unavailable state. The reader
does not infer predicates or hydrate private or historical evidence. A bounded association page links to the ordinary
Relations view, and a validated single-hop `via` address provides the return to the source page.

Recording rows use the shared reading date at its supplied precision. Inspecting a fact keeps the full calendar
and precision alongside the statement-specific value explanation. The bounded window notice and the final
navigation share one Relations destination.

Selection names an immutable statement id, independently of equal scalar values or repeated target Subject ids.
Evidence always comes from the current visit. Correction and related destinations carry that exact statement's
current localized address, retaining the admitted context and single-hop return intent. A deliberate return selects
the same current statement in place; it locates the statement only while focus is otherwise unowned. A removed
statement offers restart after admission succeeds. Pending, failed and unsupported reads retain no evidence body.
The first successful session lookup prepares the existing public reading without discarding its immutable release
or rereading it. Subsequent session, credential, locale and source replacements retire the old selection without
replaying its locator.

The reader/recovery regressions and original Recording story IDs cover local placement in all three groups,
keyboard/pointer opening, Close/Escape, repeated-target identity, exact correction/related return and retirement.
Prepared supported responses remain illustrative; native installation and phone/desktop acceptance belong to the
integrated RecordingOverview verification, including its unsupported and release recovery states.

### Cost

- **Reads:** One installed `definitions.releases` operation for the Subject read's exact immutable release. The
  existing Subject page read supplies facts, qualified values and disclosed relation targets. The separate
  [music reader](../catalogue/album-track-reader/README.md) reads one bounded inverse page to show which
  albums and editions list this recording. The player loads audio only on request.
- **Rendering:** The reader visits only the current Subject statements whose property ids appear on the admitted
  Recording type. It retains no source registry, private state, historical snapshot or local continuation. An
  incomplete native relation window links to the ordinary Relations view without refill or cursor rewriting.
- **Return:** Only the route's validated same-locale single-hop `via` address is retained in page props and propagated
  to Recording relation destinations and finite-view links. Invalid, nested or cross-locale addresses are omitted by
  the existing return-address validator.

## Visual novel characters

The Visual Novel Characters view groups the current forward `schema:character` window by its admitted
`wdt:P3831` appearance roles. VNDB's imported role labels `main`, `primary`, `side` and `appears`
supply the four group names. Other roles retain their original label and destination. Repeated
characters on distinct statements keep those statement identities. The three display levels filter
appearance and profile spoiler qualifiers before rendering. A malformed spoiler qualifier stays hidden.
The controls apply to the current visit. The routed Subject and Zone use the already admitted overview
identity when the Characters document contains only the relationship stream. The signed-in reader's initial
preference read settles before the page offers spoiler choices or release filters. Open characters, performers and linked
profile facts in the current tab. The return address identifies the character appearance, native page and
optional voice performer. A fresh visit starts from reader preferences. Restore the link only when the
same appearance and destination are still visible. Both profiles bind the first
prepared preference once, preserving their public facts through initial preparation.

Put the displayed and original names beside any voice credits. On a dense page, keep detailed
profiles in individual disclosures. Changing the spoiler level closes them. Two admitted entries can have
the same name in both scripts and the same actor. Show their admitted descriptions with those names,
checking duplicates within the visible group only. Never use the size of a higher-spoiler roster as a total.

The native visit reuses the exact same work and Context read for `wdt:P725` credits. Match only an
explicit `wdt:P453` qualifier to a character on this page. Preserve the statement's languages and enforce
its own spoiler level as well as that of the appearance. No voice is inferred from the character profile,
another work or release language. Absent or unqualified cast records leave the character visit usable.

The frame, native cursor, retry and stale-visit rules remain in the existing RelationStream. The Web
loader may admit up to 24 exact character profile reads for that one window, in batches of at most six,
with an overall 2.4-second budget. A selected continuation that lacks the work type rechecks the
work in the same Context before reading its character profiles. Profile failure retains the admitted
appearance. The compact projection shows selected current facts and a statement-bound excerpt with
inline spoilers removed, while the character's ordinary Subject route owns its full reading. It
does not fetch VNDB from a native visit.

Recurring birthdays on a Character display the localized month and day. The released stated age
is a profile fact with years as its unit. Appearance ages continue to come from the exact relationship qualifier.

The attributed Ever17 Storybook recording preserves the 8, 10 and 16 visible character records at the
three source preferences. See [fixture provenance](../../stories/support/vndb/README.md) for the
database metadata and locally written descriptions.

## Work relation region returns

Decision: Subject return parsing, bounds and URL composition live in the non-rendering `subject-visit-return.ts`
leaf, consumed by the application facade and `subject-visit-navigation.ts`. The existing composition installer
binds its narrow Semantic navigation delegates through `subject-render-binding.ts`.
The Subject leaf remains the sole navigation implementation; retain the saved Search export details through that
leaf, without a module-global navigation facade that ordinary URL helpers require to be initialized first.

Decision: retain the supported same-work Subject address and a single-hop opener, with stream/node and separate
browse/evidence focus; a replaced or no-longer-admitted reading offers an explicit restart. A new graph hop carries only
its own current opener, never the previous visit chain. An incoming (inverse) assertion keeps the opener of the stream
it was reached through and does not flip that stream.

Decision: finite work-region returns preserve Realm, node, property, direction and cursor; admit them only when the
fragment matches that selected native relation, then consume focus on the reading where it arrived.

Decision: expose the existing overview and exact native region through `showcase-work/index.ts`; select only the requested node/property/direction/current cursor, and leave finite route grammar and outer composition with Web.

### Public grouped reading

`WorkFranchiseReading` is the supported component; the retained `WorkFranchiseOverview` placement uses that same
function. `selectWorkFranchiseRegion(page, selection)` receives the acknowledged `SubjectPageData` from
`loadSubjectPage` and `{node, property, direction, cursor?}`. It returns `{page, window, continuation}` for that exact
native composition node, including unsuccessful windows; a missing or mismatched node/property/direction/cursor or
borrowed continuation returns `undefined`. `window.rows` and original assertions retain their supplied identity and
order. Identical targets remain distinct assertions. A shared read key does not transfer node continuation ownership.

Web imports those exports plus `subjectBody` and `loadSubjectPage` from the public entry. For example, acquire
`loadSubjectPage(client, subject, 'relations', locale, {realm, authorization, continuation: {node: 'sequels', cursor}})`;
select `{node: 'sequels', property: 'wdt:P155', direction: 'forward', cursor}` on its `kind: 'page'` result. Mount
`WorkFranchiseReading` with `page`, that `selection`, `reading: subjectBody(page)`, released `definitions`, `locale`,
`readerSpoiler`, `link`, validated `returnTo`/`currentHref`, and `onContinue`. Keep the existing `OverviewContext`
provider bound to that same page's Subject, selected Context/population, requested Realm/reader, release digest,
reader preferences and installed value/evidence presentation. These typed internal projections are trusted;
selection is not another authorization decision or a Subject reader.

`onContinue` receives only this node's `{node,cursor: window.next}` while its existing return lease remains current.
Web owns acquisition of the successor through `loadSubjectPage`, the acknowledged requested-reader binding and
mounting its exact selection; no query field or independent Connections cursor substitutes for that native handoff.
The component never fetches or prefetches. The first resolved browser session binds to the prepared reading,
even if it arrives after subscription. A reader-bound page still requires its matching reader. A public page
keeps its original anonymous read. Later source, release, selection or browser reader changes retire callbacks
and disclosures in the same stack, including a credential change for the same person. Equal replacement consumes
old focus intent and A/B/A cannot revive it. Missing selections show the current heading and restart. Independent
drafts and unknown commands retain their owners. Web admits only the selected native relation and matching
work-region fragment, then mounts that page and selection in the existing reader.

### Group bounds and states

The overview retains twelve assertions total, at most three per stream, allocated round-robin. A selected region
renders at most its actual admitted `window.limit` (the native paged relation cap is twelve, possibly lower), without
multiplying limits across groups. Failed, refused, concealed, absent/unrequested (204), complete-empty, unsupported,
not-caught-up and truncated streams keep separate presentations. A failed stream never erases an admitted sibling.
In the overview, a ready group links its heading to the corresponding direction in Connections. Read the
destination type alongside its title, including in the link name when a book and adaptation share a title.
The evidence disclosure identifies each end and the direction, then shows citations. Keep the original
property, assertion, release and revision together under Technical details. Spoiler gates cover the
whole association and its evidence; selected continuation behind undisclosed associations has its own reveal gate.
Reading grants neither editing nor inspection authority.

Work is O(N + W + Q + R): N is the supplied composition's at most 256 nodes/16 distinct reads, W the admitted finite
relation rows, Q their released bounded qualifier/reference parts and R the disclosed related batch. No target
hydration, history expansion or engine change is added. For UTF-8 bytes, use the actual native envelope, not a row
count or string length: B = bytes(JSON.stringify(page)). Its ceiling composes envelope framing/metadata, the at most
65,536-byte composition, released catalogue projection (within the native 4 MiB release), and each distinct native
leaf's own response bound. The Semantic link assertion contribution for a window of L admitted rows is
`L × (273A + 257S + F)`, using the native sixteen qualifiers, sixteen references of sixteen parts, 256 related-ID
budget, admitted Snak byte bound A, disclosed-summary bound S and fixed framing F. Aggregate 16-read/128-slot
admission does not itself bound bytes or backend examined rows; the [native presentation contract](../../../../../services/kernel/src/presentation/README.md#cost)
and [Semantic response bound](../../../../../services/kernel/src/semantic/README.md) retain those authorities.
The component retains the supplied page, creates one selected-window array, and performs zero native reads.

Decision: both Subject Work placements pass optional spoiler preparation, treating the shared `defaultReader` as
unprepared. Undefined renders conservatively; the first actual setting binds the existing reading outside its
source/address generation, including the context's reader preferences and supplemental row keys. Native rows,
manual disclosure, evidence and pending callbacks remain on that reading.
Exact browse/evidence return intent waits for preparation before deciding whether its current control exists; it
never reveals a hidden association. Later actual preference replacement retires the source, including A/B/A, as do
the existing source, session, release and selection replacements. `work-franchise-prepared-reading.test.tsx` shares
one native fixture across overview/finite placement and browse/evidence focus, covering preparation, retained
evidence/manual collapse and terminal replacement without duplicating caller fixtures. Execution is deferred to
the verifier.

The overview keeps the current grouped relation renderer at its existing placement. Web composes its target,
Connections and value-inspection addresses through `subjectVisitReturn`; the receiving route validates the same
address it consumes. Realm survives on overview and finite-view returns; Connections retains its own exact native
cursor/history. A finite route carries the selected node/property/direction and current cursor to the same native
selected-region consumer. Its fragment is admitted only for that node and stream. No cursor is transplanted from a
composition window into the independent Connections reader. Empty,
unavailable, historical and withheld streams keep their own current state and their own selected-stream entry.

`WorkRelation` hands back the mounted browse link or evidence summary. Returning to evidence focuses its summary
without reopening disclosure. The locator includes the original holder/assertion, stream/node, spoiler preference,
release and revision; these identify focus intent and confer no permission. Current native admission still decides
whether that control exists. Missing rows, changed release/revision or spoiler preference focus the region heading
and expose restart. Focus is consumed once for an actual address visit, so source replacement and A/B/A cannot
replay an old locator. Equal successful replacement remounts row disclosure. Browser credential/cache observation
uses the existing shared `browserObservation` and address lease; a retired source cannot rebind itself to recovery.
A return observed while that lease is retired is consumed on that reading, even if its control could not mount;
fresh equal rows cannot later inherit that focus intent.

Connections keeps its existing bounded history and exact reading checks. Target and inspection links retain that
window plus the validated work-region opener. A replacement of the mounted source consumes the prior URL intent
and requires restart before reading again, rather than replaying its old continuation. No new native call, grouping
model, evidence renderer, continuation host, source projection or inferred target is introduced by the outer journey.

## Anonymous published inspection

One inspection owns one cancellation lifetime through the prepared BFF Request and all anonymous native reads.
Close, target edits, locale/read-adapter replacement and unmount retire it; reopening starts a fresh lifetime.
An aborted aggregate starts no profile controls. The two fixed concurrent controls share its signal and retain the
immutable digest/template witness and separately observed active-head checks. Abort is best effort: serial and
current-context fences still discard retired results, and native failure semantics remain unchanged. The transport
strips credentials at the boundary with explicit omit/manual/no-store fetch options; inspection never shares viewer or page query caches.

Community's application host consumes the public `communityPublicationVisitHref` navigation capability from
`subject-visit-navigation.ts`. It composes the existing canonical Subject address, exact Realm operand and admitted
public shelf return. Community does not import Search's private Subject application. The handoff supplies no
membership, publication or access authority; the destination performs its ordinary read admission.

## Reading-first Overview

The [Subject page owner](../../../../../docs/subject-pages.md#reading-first-overview) defines the shared policy.
`SubjectDetailLead` shares the cover, identity, description and action layout across ordinary Subject pages.
`GameLeadLayout` gives landscape media more space. `SubjectDetailTabs` keeps the identity and visited panels
mounted. TanStack Query loads the selected view using its native request and reader scope. A failed background
refresh keeps the last successful panel and offers retry. In a single-window Works or Appearances directory,
a proven empty default can select one populated role already disclosed in Overview. The destination must
declare the same inverse property. The directory still links to every admitted role at its canonical URL.

`OverviewFactLinks` shares its admission and counts with the view directory. `WorkRatingHeadline` links the
public figure to Reviews. `BookReviewCount` only presents an exact Global count for the same subject and
unfiltered first window. The personal and imported scores never supply that figure or count.

To add reviews to a Subject type, place the existing [`ReviewList`](./overview.tsx) in its document.
The [composition adapter](./subject-community-view.tsx) binds that node's projected request and destination to
[`ReviewSection`](./review-section.tsx). The same component serves `placement="overview"` and `placement="page"`.
Use the [routed examples](../../stories/community/reviews/review-section.stories.tsx) to compare a guest
on a Game with a member reading a Book. The [product contract](../../../../../docs/subject-pages.md#browse-and-narrow-reviews)
owns what appears and what survives a change.

- The [community window](./subject-community-window.ts) binds reader, occurrence, return address and native cursor.
  The [feed](./subject-community-feed.tsx) shares status, ordering, row actions and continuation with Discussion.
  A standalone list has no work-level controls. A reading Overview without a review node uses `RatingsOnly`.
- The section owns the preview bound and [introduction](./review-ratings.tsx). It can keep an admitted score
  when the list fails. [Page filters](./review-filters.tsx) reuse the current public rating sources or observe
  the dedicated page's rating queries. A private author subset changes rows without changing the public score.
  Return focus only after the mounted reading becomes current. Keep the active control visible as the Post loads.
- One `BookRatingProvider` owns the personal vote, pending state and recovery with the Subject actions,
  including the Game lead. The section binds one `WriteReviewLink` to the Subject, place and reading.
  An absent personal rating control leaves valid sign-in advice usable.

A public Global read can supply sign-in advice for a signed-in visitor. The browser session determines
navigation and the [review composer](../../threads/README.md#writing-a-work-review) checks current publishing rights.
The composer identifies the posting destination separately from the source of an optional rating.
Show author identity with actual reviews. Keep denial and retry guidance by the list.
The full Reviews view places the link beside its heading. Both visits open the dedicated composer with
`subjectPublicationHref` and preserve `communityRegionReturnTo` through sign-in and the published Thread,
including the mounted list query, cursor and region. In the composer, page through joined Realms even
when a page has no visible choices. Retry the failed page or return to the first page.

Only the matching Subject page supplies the Reviews destination. A standalone rating has no route.
On a book without featured groups, keep source details available beside the shared review chart.
Reviews owns the chart for its list. Omit the separate RatingSummary there, including on Realm visits.
Show a withheld mean with the known vote count and any supplied remaining count. A failed figure
offers recovery without inferring a publication threshold from the distribution.

On Reviews, keep the selected criterion visible even if no rows match. Text, the standard rating criterion
and its star band can coexist. Selecting a different criterion replaces incompatible stars. Offer a return
to the first page with the same filters on continuation. Keep the Global chart independent of matches.
On Back from a review in either Overview or Reviews, restore the matching row's title or untitled link.
If it disappeared or became ambiguous, return to the section heading.

The [score comparison](../../../../../docs/subject-pages.md#scores-on-pages) reads the standard Work
question for Global, the configured media Realm and up to three admitted Realm choices. A selected
figure owns its own distribution. Expanded comparison and personal controls retain their existing providers.

`WORK_RATING_SOURCES` is an optional Web binding. Its `press` object maps a domain to a Realm UUID.
Its `questions` object maps a Realm UUID to an additional active Work question owned by that Realm.
Candidate sources come from the route and a bounded subscription read. Only current native question,
Realm and aggregate responses supply scores. A separately authorized Realm name can still link to
reviews without a score. Viewer replacement retires results and outstanding reads.

The ordinary page projects the supplied summary once. People profiles supply their own biography. Domain
components retain their statements, ordered members, continuations, evidence and return addresses.
The [routed story index](../../../../../docs/development/detail-page-story-acceptance.md#routed-subject-examples)
lists the primary examples. Reserve Reader for experiences that open content for reading. A subject's main
Storybook example is its routed detail page. Isolated examples name the section or recovery state they exercise.

`SubjectViewPage` supplies its own compact `SubjectFrame` identity around the framed `SubjectPage`; that frame keeps
its existing placement.

Page definitions/templates stay with Search; Library and purchase slots with Commerce; reactions and vote authority
with Content; work facts, exact releases and citations with their domain owners. The lead uses the admitted page data. A local panel loads its canonical view on demand.

The original document still owns planning, admission and counts. Projected detailed populations remain reachable in
canonical views. Reviews retain native order, authors, thread destinations, admission, lifetime and provenance;
full reviews own reactions, reporting and continuation. Synopsis retains language, spoilers and exact return.
Context, names, tags and editorial tools stay in Details after primary reading. Sources remains visible below
the tools. Collect the admitted image credit with the work's references there, preserving distinct licence
scopes. The [image viewer](../../../../../docs/development/feature-design.md#image-credits) shows the same
credit with the enlarged artwork. Standalone route templates, Zone pages and published previews
displaying the primary subject’s credited cover or synopsis append its Sources once if the template omitted them. A list or a
reference to another subject never supplies this footer. Keep action-specific warnings with their owning
component.

When a literary introduction has only the short description and no retrievable document, show the
description on its own. Keep a selected version’s unavailable notice when there are competing versions.
Keep recovery for a failed document read even when a short description is available.

The synopsis picker names the language when the reader can switch languages. It numbers only competing
versions in the same language. All displayed versions have already passed the same rank selection. Keep the
selected citations and exact return bound to that document in the [Sources footer](../../../../../docs/subject-pages.md#selected-fact-sources).
The mounted passage owns disclosure. Its footnote list moves into Notes with the same targets and return focus.
The general Sources link opens a separate reader. The [Anime example](../../stories/subjects/screen-works/anime-showcase.stories.tsx)
switches between English and Japanese and follows the evidence address.

The [composition checks](../../../tests/subject-reading-composition.test.tsx) cover reading order, one personal
rating per Subject and independent public recovery. The Book header shows an admitted public mean. Reviews owns the retry
for a failed score or distribution. On Overview the personal form owns question recovery. A host
without a rating source, including a standalone Zone, omits the personal form. An admitted pending
request or explicit failure keeps its own state. A missing figure stays
absent. The [personal rating journey](../../../tests/subject-personal-reader-rating.test.tsx) covers private
draft preservation and retirement.

Complete-page rich, sparse and section-failure stories are synthetic contract examples;
retained literary mounted suites and browser/visual review run in the dev verifier. Canonical literary story ids
remain unchanged. The Book showcase owns its comprehensive fixture family independently.

### Routed Anime reading

`Subjects/Screen Works/Film and TV` uses the actual `PageStory` route tree and the installed Subject shell and presentation profile.
The canonical synthetic production is shared by the page composer, Screen profile and inverse membership reader;
seasons and episodes keep their own identities, assertions, references, position strings and private Library state.
The main entry is a stable page with manual tabs. Contents, Characters, Credits, Relations, Reviews, Discussion,
Lists and Details use their released read plans; they do not substitute a bespoke Anime renderer. Each related
identity and community thread resolves through the same transport. One-hop Episode return retains the exact Season
window, selection and Context; the installed visit controller owns focus, receipts, currentness and continuation.

The first season spans a 20-row native window and a two-row continuation. The second has six episodes. The third
has only a title and Series membership: missing cover, dates, staff and episode population stay unknown. Series,
Season and Episode dates and duration retain released precision and units. Spoiler-qualified appearances stay gated.
Private member progress remains an independent scalar session in the existing Library destination; three episodes
of progress neither names completed episodes nor changes parent state. Synthetic Season inverse assertions illustrate
the installed read seam and do not establish native Season creation or membership write admission.

Decision: this frontend source-only delivery defers test authoring and execution, workspace typing, browser review,
builds and captures to the dev verifier; existing current-reader and episode-return assertions remain unchanged.

### Routed Game reading

The Game showcase uses the same generated `PageStory` route tree and provider boundary. `game-overview.ts` admits
the planned inverse release window through the game work component.
An unavailable release section retains work facts and its exact retry address, while withheld admission removes both.
Its independent synthetic fixture family supplies every internal catalogue destination and exact release return.
Canonical entries and the source/deferred-verification decision live in the game work owner README and web README.
