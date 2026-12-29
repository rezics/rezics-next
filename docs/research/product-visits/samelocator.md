# Why does page 10 need two footnotes but only one saved passage?

[Current contract](../../capabilities/catalogue/overview.md#chicago-print-book-notes)

**Let the writer choose the later form on the original passage.** A paper
can cite page 10 in notes 1 and 17. Storing page 10 twice would cost another
slot and give the writer two copies to correct if the printing changes.

## The missing operation

In the [Cite workspace](../../../apps/web/src/features/catalogue/cite/editor.tsx),
**Cite again** opens the same edition for a different location. The editor
rejects the same ID and page, and the [project reader](../../../apps/web/src/features/catalogue/cite/project.ts)
enforces that rule on reopening. In the earlier Web visit, I could copy
a full note, try to add page 10 again, cancel the duplicate and still
see only the full form. Even [reviewed wording](repeatcite.md) for another
page could not unlock a short note at the first position.

A second press of **Copy citation** is poor evidence of a later reference.
The first paste might have failed. The writer might have deleted the first
paragraph or already inserted a full note by hand.

## What counts as an earlier citation?

I read these published instructions and source revisions. I exercised
the separate REZICS workflow below in a browser.

- The [College of the Sequoias Chicago 18 guide](https://www.cos.edu/en-us/LRC/Documents/Chicago%20Style%20Citation%20Guide%2018th%20ed.pdf#page=1)
  pairs a full book note with a shortened reference once the writer has
  given a full citation. The [Cal State Channel Islands guide](https://www.csuci.edu/student-life/writing-center/pdf/citations/wmc-chicago-notesbib-18threv2026.pdf#page=2)
  distinguishes that later use from the immediately preceding note.
  Cite follows the full-first convention for its English print book notes.
  Page equality alone cannot establish adjacency.
- In [Zotero for Word](https://www.zotero.org/support/word_processor_plugin_usage),
  a writer inserts a citation at the cursor and chooses a page in the
  cited item’s options. Zotero can refresh linked citations in the document.
  [Its integration code at d2eb5706](https://github.com/zotero/zotero/blob/d2eb57063907a3dcbaba0f507463989e38339617/chrome/content/zotero/xpcom/integration.js#L1597-L1607)
  (AGPL-3.0-or-later) supplies the citations before and after the insertion
  to the preview. That history belongs to the document.
- The [CSL position rules](https://docs.citationstyles.org/en/stable/specification.html#choose)
  distinguish a previously referenced item from a consecutive reference.
  [citeproc 0.14.3](https://github.com/jgm/citeproc/blob/32ef32e9339e66939750d8dc1ef12cdde979f3f8/citeproc.cabal#L1-L10)
  (BSD-2-Clause) [looks up the item ID](https://github.com/jgm/citeproc/blob/32ef32e9339e66939750d8dc1ef12cdde979f3f8/src/Citeproc/Eval.hs#L1597-L1639)
  and checks group and note positions before comparing locators for
  consecutive citations. Inferring *ibid.* from two copies of the same
  string would lose the fifteen intervening notes.

## Return to the paperback

In the [Web example](../../../apps/web/src/stories/catalogue/cite.stories.tsx)
I checked one synthetic paperback passage. The first note gave the
author, title, translator, publisher, year and page. With a full citation
already in the paper, **Use short note** let me paste
van der Meer, *Borrowed Days*, 10. Switching back recovered the corrected
full title. The downloaded project still contained the original passage
and author. The [guide](../../products/knowledge/cite.md#cite-the-same-page-again)
explains when to use this choice.

Now add a hardback by the same author with the same title and ISBN.
Both page 10 notes would become identical. The full form retained the
2018 and 2019 imprints on desktop and phone. Replacing the paperback
instead required checking the transferred page and the new credit before
a fresh full note became available. The earlier choice does not transfer.

If a coauthor moves note 17 ahead of note 1, replace the short form or
refresh linked citations in a document-aware editor. Cite cannot see the
move. Its choice expires with the checked preview, and no copied text
updates itself.
