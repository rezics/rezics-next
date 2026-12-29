# Which chapters are in the Windows proof?

[Current contract](../../capabilities/creation/editor-source-and-desktop.md#standalone-editor)

An editor wants the last chapter of volume I and the first of volume II, in Chinese and English.
Volume II must open on a right-hand page. Chapter 22 must stay private. **Choose the chapters by
their positions in a saved outline. Check the page sides in the file that will be delivered.**
A three-page PDF can pass a page-count check and still disclose chapter 22.

**Evidence, 2026-12-27 UTC.** I generated the example below in memory and read the linked source.
In a dedicated BrowserOS Neo task I opened three public pages at 2,320 and 390 CSS pixels wide.
[Scrivener](https://www.literatureandlatte.com/scrivener/overview) described compiling to PDF
and offered a Windows view. [Discover Writer](https://www.libreoffice.org/discover/writer/)
redirected to the [suite screenshots](https://www.libreoffice.org/#screenshots), where Writer
linked to the [guide books](https://books.libreoffice.org/).
[novelWriter](https://novelwriter.saga-soft.io/) listed Windows and release 2026.3.
The workflows below come from vendor documentation. No Windows application, native dialog, printed
sheet or exported file was observed. The page sequences are predictions to check.

## Reproduce the boundary

Run this JavaScript locally. Each record represents one chapter in reading order. All have the same
title. Only chapters 20–22 are short enough to make the page test independent of the long chapters.
Each Chinese paragraph and its English counterpart belong to the **same body**. The IDs are visible
test text. The Markdown rendering puts the volume in the heading so it can stand alone.

```js
const chapters = Array.from({length: 40}, (_, i) => {
  const n = i + 1, id = String(n).padStart(2, "0")
  const count = n >= 20 && n <= 22 ? 2 : 256
  const body = Array.from({length: count}, (_, j) => {
    const key = id + "." + String(j + 1).padStart(3, "0")
    return "Z" + key + " 「潮水退了。」\n\nE" + key + " “The tide has gone out.”"
  }).join("\n\n")
  return {volume: n <= 20 ? "I" : "II", id, title: "渡口 / Ferry", body}
})
const tokens = text => text.match(/[ZE]\d{2}\.\d{3}/g) ?? []
const join = rows => rows.map(c => c.body).join("\n\n")
const expected = tokens(join(chapters.slice(19, 21)))
const md = chapters.map(c => "## " + c.volume + " · " + c.title + "\n\n" + c.body).join("\n\n")
const first = md.split("\n").slice(0, 500).join("\n")
const pages = [chapters[19].body, "", chapters[20].body, chapters[21].body]
const crop = list => tokens(list.slice(0, 3).join("\n"))
console.log(tokens(md).length, md.split("\n").length, first.split("\n").at(-2))
console.log(expected, crop(pages), crop(pages.filter(Boolean)))
```

**Measured.** With LF separators and no trailing newline, `md` has 37,991 lines and 654,960 UTF-8
bytes. Its 9,478 pairs contain 18,956 markers. Line 499 starts with `Z01.125`. The matching
`E01.125` starts line 501. The first 500 lines occupy 6,359 UTF-16 units before the final separator.
A reader can mistake the end of this excerpt for a missing translation.

**Simulated crop.** The array represents a separate proof of 20–22, with its own first page on the
right, no cover or running text, and one short chapter per occupied page. Count physical PDF pages
from one, including blanks. Apply the same crop to each page list after pagination.

| Proof | Physical pages in order | Taking pages 1–3 |
| --- | --- | --- |
| Volume II starts on the right | 20, blank, 21, 22 | Exactly the eight markers in `expected` |
| Blank removed | 20, 21, 22 | Twelve markers, including `Z22.001` through `E22.002` |
| Only 20–21 built, blank removed | 20, 21 | Correct bodies, but 21 opens on the left |

This tests reuse of page indices **on the resulting files**. It makes no assumption about whether an
export dialog counts suppressed blanks. The third case also defeats a check based solely on body text.

## Follow the same chapters in each tool

Keep a full project. For the short proof use A4 portrait, 20 mm margins, a 12 pt CJK-capable font,
single spacing and no front or back matter. Record the actual font and any substitution. Verify that
20 fits on page one before comparing parity. Keep volume names with the chapter headings for this run.
Use the long chapters as real neighbours when switching back to the full project.

### Scrivener for Windows

In the Binder, make two volume folders. Give each chapter folder a child text document containing
its pairs. Select folders 20 and 21, then **File → Compile → Current Selection**. Compare the
Contents list with **Include subdocuments** off and on. With folders alone a heading can survive
while both bodies are absent. With descendants included, check the two child rows and their inclusion
boxes. Assign chapter headings and scene text separately in **Assign Section Layouts**. Choose a
chapter layout with a page break and a scene layout that prints the text. Compile to PDF and reopen
it to check the two bodies and the side on which 21 starts. The layout samples cannot establish parity.
[Windows manual 3.1.6, §23.4.1](https://www.literatureandlatte.com/docs/Scrivener_Manual-Win.pdf#page=493) ·
[Section layouts](https://www.literatureandlatte.com/blog/using-section-layouts-to-compile-your-scrivener-project) ·
[Opening the compiled file](https://www.literatureandlatte.com/blog/how-to-compile-your-scrivener-project-for-print-pdf-or-microsoft-word)

For a separate volume II, change the compile group to that single folder. Including the container
can supply its own heading. Treating the group as a complete manuscript restarts automatic counters
at one. Compare the first body marker `Z21.001` before and after the switch. A change in its printed
chapter number alone is consistent with the same source. These switches apply to a subgroup, so do
not infer them from the two-folder selection.

### LibreOffice Writer

Keep a Writer file per chapter. Arrange them in the [master document Navigator](https://help.libreoffice.org/latest/en-US/text/swriter/guide/globaldoc_howtos.html).
A master per volume can reuse the same files. Make a small master for 20–22. Start 20 on the first
page, give 21 a distinct heading style with **Text Flow → Breaks → With page style → Right Page**
and give 22 an ordinary page break. In [Print Preview](https://help.libreoffice.org/latest/en-US/text/swriter/main0210.html?DbPAR=WRITER&System=WIN)
use Book Preview with the first page on the right. Look for a blank left page facing 21.

Use **File → Export As → Export as PDF**. Under [General](https://help.libreoffice.org/latest/en-US/text/shared/01/ref_pdf_export_general.html?DbPAR=WRITER)
export All twice, changing only whether automatic blank pages are included. Reopen both and repeat
the crop above. For delivery, build from 20 and 21 alone. As a control, compare **Pages** with
**Selection** on editable text. Selection can cause fresh pagination.

In [LibreOffice 25.8.3.2](https://github.com/LibreOffice/core/tree/libreoffice-25.8.3.2),
[Writer prepares selected text separately](https://github.com/LibreOffice/core/blob/8ca8d55c161d602844f5428fa4b58097424e324e/sw/source/uibase/uno/unotxdoc.cxx#L2546-L2598)
and [decides which blank pages participate](https://github.com/LibreOffice/core/blob/8ca8d55c161d602844f5428fa4b58097424e324e/sw/source/core/doc/doc.cxx#L698-L731).
The [PDF filter](https://github.com/LibreOffice/core/blob/8ca8d55c161d602844f5428fa4b58097424e324e/filter/source/pdf/pdfexport.cxx#L1083-L1136)
uses the source document for an explicit page range and enumerates renderers. A range cannot recover
the identity of a chapter after the set of pages changes.

### novelWriter

Use two [Novel roots](https://novelwriter.saga-soft.io/docs/usage/organising_project.html) as
independently selectable volumes and one document per chapter. Use [level-two headings](https://novelwriter.saga-soft.io/docs/usage/chapters_and_scenes.html).
Within a single novel a level-one partition can instead supply a visible part title. That heading
alone does not give the part its own root switch.

Open [Manuscript Build](https://novelwriter.saga-soft.io/docs/user_interface/manuscript.html)
with **F5**. In **Selections**, keep both roots on, explicitly include 20 and 21 and exclude all
other documents. Keep body text enabled. Apply and check both chapters in Preview. Turn off root II
and check again. Even an explicit include for 21 loses to the
[root exclusion](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/manuscript/buildsettings.py#L441-L493).
Restore root II and compare the markers before changing layout.

Set the [chapter break](https://novelwriter.saga-soft.io/docs/user_interface/formatting.html)
to Any Page, then Odd Page. Build PDF and DOCX under distinct names for each setting. In
[2026.3](https://github.com/saga-soft/novelWriter/releases/tag/v26.3) the
[labels](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/constants.py#L598-L600)
map to [different flags](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/formats/tokenizer.py#L121-L125).
The [DOCX writer](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/formats/todocx.py#L309-L312)
emits [odd-page sections](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/formats/todocx.py#L1032-L1062).
The [PDF build](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/manuscript/docbuild.py#L194-L200)
tests a [combined flag](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/formats/shared.py#L148-L161)
and sets the [same Qt break](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/formats/toqdoc.py#L350-L354)
for both. If 20 fills only page one, I expect 21 on page two in both PDFs. Inspect `word/document.xml`
for `oddPage` in the DOCX and check actual page sides in both viewers. A section instruction
alone cannot prove how a particular viewer prints it.

## What REZICS can establish today

At `2fc3ea3b74` these are three separate actions.

- **Local Editor → Live Preview.** With the caret at the start of `md`, the
  [source editor](../../../apps/local-editor/src/source-editor.tsx) passes the same document and
  caret to [preview](../../../apps/local-editor/src/manuscript-preview.tsx). This file exceeds
  [both full-preview limits](../../../apps/local-editor/src/markdown-buffer.ts). The 500-line
  bound wins before 64,000 units. **Next excerpt** should reveal `E01.125`.
  [Save As](../../../apps/local-editor/src/local-session.ts) takes the entire source. Reopen
  the copy and compare all bytes. An excerpt edge carries no print or chapter meaning.
- **Studio → original Book → [Export .txt](../../../apps/web/src/studio/manuscript-contract.md#export-a-private-manuscript).**
  Model the two volumes as parts, the chapters as placed saved bodies and the opening as a
  separate paragraph without markers. In the [workspace](../../../apps/web/src/studio/manuscript-workspace.tsx)
  choose 20 through 21 and each chapter's default language. The
  [job](../../../apps/web/src/studio/manuscript-export-job.ts) follows the pinned outline across
  pages, counting occurrences, carrying both parent headings and reading the selected versions.
  A language code requests one exact version per placement. It cannot pair two separate translations.
  **Review text file** should show the opening and both bodies with original numbers. Compare the
  [UTF-8 copy](../../../apps/web/src/studio/manuscript-export-text.ts) with the review, including
  the outline revision and each source note. With 20–21 selected, expect opening, I, 20, II, 21,
  then source notes. Change the outline in a second visit after review. The
  [download action](../../../apps/web/src/studio/manuscript-export.tsx)
  rechecks ownership and revisions and should stop the stale copy. With unchanged inputs it requests
  the prepared download. It cannot confirm the bytes on disk.
- **Studio → [Review publication](../../../apps/web/src/studio/manuscript-workspace.md#opening-visibility-and-publication).**
  For a proposed release of only these two occurrences, [selection](../../../apps/web/src/studio/book-publication-selection.tsx)
  preserves their identities while [review](../../../apps/web/src/studio/publication.tsx)
  assigns positions 1 and 2. Compare against outline positions 20 and 21. Cancel the review.
  A private proof gives no authority to replace an existing public release.

## What would settle the Windows question?

The reviewed paths provide source editing, text export and release review. None binds the approved
occurrences to physical pages in a delivered PDF. For a future proof, keep the ordered placements,
versions, language choices and generated matter together. Resolve them before laying out pages.
Keep the existing bounded walk and explicit continuation for a long outline. Recheck the source
before delivery and require a fresh proof after changes to paper, font or blank-page policy.

On Windows, record the application build, font, paper, viewer and file name for each run. Reopen the
actual file independently. Compare the extracted marker sequence with `expected` exactly, then read
the eight paragraphs against the source, including Chinese punctuation and English quotation marks.
Inspect the blank page, facing spread and the first and last lines for clipping or missing glyphs.
If extraction is unreliable, transcribe the visible markers from each physical page. Hold the file
if any content is missing, repeated, out of order or drawn from 22, even if the page count matches.
If both novelWriter PDFs preserve the odd start, trace where parity is added before relying on the
source prediction. No native PDF fidelity or Windows release readiness follows from this study.
