# Can a writer paste the next book note directly into a paper?

[Current contract](../../capabilities/catalogue/overview.md#chicago-print-book-notes)

**Use Cite for a short paper with checked print editions and an editor that
numbers notes.** Keep the manuscript in a document-aware tool if a coauthor
will move passages without updating the list. A short note can become a
reader’s first encounter with a source.

## What the writer needs at the cursor

A student has a translated paperback open to page 10. In
[Cite](../../products/knowledge/cite.md), the plain export includes the
location alongside the catalogue record. The numbered marker refers to a
separate list. A [Pandoc key](citekeys.md) needs another program to render
the text. For the footnote already open in the student’s editor, the
useful unit is one formatted note body with a verifiable printing.

I read public documentation and inspected the following source revisions.
The clipboard and editing observations below come from a separate local
Web visit. I did not run Zotero desktop or compare every CSL style.

- [Zotero Quick Copy](https://www.zotero.org/support/creating_bibliographies#quick_copy)
  starts with library items and the format chosen in settings. Dragging a
  selection gives a bibliography. Holding Shift gives a citation.
  [QuickCopy.js at d2eb5706](https://github.com/zotero/zotero/blob/d2eb57063907a3dcbaba0f507463989e38339617/chrome/content/zotero/xpcom/quickCopy.js#L274-L301)
  (AGPL-3.0-or-later) previews a citation cluster using item IDs and empty
  surrounding citation lists. It produces both text and HTML. Two clipboard
  representations are useful here. IDs alone would lose the page the
  student just checked.
- [citeproc 0.14.3](https://github.com/jgm/citeproc/blob/32ef32e9339e66939750d8dc1ef12cdde979f3f8/citeproc.cabal#L1-L10)
  (BSD-2-Clause) [tracks earlier use by item ID](https://github.com/jgm/citeproc/blob/32ef32e9339e66939750d8dc1ef12cdde979f3f8/src/Citeproc/Eval.hs#L1597-L1639).
  It can consider intervening notes, groups and changed locators. Cite
  knows the order of up to twelve selected passages but cannot see the
  paragraphs between them. Show the first eligible position and let the
  writer request a full note. Inferring adjacency would be unsafe.

## What counts as a usable note

[Chicago’s public guide](https://www.chicagomanualofstyle.org/tools_citationguide.html)
distinguishes numbered notes from author-date citations. The detailed book
examples required a login during this visit. I used the published
[College of the Sequoias Chicago 18 guide](https://www.cos.edu/en-us/LRC/Documents/Chicago%20Style%20Citation%20Guide%2018th%20ed.pdf#page=1)
for print book and short note order on page 1, author with editor or
translator on page 2, and two authors on page 3. The
[Cal State Channel Islands writing guide](https://www.csuci.edu/student-life/writing-center/pdf/citations/wmc-chicago-notesbib-18threv2026.pdf#page=2)
shows the title in italics and recommends shortened citations after a
full one. The library’s indexed [inclusive number examples](https://libguides.csuci.edu/citations/chicagoNB)
give the earlier Chicago convention used here for page ranges. I could
read that excerpt only in search results.

Use an editable title. A catalogue label may include binding or translation
details that never appeared on the title page. Suggest the main title
without an opening English article for a repeat. The writer can choose
clearer words. A display name cannot reliably supply a surname. Ask for the
short name in that case. Missing author data alone cannot establish that
the editor was the only person responsible for a book.

## Follow a second printing through revision

In the [synthetic Web case](../../../apps/web/src/stories/catalogue/cite.stories.tsx)
a hardback and paperback share an ISBN. The reader has supplied Rin
Hayashi as author of the paperback. At the first passage, remove the
catalogue qualifier from the title and paste the result into a footnote.

> Rin Hayashi, *The Atlas of Borrowed Days*, trans. Mara Chen (Lantern Quay Press, 2019), 10.

The hardback record credits a translator and lacks an author. Check the
title page before adding a name. Until then the later paperback passage
can read as follows.

> Hayashi, *Atlas of Borrowed Days*, 45–46.

I changed the second paperback passage to a chapter. Cite withheld the
note. After I corrected the range to pages 125–127 and moved that passage
first, it showed the full 2019 credit and 125–27. Then I added the same
author to the hardback and returned to its 2018 note. Both short forms
would look alike. The publication years now matter even for repeats. Check the
[revised project](citehistory.md) against the manuscript and replace the
pasted notes. The project remembers reader authors and locations. The
writer’s temporary title choices stay out of it.

## When to keep the library integration

Suppose a coauthor deletes the original paragraph in Word. The project
still shows the first full note, but the manuscript starts with a surname
and a short title. [Zotero’s Word integration](https://www.zotero.org/support/word_processor_plugin_usage)
can refresh linked citations and the bibliography against that document.
Use it for this case. Also prefer a complete library record for a revised
edition requiring an edition statement or two printings with identical
credits and imprint. A public entry ID distinguishes those records inside
Cite. It cannot make the resulting printed notes distinguishable.
