# Studio

In **Works**, choose **New book** to [write an original Book](manuscript-workspace.md).
The opening and chapters are private documents. Saving a chapter, choosing a version for the outline
and releasing that version are separate steps. None requires a discussion.

An author can also [start from a discussion or include a Post](works.md#hosted-author-inventory).
The Post keeps its own author and access rules, including when it appears beside original chapters.
The device drafts and discussion composer apply to Post drafts.

Choose [Replies to my writing](../insights/README.md#replies-to-my-writing) in the Studio menu.
Find a discussion or review by title on each page and open its public reply count to read the replies. For an individual Book's publication history, use Insights.

| Author’s task | Web contract | Main implementation |
| --- | --- | --- |
| Continue a conversation, recover device writing or publish a Post | [Drafts and publication](drafts.md) | [Account operations](account-port.ts), [device storage](device-draft-storage.ts) |
| Edit without losing changes, preview or compare saved versions | [Writing workbench](workbench.md) | [Workspace](workspace.tsx), [working preview](draft-preview.tsx) |
| Start an original Book, use a saved opening or import chapters | [Works and sources](works.md) | [Manuscript](manuscript-workspace.tsx), [owner inventory](hosted-inventory.ts) |
| Let an editor change only the title or chapter order | [Private handoff](outline-editing.md#hand-off-chapter-order) | [Editor visit](manuscript-handoff-view.tsx), [chapter pairs](manuscript-order-list.tsx) |
| Arrange chapters, connect languages or add choices | [Book structure](book-structure.md) | [Outline index](book-toc.ts), [organizer](book-organizer.tsx) |
| Edit an outline that is too large to load at once | [Bounded outline editing](outline-editing.md) | [Outline window](hosted-outline-window.ts), [placement edits](hosted-draft-points.ts) |
| Review, prepare and activate an exact selection | [Book release](release.md) | [Preparation](hosted-release-preparation.ts), [activation](hosted-release-activation.ts) |
| Inspect a past selection, withdraw or open the result | [History and readback](book-history.md) | [Author history](hosted-history.ts), [public admission](hosted-release-reader-link-admission.ts) |

## Creator center

Choose Studio from Create or the signed-in account menu. Guests return to `/studio` after sign-in.
Overview shows up to three Books in native inventory order. Select a title for Book Studio, Chapter drafts
for a manuscript’s saved chapters, or Manage books for Works. Discussion drafts offers the most recently
saved eligible discussion opening on the loaded account page and New draft when the visit can create. The
two reads settle and retry independently. The overview never reads
manuscript bodies or device storage. A preparing draft list, sparse Book page or incomplete coverage cannot
establish that the account has no work.

Shell hosts one workspace rail. On phones, the current section and the header open the same menu.
Escape returns focus to the opener. A selection closes the menu and opens the named section.
Works uses `/studio?books=1` with the existing
[owner inventory](works.md#hosted-author-inventory), exact Book destinations and bounded editing tools. Overview and Works show catalogue visibility.
History pairs it with the original creation date and the presence of a release record. A release record can describe
a withdrawal. Publication history at `/studio?section=history` opens the [exact history](book-history.md#exact-book-history) of
a selected inventory row on demand. Closing it or changing pages retires its read. Insights opens
`/insights/studio`, optionally with the selected catalogue ID. The destination rechecks access.

The Drafts section at `/studio?section=drafts` groups eligible account openings and explains device-only recovery separately.
`/drafts` owns the full list, including replies and older pages. A resume link carries the Post ID to the
existing exact reader. New draft at `/studio?section=create` opens the existing creation canvas after admission.
The writing workspace replaces the overview and supplies its own outline in the same Shell host. Its route
links back to Overview and Works use the authoring departure guard, including during unresolved operations.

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
