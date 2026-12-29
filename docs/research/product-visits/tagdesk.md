# Which harbor did I tag last autumn?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

A volunteer remembers typing “Har” on a phone. The pier observations belong to
`Harbor 港口`, while the tide measurements carry `Harbor 港口/潮位`. Neither
name occurs in the newest twenty memos. A search for the word “harbor” in
their text misses both.

**Use Notes to find and reuse one known label by its beginning.** Open
**Filters**, type the beginning, then choose the full name. Compare the
dated openings before opening either memo. Back in the list, remove just the
tag to resume the previous search. For today's entry, open **Tags** under
the editor and pick the same spelling before saving.

## How does a tag become a destination?

I read the public guides and the pinned Memos source below. I did not use a
vendor account or time a vendor's search.

- **Memos** [extracts hashtags from Markdown](https://usememos.com/docs/usage/tags).
  Its guide even identifies an upgrade where a rendered hashtag and the saved
  index can disagree until the memo is saved again. In the
  [26.11.3 source, MIT](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE),
  [TagTree](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/components/TagTree.tsx#L51-L83)
  builds a hierarchy by splitting names on slashes. A
  [row](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/components/TagTree.tsx#L112-L173)
  separates revealing children from choosing an actual tag. The
  [filter builder](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/hooks/useMemoFilters.ts#L60-L90)
  combines a selected tag with text, pinned status and time. Keep those
  independent choices. A REZICS label is private metadata that survives
  editing a paragraph, so changing Markdown must never retag the memo.
  The tree consumes existing counts. Its rendering code alone says nothing
  about the cost of obtaining them.
- **flomo** documents [nested labels](https://help.flomoapp.com/basic/tag.html)
  and distinguishes removing a label from discarding its notes. Its
  [search guide](https://help.flomoapp.com/advance/search.html) describes
  a quick search on mobile and scope controls on desktop, including tag
  inclusion and exclusion. Keeping a tag beside the date range makes sense
  in Notes. A global rename would affect many private records with separate
  versions. Removing a filter here changes only what the visitor sees.
- **Bear** collects labels in its [sidebar](https://bear.app/faq/about-the-sidebar-in-bear/).
  The [composer](https://bear.app/faq/how-to-use-tag-autocomplete-and-note-autocomplete/)
  offers existing tags after a hash or a keyboard action. Typing narrows the
  choices, and a tap or keyboard selection reuses one. That second entrance
  matters when the writer is already composing. In Notes the editor accepts
  ordinary prose, including hashes. The separate tag field offers a choice
  without transmitting that prose or guessing from it.

**Change the job and the recommendation reverses.** Suppose the volunteer
must review both harbor labels together and exclude training material.
A third memo has `Harbor 港口` and `Training`. Selecting the first label
alone includes that exercise and misses the tide measurements. Prefer
flomo's inclusion and exclusion workflow for repeated exclusions, or a
[Memos View](https://usememos.com/docs/usage/views) for a reusable expression.
A slash in Notes has no inherited meaning. Typing a prefix finds names,
and choosing one applies exactly one label.

## What is the cost of finding an old name?

A label can disappear from the first timeline page on the twenty-first
capture. Even reading twenty more summaries cannot establish that a name
is unique. [Private tag lookup](../../../services/kernel/src/content/memos/tag-page.sql)
starts at the folded prefix in the owner's active index. After each hit
it seeks strictly beyond that key. A million uses of the first
label still consume just one of the eight places. A ninth probe establishes
whether another page exists. There is no usage total or catalog to maintain.
The most recent active capture supplies display case. Retiring that capture
may change the displayed spelling. A continuation uses the previous folded
key even if its last memo has gone. Restart to see changes behind it.

In the [local Web story](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx)
**Tag Finder**, eight earlier names fill the first page for “Har”. The
second read fails once. Retry and choose the mixed-script tag to reach
surveys 841 and 748. The [ordinary search](memofind.md) still owns filtering,
text budgets and return. “Harbor retired” occurs only in Trash. Try
`ＨＡＲＢＯＲ 港` during capture, select the label and type it again with
different spacing. Only one copy can be saved. These are synthetic examples.
They demonstrate the interaction and leave database latency unmeasured.
