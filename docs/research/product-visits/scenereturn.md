# Bring back the crossing and keep the new ending

[Current contract](../../../apps/web/src/studio/manuscript-workspace.md#insert-an-earlier-scene)

A novelist cut a scene in which Mira finds two tickets. This week she rewrote
the ending. Now the tickets matter again. The old chapter has two scenes
called “The crossing”. Only the one at dusk contains the tickets.

## The cost of restoring a chapter

I opened a placed chapter in Studio, inspected an earlier version and reached
**Copy into working draft**. This offered a complete working copy, including
the old title, licence and Subject references. Saving it would lose the revised
ending from the latest draft. Starting a new chapter from a scene solves a
different problem. That picker reads a current save and needs a blank destination.

The useful operation here starts with the inspected version and ends between
two blocks in the current draft. The writer should see exactly what will go
there and have a way back before saving.

## What the comparison products reveal

[Scrivener snapshots](https://www.literatureandlatte.com/blog/use-snapshots-in-scrivener-to-save-versions-of-your-projects)
preserve individual documents. Titles and dates help locate one in the Inspector.
The [comparison and rollback guide](https://www.literatureandlatte.com/blog/how-to-manage-compare-and-restore-snapshots-in-your-scrivener-projects)
describes comparing at different granularities, copying text from an older
snapshot and rolling back with the option to take another snapshot first.
Keeping one scene per document makes a whole-document rollback useful. In a
chapter containing both crossings it leaves the writer to find the right passage
and paste it in the right place. Studio can use its existing headings and ranges
to show that decision before anything moves.

[Git restore](https://git-scm.com/docs/git-restore) offers interactive selection
of patches from a source. Git's [patch selection code at v2.48.1](https://github.com/git/git/blob/v2.48.1/add-patch.c)
can split a hunk and handles selected changes that fail to apply
([GPL v2](https://github.com/git/git/blob/v2.48.1/COPYING)).
The useful lesson is that selecting part of a change and checking its applicability
are separate operations. Here an exact match for “The harbour bell rang twice.”
would still leave two possible locations. The author may also want the old scene
in a new place. A numbered gap and the writing on either side are stronger evidence
of intent than matching the nearest line.

I read the public guides and pinned source. These are design comparisons. The
hands-on visits used Studio's routed Web editor with synthetic private chapters.

## From a saved version to the next private draft

In **Version history**, inspect “The northern crossing” and select **Insert scene**.
Search for “crossing”. The noon passage occupies blocks 46–49. Choose blocks 50–54
and read through the letter, the quoted instruction and the two-item list.
The nested heading belongs to the scene. Confirm the range before choosing a gap.

Search the current chapter for “harbour”. Identical sentences appear at 3 and 6.
Choosing 6 would place the crossing before the second bell. Change the location to
block 7, “Homecoming”. The review now shows the bell above the passage and the
new ending below. Cancel and check the draft. Then insert, inspect blocks 7–11
and undo. Repeat the insertion and save privately. “A ticket for two” retains
its title, references and ending. The outline still uses the earlier pin.

The operation reads one historical save and rechecks it on confirmation.
Only the active author, Book, chapter, language and unchanged saved draft can
receive the copy. Search covers the bounded document with five results at a
time. The formatted preview pages by twenty blocks. The working draft supplies
the surrounding blocks, keeping their identities. If the writer edits again,
the one-step undo expires so it cannot erase later work.

## When the whole version is better

Suppose the writer wants the original licence, an illustration, a linked source
and a concealed reveal back together. Selecting the scene would omit essential
context if Studio quietly dropped unsupported elements. It refuses the range.
Inspect the whole earlier version and review its complete replacement instead,
or narrow the selection to independent prose. Combining revisions that exceed
the chapter limits, restoring unsaved material and rewriting a release are
outside this operation.
