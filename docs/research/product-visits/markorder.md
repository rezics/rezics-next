# Put the last observation first in a reading note

[Current contract](../../../apps/browser-extension/README.md#reading-note)

**Let the writer decide where the evidence belongs.** In a sound journal,
“The bell reached the jetty.” appears at the first ferry, when the nets
come in and after dusk. The last occurrence supports a claim about the
last ferry. The others provide context. An evening recording in a second
article corroborates it.

In Connect I checked the three lines as I read them, then selected the
recording on the next page. In **Reading note** I could move the whole
journal or remove a line. Getting the last line first meant returning to
the list and rebuilding my choices. That also lost the decision to include
only the keeper's annotation. The quote itself could not distinguish
the three events.

## Two ways to gather evidence

[Zotero's PDF reader guide](https://www.zotero.org/support/pdf_reader)
describes dragging an annotation into an open note as you write. It also
describes creating a note from annotations across multiple items. Dragging
lets the writer place a quote directly in an argument. Gathering a batch
saves trips between documents. The quoted material carries a citation and
a link back to its page.

I traced the batch path in Zotero 7.0.15
([AGPL-3.0-or-later](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/item.js#L10-L14)).
The [loader](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/items.js#L674-L695)
requests annotation rows ordered by parent and sort index.
[Attachment lookup](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/item.js#L4171-L4199)
can omit trashed annotations. The [multi-item command](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/zoteroPane.js#L5843-L5881)
collects annotations from attachments and excludes ink before creating
the note. This suggests a useful default for restoring sequence. It
doesn't establish the behavior of every drag or export path.

[Readwise's Markdown guide](https://docs.readwise.io/highlights/docs/exporting-highlights/markdown-csv)
describes exporting a document with its notes or customizing the bulk
format. Its [export overview](https://docs.readwise.io/highlights/docs/exporting-highlights)
explains that later highlights can append to an existing note. That suits
collecting material over time. Here the question is which passage should
lead one particular note. I used public instructions and source code,
without a live account.

## From a reading sequence to an argument

In [Reading note](../../../apps/browser-extension/src/capture/highlight-review.tsx),
each source has its own sequence. Move the highlight at Part 2, Character
639 up twice. It becomes number 1 while the original location remains
visible. Check **Include private note** for that occurrence. **Reading
order** puts 47, 599 and 639 back in sequence for just the journal.
**Undo** returns to 639, 47 and 599, even after moving the entire journal
below the recording. Removing an excerpt cancels that source's undo so
the removed words stay out.

On a narrow panel, **Preview** jumps to the Markdown. At desktop width
compare the output next to the source. The [selection](../../../apps/browser-extension/src/capture/reading-note.ts)
keeps the saved copy, revision and both offsets together. A private note
follows that exact range. The citation and full address belong to the
source. Reordering uses the existing 32 selections in memory. A changed
or missing copy blocks delivery. Moving a line during a pending check
cancels that attempt even if the writer restores the old order.

I pasted the local example into a blank Notes draft, selecting the four
passages in a different order. The preview kept 639, 47, 599 and then
446. The keeper's note and the second article's address each required
a separate choice in Notes. Returning to Highlights in Connect retained
the chosen order and cleared sharing choices.

For a literature review that alternates claims and rebuttals from two
papers, keeping each source together gets in the way. Place individual
quotes directly in an open note as in Zotero, or edit the resulting
draft. Connect keeps one citation per group and cannot interleave
sources within that group.
