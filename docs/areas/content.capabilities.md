# Content capability acceptance

Follow [one Book](content/books.md) from a private draft to a published
chapter, then [discuss it](#threads-and-boards), [review it](#ratings-and-reviews) and
[check a decision](#moderation-reports-appeals). Use [the Content brief](content.md)
to identify the owner and [public scope](../products/scope.md#public-systems) for availability.

For every case record the actual publication, audience and revision. Check with another
reader and repeat after permission changes. Keep the author’s receipt, the current head and
the exact version a reader can open distinct.

## Pages and Blogs

Use a [Page](../products/community/pages.md) owned by a person and another with the same name
owned by an organization. Work across [Blog](../products/creation/blog.md) and Library as an owner,
an author, a reader and a guest.

1. Enable a Blog on an existing Page. Check its address, team and articles. Repeat with one-step
   creation. Check private access again after revoking a contributor’s last source of authority.
2. Require a region, add a child region and protect an editorial choice. Allow an incomplete
   draft. Reject incomplete publication, unauthorized removal and reuse of a retired ID. Rename
   the child and find its article both directly and through the parent filter.
3. Schedule a saved revision, edit the draft, then read before and after the scheduled time.
   Confirm only the selected revision opens. Check article images across a correction and withdrawal.
   Look for an unlisted article by link, in feeds, search, public exports and subscriber previews.
4. Start a reply on a later page as a guest. Return through sign-in, confirm the parent and submit once.
   Hide the parent. Refresh the discussion and check that its text stays hidden in the reply.
5. Subscribe to a publisher and check the same follow in Library. Make the Page private. Remove the
   saved reference without exposing a name. Check the other publisher and its audience independently.
6. Preview and apply a theme. Reopen an article on the independent site. Interrupt a static export
   with a withdrawal. Preserve the previous complete build until a fresh publication succeeds.

See [Kernel](../../services/kernel/src/content/pages/README.md), [theme](../../packages/blog-theme/README.md),
[CLI](../../packages/blog-cli/README.md) and [API examples](../../packages/client/blog.md).

## Threads and boards

Use one public discussion linked from two Subjects and another in a protected Realm.
Start with an opening Post, a top-level response and a nested reply. Confirm the same
publication place and exact authors through every entry point. A discussion can reference
several Subjects. Each review has one primary target.

### Write, quote and return

- Create the Thread and opening in one partition command. Check subsequent replies and nested
  references on the immutable route. A cross-thread parent, conflicting Board, invalid Subject
  or licence cannot leave an orphan, partial media claim, receipt or event. Replaying an
  authorized command produces the original IDs and one effect.
- Compare the canonical RFC 8785 bytes with the independently stored `bytea`, SHA-256,
  Unicode and authored whitespace under the [document contract](../../packages/document/README.md).
  Verify the 2 MiB limit at the API and storage. Check SPDX licence identifiers,
  the exact citation and the same author and place on each revision.
- Quote a passage while replying to someone else. The quote points to its exact revision and
  preserves the chosen reply target. Change metadata and then only the body. Compare old and
  new wording, licence, Subject links and references. An exact old link cannot follow a newer
  head. Check translated text against its own authored revision.
- Open **Post details**, save a private position and mark another Post as next unread.
  Resume in a second session. Neither choice marks an Inbox notice read. Reopen a private
  draft with a conflicting local copy. Review before replacing either copy.
- Check a scoped [publishing grant](../../services/kernel/src/content/composition-contract.md#publishing-for-another-account).
  Distinguish the represented author from the acting account. Vary destination, action,
  organization role, expiry and revocation. A moderator or caller-supplied author ID cannot
  authorize a revision. Recheck the actual grant before returning a previous receipt.

### Edit and remove

Open a thread through its composed reading page. Count top-level conversation rows as Post
slots, ignoring nested presentation lists. Wait for hydration before editing. Use the admitted
viewer, or the signed-in viewer after anonymous server rendering. An unresolved session must
withhold the action menu. A stranger’s report action cannot replace an author’s edit action.

1. Type a change and press Escape before the next paint. Check dirty-state confirmation against
   the live editor, including pending snapshots. Cancel leaves the draft intact. A stale edit
   offers comparison. A successful edit keeps the original licence unless explicitly changed.
   Use quoted idempotency keys for revision and erase requests.
2. Check the exact historical revision and return to the same Post. Replace a live author
   identity with unknown and then deleted identities. Preserve the permitted attribution.
   A deleted identity exposes no account ID.
3. Compare a withdrawn reply before and after its Trash deadline or manual clear. Both show **Deleted by
   its author** with the same parent, descendants and order. Ordinary reads never return the withdrawn
   body. Only an active owner episode offers restoration. Check that expiry leaves all source bytes intact.
4. Move the author's posts in a long thread to Trash. Resume bounded work under current per-Post
   authority. Preserve other authors' contributions. Test interruption, retry and loss of authority.
   A moderation takedown has independent authority and does not become a user-restorable item.

[Reading page](../../services/kernel/src/content/thread-reading-contract.md#current-thread-reading-page) ·
[Post history](../../services/kernel/src/content/revisions-contract.md#native-post-history-selection) ·
[Editing conflict](../../apps/web/tests/post-edit-conflict-recovery.test.tsx) ·
[Author erasure](../../services/kernel/test/content/author-erasure-native-operation-http.test.ts) ·
[Erasure workflow](../../services/kernel/test/content/erasure-workflow.test.ts)

For the invited audience, exercise [interactive publication and withdrawal](../../services/kernel/src/content/interactive/README.md#acceptance).

### Page through a changing discussion

Publish five discussions with five replies each. Use a two-row page to force continuation.
Check hot, active and newest order, equal timestamps, a newer insertion and a window filled
with hidden candidates. Preserve sort, place and viewer. Continue without duplicates, skipped
eligible rows or removal counts. Reject tampered, expired and mismatched cursors without
returning result bytes. Use the native decimal limit in the URL. A mismatched continuation
gets HTTP 400 while the route remains available.

Hold first and later pages after initial disclosure, then remove the public Realm or revoke
the viewer’s only protected read grant. Repeat with no change as a positive control. Inspect
the Thread, direct Post, nested reply, exact revision, history, Subject discussions and
author activity. Hidden, missing and taken-down targets must be indistinguishable to the
unentitled visitor. A stale listing, public child, absent publication policy, moved partition
or visible pin cannot restore the parent chain. Do not expose a count, summary or cursor
that reveals the withdrawn page.

With the applicable grants, pin a Thread and check that ordinary paging skips it while
continuing through sparse candidates. Compare posting before and after the configured slow
interval. Check reply locks separately from reading. Watch new openings in the selected
place, react once and inspect the delivered count without reactor identities. An authenticated
reader’s own erasure metadata is independent of the reaction count.

[Page revocation](../../services/kernel/test/content/late-board-revocation-pages.test.ts) ·
[Point revocation](../../services/kernel/test/content/late-board-revocation-point-reads.test.ts) ·
[Author activity](../../services/kernel/test/content/author-item-reads.test.ts) ·
[Board ranking](../../services/kernel/test/content/board-ranking-native-convergence-http.test.ts) ·
[Watches](../../services/kernel/test/content/board-watch-page-journey.test.ts)

### Attach an image

Use the site upload transport and [Content media rules](../../services/kernel/src/content/media-contract.md#media-claims).
Keep the uploader, parent, partition, reservation request and actual bytes fixed during recovery.

- Reserve once. Reject a missing parent, wrong purpose, oversize input, unsuitable type, wrong
  length or malformed digest. Completion uses the uploader’s credentials. A moderator or a
  second authorized uploader cannot impersonate them. Verify the actual digest even when
  none was declared. Compare reserved, uploaded, available and rejected states. A retry cannot
  move an accepted object backward.
- Process real images. Apply orientation, strip GPS, EXIF and XMP, and inspect AVIF and WebP
  derivatives at 320, 640, 960, 1,280, 1,920 and 2,560 pixels where source width allows.
  Do not upscale. A 127-pixel image gets sanitized source-width variants. Reject malformed,
  truncated and over-pixel inputs without retaining a sample.
- Claim available media in the same transaction as the Post or revision. Mix valid and
  unavailable references. Cross-container references fail even on the same partition.
  Check complete rollback on refusal. Revoke the relevant reservation, completion or
  publication grant before retrying a lost receipt.
- Public downloads disclose only permitted sanitized derivatives. Keep originals restricted
  to the uploader. Recheck parent access on conditional, range and HEAD requests. Verify
  withholding, erasure, cache behavior and surviving attribution separately.
- At exactly 24 hours collect eligible unclaimed objects in bounded partition steps.
  Preserve younger, claimed and unrelated objects. Race a claim with collection. Simulate
  storage failure and retry every unresolved key. Never commit a reference to deleted bytes.

[Media specification](../../specs/content-media-outcomes.test.ts) ·
[Thread attachments](../../services/kernel/test/content/new-thread-media.test.ts) ·
[Storage cleanup](../../services/kernel/test/content/growth-media-native-collection.test.ts)

### Polls and private saves

Publish text and exact catalogue choices in a [poll](../../services/kernel/src/content/reactions-contract.md#community-polls).
Compare guest tally and eligible voting. Cast, replace and withdraw a ballot, then close
the poll and try another change. Verify privacy and author and voter erasure independently.
Check the [native poll](../../services/kernel/test/content/community-poll-http.test.ts),
[cleanup](../../services/kernel/test/content/community-poll-erasure.test.ts) and
[reader controls](../../apps/web/tests/community-poll.test.tsx).

With the [Favorites grant](../../services/kernel/src/content/private-favorites.md#acceptance),
save the same target twice, reorder the one save, edit its private note and open it on
another signed-in device. Share the target without disclosing the private Collection.
Source withdrawal hides the target while preserving the note. Unsave leaves separately
curated occurrences intact. Repeat with another account and during account erasure.

### Drawings and world atlases

Compare [boards](../products/community/boards.md) with two appearances of the same Character.
A different costume or placement remains a separate occurrence. **Rank my own** clears the
other person’s placement and notes. **Edit a copy** retains them in an independent draft.
Only compatible boards can be compared. A placement cannot change the Subject’s rating.

Publish an [interactive map](../../apps/web/src/threads/subject-boards/maps.md) and locate
a Subject in the drawing and list. Check spoiler layers, current links, original Post access
and the exact selected drawing revision. For a [world atlas](../capabilities/places/atlas.md#acceptance),
combine two protected sources. Follow a building entrance and an event across Posts and a
chapter, then revoke each source independently. Compare pinned and current links. Keep notes,
goals, runs and personal choices out of public views. Include competing edits, offline return,
lost acknowledgement and deletion across accounts and devices. A served browser alone does
not cover packaged Library and Overlay links.

## Realms and Spaces

Use a public and a protected club for one Work. Include the creator, a manager, moderator,
member, former member, banned reader with independent grants, protected outsider and guest.

1. Use Global creation authority without a Context. Check the ID, claim and change an address
   with the current revision and reject a stale one with 412. Follow, join, publish, check in
   and report against the same identity. Creation grants no membership.
2. Check the directory, address, ID, Home and sitemap across protection and removal.
   A private listing reveals only the introduction. Check old results, links and a fresh visit
   after unlisting and hiding. Full reads conceal protected content with the usual 404.
   From the receipt, review a namesake, cancel and add the intended reader. In their session,
   retry the link, discussion and Your Realms before and after removal without another grant.
   A follow grants no read. Leave and rejoin during a retry. Only the matching episode's
   automatic follow can change. Preserve explicit follows and newer memberships.
3. Exercise all six membership steps with finalization, cancellation, replay and compensation.
   A ban during removal immediately denies protected reads, joining, participation and replay
   despite direct, organization or delegated grants. Unban restores use of surviving grants.
   Verify public reading and the boundary between moderators of different Realms.
4. Discuss and moderate before selecting a Context. There are no category IDs yet.
   Deny unreadable choices. Select a readable Context at creation and later. Characters,
   Works and Concepts get distinct identities even when empty. Preserve all three rows and
   IDs through replay and Context changes.
5. Open a category member, read and start local discussions and follow the Subject.
   Check curated or configured membership and subscription delivery. Mentions confer no
   category membership. Withdrawal, rejection and republication reuse one local publication
   slot and leave Global identity and rights unchanged.
6. Compare each Board shelf with up to three newest eligible ordinary threads. Check exact,
   lower-bound and unavailable reply counts, empty and unready shelves. Require acknowledgement,
   refresh and committed rendering after joining or publishing before returning focus to the
   same shelf and cursor. Reject visitor changes, deleted targets and pending commands.
7. Withdraw a request and deny stale approval. Reject, reapply, page to entry 21 and distinguish
   approval from membership. Compare two accounts opening one hidden invitation. Deny reuse
   after revocation, decline, a policy round trip or ban and unban. Keep public reads and
   self-leave available when joining requires approval.

[Requests and invitations](../../services/kernel/src/community/docs/admissions.md) ·
[Realm commands](../../services/kernel/src/community/docs/settings.md#realm-commands-and-reads) ·
[Participation](../../services/kernel/src/community/docs/my-realms.md#realm-participation-and-following) ·
[Protected ban](../../services/kernel/test/community/ban-protected-http.test.ts) ·
[Independent grants](../../services/kernel/test/access/ban-precedence-outcomes.test.ts) ·
[Subject discussion](../../services/kernel/test/content/realm-subject-discussion.test.ts) ·
[Served Realms](../../apps/web/tests/native/native-realms-spaces.host.test.ts) ·
[First protected reader](../../apps/web/tests/native/protected-realm-members.host.test.ts)

For a [discussion classification](content/classification.md), file a report in a required
section and trace it from both its opening Subject and the Realm's filters. Edit the opening.
The revision-bound approval ends while the assignment survives. Move the Thread, keep its
replies and check a second reader's view. A shared link cannot transfer the first reader's
grants or page cursor. Verify [current authority and projection repair](../../services/kernel/src/content/realm-discussions-contract.md#file-and-change-a-discussion)
independently of catalogue shelves.

## Home and discovery

Compare a guest and an owner on [Home](../capabilities/community/feeds.md). Check one bounded mixed stream with
public discovery, eligible recent activity from Following and the person’s Continue rows.
Kinds, Realms and Contexts select candidates. The reader should not receive one section per
source. Compare a recently followed item, an older one outside 30 days and more than 2,000
activity references for a person. Follow the source link to its own history.

Change tuning for a session and then save a separate preset. A preference cannot silently
change a follow, rating or Library entry. Switch readers during a refresh. No private
continuation, recommendation setting or summary can survive into the next reader’s cache.
If current authority is unavailable, expose the dependency failure. Check discovery of
public Collections, reviews and Realms separately under their [Search grants](search.md#scope).

[Home application](../../services/kernel/test/content/feed-application.test.ts) ·
[Installed composition](../../services/kernel/test/content/feed-composition.test.ts) ·
[Following retention](../../services/kernel/test/content/feed-retention.test.ts) ·
[Served following](../../apps/web/tests/native/realm-following-feed.host.test.ts)

## Ratings and reviews

Use the [controlled population](../../specs/fixtures/content-user-cases.json) with real
authenticated voters, published questions and independent controllers. Keep the standard
question, Work, Global population and observation time fixed while varying one condition.
A private answer can contribute anonymously to an eligible average. Quoting it in a review
is a separate public choice.

### Compare what the numbers mean

| Change | What the reader can verify |
| --- | --- |
| Answer the standard Work question | The author can reread their own answer in **My ratings**. Try zero, change it and clear it. Five stored votes of 8 on a 0–20 scale give a display mean of 4 on a 0–10 scale with half-point steps. A cleared vote no longer counts. |
| Supply a real prior | Cast 50 prior votes at 12 stored units across ten other works. For the five votes at 8, the published Bayesian score lies strictly between 4 and 6. It is distinct from the displayed mean. Without a published active prior an otherwise ready figure may have no score. |
| Stop below threshold | With four eligible votes show the permitted count and no mean or score. Pause delivery of vote five, then suspend that voter and drain. No unpublished answer may invent a ready figure. A new eligible fifth vote makes the average available. A release also needs five votes, an episode or Character ten. |
| Change Realm membership alone | Start with five votes at 8 and ten at 20. The 15 Global votes give a display mean of 8. Add the ten high voters to a protected Realm. Its authorized raw aggregate reports ten votes with mean 20 in stored units. The Global figure remains identical. |
| Read without access | A guest or outsider requesting that protected population gets the neutral response below. No public response reveals its participation, identities, score or live update state. A concealed population supplies no evidence for a comparison. |
| Change identity | After a merge preserve the original answers and resolve counted identity through the published mapping. Verify the hold, completion, receipt obligation, mapping digest, event and checkpoint independently. Repeat at 256, 1,024 and 4,096 unrelated items. |

Read the Subject and the matching Search hit independently. Compare the same question ID,
Global population, scale, count, state, mean and score. Distinguish `ready`,
`insufficient_data` and `updating`. A pending first publication cannot supply a number.
A previously ready figure may keep its published numbers while a replacement is pending.
Check privacy after loss of eligibility and publication of the new figure. A provider statistic,
an individual rating and a benchmark score cannot fill an absent public average.

[Public figures](../../services/kernel/src/rating/docs/figures.md#public-figure) ·
[Vote HTTP](../../services/kernel/test/rating/vote-http.test.ts) ·
[Aggregate HTTP](../../services/kernel/test/rating/aggregate-http.test.ts) ·
[Figure publication](../../services/kernel/test/rating/public-figure-http.test.ts) ·
[Identity repair](../../services/kernel/test/rating/identity-repair-native.test.ts)

### Publish a review

1. Start from the exact Work. Verify the intended place, kind, target and current creation
   authority before entering the editor. Try Global, a joined Realm and an unauthorized
   destination. Keep the starting Subject for return. A successful write needs independent
   acknowledgement, current list refresh and a committed page before restoring focus.
2. Write one unscored review. For a second place choose **Show in review** and select the
   current answer. Record its question, integer units and revision. Publication discloses
   this quotation to readers even when the saved rating is private. A different reader
   cannot retrieve the underlying private answer.
3. Change the private score. Reopen the quoted revision. Only the author sees a permitted
   current comparison. Use **Check current answer** to publish a replacement explicitly.
   Omitting the citation choice preserves the previous selection. An empty selection removes
   it. Test up to five distinct questions and loss of permission to read one of them.
4. Exercise one live review per author, Subject and reviews Board. Resolve an existing review
   without duplicating it. Deleting the opening frees the slot. Restoring after another live
   review fills it must report conflict. A discussion Board cannot accept a review.
5. On the other side of a real partition boundary, read five targeted reviews through every
   two-item continuation. Check disjoint pages, exact exhaustion, retry and no duplicate
   effects. Exclude a different Work, draft, private or taken-down Post and protected Realm
   from unauthorized views. Compare the original body and licence across revisions, including
   MIT and CC-BY-4.0 controls.

[Review rules](../../services/kernel/src/content/reviews-contract.md#reviews) ·
[Lifecycle](../../services/kernel/test/content/review-native-lifecycle-http.test.ts) ·
[Restore conflict](../../services/kernel/test/content/review-restore-conflict.test.ts) ·
[Mounted review](../../apps/web/tests/native/book-review-journey.host.test.ts)

### Check the native responses

Use the [native binding](../../services/kernel/test/content/user-cases-driver.ts) and
[declared cases](../../specs/content-user-cases-outcomes.test.ts). The driver can unwrap an
envelope or present the returned array as items. It cannot synthesize a field, rescale the
response, infer authority or derive readiness from missing numbers. Preserve the original
HTTP problem and exact status. All paths below are relative to `/v1`.

| Boundary | Required evidence |
| --- | --- |
| Own answer | `PUT` and `GET /subjects/{id}/ratings/{questionId}/vote` return 200 with units, revision and time. Only the caller’s vote is selectable. Anonymous reads get 401, no current vote gets 404 and a successful clear returns 204. |
| Review and revision | `POST /threads` returns 201 with the Thread, `POST /threads/{id}/posts` returns 201 with the Post and `POST /posts/{id}/revisions` returns 200 with the Post. Bind the current revision on edit. Compare the current and exact revision GET independently. Unreadable versions remain 404. |
| Subject reviews | `GET /subjects/{id}/threads` uses the exact place, review kind, limit and cursor. Preserve the returned threads, disclosed entry and native continuation. |
| Public figure | `GET /subjects/{id}/figure` and the exact hit on `POST /subjects:search` supply the same `PublicFigure`. The ordinary Subject GET and its head validator remain separate. A score in an index alone cannot prove the figure reached the reader. |
| Realm aggregate | `GET /subjects/{id}/ratings` with question and population returns the Subject, question and figures. In the protected control, guests and outsiders get 200 with one figure containing the requested population, count zero and `freshness: { asOf: null, updating: false }` only. No histogram, mean, remaining value or score. |
| Eligibility change | `POST /realms/{realmId}/members` returns a workflow on 202. `POST /accounts/{accountId}:suspend` needs platform authority and returns the suspension on 200. Wait for actual membership and eligibility effects before comparing the resulting populations. |

[Rating HTTP](../../services/kernel/src/rating/docs/votes.md#http) ·
[Search hit](../../services/kernel/src/search/http/catalogue.ts) ·
[API contract](../../contracts/openapi.json)

## Moderation, reports, appeals

Create a report on a specific reply. Keep a second revision of that reply, a different
Post, the Thread and another Realm as controls. Use a reporter, author, deciding moderator,
independent reviewer, unrelated reader and guest.

1. Capture the exact target, revision, reason and submitted evidence. A report alone changes
   no visibility. For an anonymous report require the trusted Turnstile result and a UUIDv4
   possession key. Reject a caller’s verification flag or malformed key before effects.
   Retry a lost acknowledgement with identical inputs. Different evidence must conflict.
   Current target eligibility precedes returning a previous receipt.
2. Inspect **My reports** after the response is lost. Check only this reporter’s history.
   A retained evidence receipt can outlive the public target. Exercise pending, actioned,
   dismissed and withdrawn states. A report receives at most one outcome and outcome notice.
   A later appeal can change the item while preserving that recorded outcome.
3. Restrict one exact revision. Mark only matching reports submitted by decision time as actioned.
   Other versions and whole-resource reports remain independent. Compare public restriction
   with hard restriction for a reader holding a direct grant. A whole-target takedown checks
   the current revision, records previous visibility and changes the target security revision
   atomically with its effect. A stale moderator or revoked grant cannot reuse an old receipt.
4. Open the mandatory decision notice as the author. Verify reason, time and deadline without
   exposing reviewer identity. The decision remains readable independently of the removed
   text. An unrelated reader receives 404. An appeal allows up to 2,000 characters once per
   decision through 183 days inclusive. Overlong input and the first late attempt get 422.
   Invalid input does not spend the opportunity. A second appeal gets 409.
5. The original decider and an unauthorized reviewer get 403. A different authorized reviewer
   can uphold or reverse. Check a concurrent resolution, lost response and exact retry. A
   superseded decision or conflicting live review cannot silently restore a target. Reversal
   restores only the saved eligible state. Private drafts, protected parents, independent
   holds, erased text and separate revision restrictions remain protected.
6. Check the reporter history, author decision, moderator directory, manual report queue,
   exact case and appeal queue independently. Missing authority evidence keeps the moderator
   directory unavailable. It cannot widen a manual queue. Only the owner responsible for
   the sanction handles the appeal.

For a [manuscript](../../services/kernel/src/content/manuscript-protection.md), report the
published opening or released chapter. Match the digest, Book, revision and, for a chapter,
publication, occurrence and optional language. A private working head cannot qualify.
A newer draft leaves the reportable release intact. Check the effect of withdrawing the opening,
a whole-document decision and an exact restriction across placements.

[Anonymous reports](../../services/kernel/test/content/report-anonymous-proof-http.test.ts) ·
[Reporter history](../../services/kernel/test/content/reporter-history-http.test.ts) ·
[Moderation directory](../../services/kernel/test/content/moderation-directory-journey.test.ts) ·
[Decision rules](../../services/kernel/src/content/decisions-contract.md#appeals) ·
[Appeal HTTP](../../services/kernel/test/content/appeals-http.test.ts)

## Notices

Pause delivery before a reply, mention and moderator decision. Use actual publication and
decision events. Repeat after changing preferences or withdrawing access.

- A nested reply reaches the parent Post’s author. A top-level reply reaches the opening
  author. No self-notice. Only the first published revision mentions up to ten distinct
  accounts in document order. Repeats consume no additional slots. Drafts and later edits
  send no mentions. A reply takes priority over a mention in the same Post.
- At send time check access, preference and recipient eligibility. A deleted or ineligible
  recipient gets no Post notice. Decisions remain mandatory. A report resolution goes to
  the reporter and an appeal result to the appellant. Replay creates no duplicate.
- Page the current recipient’s Inbox newest first, with kind and unread filters. Revoke source
  access after delivery and check for a withheld title, link and underlying text. Never grant
  access through a notice. Return from a permitted source to the exact Inbox page.
- Opening a notice leaves it unread. Check one explicit mark and a monotone seen position.
  The displayed unread count stops at 100. On the latest unfiltered page, marking all covers
  the newest displayed item and older ones. A concurrent newer arrival remains unread.
  A filtered visit marks individual notices only.

[Delivery rules](../../services/kernel/src/content/notifications-contract.md#notifications) ·
[Native notices and appeals](../../services/kernel/test/content/notification-outcomes.test.ts) ·
[Inbox detail](../../apps/web/tests/inbox-notice-detail.test.tsx) ·
[Preferences](../../apps/web/tests/notice-preference-recovery.test.ts)

## Conversation publication

Use an [existing exchange](../capabilities/knowledge/conversations.md) with two speakers, two direct answers to the
same prompt, one reply addressed to a different participant, an omitted turn and one model
mentioned only as a topic. The reader should be able to compare the answers without sending
a message or invoking a model.

1. Import one exchange privately. Check missing turns, unsupported attachments and missing model
   metadata. Preserve a supplied model label without guessing a catalogue identity. Keep raw tool
   payloads and hidden reasoning out. Opening an archive cannot fetch remote media or run
   instructions in its text.
2. Attach the actual declared model, snapshot and application to the answer they describe.
   Switch models on the second answer. A valid reference checks visibility and Type. It cannot
   authenticate an export or establish who generated the text. Distinguish an imported claim
   from one declared by the publisher.
3. Select a branch or excerpt. Inspect the exact native anonymous preview as another reader
   would see it. Speaker and message IDs change. Private identities, omitted participants,
   source metadata, attachments, logs and ancestry cannot escape. Model, topic, language and
   prose may remain identifying. Redact a name in the text and preview again.
4. Require confirmation of permission for every selected contribution. Publish with the
   reviewed selection, digest and expected revision. A changed draft gets a fresh review
   after 412. An uncertain response retries with the original key and bytes. A later save
   affects the private draft alone.
5. Discover the public excerpt from the chosen model through `generatedBy`. Compare `about`,
   `participant` and `application` independently. Continue until the native cursor is null,
   including past an empty visible window. Local transcript search reaches the intended turn.
   **Compare answers** follows direct branches. A directed reply alone cannot add a branch.
6. Cite the public ID, publication revision and message in Knowledge. Select up to 240 UTF-16
   units in one visible paragraph and recheck the block, offsets and digest on return. An
   unsupported selection links to the whole turn. Fork privately and verify that only the
   visible parent chain was copied. A saved Favorite follows the current accessible publication.
7. Replace the public selection, change anonymity, withdraw and republish. Exact old citations
   cannot resolve to replacement text. Anonymity change or publication after withdrawal uses
   a new public ID. Check source and account loss, old discovery entries, another account’s
   isolation and an independent copy already forked. The command receipt and event contain
   no transcript.

Check [native limits](../capabilities/knowledge/conversations.md#kernel-contract) of 2 MiB, 2,000 messages, 128
participants and 64 distinct Subjects. A draft list examines at most 33 entries and a Subject
list at most 13 candidates. Keep publisher, independent reader and agent observations separate.
The [Knowledge acceptance cases](../capabilities/knowledge/knowledge-workspaces-acceptance.md#first-release-scenarios)
own the wider private notebook and publication journey.

[Import](../../packages/document/tests/conversation-import.test.ts) ·
[Projection](../../packages/document/tests/conversation.test.ts) ·
[Agent permissions](../../packages/client/tests/conversation-agent.test.ts) ·
[Publication](../../services/kernel/test/content/knowledge-first-loop.test.ts) ·
[Citation](../../services/kernel/test/content/knowledge-publication-preview.test.ts) ·
[Saved item](../../services/kernel/test/content/favorites-http.test.ts) ·
[Branches](../../apps/web/tests/12-conversation-branches.test.tsx)

## Connected journeys

The [seeded Content walk](../../apps/web/scripts/seeded-content-walk.ts) identifies these 18
rows. Record what each row actually observed. Some rows capture only a response or destination.
Follow the linked cases for an independent reader, changed authority, interruption and durable
effects. A successful response alone cannot establish those outcomes.

| Walk row | Decisive check |
| --- | --- |
| `threads-and-boards` | Match the opening, Post and reply to the correct home and actors. |
| `exact-revisions` | Read the original revision after a newer head exists. |
| `board-paging` | Keep hot, active and newest windows ordered and disjoint. |
| `container-disclosure` | A protected parent prevents disclosure of children and history. |
| `late-revocation` | Recheck current access on detail and continued pages after withdrawal. |
| `edit-history-return` | Return from a precise revision to the intended Post. |
| `watches-and-reactions` | Check authorized subscription delivery and disclosed reaction state. |
| `takedown-erasure` | Compare a moderation hold with both Trash stages. |
| `author-erasure` | Confirm terminal progress without deleting another author’s contribution. |
| `media` | Verify reservation, uploader, processing, permitted bytes and revocation separately. |
| `realms-and-spaces` | Check creator, visitor and member access before and after lifecycle changes. |
| `ratings-and-reviews` | Compare the author’s vote, selected citation and independent published figure. |
| `work-to-review` | Confirm exact Work, place, admitted destination, acknowledgement and return. |
| `moderation-reports-appeals` | Trace a receipt to a decision and independent appeal. |
| `notices` | Recheck send-time eligibility, inbox access and replay. |
| `home-discovery` | Identify an eligible public source in the rendered stream. |
| `independent-queues` | Keep report, moderator and reviewer populations distinct. |
| `persona-matrix` | Contrast active, suspended, banned, protected and anonymous outcomes. |

Use actual Auth, issuer-bound verification keys, Search, Kernel and the default worker.
Wait for identity bootstrap with the native worker before creating the catalogue population.

Record blocked steps as unreached, preserve completed observations, distinguish setup time
from measured row duration and retain the first failing step and slowest measured failure
in private evidence. Keep account identifiers, session data and raw traces out of articles.

The served sample includes a guest Thread in English at widths of 1,440 pixels in light mode
and 390 in dark mode. Check Traditional Chinese at 1,280 in light mode and Japanese at 1,440
in dark mode, plus a signed-in Subject composer and the author’s Inbox. Wait for the issuer and page
hydration. Verify actual destinations. Visiting the discussion composer cannot certify
a review submission. The [mounted review](../../apps/web/tests/native/book-review-journey.host.test.ts)
and [Book reader](content/books.md) require independent observations.

## Evidence and receiving

Use the established wrappers. They bind the specifications to the implementation. Require
actual responses, independent readback and complete case counts on the revision being
evaluated. [Verification](../development/verification.md) distinguishes a demonstrated
failure, registered driver, exposed route, successful user case and promotion. A declaration,
fixture or generated client cannot establish the next stage.

| Specification | Native entry |
| --- | --- |
| [Threads](../../specs/content-thread-outcomes.test.ts) | [Creation, revision, replay and rollback](../../services/kernel/test/content/thread-outcomes.test.ts) |
| [Disclosure](../../specs/content-disclosure-outcomes.test.ts) | [Current reads, reports and deletion](../../services/kernel/test/content/disclosure-outcomes.test.ts) |
| [Media](../../specs/content-media-outcomes.test.ts) | [Claims, derivatives and collection](../../services/kernel/test/content/media-outcomes.test.ts) |
| [Community](../../specs/community-outcomes.test.ts) | [Realm membership, bans and publication](../../services/kernel/test/community/community-outcomes.test.ts) |
| [Ratings and protected pages](../../specs/content-user-cases-outcomes.test.ts) | [Native user cases](../../services/kernel/test/content/user-cases-outcomes.test.ts) |
| [Notifications](../../specs/content-notification-outcomes.test.ts) | [Delivery, decisions and appeals](../../services/kernel/test/content/notification-outcomes.test.ts) |

- **People and authority.** Use ordinary grants, a separate decision reviewer and actual
  membership changes. Check a banned member with independent authority, suspended credentials,
  a protected outsider and valid controls. A previously valid bearer cannot keep writing
  after suspension. Reissue credentials at the current authorization floor after recovery.
  Current parent authority comes before every receipt lookup.
- **Runtime.** Exercise the registered command, relay and durable effects with real Access,
  clock, receipt keys, original pool and deadlines. Preserve native setup, causal sessions
  and the default worker. Distinguish point results from projection convergence. A timing
  barrier may hold a real request but cannot choose what is disclosed. On failure, drain
  held operations and release only the owned resources.
- **Bounded work.** At the owner’s three scales vary unrelated authors, Posts, earlier
  revisions, reports, voter histories and media separately. Keep the selected item, page
  and authorization depth fixed. Check physical rows, index keys, statements, blocks, bytes,
  effects, retries and cleanup. Include partial final pages, one-item author pages, denied
  reads and a later access loss. Preserve [Book-specific bounds](content/books.md#release-a-large-serial).
- **Interrupted reads.** For uploader inventory, reports, moderation, Realm directories
  and source statistics, expire the deadline before checkout and during the snapshot.
  A late checkout issues no SQL. Discard unsettled work without queuing a late rollback.
  Keep draft and source inventory progress unchanged until delivery and acknowledgement
  finish in key order. A maintenance read without an active request has a fresh five-second
  budget where the census owner specifies it.
- **Installed consumers.** Compare clean and incremental official-client generation,
  declarations, package resolution, named OpenAPI operations and installed callables.
  Observe the installed Home and shelf readers, anonymous render and authenticated replacement.
  A standalone list must retain independent navigation and reject an incompatible cursor.
  A selection change retires its continuation. Keep preparation, activation and serving
  evidence separate even when a route factory exists. Verify the mounted product and
  promoted revision independently from package construction.
