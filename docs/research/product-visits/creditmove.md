# Can I keep a credit when it moves to another page?

[Current contract](../../capabilities/catalogue/music.md#update-a-saved-location)

A viewer has two uses of the same recording in a cue sheet. The 42:18 ending
moves to another page. Retry can say whether the saved page shows that credit.
Only the viewer who finds the credit again can choose where to reopen it.

## Two decisions to keep separate

[Apple’s Final Cut Pro guide to relinking](https://support.apple.com/guide/final-cut-pro/ver26f5c8c9/mac)
describes locating candidate files, checking their attributes and inspecting old
and new matches. The editor can reject a bad match before completing the relink.
Other unmatched items remain available. This is the documented Mac workflow.
I did not install the editor or open media.

The useful part here is the opportunity to reject a proposed match while the
original entry still exists. Folder and filename patterns can help a film editor
locate a group of files. In the catalogue a second use of an identically titled
recording can be an entirely different credit. Even an exact recording identifier
leaves the scene unresolved. A viewer should choose a single occurrence with its
cut, time, role and citations still in view.

A second problem arises between choosing and confirming. In Git v2.47.0 the
[files backend](https://github.com/git/git/blob/v2.47.0/refs/files-backend.c#L2502-L2530)
checks a supplied expected old object ID and reports a missing or mismatched
reference. The [caller](https://github.com/git/git/blob/v2.47.0/refs/files-backend.c#L2638)
uses that check while preparing an update under lock.
[Git’s licence](https://github.com/git/git/blob/v2.47.0/COPYING) specifies GPL v2
unless stated otherwise. The relevant idea for a tab is to check that the selection
being replaced is still the one reviewed. Browser storage offers no equivalent
reference transaction. The catalogue also has to admit the proposed location
again, independently of the tab contents.

## Try to disprove the choice

In the [fictional recording visit](../../../apps/web/src/stories/subjects/music/music-showcase.stories.tsx),
keep the first two uses in *The last crossing*. The first page then narrows.
The 04:12 credit remains there. At 42:18 the same work uses the same recording
in the same cut. Replacing the second slot with the surviving row would look
plausible and lose the ending. Removing and adding the ending later would also
change the order if a third entry followed it.

Open the sheet, review the surviving credit and retry the missing one. After
closing, start the listing again and continue to page 2. The ending’s own
statement makes **Update cue 2** possible. Compare the pages under the credit.
Cancel to keep the original address. **Use this page** checks that single page
and replaces the address in the original slot. Reopen the sheet and inspect
the citation. Follow the episode to its ending on the second page of **Music
used**. Return to the recording at the chosen use. These are separate lists
even when both page numbers happen to be 2.

If the ending were withdrawn and re-entered under another statement, even at
42:18, reject the proposed replacement. A viewer can keep the new statement as
a separate choice and decide whether to remove the old one. If only the reading
of the original page changed, **Use current credit** in the sheet is the shorter
route. A missing credit alone cannot establish a move, withdrawal or change
of access.
