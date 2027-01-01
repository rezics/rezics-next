# Studio

Choose **Create → New book** to [write an original Book](manuscript-workspace.md).
The same action is available on **Overview** and in **Works**, including when you already have Books.
The opening and chapters are private documents. Saving a chapter, choosing a version for the outline
and releasing that version are separate steps. None requires a discussion.

An author can also [start from a discussion or include a Post](works.md#hosted-author-inventory).
The Post keeps its own author and access rules, including when it appears beside original chapters.
The device drafts and discussion composer apply to Post drafts.

Choose [Videos](video/README.md) to prepare a private package, resume transfer or appeal a decision.
Authorized reviewers and publishers use the same entry to preview a verified package and manage releases.

Choose [Interactive posts](../routes/studio_.interactive.tsx) with an author or reviewer invitation.
In **My submissions**, select a version to read the decision, withdraw a pending or approved submission,
or continue editing. An approval applies to the exact version. The author still publishes from the composer.
For a published Post, choose **Prepare a new revision** and open **Edit** on that Post to reuse the
earlier version. The new revision needs independent review before it can replace the current publication.
In **Review queue**, check the text, destination, licence and verified source files. Start the isolated
preview explicitly. Record a reason the author can read. Only a different account can review a submission.
For a published version, **Suspend execution** and **Restore execution** control new launches independently
of access to the text. Return to the same queue page to inspect another submission.

Choose [Replies to my writing](../insights/README.md#replies-to-my-writing) in the Studio menu.
Find a discussion or review by title on each page and open its public reply count to read the replies. For an individual Book's publication history, use Insights.

| Author’s task | Web contract | Main implementation |
| --- | --- | --- |
| Continue a conversation, recover device writing or publish a Post | [Drafts and publication](drafts.md) | [Account operations](account-port.ts), [device storage](device-draft-storage.ts) |
| Edit without losing changes, preview or compare saved versions | [Writing workbench](workbench.md) | [Workspace](workspace.tsx), [working preview](draft-preview.tsx) |
| Start an original Book, use a saved opening or import chapters | [Works and sources](works.md) | [Manuscript](manuscript-workspace.tsx), [owner inventory](hosted-inventory.ts) |
| Preview authorized Markdown in memory with Bun | [Local chapter preview](works.md#preview-markdown-with-bun) | [previewHostedImport](hosted-import-preview.ts) |
| Let an editor change only the title or chapter order | [Private handoff](outline-editing.md#hand-off-chapter-order) | [Editor visit](manuscript-handoff-view.tsx), [chapter pairs](manuscript-order-list.tsx) |
| Arrange chapters, connect languages or add choices | [Book structure](book-structure.md) | [Outline index](book-toc.ts), [organizer](book-organizer.tsx) |
| Edit an outline that is too large to load at once | [Bounded outline editing](outline-editing.md) | [Outline window](hosted-outline-window.ts), [placement edits](hosted-draft-points.ts) |
| Review, prepare and activate an exact selection | [Book release](release.md) | [Preparation](hosted-release-preparation.ts), [activation](hosted-release-activation.ts) |
| Inspect a past selection, withdraw or open the result | [History and readback](book-history.md) | [Author history](hosted-history.ts), [public admission](hosted-release-reader-link-admission.ts) |

## Creator center

Choose **Studio** from Create or the signed-in account menu to open `/studio`. Guests return to their
chosen destination after sign-in. **New book** in Create leads straight to the private opening form
at `/studio?books=new` after [author admission](works.md#hosted-author-inventory).

**Resume draft** on Overview opens the last manuscript used by this author on this device.
The [return address](manuscript-return.ts) stores only IDs for one Book, document and optional
outline occurrence and revision under the admitted account and authentication epoch. On each visit,
[Overview](manuscript-resume.tsx) checks the current owner inventory. It can make one exact owner
read for a remembered Book outside this page, then read one page of chapter headers. It never reads
prose, walks the library or persists a title. A missing header with a continuation leaves the exact
document link unlabelled by title. The editor verifies that document on entry. Without a hint, the
first original Book on this page can offer its recently saved chapter. This order is local to that Book.

Overview shows up to three Books in native inventory order. Select a title for Book Studio or **Manage books**
for Works. Beside each original Book, **Chapter drafts** opens its private chapter list and **New chapter**
starts a blank chapter. Discussion drafts offers the most recently saved eligible opening on the loaded
account page and **New discussion draft** when the visit can create one.
The Book inventory, return suggestion and discussion drafts settle independently.
A preparing draft list, sparse Book page or incomplete coverage cannot establish that the account has no work.

Choose the Studio name to return to Overview. A section heading names the current work area.
The desktop rail and the phone header menu offer the same sections. Escape returns focus to the menu
button. Choosing a section closes the menu. Find Dialogue and REZICS Home in the Products menu.
**My atlases** opens the current reader’s atlas list. Its plus button opens a new atlas when writing is available.
Works uses `/studio?books=1` with the existing
[owner inventory](works.md#hosted-author-inventory), exact Book destinations and bounded editing tools. Overview and Works show catalogue visibility.
Works identifies recorded releases. History pairs visibility with the original creation date and release record. A release record can describe
a withdrawal. Publication history at `/studio?section=history` opens the [exact history](book-history.md#exact-book-history) of
a selected inventory row on demand. Closing it or changing pages retires its read. Insights opens
`/insights/studio`, optionally with the selected catalogue ID. The destination rechecks access.

**Game sandbox** at `/studio?section=game` opens the [local game SDK and playable example](../../../../docs/capabilities/launcher/game-sandbox.md).
Its test scores stay with the signed-in account on this device. It uses no publisher credentials or production game data.

The Drafts section at `/studio?section=drafts` groups eligible account openings and explains device-only recovery separately.
Choose by title and destination. Select a save age for the exact time. When two choices look alike,
compare their save times to the second. A short Post reference distinguishes exact ties. The [discussion
drafts example](../stories/content/studio/studio-entry.stories.tsx) has both cases. Browser Back returns to the
matching opener after the list has been admitted again.
`/drafts` owns the full list, including replies and older pages. The [account reader](../threads/own-drafts/README.md)
follows pending indexing and gaps in the list of editable discussion openings. A resume link carries
the Post ID and admitted page cursor to the existing exact reader. **New discussion draft** at `/studio?section=create` opens the discussion composer after admission.
The writing workspace replaces the overview and supplies its own outline in the same Shell host. Its route
links to Overview, Works and Drafts use the authoring departure guard, including during unresolved operations.

## Hosted Book author-to-reader witness

Start with the [native journey runbook](../../tests/native/README.md#hosted-book-author-to-reader-journey)
and [mounted case](../../tests/native/hosted-book-journey.host.test.ts). Run from the repository root.

```sh
bun apps/web/scripts/check.ts --host tests/native/hosted-book-journey.host.test.ts
```

1. Save English and French sources, compare versions and move chapter occurrences.
   Grant reuse permission and associate both languages. Observe the exact selection,
   preparation and explicit activation while signed in.
2. Edit the private sources after release. Verify the captured bytes and both languages
   through the [anonymous reader](../books/reader/README.md). Check automatic choice,
   exact links and Back and Forward. A member’s French checkpoint must not apply its
   block offset to English.
3. Use the independently published fixture to check later versions, source consent,
   moved links, Library readback and withdrawal. It cannot stand in for a missed author
   action. Record every failed or unreached stage. Check keyboard, phone and desktop,
   both themes and all launch locales separately from the native result.
