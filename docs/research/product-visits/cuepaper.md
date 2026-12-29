# Which Low Water credits can I take to a screening?

[Current contract](../../capabilities/catalogue/music.md#export-a-reader-cue-sheet)

A programmer is preparing notes on a recurring piece of music. Two cuts
have the same title and time on the first scene. The ending uses a particular
recording again. A useful handout keeps those distinctions even if a credit
disappears between reading the sheet and saving it.

## What production tools have to preserve

[BMI’s cue sheet guide](https://www.bmi.com/creators/what_is_a_cue_sheet)
describes a production company submitting a full log for performance royalty
work. Alongside music titles and usage, the fields include episode identity,
composer, publisher and music duration. A screen time tells the programmer
where to look. It supplies neither duration nor a publishing credit. The reader
can take a selection away without claiming to account for the whole episode.

[RapidCue’s Web Edition change log](https://www.rapidcue.com/priority2/changelog.htm)
records preview options for alternate names and comments in 2.4.1.1. Version
2.4.1.11 addresses a usage count that disagreed between editor and report.
Version 19.04.23 addresses showing the original submission when the latest
one was requested. These are public descriptions of fixes. They say little
about how the signed-in service reconciles revisions today. The lesson for a
reader is concrete. Generate a single numbered preview with its included count
and check exactly what will be delivered.

An open implementation solves a narrower problem. In
[FFmpeg n7.1, ffmetaenc.c](https://github.com/FFmpeg/FFmpeg/blob/n7.1/libavformat/ffmetaenc.c)
the metadata writer walks chapters in order, writes their time bases, start
and end values and escapes special characters in tags. The file header
specifies LGPL 2.1 or later. This is a source reading only. No media was
opened. A machine chapter list fits a known timeline. A programme spanning
several cuts and films has no single timeline. Keep the programmer’s order,
preserve the written time and prevent embedded line breaks from creating a
spurious cue. A plain text reader sheet needs no chapter importer.

## Follow one selection

The following observations come from the fictional Web catalogue in
[Scene music and the cue sheet stories](../../../apps/web/src/stories/subjects/music/music-showcase.stories.tsx).
A programmer starts at **Music used** on *The last crossing*. Keep the first two
credits, follow the second title to the recording, then select four uses under
**Where this recording is used**. Expand the first page and continue to page two
for the last selection.

| Cue | What the programmer takes away | Why keep a separate row |
| --- | --- | --- |
| 1 | *The last crossing*, Broadcast cut, 04:12 | *Low Water* is a composition here. No recording or citation is supplied. |
| 2 | Same episode, Festival cut, 04:12 | Recording named, background use, source page 2. |
| 3 | Same episode, Festival cut, 42:18 | The recording in cue 2 returns for the ending. Source page 13 belongs to this use. |
| 4 | *A light on shore*, Theatrical cut, 08:05 | The same take appears in a different film. |
| 5 | *Open water*, Theatrical cut, ferry terminal | No time or citation. The next film’s time cannot fill this gap. |
| 6 | *Across the strait*, Theatrical cut, 11:07 | Selection order puts this after the untimed use. |

The earlier tab sheet could reopen these positions. Leaving it with a text
copy meant retyping the details behind each citation disclosure. The new
preview sits above the rows, reachable before scrolling past six uses on a
phone. It replaces the list inside the same dialog so there is just one order
to read. On desktop and phone the file matched the preview, including all six
positions and the page numbers. **Back to credits** restores the list and
its links. To reach the ending from the recording, open the episode and go
to the second page of **Music used** if the first page lacks that occurrence.
[Updating a saved location](creditmove.md) remains a separate choice.

## When a file must wait

In the signed-out example, keep the two festival uses. Both appear in the
preview. At confirmation the saved page has changed and only the first
credit is still listed. The original transfer stops. Accept the first credit
and preview again. Now the file has one included credit in two positions.
Cue 2 reports a gap with no old title, time, evidence or inference about
why it disappeared. The reader can also retry the saved window. Neither
action silently substitutes another occurrence.

The [sheet reader](../../../apps/web/src/features/catalogue/music-sheet.ts)
owns the saved addresses and fresh visibility check. The
[dialog](../../../apps/web/src/features/catalogue/music-sheet-view.tsx)
compares the proposed text against a second reading on deliberate download.
It also checks that the scoped tab selection still agrees. Reversing two saved
addresses during the check demonstrated why a content check alone is
insufficient. Even with the same two statements, the 42:18 ending
now comes first. After **Reload cue sheet**, the 04:12 use points back to
that ending. The reader previews the new order before saving. The tab keeps
only the existing selection addresses. Nothing refreshes in the background.

The six-position example reads three distinct windows on opening, none to
format the preview and the same three on confirmation. Each pass uses at
most six sequential reads. It follows no other pages or evidence URLs.
Each read reflects its own moment. The catalogue can still change between
reads or after the file reaches the reader. A six-cue handout cannot prove the absence of other uses.

If the programmer instead needs a royalty submission for the entire episode,
use the production’s complete cue log and its submission process. Even six
perfectly cited occurrences can omit other uses, durations and publisher
shares. If the job is to import chapter boundaries for a single timed master,
obtain a verified time base and intervals before choosing a chapter format.
Neither task can be completed from this reader selection.
