# Render community cards and distinguish historical scores

[Subject pages](README.md)

A current review can display an author and reply count even when the historical
question behind a recorded score is unavailable. Keep the public card, recorded
facts and current action advice separate. See [community entry](subject-community-entry/README.md)
for the publication destination.

## General Discussion and Questions

The [general reader](subject-discussion-read.ts) requests one native [community window](../../../../../services/kernel/src/content/discussions-contract.md#subject-community-feed).
Publication order keeps the mixed feed. Choosing recent activity on Discussion selects discussion openings only.
Questions always uses the separate question selection. Changing order starts a fresh feed while retaining the
directory cursor and publication choice. If an admitted window is empty, replace its address with the next
one up to three times while visible and online. Finish the feed before moving the directory so one replacement
retains the other cursor. A direct return to an opening, reply or question keeps its supplied address.
After three skips offer the next page. Repeated addresses offer a restart of the affected list.

For discussion openings and questions, the reader’s current reply status and latest visible reply replace public
card activity. A public count or time could include a reply withheld from this reader. Missing evidence leaves
status unknown. An accepted answer links to its selected post and revision independently of the latest reply.
Opening the latest reply or checking an [explicit unread marker](../../threads/actions.md#unread-markers)
keeps the admitted Subject window and reply link for return. Neither the feed nor the marker check advances
that boundary. Compare the same book with [two readers](../../stories/subjects/community/composed-discussion-review.stories.tsx)
when one can see a later reply that moves an older discussion above a newer opening.

## Current thread projection

Subject templates place review and discussion regions through the shared community reader. The native page owns
identity, order, continuation and disclosure. Web requires its Subject/place/kind context to match the exact
`planReads` descriptor before showing cards. Global and Realm remain independent native places, including on empty
pages. A missing or mismatched context withholds the dependent region. Realm membership remains with Accounts,
identity/context with Semantic, and disclosure/action authority with Content.

Review previews use up to six lines. Collapse blank lines between paragraphs and preserve the full
document when expanded. Show more opens the review. An up chevron at the far edge of the review,
separate from the reaction bar, collapses it and returns focus to Show more.
Show the collapse label in a tooltip on hover or keyboard focus. Place More immediately after Save.

The public `GET /v1/subjects/:id/threads` operation requires `subject:read`.
The [Content response](../../../../../services/kernel/src/content/discussions-contract.md#subject-threads)
supplies `context`, `reactionsAsOf`, entry advice and
[thread card entries](../../../../../packages/client/src/kernel/content/subject-threads-cards.d.ts).
The [producer](../../../../../services/kernel/src/content/subject-threads-cards.ts)
can project a current question and scale through `reviewContext`. Neither that
question, a personal vote nor the selected population establishes the scale
at the time of citation or grants permission to act.

Render Content's current card disclosures independently of historical citation; retain exact/lower-bound
public activity and at most two opening-post-owned images, and never fill withheld native authors from the public author batch.

Questions, mixed discussions and place-specific discussion rows use Thread's
[answer receiver](../../threads/accepted-answer-preview.ts) for `card.acceptedAnswer`.
Require a current card, a matching place and a reply distinct from the opening. The localized
link opens the selected revision and browser Back returns to the originating window. Omit the
excerpt when Content supplies `null`. An absent or malformed answer supplies no link or status.
This needs no additional list requests and remains independent of action advice.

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

The [Web receiver](subject-community-card.ts) validates a separate historical
projection when supplied. The ordinary current card alone cannot supply these
facts. An optional historical `thread.card` requires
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
  The [shared photo reader](../../threads/reading.md#post-photo-previews) applies the document's visibility rules. The renderer uses `NativeDocumentImage`, including its failure,
  retry, credits and inspection. Web performs no media hydration. `RevisionProvenance` owns citation disclosure;
  the surrounding card shows its historical scale, question revision, retirement and original-target provenance.

Ordinary rows remain readable with bounded text. Null citation is unscored; a recorded citation without the above
provenance is unavailable. Reaction counts require a non-null watermark from the same native page. Counts retain
seven native kinds without a local total; omitted kinds inside an admitted object are zero. Omitted counts or
viewer slot remain unavailable; explicit null viewer reaction means no selection. Public projection removes viewer
slots. Reply, existing-thread post creation, reaction, watch and overflow controls require current native advice bound
to the exact thread and first-post revision; readable cards and Board destinations do not confer it. A
new-thread composer stays unavailable until this page's native `entry` is `current` with create-thread
advice.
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
  come from that same page. A full view mounts at most twenty reaction controls and twenty watch controls.
  During the admitted view read, only the selected full Review or Discussion region can follow up to three
  further empty windows. Keep its address, filters, first-page counts, themes and summary. Content supplies
  fresh place and command advice for the visible rows. The first visible row ends the search for a page.
  Failed reads retry the attempted cursor. Private followed reviews have the same three-skip limit in their
  mounted history entry, with each step waiting for a visible, online visit. Projection and cache subscriptions
  add zero session, media, activity, question, vote or per-card requests.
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
  Each native discussion retains at most one accepted answer with two UUIDs and up to 320 UTF-16 units of text.
  Native media admission inspects at most 32 supplied images within 32 KiB. Native authors retain only display name/handle (each ≤4096 units), presentation language ≤256 units, and one public count/source pair. One local observation UUID uses 36 ASCII characters. These maxima compose under the stricter JSON byte caps.
- **Retained memory:** One raw accepted native window (at most 43,319,296 JSON bytes), one normalized window
  (at most twenty × 48 KiB), one context, requested and effective cursor, at most twenty distinct author keys, and at most 2560 JSON bytes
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

## Check a page

Compare anonymous, member and writer visits. Change a current scale, retire or
merge the original target and conceal the context. Preserve exact source identity
through keyboard open, action and return. Inspect wrapping in each launch locale
at phone and desktop widths in both themes. Check [the routed Overview](../../../../../docs/capabilities/catalogue/overview.md#overview)
with actual permissions separately from prepared card examples.
