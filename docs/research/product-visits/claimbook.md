# Can Research replace a source notebook for one disputed claim?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#research-a-claim)

**Use Research when another reader needs to check the same public passages.** Keep Zotero for a
library of attachments and manuscripts with formatted citations. Keep NotebookLM when the job
requires questioning a corpus of uploaded files. The useful overlap is much smaller. Which
passages did I use, which did I send and what would I see if I opened them again?

## Follow the correction

Suppose a library index credits Elin Park with both printings. A second document has a September
imprint and an erratum naming Ana Bell as translator and Park as editor. I need all three entries
for my note. A reviewer needs the index and the erratum. Grouping by title loses a document.
Grouping by revision loses the distinction between the date and the correction. Sending the
whole notebook discloses my unfinished judgment.

| Step | What the other products document | Decision for REZICS |
| --- | --- | --- |
| Collect | Zotero's [reader](https://www.zotero.org/support/pdf_reader) can add selected annotations to an open note or start one from several items. Its [notes](https://www.zotero.org/support/notes) can belong to one item or stand alone. | Enter [Research](../../../apps/web/src/routes/knowledge/research.tsx) directly or from a public note. Keep the exact erratum and add the imprint from the same reading. Each has its own assessment. |
| Check | [NotebookLM chat](https://support.google.com/notebooklm/answer/16179559?hl=en) lets the reader choose sources, inspect a quote and open its context. Saving an answer can retain clickable citations. | Read the passage beside the claim. Follow the title to that exact revision and block. A person judges support, opposition or uncertainty. There is no generated answer. |
| Choose | Google's [notes guide](https://support.google.com/notebooklm/answer/16262519?hl=en) says new notes can themselves become selectable sources. | Keep the comparison intact. In review, clear the imprint in the public list. Private writing can never become a selectable source here. The notebook handoff still includes all three assessments. |
| Take away | Google's [notebook guide](https://support.google.com/notebooklm/answer/16206563?hl=en) describes exporting tables and citations to separate sheets. Changes in the external copy do not flow back and sharing permissions do not follow it. | Send the two-address link or download a Markdown citation list. Each entry carries its own exact link, so the erratum survives being separated from the list. The file contains public metadata. It grants no access. |
| Return | Google's [source guide](https://support.google.com/notebooklm/answer/16215270?hl=en) distinguishes copies from synced inputs. A Drive file can become inaccessible and an existing Studio output can outlive a source change. | Open the set as a guest. Each address gets a fresh public read. A missing correction stays visibly unavailable. No cached quotation, live substitute or inferred retraction fills the gap. |

I read these public help pages without signing in. The NotebookLM help addresses displayed
**Gemini Notebook** headings. The table describes those pages and the resulting design choices.
It makes no claim about a live account, generated answer quality or mobile feature parity.

## Why the locator matters

I traced Zotero [7.0.15](https://github.com/zotero/zotero/tree/7.0.15)
([AGPL-3.0-or-later](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L1-L23)).
These are source observations, independent of the help pages.

1. [Saving an annotation](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/annotations.js#L193-L242)
   resolves a library and key under a saved attachment. Text, comment, page label and position
   are separate fields. [Reader serialization](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/annotations.js#L119-L156)
   also handles group authorship and read-only state. The [highlight fixture](https://github.com/zotero/zotero/blob/7.0.15/test/tests/annotationsTest.js#L135-L162)
   checks the resulting fields. An internal annotation object would make a poor public export.
2. [Building a note](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L1346-L1406)
   groups adjacent annotations by attachment and coalesces citation metadata by overlapping item URIs.
   The [individual annotation](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L1421-L1481)
   still carries the attachment URI, key and position. A parent citation can use the page label as locator.
3. [Opening the annotation](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L486-L527)
   can use that attachment and position directly. Opening a citation page resolves the item and
   looks for a suitable PDF to open by label. Without a locator the library item is the destination.

The transferable idea is to share lookup work while preserving every occurrence. REZICS can check
one current revision once for several passages. Each [public selection](../../../apps/web/src/knowledge/research/evidence.ts)
still pins document, revision, publication, source digest and optional block. The
[citation list](../../../apps/web/src/knowledge/research/citation-list.tsx) projects only the public
fields. A selected text block is the finest locator here. A PDF rectangle or the exact words inside a
paragraph would require a different reader.

## Where the recommendation changes

Consider the [corrected paper example](../../../apps/web/src/stories/content/knowledge/research.stories.tsx).
An estimate changes from 12% to 2% at the same block. A live link alone would erase the basis for the
first judgment. Compare both publications, retain both exact addresses and check again. If the original
is withdrawn tomorrow, the old file can identify what was cited and cannot reproduce the passage.
For an audit requiring an authorized offline copy with a highlighted region, keep that attachment in
Zotero under the applicable rights. A list of links fails that task even if every check passed yesterday.

A fifth necessary selection also changes the decision. Research can split the work across visits but
cannot deliver one five-way comparison. Its [private handoff](../../../apps/web/src/knowledge/research/workspace.tsx)
requires writing access, every source checked and a separate notebook save. Guests can take citations
away. No guest draft, automatic bibliography, external source import or syncing service is implied.
The translation and flooding examples are local Web fixtures, independent of the public documentation.
