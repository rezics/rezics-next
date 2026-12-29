# Can I check the shift manual before leaving instructions?

[Current contract](../../capabilities/knowledge/access.md#when-a-contributor-leaves)

**Use Resume handover for an interruption within one admitted editor visit.**
If the next shift must see the instructions after you leave, insert them into
the draft, save a revision and check the result. The private collaboration
pilot remains test-only.

## The note looks clean

Two documents in Harbour operations are both called Shift manual. The second
covers the north pier. I typed a reminder for Lia, closed Prepare handover to
read the log instructions and reopened it. My text was there. I returned to
the notebook and opened the same north pier manual. The reminder was gone.

In that earlier Web visit the note itself had no unsaved changes. The panel
owned the only copy of the reminder. Closing the panel and leaving the note
looked equally safe but only the first action kept my work.

## What can I come back to?

I read public help and tagged source. I did not send a message or use a
signed-in workspace.

* [Zulip drafts](https://zulip.com/help/view-and-edit-your-message-drafts)
  gives Escape a clear meaning. Close the composer, then find drafts for
  this conversation first. Enter restores the selected draft. Deletion is
  a separate action. A visible return action is useful even when there is
  only one reminder.
* In [Zulip 10.0](https://github.com/zulip/zulip/blob/10.0/web/src/drafts.ts)
  ([Apache 2.0](https://github.com/zulip/zulip/blob/10.0/LICENSE)),
  the web client records drafts in local storage. Its restore function
  constructs compose arguments for the original stream and topic or
  checks direct message recipients. Keep the connection to the intended
  destination. Here the editor visit identifies the exact notebook and
  document. A similarly titled manual or a later login cannot inherit the
  instructions.
* [MDN on beforeunload](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event)
  describes the browser's generic warning, the prior interaction it needs
  and mobile exits that bypass it. An in-app decision can say which work
  will be lost. No warning can guarantee recovery after the process stops.

## Two different saves

In the [handover panel](../../../apps/web/src/knowledge/notebook-handover.tsx),
write a reminder and close it. **Resume handover** marks the unfinished
instructions. Return to notebook reading and choose **Stay**. Correct a
gate time in the note and save. The saved note should contain only the gate
correction. The reminder is still waiting in the same editor.

Resume, verify the destination and insert. The reminder now appears at the
end of the current draft. Leaving before the next save risks losing that
draft. After saving, reopen the north pier note to check that the instructions
appear once. The [editor](../../../apps/web/src/knowledge/private-page.tsx)
uses one departure decision for the note, a pending command and uninserted
instructions. Discarding the instructions alone leaves note edits intact.

## What the mounted editor kept

I used a simulated Editor in the Web notebook on desktop and at phone width.
After Escape, the leave dialog focused **Stay**. Cancelling returned focus
to the notebook link. **Resume handover** focused my reminder. I discarded
it while a gate correction was still unsaved and the correction stayed.
I wrote the reminder again, saved the correction alone and could still
resume. After insertion and a second save, the north pier note reopened
with one reminder. When I chose **Leave** with a new uninserted instruction,
both the south pier sheet and the north pier sheet opened empty.

In the [interruption examples](../../../apps/web/src/stories/content/knowledge/handover-stay.stories.tsx),
a missing save reply left the original retry available. The warning said
the request might still finish. **Stay** and **Retry this save** recovered
the receipt and my reminder was still waiting. A simulated loss of access
removed the editor and the reminder. These were local examples with
in-memory operations. No account or grant changed.

## When the recommendation changes

Suppose the duty supervisor must close the laptop, finish the reminder
tomorrow and keep it private until then. A saved notebook revision would
already be visible to notebook readers. A durable private draft, as in
Zulip, better fits that task. This visit makes no extra stored copy and
cannot recover text after withdrawal of access.
