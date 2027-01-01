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
[reviewer identity](https://storybook.rezics.dev/?path=/story/community-reviews-review-section--reviewer)
beside the content on desktop and above it on phone. Stack the portrait, name, available totals and a text
Follow button on desktop. On phone, put totals below the name and Follow beside it. Drop the second total
and then the shortcut when space runs out. The link still opens the profile. The [interactive preview](../../../apps/web/src/threads/reading.md#post-reading-rhythm)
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
When the selected review list has no visible results but offers another page, follow up to three empty
windows in place. Keep the editorial summary and current controls. Stop at the first visible result,
failed read or repeated position. Keep Next available if the bounded search still has a fresh position.

## Browse and narrow reviews

Use one [Review Section](../../../apps/web/src/features/pages/review-section.tsx) for any Subject type.
Place `ReviewList` in the document. The [page binding](../../../apps/web/src/features/pages/README.md)
uses the first review node for the work's score and invitation, and the requested node on continuation.
A second list keeps its own rows and return address. Without a review list a work can still show
[ratings](scores.md#scores-on-pages). Keep the personal vote with the Subject actions.

Compare the [Game Overview](https://storybook.rezics.dev/?path=/story/community-reviews-review-section--overview)
and [full Book Reviews](https://storybook.rezics.dev/?path=/story/community-reviews-review-section--page).
Give the heading one admitted **Write a review** link. It opens the [composer](../../../apps/web/src/threads/authoring.md#writing-a-work-review)
for that work and place, through sign-in for guests. Keep a denied action or failed advice by the list.
A missing personal rating control leaves the invitation available. A failed review read leaves an
independently published score readable. On the [filtered page](https://storybook.rezics.dev/?path=/story/community-reviews-review-section--recovery),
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
**Filters** offers **Rating question** and **Find a theme** as tabs in a popover or phone sheet. Offer
**Overall rating** there only when the chart cannot filter. Keep the follow switch and order in place.
Restore keyboard focus to the corresponding control after a change. Omit ordering
when there is only one possible result and no explicit order. A first visit with no reviews and no continuation
needs no list search or filters. Keep any admitted writing invitation.

**Your reviews** looks across places for the signed-in reader’s writing on this Subject. Open a sole
review directly when the first page is complete. Otherwise show the choices with their publication
places and recorded scores. Keep later pages reachable even when a page has no visible entries.
Back returns to **Your reviews** while the control is still available.

When [two questions share a title](https://storybook.rezics.dev/?path=/story/book-works-ratings-and-reviews--cited-writing-style),
distinguish them by wording, scale and step. Keep the selected question recognizable across directory pages.
Show the review's published citation for that question even when it comes second. Use its recorded units
and explain a missing original scale. A current question label can identify the filter but cannot establish
the historical scale. Keep the Global overall distribution labeled. Choosing a range replaces a custom
question filter and choosing a custom question clears the range. Keep the place, order, text and theme.

## Review themes

On any Subject with a Reviews section, show the leading [review themes](../../../services/kernel/src/content/discussions-contract.md#review-themes)
and their review counts on Overview and full Reviews when supplied. Keep these separate from the optional
editorial Post and the distribution of ratings. The six leading themes are shortcuts. On full Reviews,
offer **Find a theme** even when counts are unavailable. Search public Concepts by name, continue through
all matching Concepts or paste a supported Concept link or ID. Distinguish namesakes. Closing the search
retires its pending reads. A readable Concept can have no matching reviews.

Selecting a theme starts the first window of full Reviews for the same Subject and place. Keep the order,
text, question and score range when setting, replacing or clearing `reviewTagId`. Opening a review and going
Back restores that filtered window. Confirm the selected name from the Reviews response. Allow clearing
the theme independently even when the name or matching list is unavailable. On continuation retain the
choice without repeating old counts.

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

After a change, read the current selection in the same place. If the response was interrupted,
keep the change unconfirmed even if the current selection matches. Offer an explicit retry of
the same request only while the moderator still has the same selection and permission. A failed
read can be reloaded separately.

One [Content selection](../../../services/kernel/src/content/reviews-contract.md#living-review-summaries) belongs to
the canonical Subject and the actual Global or Realm review population. Two Realms using the same
catalogue Context can choose different Posts. Only an explicit new decision can follow future edits.
An approved citation remains exact. Introductions and Book chapters keep their own editorial choices.
An interface language change never hides an otherwise readable original.

## Subject Discussion and Questions

A book club publishes a meeting notice without attaching the book. The notice belongs in the
club's discussions. It can also appear on the book's general Discussion page if an editor chose
the club as a dedicated source. It won't appear in the book's discussion list scoped to that club.

| Where the reader starts | What the reader can find |
| --- | --- |
| [Realm discussions](../../../apps/web/src/community/realm-catalogue-navigation.md#realm-discussions-and-categories) | Discussions published in this Realm, including those without a Subject. Choosing a catalogue category leaves this list unchanged. |
| [Discussion filters](../community/realm-classification.md#choose-the-source) | Browse a current opening link, an independent assignment or an approval of an exact revision. A model can play all three roles. |
| A book on the Realm's [Works shelf](../../../apps/web/src/community/realm-community/category-row.tsx) | [Scoped Discussion](../../../services/kernel/src/content/discussions-contract.md#subject-threads) requires both that publication place and a reference to the book in the current opening Post. |
| [General Subject Discussion](../../../services/kernel/src/content/discussions-contract.md#subject-community-feed) | Readable openings referencing the Subject across places, discussions and reviews from dedicated Realms, and direct quotations. Each thread appears once and keeps its publication place. |
| **Questions** | Each question must be marked as such and reference the Subject in the opening, including questions in a dedicated Realm. |

A reply can link to a second book without adding the thread to that book's lists. A book reference
in the opening can qualify it for Subject Discussion and for
[Linked subjects](../../../services/kernel/src/content/realm-discussions-contract.md#linked-discussion-subjects)
in the Realm. Neither placement implies the Realm's endorsement of the book.
The [Realm reading](context.md#realm-context) determines which facts the page presents.
An explicit [Realm label](../../../services/kernel/src/community/docs/book-labels.md) on a Book
survives a change of reading and applies only to the club that endorsed it.

### Choose related Realms and sources

**Related Realms** lists readable communities that publish this Subject in their catalogue.
A discussion about the book alone cannot put the club in the directory. On wide screens show
the directory beside Discussion. On phones, link to the directory below the feed. The
[Web reader](../../../apps/web/src/features/pages/subject-discussion-read.ts) pages them independently.

To keep track of unanswered questions about one edition, open its Discussion view and
choose **No visible replies**. **Linked discussions** in a related Realm starts a list
there with the same order, reply filter and original Subject. For questions alone, choose
**Ask a question** for that Realm and follow **View questions in…**. The Subject page
still shows questions from across REZICS. The new link goes to that Realm's direct opening
references and starts on its first page. With private access, open [Saved views](../../products/community/realms.md#find-a-phrase-and-return-to-a-list)
there to save or subscribe. No question is posted by these steps.

With Global `context:adopt`, open [Realm settings](../../../apps/web/src/community/subject-community-realm-settings.tsx)
in this directory. Choose up to four Realms dedicated to the Subject as sources. Reserve this choice
for groups whose discussions and reviews belong here even without a direct reference. A club covering
many books can contribute through direct references alone. You can also mark one community as
the **Official Realm**. That designation adds no posts or publication rights.

[Source selection](../../../services/kernel/src/community/docs/subject-discussions.md#related-realms-and-subject-discussion-sources)
rechecks the adoption and the reader's access. [Remove a source while keeping it official](../../../services/kernel/test/content/subject-community-feed.test.ts).
In the book club example, the meeting notice drops out of the book's mixed feed. Directly referenced
openings stay eligible and the club still hosts the notice.

Each discussion or review shows its publication place and why it appears here. An author link and
a dedicated Realm can both qualify the same opening. A review brought in by the Realm can be about
a different work or edition. Read its own target beside the score.

### Ask and return

Offer **Questions** alongside a ready general Discussion preview on the Subject overview, including
an empty first page. The link adds no feed read or count. Keep it out of the overview bar and view
directory. The [mixed feed](../../../apps/web/src/features/pages/subject-discussion-view.tsx) links to
Questions and Quotations. On `/questions`, show the filtered feed, a link back to Discussion and
the available **Ask a question** action. Realm rating questions define scores separately from reader Q&A.

Choosing **Ask a question** beside a related Realm selects where to publish. The list still covers
directly related questions across places. Switching back to Global keeps the question cursor. Check
[creation advice](../../../apps/web/src/features/pages/subject-community-entry/README.md#creation-entry)
for this Subject and place before offering the composer. From a Global or Realm discussion list,
asking directly or browsing Questions first preserves the list's filters and page for return, even
if posting is unavailable. Changing the place drops that return. Only a same-locale list qualifies.

Order the mixed feed and Questions by first publication, newest first by default. Switching order
restarts the feed and keeps the Realm directory and publication choice. Keep the order and window
through paging and publication. A sparse page can still offer a continuation.
[Reply search](../../../apps/web/src/threads/navigation.md#search-replies-across-discussions) uses the
current window, excludes quotations and keeps each question's anchor.

A reply count opens the conversation at Replies, including for guests. A
[Thread return](../../../apps/web/src/threads/thread-subject-return.ts) follows the current opening’s
direct reference, even beyond the first four displayed Subjects. For a meeting notice or review
without that reference, check the actual publication place against the Subject’s dedicated sources
for the current reader. Show a separate return to Discussion without adding an author link.
Questions always require a direct reference. Keep both cursors, order and publication choice.
Restore focus to the matching title or reply link, falling back to the feed when the row disappears.
A later focus choice wins.

In Questions, mixed Discussion and a place's discussion list, **Accepted answer** opens the exact
revision the author selected. A later edit leaves the selection unchanged. Browser **Back** returns
to the same list. Spoilers keep the link without the excerpt. A hidden answer leaves no link or
status. The [Thread reader](../../../apps/web/src/threads/actions.md#accepted-answers) announces
selection after confirming the exact reply revision.

Opening the answer in the same tab keeps a [return to the originating Subject](../../research/product-visits/editionanswer.md)
for that reader and revision. Use Questions or Discussion to revisit the row, even if the reply is now
unavailable. Open the Post in the Thread to check later edits or a changed selection. When proposing a
[correction](../../products/knowledge/wiki.md#follow-up-on-a-helpful-reply), offer that Subject first only if
it still qualifies. A shared revision address conveys neither a preferred printing nor current acceptance.

The general page finds
[quotations](../../../services/kernel/src/semantic/docs/subject-reading.md#subject-community-quotation-candidates)
through current direct work and speaker relations. A selected Context can expose quotations through
its declared relations. Check source references, speaker and creator separately on the quotation reader.

## Community cards

A card links to the original thread. Keep the opening licence with the author and date. An unavailable
reply count differs from zero and from a lower bound. Read the opening's media and spoiler rules with
that revision. When the opening changes, retire the old card and its actions together.

[Web's card reader](../../../apps/web/src/features/pages/community.md#current-thread-projection) checks the
Subject, place and kind for a scoped region. The recorded review citation identifies the author's vote.
On the review, distinguish what the author published from a later change to their vote.
Show the standard score out of ten. For other citations in `reviewContext`, show the recorded
units and explain that the original scale is unavailable. Identify a current question by name
when supplied. Its scale cannot describe the earlier vote. Follow the
[historical card contract](../../../apps/web/src/features/pages/community.md#consumer-card-seam) for the
exact citation, original target and revision-specific media.

Use current action advice for the exact thread and opening revision. Reply opens that thread's
composer. A new discussion uses the [list entry](../../../services/kernel/src/content/subject-entry.ts)
for the requested Subject, place and kind. Even an empty list can offer creation. A readable row
supplies no such permission.

### Community reading cost

Use [Web's page and command limits](../../../apps/web/src/features/pages/community.md#cost) for card
projection, retained data, action retries and readbacks. Compare the [scoped read](../../../services/kernel/src/content/discussions-contract.md#cost-listsubjectthreads-context)
with the [mixed feed](../../../services/kernel/src/content/subject-community-feed.ts). A failed page
retries its original cursor. An expired cursor requires a fresh first page.

[Check the page](../../../apps/web/src/features/pages/community.md#check-a-page) as a visitor, member
and author after revoking access or changing the opening revision. Confirm that a retired card cannot
reappear on Back under another account.
