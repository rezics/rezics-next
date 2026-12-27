# Reviews, discussion and questions

Follow a review to its author or the source of its score. Use Questions for a direct request about the
Subject. Check the publication place before starting a discussion or selecting a summary for a community.

[Catalogue guide](README.md) · [Compare scores](scores.md) · [Realm scope](context.md#realm-context) · [Long introductions](text.md#long-introductions)

## Review previews and private filters

The order beside Reviews defaults to recent activity. Newest first and Oldest first use publication time.
Choosing an order on Overview opens full Reviews. Changing order starts a fresh window in the same place
with the same text, rating criterion and score range. Filters retain the selected order. Scoped Discussion
uses the same native control when it reads Subject threads.

The mounted review section owns the overview's review preview and full Reviews destination. When the template
omits that section, community navigation can still expose an admitted Reviews view. Subject review rows place
[reviewer identity](https://storybook.rezics.com/?path=/story/community-reviews-review-section--reviewer)
beside the content on desktop and above it on phone. Stack the portrait, name, available totals and a text
Follow button on desktop. On phone, put totals below the name and Follow beside it. Drop the second total
and then the shortcut when space runs out. The link still opens the profile. The [interactive preview](../../apps/web/src/threads/reading.md#post-reading-rhythm)
shares the same Follow dialog. Author credits open a preview of the credited Subject with its own public biography,
artwork and available counts. Keep the current reading context on the destination link.
Score and date precede the title and
excerpt. Long excerpts expand in place. The native review menu follows the reaction controls when the row admits
it. Discussion and Lists keep their own navigation on either overview.

Keep community links compact even when a Subject has no activity. Give Discussion, Lists and available
Questions distinct small icons. Link the first named thread from the initial window below its destination.
Keep later pages in the full view. Show only supplied counts or counts from a current initial window.
A terminal discussion window gives an exact count, a continuation gives a lower bound and a failed read
gives neither. Back restores the same link in place while the reader and destination still match.

An editor can select critics in the optional inline review summary. Name the selector in the prose and link each
reviewer's name to the exact cited review revision. Admission applies to each source. Keep publication details on
the ordinary Post and its history. Editorial selection, account identity and Realm roles establish no professional
credential. Do not turn a selection into a separate score or require a second summary.

Signed-in readers can switch to **Accounts I follow** in the Reviews region on either page. The selection applies to
the same Subject and place, including unscored reviews unless the reader requests a rating filter. It combines with
review search and order. Keep the rating chart stable. Do not publish a count, theme breakdown or average for a
reader's follows. A single review could identify a private follow. Following implies neither friendship nor a
library state. Keep the choice and continuation out of shared addresses and caches. Back repeats the private read
for the same session and restores the review when still available. Switching off restores the ordinary window.

## Browse and narrow reviews

Use one [Review Section](../../apps/web/src/features/pages/review-section.tsx) for any Subject type.
Place `ReviewList` in the document. The [page binding](../../apps/web/src/features/pages/README.md)
uses the first review node for the work's score and invitation, and the requested node on continuation.
A second list keeps its own rows and return address. Without a review list a work can still show
[ratings](scores.md#scores-on-pages). Keep the personal vote with the Subject actions.

Compare the [Game Overview](https://storybook.rezics.com/?path=/story/community-reviews-review-section--overview)
and [full Book Reviews](https://storybook.rezics.com/?path=/story/community-reviews-review-section--page).
Give the heading one admitted **Write a review** link. It opens the [composer](../../apps/web/src/threads/authoring.md#writing-a-work-review)
for that work and place, through sign-in for guests. Keep a denied action or failed advice by the list.
A missing personal rating control leaves the invitation available. A failed review read leaves an
independently published score readable. On the [filtered page](https://storybook.rezics.com/?path=/story/community-reviews-review-section--recovery),
retry keeps the request. Let the reader remove a filter even if the failure withheld its name. Wait
for current creation advice before showing the writing link.

Give the score and distribution, counted themes and summary separate full-width rows in that order.
On a phone, keep the standard score beside the ten bars. In a very narrow column let the complete
axis wrap below the score to preserve the targets. Show two themes initially and let **Show more**
reveal the others. Omit each absent row and its spacing independently. Place order and **Accounts I follow**
where the results begin, after the summary. Switching back to all reviews keeps the focused control visible
as the article returns. The private subset keeps an active theme removable and omits public theme counts.
The public vote distribution stays the same.

On full Reviews, use the header search for review text. Offer up to two leading themes on focus. A condition
change there submits the current text in the same place and order from the first window. Keep active themes,
score ranges and rating questions removable even with no matches. Use the chart bars to choose or clear a range.
Offer score ranges under **Filters** only when the chart cannot filter. Otherwise **Rating question** opens
the available criteria. Restore keyboard focus to the corresponding control after a change. Omit ordering
when there is only one possible result and no explicit order. A first visit with no reviews and no continuation
needs no list search or filters. Keep any admitted writing invitation.

When [two questions share a title](https://storybook.rezics.com/?path=/story/book-works-ratings-and-reviews--cited-writing-style),
distinguish them by wording, scale and step. Keep the selected question recognizable across directory pages.
Show the review's published citation for that question even when it comes second. Use its recorded units
and explain a missing original scale. A current question label can identify the filter but cannot establish
the historical scale. Keep the Global overall distribution labeled. Choosing a range replaces a custom
question filter and choosing a custom question clears the range. Keep the place, order, text and theme.

## Review themes

On any Subject with a Reviews section, show the leading [review themes](../../services/kernel/src/content/discussions-contract.md#review-themes)
and their review counts on Overview and full Reviews when supplied. Keep these separate from the optional
editorial Post and the distribution of ratings. A theme opens full Reviews for the same Subject and place,
starting at the first window and retaining the review order, text, question and score range. Opening a review
and going Back restores that filtered window. Clear the selected theme independently, even when its current
name or the matching list is unavailable. On continuation retain the choice without repeating old counts.

When writing or editing a review, the author can choose up to five Concepts or clear their selection.
Show automatic themes from the saved opening separately. Removing an embedded public Concept preview
and saving withdraws its automatic contribution. Either source can keep a theme counted. Neither
source implies a judgment about the work.

## Editorial review summaries

A contributor can publish an independent Post about public reviews. Identify the coverage and date,
link the exact public review revisions in the article and credit any assistance. Keep the article independently
publishable in its own right, including every historical version. Never import private material, transcribe
protected sources or derive prose from ratings, search matches or review reads. Links grant no access.

Every Subject with a Reviews region can show a summary on its main overview and on the first
unfiltered window of full Reviews. The first ReviewList in the composition owns the single placement,
before the review controls. Skip boards, searches, filtered windows and continuations. A summary has
no bearing on ratings, counts, search or ordering. Themes and the summary are independent. Render each
only when it has content, with its own heading and spacing. Without a selection, skip the Post read.

Show the complete Post and its inline links at the full width of the summary column. Place one question-mark
button beside the heading. It reveals the revision date, licence, **Post and credits**, history and available
reading tools together in place. Escape closes the innermost panel and returns focus to its opener.
**Post and credits** opens the exact revision with attribution and provenance. Revision history opens in
place and can show a newer version without changing the selection. Keep social bylines on the individual
reviews. Back from the Post or a cited review returns to the Reviews region. If the selection or read is
absent, ambiguous, unavailable or withdrawn, leave Reviews alone. AI assistance belongs to the independent
publishing workflow. The reader neither generates text nor infers AI authorship from a placement.

### Choose the Post for this community

A moderator who can pin discussions in the current place can choose a summary in Reviews. Copy a
Post link from a discussion in that place, open **Choose a summary** and preview it. A link to
the discussion itself previews its opening Post. A recorded revision link also leads to the
**current** text for confirmation. Check the author and community before choosing **Use this Post**.
Future published changes by the author will appear here. If the preview or selection changes before
confirmation, check it again. **Manage summary** can replace the Post or remove the selection,
even after the source becomes unreadable. The Post itself stays intact.

One [Content selection](../../services/kernel/src/content/reviews-contract.md#living-review-summaries) belongs to
the canonical Subject and the actual Global or Realm review population. Two Realms using the same
catalogue Context can choose different Posts. Only an explicit new decision can follow future edits.
An approved citation remains exact. Introductions and Book chapters keep their own editorial choices.
An interface language change never hides an otherwise readable original.

## Subject Discussion and Questions

Offer Questions alongside the open Discussion preview on the general Subject overview and as a link at the
mixed feed. It filters that feed at `/questions`. Keep it out of the overview bar and the view directory.
The mixed feed links to Questions and Quotations. On Questions, link directly to Discussion beside the work
identity and place the admitted Ask action by the heading. Each page names the task once, without an active
filter linking back to itself. Offer newest first (default) and oldest first beside the heading. Order the
entire feed by first publication. Switching order restarts only the feed and keeps the Realm directory and
publication place. Keep the ordered window in continuation, publication and question returns.
The [reply search](../../apps/web/src/threads/navigation.md#search-replies-across-discussions) following the
current list uses that same window. A question result carries the original question anchor. Quotations
stay out of the search.
A rating question defines a score, and Realm question management configures rating questions. Neither belongs
in reader Q&A. The overview link adds no feed read and carries no question count.

On wide screens show related Realms beside Discussion. On phones put the feed first and link to the directory
below it. Each list keeps its own continuation. The Questions page shows only the filtered list. Choosing Ask
in a related Realm selects the publication place without restricting the list or granting permission to post.
Switching back to Global keeps the question cursor. Use current publication advice for the composer.

From a Global or Realm discussion list, a reader can ask about a Subject directly or browse its existing
questions first. Both routes preserve the original list filters and page for the return after composing.
A visitor who cannot post can still return from Questions. Only a discussion list in the same locale and
publication place qualifies. Changing the place drops that return. The list address stays in navigation
and never changes the Subject feed query or grants posting access.

An adopted Realm can appear in the directory. Subject editors can mark one associated Realm as official and
opt in dedicated Realms as additional feed sources. Within the feed, opening discussions, reviews, questions and
direct quotations link to their existing details. A Realm with multiple subjects contributes directly
referenced content through the ordinary Subject index. Questions lists classified openings for the same
Subject. A reader can ask from that Subject with the selected publication place and return to Questions
after posting. Opening a question preserves its Subject, publication choice and cursor. The Thread return
focuses that question’s primary link in the current window, or the Questions region if the row is gone.
A discussion preview links its heading to the full list. A sparse page with a continuation still offers
a way forward. Keep the opening licence with the author and date. For discussion, question and review
cards, the reply count opens the readable conversation at Replies, including for guests. The mixed feed
retains both cursors, order and place in this return. The thread must reference that Subject and match the
requested row. Restore focus to the same reply link if still present, otherwise to the feed. Browser Back
uses the original history entry and reader. A later choice of focus wins.

The [Thread reader](../../apps/web/src/threads/actions.md#accepted-answers) owns the gated answer preview and
announces selection after confirming the exact reply revision.

Quotations uses current direct work and speaker relations on the general Subject page. A selected Context
can still expose quotations through its declared relations. Source references, speaker and credited creator
remain independently disclosed on the quotation reader.

[Content feed contract](../../services/kernel/src/content/discussions-contract.md#subject-community-feed) ·
[Quotation candidate contract](../../services/kernel/src/semantic/docs/subject-reading.md#subject-community-quotation-candidates)

## Community cards

Content's `listSubjectThreads` and `SubjectThreadsResponseSchema` add current context and reaction freshness; the
retained producer's `reviewContext` supplies a current question, not a historical scale snapshot. The generated
client still declares ordinary ThreadView rows. The default reader consumes Content's installed current card
through the existing generated method: disclosed
thread authors, document language/spoiler presentation, opening-post-owned media and public activity coverage.
Its exact/lower-bound reply count remains independent of nullable last activity; missing coverage is unavailable.
The optional versioned `card` seam separately binds historical citation, media and activity to the exact first-post
revision without changing generated declarations. It remains a historical interface, not evidence that the installed
producer supplies historical scale, lifecycle or original-target facts. `recorded` must exactly equal the
first post's citation. `question` supplies its own historical id, revision,
label and min/max/step; current lifecycle is separate. `originalTarget` retains its id/label even when `mergedInto`
names the current Subject. Withheld citation has no partial provenance. Media must belong to the same thread and
be declared and referenced by that exact document; it uses the existing media renderer without hydration. Native
activity, reaction counts/freshness and citation disclosure use their existing owners. Runtime selected-card action
advice is parsed separately from historical presentation and retained only as four control states; generated
declarations and `reviewContext` grant no actions. Accounts retains Realm membership, Semantic retains
identity/context authority, and Content remains the action authority.

Bind controls only to Content's current selected-card advice on the exact thread and opening-post revision;
`post.create` opens that thread's existing reply owner, and new-thread creation stays unavailable until
Content supplies a concrete Board target. Current `reviewContext` grants neither historical provenance nor
action authority.

Render Content's current card disclosures independently of historical citation; retain exact/lower-bound
public activity and at most two opening-post-owned images, and never fill withheld native authors from the public author batch.

The native card's media container is the opening post and each image must be declared and referenced by that exact
document. Spoiler content stays behind the existing disclosure. Admitted overflow uses the existing report menu,
original canonical thread target and route verification configuration; absent configuration links to the thread owner.
Selected opening-revision replacement retires the complete card even when control states happen to be equal.
The historical extension alone retains its thread-container contract; current native cards never fabricate it.

### Community reading cost

- **Session:** Session/CSRF and exposure replacement uses the existing cache observers and adds zero reads.
- **Page:** One native page per region (five overview/twenty full-view rows) and at most one shared author batch for ordinary rows; zero
  added question, vote, media or per-card reads. The page supplies each card's current reaction/viewer baseline and
  watch baseline. Sparse continuation never refills. Retry repeats the opaque cursor. A full region mounts at most
  twenty reaction controls and twenty watch controls.
- **Commands:** Each deliberate reaction change sends one exact-thread write with one idempotency key; an
  unresolved intent retries that same key. Each watch toggle sends the one desired-state PUT/DELETE currently
  admitted by the page, and exact retries repeat the same desired state. A confirmed watch transition spends that
  page's advice, so the inverse control waits for a fresh native page. There is at most one pending reaction command and one pending watch command per
  card: twenty of each in a full region. Reply opens the existing thread `post.create` owner. Overflow opens the
  existing thread report owner. New-thread creation has no concrete target and is not mounted here.
- **Readbacks:** Neither reaction nor watch reads on mount. A successful reaction write performs at most one exact
  thread readback; a deliberate reaction recovery check also performs one read. At most twenty current reaction
  snapshots are retained, each with at most seven counters, one viewer slot and one freshness pair (140 counters
  total). Watch performs no automatic readback; each deliberate Check again performs one GET, and at most twenty
  one-boolean watch states are retained. There is no read history or action polling. At most twenty reaction and
  twenty watch readbacks can be in flight for a full region.
- **Bound:** Source row ≤2 MiB + 64 KiB JSON bytes; page ≤`limit * rowBytes + 64 KiB`, or 43,319,296 at twenty;
  card extension ≤32 KiB; normalized thread ≤48 KiB. Text fields ≤4096 UTF-16 units, review summaries 280, discussion openings 2048, licences 128,
  language tags 64, timestamps 40, decimal source/freshness positions 20. Realm title ≤2048 units/4096 UTF-8 bytes.
  Native media admission inspects ≤32 supplied images within 32 KiB and respects the document order.
  Each retained card has ≤32 images with ≤12 derivatives each, hence ≤640 images/7,680 derivative entries per full region,
  media credit text ≤1024 units, credit licence ≤80 ASCII characters, ≤4 unique obligations, dimensions ≤65536,
  placeholders ≤128/64 units. Seven reaction counters per thread are never summed. Counts are safe integers,
  scale units 0–4096, revisions positive int32. Action advice is capped at 512 KiB JSON per card, two references,
  256 operations per reference and 64 UTF-16 units per action/operation-id string. A twenty-row page inspects at
  most 10 MiB of action advice. Web retains four fixed control states at ≤128 JSON bytes per row, ≤2560 per region;
  operation lists and command history are discarded. Cursor ≤4096 units,
  ≤12,288 UTF-8/24,576 JSON-escaped bytes; local observation UUID 36 ASCII characters. Byte admission caps are
  stricter when several text maxima coincide; oversized extensions withhold only dependent presentation.
- **Memory and Growth:** One raw accepted window, one normalized window (≤20 × 48 KiB), one context/cursor,
  ≤20 author keys, ≤2560 JSON bytes of action state, ≤20 pending reaction intents, ≤20 pending watch commands,
  and ≤20 reaction snapshots (≤140 counters) per region, and no retained prior card tree or source registry. Watch
  status retains at most twenty booleans. Admission temporarily creates
  page JSON/UTF-8 copies and one row/card/normalized-row copy at a time. Parsed-document and JS object overhead
  remains additional; these are logical admission bounds, not exact heap measurements or a transport-input cap.
  Native author display name/handle each retain ≤4096 units, presentation language ≤256 units, and activity one public count/source pair. Projection/rendering/source comparison is O(N + admitted bytes), N≤20. Consumer checks at 1/5/20 rows do not
  establish Content's raw80 or independent 256/1024/4096 growth evidence. Control concurrency remains bounded at
  one owner of each action type per row; repeated network attempts require deliberate user actions and add no
  retained command history. The [page reader contract](../../apps/web/src/features/pages/README.md) defines the closed seam.

Community pages decode only against their planned native request and its row limit; missing request metadata
or malformed rows make that region unavailable. The DTO omits place, so native board placement remains authoritative.

Every completed community read starts a fresh local visit even at the same URL; retired cleanup cannot
retire its replacement. Local visit identity grants no native authority. Continuation and retry retain the opaque
cursor within Content's nonempty 4096-character bound; continuation and recovery links have 44px minimum targets.

A retired native observation stays unavailable through an away/back browser epoch; only a fresh native
observation may admit cards again. Mounted regions observe the existing session/CSRF and exposure caches, retire
their cards, media inspection/retry, citations and activity on replacement, and return a removed card's
keyboard focus to the surviving heading.

Review the current reading as a visitor, member and author. Include unavailable actions, recovery,
zero scores, a changed scale, a retired question, a merged target and hidden context.
