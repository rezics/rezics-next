# Publish a discussion, review or reply

[Threads](README.md)

Bind the destination before editing. A review has one fixed work and a
publication place. A discussion needs the chosen Board and current rules.
On a reply, preserve the specific parent even if the visible page changes.
For unsaved text and departure, see [writing recovery](writing-recovery.md).

## New-thread destination and community rules

The Global and Realm lists open the new-thread route for their exact publication place, retaining the current
search window through sign-in. Start from Realm Home keeps its localized UUID path. Both entries avoid
preloading the composer. On denial, offer the validated return without opening an editor. The signed-in
route requires an active Realm and current participation in the same Home response it already uses for
the destination. A non-member may already have permission. Content rechecks access on submission.

For a single disclosed Realm on the discussion list, in the editor or on a discussion, confirm any
address against that UUID once with the same reader. Fall back to the full Realm ID if unavailable
or reassigned. Use the [directory label](../community/realm-discovery/README.md#public-directory)
for comparison only. Keep the original publication UUID and reject a receipt for a different place.

The signed-in new-thread route projects the posting destination only from the current board response through
`boardCommunitySource`. It does not request community details again. Global boards have no community source;
missing or unavailable producers, an explicit no-rules result and an unavailable rules revision remain separate
states. An explicit no-rules result needs no panel. Failed reads stay visible beside the posting place.
The disclosed body keeps its own post, revision, hash and licence identity and grants no posting or membership
authority.

Ordinary route revalidation may replace the current board response while the existing editor keeps its original
board intent, draft, Subject selection, review citation and idempotency key. A changed rules identity closes the old
reading, retains only its compact identity and offers deliberate inspection of the current body. The reader is bound
to the admitted thread-creation lifetime; retirement removes its private content and rejects old focus callbacks.
Text-profile rules use the existing document renderer and same-response body, with no media, member or linked-rule
reads.

The expanded reader stays in page flow on phones and uses a bounded side panel beside writing on desktop.

Keep the title and body together. The optional related discussion check follows the Subject and poll controls
so typing a title leaves the editor in place. A discussion writer can visit Drafts from the header through the
same departure guard. Offer **Save private draft** beside **Publish**. Each action prepares its own command.
Enter in the discussion title moves to the body. Nothing typed into either field can trigger publication.
Only a confirmed response establishes an account save. Browser recovery stays on this browser.
Hide private saving for polls, including unfinished ones, reviews and delegated publication.
When the outcome is unknown, show the original action in place and allow only its exact retry.
Keep focus with a writer who has already moved on.

## Look for an earlier question

For a question about a fixed Subject in a confirmed public Realm, offer
[Find questions](new-thread-related.tsx) when both the current reader and the public
directory have admission. Take the Subject and Realm from the bound editor. List
questions whose openings link to that Subject across all sections, including questions
with replies. Keep other Subjects, the current filing, return filters and list cursor
out of this lookup. **Browse questions** opens that selection in a new tab.
A separate [phrase search](../../../../services/kernel/src/content/managed-search.md#search-replies-privately)
uses the same selection and the current reader's public search route. Retire results
on loss of access. See [the example across sections](../../../../docs/research/product-visits/alreadyasked.md).

Question search fields start blank. An ordinary discussion can suggest the title locally.
Only submitting a search sends the chosen phrase in a private request. The search never
sends the body or changes the opening.

Keep the original selection search available separately. From a Realm selection such as
**Bugs** and a linked model, it covers openings and replies across that selection. It starts from
the beginning and keeps the original filters. With **No visible replies**, it searches only
titles and opening posts. It scans by publication and restores the selected sort on return.
A linked Subject directory uses its explicit Subject. A standard Board visit keeps its discussion
filters. Starting on a Subject page searches the chosen publication place. A result there can
belong to another Subject.

For a question opened from a Realm selection, the Subject thread read supplies the Realm's current
visibility. Only a confirmed public Realm can use the public directory when the writer lacks private
directory admission. A protected Realm requires its own directory admission. A search refusal keeps
the draft and never widens the search.

Continue through sparse windows. A failed or incomplete read cannot establish that the question
is new. For a title match, **Open thread** shows the current discussion in a new tab with the
original list return. The title may have changed since the search. Matches in an opening body
or reply also offer **Open matched version** for the exact Post revision. When the title and
opening body both match, the result shows the body excerpt.

The editor keeps the unsent text and publication key. **Continue writing** returns focus to the title.
Editing the title or optional Subjects retires comparisons based on them. The cross-section
search depends only on the fixed Subject and Realm for this reader. Finding a match never blocks Send.

Global and confirmed public Realms also offer a local comparison on unfiltered Boards.
The [sample read](new-thread-related-read.ts) verifies the signed-in author before requesting up
to twenty public openings by most recent visible activity and five pins. It confirms the Realm is still public with the
same reader before returning suggestions. Only the place ID enters the GET address. A changed
or missing session stops the read. The browser ranks up to four suggestions without sending draft
text or selected Subjects. The sample cannot rule out duplicates.

A reader entering from Global or a Realm can also choose a Subject from the discussion list. The picker
appears on demand. Selecting a Subject leads to its [Questions page](../../../../docs/capabilities/catalogue/community.md#subject-discussion-and-questions)
with the current publication place selected for writing. The list still covers the Subject. Its native
authoring advice determines whether the reader can ask. Answer status filters remain specific to places
that supply those statuses.

## Classify a Realm discussion

Start on a filtered Realm visit to keep that selection on return. Use the localized Realm ID even when
the reader arrived by address. Keep cursors only within the signed-in visit. A different classification
return starts a new [composer lifetime](thread-creation-lifetime.md) after the departure decision.

When the filter names an opening Subject, [Link subject](filtered-discussion-subject.tsx) offers
that original beside the title. Inspect the name and type, then check it to add the reference.
Clear it there or in **Subjects** below the body. For example, a report about a model under
**Bugs** needs both the model reference and the section choice. A Subject-backed field alone
supplies no suggestion. A question filter stays on the return even when the author writes an
ordinary discussion.

Offer this only to the personal author of a new Realm discussion. Read the directory
with the same viewer and filter. Start without return cursors. The linked view needs a readable opening
for the exact ID and type. When a window of twelve associations has no readable opening, follow up to
eight fresh `nextThreadCursor` values in this visible visit. Stay silent until there is a choice. At the
limit offer to check more. A repeated or expired position needs a restart. Retry a failed read in place.
Keep only this visit's position and recheck the same window on explicit selection. The managed
view verifies the explicit Subject even if no opening matches every condition. Discard a late result after a change of
reader, role, writing session, filing or selected Subjects. A refusal or redirect offers a jump to the
ordinary subject search. Never substitute a same-name match or infer manager approval.

A confirmed link joins the ordinary ordered list of up to 128 unique opening Subjects.
It remains removable when the author changes the filing or saves a private draft. It never
fixes the primary Subject. Publication retains the optional link's original ID. Readers check
current disclosure before showing it.

The signed-in writer reads [discussionForm](discussion-form-transport.ts) for a public or protected
Realm. A protected Realm requires current read access. Only its private directory can confirm
a suggested Subject. A writer without directory admission can still use the posting form.
It supplies the current policy and permitted labels under posting authority, independently of access
to the discussion directory. The [picker](../community/realm-community/discussion-choice-picker.tsx)
shows at most eight fields and 64 options. Before the title, summarize direct selections and call
out each unmet requirement. Expand the summary to inspect or change choices. A Subject choice
retains its original type and identity even when its localized type name is unavailable.
A local choice retains its option ID. Neither creates an opening reference. Classification does not
apply to Global, reviews, replies or private draft saves. If the writer has choices, explain beside
the private action that it omits them. Leave those choices intact while editing. Publishing a saved
draft requires a fresh decision under the current policy.

A direct managed intersection can propose an editable set of assignments. Treat a union, descendant
match, unassigned filter, unreadable option, incomplete observation or prohibited combination as
insufficient to choose. Manager privileges require an explicit choice, even when a manager follows
a filtered link. Never infer an approval from an opening being written. Review the destination
and selected values before publishing. A policy conflict reloads the choices without replacing the text.
A failed form read blocks publication and leaves draft saving available.

The [choice rules](../community/realm-community/discussion-choices.ts) check required fields,
per-field maxima and the 32-choice total. For a published Thread compare the original and proposed
paths, including ancestors. A non-manager must preserve protected choices and cannot enter or leave
a combination containing all its restricted values. Managers can approve only a reference the
current opening supplies. When new limits are lower, permit intermediate reductions and require
every limit at submission.

Submit the reviewed policy revision and exact option IDs, including an empty list for a Realm
with no fields. The Kernel rechecks current grants and policy on direct publication and the
first publication of a saved opening. A section never changes who can read the discussion.

On a fresh classified write, [decode the native problem](opening-classification.ts). A confirmed
`not_applied` conflict, missing resource or denial can have several causes. Read the same
[author’s form](discussion-form.tsx) once. When the revision changed or the assignments are no
longer permitted, keep the title, body, references and other controls. Clear an inadmissible set
as a whole. Withdraw labels and choices on lost access. Explain the change and require confirmation
for the replacement before publishing. Check the form again on focus and reconnect. Apply the
same review when a fresh Realm Home reveals the change. Restore the open choices and keyboard
position only from a current form. A matching form leaves the original refusal in place.
Only an unsuccessful read exposes **Refresh choices**. It blocks publication until recovery.
Keep a revision precondition failure and an idempotency conflict separate from a policy change.

An uncertain delivery retains the original command and key. A later refusal can precede receipt
lookup and cannot establish the first attempt’s outcome. Keep the exact retry available and
prevent a replacement. [My contributions](../community/my-realms-lifetime.md#my-contributions)
can help locate a discussion. Only a successful receipt confirms the request.
[Server drafts](own-drafts/README.md) and [Studio](../studio/drafts.md) apply the same rule.

## Writing a work review

[ReviewSection](../features/pages/review-section.tsx) links to the
[Subject publication route](../routes/subjects/$id_.publish.$placeId.$kind.tsx) with the work, place and return
region. Guests authenticate with that composer as their destination. The route verifies publication access and
mounts [NewThreadComposition](./new-thread-composition.tsx) for one fixed work. The public title in the reader's
language and the cover can appear only for that same work. Authors can change from Global to a joined Realm or back.
Use Global for a publication place. Reserve the all-readers label for a rating population.
[Compare destinations](../../../../docs/research/product-visits/realmdestination.md) by disclosed name
and distinguish matching names on the same page with their Realm references. An empty page with a
continuation leaves other memberships possible. Check visibility on the selected place, never by
looking up each membership. Keep the current place and its known visibility beside **Publish review**
even when the heading is visible. The reminder links back to the destination. Show the selected
ten-point score and count any other citations. Say when the review includes no rating. Read this
selection from the command being submitted, including a locked retry. Never echo unselected answers.
Disable publication while choosing. Check the selected place before leaving and let
the writer retry or stay with their writing on refusal.

Group the review title, body and shared bottom toolbar inside one boundary. Keep the field labels available
to assistive technology. The work title can guide the first sentence. Put optional choices below the editor.
Use the [shared editor](../../../../docs/capabilities/creation/editor.md) to fit controls to the available width.

With local drafts enabled, offer a one-time browser copy for the new place before guarded navigation.
Explain what stays behind before saving. Copy only the title and supported
document of an unsent review by the same account about the same work. Refuse attachment loss, an
unresolved submission, an existing destination copy or a full store. The writer can still continue
without copying. The original browser copy belongs to its place. The preference applies to this browser.
Never transfer theme choices, rating citations, posting authority or submission keys. Recheck admission
on arrival and [resume the matching copy](writing-recovery.md#browser-only-writing-recovery)
in an empty editor. Keep the original reading return address across the change.

[ReviewRating](./review-rating.tsx) lets the author save a ten-point rating below the editor without leaving the
[editor](../stories/book/works/review-composer.stories.tsx). Offer the editor only when the existing
Subject read identifies an exact [work target](../../../../services/kernel/src/rating/docs/votes.md#target-types).
A missing type or a different grain leaves the review writer and independently admitted citations available.
The rating dialog uses the standard work question, reader lease, audience preference and revision-checked save. Publication waits for a pending save.
Only **Show in review** includes the confirmed answer and its revision. Before selection, a screen reader
can announce the score and explain that the review will show it even if the rating is private.
A changed rating needs fresh consent.

[Review themes](./review-theme-picker.tsx) and **Other ratings** share the row below the editor.
Theme search opens beside its button or in a phone sheet. The button shows the chosen names.
Authors can inspect and change their choices in **Edit** after publication.
The work's list shows [theme counts](../../../../docs/capabilities/catalogue/community.md#review-themes).

**Other ratings** offers saved answers from Global or a joined Realm. Changing the rating source keeps
the publication destination unchanged. The source and question picker opens in a dialog. Dismiss it to
return to the button or add a citation to focus its entry in the draft. Keep the editor mounted throughout.

When memberships span pages, [find a joined source](../features/pages/rating-source-field.tsx)
by address, link or ID. Confirm current membership before offering that source. Retain the
selected source and question while browsing other pages. The question directory still checks
read access for the current visit.

Write and Edit use the [same directory](./review-questions.ts) as the full Reviews filter. Use the exact
Subject type from the opening or its [admitted review target](./thread-page-view.tsx) to distinguish
work and release questions. In a Realm, search the beginning of the question name or browse its active
questions. Global pages can contain several grains. Keep Next available even when the current page has
no eligible question. A different source or committed prefix starts at the beginning. Keep an explicit
choice in view when turning pages. Use wording, scale and a short reference to distinguish duplicate names.

Read the author's answer only for the chosen question and exact Subject. Add it only after the author
chooses to cite it. Show the chosen question, available Realm name and score once. Return focus to the
selection on add and to the picker on removal. Preserve the combined five-answer limit and each custom
question's scale. The [public filter](../features/pages/subject-review-criteria.tsx) uses the list's
audience to recover its exact question, including a secondary citation from another Realm. That read
requires no private answer and cannot establish a historical scale.

When [editing an existing review](../stories/community/reviews/rating-citations.stories.tsx), the opening
shows its published citations above the draft. Keep a custom citation's recorded units while its question,
vote revision and value still match the published snapshot. The readable question name is current. Its scale
cannot establish the historical scale. **Check current answer** reads the author's saved answer for that work
and question. A newer answer replaces the draft citation only by explicit choice. **Remove citation** drops
only that draft selection. Both actions leave the saved rating intact. Readers see changes when the author
saves the review.

On the Reviews page, **Your reviews** finds the author's work across publication places independently of
public filters. **My ratings** narrows that selection to citations of the original question. Both show the
publication place and every matching published score, including zero. For an edition or game release,
keep custom scores in their recorded units. Share up to five distinct current question names across the
ten rows. When a name is unavailable, keep the question reference. The composer checks
[the same selection](../../../../services/kernel/src/content/authors-contract.md#public-author-contribution-context)
for the chosen place before starting or copying a draft. An occupied place offers the existing review
and the option to change destination. Keep any unsent browser copy available for reading at its original
place without opening a second publisher. Only the publication command can settle a concurrent submission.

An existing review conflict with an admitted ID replaces the publication buttons with the link to the
existing review. Open it in another tab with the validated return address so the draft remains available.
Closing the notice resumes writing. A successful publication opens its Thread with the original reading
return address. The [book examples](../stories/book/works/review-composer.stories.tsx) separate these
paths. **Write a Review** keeps the submitted opening and subsequent edits for one preview visit.
**Another tab published first** keeps the unsent draft alongside a link to **Published review**.
Open the latter directly to edit the saved opening or return to the book.

## Maintaining an editorial review summary

Open the [summary Post](../../../../docs/capabilities/catalogue/community.md#editorial-review-summaries) for editing, resume its
account draft or start a discussion with one Subject. **Check review sources** uses that Subject and the
actual Global or Realm publication place. It makes no request until opened. Changing the draft body or place
retires the report. The check works independently of whether the Post appears on the Subject page.

The editor finds distinct same-site recorded revision links in the visible draft references. Each page checks
up to four exact revisions and their containing threads anonymously. A review must be a public opening in the
same place and about the same Subject. Inspect a newer version beside the recorded one. Keep an accurate historical
citation or reconsider the claim if readers can no longer check it. A failed read offers retry and establishes
nothing about withdrawal. These results never change the article, its history or permission to publish.

**Find in draft** closes the check and places the caret at the cited link. When a version appears more
than once, choose a use in draft order by its wording. The [source check](review-source-citations.ts)
counts a link across formatting changes once and excludes hidden uses. Positions and short excerpts stay
in the current draft visit. An edit retires them immediately, including while the editor prepares the
next snapshot. Dismissing the check without a choice returns focus to **Check review sources**.

The same action reads one anonymous Newest page of up to five reviews. **Add citation** appends the exact link
to the active editor as an undoable edit. Check the wording, coverage date and credit before saving. A sample
cannot establish consensus. The editor sends only the scope and citation IDs for these checks. It never visits
outside links, discloses hidden text or sends the draft to a model.

With at least one public source, **Download AI drafting brief** saves a local JSON file. Give it to an
authorized agent with the editorial copy you choose to share. The brief separates checked links on this page from recent suggestions, identifies unresolved
items by reference number and omits their addresses. Ask for suggested edits, review the sources again and
make the final changes in the Post editor. Only the ordinary author commands can save or publish the revision.

## Community polls

The discussion composer adds the optional poll to the original thread creation command. It keeps Subject selection
in the existing catalogue picker and sends only the selected Subject ID. Site links and UUIDs use one exact Subject
read under the current viewer and exclude redirects. A complete poll permits an empty opening
document, so commentary is optional. Further edits to the opening document use the ordinary post editor.

The composed reading page's `hasPoll` marker admits one point read from the current thread visit. The marker gives no
poll or voting access. The same caller reads disclosed choices, counts and their own ballot. A write keeps its exact
command and idempotency key until the outcome is known. An acknowledged or stale command reads current state once.
A session or thread replacement retires the poll visit and any pending result.

## Writing a reply

Identify the discussion by its title and a specific reply by its author and the excerpt already admitted
for this reader. Keep withheld or deleted text out of inspection and recovery. Capture that context with
the prepared submission. Editing or retrying still uses the exact original destination. A later change to
the visible selection cannot silently redirect a submitted command.

A reply starts with the [quick reply controls](../../../../docs/capabilities/creation/editor.md#complete-authoring). **Aa** reveals
formatting and **Full editor** opens the writing workspace in place. Keep the same reply target, draft,
attachments and send action through every mode. A refusal retains the current mode and writing. A confirmed
send that clears the draft returns to quick reply. New discussions and reviews start in the full workspace.

A cold composer keeps the title editable and shows a loading status until the document editor owns its
selection. Opening discussions, reviews and replies have a single editable body throughout a visit.
This preserves the order of the first keystrokes and avoids replacing a focused textbox mid-composition.
Explicit focus requests still follow the active target and yield to later keyboard navigation.

## Linked Subjects on a published opening

In the opening Post menu, choose **Edit** and expand **Linked subjects**. Remove a link by its numbered
position or add a Subject from search. Undo restores the original position. For a replacement, remove the old
link and choose the new one. The new link goes after the retained originals. The fixed primary counts toward 128.
A confirmed opening without a primary can be cleared by removing every link.

The [editor](opening-links.tsx) reads eight positions at a time. Keep names, type labels and distinctions
only for disclosed originals. A missing or redirected Subject keeps its numbered position and can be removed
explicitly. Keep every untouched ID, including any outside the current window. Search checks original IDs
against the same author's preview reader. The first four reading previews never supply the editable list.

Only a changed ordered selection sends `subjectIds`, including an explicit empty array after the final removal.
The existing revision, departure prompt and idempotency key cover a links-only edit. An uncertain request
locks the selection and retries the original payload. For an empty poll or Text opening the server compares
the original body and media against the exact pinned revision before saving links. Replacing a stale draft
reads the current opening again before another edit.

Saving any opening change ends approval of the previous revision. Independent classification decisions remain.
On a published Realm discussion, keep Save disabled while the title, document and ordered links match
the original, including after undoing a removal. An interrupted save still retries its original request.
The current Thread read supplies the new revision, links and approval context. Inspect the
[phone and desktop examples](../stories/community/threads/opening-links.stories.tsx) and
[selection cases](../../tests/opening-references.test.ts).

## Discussion titles

The author's Edit action includes the title on a published discussion or review opening. Save sends a changed
title with the exact opening revision. A stale write keeps the local edit until the author deliberately replaces
it with the current version. Acknowledged title changes reread the Thread through the existing reader, then
replace the current address using the admitted title and the same Thread ID. Old slugs continue through that
identity, and canonical navigation keeps the cursor, linked post, history and publication return. Draft titles use
the existing Studio save. [Revision and conflict coverage](../../tests/posting.test.ts) ·
[Studio coverage](../../tests/studio-native-source.test.ts)

Capture unsaved input before the editor paints so Escape still offers a choice.
Keep revision and erase idempotency keys as RFC 8941 quoted strings.
Exercise [edit conflict recovery](../../tests/post-edit-conflict-recovery.test.tsx)
and [own drafts](own-drafts/README.md). A private draft remains separate from the
submitted public revision.

### Player-reported review details

Game, edition, add-on and software release composers can insert a plain paragraph in the draft.
Only the play date is required to insert it. Preview the platform, language, build, optional device,
minutes and source before inserting. No Footprint, ownership or Library data is read. The source is
a player statement, never proof. Edit the paragraph or remove it like any other text. Published
revisions retain their original text, so omit private details before publication.

A review search such as `played=2026-01-01..2026-01-31 · linux · * · 1.2` matches a single visible
paragraph in the current opening. The dates are inclusive and either bound may be empty. The three
slots match platform, language and version exactly after ordinary review normalization. A star in
a slot accepts omissions too. Search and totals use the same current reads as other review text.
Publication order and this reported play date are independent.
