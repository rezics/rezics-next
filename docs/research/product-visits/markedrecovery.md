# Which signal did the writer change?

[Current contract](../../../apps/web/src/knowledge/history-recovery.md#keep-unsaved-writing)

**Recover a change inside a stable passage, even when its opening is bold.**
Keep the saved formatting with the document. Let the writer take only the
change away and inspect it in context when they return.

## An omission in an ordinary note

In Notes I saved **Check** in bold at the start of a tide instruction,
then added a torch sentence at the end and a separate lantern reminder.
Draft recovery offered the lantern alone. The whole paragraph had fallen
outside the plain text rule, even though its formatting never changed
between the save and the edit.

Consider a longer instruction with a bold opening and an italic signal.

> **Signal watch.** Check the *signal* twice. Wait for the signal. Wait for the signal.

Change only the last signal to a bell. Looking up “signal” finds an
italic word first. Even a search for the complete last sentence finds
two matches. Replacing the whole paragraph as plain text destroys the
emphasis. A copy of its rich document nodes would carry unchanged
private writing and potentially other attributes into a portable file.

## What existing tools preserve

I read the public help and tagged code below. These observations concern
documented behaviour and implementation, without signed-in competitor visits.

* [Google Docs version history](https://support.google.com/docs/answer/190843?hl=en)
  requires edit permission for earlier versions and offers viewing, restoring
  and copying. A copy helps when an entire earlier layout matters. No saved
  version can return a last sentence that never reached the service.
* [Joplin’s history specification](https://joplinapp.org/help/dev/spec/history/)
  describes text differences for title and body, separate metadata changes
  and reconstruction from an earlier version. The [v3.2.13 model](https://github.com/laurent22/joplin/blob/v3.2.13/packages/lib/models/Revision.ts#L26-L81)
  stores patches and applies them to text. The [user guide](https://joplinapp.org/help/apps/note_history/)
  describes restoring into a separate notebook. [Repository license](https://github.com/laurent22/joplin/blob/v3.2.13/LICENSE)
  is AGPL-3.0-or-later by default. A small difference suits an interruption.
  For an explicit recovery file, we can read its one exact base instead of
  keeping a chain of changes.
* In ProseMirror model 1.25.4, [markup equality](https://github.com/ProseMirror/prosemirror-model/blob/1.25.4/src/node.ts#L118-L133)
  checks type, attributes and marks separately from content.
  [Replacing text](https://github.com/ProseMirror/prosemirror-model/blob/1.25.4/src/node.ts#L377-L389)
  retains the node’s marks ([MIT](https://github.com/ProseMirror/prosemirror-model/blob/1.25.4/LICENSE)).
  That is the useful distinction for Notes. The verified document supplies
  the styling. The person choosing the file supplies the proposed words.

## What travels and what stays

In the [ferry example](../../../apps/web/src/stories/content/knowledge/history-paragraph-fixture.ts),
change the inline code in the heading from `Gate 4` to `Gate 7`, replace
the final “signal” with “bell” and add a lantern reminder. Download the
changes while the draft is open. The file is unencrypted. Keep it private.

The heading supplies just “7” and its coordinates. In the paragraph,
the last “l” and period already match. The [file](../../../apps/web/src/knowledge/draft-file.ts)
therefore carries “bel” with the fourth run and a range inside that run.
The lantern is new writing and travels in full. The bold opening,
italic signal, links, hidden text and other unchanged blocks stay out.
The [review](../../../apps/web/src/knowledge/draft-recovery.tsx) reconstructs
the sentence using the exact admitted base and displays the proposed
result beside the current wording. No file-supplied mark is rendered.

Return to the same note with a clean editor. Suppose a later save now says
“horn” and switches the flag to blue. The competing edit starts unchecked.
Take just the gate and lantern to keep the horn, or select the instruction
to replace the underlined passage with the bell version. Check Preview.
Both choices retain the blue flag. Save separately and verify the new
revision. Reopening the file should offer no duplicate lantern.

These are synthetic Web editor visits with simulated private reads and saves.
The change adds no background storage, command retry or cross-account grant.
An original save must still be readable. The editor limits review to six
changes per page within the existing file and document budgets.

## When to choose a different recovery

Move the italic boundary one word in a later revision. Text search might
still find exactly the same sentence. Its saved styling is now an unreliable
guide to the intended replacement. Keep this row out of automatic placement
and review the rest of the file. A deliberately saved version or a separate
working copy is preferable when the author needs to retain the formatting
change itself, a nested list or an annotated link. This operation only
addresses edits inside one stable text run.
