# Start with this morning’s calls

[Current contract](../../../apps/web/src/knowledge/README.md#saved-views)

Two teams both have a checklist called *Weekend survey*. The North bank
supervisor needs unfinished work for Team A. She wants the same question
tomorrow, including new calls and excluding work the crew has finished.

## Keep the question

The [Memos demo](https://demo.usememos.com/) puts Timeline, Calendar and Search
within easy reach. Its timeline menu changes how the list looks.
[Memos Views](https://usememos.com/docs/usage/views) let a member name a filter
expression and reopen it from navigation. The [view editor](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/pages/MemoViews.tsx)
supports validating a proposed filter before saving. [Notion’s sidebar](https://www.notion.com/help/navigate-with-the-sidebar)
keeps favorites nearby while the reader works.

In Notes, first run the search on real entries. The results are the preview.
Save the visible conditions in words, including a second tag and the sort order.
Keep the same choices on the phone menu and wide sidebar. A saved search
belongs to one account. Its words stay out of the address and browsing history.

## Which Robin did I call?

In [Saved timelines](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx),
open **Morning calls**. Check both tags and the open task filter. Search for
*Robin*. Save the narrower view, move it above *Estuary log* and change its
name to *Robin at dawn*. Open the estuary, then return to the renamed search.
Which tags, phrase and task status came back? Remove just that shortcut.
The two original views and all the memos remain.

The story uses a signed-in example with synthetic responses. It exercises
the same Web navigation on a wide screen and a phone. Saving between devices
requires the [account service](../../../services/kernel/src/content/knowledge-contract.md#private-memo-operations).
