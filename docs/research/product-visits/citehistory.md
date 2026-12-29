# What moved when reference 1 changed?

[Current contract](../../capabilities/catalogue/overview.md#review-saved-projects)

**Use Cite to reconcile a short draft when you have both saved lists.**
Keep the matching bibliographies too. A link in the bibliography identifies
the printing that a project file knows only by ID. If a writer needs to find
and update every occurrence, keep a citation key or a managed field in the
document from the beginning.

## A swap that survives a text comparison

In the [Writer example](../../../apps/web/src/stories/catalogue/cite.stories.tsx),
cite the hardback at page 10, the paperback at page 10 and the hardback again
at page 45. Move the paperback up. These are synthetic records, with IDs ending
in 102 and 103. The first two **In text** markers in list order still read
`[1, p. 10] [2, p. 10]`. Comparing lines misses two changes.

| Start with | Before | After | Decision |
| --- | --- | --- | --- |
| Reference 1 | Hardback, 102 | Paperback, 103 | Recheck every old use of 1 against the earlier list. |
| Hardback, page 10 | `[1, p. 10]` | `[2, p. 10]` | Follow the printing to its new number. |
| Paperback, page 10 | `[2, p. 10]` | `[1, p. 10]` | Check the sentence before changing its marker. |
| Hardback, page 45 | `[1, p. 45]` | `[2, p. 45]` | Even the passage that stayed third needs attention. |

Two successive global replacements would turn both first markers into 1.
Following an entry through the list and asking which entry now occupies its
old number answer different questions. The [Windows example](../reading-and-writing/windows-citation.md)
also shows why a word processor can know more about a citation than either list.

## What other writers can recover

**Zotero RTF Scan.** The [public instructions](https://www.zotero.org/support/rtf_scan)
start with a manuscript containing recognizable references. A writer can add a
title or a first name to distinguish two publications, choose separate input
and output files, resolve uncertain matches in **Verify Cited Items** and
choose a style. A mistaken match can be corrected before producing the new file.

In Zotero commit [05bb142](https://github.com/zotero/zotero/tree/05bb14227d2a85edd805d1e2cab2faa2fdda7c6b)
([AGPLv3](https://github.com/zotero/zotero/blob/05bb14227d2a85edd805d1e2cab2faa2fdda7c6b/COPYING#L7-L9)),
the [parser](https://github.com/zotero/zotero/blob/05bb14227d2a85edd805d1e2cab2faa2fdda7c6b/chrome/content/zotero/modules/rtf.mjs#L365-L416)
keeps start and end offsets for a citation, with pages for the individual
items. The [review step](https://github.com/zotero/zotero/blob/05bb14227d2a85edd805d1e2cab2faa2fdda7c6b/chrome/content/zotero/rtfScan.js#L258-L292)
handles ambiguous candidates. The [writer](https://github.com/zotero/zotero/blob/05bb14227d2a85edd805d1e2cab2faa2fdda7c6b/chrome/content/zotero/modules/rtf.mjs#L556-L613)
pairs an item ID with its page and uses the offsets to retain intervening
text. The document supplied evidence for **where** as well as **what**.
Borrow the explicit review of uncertain matches. A numbered paste supplies
neither those offsets nor a name and year for a library search.

**Pandoc.** The [citation syntax guide](https://pandoc.org/MANUAL.html#citation-syntax)
shows how to put several keys in one citation and associate a prefix, locator
and suffix with an individual key. A style can put the result in a note or
within the sentence. The guide describes heuristics for recognizing locators.
For the same example a writer could retain two different keys and reuse the
hardback key for a second passage. This is an inference about a draft written
that way. Importing bibliographic items after pasting numbers cannot restore
the keys. Cite preserves the location as entered, including a recording time.

## The decision inside Cite

Start at [Compare projects](../../products/knowledge/cite.md#check-pasted-citations-after-revising-a-list)
with a project open or an empty list. Compare two explicitly chosen files.
A malformed replacement invalidates that side and retires the previous report.
The other file and the open bibliography survive. A writer can reverse the
comparison or take a private checklist back to the draft. The report includes
full IDs, both sets of markers and any names supplied by the writer. Return
to the editor for a fresh check before exporting.

A changed revision with the same ID keeps the identity but calls for another
look at the source. A [local byline](bibliography.md) changes all passages
from that book. Neither change necessarily alters a marker. A different
printing at the same number needs both the old and new IDs. Treat the old
passage as removed and the new one as added. A project has no record of the
writer's intent to replace one with the other.

**Try to disprove the match.** Change hardback pages 10 and 45 to pages 35 and
46. There are two ways to pair the pages, even before considering removals.
The [comparison](../../../apps/web/src/features/catalogue/cite/history.ts)
leaves both additions and both removals visible. Keep page 10 instead and the
remaining change from 45 to 46 becomes a suggestion. It could still be a new
quotation. If two collaborators pasted the identical marker from different
lists into one paragraph, even both saved projects cannot assign each use.
Check the physical copies or return to a document with embedded keys. This
case reverses the recommendation to rely on a list comparison.

**Evidence limits.** Public documentation and source inspection, with no
external account, conversion or live word processor. The local example uses
the Web fixture. Project files can predate an export and omit catalogue text.
Equal saved values cannot establish that the displayed details stayed the
same or that the manuscript is current.
