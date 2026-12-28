# Recover an outline after one annotation changes

[Current contract](../../../apps/browser-extension/README.md#reading-note)

I saved 32 passages from three logs for a piece on ferry signals. I put
the last call before the middle one. When I corrected the time in the
annotation on that last call, Connect stopped at the first passage on
the same copy. The error told me to choose the highlights again. I could
still see the saved name, but I could neither inspect the other 29 picks
nor get their order back into a reading note.

**Keep the order and ask again where the evidence changed.** The
[saved references](markkeep.md) identify the local copy, its revision
and two offsets. There is no old annotation to compare. When the revision
changes, a reader needs to decide about each surviving passage on that
copy. The other two logs can keep their place.

## Two precedents for deciding what still counts

[GitHub’s pull request review guide](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/reviewing-proposed-changes-in-a-pull-request#marking-a-file-as-viewed)
describes marking a file viewed, collapsing it and tracking progress.
An edit clears that file’s viewed state. GitHub also documents dismissal
of stale approvals when the repository requires it. The distinction is
useful here. An intact passage can stay checked for assembly. Releasing
a note still needs a fresh check of everything in it.

In the [Hypothesis HTML anchoring implementation](https://github.com/hypothesis/client/blob/d7d77ffd703bff62924ec41b877a5dcc5d3ec3e9/src/annotator/anchoring/html.ts#L46-L105)
at d7d77ffd7 ([BSD-2-Clause](https://github.com/hypothesis/client/blob/d7d77ffd703bff62924ec41b877a5dcc5d3ec3e9/LICENSE)),
the client can try a range, then text position, then a quote. It can
check a range or position against the stored quotation and use the
position as a hint for a quote search. That offers another way to find
text after a web page moves. These are observations from public
documentation and source. I did not review live user annotations.

## The same words can lead to a different event

The first three positions in my local example all say “Bell.” Their
characters in the first log are 1, 13 and 7, in that order. Finding
the first equal word would silently move the dusk event to the morning.
Even an equal word at the right offset in another capture can have a
different annotation. Connect already has a fixed saved string. Require
both offsets on that exact device copy and leave a gap if the mark is
gone. If the job becomes finding a passage on a revised live page,
a suggested match with surrounding context would merit a separate review.

## What the reader gets back

In [Saved selections](../../products/applications/connect.md#make-a-reading-note-from-several-articles)
I reopened the old name. On the local Chromium library with synthetic
records, the compact and desktop views both showed three decisions and
29 checked highlights. I expanded the current private note for position
2 and kept Character 13. The recovered note started there. No private
note, citation or page address was selected for sharing.

On another visit I removed position 3 and deleted the copy at 32.
A new capture with identical text and address could fill neither gap.
I left out position 30 in **All**. Another edit in a second tab stopped
recovery and cleared my choice at 2 while keeping 30 unchecked. After
checking 2 again, I could review 28 highlights, save a new name and
reopen that order. The original still had all 32 references. Cancel
kept my previous working picks. A profile with no surviving ranges
could still forget the broken selection.

For an author who needs the exact old wording of a private annotation,
this recovery cannot supply it. A reviewed Markdown file saved with
that annotation before the edit would be the appropriate record.
