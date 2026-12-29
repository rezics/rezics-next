# Can two saved paragraphs replace a highlight notebook?

[Current contract](../../../apps/web/src/library/continue/parallel-reading.md)

**Use Library to check wording in two accessible books. Keep a highlight notebook for
collecting and exporting annotations.** A reader sees two bookmarks named *The key* in
books with the same title. One chapter says a locksmith left a key under the bottom
step. The other says Mara found one under the third step. A title match cannot settle
whether those are the same key. Put both paragraphs in view and let the reader check
the surrounding chapters.

## What the reference products do

The following are observations from public documentation and versioned source. The
examples above and below use the REZICS fixture. No signed-in Readwise session or
KOReader device was used.

| Operation | Readwise Reader | KOReader |
| --- | --- | --- |
| Capture | [Highlights, Tags, and Notes](https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes) describes moving paragraph focus with the keyboard, highlighting with H and adding a tag or note. Automatic highlighting on selection can be turned off. | [Highlight modes](https://koreader.rocks/user_guide/#L2-howtohighlight) starts a selection with a long press and extends it to the last word. In a reflowable book the selection can cross a page boundary. A folded page corner is a separate bookmark. |
| Review | In [the tagged highlights guide](https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes#how-do-i-find-my-tagged-highlights), **Manage Tags → Highlights** opens a tag notebook. Web shows parent documents in the contents and details for the focused item. Mobile groups highlights under their documents in **Browse → Highlight Tags**. | [Editing highlights](https://koreader.rocks/user_guide/#L2-editinghighlight) describes filtering Bookmarks and editing a highlight’s displayed text independently of the book. A note can appear alongside it. |
| Check the source | The mobile annotation bar has a document action to jump to the original location. The guide also describes extension highlights that remain in Notebook when Reader cannot confidently place them on the parsed article. | In [KOReader v2025.10](https://github.com/koreader/koreader/blob/v2025.10/COPYING) (AGPL v3), [selecting a bookmark](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerbookmark.lua#L740-L762) passes the saved page and starting position to [the page or XPointer jump](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerbookmark.lua#L489-L499). Holding the item opens details. |
| Take it away | [Notebook export](https://docs.readwise.io/reader/docs/faqs/exporting) copies one document’s highlights and notes as text or downloads Markdown. Mobile offers sharing. Readwise Highlights also feeds connected note apps. | [Export Highlights](https://koreader.rocks/user_guide/#L2-exportinghighlights) offers files and services. The [v2025.10 exporter](https://github.com/koreader/koreader/blob/v2025.10/plugins/exporter.koplugin/main.lua#L164-L202) distinguishes the open document, history and selected files. An edited quotation can travel in place of the original wording. |

The illustrated examples reveal a difference in scope. Readwise’s mobile example groups
four *brainfood* highlights under their sources. Its desktop *fun-fact* notebook offers
a download for the displayed tag across documents. KOReader’s Bookmarks filter shows
six highlights, seven notes and no page bookmarks, with a separate filter for style.
Those are counts in the published examples. They do not measure use.

KOReader’s [save operation](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerhighlight.lua#L2202-L2238)
stores two endpoints, text, note, style and chapter together. This explains how the
displayed wording and the source position can remain distinct. Readwise also has a
separate [Mastery editor](https://docs.readwise.io/highlights/guides/mastery) for a
question with a supplied answer or a fill-in-the-blank prompt. Our comparison needs
neither an editable answer nor a copied quotation.

## Where a reader can switch

**Capture a location.** In [Reader](../../../apps/web/src/books/reader/progress.md#passage-bookmarks),
name the visible block under Tools → Account bookmarks. That private address can survive
a newer release. Arbitrary text ranges, typed corrections and imported web highlights
require different inputs. A device quotation does not enter the account directory.

**Compare across books.** Enter `/library/continue?section=bookmarks`. From *The clock*
in *Low Water*, choose Compare, turn the page and inspect both *The key* entries. Choose
*The last boat*. Now replace A with *The locksmith*. On desktop the chapters and passages
sit side by side. On a phone read them in sequence or swap the order. The [mounted story
fixture](../../../apps/web/src/kernel/fake/library-passage-directory.ts) supplies seven
publications, with the two matching names beyond the first four. This exercises choosing
two known passages. Someone looking for every mention of a key across the library would
still need a way to find and group them.

**Verify and return.** Use either source action to read the exact chapter in context.
Back restores the page and checks both keys. If the second bookmark disappeared, the first
can still be read. An access refusal for the account ends both reads. A nearby paragraph,
another translation or a similarly titled chapter cannot supply the missing evidence.
This is highlight review (visit 05). Recall, grading and rescheduling (visit 09) start
from a separate [study card](../../../apps/web/src/library/continue/study.md). Looking up
the text here says nothing about whether the reader remembered it.

**Export a reference.** The [Passage Notebook](../../capabilities/library/passage-notebook.md) carries
private names and frozen addresses for recovery. A [comparison note](readingnotes.md) can keep
the chosen order for this browser only. Neither the pair nor a notebook file gives
anyone the right to read a chapter. A Markdown collection of quotations or a continuously synced notebook would
require a separate decision about copying text.

## A case that changes the recommendation

A translator corrects “third” to “bottom” in KOReader’s highlight list, exports the
edited line and later checks the original page. If preserving both the editorial change
and the original is the job, the Library pair fails even while both books are readable.
A personal observation can describe the change but cannot export an edited line. If the publisher
then withdraws one chapter, the corresponding excerpt is unavailable on the next read.
Keep the translator’s authorized working copy and annotation workflow. Reconsider
replacement when a round trip can preserve the correction, distinguish it from the
source and reopen the permitted original without silently substituting another edition.
