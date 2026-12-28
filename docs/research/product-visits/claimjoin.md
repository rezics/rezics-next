# How do I add a counterexample without losing my argument?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#resume-an-unfinished-comparison)

I am comparing two reports about whether restored wetlands reduced peak flow by at
least 10%. One gives 11%, the other 12%. I have written a reason for each judgment.
A second working file asks about downstream communities. It questions the same 12%
estimate and cites a gauge where the peak rose 4%. I need the gauge and want to
revisit the disagreement without abandoning the original question.

In the [four-report example](../../../apps/web/src/stories/content/knowledge/research.stories.tsx),
I kept the two supporting readings and opened that second file. The file preview
let me read the dissent. Replacing the comparison then took away the first report,
both judgments and my conclusion. Canceling left me to copy a long address and
recover the second writer’s argument by hand. The useful unit here is a **reading**.
Two locations in one paper can each deserve their own assessment.

## What reference managers preserve

The [JabRef v6 import inspection guide](https://docs.jabref.org/collect/import/importinspectiondialog)
describes a staging table. Rows start selected. Clicking a row displays its preview.
The Keep column controls inclusion. Readers can inspect likely duplicates or deselect
all of them before committing or canceling the import.

I also traced the [MIT-licensed JabRef 5.15 source](https://github.com/JabRef/jabref/blob/v5.15/LICENSE).
Its [view model](https://github.com/JabRef/jabref/blob/v5.15/src/main/java/org/jabref/gui/importer/ImportEntriesViewModel.java#L117-L121)
checks for duplicates in the incoming list and the chosen database. It passes a
[selected subset](https://github.com/JabRef/jabref/blob/v5.15/src/main/java/org/jabref/gui/importer/ImportEntriesViewModel.java#L135-L182)
to an [import handler](https://github.com/JabRef/jabref/blob/v5.15/src/main/java/org/jabref/gui/externalfiles/ImportHandler.java#L406-L425)
that checks again at insertion. The [duplicate decision](https://github.com/JabRef/jabref/blob/v5.15/src/main/java/org/jabref/gui/externalfiles/ImportHandler.java#L201-L258)
can keep both, skip an incoming entry, or remove a stored entry in favor of a
replacement or combined record. I would reuse the separation between inspection and
application. A database-wide merge preference would be a poor way to adjudicate two
opinions about one passage.

[Zotero’s duplicate workflow](https://www.zotero.org/support/duplicate_detection)
groups candidates within a library, lets a reader choose the main record and resolve
individual fields, and keeps tags and collections through a merge. In its
[AGPL-3.0-or-later detector](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/duplicates.js#L1-L23),
Zotero 7.0.15 [checks ISBN and DOI](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/duplicates.js#L194-L253)
and also compares [normalized titles with further checks on identifiers, dates and creators](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/duplicates.js#L276-L396).
These observations come from the public manuals and pinned code. I did not run either
desktop application.

## Decide at the passage

In Research, open **Private working file**, inspect the file’s question, then check
the exact sources. The same document, revision and block point back to the existing
row. Its judgment stays with the local argument. Another passage, the whole paper
and a corrected revision can each be useful separately. For instance, the correction
in this example reports 2% at the same block ID. Collapsing it into the original by
title would hide the reason to change my mind.

Select the downstream reading alone. Start with no imported writing or deliberately
include the file’s reasons and previous assessments. Read the gauge result and decide
how it bears on the current claim. The file’s conclusion stays behind. A new judgment
is required for private drafting. The extra confirmation costs at most four fresh
exact reads. If a reading disappears during confirmation, no subset slips through.
Check the file again and decide which evidence to use. A fresh private working file can carry the combined
comparison. A public citation list requires a separate choice.

**When replacement wins.** If the second file is my own later checkpoint with a
rewritten question and a corrected conclusion, I should save a copy of any work I
still need and replace the comparison. Adding a few readings would leave me with the
wrong question. For a library-wide cleanup of repeated bibliographic records where
collections and citation links need to survive, I would use Zotero’s merge instead.
