# Two catalogue entries, one ISBN and 31 pages between them

[Current contract](../../products/knowledge/wiki.md#follow-up-on-a-helpful-reply)

**Keep both original records available for inspection.** A number shared
by two entries can be the very detail that needs a correction. When the
reply describes the binding, hiding one entry behind the other removes
the clue that could settle the question.

## Where a duplicate detector helps

[Zotero’s Duplicate Detection guide](https://www.zotero.org/support/duplicate_detection)
describes selecting one item in a library and seeing other possible copies
selected with it. The reader can choose a main record and inspect alternatives
for individual fields before merging. The guide also describes false positives.

In [Zotero 7.0.0’s duplicate finder](https://github.com/zotero/zotero/blob/7.0.0/chrome/content/zotero/xpcom/duplicates.js#L194-L222),
the ISBN pass cleans numbers on book records in the selected library and
groups matches. A [later comparison](https://github.com/zotero/zotero/blob/7.0.0/chrome/content/zotero/xpcom/duplicates.js#L352-L362)
rejects a possible duplicate when both cached ISBNs exist and differ. This is
a reading of the guide and [AGPL-3.0-or-later source](https://github.com/zotero/zotero/blob/7.0.0/chrome/content/zotero/xpcom/duplicates.js#L1-L15).
I did not run Zotero or merge records.

The [International ISBN Agency](https://www.isbn-international.org/content/isbn-assignment)
calls for separate numbers for different formats. An unchanged reprint from
the same publisher can keep its number. A shared ISBN beside two different
bindings deserves a look at the source of each statement. A shared ISBN
beside two different printing dates may be quite ordinary.

## Follow a correction through a long list

In a synthetic Questions discussion the [recorded answer](editionanswer.md)
describes a hardback with a map. Its later edit discusses a paperback. The
[original comparison](printingpair.md) could already hold one edition across
pages. I put the second copy last among 128 linked entries and gave both the
same title and ISBN. Reaching it took 31 Next actions, each requiring another
disclosure check. The two columns repeated the title, and a conflicting ISBN
looked exactly like a missing page count.

Keep the hardback on page 1 and jump to 32. The [reply picker](../../../apps/web/src/threads/reading.md#cite-a-reply-in-a-wiki-proposal)
already has the ordered eligible IDs, so it can request those four previews
directly. The jump saves 30 page reads when the reader knows the position.
With only a title to go on, the reader may still need every page. There is
no title match or speculative catalogue scan.

The literal number stays beside each record. A shared validated number
prompts the reader to inspect both sources. In this example the 2018
hardback lists 352 pages and the 2019 paperback 368. The answer says 356
including the map. Check the imprint and pagination before deciding which
claim to cite. Reversing the comparison changes column order. The starting
entry follows the visit, even in the second column.

Choose **Edit** under one record. If its peer has disappeared, losing the
comparison matters too. Reopen the choices and decide again. If both readings
still agree with the review, the selected editor receives the same exact reply
address. It owns proposal permission. Back leads to the recorded answer.

## When to choose a different tool

Suppose a reader imported a publisher’s hardback twice into a personal
library. The ISBN, format, date and imprint all agree. One record has the
reader’s tags and the other is cited in a manuscript. Zotero’s merge and
citation handling address that problem directly. Choosing a correction
target in a shared discussion would leave the reader with two local records
and no way to reconcile their uses.
