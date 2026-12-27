# Can a writer put chapter 14 on the right and keep 13 private?

[Current contract](../../../apps/web/src/studio/manuscript-contract.md#print-a-paper-proof)

**Use Studio for a one-off paper proof when the writer can inspect the resulting pages.**
Exclude chapter 13 from the selection, before counting pages. If chapter 12 grows by a page,
14 can change sides. Cutting a page range out of a full draft could also expose the ending
of 13. That is the disclosure risk in the [Windows manuscript comparison](../reading-and-writing/windows-manuscripts.md).

## What controls a chapter start?

I read public help at desktop and phone widths and inspected the linked source. I did not
run either desktop application or send anything to a printer.

- In [novelWriter’s manuscript settings](https://novelwriter.saga-soft.io/docs/user_interface/formatting.html),
  choose the documents separately from the typesetting. At the chapter level a writer can
  centre the heading and choose any page or an odd page. Font, line height, first-line indent,
  paper and mirrored margins are separate controls. Studio takes the chapter break and a
  readable default for prose. It leaves the placement numbers intact, including gaps.
- The output format can change the meaning of that choice. In novelWriter 2026.3
  ([GPL-3.0-or-later](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/LICENSE.md)),
  the [DOCX writer](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/formats/todocx.py#L1032-L1062)
  emits an odd-page section. The [Qt renderer](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/formats/toqdoc.py#L350-L354)
  applies a single break-before policy to [two flags](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/formats/shared.py#L148-L161).
  That code alone cannot predict a particular printed spread.
- [LibreOffice Writer’s Print Preview](https://help.libreoffice.org/latest/en-US/text/swriter/main0210.html?DbPAR=WRITER)
  lets the reader place the first page on the right in Book Preview. The physical side is
  a separate question from which text belongs in the book. I would keep that tool for
  examining multiple spreads. Studio offers a deliberate extra blank at one chapter.
  [Chrome’s page margin boxes](https://developer.chrome.com/release-notes/131)
  supply the folio. The final PDF or sheets settle whether the printer preserved it.

## Follow a private proof

In the [Studio example](../../../apps/web/src/stories/content/studio/studio-manuscript-export.stories.tsx),
open **Chapter drafts → Export & print**. Add a byline and request 12–14. **Choose chapters**
reads the saved opening and the placed versions in that range. Clear 13. Inspect **Paper proof**.
The opening, *Winter service*, 12, 14 and their source notes remain. The unfinished text, its
part heading and its credit must all disappear. The section picker moves around this proof.
The [export job](../../../apps/web/src/studio/manuscript-export-job.ts) owns admission and
order. **Print proof** checks the reviewed revision again before handing the whole copy to
the browser. Changing the selection returns to the same list.

The [Web layout](../../../apps/web/src/studio/manuscript-proof.tsx) uses indents and keeps
headings with the start of the text. Reflow the screen for reading on a phone. Leave physical
pagination to one print operation so long chapters can continue past the visible area.
That costs a layout of the entire selection. The [proof limits](../../../apps/web/src/studio/manuscript-contract.md#export-cost-and-authority)
apply even when only one chapter is on screen.

## Which words reached the next page?

I selected the same original sample at 1,280 and 390 CSS pixels in local Web Storybook.
At the print request I used headless Chrome 159 on Linux to save the mounted document as
PDF, with CSS paper size, backgrounds on and browser headers off. This exercises Chromium’s
page composition. It cannot establish physical duplex behaviour, Windows font selection or
a phone’s native printing support.

| A5 proof, 20 mm margins | Last words on page 2 | First words on page 3 | Start of chapter 14 |
| --- | --- | --- | --- |
| 12 pt | There were seven. | The second was just a time. | 4 |
| 12 pt, blank before 14 | There were seven. | The second was just a time. | 5 |
| 14 pt, same blank | for each of the missing passengers. | The first was a careful map. | 5 |

I read the numbered pages and the empty fourth page in the adjusted proof. The Chinese
question and the English translation were legible together. The PDF used Noto Serif and a
CJK fallback. Both chapter bodies matched the text download once each after ignoring
whitespace and page numbers. There was no chapter 13. Text extraction missed a problem in
the first dark-theme rendering. A dark margin obscured the black page number. The print
stylesheet now switches the whole page to light paper without a background transition.

## What would change the recommendation?

Suppose the print shop requires chapter 14 on the right in every weekly edition. An editor
adds a paragraph, pushing chapter 12 from two pages to three. The very same blank that
moved chapter 14 from page four to five now puts it on page six. A blank expresses the
writer’s decision about one proof. It cannot guarantee parity across changes. For recurring
editions, keep a layout tool with automatic odd-page sections, mirrored gutters and a
spread preview. Reopen the delivered file in either case.

The selection has a different failure mode. In a separate Studio example, another browser
session exchanges the first two placements after review. The old position one would now
send a different chapter. Studio stopped before requesting a print. On reopening, I had
to select *A ticket for two* at position two. Asking for French in the original order
blocked chapter two until I excluded it. A missing pinned body stopped preparation,
even when another version might exist. Choosing a smaller range enabled a fresh review.
