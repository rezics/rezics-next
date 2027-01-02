# Find a Book and bring in its sources

[Studio](README.md)

For an original opening, use the [manuscript workspace](manuscript-workspace.md). The list shows your saved
title. **Private opening update** means the draft differs from the published opening. The reader link still
opens the public version.
A Post-backed opening keeps the identity and permissions of the discussion.
Identify the exact Book and source before editing the [outline](book-structure.md).

## Hosted author inventory

**Overview** and **Works** (`/studio?books=1`) offer [New book](manuscript-workspace.md) on empty, sparse
and populated pages. Both require a write session and a viewer confirmed by the author inventory.
A continuation or temporary paging failure keeps the creation form mounted. Closing the editor returns
focus to its button. **Create → New book** (`/studio?books=new`) opens the same editor on its own after
the same check. This address accepts no cursor, document or viewer. Closing it returns to Works.
The form uses the current session, CSRF token and confirmed account and authentication epoch.
Publication history keeps creation tools out of its inventory.

On either list, **Chapter drafts** and **New chapter** apply only to original Books. A discussion-backed
Book in Works offers **Edit outline**. The **Organize** menu beside the title brings together the saved
discussion picker, Insights and, for original Books, outline editing and the separate title and order
handoffs. Opening a menu reads no document. Each destination rechecks access.

The inventory title opens the confirmed catalogue with the viewer comparison.
For an original, the workspace starts with an empty Post list. The author can work on the opening and
chapter drafts even when the complete outline is too large to edit at once. The bounded outline editor,
append and release tools use the same catalogue. Returning to Works starts a fresh inventory visit.

Only a discussion-backed opening loads a Post on entry. Choosing to reuse a discussion opens its own
draft picker or attached Post. Resolving a new manuscript pin checks the exact revision, digest, author
and catalogue independently of the working head. An opening cannot become a chapter. Book history shows
the saved document or Post identity for each available chapter and keeps withheld slots anonymous.

Book Studio requests the installed owner list with `scope=all-homes` through the existing session-bound
BFF. It retains the native scope, account and authentication epoch. Only a native `same-home` response enables
same-home continuation; errors never trigger an inferred fallback. A page contains at most 20 visible books.
Incomplete coverage stays visible independently of rows and pagination. `partial` means indexing can still reveal books,
`unavailable` means only the reported home is covered, and `complete` is a native census claim rather than an
inference from an empty page. Empty sparse pages retain their native continuation.

The [inventory visit](hosted-inventory.ts) offers the next native continuation even on empty pages.
Show page numbers for that continuation and up to eight preceding addresses in the same traversal.
A gap selects one of those addresses in one read. Returning to the first page starts over.
A restored cursor without a known rank keeps relative actions until the author starts over.
Previous rows remain visible
and inactive during paging. Failure clears them. The page title filter still applies to
publication history and chapter drafts.

### Find a book across pages

