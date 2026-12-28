# Can I add the first memo after I start writing?

[Current contract](../../../apps/web/src/knowledge/writing.md#write-from-a-saved-memo)

A writer types “The ship leaves before sunrise.” The first two words are
selected for a later rewrite. Two saved memos begin with the same pilot
question. The writer wants a few words from the earlier one at the end,
without giving up the sentence or the selection.

Starting from a memo already supported [later additions](assemble.md).
Typing the sentence first removed the blank-note picker. The append
action depended on a previous memo ID, which this writer could never
supply. The decision to append belongs to the current draft. The last
memo ID answers a different question, whether the writer used this
particular source before.

## Three behaviors worth separating

I read the public product guides and the pinned history implementation.
I did not use personal accounts or run the other products.

- [Craft Quick Entry](https://support.craft.do/en/introduction/quick-entry#what-you-can-capture)
  can append to a document and starts with the previous choice. Its
  destination control lets the writer redirect a capture. Here the
  notebook and parent are already chosen. Show them beside the selected
  passage and keep the open draft as the destination.
- [Notion synced blocks](https://www.notion.com/help/synced-blocks) let
  one edit affect several copies. Unsyncing separates them. A writer
  should be able to revise a quotation for a scene without altering a
  private memo. Copy the confirmed words once. Leave the memo, its links
  and its tags alone.
- [ProseMirror history 1.4.1](https://github.com/ProseMirror/prosemirror-history/blob/1.4.1/src/history.ts#L263-L285)
  ([MIT](https://github.com/ProseMirror/prosemirror-history/blob/1.4.1/package.json#L14))
  groups edits and records a selection bookmark at a group boundary.
  [closeHistory](https://github.com/ProseMirror/prosemirror-history/blob/1.4.1/src/history.ts#L363-L368)
  starts a separate event. Use the mounted editor’s existing block
  insertion. Replacing the draft would risk losing earlier undo steps.

## A first passage in the middle of a project

Open a new notebook note. Type the sentence or choose **Starting text**
and **Scene**. With a Markdown page, finish the page review and confirm
its location. Choose **Add a memo passage**. On desktop the picker opens
in a dialog. On a phone the same selection and destination appear in a
sheet. Check the time of the second pilot question before selecting words.
Cancel once. The sentence remains editable and ordinary creation is still
available. Open the picker again and choose **Add to end of draft**.
The title and existing sentence stay in place. Undo removes the addition,
and redo puts it back. Another visit to the same memo shows a repeat cue.
The other copy with matching words is a different source.

The [owner route](../../../apps/web/src/knowledge/private-page.tsx) and
[picker](../../../apps/web/src/knowledge/memo-insert.tsx) check current
access, placement and the exact saved memo. If the owner cannot verify
an unshared destination, no first passage is appended. The native first
save checks sharing again. A grant arriving after review must still
prevent saving, even after undo. Keep the writing and choose another
location. Access granted after creation can expose the saved note.

## What survived the return?

In the [Web examples](../../../apps/web/src/stories/content/knowledge/knowledge-memo-insert.stories.tsx)
with a synthetic owner, desktop and phone visits both preserved the
selected words through cancellation, append, undo and redo. The saved
note contained the original sentence and the reviewed passage. A second
copy with identical text produced no repeat cue. Undoing that second
addition left the first one in place. A pending reference edit disabled
both append and save. A changed memo stopped insertion.

A formatted Markdown start kept its title and bold text. On a phone,
a simulated grant after the first append blocked saving the Scene
template even after undo. Redo still worked. These visits exercised
the browser editor and recorded responses. The server remains the
authority on access at creation.

## When to choose a different operation

A team maintaining the same changing schedule on several pages needs
to update every visible copy. Yesterday’s plain text would quietly
diverge. Use an explicitly shared, maintained source for that job. The
private passage picker offers no propagation or source-tracking
guarantee, and no insertion into saved notes.
