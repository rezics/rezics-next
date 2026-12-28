# Which copy did I cite?

[Current contract](../../../apps/desktop/README.md#save-a-web-export)

The hardback has 352 pages and the paperback has 368. Two drafts both
say `[1, p. 10]`. A writer taking one volume to a reading group needs
to check the printing, the passage and the physical copy separately.

## Start with the printing

[Zotero](https://www.zotero.org/support/kb/exporting) lets writers export
selected items and warns that reimport loses existing document links.
Its [CSL JSON writer](https://github.com/zotero/translators/blob/6538b03fa30878ee48840ffc237e3c39c57bc1cc/CSL%20JSON.js#L154-L168)
can use a citation key as an item ID. A matching number in a manuscript
cannot establish which printing supplied a passage.

Keep the public comparison if the page count influenced the choice.
Save a single CSL-JSON item from the chosen book overview for a citation
manager. To check an old paste, [compare the two saved Cite projects](citehistory.md).
In the local example the report removed the hardback and added the paperback
under the same number. Check page 10 in the book before editing the sentence.
Keep a linked document in its original manager if it must update automatically.

## Find the volume

The [Zotero CSV writer](https://github.com/zotero/translators/blob/6538b03fa30878ee48840ffc237e3c39c57bc1cc/CSV.js#L163-L189)
writes headers and quoted records. A spreadsheet can still reinterpret a
title like `000073`. In the [shelf example](shelfexport.md) three catalogue
entries called *Port of Glass* also need three distinct IDs. Keep the
chosen fields as text. The inventory has no way to distinguish two physical
copies of the same edition.

[Koha’s label batches](https://koha-community.org/manual/latest/en/html/cataloging.html#adding-a-label-batch)
accept item numbers or barcodes and support printing selected labels.
For a single loan, the [copy label](../../../apps/web/src/library/copy-reading-context/copy-label.tsx)
keeps the holding ID. Paste its text back into Copies to look up the
binding under current access. Keep Koha for a sheet of barcodes.

## Cancel, save and check

In an isolated Linux Electron session, the five file requests originally
ended without a chooser. With the [Desktop page rules](../../../apps/desktop/src/export-page.ts),
I cancelled the inventory, retried and saved all six rows in 895 bytes.
The three titles stayed separate. The label reader recovered the blue
binding’s ID and rejected the title alone. The comparison, citation and
project review also arrived byte for byte. A request for a neighbouring
holding or printing on the wrong detail page produced no chooser.

The session used synthetic pages, local writer output and the native
Save dialog. No live library, printer or citation manager was involved.
If a shelf recheck outlasts the click, keep the selection and request a
smaller file. Check the saved contents before leaving the review.
