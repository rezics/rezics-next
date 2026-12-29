# Which pier gets the new instructions?

[Current contract](../../../apps/web/src/knowledge/history-recovery.md#keep-paragraphs-between-two-saved-blocks)

**Use the note’s conflict review when the two blocks around the new
paragraphs are still together and unchanged.** One writer can use it across
two tabs. A colleague needs the [test-only private notebook pilot](../../capabilities/knowledge/access.md#private-notebook-collaboration-pilot)
and permission to read, compare and revise. When both writers have filled the
same gap, decide the order together before saving.

## Two calls to the same office

I need the south crew to unlock the ramp and check its latch before calling
the harbour office. I add each instruction as its own paragraph. The north
crew has the same call in its checklist. I add “Ask for Eva.” there and a
reminder to sign the ledger after returning the keys.

My colleague saves first, adding a tide check at the start and replacing
the north call with a radio instruction. Taking my draft wholesale would
erase both changes. In the earlier Web editor I reread after the rejected
save and chose **Choose edits to keep**. The dialog required new paragraphs
to come at the end. Even the ledger edit was out of reach.

## What tells me where an edit belongs?

I read public product guidance and tagged source. I did not run these
products, sign in or exchange documents with them.

* [Obsidian Sync](https://obsidian.md/help/sync/troubleshoot#Conflict%20resolution)
  can merge Markdown automatically or keep the local changes in a separate
  file. The guide warns about duplicates and formatting repairs. A conflict
  file suits a personal vault when I must close the app before reconciling.
  Here I keep the private draft open. I get no extra copy after leaving.
* [VS Code’s merge editor](https://code.visualstudio.com/docs/sourcecontrol/merge-conflicts)
  separates the two inputs from an editable result. Accepting both sides
  still calls for reading the result for duplicates. For the ferry crew the
  useful check is reading one short sequence in order, including the lines
  that stayed the same. It fits a phone. I can inspect the whole result
  before committing a revision.
* [ProseMirror’s guide](https://prosemirror.net/docs/guide/#transform.rebasing)
  explains why an edit can cease to apply after a deletion. In
  [prosemirror-collab 1.3.1](https://github.com/ProseMirror/prosemirror-collab/blob/1.3.1/src/collab.ts)
  ([MIT](https://github.com/ProseMirror/prosemirror-collab/blob/1.3.1/LICENSE)),
  rebasing rolls back pending steps, applies incoming steps and tries mapped
  local steps against the new document. The private review has snapshots.
  Without a stream of steps, the two unchanged block identities and their
  continued adjacency establish a much narrower place to insert.

## Carry the south instructions forward

In the [Web examples](../../../apps/web/src/stories/content/knowledge/parallel-writing-fixture.ts)
I tried the following on a desktop and a touch phone.

1. In **Parallel Edits**, save and reread. The south opening and office
   call now occupy blocks four and five. In **Choose edits to keep**, read
   both saved lines around the new paragraphs. The disputed north call
   starts unchecked. The ledger edit is checked independently.
2. Clear the first checkbox. **Use in draft** keeps the tide check, radio
   and ledger without either ramp instruction. **Undo choices** returns
   to my original draft. Repeat with the group checked. Check Preview,
   then **Save revision**. The private readback places both ramp instructions
   between the south opening and the remaining office call.
3. In **Parallel Interval**, both saved calls still match word for word.
   The other writer has added a north signal instruction as well as the
   tide check. The south pair is now at five and six. Saving my additions
   there keeps both calls and both writers’ instructions in place.

Try putting my new paragraphs immediately after the **north** opening in
that last example. The remote signal now occupies the same interval. The
[review](../../../apps/web/src/knowledge/parallel-writing.ts) stops and
keeps my draft. A wrong order here could tell the crew to unlock a ramp
before the signal. Even an identically worded replacement with a fresh
block ID cannot establish the old location.

In **Parallel Race**, a third save titled “Storm closure” interrupted my
choice. The editor showed the new version alongside my unchanged draft. I
had to review the new pair before I could apply the same two choices.
In **Parallel Retry**, I also edited the first and last blocks. That put
the last edit on a second page. A temporary comparison failure kept my
four checks across both pages, and retrying opened the combined draft.

The review indexes the whole note and replays local edits against the
starting version. A partial reconstruction blocks the operation. One
group takes one choice, even when other edits span multiple review pages.
Application checks the saved pair and rereads the current version. The final
save still checks its expected revision.

I used the mounted Web editor with synthetic private operations and readback.
This exercises the interface and the in-memory selection. Live concurrent
sessions, durable storage and release eligibility remain outside this visit.
