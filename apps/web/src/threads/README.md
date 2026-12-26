# Thread authoring

Decision: composed reader regressions use the existing per-file Web check lanes so server-module mocks cannot
replace later files’ native client exports. Mounted route replacements update React state; privacy and return
assertions remain unchanged. The native late-revocation cases remain the current-authority acceptance. The Content Goal seeded walk reuses that
driver with Performance `waitUntilWalkReady` hydration recovery and does not add stories. Seed token minting keeps
issuer `AUTH_ORIGIN` and forwards POST bodies through `walkIssuerForward`; the walk command restores the pinned
dump cache before the run slice, including the Financial outer command basename, and waits for identity-epoch
remaining zero before persona and seed. Worker Vite resolves Elysia/Eden ESM and live TypeBox re-exports; `vite-config.test.ts` pins that swap. The same walk receives
Accounts published-post reply, mention and moderation delivery through the default worker, current preferences,
replay, inbox and independent appeals. Catalogue CurrentPost attribution is received through those existing
authoring-controls-family and own-drafts native, resume and commands checks: live identity, null unknown and
id-free deletion, exact revision, body and licence, and viewer retirement. Ada fixtures are not native or visual
proof; no extra stories or screenshots.
Post-editing browser checks fetch the thread route only to learn Vite is up; they do not Playwright-hydrate Home
during startup, because that compiled the Home client graph until Vite died at its 2 GiB heap. Finite test Vite
starts skip SSR dependency discovery so the ready line is not held by the optimizer crawl. The same host answers
the composed `reading-page` so edit, delete and edited-marker journeys see current posts. Owner edit and erase use
the reading-page viewer when that page was admitted for the account, otherwise the signed-in session subject after
anonymous SSR; the personal read still supplies reactions and review votes. A still-unknown session does not offer
a stranger More-actions menu, so owner edit and delete appear on the first open after the session is observed.
Journey navigation waits for DOMContentLoaded and hydration, not network idle. Post slots are the thread conversation rows
(`ol[id^="thread-"] > li`); nested presentation lists are not indexes. Inline-edit discard
confirms from a capture-phase host-input flag as well as published snapshot and host text, so
Escape can confirm before Tiptap paints. Revision and erase Idempotency-Key values stay RFC 8941
quoted strings; focused post-editing cases parse that header.
The existing editing journey captures bounded client errors and failed request paths before hydration, includes the
owned server's diagnostics on failure, and closes a context when opening fails before its caller can own it. This
preserves the original hydration and editing assertions while preventing timed-out opens from accumulating browsers.

## Writing a work review

[ReviewSection](../features/pages/review-section.tsx) links to the
[Subject publication route](../routes/subjects/$id_.publish.$placeId.$kind.tsx) with the work, place and return
region. Guests authenticate with that composer as their destination. The route verifies publication access and
mounts [NewThreadComposition](./new-thread-composition.tsx) for one fixed work. The public title in the reader's
language and the cover can appear only for that same work. Authors can change from Global to a joined Realm or back.
Keep the current place and any selected ratings beside Publish while the heading is out of view.
Leave private answers out of that reminder until explicitly selected.
Disable publication while choosing. Check the selected place before leaving and let
the writer retry or stay with their writing on refusal.

With writing present, offer a one-time browser copy for the new place before guarded navigation.
Explain shared-browser exposure and what stays behind before saving. Copy only the title and supported
document of an unsent review by the same account about the same work. Refuse attachment loss, an
unresolved submission, an existing destination copy or a full store. The writer can still continue
without copying. Keep the original browser copy and any saving preference scoped to the original place.
Never transfer theme choices, rating citations, posting authority or submission keys. Recheck admission
on arrival, show any browser preview before the fields, and wait for Restore. Keep the original reading
return address across the change.

[ReviewRating](./review-rating.tsx) lets the author save a ten-point rating above the title without leaving the
[editor](../stories/book/works/review-composer.stories.tsx). The personal rating dialog uses the work
question, reader lease, audience preference and revision-checked save. Publication waits for a pending save.
Only **Show in review** includes the confirmed answer and its revision. Before selection, a screen reader
can announce the score and explain that the review will show it even if the rating is private.
A changed rating needs fresh consent.

**Other ratings** offers saved answers from Global or a joined Realm. Choosing a source keeps the
publication destination unchanged. Show the chosen question, available Realm name and score once.
Return focus to the selection on add and to the picker on removal. Preserve the combined five-answer
limit and each custom question's scale. Author edits keep the published value separate from the draft.
**Check current answer** compares that citation to a private read. A newer answer can replace the
citation only by explicit choice and reaches readers only after the author saves the revision.

