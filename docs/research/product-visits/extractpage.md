# Should the ferry schedule have its own page?

[Current contract](../../capabilities/knowledge/objects.md#copy-a-saved-passage-to-a-child-page)

**Use a child page for an independent draft of the schedule.** The survey
needs to keep the original observation. Next week's boat times can change
without rewriting it. A reference in the survey can lead to the maintained
page. [Rearranging the survey](pagecraft.md) solves a different problem.
It moves *Timing* with *Crossing* but leaves both in the survey revision.

## What a writer would expect

I read these public help pages on 27 December 2026. The operations below
are the vendors’ instructions. I did not edit a private workspace or observe
how these products recover from network failures.

| Starting point | Operation and result | Decision for Notes |
| --- | --- | --- |
| Craft [pages and cards](https://support.craft.do/en/introduction/documents#understanding-pages) and [grouping](https://support.craft.do/en/introduction/documents#grouping-blocks-into-pages) | Group multiple blocks into a nested page. The parent block can look like a card and opens the nested contents. The guide points to Undo or parent history for a deleted page. | Keep the short route from a passage to the page. Use a separate document identity, placement and history for a maintained schedule. A card style alone cannot provide those. |
| Notion [block actions](https://www.notion.com/help/writing-and-editing-basics#editing-tools) | The block handle opens **Turn into**. A page is one possible destination type. **Copy link to block** keeps an address to the existing block. | Put the action within reach while reading the passage. Turning only the second heading into a page would leave the following paragraphs and subheading behind in this storage model. |
| Obsidian [Note composer](https://obsidian.md/help/Plugins/Note%2Bcomposer#Extract%20note) | Select text in Editing view. In the destination picker Enter appends, Shift+Enter prepends and Ctrl/Cmd+Enter creates a new note. The default replaces the selection with a link. An embed or no replacement can be configured. | A selection defines exact text. Use a distinct create command and a separately reviewed live reference. A wrong key should never modify an existing schedule. |

A filename collision is consequential. In the [MIT-licensed Note Refactor
plugin](https://github.com/lynchjames/note-refactor-obsidian/blob/7505c0a1e8aca24a8a0390a1b93770744206ff60/LICENSE)
I inspected the [first-line extraction command](https://github.com/lynchjames/note-refactor-obsidian/blob/7505c0a1e8aca24a8a0390a1b93770744206ff60/src/main.ts#L123-L183),
[existing file branch](https://github.com/lynchjames/note-refactor-obsidian/blob/7505c0a1e8aca24a8a0390a1b93770744206ff60/src/obsidian-file.ts#L41-L74)
and [editor replacements](https://github.com/lynchjames/note-refactor-obsidian/blob/7505c0a1e8aca24a8a0390a1b93770744206ff60/src/doc.ts#L19-L43).
This community plugin can append to an existing path. Its code is separate
from Obsidian's core plugin. Borrow the editable first line. Two independent
reports can have the same name and neither authorizes an append.

## A local survey

The [Web example](../../../apps/web/src/stories/content/knowledge/knowledge-private.stories.tsx)
uses original illustrative text and an in-memory notebook. The following
decision points apply to both the desktop dialog and phone sheet.

1. Open *River survey*. Place the caret on the bridge sentence. **Copy to
   new page** shows blocks 2–3. Close and try the ferry sentence. Blocks
   4–7 include *Timing* and the first sailing. *Departure* is outside the
   interval. Selecting just *Sundays* instead limits both title suggestion
   and body to that selection. No heading and no selection means there is
   no safe default. Select the intended text.
2. Compare the preview with the original. *Private schedule* contains
   hidden text. Choosing that section must neither reveal nor silently omit
   it. A smaller visible passage can still be copied. Check the parent and
   change the title to *Ferry timetable*. The reviewed page inherits the
   notebook Subject. Creating it leaves other pages in place.
3. If the survey changed, reopen it and choose again. A new grant can stop
   creation even with the same parent. A missing acknowledgement is different.
   Retry the same request. Even if the notebook now contains two pages called
   *Crossing*, open only the one identified by the receipt.
4. Open the returned page to continue writing, or add the live reference to
   the source draft. Preview the marker on the second *Crossing* before saving
   the survey separately. Follow the marker to **Read in this notebook**
   for a fresh private inspection and a way back to the destination.
   The label is authored text. Later edits to the
   schedule do not rewrite the old observation or update the label.

## When this recommendation fails

The bridge team must see the new schedule but may never read a confidential
survey in the same notebook. Even a perfect copy and a reference back to
the exact block cannot provide that audience. A later notebook grant could
expose both. Keep the schedule in a separately governed notebook and review
what may leave the survey first. If both appearances must always show the
same times, maintain one schedule and use an authorized reference. Two
independently editable copies can diverge immediately.
