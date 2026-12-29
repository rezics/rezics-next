# Can a reader recover the right letter after moving a place?

[Current contract](../../capabilities/community/feeds.md#catch-up-across-authors)

**Review the two letters before replacing the place. Offer Undo beside that writer after
confirmation.** A reader comparing ferry reports might subscribe to two people named Mira.
One issues two letters with the same headline at the same time. Even knowing the writer
and date leaves two plausible answers. The reader remembers that the earlier one mentioned
a bell. A generic “Are you sure?” would make them confirm without that evidence.

## What other readers preserve

[Kobo’s mobile reading guide](https://help.kobo.com/hc/en-us/articles/360017708194-Turn-pages-and-skip-chapters-in-your-book-on-the-Kobo-Books-app-iOS-Android)
describes a return arrow that appears after jumping to another page or chapter. It gives
the reader a way to recover the departure point without remembering the page number.
That is a useful model for presenting a return action only after a move. Here, Back
from a discussion already returns to the list. It cannot reverse a saved account change.

In [KOReader v2025.10’s progress sync plugin](https://github.com/koreader/koreader/blob/v2025.10/plugins/kosync.koplugin/main.lua)
([AGPL-3.0](https://github.com/koreader/koreader/blob/v2025.10/COPYING)), the pull path
compares progress and uses timing or percentage to distinguish directions. Depending
on configuration it can ask before moving to a newer or previous location. The prompt
identifies the device and percentage. An interactive pull can apply progress directly.
For a feed, an author and two recognizable openings are better evidence than a percentage
of a changing list. A later save can intentionally take the reader to an older letter.

These observations come from the public manual and pinned source. I did not access an
outside account or exercise device sync. The following comparison concerns REZICS.

## Two reports, one marker

In the local Web fixture, [Catch up](../../../apps/web/src/feeds/issue-inbox.tsx) offers
the last visible opening before the saved sixth letter in newest-first order. Previously
a phone tap on the bookmark replaced the marker immediately. The earlier link disappeared
and recovering it meant going to the author’s archive and paging back. The earlier letter
could be much farther away after a jump in the archive.

1. Open **Feeds → Author updates**. Compare the handle, the two titles, local times and
   opening text in the [place review](../../../apps/web/src/feeds/place-change.tsx).
   For matching titles, compare the two short thread references too.
   Cancel keeps the old marker and the account lookup in progress.
2. Confirm a move. The linked saved title now opens that discussion. The next post comes
   from the author’s own order. Another writer, a star and a device read mark are outside
   the operation. **Undo** proposes the exact previous thread even if it is off the page.
   The [archive](../../../apps/web/src/feeds/author-updates.tsx) uses the same review.
3. If another tab moved the place in the meantime, refresh and inspect the result.
   An old Undo cannot replace a different marker. If the save response is lost, the
   reader might see the new place after refresh. A matching title alone cannot prove
   the command succeeded. The [shell](../../../apps/web/src/shell/sidebar-settings.ts)
   checks the version and rereads the desired layout. An unconfirmed result supplies
   no new undo history.

In a controlled repeat on desktop and phone, two openings had the same title and creation
time. The jetty report ended in `9015` and the headland report in `9014`. Undo brought
back the jetty report from page two, including after two successive moves. Withdrawing
that report before confirmation blocked the return. A simulated competing write saved
`9011` and survived the conflict. A dropped response after an applied move left `9014`
visible on refresh without inventing a successful return action. These were local fixture
responses, without a live account or a second connected device.

## Where this stops working

A week later on a second device the account still has one marker. The reader cannot
undo a chain of decisions made on the first device. If the real task is to keep both
reports for class, star each in the archive and use **Starred** on that browser. If it
requires a recoverable cross-device history of corrections, this design falls short.
Such a history would need its own retention, access and removal rules. Replaying old
sidebar snapshots would also revert unrelated subscriptions and preferences.
