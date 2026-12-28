# Which shift recorded the open gate?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#cite-a-passage-in-this-notebook)

A writer wants a reader to check a claim about the last ferry. Two notes in the notebook are
called *Shift report*. Even within the north pier report, “The gate was still open” occurs twice.
The morning after an edit, a link to the top of the report still looks credible. The difference
between the two observations matters to the claim.

**Choose an exact passage when the argument depends on what the note said at the time.**
The picker can replace a trip to another note to locate and copy a block ID. It costs a second
read on selection and a separate decision to apply the citation.

## From the sentence to its address

I read the public manuals and Logseq source on 28 December 2026. These are documented actions
and a source reading. I did not use a signed-in competitor workspace.

| Starting point | How the choice works | Consequence for Notes |
| --- | --- | --- |
| [Obsidian internal links](https://obsidian.md/help/links) | After naming the note, type `#^` to get block suggestions. A vault-wide block query has a larger candidate set. A block can also have an author-assigned ID. | Start with one note when the writer knows its location. Let the writer search its full readable text even if only the first six choices are visible. Keep manual IDs for writers who already have an address. |
| [Craft links and backlinks](https://support.craft.do/en/organize-and-find/linking) | An @ mention can find documents and blocks in the Space. Dragging a linked block can preserve its connection. Cutting and pasting it can break that connection. | Identical text in a new block cannot establish that the original is still there. Refuse a failed recheck even if another paragraph matches. |
| [Notion block links](https://www.notion.com/help/create-links-and-backlinks) | At the destination, open the block menu to copy the anchor for a particular part of the page. | A good starting point when already reading the evidence. From an unfinished draft, comparing the alternatives in place avoids a second navigation and a clipboard handoff. |
| [Logseq 0.10.9 search](https://github.com/logseq/logseq/blob/0.10.9/src/main/frontend/handler/editor.cljs#L1666-L1674) and [selection](https://github.com/logseq/logseq/blob/0.10.9/src/main/frontend/handler/editor.cljs#L1951-L1968), [AGPL v3](https://github.com/logseq/logseq/blob/0.10.9/LICENSE.md) | The editor requests 20 matches and excludes the current block and its parents. The selection handler constructs the reference from the chosen UUID. | Use identity for the link and prose for recognition. A list limited to the first matches could miss the relevant shift. Notes also needs the document, revision and digest for a historical claim. |

## Follow the late entry

In the [Choose Passage Web example](../../../apps/web/src/stories/content/knowledge/knowledge-workspace.stories.tsx),
open **References** in *The promise and its cost*. Choose **Add reference**, leave
**Exact revision** selected and choose a note from this notebook. The placement codes distinguish the
reports in the outline. Their openings establish which pier they cover.

1. Open the north pier report. Select **Choose a passage** and search for “gate”. Passage 3 follows
   the pilot's 18:00 signal. Passage 8 follows the 23:10 departure. Filtering must keep those
   original numbers and neighbors. Clearing the search and moving forward reaches the same eighth
   passage. The [public reader](../../../apps/web/src/knowledge/series/passages.tsx) also shows
   neighboring text for repeated choices.
2. Select passage 8. The private read checks the saved destination. Review the returned text,
   use **Attach to this draft** to identify where the writer makes the claim, then apply it.
   The destination block identifies where to check it. The time cue stays in the review.
   An optional label such as “Closing time” belongs to the draft.
3. Save, then read the reference in the notebook and jump to its block. Landing after 23:10
   distinguishes success from a text search that lands at 18:00. For the reverse visit see
   [auditing the scenes that depend on a draft](linkdesk.md).
4. Try replacing it with a passage in the south pier report. The example denies the second read.
   Close the failed selection. Losing access cannot authorize switching to the whole report or
   erasing the previous target.

In the mounted Web example on desktop and phone, the saved reference returned to the second
observation. The first layout repeated the 23:10 line even when it appeared immediately above
the choice. The extra cue helps in the filtered pair and during confirmation. It adds noise in
the uninterrupted report.

The example uses synthetic reports and local replies. The editor reads one selected note, derives
choices in memory and mounts six at a time. Search work grows with the visible text in that revision.
The [private inspector](../../../apps/web/src/knowledge/reference-read.ts) checks access on each
requested read. A successful selection gives no future access guarantee.

## When a different link wins

If the note is a standing instruction to check whether the gate is open **now**, last night's exact
citation can send the next crew to stale information. Use **Link a note** if the same document holds each update.
If all the writer remembers is “gate”, Obsidian's vault-wide block suggestions or Craft's Space
search can find candidates before the writer knows the owning note. This picker starts from a
known notebook and document. It cannot replace that discovery step.
