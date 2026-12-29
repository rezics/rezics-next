# A thought interrupted by a trip to another memo

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

Follow [Check another memo while writing](../../products/personal/knowledge.md#check-another-memo-while-writing)
to try the interruption and return.

A reader comparing translations needs to check a drawing. The first save
is refused. Opening the pilot memo used to offer two choices. Stay with
the unfinished sentence or leave and lose it. The earlier text has no
saved revision. Looking up a detail is a poor reason to make a permanent
copy, especially when the reader might change their mind.

## What survives an interruption?

I read the following public editor source and product manuals. The
observations concern those code paths and documented interactions. I
didn't sign into these services or measure their reliability.

- **Memos** at [d45e355, MIT](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/LICENSE).
  The [editor](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/MemoEditor/README.md)
  lets the global composer keep its own scratch writing. The
  [draft key](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/MemoEditor/edit/draftKey.ts)
  distinguishes an existing memo, a reply to its parent and a new memo
  in a particular scope and Space. The
  [autosave hook](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/MemoEditor/edit/hooks/useAutoSave.ts)
  can clear a pristine edit or flush a pending draft. Its
  [cache](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/MemoEditor/edit/services/cacheService.ts)
  scopes keys to users, delays ordinary writes by 500 ms and includes a
  synchronous storage checkpoint while IndexedDB work is pending.
  An edit carries the memo's update time. A stale copy calls for a choice.
  Sending a new memo through the outbox is a separate operation.
- **Joplin** keeps [previous versions](https://joplinapp.org/help/apps/note_history/)
  at intervals and makes them available on desktop. When two devices
  disagree, its [conflict handling](https://joplinapp.org/help/apps/conflict/)
  keeps a local copy in a separate notebook and shows the remote copy
  in the original location. That gives the writer both texts for review.
  A history picker alone can't recover a first sentence that never reached
  a save.
- **iPad Quick Notes** lets the writer choose between creating a new note
  and resuming the last one from a corner gesture in
  [Notes settings](https://support.apple.com/en-euro/guide/ipad/ipaddf4ef746/ipados).
  These are two different intents even on a small surface. A fresh
  editor should still make the earlier thought easy to reach.

## One place beside the editor

Borrow Memos' distinction between a new thought and a targeted edit,
Joplin's choice on divergence and Quick Notes' short return. The
[Notes workspace](../../../apps/web/src/knowledge/memo-workspace.tsx)
already has private access checks and exact command retries. It can
offer **Set aside** without adding a device archive to a shared computer.
Keep one [paused draft](../../../apps/web/src/knowledge/memo-pause.tsx)
with the mounted signed-in workspace. Show the type and lifetime without
quoting the body over the next memo. **Switch drafts** works in either
direction, including when both are new.

In the [PauseDraft example](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx),
set aside the refused translation note. Opening the switchman fails,
but the sentence is immediately available again. Set it aside once
more, open the pilot memo and add a detail about the lid. Switch back and finish the sentence at the last
edit position. Save once, continue the pilot edit and save its revision.
The first receives a new identity. The second keeps its original capture
and existing references. If you unpinned the pilot on another device
while it was paused, review the newer version. Keeping just the text changes
should leave the newer pin state alone.

## Counterexample — the server already wrote the memo

In **LostResponse** the first write succeeds and its response disappears.
If the editor offered to set that text aside as an ordinary new draft,
resuming and saving it could create a second memo. Keep the unresolved
command active. Retry the same command, then retry only the read if
verification fails. Extra typing still needs its own revision. A different
draft already set aside stays available after that decision.

Holding a draft takes no network operation and retains at most one extra
working snapshot and its edit baseline. Resuming a new draft needs no
memo read. An edit uses one ordinary detail read with bounded link
resolution and the existing version check. A missing original requires
an explicit decision to start another memo. No command credentials or
resolved reference titles travel in the paused draft.

The tradeoff is deliberate. A browser restart, page departure or lost
private session ends the pause. The writer must save to keep work across
those events. There is no background synchronization, undo stack transfer,
cross-device recovery or promise of exact cursor placement when the
editor cannot resolve a block. A pending or invalid editor conversion
cannot safely replace the paused snapshot.
