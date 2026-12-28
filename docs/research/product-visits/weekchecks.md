# How should a weekly journal remember unfinished work?

[Current contract](../../../apps/web/src/knowledge/writing.md#review-a-week)

**Keep a dated account of the work and leave the checkbox on its original day.**
A field observer checks “Meter calibrated”, leaves “Report sent” open and
records a high water mark in the next paragraph. Reading just the two verbs
in a retrospective suggests both jobs happened. Excluding the memo loses the
reading. Copying its controls gives the observer two reports to send.

## What to carry forward

[Day One's multi-entry guide](https://dayoneapp.com/guides/labs/ai-multi-entry-summary/)
separates choosing entries from keeping the resulting entry. A writer can
dismiss the result. Keep that choice in Journal, with an exact preview
of the chosen text and a separate save after editing. The writer supplies
the conclusion. No generated account or persistent link is needed.

[Memos supports checklist syntax](https://usememos.com/docs/usage/writing-markdown#checklists)
and its [bullet journal guide](https://usememos.com/docs/guides/bullet-journal)
keeps related tasks and observations together. An incomplete-task filter
finds whole memos. Its [open source parser](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/markdown/markdown.go#L352-L358)
distinguishes a checklist from the presence of any unchecked item
([MIT](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/LICENSE)).
Neither fact identifies which line remains open. Read each actual item in
the chosen body. A workshop example typed as ordinary text stays an example.

## Two visits to the same bank

In the [Checklists example](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx),
open Journal on December 26, 2026. Choose both North bank surveys, the
workshop memo and the 130 cm reading in **Review week**. The two surveys
have the same title and instructions. On the 25th the count reached Robin.
The next day's account keeps the instructions together.

    Weekend survey · North bank
    1 · Done at review — Count the nests
    1.1 · Still open at review — Send the count to Robin
    2 · Done at review — Return the key

The number ties the open instruction to the completed parent. The date
belongs to the source. The label reports what the reviewer saw, since a
check may have changed after capture. Open the preview in the editor, add
a conclusion and save once. Look for the new note today and the outstanding
task on the 26th.

**Reverse the choice for a working list.** To send the count, open the
original survey and check its child there. A saved account never updates
when the underlying work changes. The [weekly projection](../../../apps/web/src/knowledge/memo-week-text.ts)
spends some of the draft's text budget on status and numbering. The same
trade would be wrong for a checklist backup or a reusable template.

The comparison uses public documentation and pinned source. The example
uses synthetic memos in Web. It does not measure live sync across devices.
