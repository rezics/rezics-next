# From a half-written memo to a previous thought

[Current contract](../../apps/web/src/knowledge/README.md#find-and-resume-a-memo)
· [Find a thought again](../../docs/products/personal/knowledge.md#find-a-thought-again)

A writer remembers the word *pilot* and a discussion label. Did the
writer file the thought under *Seminar* or *Illustrations*? An uncertain
date should cost one extra action to undo. A sentence in the editor
should still be there when the writer finds the answer.

## Entry, results and return

These were public visits in Chromium. Dates are UTC. The Memos demonstration
changes with the sample data. The flomo and Craft visits used public product guides.

| Visit | What the person sees first | What changes after a choice |
| --- | --- | --- |
| [Memos demo](https://demo.usememos.com/) from [Features](https://usememos.com/features), 27 December 2026, guest, 1280 × 900 | Space and timeline navigation, calendar, map, search, a month grid, counted tags and sign-in sit alongside a chronological stream. An entry identifies its author, time and visibility before its body, links, labels and conversation actions. | Search puts focus in an input and offers text or an expression. The word *watchlist* yielded two entries, with the term marked in context and an independently removable condition. |
| Same visit, 28 December, 390 × 844 | A navigation button opens the calendar and tags. The stream has room to show the active conditions above the results. | Adding *movies* left one entry. Adding 1 December 2026 left none. The empty list kept three conditions and a way to reset. Removing only the day returned the entry with both earlier conditions in place. |
| [flomo quick input](https://help.flomoapp.com/basic/quick-input.html), 28 December, 390 × 844, and [search](https://help.flomoapp.com/advance/search.html), 1280 × 900 | A message-like input takes the thought first. A title or destination folder does not stand between the thought and saving. | Search adds criteria such as time and tags from a separate control. A date can narrow the set without changing the recorded dates. The guide describes different control positions on phones and computers. |
| [Craft Quick Entry](https://support.craft.do/en/introduction/quick-entry), 28 December, 1280 × 900 | A short entry panel separates the new item type from where it goes. | The choice can lead to a document, folder or date. A task also exposes scheduling. A writer can reach a known destination without starting in a full document tree. |

In [Memos Home](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/pages/Home.tsx#L23-L68)
the feed composes scope, conditions and page order. The author scope also
determines whether pinned entries affect order. In the
[filter control](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/components/MemoFilters.tsx#L151-L190)
each applied condition has its own removal action. This is a source reading
of an [MIT revision](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE).
The demonstration did not identify its deployed commit. Signed-in creation,
synchronization and private sharing were outside the guest observation.

## Which actions belong before the writing?

On the same populated 390 × 844 Notes page, six mixed links and commands
occupied two lines. The first editable line box started 235 pixels from
the viewport top. Two arrangements used the same records and shell.

- Two destination links and an overflow button brought the editor up to
  191 pixels. Starting a template required opening the overflow first.
- Putting an icon over each short name kept **Your notebooks**, **Research
  table**, **Templates** and **More** in one row. The editor started at
  about 194 pixels. The three extra pixels bought a direct start for a
  recurring report. This is the selected arrangement.

At 1280 × 900 the list stays beside the editor. Keep the destinations on
the left and commands near the writing. Narrowing the view changes the
placement of commands without mounting a second importer. On a phone,
**More** reveals batch tagging, transfer and help as space and access
permit. Closing a dialog returns to its trigger. Escape then folds the
commands. A direct template start is its own page and has a Close link.

## One action on the row has a different consequence

Opening the excerpt can replace the active editor and require a decision.
Choosing a label refines the list. Give each its own keyboard and touch
target. Show two labels, then a count for the rest. Let a reader change
the exact tag without changing text, date range, pin or order. Removing
the only newly applied tag can return to the prior result page. A search
in a specific journal day stays within that day.

This leaves a real difference from Memos. REZICS has one exact label
condition, a text phrase, pin and local capture range. It does not offer
an expression language here. A search can stop before all pages have
been examined. **End of search** and a temporarily empty group therefore
require different messages.

## Reproduce the distinction

1. In [Recent memos](https://storybook.rezics.dev/?path=/story/pages-knowledge-memos--recent),
   type a draft and choose *Seminar* from a result. Add a date range
   with no matching entries. Remove the range. The sentence in the editor
   should be intact. Remove the tag to restore the list.
2. Repeat from page two with *Library*. Remove the tag and check that
   page two returns. Search for *pilot*, add *Seminar* and enable **Pinned**.
   Remove the phrase, change the tag to *Illustrations* and keep the pin.
3. In [Tag finder](https://storybook.rezics.dev/?path=/story/pages-knowledge-memos--tag-finder),
   find *Harbor map*, expand the ten labels and choose *潮汐 🌊*.
   [Without search](https://storybook.rezics.dev/?path=/story/pages-knowledge-memos--without-search)
   shows the labels as metadata. Choosing the excerpt still opens the memo.
4. Check the 320-pixel Traditional Chinese layout. Open help, dismiss it
   and collapse **More**. Open a template directly and then from Notes.
   Both starts lead back to the workspace without a second editor.
