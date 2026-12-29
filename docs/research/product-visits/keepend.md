# Keep the last two instructions after a second save

[Current contract](../../../apps/web/src/knowledge/history-recovery.md#keep-new-paragraphs-at-the-end)

**Use the note’s conflict review when the new instructions belong after an
unchanged ending.** One owner can do this after another tab or device saves.
Two people working in the same private notebook still need the
[test-only collaboration pilot](../../capabilities/knowledge/access.md#private-notebook-collaboration-pilot)
and an Editor needs permission to read, revise and compare.

## The second pier

The north and south piers both say “Call the harbour office.” Correct the
south instruction to ask for Lia. Add these two paragraphs at the end.

> Leave the spare key with Lia.
>
> Log the return on Sunday.

While the draft is open, a colleague inserts a tide check at the start and
changes the north call to a radio check. The old fourth paragraph is now the
fifth. Matching the old position would replace the south pier opening time.
Keeping the entire local draft would erase the tide and radio changes.

In the earlier Web editor I made that correction, used **Prepare handover**
and inserted both lines. The save failed with a version conflict. Rereading
kept both versions visible, but [selective recovery](parallelnotes.md) refused
the whole draft because of the new lines. I could keep my draft and manually
copy the other edits. Even the independent correction was unavailable as a
choice.

## How other editors handle two endings

I read the public guides and the tagged source below. I did not sign in,
sync personal notes or run those implementations.

* [Joplin’s conflict guide](https://joplinapp.org/help/apps/conflict/) sends
  the writer to a separate local copy. Compare the two notes, carry missing
  work to the current one, sync and remove the extra copy. In v3.3.13 the
  [note model](https://github.com/laurent22/joplin/blob/v3.3.13/packages/lib/models/Note.ts)
  checks the note identity, encryption, title and body. The
  [sync handler](https://github.com/laurent22/joplin/blob/v3.3.13/packages/lib/services/synchronizer/utils/handleConflictAction.ts)
  can create the local conflict note before taking remote content
  ([AGPL-3.0-or-later](https://github.com/laurent22/joplin/blob/v3.3.13/packages/lib/package.json)).
  A separate copy is useful if recovery must survive closing the app. Here
  the original stays in the open visit. A collaborator gets no new file
  or second notebook containing restricted text.
* [Obsidian Sync](https://obsidian.md/help/sync/troubleshoot#Conflict%20resolution)
  describes automatic Markdown merging and a per-device choice to create
  a conflict file from 1.9.7. The guide warns of duplicates and formatting
  problems. A second instruction about the same key could look plausible
  and still send it to the wrong person. Show all the new lines together
  and let the writer inspect the result before saving.
* In Git v2.47.0, [LibXDiff’s merge loop](https://github.com/git/git/blob/v2.47.0/xdiff/xmerge.c)
  (LGPL-2.1-or-later, declared in the file) can carry disjoint ranges
  independently. Two different insertions at the same position enter
  conflict handling. For Notes even identical competing additions deserve
  review. Text alone cannot establish whether two shifts need the same job.

## One choice for the new lines

After **Read current version again**, open **Choose edits to keep**. Read
the last saved block, “Lock the gate.” Check the two instructions below it.
The correction at the south pier is a separate choice. Select **Use in draft**
and check the current title, tide, radio, south call, private manual link and
final lines in Preview. **Undo choices** returns to the original conflict.
Save the whole revision explicitly. A lost reply has its own exact retry.

The [planner](../../../apps/web/src/knowledge/parallel-writing.ts) replays
the full local writing against its base before offering a selection. The
final block must survive unchanged by ID and content, even when its number
shifts. The group counts once on screen. Every added paragraph counts toward
the 10,000-edit limit. The writing projection and resulting document each
have a 2 MiB limit. Checking the added paragraphs costs a local document
validation. Application still checks one exact revision pair and rereads
the current note. A further save can require review again.

## What survived the next save

I operated the [mounted Web editor](../../../apps/web/src/stories/content/knowledge/knowledge-history.stories.tsx)
at phone and desktop widths. The owner example uses two editor tabs with
independent drafts and [one simulated set of revisions](../../../apps/web/src/stories/content/knowledge/parallel-writing-fixture.ts).
In tab A I corrected the south call and typed both new paragraphs. In B
I saved a tide reminder. After A reviewed that save, I saved a north radio
reminder in B. A had to review again. Readback kept all four changes, in
place, with one live document reference.

In the Editor example I deselected the new paragraphs with Space. Preview
kept the south correction alone. After Undo I kept both choices, then
retried a simulated lost reply. The two lines appeared once in the saved
note. A newer save during review restarted the choice. Losing access
closed the editor. These are local interface observations with simulated
responses. Live sync and cross-account release remain unverified.

## When to choose manual recovery

Suppose the other writer also added “Give both keys to Jo.” Appending both
versions in any order leaves inconsistent instructions. The review refuses
that placement, just as it does if the final block was rewritten or moved.
Close the review and resolve the two endings together. If you routinely
need offline conflict copies you can revisit after a restart, Joplin’s
workflow fits better. An open draft here can disappear on access loss.
