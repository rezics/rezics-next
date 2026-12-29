# Which call did the other device finish?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

**Use Notes when each device can identify the same saved tasks.** If both
versions change the writing, keep one complete text in view while deciding
what to carry over. A check on “Call Robin” says nothing about “Call Morgan”.

## Where a valid save lost work

A field survey has two tasks called “Call Robin”, one under North bank and
one under South bank. Start from both open with the tag Estuary. Check the
first and add North on a laptop. On a phone, check the second, add South and
pin the memo. Save the phone first.

In the earlier [memo workspace](../../../apps/web/src/knowledge/memo-workspace.tsx),
the laptop save failed as expected. **Keep my draft** let the laptop write
against the latest version. The next save reopened the South task and dropped
the South tag. Reading an older text revision could recover a check, but
the tags belong to the memo across revisions.

## What to borrow from Joplin

[Joplin’s conflict guide](https://joplinapp.org/help/apps/conflict/) lets the
writer inspect a local copy beside the synced note. Its [merge design](https://joplinapp.org/help/dev/spec/conflict_auto_merge/)
uses the last agreed version to identify which side changed a line. Its
[open source comparison](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/lib/services/conflict/diffNotes.ts#L217-L225)
declines ambiguous repeated lines and bounds the work before applying a change.

The survey has a stronger identifier than repeated prose. Each task has a
stable block ID. [Review both changes](../../../apps/web/src/knowledge/memo-conflict.tsx)
shows a possible draft, including checkbox state, tags and pin. The writer
decides whether to apply it, can edit again and still has to save.

## Decisions to check

- **Two calls.** In Notes, choose **Review both changes** after the refused save.
  Check both banks and all three tags. Close the review to leave the first call
  checked only on the laptop. Reopen it, **Apply to draft** and **Save**.
  The list should show both done and the memo should be pinned.
- **New wording.** Let the phone rename the first call to Morgan while the laptop
  checks Robin. Choose one text and its checkboxes. Taking the saved text keeps
  Morgan open and still lets the writer carry over North. The two options
  follow [radio group keyboard behavior](https://www.w3.org/WAI/ARIA/apg/patterns/radio/).
- **Only tags.** Add one label per device. After review, saving the combined
  set should leave one text revision. A removal survives an unchanged label.
  A spelling dispute or more than twelve labels requires a choice of set.
- **A second interruption.** If the phone reopens South before the next save,
  review the new pair. The earlier preview cannot prove South is still done.

The [comparison](../../../apps/web/src/knowledge/memo-reconcile.ts) can use
the only changed text or an identical result. For divergent bodies, restoring
the original checkboxes must reproduce the complete original document on both
sides, including nesting, order, formatting and IDs. It never matches by
title, line number or visible wording. Saved Subject links remain with the
memo. A missing acknowledgement still follows [save recovery](../../products/personal/knowledge.md#recover-your-writing).
A confirmed write followed by later edits has a different starting point.

The four scenarios use [local stories](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx)
with an intervening save at the version check. They establish the Web
interaction on desktop and emulated phone widths. Live device sync and
screen reader speech remain unverified.
