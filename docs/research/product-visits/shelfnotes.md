# Can two observations about one passage survive a trip to Notes?

[Current contract](../../capabilities/library/passage-notebook.md#reading-report)

Use the Library reading report for a private argument assembled from several
editions. Keep the source reader for checking wording. A list of highlights in
book order can put a conclusion before its evidence and collapse two visits to
the same place. A backup can preserve every bookmark while losing the argument.

## What crosses the boundary?

I read the public product instructions and the pinned source below. They describe
the interactions available to a reader. I did not connect a personal library,
run a desktop client or infer export rights from a button.

**Readwise.** In the [action tag guide](https://docs.readwise.io/highlights/guides/action-tags#concatenation),
a reader puts `.c1` on a highlight, then `.c2` on the next contributing highlight.
Import combines them. A new `.c1` starts a new sequence. This can remove an
irrelevant middle paragraph. It cannot express a second independent reading of
the first sentence if the result keeps only the joined wording. In
[Reader’s export instructions](https://docs.readwise.io/reader/docs/faqs/exporting),
the desktop Notebook offers plain text on the clipboard, a Markdown download
and an editable template. Mobile offers copying or sharing the file. A tag view
can span documents. Choosing the scope before exporting is useful. Treating a
private note as an instruction or exporting all highlights alongside it would
make it too easy to move words the reader never selected for this report.

**Zotero.** The [PDF reader and note editor](https://www.zotero.org/support/pdf_reader#adding_annotations_to_notes)
can start an item note from annotations or create a standalone note from
several selected items. A reader can also bring particular annotations into
an open note. A citation and a jump to the source serve different purposes.
**Show on Page** lets the writer check the original. The same guide warns that
rearranging pages outside the reader can disturb the position. For Library, a
chapter title alone is weaker still. A chapter can occur twice in the same
publication, with an identical title and even the same underlying document.

**KOReader.** In the [Markdown exporter at v2025.10](https://github.com/koreader/koreader/blob/v2025.10/plugins/exporter.koplugin/template/md.lua#L36-L59)
([AGPL v3](https://github.com/koreader/koreader/blob/v2025.10/COPYING)),
the template walks annotations in order, inserts a chapter heading on change,
prints page and time and treats the note separately from the selected text.
Optional backlinks encode a local file path and position. This is a useful
separation to preserve. A local path can disclose a directory and fails on
another device. The Library equivalent keeps the publication and occurrence
in a Reader link and the block in the private report beside it.

## Follow a repeated reference

In the [illustrative Library](../../../apps/web/src/kernel/fake/library-passage-directory.ts),
open **Account bookmarks**, choose *The clock* and add it twice. Ask when the
clock stopped in one entry and who could see it in the other. Turn to page two,
choose *La clé*, move it between the questions and leave its comment unchecked.
Preview should show three positions in that order. The first and last destinations
match. Grouping by URL, bookmark or even exact block would lose a question.
Leave either comment out and the corresponding reference must still survive.

Now compare *The last boat* with *Le dernier bateau*. Step forward once on A.
The [observation](readingnotes.md) concerns A4 and B3. Keep them together when
moving the entry, offer its saved wording separately and leave it out by default.
Open the pair again to check the paragraph. Withdraw B during review. A still
has its original route. B needs a visible gap and the reader must see the
revised file before deciding to take it.

Library already owns the session and the exact passage reads. Rechecking the
chosen blocks costs a bounded chapter read per distinct place, including places
off the current directory page. [Notes file review](../../../apps/web/src/knowledge/memo-import.md)
can receive the resulting text as one private memo. Where downloads are
unavailable, **Select full report** offers the same text for a manual copy.
Unlike Reader’s single clipboard action, selection leaves the actual copy to
the user. A long address makes a partial selection easy to miss on a phone,
so select the entire reference section with the observations. The reader must
keep the transfer private and decide whether to save. No document service
needs to resolve another product’s private bookmark.

## When the recommendation changes

Suppose an editor needs to quote the exact four words removed from the second
French printing after the original is withdrawn. The memo still has the
translator’s interpretation and a revision reference. Neither proves the
wording. Use an authorized edition archive and a citation workflow that
preserves the quoted version and page. A report would become sufficient only
if the editor could independently retrieve that authorized version and verify
the cited passage.
