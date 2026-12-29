# Who gets the brass key?

[Current contract](../../capabilities/knowledge/outline.md#find-text-in-saved-pages)

The winter porter, the summer supervisor and the museum store all have
instructions for the same key. Two notebooks are called *Night watch*.
They were created on the same day. Both instructions live on pages
called *Shift report*. The writer remembers two words from the body.

## Choose where to look

- In [Notion workspace search](https://www.notion.com/help/search#refine-your-search-results),
  **Title only** would miss both reports. The location filter includes
  subpages. Borrow that distinction for the choice between a known title
  and an instruction hidden inside a branch.
- [Obsidian Search](https://help.obsidian.md/plugins/search) offers the
  surrounding words and groups matches under files. Reading *crossing
  supervisor* tells this writer more than another title. Keep a short
  excerpt visible before opening a private page.
- [Joplin search](https://joplinapp.org/help/apps/search/) separates a
  body query from a notebook restriction. Its [3.3.13 search engine](https://github.com/laurent22/joplin/blob/v3.3.13/packages/lib/services/search/SearchEngine.ts#L126-L153)
  builds a local search representation with title, body and parent. We
  inspected the [source](https://github.com/laurent22/joplin/blob/v3.3.13/LICENSE)
  and the public guides. We did not use a private workspace or transfer
  code. In REZICS a later read can withdraw a page or a whole notebook.
  Keep the list and the search on their existing authorized reads.

## Follow the instruction

1. Open Notes → Your notebooks. Choose **Find text**, type `brass key`
   and submit. The first notebook is a long archive. An empty group still
   offers **Continue search**. Skip the rest of the archive only if the
   missing pages cannot matter. The partial coverage stays visible.
2. Pass the winter report. Check the words beside the match in the second
   *Night watch* and the notebook reference. Open the summer report in
   this tab. Only the original saved version may select the text.
3. Change the instruction to *spare key* and save. Choose **Return to
   results**. The selected group is now empty. Continue past an empty
   directory page to reach the museum. A subject filter including only
   the port notebooks should exclude that last result.

The [illustrative visit](../../../apps/web/src/stories/content/knowledge/notebook-text.stories.tsx)
uses synthetic account data. Each action bounds its reads and stops at a
group of hits. Pause and retry are useful on a slow connection. Losing
access ends the visit. Returning checks the supplying notebook again.
No search phrase goes in a link or a saved filter.

Choose [one notebook](pagebody.md) when the title or branch is known.
Use its outline to see how pages fit together. A search through a changing
library can miss edits behind the last group. Start again for a fresh
reading. For an exhaustive search of a large stable local archive,
Joplin's maintained index has a different cost profile.
