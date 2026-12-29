# Public notebooks

[Knowledge workspaces](README.md#writer-and-reader-experience) ·
[Public reading](../../../apps/web/src/knowledge/public-reading.md) ·
[Reading list or publishing site?](../../research/product-visits/anthology.md)

A writer has published two analyses under different private parents. The second
belongs first in a reading sequence. Open **Publication** on either saved note,
then **Start a public notebook**. This opens a separate tab and leaves the editor
and any later draft in place. Only a known published version supplies this action.

## Choose the reading order

1. Paste another published note link or find one by Subject. A pasted passage has
   to resolve before the whole note can join. Choose two to four distinct documents.
   Use **Check publication** on an existing entry to choose another version.
2. Check the exact links, dates, revision codes and excerpts, especially when titles
   coincide. Move a note up or down. Removing a choice changes only this selection.
   Undo reads that choice again in its former position.
3. **Recheck and review** reads the ordered set anonymously. Inspect the same contents
   that a guest will see. Open an exact reading to check the whole publication.
   **Edit selection** returns to the working order. Copy the link to keep or share it.
   If the clipboard is blocked, select the address manually.

Changing the order or replacing a note leaves the original address intact.
If you try to leave before copying the new link, choose **Stay** to keep editing.
**Leave** discards the working selection. Back opens the original address.
If you copied the address manually, keep it before leaving. The page cannot
confirm a manual copy and will still ask.

## Share a notebook that can change

[Put the reviewed link on a profile](../../../apps/web/src/settings/profile.md#recommend-a-public-notebook)
under a unique label such as *River readings*. Open the recommendation from the
public profile. With every publication available, choose which address to send.

- **Copy latest link** follows the handle and exact label. A new visit checks
  the current recommendation once. To change the selection, review a new order,
  replace the profile link and keep its label. The change cannot interrupt a reading
  already in progress.
- **Copy this version** keeps the exact order open now. Use this in a syllabus
  or when discussing a specific conclusion. Corrections leave the address intact.

Either choice still requires access to each publication. A withdrawal leaves a gap.
Renaming, removing or duplicating the recommendation can break the latest link.
Reusing its exact name makes the replacement available at the same address.
Returning to the tab checks the recommendation again without replacing the
open order. After a handle change, [forwarding](../accounts/identity.md#handles)
lasts thirty days. Copy the latest link again for the new spelling.
Two recommendations with the same label open their own fixed versions from the
profile. A curator has no authority over the underlying publications.
[Why offer two links?](../../research/product-visits/livenotebook.md)

## Check a correction

Open an earlier link and choose **Make a new version**. Use **Check publication**
on the affected row, even in a full notebook. The [comparison](../../../apps/web/src/knowledge/series/replacement.tsx)
reads what guests can open at the selected citation and checks the current
publication separately. If both are readable versions of one note, step through
differences in visible text and order. Open either exact title for a full reading.
Formatting, spoilers, media and footnotes are outside the text comparison.

- **Keep selection** returns to the same position. An unavailable entry stays
  empty. A different publication of the same revision cannot reopen its citation.
- **Choose another published note** lets you review a pasted link or a Subject
  result instead. A passage must resolve and the replacement takes the whole note.
  A document already at another position cannot fill this one.
- **Replace note** checks the pair again. A changed disclosure or failed check
  stops the replacement. Inspect the fresh result or retry. **Undo replacement**
  checks the original address again while its document has no other position.
- **Recheck and review** marks replacements in the working order. Give recipients
  the newly reviewed link. An earlier link still requests the earlier publications.
  See [when to keep a maintained site](../../research/product-visits/republish.md).

## Find text across the selection

Open **Contents** in a shared public notebook. Enter a phrase from one passage
and press Enter or **Search**. This checks the selected publications in order.
For example, *Ana Bell* can appear in the correction under the third note even
when its title also belongs to the first and neither excerpt mentions her.
Use the position, revision code and excerpt to choose a passage. Each note
has its own result pages. [Why keep the order?](../../research/product-visits/seriesfind.md)

The [search](../../../apps/web/src/knowledge/series/find.ts) matches one continuous
run of visible text within a heading, paragraph or code block. It normalizes
Unicode and whitespace and ignores case. Each matching block contributes one
result. Spoilers and inline objects interrupt a phrase. Publication titles,
footnotes, hidden text and referenced sources are outside the search.
An unavailable note keeps its place without a title or results. **Read again**
rechecks the selection. A missing publication cannot be replaced by a newer one.

Opening a result checks the exact publication again and locates the block by
ID. If the passage no longer matches, the reader warns you and leaves it
unselected. **Return to results** (**Results** on the phone toolbar)
checks the order again and restores the selected result when available,
even after a trip to the next note. Browser Back from the opened result
also returns to the search. **Clear search** or Escape in the field
restores Contents. The phrase and result pages stay in this visit only.
Sharing a passage still requires the [usual choice](#read-and-cite-one-note).

## Read and cite one note

Open a shared [notebook](../../../apps/web/src/routes/knowledge/series.tsx) at
`/knowledge/series`. Select a row to read that publication in place. **Next note**
and **Previous note** follow the curator's order. Returning this way during
the same reading restores the passage you left. **Contents** clears those
temporary positions, rechecks the set and returns focus to the entry just read.
Browser Back follows the guest's visit. A fragment such as `#note-2` selects
an existing position in a fixed order. In a named notebook, the position
must also match the exact publication and revision. If it no longer matches,
choose again from the contents.

Use **Find a passage** to jump within the displayed note. Search all visible
passages or narrow the list to headings. Repeated labels show their positions
and nearby text when available. Selecting a row closes the list and focuses
the passage in context. Bookmark the page to keep that place in the notebook.
The page address identifies the order or its profile recommendation. Open **Passage** and its number
to check the excerpt, then choose who needs the order.

- **Copy passage link** sends this note alone. The recipient can read the whole
  published note. If the standalone reader opens at the title, choose **Go to
  cited block**. See [the two gauge readings](../../research/product-visits/sitenav.md).
- **Include notebook order** checks each publication again. Review the numbered
  titles and revision codes. **Copy link with notebook** gives anyone with the
  link the complete selection and opens the chosen passage. **This note only**
  cancels the wider choice. Closing the preview resets it too. See
  [continuing the assignment](../../research/product-visits/seriesreader.md).
- If another note cannot be read, retry with **Read again** or share just the
  readable note. If the selected note itself fails, its preview closes and the
  reader can retry that position or move on. A check cannot guarantee later
  availability. Opening a saved link always checks the selected publication.

A passage [fragment](../../../apps/web/src/knowledge/series/address.ts) binds a
position, publication, revision and length-checked block ID. A malformed fragment
or a different publication at that position opens Contents with a notice. If the
selected block is missing from the visible text, the reader can choose another
passage in the admitted note. No text match or nearby block replaces it. The notebook
query still contains only whole citations. A standalone citation carries no
return order, and opening it cannot discover a notebook.

Use **Copy exact citation** to send just this note. The address on Main omits
the order, position and other selections. **Exact citation** opens the
standalone reader for passage links and source inspection. If copying fails,
focus the address field to select it.

Follow a numbered reference to see whether it cites the whole document or
one passage. **Read again** on an unavailable reference rechecks the note
you are reading. The new public disclosure determines whether that reference
has a destination. It cannot replace a missing entry in the notebook.

While arranging notes, titles still open separate tabs. During review, read
in place and use **Contents** to return to the revised order. The preview
position stays in this tab because the original address may describe a
different order. Use the reviewed link to send the new notebook.

A guest can make a new version of a set. A changed order has a different address.
Closing the tab loses changes that have no saved link. There is no claim that
the curator wrote every note or that a publisher endorsed the order.

## What can leave the editor

The [start link](../../../apps/web/src/knowledge/series/address.ts) carries only the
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
Retry in the [reading view](../../../apps/web/src/knowledge/series/reading.tsx)
checks just that entry. Continue to the adjacent position or return to the
contents, where retry reads the set again. To share a repaired set, explicitly
remove or replace the failed selection and review again. A prior link still
identifies its original set. Only the publisher can withdraw a note through
the existing publication controls. Already delivered text cannot be recalled.

## Bounds and acceptance

The first transition between notes used to require finding the contents tab
and opening another tab. Next now needs one exact read regardless of position.
This [workspace](../../../apps/web/src/knowledge/series/workspace.tsx) uses Research's
public link admission, Subject lookup and four-source ceiling. A fifth note needs
another set. Inputs are at most 4,096 characters per pasted address and 6,400
for the encoded set query. Reordering and removal use local state. Opening,
adding, undoing, reviewing, returning to the tab or retrying checks at most
four notes in order in the contents, each via one native document read.
Each contents pass processes one full body (up to 2 MiB) at a time. Each row
retains a summary with at most 72 code points of visible text. Reading a note,
changing position or returning to the reading tab costs one anonymous read of
the selected citation. Only that body is retained. The reader uses the public
reference manifest and public media selection. Subject browsing keeps its own
page and continuation.

The first phrase outside a Contents excerpt used to require opening each
candidate note. Submitting one line of up to 256 UTF-16 units now makes one
fresh Contents pass. Typing adds no reads. For each selected citation,
[readNote](../../../apps/web/src/knowledge/series/publications.ts) takes the
optional phrase and one-based result page. It retains at most five block
IDs, excerpts and short context labels for that note. The [result list](../../../apps/web/src/knowledge/series/results.tsx)
shows how many blocks matched, or how much of the selection was readable.
Turning one note's page reads just that publication. Returning uses the same
Contents pass to rebuild the requested windows. No index, cross-note body
cache or additional return pass is needed. With a bounded phrase, work is
linear in the text checked. Temporary space is bounded by one public body.
The existing four-note limit matters here. A large published library would
need its own permission-aware search operation.

Previously a guest had to open a separate reader to locate a passage. Opening
the [passage list](../../../apps/web/src/knowledge/series/passages.tsx), resolving
a bookmark or preparing a passage link scans the selected rendered body and
its admitted block IDs. Each costs linear work and space within that one body.
Only visible, citable headings, paragraphs and code blocks participate. Search
checks the complete list per edit, up to 128 input characters. Eight rows render
per page. Jumping within the same note adds no document reads. The fragment is
bounded at 1,120 characters. No search term or excerpt enters it.

To prepare a passage link with the order, pass the validated public requests,
zero-based index, displayed publication, visible block ID and a visit lifetime
check to [reviewNotebookPassage](../../../apps/web/src/knowledge/series/publications.ts).
It checks two to four addresses sequentially, the displayed publication last.
It keeps one temporary body at a time alongside the open note and retains only
summaries for review. A changed disclosure closes review and reloads that note
once. Copying requires the reader's choice after review. Moving between notes
keeps at most four block IDs in memory. No other position travels in the link.

Replacing the second note previously required removing it, adding another
and moving it back into place. The [pair check](../../../apps/web/src/knowledge/series/publications.ts)
reads two public bodies sequentially per comparison, tab return or confirmation.
It holds at most two bodies for that comparison and indexes visible text by block
in linear time and space. Only summaries, disclosure identities and visible
differences survive until the next check or exit. Returning to the order checks
up to four entries again. Undo keeps addresses alone. No cost grows with the
number of private siblings. See
[publication and reference costs](README.md#launch-operation-bounds).

In the [mounted examples](../../../apps/web/src/stories/content/knowledge/public-notebook.stories.tsx),
reverse the two same-title notes. Verify the order in the link. Withdraw one
between selection and review, then compare a temporary interruption with an
unavailable citation. Neither failed read should offer a new sharing link.
Open the second position directly and compare its copied citation with the
one reached through the first note. In **Replaced publication** verify that
the same revision under another publication supplies neither text nor a link.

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
