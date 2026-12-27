# Public notebooks

[Knowledge workspaces](../knowledge-workspaces.md#writer-and-reader-experience) ·
[Public reading](../../apps/web/src/knowledge/public-reading.md)

A writer has published two analyses under different private parents. The second
belongs first in a reading sequence. Open **Publication** on either saved note,
then **Start a public notebook**. This opens a separate tab and leaves the editor
and any later draft in place. Only a known published version supplies this action.

## Choose the reading order

1. Paste another published note link or find one by Subject. A pasted passage has
   to resolve before the whole note can join. Choose two to four distinct documents.
   Remove an earlier choice before choosing another version of the same document.
2. Check the exact links, dates, revision codes and excerpts, especially when titles
   coincide. Move a note up or down. Removing a choice changes only this selection.
   Undo reads that choice again in its former position.
3. **Recheck and review** reads the ordered set anonymously. Inspect the same contents
   that a guest will see. Open an exact reading to check the whole publication.
   **Edit selection** returns to the working order. Copy the link to keep or share it.
   If the clipboard is blocked, select the address manually.

The [reader](../../apps/web/src/routes/knowledge/series.tsx) opens at
`/knowledge/series`. Each title opens in another tab so the order stays in view.
A guest can make a new version of a set. A changed order has a different address.
Closing the tab loses changes that have no saved link. There is no claim that
the curator wrote every note or that a publisher endorsed the order.

## What can leave the editor

The [start link](../../apps/web/src/knowledge/series/address.ts) carries only the
published document, revision and publication IDs. It omits the referrer. A fresh
public reading must match the publication before the selected note appears.
Private notebook IDs, ancestors, outlines, positions, labels, draft contents and
return coordinates are never inputs to the set. No private tree traversal,
publication command, automatic inclusion of linked notes or new access grant
takes place. The release boundary for stored multi-document manifests is unchanged.

A share link contains a count and ordered whole-document citations, including
each publication identity and immutable source digest. No titles, previews or
working copy are encoded. The reader rejects malformed links, repeated documents,
passages and truncated sets before reading. A private edit leaves the selection
alone. Updating publication leaves exact citations subject to the original
publication generation. Withdrawal closes them. A new publication cannot supply
the missing selection, even if its text is identical.

A failed reading hides the entry's title, excerpt and link. Its ordinal comes
only from the shared order. Other readable entries retain their positions.
Retry reads the set again. To share a repaired set, explicitly remove or replace
the failed selection and review again. A prior link still identifies its original
set. Only the note's publisher can withdraw it through the existing publication
controls. Already delivered text cannot be recalled.

## Bounds and acceptance

One note already had a reading link. The second previously required sending a
separate link and explaining the order, or opening Research to compare sources.
This [workspace](../../apps/web/src/knowledge/series/workspace.tsx) uses Research's
public link admission, Subject lookup and four-source ceiling. A fifth note needs
another set. Inputs are at most 4,096 characters per pasted address and 6,400
for the encoded set query. Reordering and removal use local state. Opening,
adding, undoing, reviewing, returning to the tab or retrying checks at most
four notes in order, each via one native document read. Only one full body
(up to 2 MiB) is processed at a time per pass. Each retains a summary with at most
72 code points of visible text. Subject browsing keeps its own page and continuation.
No cost grows with the number of private siblings. See
[publication and reference costs](../knowledge-workspaces.md#launch-operation-bounds).

In the [mounted examples](../../apps/web/src/stories/content/knowledge/public-notebook.stories.tsx),
reverse the two same-title notes. Verify the order in the link. Withdraw one
between selection and review, then compare a temporary interruption with an
unavailable citation. Neither failed read should offer a new sharing link.

## Reference decisions

These are observations from public documentation and source, without signed-in
product walkthroughs.

- [Craft publishing](https://support.craft.do/en/share-and-publish/publish)
  locates link creation and management on the document. Removing the public
  link keeps the workspace copy. Keep the source-level entry and make the
  difference between removal from a sequence and withdrawal explicit. A link
  to citations has no independent hosted page to unpublish.
- [Obsidian Publish](https://help.obsidian.md/publish/publish) separates new,
  modified and published files. The writer can include linked notes and
  inspect the expanded selection. Keep final review. Omit linked expansion
  and folder rules because association alone cannot establish the writer's
  intention to include a note.
- [Quartz v4's ExplicitPublish filter](https://github.com/jackyzha0/quartz/blob/v4/quartz/plugins/filters/explicit.ts)
  checks the publish field on each file. The [Quartz Explorer guide](https://quartz.jzhao.xyz/features/explorer)
  describes folder-derived navigation, including a fallback to local folder names.
  Separate eligibility from navigation. In REZICS an admitted public revision
  establishes eligibility, and the curator alone supplies the order.
