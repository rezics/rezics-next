# Read a discussion and return to its publication

[Threads](README.md)

Start with the listing or link the person followed. Keep that selection,
the active thread window and a [private reading position](actions.md#private-discussion-position)
separate. A [Board return](board-thread-return/README.md) belongs to the original visit.

## Two reports on a release

From a Realm filtered to a model release and **Open**, open the newer report.
Use **Link discussion** to find the earlier report by its title or opening, or paste a
discussion link. A pasted address supplies only a Thread ID. Select a result to
compare the visible writing from both openings. Expand longer text or open
**View discussion** in another tab for images, replies and the full context.
**Back** restores the query and page and focuses the result if still present.
A relation you chose returns only for that discussion and opening revision.

For [two reports with the same title](../../../../docs/research/product-visits/duplicatecheck.md),
check whether the failure happens before or after export. Choose the direction
and check the original before confirming a duplicate. **Link as related** works
in both directions when the reports describe different problems. Cancel leaves
both discussions alone. Neither operation combines the discussions.

The [opening comparison](thread-link-opening.ts) uses the current signed-in
reader, checks the Realm, Board, Thread and published revision against the
management read and omits spoilers. A change or loss of access interrupts
the comparison. The first confirmation reads the candidate again before
submitting the reviewed pair. Reopen a changed candidate to decide again.

[Thread links](thread-links.tsx) puts the original beside the opening. Expand
**Linked discussions** for duplicate reports and related conversations. Follow a
title to read the other discussion with its own replies and accepted answer.
**Back to conversation** returns to the previous history entry in the same tab.
The Realm link keeps the admitted list selection. Follow a Post's own revision history
for an exact citation. A relation never rewrites a citation to the other Thread.

[Managers](thread-link-editor.tsx) can remove a link from either discussion.
The open list and the manager's search read through up to three empty continuations,
including a page containing only this discussion. Back returns to a page with results.
A conflict reads the current links once. Show an existing link directly or return to
the admitted comparison for a new decision. The read never creates or removes a link.
An uncertain addition checks for the exact relation and current opening pair once.
Seeing the link confirms its presence only. Absence on a page cannot prove removal.
Retry an unresolved change with the same reviewed command. If a refresh replaces the
link or changes the linked opening, the removal dialog closes. Check the updated list
and open a new review. A change to this discussion's opening also resets the controls.
The [native contract](../../../../services/kernel/src/content/discussion-links.md)
checks both ends on each read and change. A continuation may follow an empty page.
Use **Edit classification** to set a local status and [reply controls](reply-lock.md)
to close or reopen replies when authorized. Both remain independent of the link.
The [release stories](../stories/realms/readers-across-languages/discussion-relations.stories.tsx)
include an Open queue, a locked duplicate, a question with a workaround and a lost save.

## Publication reading and return

Global discussions open at `/discussions`. Realm discussions open from Realm Home. Both enter the ordinary
Thread route. Both feeds show the current order in a single shared sort selector. Each menu item keeps its route and filters.
Keep Start and the notification bell beside the heading. Group secondary actions in More. Show opening
search and discussion filters on demand. A filtered address shows the active selections and offers
a reset. Offer reply search unless the selection excludes replies. Global keeps the place
visible above title, author and excerpt rows. On a phone the excerpt can wrap to two lines.
Both listings offer New, Hot, Latest visible activity and Oldest. New and Oldest use the first publication
date shown in the byline, including when the author saved a draft earlier. Opening searches accept up
to 256 UTF-16 code units. Changing order keeps the filters. Changing a filter keeps the explicit order.
Both changes restart the native cursor. A sparse page can still have a next page.
The first window waits for the current browser session. Global keeps the committed rows and selection together
while loading a different window. Content can return up to five first-page pins and twenty ordinary results
with one batched identity read. Only Hot displays the rank refresh time. On these pages, `sort=active`
requests Content's `sort=recent`, ordered by the latest contribution visible to this reader. Put the age
beside that reply, falling back to the byline when the opening sets the order. The link opens the exact
post. Its adjacent time control exposes the full UTC instant. Other orders keep the opening age and
a separate reply link. An accepted answer still points to its selected revision.

Check unread starts one private lookup for the selected discussion. Confirm the marker again before
jumping. Store the opener only for that navigation. A same-tab return through the place breadcrumb
restores the originating list entry and its link or unread button when still admitted. Keep the portable
row link for a fresh visit. A repeated title adds no excerpt.
Thread activity gives the public reply count once, including zero and lower bounds. The count links to the
first readable reply in the current order and restores focus on return. When activity is withheld, keep
the jump without a count. The reply bar starts or resumes the single discussion draft.
A confirmed vote stays in its target's queue until a new page takes ownership. It leaves
the conversation activity observation and unrelated reader actions current.

Use the same create, reply and watch controls for guests. Name the action and its target when asking for
an account on activation. Keep the listing on a notification return and the listing origin on a new
discussion. Return a direct reply
to the canonical conversation with the selected post and `#reply`. Only the newly admitted composer
can select a readable target. A missing target cannot fall back to an untargeted reply. A Watch return
keeps reading context without a composer fragment. No sign-in return submits a command.

A signed-in reader can receive a public discussion even after the private read settles. Keep the public text
readable. Distinguish a confirmed refusal from missing reply advice and from a moderator lock. Offer one
discussion refresh beside the reply count when the page or account advice is missing. Keep a previously
admitted editor mounted through a recheck, with its existing draft and command safeguards. A new visit
needs current reply advice before offering an editor. Membership alone never authorizes a reply.

### Save a discussion and identify the writer

Global, Realm and Subject discussion rows offer Save and Watch from the current reading window. The
first personal read belongs to opening the corresponding control. Save opens the same collection picker
on a card, in Discussion controls and on each available post. An open discussion reads bookmark
indicators in batches of at most 40 unique post IDs. Confirming an addition or removal targets the selected destination and the
exact discussion or post. Dismissing the picker preserves membership and returns focus to its trigger.
A Subject quotation has its own
destination and never inherits a Thread action. A report requires the source's report admission and
verification configuration. Sharing uses the canonical discussion address, without the caller's list
or account coordinates. A visitor can share the public conversation they are reading.

Opening an [Inbox reply](../inbox/README.md#scanning-and-filtering-notices) requires the exact admitted
post in the current thread. The URL carries its post locator and fragment. The originating Inbox
history entry supplies only a return control on that post. If the first read fails temporarily or
the resolved position expires, retry in the same history entry and locate the post again. Keep the
return only for that exact address, entry and reader. A page cursor without a target post instead
offers a first-page restart in the same order. If the post is unavailable, keep the way
back and suppress unrelated replies. When the current read still admits the opening, focus the
discussion title with the status and offer a link to that exact opening post. When the whole discussion
is unavailable, focus that explanation and offer only the return. Leave the reader there until they
choose a destination. While the exact post owns focus, compensate for initial layout
movement above it. Stop at reader input, navigation, a different focus or loss of admission.

Build the byline from this window’s public authors. Never carry identity details over from a private notice.
Keep the portrait, name and visible handle together in one profile link when a valid handle is available.
Let long names wrap. Show the handle when it is the only label or distinguishes namesakes.
Keep delegated authorship and a compact elapsed age with every post, including nested replies on the same day.
A reader arriving midway can inspect the age for its precise UTC timestamp. Keep historical revision and
moderation dates in their original context. Compare the [long name](https://storybook.rezics.dev/?path=/story/patterns-community-byline-interface--long-name)
with the byline in a nested phone reply. Use
`AccountAvatar` with the same admitted ID and label as other account surfaces. Missing and deleted authors
keep the appropriate owner label and a neutral icon. A suppressed author has no portrait or profile link.

The [profile card](https://storybook.rezics.dev/?path=/story/community-profiles-profile-card--complete)
opens on deliberate hover or keyboard focus. In a conversation the first tap on a name with a
Follow action opens the card. Its name and a second tap on the byline both go to the profile.
Other profile links open directly.
Show the complete name and handle immediately. A public profile read can add a three-line biography,
verification and published artwork from the same account’s Subject. A failed read leaves the link usable.
Tab enters the available controls. Escape returns to the link.

Keep Follow in the profile card at each reply, including deep links. It opens a dialog for the selected handle. Opening it starts a fresh target lookup.
Keep lookup and follow failures with that author. A fresh public lookup must match
the visible handle and account, rule out a move, and supply that account's own Subject. The account
ID itself never becomes the follow target.

Show visitors the same Save control as members on the opening and each reply. Name the page position,
disclosed author and discussion in the picker and account prompt. After sign-in, return to the exact post
without saving on the visitor’s behalf. Reader tools target the discussion. Keep Save and Share
directly on the opening. Replies group those actions in More, beside the vote and Reply controls.

Save toggles a private bookmark. Discussion controls target the discussion ID. The opening post and each
reply use their own post IDs. Read the current state in bounded batches and use an individual read if needed.
Add to collection opens a separate picker with visibility on each list and a confirmation before placement.
The picker also offers Liked for the exact target. Voting and scrolling never load Like records.
Selecting Liked opens its own audience editor. Cancel returns to the same list choice. Confirm Like, change visibility or Unlike explicitly. Keep failed reads and
unconfirmed changes in the picker. Refresh reads the owner record before another write is possible.

### Filter by replies and questions

Every Global and Realm discussion list offers **No visible replies** and **With visible replies**.
When the place enables answer selection, the second option splits into **Replies, no accepted answer**
and **Answered**. A protected reply can qualify for one reader while remaining invisible to another.
An unfinished scan displays an incomplete status. Follow the queue's continuation even across empty
pages. Both presence and absence queues include pins in ordinary order.

Both lists and the Thread header identify questions by the opening's explicit flag. **Questions only**
restricts results and pins independently of reply status, opening text and whether the place permits
answers. Reply status alone includes ordinary discussions. An enabled place may allow its author to
select an answer there too.

Mixed and answered results link to the exact selected revision when it remains visible to this reader.
Keep the title link to the discussion. The list never fetches answer bodies. If the reference is absent,
retain the opening excerpt. If access changes before arrival, the exact reader can withhold that version
without exposing a replacement.

Global and Realm share the same discussion rows and page controls. On narrow screens, only the title
shares a line with row actions. Give the author, date and excerpt the full width. Show the number of
visible discussions, including pins, beside the bottom controls. Keep navigation near the sort controls
as well on longer lists. Keep the buttons and page controls in place when Filters opens in its menu
or Search replies opens in a dialog. A standalone reply search can expand on its own row.

### Return to the right page

A walk from the first page can number each native window, even a sparse one. Previous follows up to
eight known cursor steps for the same locale, place, filters, order and reader. The page selector lets a
reader jump directly to an earlier retained position. Keep First separately when it falls outside that
range. The router keeps only coordinates for nine history entries. A direct cursor visit has no known
ordinal or predecessor. Never infer a total or a page number from the cursor or row count. Previous
and First share one control when they lead to the same window. No cursor trail is added to share links.
After back-forward cache restoration, a new mounted visit replaces the retired page and its private controls.

Opening a row carries its locale, publication place, order, filters and opaque cursor through the admitted
return. For an immediate same-tab visit in the same session the breadcrumb returns through the original
history entry, restoring its row and viewport. A standalone breadcrumb uses the admitted address and
focuses the returning thread link or the results if that row disappeared. An expired
cursor offers a restart with the same criteria. Copy and Share omit return operands. Reply links keep the
exact post locator. A matching Subject or Realm home return still belongs to its own source.

A published discussion in a public or protected Realm can carry its [list return](publication-return.ts)
through a linked Subject’s **Questions**. **Back to discussion list** and **Ask a question** retain the same Realm,
locale, filters and private position for managed results or a selected linked Subject. Realm Home
and directories without discussion results do not supply a list. Switching to Global drops the Realm
and its return. The destination checks access again. Asking uses the chosen Subject and current
posting permissions. A filter supplies neither another linked Subject nor management authority.

When the conversation opens its Realm directly, **Back to conversation** on that Home visit
pops back to the original entry, including an exact reply. Both the breadcrumb and community summary
use the router. Only a completed same-tab departure in the current browser session can supply the
return, including a Realm ID that resolves to its public address. The Realm URL carries no post,
profile or discussion coordinates. Separate windows, direct visits and other accounts get no inferred
origin. **Write a reply** checks the current discussion independently of membership.

### Read the opening and quote a reply

Read the opening before the accepted answer preview. The preview links to the selected revision even when the
reply is on another page. Only a matching readable post and revision get the local jump and marker. First and
last reply refer to the loaded tree. Jumps reveal collapsed ancestors without reading another page.
For an explicit question, the reader can copy two distinct exact links together. One opens the question
revision currently displayed, the other opens the reply revision originally accepted. The pair never implies
that the question was unchanged at acceptance. A reader may also select visible prose in a single post and
copy a short quotation with its revision link. Spoilers and interactive content cannot enter that selection.

A writer can instead insert the selection into the reply editor. Up to 1,024 UTF-16 code units of visible
prose become a plain block quote followed by the exact revision link and a place to continue writing.
The first quotation can select the source as the reply parent. If the draft already targets another Post,
the writer keeps that parent and the existing text. Inserting the quotation never sends the reply.

After a confirmed submission, the current writer can open or copy a direct link to their reply even if it
landed outside the loaded replies. The writer stays in place. The reply navigation menu offers a
deliberate jump to the end, resolved by a single tail lookup on activation. It does not change the
saved reading position.

Following the answer or a parent retains a keyboard return to the source link. Resume writing focuses the single
admitted editor and keeps its selected parent. Pin controls stay with place navigation, separate from personal
watch, favorite and reading position actions. Test a guest, the question author and a withdrawn answer in
[Thread Page](../stories/community/threads/thread-page.stories.tsx), and exercise delayed order changes, paging
and return in [Global](../stories/community/discussions/global-discussions.stories.tsx) at desktop and phone widths.

## Following reply branches

[Reply context](reply-context.md#bounded-page-branches) owns bounded supplied-page ancestry, local collapse and exact
parent follow/return. `ThreadReading` composes `ConversationBranches` around its passed Post and keeps its existing
reply-selection callback and single composer. The model never sorts the canonical list or reads off-page ancestors.
The existing native exact-post locator is used for missing parents; no new hierarchy producer or hydration seam is
introduced. The priority post action and document renderer interfaces are unchanged.

Find in loaded posts matches readable post text outside spoilers and can narrow it by a disclosed participant.
It includes collapsed replies on the loaded page, with numbered jumps and a return to matches. It never searches
the editor, another page or private drafts. It makes no network request and writes no query into the URL.

### Search replies in this discussion

The addressed discussion registers Replies in the [shared search field](../search/header.md#page-presets).
Keep the search and its current page of matches together over the conversation. Returning from a result
tab preserves both. Switching to global search opens a separate draft and releases the matches.
Find in loaded posts still follows branches within the loaded comments.

Without a mounted header or in an embedded discussion, keep the field beside the order selector. Below
28rem of conversation width, a magnifier opens the field just below the toolbar. In either placement, scroll results
independently of the comments. Escape and Close restore focus. Clicking outside dismisses the search
without taking focus from the destination.

This separate search starts at the first reply, even when the reader opened a later post. Each explicit
submission sends the text in a private Web POST. Next and Previous request one native reading page each.
The reader can revisit the last eight steps or restart at the beginning. An empty page can have another page.
A failed request can be retried at its original position. An expired position offers a restart.

The server verifies the current reader, locale, discussion and page position. It searches at most twenty
readable replies in native order. It excludes the opening, drafts, removed posts, spoiler text and media.
The search compares normalized text within one visible run at a time. It uses NFKC, lowercase and collapsed
whitespace. The submitted and normalized forms each allow up to 256 UTF-16 code units. A match contributes
one short excerpt, its Post ID and the revision that matched. The discussion link locates the current Post.
The version link opens that exact revision. Both use new tabs and repeat the destination's access checks.

Page history holds positions only. The query and results stay out of browser storage and links. Editing
the query or closing the panel cancels the read and drops its results and history. A changed reader,
lost access or a retired visit cannot restore a previous result. Searching leaves drafts, unread markers
and saved positions untouched.

### Search replies across discussions

Open **Search replies** on a Global or Realm discussion list, a Realm classification
selection, a Subject's Discussion page or its Questions page. Search applies to the
selection across all windows. A sparse first page still offers the search. The Subject
feed can include reviews from the same reading. Quotations have no replies. Choosing a
Realm in which to ask a question leaves the Subject-wide search intact.

On a Subject, use **Any status** beside the order to choose **No visible replies**,
**Replies, no accepted answer** or **Has a visible accepted answer**. Filtering Discussion
shows ordinary discussions only. Use Questions for directly linked questions across publication
places. Clear the filter and use either publication order to restore the mixed Discussion feed.
The order and status stay with the list when opening a hit. A question can show the accepted
revision below its opening while the latest reply and a private search lead to different posts.
[Compare two readers of the same question](../stories/subjects/community/composed-discussion-review.stories.tsx).

With **No visible replies**, choose [**Search titles and opening posts**](../stories/book/works/dream-of-the-red-chamber.stories.tsx)
on a Subject. The private search starts at the beginning of the selection. A title match opens
the current Thread. A match in the opening body also offers **Open matched version**.
Returning targets the opening or question on the original page when present. Boards and Realm
classifications keep their existing opening search and omit both reply actions under this filter.

A submitted title or opening phrase narrows the eligible discussions. When the selection allows
replies, searching them adds a separate condition on those discussions. After an opening search
misses, **Search replies instead** removes just the opening phrase, starts at the beginning and offers
the same text privately. Check the filters and submit. The [Global example](../stories/community/discussions/global-discussions.stories.tsx)
keeps the accepted-answer filter. History retains the original opening query.

The [publication and Subject sources](../../../../services/kernel/src/content/discussion-search-sources.ts)
use publication order for traversal, even when returning to a changing ranking. The
[Realm selection](../../../../services/kernel/src/content/managed-search.md) uses its
own ordered source. Each step can stop inside a long conversation. Follow **Next page**
after a short or empty window. A reply match offers the current Post and the exact matching
revision. Open either in another tab. A Subject link returns to the originating window,
using its specific row when present. A Thread beyond that window returns to the feed.
If a previously listed discussion disappears, explain the change at the feed and offer
the first page with the same filters. This also applies when an answer changes while
the reader is following a reply and the discussion now falls outside the selection.

The private phrase, excerpts and search positions live in the current visit. Closing,
editing the query or changing the reader drops them and cancels pending reads. Opening
the result repeats current access checks. Saving or sharing the discussion list carries
only its own selection.

## Subject references and community boards

[Subject previews and board creation](subject-boards/README.md) owns insertion, display overrides, participation,
template exchange, comparison and image export. These versioned components have closed validated fields.
Browser draft recovery and portable JSON retain their layout, Subject references, artwork choices and authored
text. They remove Post uploads and count the repair. Unknown components keep the fallback-only behavior below.