On the Reviews page, **Your reviews** finds the author's work across publication places independently of
public filters. **My ratings** narrows that selection to citations of the original question. Both show the
publication place and the rating as written. The composer checks [the same selection](../../../../services/kernel/src/content/README.md#public-author-contribution-context)
for the chosen place before starting or copying a draft. An occupied place offers the existing review
and the option to change destination. Keep any unsent browser copy available for reading at its original
place without opening a second publisher. Only the publication command can settle a concurrent submission.

An existing review conflict with an admitted ID replaces the publication buttons with the link to the
existing review. Open it in another tab with the validated return address so the draft remains available.
Closing the notice resumes writing. A successful publication opens its Thread with the original reading
return address.

## Maintaining an editorial review summary

Open the [summary Post](../../../../docs/subject-pages.md#editorial-review-summaries) for editing, resume its
account draft or start a discussion with one Subject. **Check review sources** uses that Subject and the
actual Global or Realm publication place. It makes no request until opened. Changing the draft body or place
retires the report. The check works independently of whether the Post appears on the Subject page.

The editor finds distinct same-site recorded revision links in the visible draft references. Each page checks
up to four exact revisions and their containing threads anonymously. A review must be a public opening in the
same place and about the same Subject. Inspect a newer version beside the recorded one. Keep an accurate historical
citation or reconsider the claim if readers can no longer check it. A failed read offers retry and establishes
nothing about withdrawal. These results never change the article, its history or permission to publish.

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

## New-thread destination and community rules

The Global and Realm lists open the new-thread route for their exact publication place, retaining the current
search window through sign-in. The link never preloads a composer or requires another read to list discussions.
The signed-in route requires an active Realm and current participation in the same Home response it already
uses for the destination. Reading, joining and following alone cannot authorize writing. If the check fails,
the writer can return to the verified list without opening an editor. Content rechecks access on submission.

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

Decision: The expanded reader stays in page flow on phones and uses a bounded side panel beside writing on desktop.

Keep the title and body together. The optional related discussion check follows the Subject and poll controls
so typing a title leaves the editor in place. A discussion writer can visit Drafts from the header through the
same departure guard. The account draft choice stays beside Send and changes it to Save private draft.
Polls and account draft saving remain mutually exclusive. Browser recovery stays separate.

An author can check for related discussions before publishing an ordinary discussion or question. This
explicit request supplies only the publication place ID and reads one anonymous Active window of up to twenty
openings and five pins. The browser compares the draft title and selected Subjects locally and shows up to four
readable public matches. An empty sample cannot rule out duplicates. Opening a result in a new tab keeps the
draft in place. The author can also open this place's full discussion search with no draft terms, even if
the sample failed. Continue writing returns focus to the title. Changing the comparison inputs retires the result.

A reader entering from Global or a Realm can also choose a Subject from the discussion list. The picker
appears on demand. Selecting a Subject leads to its [Questions page](../../../../docs/subject-pages.md#subject-discussion-and-questions)
with the current publication place selected for writing. The list still covers the Subject. Its native
authoring advice determines whether the reader can ask. Answer status filters remain specific to places
that supply those statuses.

## Browser reader integration

Decision: Threads and moderation reporter history/status use the session-owned
[browser reader lifetime boundary](../session/README.md#supported-reader-lifetime). Activity, erasure, pins,
slow mode, authoring and revision return consume its cache-only observation or pure credential-mode vocabulary.
The existing shell session hook installs the shared cache observation once; isolated mounts continue with their
QueryClient and browser address without a Router requirement. Default navigation uses the existing optional Router;
Performance and the train own attachment to their shared session provider once its public export is delivered. Native authorization and disclosure remain in prepared server reads.

A successful session replacement, even equal data or account A/B/A, cannot restore a retired callback. Slow mode
aborts its old caller synchronously. Locale and address retirement also reject deferred focus. Thread/native page
identity, exposure, exact uncertain intent, credential and idempotency key remain with their existing feature owners;
the reader boundary never reconstructs, retries or upgrades a command. Existing outcome assertions remain unchanged;
`tests/thread-reader-boundary.test.tsx` adds cache replacement, synchronous abort, isolated host and navigation ABA
coverage. Runtime acceptance runs after integration; workspace typing is the worker acceptance.

## Reading route composition

The existing public `thread-reading-context.ts` entry supplies `ConversationKind` and `ThreadReviewContext` to the file route.
The owning components keep their admitted kind labels, current Subject target, exact source revision and citation
inspection behavior. Route composition does not borrow private presentation leaves or create another global entry.
The [review-context witness](../../tests/thread-review-context.test.tsx) exercises that entry with unchanged assertions.
Existing [review-context stories](../stories/community/threads/thread-review-context.stories.tsx) cover `AvailableCitation`,
`WithheldTarget` and `UnavailableTarget`; entry changes need no additional states.

## Discussion titles

The author's Edit action includes the title on a published discussion or review opening. Save sends a changed
title with the exact opening revision. A stale write keeps the local edit until the author deliberately replaces
it with the current version. Acknowledged title changes reread the Thread through the existing reader, then
replace the current address using the admitted title and the same Thread ID. Old slugs continue through that
identity, and canonical navigation keeps the cursor, linked post, history and publication return. Draft titles use
the existing Studio save. [Revision and conflict coverage](../../tests/posting.test.ts) ·
[Studio coverage](../../tests/studio-native-source.test.ts)

## Reply moderation

A discussion can remain readable after its moderators stop new replies. See the
[reply controls](reply-lock.md) for the public reason, review, reopening and draft recovery.

## Publication pins

Pin advice and writes use the current publication place. The [publication controls](../community/realm-community/publication-controls.tsx) bind the selected thread and admitted pin generation to the exact Realm visit.

## Accepted answers

`CONTENT_ACCEPTED_ANSWER_PLACE_ID` selects the routed UUID of Global or an authorized Realm. The signed-in reading
page indicates whether the place supports answer selection. Only there does the client request a private
selection witness. An opening author or moderator can select, replace or clear an answer only when that
witness supplies `canChange` for the same opening revision, security revision and answer selection. The command uses the exact
reply revision and current selection. Conflicts and permission changes require a fresh Thread read. The confirmed
selection links to the exact revision. The [Content owner](../../../../services/kernel/src/content/README.md)
defines admission and moderation.

## Publication reading and return

Global discussions open at `/discussions`. Realm discussions open from Realm Home. Both enter the ordinary
Thread route. Following the [2026-12-12 forum observations](../../../../ref/web/reference-structure.md#outside-references),
both feeds show the current order in a single shared sort selector. Each menu item keeps its route and filters.
Keep Start and the notification bell beside the heading. Group secondary actions in More. Show opening
search and question filters on demand. A filtered address always exposes its form and reset. Reply search
has a separate scope and remains independently reachable. Show a single question state and a compact byline.
Global keeps the place visible above title, author and excerpt rows. On a phone the excerpt can wrap to
two lines. Both listings offer New, Hot, Active and Oldest, opening search and a question status selector
when Content supplies that projection. Opening searches accept up to 256 UTF-16 code units. Changing the order
retains the filters. Changing either restarts the native cursor. A sparse page can still have a next page.
Global keeps the committed rows and selection together while loading. Its anonymous page supplies at most five
first-page pins and twenty ordinary results with one batched identity read. Ranking time belongs to Active and
Hot. A supplied answer status identifies a question in the row. A repeated title adds no excerpt.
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

Global, Realm and Subject discussion rows offer Save and Watch from the current reading window. The
first personal read belongs to opening the corresponding control. Save opens the same collection picker
on a card, in Discussion controls and on each available post. An open discussion reads bookmark
indicators in batches of at most 40 unique post IDs. Confirming an addition or removal targets the selected destination and the
exact discussion or post. Dismissing the picker preserves membership and returns focus to its trigger.
A Subject quotation has its own
destination and never inherits a Thread action. A report requires the source's report admission and
verification configuration. Sharing uses the canonical discussion address, without the caller's list
or account coordinates. A visitor can share the public conversation they are reading.

Build the byline from this window’s public authors. Never carry identity details over from a private notice.
Keep the portrait, name and visible handle together in one profile link when a valid handle is available.
Let long names wrap. Show the handle when it is the only label or distinguishes namesakes.
Keep delegated authorship and a compact elapsed age with every post, including nested replies on the same day.
A reader arriving midway can inspect the age for its precise UTC timestamp. Keep historical revision and
moderation dates in their original context. Compare the [long name](https://storybook.rezics.com/?path=/story/patterns-community-byline-interface--long-name)
with the byline in a nested phone reply. Use
`AccountAvatar` with the same admitted ID and label as other account surfaces. Missing and deleted authors
keep the appropriate owner label and a neutral icon. A suppressed author has no portrait or profile link.

The [profile card](https://storybook.rezics.com/?path=/story/community-profiles-profile-card--complete)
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

Both lists and the Thread header identify a readable question from the opening's explicit question flag.
A question can belong to a place without answer selection. Only the configured place's separate status
observation supplies the answer badge and filter. Select **Questions only** to restrict results and pins
to explicit questions at any place, with or without text or an answer status. The native reader applies
this before paging. Selecting an answer status alone retains all qualifying discussions.

Mixed results keep the status. When the reader selects Answered, offer a separate link from each
question to its publicly admitted exact answer revision. Keep the title link to the discussion.
The list never fetches answer bodies. If the reference is absent, retain the question excerpt.
If access changes before arrival, the exact reader can withhold that version without exposing a replacement.

Global and Realm share the same discussion rows and page controls. On narrow screens, only the title
shares a line with row actions. Give the author, date and excerpt the full width. Show the number of
visible discussions, including pins, beside the bottom controls. Keep navigation near the sort controls
as well on longer lists. Opening a filter or reply picker gives that space to the task.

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

When the conversation opens its Realm directly, **Back to conversation** on that Home visit
pops back to the original entry, including an exact reply. Both the breadcrumb and community summary
use the router. Only a completed same-tab departure in the current browser session can supply the
return, including a Realm ID that resolves to its public address. The Realm URL carries no post,
profile or discussion coordinates. Separate windows, direct visits and other accounts get no inferred
origin. **Write a reply** checks the current discussion independently of membership.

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

## Writing a reply

Identify the discussion by its title and a specific reply by its author and the excerpt already admitted
for this reader. Keep withheld or deleted text out of inspection and recovery. Capture that context with
the prepared submission. Editing or retrying still uses the exact original destination. A later change to
the visible selection cannot silently redirect a submitted command.

A reply starts with the [quick reply controls](../../../../docs/editor.md#complete-authoring). **Aa** reveals
formatting and **Full editor** opens the writing workspace in place. Keep the same reply target, draft,
attachments and send action through every mode. A refusal retains the current mode and writing. A confirmed
send that clears the draft returns to quick reply. New discussions and reviews start in the full workspace.

A cold composer keeps the title editable and shows a loading status until the document editor owns its
selection. Opening discussions, reviews and replies have a single editable body throughout a visit.
This preserves the order of the first keystrokes and avoids replacing a focused textbox mid-composition.
Explicit focus requests still follow the active target and yield to later keyboard navigation.

## Authoring departure and caller lifetime

Decision: stale-edit recovery reads the current post with the same author credential as the rejected revision;
the composer return preserves the admitted publication or Subject address, as successful creation does.

The default new-thread, reply and inline-edit composers compare their current local work with the mounted editor's
baseline. Changed titles, structured bodies, review or discussion selections, uploads, active submissions and
unresolved outcomes register with the page's authoring-departure owner. The owner shows one accessible Stay/Leave
decision for router navigation and coordinates an explicit discard decision for changed inline edits. Editors retain
their own draft and command state; the navigation owner keeps only live predicates and never copies a command.
Registered drafts may supply a Leave callback so the owner can retire local continuations synchronously before router
navigation resumes; this does not cancel a command already sent to the native authority.

On the thread reader, changing the post locator or page cursor can replace an inline editor even on the same
pathname. Router navigation and Back/Forward share the reply and edit decision for those changes. A fragment-only
jump keeps the same post page and does not prompt.

New-thread navigation compares the pathname and validated preset subject, including browser Back/Forward. Stay keeps
the mounted draft, references, media and focus; Leave retires it and mounts the selected board/subject context with
a fresh command key, even if search navigation reuses the loader result.
Confirming Leave retires the original caller immediately, before a replacement route read can complete.
Subject titles are display hints: title-only, unrelated query and anchor changes keep the current editor without a
prompt, as do refreshed loader command keys for the same context. Session observations still retire authority.

While any registered work needs protection, the page also installs the browser's native `beforeunload` warning.
Browsers provide its text. A confirmed submission releases protection synchronously before its existing success
navigation. A refusal keeps the changed editor protected. An unknown result remains protected with wording that
explains the local retry recovery will be lost and that leaving does not cancel or undo the request. Native sign-out
and a changed or lost session release protection and retire the old editor.

Each editor owns its in-flight reads, uploads and submission continuations. Unmounting, changing its container or
new-thread intent, or losing/replacing the signed-in subject retires that work irreversibly, including switching
away and back to the same account. Credential or locale replacement retires the mounted editor and its private recovery; a late reply cannot publish,
invalidate, rotate a key or invoke completion after retirement. Copied-image reads are aborted; late results cannot reserve an image, restore private writing, change a
replacement editor or call its parent. A prepared editor with an unknown session does not gain upload authority.
Choosing an ordinary reply parent keeps the current writing and reply-intent rules.

Copied images retain their original File and target in the existing bounded upload recovery. Explicit retry resumes
the exact reservation when known and never makes a second fresh reservation after an uncertain reserve. Removal
retires that image's recovery. Network uncertainty stays unknown. Submissions reject synchronous duplicates and
retain the exact immutable command and key for current-editor retry. Leaving only retires local continuations; an
already accepted native command is neither cancelled nor undone.

Decision: Create, reply, save and publish recovery retain one immutable original request beside one editable working
draft. Original Retry retrieves that request independently of draft preparation and uses its original sender,
credential/context, action, target/parent, revision, title, document, media and key. A changed working draft is local
writing, never another command while the original outcome is unknown. The recovery reader shows the submitted
document and action separately from current writing; imports and media changes cannot replace the request. Known
refusal releases the attempt for correction; stale edit review retains its exact-current flow. Acknowledgement clears
only the submitted working version. Newer writing and its upload ownership stay mounted, with the acknowledged
result retained until deliberate completion through the existing success/departure owner.

A same-thread refresh may replace the page reader while a reply awaits confirmation. Retry uses the current
reader for admission only while the original visit, account, session and publication place still match.
The submitted content, parent and idempotency key stay with the original request. A read cannot establish the
outcome of an uncertain command. The reader does not poll, persist a request copy or scan history.
Session, credential, locale and target retirement remove private late effects. Source assertions and stories describe this contract; native replay and mounted
accessibility verification remain separate acceptance.

The composer joins the editor's admitted image occurrences to `ComposerAttachmentEpisode` under
`thread-upload-episode`. Each occurrence retains its exact File, native command, caller and target independently,
including identical filenames or repeated selection of the same File. Current rows announce observed reservation,
byte transfer and processing stages only when they change. Accepted bytes remain pending until the editor publishes
the inserted occurrence in its validated current snapshot. An insertion failure retries that accepted occurrence
without another native command or duplicate insertion. Failed and pending rows both prevent Send.

Uncertain reservation failures offer only exact original-command retry. Known media recovery first reads that same
reservation and sends the original bytes only when still needed; it retains the 32-observation/60-second processing
bound, including the first resumed read. Neither stopped polling nor unavailable infrastructure means rejection.
An unavailable exact recovery explains that limitation without inventing a replacement receipt. Rejected images and
local type/size refusals offer fresh-file replacement. Replacement keeps the editor's tracked position and description,
but retires the old occurrence before admitting the new File. Removal stops this caller's work and removes only that
local occurrence; it makes no native cancellation or erasure claim. Unrelated text, accepted images and other failures
remain intact. Closing the transient image chooser alone does not retire a draft or an uncertain command.

One future-thread episode retains the disclosed native container across its current attachments, with independent
reservation commands per occurrence. Attachments keep using the draft key until a reservation against the existing
thread succeeds. Later images can reserve directly in that admitted container. A disclosed 409
can admit a container reservation; an undisclosed 409 without a current known container remains unavailable. Retries
retain each original key, body, viewer and any admitted container command. Accepted discard, departure, successful
creation receipt and account/credential/CSRF/board/key replacement retire the existing caller irreversibly. Old stage,
insertion and action callbacks remain inert after A/B/A. A new composer starts independently; no File, command or
private container identity is restored from browser storage. Native media already in a document retains the separate
claim-failure/check/reupload path and gains no claimability from these attachment observations.

Decision: The UI editor's narrow `renderUpload` port delegates existing retry, dismissal and replacement operations;
Threads owns localized stage/recovery copy, while the editor remains the sole insertion, description and position owner.

Decision: Publish-with-attachment acceptance is the native host walk of a Global Work Board post, a second-member
reply, exact reservation retry, type-refusal replacement, one Stay decision, and an anonymous fresh read. Component
and fake-kernel composer tests remain focused regressions, not that walk. Type-refusal replacement uses a native 415
on an admitted PNG; the editor chooser never creates a row for a locally unsupported type such as SVG.

This behavior protects against accidental departure. Signed-in, admitted new-thread and reply editors also offer
optional [browser-only writing recovery](#browser-only-writing-recovery). Unsaved changes and current-visit exact
retry still need the departure guard. Inline edits remain current-visit-only. The guard does not create, replay or
alter a write command or its authority.

A definitive edit precondition conflict exposes **Review current version** using only the current-post result
returned by that edit. The inline editor opts into paired inspection: **Your retained draft** and **Current version**
are separate, independently labelled readings. Phone panels stack; desktop panels share a bounded dialog without
horizontal page overflow. They are neither a merge nor a native revision history. The supplied current licence,
creation time and revision time appear only when present; no author or change attribution is inferred.

Each document has a local, paged section index, a complete reader and an optional selected-section reader through
`DocumentBody`. A selected section references its original block, including all text, rather than an excerpt.
Labels contain at most 96 Unicode code points and never disclose spoiler text, component payloads or image labels.
A label is navigation, not a truncated document. Image placeholders are inert because the conflict result supplies
no exact media disclosure; no media, revision or neighbouring-post request fills this reading. Installed codec
admission refuses unsupported snapshots and documents above the smaller installed native/editor limit of
2,097,152 UTF-8 JSON bytes. Oversize content is explicitly unavailable, never silently shortened or repaired.

The optional `presentation` port on `EditConflictRecovery` supplies a draft reference, monotonic local revision,
original authoring authority, abort signal, snapshot readiness and a synchronous read guard. Callers without it retain
the single-current-reader visit. The composer increments that revision before editor snapshot publication, on snapshot
failure and on every body/media-reference replacement. It retains ownership of the rich editor, media recovery,
file tools, local recovery and immutable command preparation. The route supplies the original post-reader admission
through `inspectionAdmission`; a new reader/session cannot reuse the original visit even if its displayed identity
looks the same. The original caller's guard is consulted before replacement, section navigation, spoiler disclosure
and return focus. No alternate session or content read is created.

Opening binds the exact conflict result object, post/thread/revision/security identity, current-body and media-list
references, licence, authority, signal and retained draft revision/reference. Changed writing, pending snapshots,
a replaced result or a retired admission permanently invalidates that visit and clears both readings. Reopening
uses the still-admitted conflict result afresh; it does not refresh the native post. Missing and erased current bodies
remain unavailable while the draft stays editable under its existing admission. Unknown delivery never opens this
visit: it retains the exact original key and immutable payload for retry/readback in its existing owner.

**Keep editing**, cancellation and Escape change no draft value, selection, media recovery or command intent. Return
restores the originating editor selection where supported, falling back to its Review button if needed; a newer
outside pointer/focus action wins. Closing frees document projections. Retirement cancels selection/focus state and
late callbacks. **Replace draft with current** is the existing destructive confirmation: it only replaces local
writing through the original owner callback, retires discarded uploads and resets the settled command with a fresh
key and returned base revision. Replacement submits nothing and adopts no native revision. Only the existing
explicit **Save changes** prepares the next command.

Projection performs bounded codec/byte admission and one O(B + N) node walk; it retains only two original document
references, bounded labels/offsets and constant-size visit data. Each index page mounts ten section controls, so the
paired dialog mounts at most twenty. Each side mounts one reader, either the full document or one complete selected
block. Paging starts zero requests; opening review adds zero reads and local replacement adds zero writes.

Decision: opening Review explicitly opens both full readings; selecting an index entry shows that entire section,
and **Read full document** restores the complete reader without changing either writing.

The inline edit still inherits native licence and review metadata and offers no separate controls for them.
Revision commands send that inherited licence. An author-erased slot without a restore window shows
“Removed by its author” and no overflow menu; a restorable deletion keeps the deleted tombstone, copy
menu and restore control. Edit discard reads live draft dirtiness, including the editor host text and a pending
snapshot, so Escape can confirm before the debounced onChange paints.

## Browser-only writing recovery

“Save in this browser” explicitly enables a device-local copy of confirmed-unsent text/document and title for the
mounted draft. It is not server autosave or device sync. Other users of the same browser profile may inspect its
storage; the privacy explanation appears before enabling saving. Stopping saving retains the last copy; Discard
removes that exact browser copy while leaving the live editor intact. Changes need 750 ms idle time to reach storage,
so departure protection remains necessary, including immediately after editing a saved draft.

A later signed-in, admitted visit loads only the same account and context, presents a dated plain-text preview and
requires Restore or Discard. It never injects text on load. Restore confirms replacement when the editor already
contains writing, validates the installed document schema again and allocates a fresh current-visit command key.
The current admission, thread, reply parent and selected Subject ids must match. It does not restore fetched labels,
review citations or selections into another route; the current page owns those values and native submission checks
remain authoritative. No loader, network autosave or new native producer is added.

Decision: Without an installed reload media-admission method, browser copies retain attachment descriptions as text
and require attaching files again; they store no upload references, upload permissions or opaque component payloads.
Validated [board references](#subject-references-and-community-boards) retain their non-upload fields.

The versioned private namespace `rezics:private-writing:v1` uses one bounded metadata index and 16 fixed payload
slots. Each serialized payload envelope is at most 128 KiB in UTF-8, including its title, document, text projection
and format metadata, for a 2 MiB committed payload ceiling. Metadata has a separate 64 KiB bound. New copies use an
empty slot; when full, the oldest copy (including copies older than 30 days) is proposed for replacement with its
date and explicit confirmation before any replacement. No old copy is silently expired. Another account's body or
title is never read to choose an eviction. A same-context existing copy must also be explicitly replaced or restored.
An exact current-visit saved revision can be updated without repeatedly confirming its replacement.

The store reads O(K) indexed metadata, K <= 16, and encodes/decodes only the selected payload in O(B), B <= 128 KiB.
It never enumerates unrelated localStorage. A mounted scope owns at most one 750 ms timer and one synchronous load;
retirement cancels its timer without retries. Account/readiness/CSRF replacement, including away/back notifications
before React renders, aborts the existing composer lifetime, clears the preview and export immediately and prevents
late restore/save work. Route departure retires the caller before resuming navigation. Changing context retires the
old browser-draft scope without moving its text to the replacement context. Other-tab storage changes also retire
that browser-draft scope to avoid overwriting a replacement revision.

Before a native submission starts, any exact saved copy (and any unchosen same-context preview) is synchronously
marked unknown in the index. If that marker fails, the browser keeps writing and does not start transport. Saving
and restoring stay suspended while submission is in flight or unknown; the explanation explicitly says a browser
copy cannot determine whether a request was applied. Reloaded unknown copies can be discarded but cannot become
fresh commands. The existing same-visit immutable retry remains usable. A known refusal re-enables the original
confirmed-unsent copy; confirmed success deletes only the submitted draft's exact saved revision, preserving any
replacement copy. Cleanup failures leave an unknown copy and an actionable storage error, never a restorable replay.
Previously unknown reload previews cannot become confirmed-unsent merely because an unrelated request was refused.

Storage denial, quota errors, damaged index/payload pairs and unsupported versions keep live writing intact. Retry
is explicit. Export reveals a selectable plain-text field; Copy reports success only after clipboard completion and
falls back to manual selection on denial. Text export excludes formatting and attachments. A separately confirmed
reset removes only this namespace's 16 known slots and index, with a warning that other accounts' local copies are
also removed; it never changes the live editor or published content. Index/payload revision mismatches fail closed.
The bounded v1 reader rejects unknown versions rather than guessing a migration from legacy data that may contain
publication commands. It does not scan or import legacy draft keys.

Legacy reply/composer and draft-recovery stories informed the local-copy and export choices; no legacy command,
receipt, media reservation or automatic restoration is ported. Prepared recovery stories use supplied outcomes and
show that status explicitly. The focused recovery tests pin storage boundaries, privacy/uncertainty, retirement and
the mounted reload/restore journey. Existing authoring-departure, composer lifetime and composer stories retain
ownership of navigation, upload and rich-editor interactions.

## Author erasure caller lifetime

The mounted author-erasure entry binds its admission and command to the current thread, viewer, signed-in session,
CSRF token and component lifetime. It reads the existing session query cache without adding a session request. Cache
notifications through Web's shared browser observation record equal successful replacement, invalidation, fetching,
readiness, account and token transitions before React can batch the visible render. The actual browser address,
router departure and locale also bind the mounted visit; leaving and returning cannot revive its callbacks.
Target changes and unmount retire the old visit.

Admission results are private to that visit. A queued command checks the original visit before and after its async
server-function import and immediately before starting transport. It captures the visit's CSRF token before that
boundary, so it cannot borrow a replacement session. Synchronous duplicate confirmation is suppressed. Confirmation
and the immutable request/key remain available when the secondary action closes and reopens; an uncertain response
can retry only that exact request with its original actor and credential. Decision: explicit same-actor recovery
creates a current callback attempt while retaining the original command, including after credential replacement;
replacement QueryClients and departed browser visits retain uncertainty without dispatching recovery. Loader advice
is only the original visit's seed; replacing its source requires an actual current admission read. A retired caller never presents late admission/progress,
changes replacement state, calls success/navigation callbacks or claims the remote command was cancelled or not
applied.

The operation route binds loader data and displayed progress to the operation id and current authenticated viewer.
Account, readiness, CSRF, route, source or read replacement withholds old private counters and requires an actual
current read before they can reappear. Session hydration does not remount a valid visit or restore its four-read
foreground budget. Automatic reads remain visible-tab-only and capped at four; terminal operations and refusals stop
automatic refresh. Explicit manual recovery remains available for a nonterminal unavailable result, and a late read
cannot update a replacement visit or replenish its budget. A caller read failure stays unavailable rather than
claiming completion.

## Publication slow mode

New-thread and reply composers show applicable posting intervals and known waits. Missing advice stays silent. An
admitted moderator can change the place's interval. The [slow-mode contract](slow-mode.md) records eligibility,
private caller retirement and refusal recovery. The publication place owns the read and command.

## Private discussion position

A signed-in reader can save a currently readable post from Post details or the numbered reply path.
The saved place is marked on the post, with Resume reading by the discussion title. The title stays quiet
until a current account read confirms a destination. Resume rechecks the position before navigating through
the usual draft departure decision. A changed or missing destination requires another choice. Clear is in
Discussion controls and next to a lost position. Content owns one point record per account and thread. An explicit save, including an intentional rewind, replaces
the previous position in commit order. Reads and writes use current thread and post disclosure. If the anchor is
withheld or removed, the reader can restart at the admitted thread opening. Reading or saving never changes
notification state, watches, follows, public activity or Library progress. The record is private and follows
account erasure. A single position read or update uses one account/thread key and bounded existing disclosure
of the selected post and its ancestry.

If the reader loses access, the dialog discards both page histories. A session lookup failure before a
save or clear leaves the server command unsent. A timeout after dispatch can leave delivery uncertain.
Offer an uncertain save retry only at the original post. An uncertain clear belongs to the discussion.
Retry preserves the same post, action and idempotency key, including when a retry encounters a rate limit
or a temporary session lookup failure. Once the write is acknowledged,
a failed refresh needs only a new read. Changing the viewer or leaving the page retires the request.

The Global discussion list and Discussion controls in the opening post’s More menu offer the same private list of saved places. A signed-in reader
can open it to resume a discussion or review across publication places. The list is opt-in and uses a current
account read. A saved place grants no access. A hidden thread supplies no entry. If only the saved post is lost,
the remaining entry leads back to the opening. A sparse page can still offer a next page. Opening the list
neither saves a new position nor advances one. There are no unread counts or implied read receipts.

## Unread markers

Open Post details from More to save a position, mark everything through that post as read or mark the
post itself as the point to read next. Open Discussion controls from the opening post’s More menu to
recheck, jump to the first readable unread post or clear the marker. These are explicit account actions. Scrolling, loading and visiting a post leave the marker,
saved place, watches, notifications and Library progress alone.

Open Saved discussions and choose Unread markers to find marked conversations, including ones without a
saved place. A page examines four markers. Discussions with a confirmed next post come first on this
page, and the filter affects only these four candidates. A hidden opening drops the entry. A lost
marker offers a restart. A sparse window with more replies offers a continuation without claiming
the reader is caught up. Opening another page, switching tabs and refreshing each make a new private
read. The dialog retains at most eight prior cursors per tab and clears them on close or session loss.

The [account marker](../../../../services/kernel/src/content/README.md#private-unread-markers) has a
version. A different browser can replace it. The post control sends the version it observed and offers
the exact request again after uncertain delivery. A conflicting write refreshes the control. Before a
jump the server checks the current destination again. No action creates a public read receipt.

## Thread watch

A publication watch covers new discussions in the selected Realm or Global. A thread watch covers later published
replies in that thread. The listing bell opens Discussion notifications and the conversation bell opens
Reply notifications. Each has its own in-app notification preference and still requires readable activity.
Both controls link to the localized Settings sections for managing watches and choosing notification preferences.
Stopping one watch leaves the other intact. Publication changes use the original revision and command key for
exact retries. Show the acknowledgement separately when a read fails or differs from its revision or state.
Only a current read supplies the displayed state and advice for a new action.
A failed status read alone says nothing about whether a change was requested.

A signed-in reader can watch one currently readable thread for replies. Watching grants no
read access and sends no email. Open the bell beside the title to see the current state and the
admitted action. Closing the panel preserves an unresolved command within that visit. Checking watch
options keeps the panel open but replaces the private admission before offering a different action.
The mounted control reads private state only for the current thread and viewer session.
It uses a no-store read outside SSR/shared caches and retires the result when its target, access or credentials change.
The generated native GET returns exactly `{watching}`; PUT and DELETE return 204. Each command freezes the thread,
viewer/session stamp, original credential owner and requested state. There is no revision, command-key receipt or
version lock. A 204 confirms the requested operation at its response. An unknown response offers explicit retry of the
same naturally idempotent request or a fresh current-status read; a successful read does not establish a receipt for
the earlier request. A failed recovery read retains the uncertain request for retry. There is no automatic write retry.
Known refusals offer honest access/unavailable feedback; a fresh status read precedes another toggle.
The existing in-memory browser session observation retires state synchronously on account, credentials or readiness
replacement, including away/back. Target, admitted source, access loss and unmount also irreversibly retire the visit.
A late import checks its original dispatch fence and never obtains replacement credentials. Retirement revokes local
results, not remote execution. One initial private read per admitted visit and one active operation use constant state;
there is no polling, account inventory, browser watch registry or watch read during SSR.
Anonymous readers keep the page and receive sign-in guidance without a private watch read. Notification settings remain
the authority for in-app preferences.

After an uncertain change, both controls name the requested action and show any freshly observed status separately.
A status read alone keeps the exact retry and cannot authorize the opposite action. Failed reads drop the previous
observation. When the thread status differs from the page baseline after a refusal or explicit discard, the reader
can refresh the existing page guidance before making another change.

The default adapter loads the existing server/client boundary and uses generated `threads({id}).watch.get/put/delete`
with normal session authentication and CSRF protection. If those generated methods are absent, the unavailable seam
belongs to Content: generate GET/PUT/DELETE `/v1/threads/:id/watch` from `services/kernel/src/content/routes.ts`.
Settings watch inventory/removal and Inbox watch-notice presentation belong to Performance; this control owns neither.
The prior feed/thread action and notification views informed the separate watching/delivery guidance: read-only
`legacy-final:apps/web/features/feed/actions.tsx`, `shell/notifications/notifications-view.tsx`, and the earlier checkout's
`content-feed/components/feed-item-card.tsx` and `notifications/pages/notifications-page.tsx`, as linked in the
[render audit](../../../../docs/research/page-needs-api-render-audit.md); no legacy code is ported.

## Shared post actions

Below each post, `FeedActionBar` uses the installed counts and viewer slot. The score pill shares
`ThreadReactions`' serialized queue. Keep chips and picker, with admitted counts and signed scores in
compact accessible names. Dense replies use the plain pill. Keep refresh, reader lifetime, reply intent,
author edits and erasure, history, licence and provenance. Report stays in overflow.
`PostActions.extraEntries` supplies unavailable mute and hide entries.

Copy and signed Share use the public Thread URL with matching `post` and fragment. The
[native locator](../../../../services/kernel/src/content/README.md#linked-post-location) admits the reply
and binds its cursor to the recipient. After mount, check the focused reply next frame and on pending
`pageshow`. Correct only an offscreen reply. Stop on input, navigation, withdrawal or focus change.
Revision history owns its restoration.

For browser acceptance, use a published ordinary discussion and a configured Q&A Board, each with a
distinctive reply beyond page one. Copy the reply from More actions as its author and as a second account.
Both links carry the current Thread address, the reply ID in `post` and the matching fragment. The query
contains only `post`. Open each link cold in a fresh tab under the other account with an empty client cache.
The reader reaches the exact reply without manual paging. After withdrawal, reopen the same link as the
non-author and verify the unavailable-reply message and the link to the discussion's readable beginning.
The separate accepted-answer card continues to open the selected exact revision.

Decision: an uncertain report keeps its original body, sender, credential and idempotency key in the `PostActions`
owner; its recovery region offers deliberate retry or discard without echoing the private report text.

Decision: public-profile contribution actions consume Threads through `threads/contract/contribution-actions.ts` and
the bound adapters on `threads/index.ts`. ThreadWatch, ThreadReactions and PostComposer remain the one watch,
reaction and reply engines; the profile host does not import those implementations.

Decision: Work Library actions navigate to the existing Subject Library slot; post actions create no Library mutation
or mount read. Browser share/copy results belong to the current session/source visit. The board owner consumes the
exported port as described in [feed actions](../features/feed/README.md#card-actions), retaining pins and slow mode.
Board reply actions show only a safe admitted exact or lower-bound count, with the exact localized operand in the
accessible name and the existing reply destination. Lower bounds retain a trailing `+`; missing, unsupported,
negative and unsafe counts remain unavailable, and prepared fixtures do not establish native delivery.

## Post reading rhythm

The opening post leads the page. Align its title, author, prose and actions to the thread column. For a review,
link the book title to the admitted originating section and show the score recorded on the opening revision.
Use the canonical book link when there is no matching return destination. The post’s More menu opens Post
details for licence, ancestry, citations, revision history and reading position. Its separate Discussion controls
entry groups mute, thread saves, unread markers and saved discussions.

The opening `FeedActionBar` owns the reply count and link, votes, share, save and overflow.
Offer erasure of the viewer's contributions in that overflow. Keep confirmation and uncertain intent
with the discussion when the menu closes. Each reply has its own actions and target.
Open Reply navigation from the opening’s More menu and Reply path from the reply’s More menu. Keep a reply's position inside its path disclosure. The opening and replies need no separate action footer.

On wide screens place the writing entry under the opening beside the sort selector. Expand writing
in place. On phones keep sorting directly below the opening reactions. Use the shell’s bottom slot
for the reply entry and its expanded editor. Keep the focused editor, target and draft through width
changes. Guests use the same entry and resolve sign-in on activation. The [reply context](reply-context.md#bounded-page-branches) owns targeting,
cancellation and draft retention. Honor reduced motion and preserve focus through the transition.

`ConversationBranches` owns sorting, branch controls and loaded-post navigation. Sort siblings locally by Best, Newest or Oldest when all replies fit in one response.
For longer discussions, Oldest uses the original native order and Newest requests the reverse order
from Kernel. Changing order starts from the selected end with the same publication return. Protect
unsent writing through the existing departure decision. Keep each batch below earlier batches.
A new child of a previously loaded post keeps its parent link without moving the reading position.
View after sending retains the list return in the same tab and new tabs. Copy uses the public locator.
Only replies reserve a gutter for the author avatar and a collapsible branch rail.
Align each reply’s parent excerpt, text and compact actions to its byline. Keep one composer and retain its
draft when inspecting a post or navigating between reply targets.

`PostReadingFrame` owns the byline, body, actions and permalink focus target. Use the shared
`FeedActionBar` detail layout after the body. `ThreadPostReadingBody` passes the complete snapshot to
`DocumentBody` and `NativeDocumentImage` with one media index per document. The current document's
post, thread, revision, digest and declared media must all match the supplied disclosure. A replacement revision
starts a fresh spoiler visit. Erased/withheld placeholders, keyed editing and current-reader retirement retain their
existing owners and never pass a retired body to this composition.

Within a thread, prose and media use the full post column. Outside a thread, `PostReadingBody` defaults
to a 65-character prose column and an 88-character media region. Figures, code and tables stay in authored order. Supplied CJK block/mark languages retain their semantic
attributes and taller leading; unknown document language stays unknown, independent of the interface locale.
Decision: Code wraps long tokens while preserving indentation and newlines, so phone readers can read complete code
without a separate horizontal-scroll focus target.

Decision: Wide reading shares one post-scoped inspector; plain tables with no media or interactive descendants are
eligible, spoiler content becomes eligible only after disclosure, and code copying is capped at 128 KiB.

Decision: Shared-renderer callbacks bridge JSON snapshots to the wide reader by per-kind authored occurrence;
ordinary `DocumentBody` output remains unchanged.

Published current-post and immutable-revision readers register at most 64 disclosed code/table blocks once per visit.
Inspection keeps the same rendered block in authored order; table overflow stays keyboard-scrollable, and code copy
reports only a completed clipboard write or offers the same selected code for manual copying. Concealed spoiler content,
an unavailable post, or an unsupported table structure keeps its ordinary renderer without a second preview or inspector.

Long links and table cells wrap. Images within an expanded browse document link to the post without captions
or credit badges. Open posts, selected history entries and immutable revisions group image credits in a named list
below the document. The catalogue Sources landmark remains distinct. Each disclosed image supplies its own entry regardless of licence or obligations. Concealment,
failure or replacement removes the entry. The image inspector leads with the selected image's credit. Standalone
document readers retain their native caption. Alt text and retry stay with the image.
Spoiler and image-recovery controls retain phone targets and keyboard focus. Detail documents stay selectable and
complete. The exact-revision page uses the same body composition and its existing localized return-to-post link;
opening provenance/history never substitutes a current head for the selected immutable revision.
The provenance interface test checks that return link and the selected revision identity; history entries retain
their exact-revision URLs. The immutable page does not need a redundant link to itself.

Rendering adds no loader, observer or network read. One media index, one bounded outline projection and the renderer give O(B+V) work
within the existing native document/media limits. Prepared multilingual stories cover the post/revision/return
journey at 390 and 1280 pixels in both themes, plus keyboard use and unavailable media. They reuse recorded DTO
shapes and visibly identify prepared content; they are not native disclosure proof.

### Post photo previews

Use [`PostImageGallery`](post-image-gallery.tsx) for the visible photos of one post. Keep the link to the
post on the card. Key the gallery by reader and revision and keep it mounted while changing the excerpt.
Replacing its admitted images starts a fresh visit.

[`attachedDocumentPhotoAlts`](../../../../packages/document/src/snapshot.ts) takes the first eligible occurrence
of each attached photo in document order. Photos with an explicitly empty alternative are decorative.
Quoted, concealed, decorative and technical uses still count as references. Only unreferenced attachments
can follow the visible images in attachment order. The feed reader checks the owning thread and keeps
each revision's order and alternatives. It requests up to 32 IDs per batch across at most 20 posts,
taking the first photo from each post before the second. All batches share half the remaining request time.
A missing or ambiguous presentation drops only that image.

One image stands alone. Multiple images keep their proportions in a single row of equal height.
Swipe or scroll horizontally, or use the arrow keys, Home and End. Show navigation only where the row
can scroll further. Choosing an image opens the shared viewer at that image with its available credit.
Navigation stops at both ends. Close or Escape returns focus to the last image viewed in the row.
The complete document retains each occurrence in place and returns to the original opener.
Failed images offer Retry in place and withhold their credit until recovery.

### Post languages

`PostLanguages` wraps the admitted original in openings and replies. A living summary uses the same
reader through `RevisionArticle` with `translate`. The [Content revision](../../../../services/kernel/src/content/README.md#author-translations-of-ordinary-posts)
owns the available languages. Leave a single-language Post quiet for readers. The signed-in author can
add a translation from the published Post, compare it with the original, and republish after review.
Retry an uncertain result with the same command. A conflicting head needs fresh author review.

On a fresh visit try exact browser language preferences in order, including the source. Fall back to the
original if the translation is older than the source or unavailable. Keep interface language independent.
Explicit choices take priority. An older translation carries a warning. Save only the choice in the
current history entry and recheck access before showing it on return.

Exact links open the original unless `#translation` selects the translation published in that revision.
A missing explicit translation stays unavailable. Quote and reply citations use the displayed publishing
revision. References and mentions belong to that document. Use Original for its source media.
The Community / Posts / Post languages stories cover first publication, reapproval after a correction,
a lost response, a withdrawn revision and return from a translated reference.

### Published post sections

After hydration, `PostReadingBody` offers Sections for visible, nonempty headings in the admitted publication.
The shared renderer preserves headings, language, marks, code and images. Each current post or immutable revision
owns its namespace independently of drafts, history, reply anchors and permalinks. A whole-body warning precedes
the reader and keeps concealed bodies unmounted.

Sections uses the shared scrollable BottomSheet on phones and Dialog on desktop. Dismissal refocuses the launcher.
A choice closes the modal before instantly scrolling to and focusing the heading. A repeated label includes
its occurrence and nearest displayed parent in the accessible name. The opening post and exact reader keep
Sections and a single Return beside References while reading. Each jump replaces that return position.
The row stays within the article and clears the shell header. A missing target reports unavailability and
focuses the reader. Inline About previews three sections and returns from the heading to the selected row.
Use `interfaces-community-post-sections--outline-journey` to browse the post, or
`patterns-community-thread-reading--long-document` for the same document with replies.

Sections and References save window and nested scroll offsets plus the last reading focus on opening. Return
restores those offsets and focus. If an originally visible element now has no fragment inside the viewport and
its clipping ancestors, Return scrolls it into view. A partly visible link or one already scrolled past keeps the
saved offsets. One bookmark lasts one visit. [Reflow study](../../../../docs/research/reader-reflow-return-astra.md)

One iterative O(B+N) projection runs per exact snapshot and live spoiler disclosure identity. Only source text and
hard breaks contribute plain labels, capped at 120 Unicode codepoints including any ellipsis. Image alt/title,
mention identities, link metadata, ruby annotations and embedded-component payloads never contribute labels or
requests. Headings with any still-concealed spoiler, hidden ancestor or unsupported visibility shape are omitted
entirely from labels and counts. Only the renderer's live reveal authority can admit newly disclosed headings;
opening Sections never reveals one. Visible heading levels retain hierarchy across omitted headings and duplicates
remain independent positional targets. At most 100 entries/target references survive; overflow counts only additional
eligible visible headings. There is no observer, scroll subscription, DOM-wide scan, polling or enrichment.

A document, source, viewer, route or readability replacement retires targets, return state and pending focus work,
even if the new document has equal text or returns to an earlier identity. Current readers pass their original
`PostCommandLifetime` guard; immutable readers pass their admitted revision visit guard. The optional shared heading
attribute and disclosure ports add no markup changes for other document consumers. Sections stories connect the
actual post frame, current reader and immutable reader at phone390 and desktop1280 in light/dark, including keyboard,
concealment, overflow, unavailable targets and viewer replacement. Integration owns visual review of that journey.

Behavior references: `legacy-final:packages/ui/src/components/document-body.tsx` (optional reading-anchor port),
`legacy-final:apps/web/features/feed/post-row.tsx` (post navigation), the earlier app's
`posts/components/post-detail-article.tsx` and `content-language-display/localized-portable-text-content.tsx`
(document structure and explicit concealment), and [GitHub's writing guide](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax#headings)
(heading outline interaction). These are source/interaction references, not runtime or visual proof.

## Finding and inspecting returned revisions

Show the text, author, licence and recorded vote with the revision. Use an admitted question name when
it matches the citation. Keep the recorded units and question revision even when a current label is
unavailable. The details panel offers compact copy controls for exact references. Compare unresolved
references together so two IDs with matching ends are distinguishable. Copying and links use the full
reference. A display label never replaces the recorded target.

The [native page seam](post-history-lifetime.md#native-page-admission) checks the requested post, shared thread,
unique revision identities and native maximum before any related reads. It preserves exact order, recorded
units (including zero), original Subject keys and opaque continuation. Transport failure remains retryable at
that same address; unavailable disclosure is not empty history. Its prepared caller still owns provenance,
private no-store responses and retirement.

Decision: consume the generated closed history page context as the authority for current presentation and
revision-keyed enrichment; exact links open in a separate tab, while admitted comparisons reuse the exact reader
inside the selected inspector and return focus to their trigger.
The installed KernelClient declaration and factory now supply this context. The [Cost bounds](post-history-lifetime.md#cost)
describe consumer source work; mounted acceptance, native growth and browser inspection remain controller verification.
Current names never change immutable authorship, and current votes cannot replace recorded citations or scales.
Concealed, absent and failed context retain their native meanings; failed context retries the same history address.
Decision: a recorded target omitted from a bounded native summary retains its original ID with withheld presentation; only an empty recorded target list is absent.

Decision: requesting a new cursor retires the previous page immediately; failed and denied pages retry that
exact cursor, while account/provenance replacement starts a new visit.

Post history uses a compact ordered list around the existing HistoryDisclosure and
[history lifetime](post-history-lifetime.md#loaded-revision-inspection). Each summary contains only admitted
author disclosure, actual revision/creation time, licence, availability and provenance presence. Loaded ordinals
are explicitly local; neither the first returned row nor its position identifies the current revision. The
native response provides no body summary, so there are no body-derived previews or inferred change descriptions.

Decision: histories initially show collapsed rows; exact immutable links open in another tab so the original
history, selected inspector, focus and reading position survive the visit without persistent storage.

Multiple loaded revisions enable the navigator. Selecting a version enables movement between those revisions.
These controls never fetch. A single active inspector
reuses the existing document/media renderer and provenance view. Closing it removes the full document from the
DOM without changing that revision's availability. Removed bodies retain only the admitted metadata and an
honest explanation. The review citation and the author's differing current vote remain separate facts.

Summary projection is O(N) small metadata records for N supplied revisions. Generated author/licence text fits
within 240 code points; documents are neither flattened nor duplicated. Inspection state is constant in N.
The original disclosure owns one replacing page, authors/mentions/media, exact failed-cursor retry and
continuation focus. Starting a cursor request synchronously clears the former rows, labels, media and selection;
a failed request keeps only its exact address. Generated native enrichment needs no follow-up hydration; legacy author and mention keys share bounded public
identity batches, and the selected inspector shows the immutable revision and author account references. The presentation is keyed by its connection and retires with the session, account, read authority,
QueryClient, route and locale. Returning through an A–B–A identity change cannot restore old disclosure.

Exact-address actions keep every canonical post/revision link. Opening a new tab leaves the original position
intact; the installed copy helper offers a selectable same-origin URL if clipboard access fails. Identifiers
stay out of ordinary summary labels. No private text, credentials or history cursor enter return navigation.
Prepared revision-history stories exercise loaded, inspected, removed, partial-failure and terminal states at
390px and 1280px, in both themes; prepared fixtures do not establish native response authorization.

## Document image inspection

Select an inline photo to open the shared media viewer. The photo itself is the keyboard-accessible
**Inspect image** control. A post, reply or revision groups its own revealed, loaded photos in reading order
when the viewer opens. Repeated uses of the same photo keep their own title and alternative text. Changing
photos updates the credit, source link and licence with the selection. Readers can use arrow keys to browse
the fitted photos. Closing returns focus to the photo that opened the viewer.

The viewer uses a black canvas with transparent controls. The source credit stays visible near the lower edge.
Image information reveals the delivered dimensions, title and alternative text. The upper toolbar groups Fit,
Actual pixels, zoom, fullscreen where supported and Close. Navigation arrows stay at the sides.
The viewer starts in Fit mode and preserves the aspect ratio. The diagonal scaling arrow restores Fit after
zooming and stays dimmed while Fit is active. The corner brackets toggle browser fullscreen.
**Actual pixels** shows the admitted derivative
with the largest pixel area at its delivered dimensions. The inline picture remains lazy and the viewer mounts
only the selected derivative. Browsing never requests new presentations, resolves originals, preloads neighbours
or persists private metadata.

Removing the selected photo or the opening control ends the visit. Other withdrawn photos leave the sequence.
A derivative failure closes the viewer, withdraws that image's credit and offers Retry beside the inline fallback.
Only a successful retry restores inspection. Readers without a disclosure lifetime can use `inspectable={false}`.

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

The addressed discussion registers Replies in the [shared search field](../search/README.md#page-presets).
Keep the search and its current page of matches together over the conversation. Returning from a result
tab preserves both. Switching to global search opens a separate draft and releases the matches.
Find in loaded posts still follows branches within the loaded comments.

Without a mounted header or in an embedded discussion, keep the field beside the order selector. Below
28rem of conversation width, a magnifier opens it over the toolbar. In either placement, scroll results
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

Global, Realm, Subject and Questions lists offer a separate search for replies. Choose up to four
discussions in the current window. Pinned and ordinary copies of one discussion share one selection.
Quotations have no reply stream. Opening the picker and selecting rows make no requests.

Submit once to read one page in each selected discussion concurrently. Each page uses the same private
read and excerpt rules as a single discussion. Each result group owns its next, previous, retry and
restart controls. Number each discussion's reply windows independently and offer the same bounded
selector for previously read pages. Results stay in list order. For one discussion show its match count
once. For multiple discussions the summary counts matches only on successfully read pages currently
displayed. A sparse page can continue. An unavailable page can be retried independently.
The reader can open the current reply or its matched revision in a new tab. A discussion carries the
originating list address, including the specific Subject question when available.

Editing the search or changing the selection cancels outstanding requests and releases all results and
positions. A refusal can signal a changed session, so it withdraws every group. A new list window,
changed reader, departure or closed picker cannot inherit a previous search.

## Subject references and community boards

[Subject previews and board creation](subject-boards/README.md) owns insertion, display overrides, participation,
template exchange, comparison and image export. These versioned components have closed validated fields.
Browser draft recovery and portable JSON retain their layout, Subject references, artwork choices and authored
text. They remove Post uploads and count the repair. Unknown components keep the fallback-only behavior below.

## Local writing files

Admitted signed-in writers can open **Writing files** below a new thread or a full reply editor.
A failed snapshot exposes raw recovery even in quick reply. Existing browser drafts, save failures and
replacement decisions stay accessible while the writing tools are collapsed.
This journey owns local file reads, previews and explicit replacement, never browser autosave, native submissions,
inline stale-edit recovery or publication. The original rich editor, upload controls, mention lookup, Send and exact
uncertain-command retry remain their owners. Inline edits keep their existing recovery surface.

Decision: Local writing uses Blocks codecs, replaces media and opaque components with visible text, rejects nesting
beyond 64 JSON containers, and adds a narrow editor snapshot-state callback because the installed editor lacked one.

Supported imports are `.json` (a strict `rezics-document-v1` Text or Blocks snapshot), `.txt` (literal plain text),
and `.md`/`.markdown` (the installed CommonMark codec, including its spoiler support). Text snapshots become Blocks
for the existing discussion editor. HTML in Markdown stays literal text. No other suffix, network URL, archive,
legacy command envelope or guessed schema is accepted. Invalid versions, attributes, unsupported nodes, malformed or
duplicate block IDs refuse the entire import with a localized error; original writing stays intact. File MIME is
only a chooser hint. A suffix chooses a codec, never provenance, licence, attribution or attachment authority.

The chooser rejects more than 1,048,576 bytes before reading. This is the smaller of the journey's 1 MiB ceiling and
the installed editor's 2 MiB snapshot ceiling; the document codecs declare no smaller byte limit. Exactly one
`File.text()` and one admission journey run per selected file. Cancellation reads nothing. Actual UTF-8 bytes are
also checked after reading. Plain-text paragraph expansion has a conservative early lower-bound refusal; converted,
normalized snapshots are checked against 2,097,152 bytes before preview. Oversize conversion never truncates text.
The iterative JSON depth guard runs before recursive validation. Work is O(B + N) over bounded file bytes and admitted
nodes, without polling or network access. The focused tests project 1 KiB, 64 KiB and 1 MiB inputs without timing
thresholds and cover a one-byte overflow, invalid IDs, nesting, paragraph expansion and late file completion.

Preview renders only the admitted projection through `DocumentBody`, with an explicitly unavailable image renderer
and no metadata resolver or extra reader context. Image/media references become paragraphs containing their alt or
caption; opaque components become their fallback text. Their source URLs, arbitrary payloads and capability fields
are absent from the projection. Unsafe links and links containing URL credentials or named authentication parameters
lose their link mark while retaining visible text. Separate localized counts explain every category of repair.
Supported text, marks, IDs and language attributes otherwise keep their document meaning. Reattach files through the
existing native upload control if needed. Importing does not queue an image read or reservation.

Inspecting a file never changes writing. **Replace unsent body** explicitly replaces only the body, leaves title and
posting choices intact, resets a settled current-visit command key and returns keyboard focus to the editor.
**Keep current writing**, Cancel and Escape retain the draft. A synchronous editor transaction, title/body change,
normal recovery restore or upload-source replacement invalidates the pending preview/read. Confirmation compares the
exact current draft revision again. The chooser captures that revision before opening, and Replace acts only on
the displayed preview. If the projected body has no editor content, for example after removing an image without
a description, the writer can keep the draft and choose another file or attach the image directly. An empty
projection cannot replace the body. A newer file selection or cancellation retires older callbacks. In-flight commands
and pending uploads suspend replacement. During uncertainty a confirmed replacement changes only the working body,
retaining the original request and key; a file never changes that request or establishes its outcome.

Exports contain only the currently identified editable body, using installed canonical `serializeDocument` or
`documentText`, with the same media/component/link repairs and notices. An account mention becomes a literal `@`
with a repair notice. Handwritten text stays intact. Exports never include command metadata, receipts,
credentials, session state, upload capabilities, titles, private fetched context or publication choices. Plain text
is a projection and loses formatting. An editable confirmed snapshot remains exportable during an uncertain command;
this does not establish the command outcome. Pending snapshots cannot be exported as current writing. A failed editor
snapshot blocks normal export and Send; **Download raw recovery** is visibly separate, carries only editor text and
node structure without attributes or capabilities, and is explicitly neither portable nor submit-ready. Raw recovery
uses compact JSON to leave room for long documents and is never offered as a valid document import.

A complete JSON or plain-text export can exceed the chooser's 1 MiB limit. The export panel warns when this
happens and directs writers to copy passages from the plain-text export. The full download and manual copy
remain available within the existing 2 MiB bound.

Each visit retains one current preview and at most one object URL. Repeated export, changed writing, close and
retirement revoke the prior URL. A download request reports only that the browser was asked, never that a file was
saved. Every export also provides a focused, selected read-only content field and explicit Copy; clipboard refusal
retains manual selection and never reports success. Account/readiness/CSRF replacement, sign-out, route departure and
unmount retire the existing composer signal synchronously, clear private preview/export DOM, revoke the URL and fence
late file/clipboard results. There is no second draft store or autosave timer.

The file chooser bound, deliberate local import and distinct recovery export retain the meaning of
`legacy-final:apps/web/features/document-editor/body-editor.tsx`; no legacy command, schema or editor is copied.
Prepared portable-writing stories use the real composer and visibly supplied submission outcomes; raw-recovery states
are separately labelled prepared editor fixtures. Existing composer and browser-draft stories continue to own rich
formatting, upload, departure and reload interactions. Portable-writing interaction stories cover phone 390 and
desktop 1280, light/dark, long writing, file inspection, cancellation, export fallback, replacement and keyboard return.

## Inspecting current unsent writing

New-thread, reply, private draft and inline-edit composers offer **Inspect writing** beside Send or Save.
Quick replies show its preview icon once there is writing or an upload to inspect.
Show the draft and its destination first, followed by repair controls and optional measurements. Inspection
captures one immutable current body and the applicable title; its single read-only `DocumentBody` is separate from
the mounted editor. Board/thread/reply context and an edit's source revision remain distinct from draft text. It adds
no author identity, publication date, licence choice, review routing, storage, import/export or publication command.
Close preserves the unchanged editor's selection. Structure links move within this one preview; Repair closes it and
resolves the exact current `data-block-id` in the existing editor. If that ID cannot be found, focus returns to the
editor with an explanation, without selecting a neighboring block. Keyboard dismissal and dialog focus are owned by
the installed dialog; controls retain 44 px targets, wrapping labels and reduced-motion behavior.

Decision: Measure body text in Unicode code points, title capacity in the current Web caller's UTF-16 code units,
and document sizes in UTF-8 bytes; leave the unavailable per-request and body-text budgets explicitly unknown.

`documentText` owns text projection: hard breaks and paragraph separators count, combining marks count separately,
emoji and CJK retain their code points, mentions contribute `@` without account lookup, and link targets remain in
JSON rather than being counted as resolved labels. Ruby annotations are not base text; image alt text, media captions
and component fallbacks follow the codec. `serializeDocument` owns canonical normalized bytes. Inspection also counts
the exact supplied body JSON's UTF-8 bytes. Neither byte count includes the request envelope or claims upload admission.
Supported IDs, marks, link targets, media references and Unicode spelling are never rewritten to fit a counter.

The delivered editor checks body snapshot JSON against 2,097,152 UTF-8 bytes. The portable-writing adapter's existing
64-container local safety guard is applied iteratively before recursive document admission; over-depth or oversize
snapshots are rejected whole, not truncated. Canonical output must also fit that smaller delivered document ceiling.
The document codecs expose no smaller size bound. The current Web new-thread validator accepts at most 512 title
UTF-16 code units (the native thread schema's 1024 maximum is not this caller's budget). The shared
`threadTitleCodeUnitLimit` names that unchanged rule. The existing image composer admits at most 32 image slots;
remaining slots describe editor structure, never attachment permission. No maximum is invented for other media,
visible body text or total request bytes. The native content reader has a 2 MiB request envelope cap, but Web exposes
no typed per-post request budget; context, IDs and title consume that envelope too, so it is not displayed as capacity.

Inspection consumes portable writing's installed `onSnapshotPending`, `onSnapshotError` and admitted `onChange` port.
An unnormalized current editor state is honestly pending or unsupported; inspection never falls back to an older body
as though current, nor replaces the editor's recovery authority. Inline edits now consume that same optional port.
Decision: Inline current-writing and paired-conflict inspections share the admitted snapshot revision and native
reading-admission identity; admission loss retires current-writing inspection without changing command ownership.
A valid profile/schema is distinguished from an empty body, unfinished uploads, unavailable attachments, supplied
server refusals, in-flight commands and unknown outcomes. Inspection does not read media state, resolve accounts,
fetch metadata, acquire upload capability, retry, reseal or unlock a command. Without admitted current image summaries,
the existing reader's unavailable-image placeholder is used; no media URL is invented.

Only one captured snapshot plus summaries is retained by an inspection visit. Explicit inspection performs one
O(B + N) admission/projection pipeline under the installed bound, reusing results for the same source identity and
revision. Traversal collects at most 100 outline entries and 20 diagnostic rows with exact omitted counts. The full
reader remains a single document even when navigation is shortened. Tests cover 1 KiB, 64 KiB and 1 MiB inputs,
many small blocks, one large block, long links, the 32-image boundary and deeply nested rejection. Work is linear in
serialized bytes and nodes; there are no per-node reads or requests. Typing only invalidates the optional inspection
in O(1). Only opening or refreshing the preview measures the document. Unready editor snapshots show their
pending or recovery state in place of the reader.

Changed writing or supplied readiness facts clear the prior preview immediately and require explicit refresh while
inspection is open. Target, admission, route, edit source and authoring lifetime replacement retire the old visit.
Session/account/readiness/CSRF away-and-back changes use the composer's existing synchronous abort authority: private
preview DOM, selection callbacks and cached measurements are discarded and cannot revive. Browser-only confirmed-
unsent recovery and same-visit immutable-command recovery retain their separate owners; inspection creates no copy
in browser storage and cannot turn a saved unknown outcome into a new replay. Prepared stories supply outcomes and
exercise the connected composer; they do not establish native acceptance or final browser capture evidence.

## Inspecting authored references while reading

Decision: use one responsive References sheet/dialog for an ordered, bounded occurrence list and one selected
detail, with separate actions to follow, copy, or return to the exact source occurrence.

The live [Photosynthesis References list on Wikipedia](https://en.wikipedia.org/wiki/Photosynthesis) keeps work
titles distinct from separately linked DOI and PubMed destinations. REZICS keeps the authored link label distinct
from its admitted destination for the same reason; a host is shown only as a location, never as a trust signal.

`ThreadPostReadingBody` enhances the exact available published snapshot only after hydration. Its single iterative
O(B + N) projection shares traversal with Sections, follows the renderer's spoiler-mark order and omits concealed,
unsupported-visibility and unsupported-URL occurrences. Admitted mentions use the same return host. It retains at
most 64 descriptors, each with a
label of at most 120 Unicode code points; excess disclosed links receive a truthful omitted count. The installed
link schema has no narrower `href` size than the admitted snapshot, whose authoring ceiling is 2 MiB. Descriptors
refer to that snapshot's original URL strings, and only the selected destination is retained by the detail view.
Repeated labels and URLs remain separate occurrences in authored order with distinct namespace-scoped source
targets. The list makes no metadata requests and does not inspect media, shell, reply or provenance links.

The ordinary renderer keeps authored text, admitted `href`, optional authored `title` and its normal anchor
navigation. References opens only from its control; a reader selects one occurrence, sees the full wrapping,
isolated destination, and may follow its ordinary link, explicitly copy that exact address, or return to the source
without changing the fragment, revision or reply target. `mailto:` destinations are identified by their scheme;
web hostnames are location labels only. A denied or missing clipboard leaves the exact read-only address available
for manual selection. Pending writes capture their original destination, and their feedback retires when selection,
reader lifetime or source identity changes.

Source ids, selection, focus bookmarks and copy feedback are local to one mounted reader and its viewer/route
lifetime. Replacing the account, document, revision or admitted snapshot retires them even when the text is equal.
The whole-body disclosure owner stays in front of the reading body, and the original spoiler controls remain the
only authority for inline disclosure. Revealing a formatted phrase admits its references together. Return to
reference focuses the exact link in the revealed passage. Escape there or the trailing hide button removes
the passage from reading tools and returns focus to its reveal button. Plain reading and ordinary links still render without JavaScript or if the
optional References visit cannot hydrate.

## Composed current thread page

The existing visit consumes `KernelClient.threads({id})['reading-page'].get` and derives its page type from that method.
A canonical opening uses the title on the current reading page. An exact reply first resolves its location, then
uses the same title check. Both paths validate the returned Thread, target and viewer before disclosing a title or
reading the publication context. An explicit cursor still requires a title check before consuming the cursor, so a
renamed discussion keeps its redirect even if the former page has expired.

The post continuation is signed for the reader, client and authentication epoch. [Continuous replies](continuous-replies.tsx)
requests one batch at a time near the end through the admitted reader's existing server function.
Check the edge on arrival and after each continuation so short and sparse windows advance without a scroll.
An anonymous continuation waits for replacement when a member connects. Check the reader, thread, opening,
board security and cursor before appending. Retire outstanding work on visit or account changes.
Keep one opening and at most four active reply windows. Preserve the original source index for each post's media,
mentions, revision and command advice. Keep up to eight earlier positions for deliberate return.
An exhausted stream has no trailing control. Offer retry on failure and restart on cursor expiry.
Opening an exact post uses the native locator with the current order.
The browser can restore the visible reply directly without replaying intermediate requests.

The opening identity, bounded native reply order and opaque continuation stay intact. The composed author map contains
only identities disclosed by available posts; unavailable authors remain unknown without a second account batch.
Erased and withheld rows gain no author, date or document fields. Board/Realm context and unrelated editor adapters
keep their existing readers. Images, mentions, review context and activity come from this page response.

The personal read still authenticates the current visitor on every request. A composed non-review page
does not need a second thread read to discover that it has no author revision votes. Review pages and
uncomposed readings request the existing proof. The server rechecks the thread ID, kind, author and available opening post
before reading a single vote. Both read flags partition the personal query, along with the exact cursor
and visible post IDs. A change of account or admission still retires the previous private result.

Decision: the thread reader consumes installed root `ReadingPageResponse` projections `documentMedia`, `mentions`,
`reviewContext` and `conversationActivity` directly. `receiveThreadDocumentMedia` binds only exact current-document
disclosures already on that page; the reader never calls `POST /v1/media/presentations`. Existing renderers adapt
exact admitted image and mention sources; the page starts no separate media or identity hydration. Review context is
passed through the thread header and is retired with the admitted page. The shared Media adapter remains for its
other consumers.

Decision: land the installed Board-to-thread reading outcome with clean Web, Kernel and UI workspace typechecks;
retain nonfinancial failing outcome assertions for grouped capability repair, with native, browser and root
acceptance deferred until integration. Cancellation/removal ownership lasts through settlement, and the previous
route generation retires before successor capture. This source landing does not accept the capability or Goal.
Existing focused tests remain the fewest that pin Board pin advice, review-context hrefs, mentions and lifetime;
architecture repair adds no extra cases.

Decision: Replace the thread byline account batch with composed authors; the no-slug, no-media, no-Subject cohort now
uses K2/D1 (page plus Board context) instead of the retained split-reader K4/D1 baseline, with at most 21 disclosed
posts and authors, independent of unrelated content growth. Board receiving retains its own cost and author contract.

Exact reference IDs, source revisions and operation states gate the existing reaction, reply and watch controls.
Source currentness is separate from action availability and from `reactionsAsOf`; a null watermark supplies no
checkpoint certificate. Slow-mode advice is displayed by the existing eligibility owner without a replacement
status read, clock-based permission or command engine. Unavailable advice stays unavailable. Existing write outcomes,
idempotency operands, readback and historical-reader/browser-writing recovery keep their owners.
The existing page admission retires the composed observations with authors, media and focus on viewer, credentials,
locale, route, connection or source replacement. Anonymous SSR remains anonymous. Prepared page examples establish
DTO closure and consumer behavior only; Content's native disclosure/growth cases and rendered acceptance remain deferred.
The single ReadingPage response supplies optional media and mention summaries with the admitted posts. Route retirement
aborts that page request, so no second media or identity hydration can publish after the page closes. Existing location,
slug and Board context reads keep their request signal.

## Current-page mention reading

The final-admitted installed projection binds each document to `postId`, `threadId`, `revisionId`, `sha256` and
`pageIndex`; a page holds at most 21 documents, 32 image references and 100 mention identities. Duplicate mention
identities keep the first disclosed row. Mixed document-media availability keeps available images and readable text;
only a failed presentation read marks the page unavailable. Keep
active/concealed/erased identities, unavailable/overflow and unresolved `@` text distinct. Activity retains exact,
lower-bound, zero, null and unknown meanings. References retain exact
occurrence/page/cursor return with separate mention/link ordinals. The renderer adapts only current identities attached
to the exact admitted post revision; viewer, revision or cache changes retire output. No refill or second renderer.
Accounts admits identities.

### Cost: mounted thread page projections

- **Touches:** consume the existing ReadingPage request's document media, mention, review and activity projections;
  adapt those values locally beside the admitted posts. No separate post-media presentation or account identity request
  is started by the thread page. Existing Board/Realm context reads keep their own bounds.
- **Bound:** at most 21 disclosed posts, 32 native image references and 100 native mention identities; image and
  mention bindings check post, thread, revision, digest and the admitted page index. Source bodies and native final
  admission remain charged to Content's mounted thread-reading page operation.
- When the matching signed reader opens a new cursor or exact reply, wait for that caller's
  first connection before mounting the private reading tree. Keep the page owner, position and
  recovery controls mounted. Once the window has shown a current page, preserve its draft
  lifetime through the ordinary concealment and refresh paths. Public hydration, reader-bound
  cursors and the current page check still apply. [Browser evidence](../../../../docs/development/performance/web-visits.md#following-the-same-links-after-the-member-target-change)
  includes the wait for the member view before continuation.
- **Growth check:** `thread-page-reading.test.ts` and `seeded-content-reading.test.ts` verify all four installed
  projections, Board generation/advice, original-page return, optional-source behavior and absence of second
  media/account reads. Native, installed, seeded browser and physical growth acceptance remain separately owned.
  Source-shape thread-page checks follow current owners: Byline holds the edited comparison and truncates long names,
  TopBar the sticky header, Share stays in the post action bar, and FeedActionBar supplies Reply.
  Decision: lifetime tests wait for the actual page and personal request spies rather than a fixed number of microtasks.
  Decision: owned page publication keeps the Query stamp; an owned cancel/remove boundary lasts until its work settles, including CancelledError; route-change and locale retirement flush abandon before a successor capture; a continuation that has not bound a page query does not retire from predecessor cancel/remove and does not remove a successor cache it never started; same-account token refresh keeps the reply command; echo snapshots do not disable Send; external cache-notification retirement still cancels asynchronously without touching a newer live caller; StrictMode remount reuses the same connection generation; refresh navigation compares the de-localized thread path. See [thread page lifetime](thread-page-lifetime.md#thread-refresh-and-recovery).

Decision: page-context media delegates to the existing document-media receiver, retaining the actual page index,
post/thread/revision/digest and declared attachment binding. Per-post mentions use the same receiver as the page
map: the first disclosed identity wins, including an unavailable identity, and only actual references in that exact
body occurrence may render. Existing media, mention, thread-reading and page-context tests retain their assertions;
the duplicate-identity rendering case and a continued-page image pin cover these concrete receiving defects.
The unified Reply action retains the post-specific accessible name in the reader. The reading region keeps private continuation cursors out of visible links.
