# Can Notes replace a writer’s backlink review?

[Current contract](../../capabilities/knowledge/references.md#backlinks-to-a-saved-revision)

**Use Notes to check which arguments still depend on an earlier draft. Keep a live
notebook for discovery by name.** These jobs diverge as soon as an author rewrites a
paragraph. A scene can still mention the page, link to its current version, quote the
old version accurately or rely on a claim that no longer holds. Only the author can
tell which quotation needs to move.

## A public round trip

On 27 December 2026 I followed the automatic-update link on Obsidian’s
[Internal links](https://obsidian.md/help/links) page. It opened a
[specific heading in Settings](https://obsidian.md/help/settings#Automatically+update+internal+links).
I followed the Backlinks link from Settings. At the bottom of that
[public note](https://obsidian.md/help/plugins/backlinks), I counted 15 referring
pages, including Settings. Clicking that entry took me to
[Settings](https://obsidian.md/help/settings) without a heading in the address.
This was the published reader. It illustrates why knowing the source page and
recovering a particular use are separate operations. The private plugin can show
more context.

## What happens at the other end of a link?

I read the following public help pages and inspected the named Logseq source. The
examples describe documented actions and implementation choices. I did not open a
private vault or test a signed-in competitor workspace.

| Starting action | What the writer can recover | Decision for Notes |
| --- | --- | --- |
| Use an [Obsidian internal link](https://help.obsidian.md/links) to a note, heading or block. Open [Backlinks](https://help.obsidian.md/plugins/backlinks) for the destination. | Linked and unlinked mentions are separate. The reader can expand a paragraph, filter mentions or keep a tab tied to one note while moving between others. | Keep the note in place and show the paragraph for a particular use. Counting every occurrence of a name as a citation would make an unreliable list of repairs. |
| Mention a block in Craft. Open [Links To This Page](https://support.craft.do/en/organize-and-find/linking) at the bottom of the linked content. | Open the source document or the exact referring block. Craft distinguishes dragging a block between documents from cutting and pasting it. Its [document guide](https://support.craft.do/en/introduction/documents) describes preserving links during moves in one Space. | Separate the source title from the specific occurrence. A similar sentence in a new block needs a fresh choice. The writer might have deliberately removed the original. |
| Mention a Notion page. Follow the [backlink to the mention](https://www.notion.com/help/guides/creating-links-and-backlinks). | The link follows title changes. [Backlink visibility](https://www.notion.com/help/create-links-and-backlinks) follows page permissions. Readers can also copy an individual block address. | Recheck access on opening and again before saving. Leave the writer’s own label alone. An updated private title might be unsafe to insert into publishable prose. |
| Inspect [Logseq 0.10.9 linked references](https://github.com/logseq/logseq/blob/0.10.9/src/main/frontend/components/reference.cljs) ([AGPL v3](https://github.com/logseq/logseq/blob/0.10.9/LICENSE.md)). | The component groups filtered blocks by source page, considers children and aliases, and has a distinct collapsible unlinked query. | Group exact occurrences by source. Retain role and reference identity across filtering. Fetching every referring tree to build a notebook-wide filter would require a different read contract. |

## Two references in the same scene

Start in **Notes → The lighthouse → The promise and its cost**. Keep an unfinished
ending in the editor. The [outgoing visit](../reading-and-writing/references.md#how-can-a-writer-check-the-right-page-without-leaving-a-draft)
lets the writer choose a note and check what it says. **Link a note** starts with
a live document. To create an incoming reference for this review, the writer uses
**Add reference → Exact revision** in the referring scene, chooses a source
paragraph, applies the reference and saves the scene. The reverse question is which
scenes still depend on *A promise at the lighthouse*, an earlier version of this page.

1. Open **Saved revisions**, open the history and choose **Backlinks** on that
   version. **Find backlinks** reads one owned notebook. A copy might explain where
   a scene came from without containing a single reference to repair.
2. Continue past the first twenty sources. The scene named *Crossing at dusk* on
   the first page follows the sister. The one on the next page follows Mara. Inside
   the latter, **Explains** concerns the signal and **Cites** concerns the departure.
   Use **View context** to read each attached paragraph. Closing it returns to that
   occurrence in the same results.
3. Choose the latest saved version from **Explains**. The signal still has the same
   block ID, although one lamp has become two flashes. Leave that reference where it
   is if the scene explains the earlier signal. Block identity cannot settle meaning.
4. Reopen **Cites**. The original departure paragraph disappeared. Find “last ferry”
   beyond the first six choices. Compare the earlier claim of necessity with Mara’s
   new choice to leave. Confirm a new revision of *Crossing at dusk* only if its
   argument now needs the latter. The source prose remains the writer’s responsibility.
5. Return to the older revision’s results. The signal remains. The departure can now
   be found from the newer revision. Return to the writing field and finish the ending.

The [workspace example](../../../apps/web/src/stories/content/knowledge/backlinks-example.ts)
uses synthetic private data. It interrupts the continuation and loses a save reply.
The former needs a repeat read. The latter needs the same command, since the source
may already have changed. This example exercises the Web caller. It establishes no
production availability, native host behavior or indexing throughput.

## When the recommendation reverses

Suppose a third scene says “A promise at the lighthouse” in plain prose, a fourth
links to the live note, and a fifth pins the old paragraph in another notebook.
The first notebook’s exact results can be empty after the last pinned use moves.
That says nothing about any of those three scenes. A writer planning a rename would
miss work here. Obsidian’s unlinked mentions can surface the first scene, a live
backlink view can cover the second and a separate owned-notebook search can find the
third. For that project, keep the discovery tool.

Conversely, suppose the old wording must remain attributable after the rename. A
list of pages mentioning today’s title alone cannot distinguish the two saved
claims. The [native read](../../../services/kernel/src/content/knowledge-backlinks.ts)
matches the document, revision and digest and checks any target block. The
[editor](../../../apps/web/src/knowledge/reference-repair.tsx) verifies the current
source before changing a single occurrence. That is the part of a manual citation
audit Notes can replace.
