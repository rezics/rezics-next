# Does page 10 still refer to the hardback?

[Current contract](../../products/creation/studio.md#check-a-pasted-citation)

Two printings trade numbers when a writer moves a paragraph. The hardback’s
`[1, p. 10]` should now read `[2, p. 10]`. The pocket edition has just become
number 1, and a sentence citing its page 10 already reads correctly. Changing
every copy of the old marker would introduce a new error.

## What a pasted number can tell you

The [Zotero Word guide](https://www.zotero.org/support/word_processor_plugin_usage)
describes refreshing citations through document fields. Unlinking those fields
ends automatic updates. A marker pasted as text in Studio carries no field
identifying a printing. The surrounding sentence and both bibliographies matter.

In the open-source [citeproc evaluator](https://github.com/jgm/citeproc/blob/0.8.1.3/src/Citeproc/Eval.hs#L160-L195)
([BSD-2-Clause](https://github.com/jgm/citeproc/blob/0.8.1.3/citeproc.cabal)),
numbering follows the ordered item IDs and can change with bibliography sorting.
Cite already [compares two saved orders](../../../apps/web/src/features/catalogue/cite/history.ts).
Ask two separate questions. Where did the same entry and page go? Which entry
now has its number? A proposed page change still needs a reader’s judgment.

## Three matches in two chapters

In the [Studio example](../../../apps/web/src/stories/content/studio/studio-manuscript.stories.tsx),
two private chapters share the title *Crossing times*. I chose both
[Cite files](../../products/knowledge/cite.md#check-pasted-citations-after-revising-a-list)
under **Find in drafts**. The old list placed the hardback’s page 10 twice.
Searching the actual chapters turned up three matches.

- In **Review in order**, I kept the pocket edition’s sentence and changed the
  hardback’s first mention. **Save draft** followed by **Continue review**
  selected the remaining mention by the footbridge.
- Back in the comparison, the two files were still selected. The page 45 marker
  found the route map alone. A separate search for `[1]` found a whole-entry
  citation and an unrelated platform label. Neither needed an automatic edit.

The walkthrough used synthetic project files and an in-memory author on Web
at 1280 and 390 pixels. A separate Traditional Chinese example showed a removed
passage, a retained passage absent from the revised order and a possible change
from page 10 to 11. The [existing search](../../../apps/web/src/studio/manuscript-contract.md#review-in-order)
reads saved chapter text in groups. It cannot establish a complete citation
history. Check the public records in Cite before relying on the new list.