In [Works](../../../../docs/products/creation/studio.md#find-a-book-in-works), typing a title
or choosing an opening status starts at the beginning of the admitted inventory. The first
[search group](work-search.ts) follows up to five pages, reusing the opening page when possible.
A settled filter with no matches checks up to four more groups and stops on the first matching
page, an interruption or exhaustion. Stop or resume at the last admitted point. The search yields
between reads while hidden or offline. Each page admits up to 20 summaries, with a 20-second
deadline per additional read. Editing the filter in the first group stays local. Editing it later
returns to the beginning. Search sends no query text and requests no book bodies.

[Search results](work-search-view.tsx) show up to 12 matches at a time. The range counts
visible books traversed, including nonmatches. It can shift after catalogue changes.
**Search more books** replaces the group from the next raw cursor. **Previous books** rereads
a group from one of eight recent addresses. Incomplete coverage carries forward. A temporary
failure retains confirmed matches and retries the interrupted page. A stale cursor or
repeated page boundary stops the search and offers a fresh start. A changed home, denied
access or changed viewer removes results. Session replacement, including another session
for the same account, retires the visit and fences late replies.

Opening a matched title, chapter list or manuscript overview carries the selected row's
native cursor. The tab remembers one selection, filter and group addresses in memory,
keyed to the session source and generation. The **Works** link supplies the catalogue
anchor. Browser Back can also identify the original history entry. Both require a fresh
admitted inventory with the same viewer and home before the group can reopen. If the book
no longer matches, focus stays with the result summary. A reload or another tab can reopen
the linked page without the search.

Book selection carries the native catalogue ID and viewer comparison operands, with an optional
Works cursor. A manuscript link can also specify a document, occurrence and outline revision. The BFF derives the acting
account from the session; URL account/epoch values provide no authority. Owner get resolves the actual home. The
existing organizer opens the admitted exact structure head and current publication, then confirms the owner
metadata before exposing the workspace. Publication review keeps its selected manifest and uncertain-command
recovery. Neither catalogue IDs nor account IDs establish cross-home completeness or new authoring authority.

### Native inventory titles

The shared owner list/exact-get decoder accepts the generated optional `title` as a string bounded to
512 UTF-16 units. The existing Book link displays that admitted title verbatim, wrapping long unbroken labels;
an absent or blank title uses the localized creation time. Destination catalogue/account/epoch, opaque cursors,
session and coverage binding, creation date and visibility retain their existing behavior. Both native methods
already use the shared decoder, so no adapter change or enrichment request is needed.

## Start a Book from a saved opening

The current account-draft visit offers Start a Book only for its admitted, saved, clean native opening.
The action freezes that Post/thread, empty placements and one idempotency key. An uncertain command retries those
same operands; a successful create or existing-catalogue conflict switches to exact owner-read recovery without
creating another draft. Document controls remain held during recovery. The exact owner response must match the
Post/thread and account/authn epoch before its existing owner href can open Book Studio. Session generation
replacement, including the same viewer, aborts requests and discards late responses. This creates a private outline;
the Post body, visibility and ordinary article publication lifecycle remain independent.

Before the Book has a publication and while the opening remains a draft, the writer can use Subject search on
that same opening and save the chosen references through its existing conditional revision. The save preserves
the Book and Post identity. A Subject-only save keeps the manuscript and editor history. Studio leaves device
draft recovery focused on manuscript content. Content owns prepublication admission and public discovery.

## Saved account draft picker for Books

An existing Book offers one explicitly opened account-draft picker, sharing the installed own-drafts
list/resume reader and the existing exact Post port. Selection opens the saved discussion opening in the shared
editor; only the organizer's separate chapter placement revises the outline, at Book root or an existing part.
The picker sends the Book's prepared account/authentication epoch on every page and resume, compares the exact
Post/thread/revision, body, media and native metadata, and relies on the Post port's existing owner and digest checks.
It changes neither native permissions nor publication.

One replacing page retains at most 20 metadata rows and one opaque continuation. No list/body is prefetched, no ID
entry is required, and no document body is stored by the picker. The [account list](../threads/own-drafts/README.md)
checks incomplete indexing and skips up to three windows with no eligible opening. Stop cancels
the next check and any pending repair read. Selecting a visible draft does the same. Failed
pages retry their exact cursor. Replacement, close, stale/denied selection, session replacement (including the same
account) and departure retire former rows and abort or fence late results. Dirty, invalid, pending or uploading
editor work and unresolved commands hold selection. The shared controller opens only after its existing clean-editor
guard. Admission retains just the selected candidate identity, the Book opening and currently attached document
identities; picker-enabled Book document summaries drop former unplaced selections and removed attachments.

## Book manuscript import

An author with the explicit `studio_book_import` account grant opens **Import Book chapters** on a private Hosted
Book draft. One EPUB proposes new root chapters in reading order. Ordered Markdown chapter files each propose one
root chapter. An explicit Markdown title takes priority. If the first heading contains a spoiler, use the
filename fallback instead of promoting the heading to a chapter title visible in Contents. The heading stays
in the chapter with its original disclosure. The author can include, rename, reorder and read the proposed chapters through the shared Document
reader before writing. The optional Book title and chapter languages are suggestions. Media references appear as
review notices, with available alt text preserved. EPUB chapter previews keep supported footnote references inline
and place the definitions after the chapter text in source order. The preview keeps selected files in the browser.

The preview allows one ZIP-based EPUB of up to 32 MiB and 2,048 entries, at most 64 chapters, and up to 1 MiB per
selected source document. Expanded selected input and canonical draft documents have separate 16 MiB totals.
Each Text snapshot must fit the native 2 MiB body limit. Invalid, unsupported and over-limit input fail before writing.

For an original Book, Studio saves each chapter in that Book's private drafts. For a Book started from
a discussion, it saves a private Post in the discussion's home. The author can recover a saved chapter
even if placement fails. See [chapter sources, placement and recovery](hosted-import-write.md).
Import leaves publication and reuse consent unchanged.

[Preview cases](hosted-import-preview.test.ts) · [Write recovery cases](hosted-import-write.test.ts) ·
[Native import and publication journey](../../tests/native/hosted-book-journey.host.test.ts)

### Preview Markdown with Bun

A host that already has permission to read the text can call
[`previewHostedImport(files, signal?)`](hosted-import-preview.ts) directly. Supply in-memory
`File` objects in reading order. Use synthetic names ending in `.md` or `.markdown` because
the name becomes `source` and can supply the title. No path, account or file picker is required.
The preview neither uploads nor saves anything. [Saving selected chapters](hosted-import-write.md)
remains a separate author action.

Markdown preview runs without React or generated Web messages. After `bun install --frozen-lockfile`,
try two chapters with the same heading from the repository root.

```sh
bun --cwd apps/web - <<'JS'
import { hasDocumentContent } from '@rezics/document';
import { HostedImportError, previewHostedImport } from './src/studio/hosted-import-preview.ts';

const chapters = [
  '---\ntitle: Tide tables\nlang: en\n---\n# Harbour\n\nSee [notes](notes.md).',
  '# Harbour\n\nThe boats returned.',
];
const files = chapters.map((text, i) => new File([text], `chapter-${i + 1}.md`));
try {
  const preview = await previewHostedImport(files);
  for (const { source, title, language, document, notices } of preview.chapters) {
    const blocks = document.doc.content?.map(block => block.type);
    console.log(JSON.stringify({ source, title, language, blocks, hasBody: hasDocumentContent(document), notices }));
  }
} catch (error) {
  if (!(error instanceof HostedImportError)) throw error;
  console.error(error.code);
  process.exitCode = 1;
}
JS
```

The first proposal is **Tide tables** in English with one omitted link. The second is **Harbour**
with no declared language. Use the ordered source labels to distinguish repeated titles.
Each chapter retains its Text snapshot. New previews can assign fresh block IDs.
As in [Studio](hosted-import-entry.tsx), an empty body stays out of the initial selection.

The same `hostedImportLimits` apply. A rejected batch yields no partial chapters.
`HostedImportError.code` distinguishes `unsupported` (including an empty list), `limit`
and `invalid` (including malformed UTF-8). Cancellation propagates the signal's reason.

## Check ownership

Use [the inventory](../../tests/studio-hosted-inventory-view.test.tsx),
[Book start](../../tests/studio-hosted-book-start.test.tsx) and
[account picker](../../tests/studio-hosted-draft-picker.test.tsx) to compare sparse
results, exact title fallback, changed accounts and lost replies. Check
[manuscript ownership](manuscript-contract.md) and [import recovery](hosted-import-write.md)
independently of the inventory.
