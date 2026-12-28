# Which shift belongs in Monday’s note?

[Current contract](../../../apps/web/src/knowledge/writing.md#review-a-week)

**Let the writer choose paragraphs inside each dated entry before opening
a draft.** I want the south crew’s overnight count and the north crew’s
tide reading. Both shifts say “High tide at 17:20.” A phone call beside
each reading should stay out. Searching for the sentence cannot tell
which observation I mean. Selecting whole shifts leaves both calls in
the new draft until I find and delete them.

## What the source can tell us

[Obsidian’s block links](https://obsidian.md/help/links) can address a
paragraph. Lists and quotes can be addressed as structured blocks, with
the identifier on a separate line. Its [embed guide](https://obsidian.md/help/embeds)
shows how to reuse a whole list by reference. A single paragraph is a
useful choice for prose. A continuation inside a checklist needs the
rest of the list to make sense.

The [Memos bullet journal guide](https://usememos.com/docs/guides/bullet-journal)
puts related observations and actions together. Separate memos also
make sense for items reviewed independently. In the
[Memos Markdown parser](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/markdown/markdown.go#L352-L358)
([MIT](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/LICENSE)),
finding a task checkbox and finding an unchecked task set different flags.
Those flags cannot tell which child of a completed item is still open.
Use the [reviewed task tree](weekchecks.md) for that.

These are observations from public guides and source. The following
choice concerns the private Journal in REZICS.

## A review that survives a correction

Choose the week ending Sunday, then ten memos. The existing seven-day
search finds candidates. Preview reads the chosen versions in capture
order. Expand **Choose passages**. The entry number, date and selection
count sit beside the first retained line. Open the entry to see even
the paragraphs left out of the copy. Tap the paragraph on a phone or
use Space on a keyboard. Clear a long weather log and keep two readings
from different pages. Leave the
crew checklist together. The dated draft records the checked parent and
open child as text, with no invented completion date.

Suppose I move the phone call into the second paragraph on another
device and correct the tide to 17:25. Reusing the old position would
now copy the call. Verify the versions again
before insertion. When the shortened memo changes, leave its choices
empty until the writer checks the new text. Keep the other nine choices.
A concealed entry must be removed in full. A failed read can be retried.

**Open in editor** takes the approved copy into an unsaved private memo.
The writer can add Monday’s plan and decide whether to save. The reads
do not form a transaction. A correction after verification cannot update
a draft that has already been copied.

## What reached the editor

In the [local Web story](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx)
with a synthetic account, I could only remove a whole memo in the original
weekly preview. With the passage picker, clearing the south shift and
cancelling returned to two of four passages. The north correction blocked
opening the editor until I reviewed it. At desktop and emulated phone
widths, the resulting editor text matched the preview. I could append
Monday’s plan without saving. A separate 1,002-paragraph entry fit after
keeping one passage. Losing read access ended that private visit.

## When a reference would win

If the south shift instead owns a standing safety checklist and Monday’s
brief must always display its latest state, embedding the list by reference
would be preferable. A dated copy could show an obsolete instruction.
Use the original memo for ongoing work. If one checklist child is private,
omit that entire list here. This review cannot safely split it.
