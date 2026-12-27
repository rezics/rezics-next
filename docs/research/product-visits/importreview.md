# Which observations still need saving?

[Current contract](../../../apps/web/src/knowledge/memo-import.md)

Use Notes to bring **selected private writing** across in a supervised visit.
A walker has a Memos ZIP with 1,024 sightings. The first save loses its reply.
Two observations at the same second start with the same description of the pier.
One names a heron and one a kingfisher. Getting the last entry onto a phone
depends on three different decisions.

## Can I see the last item?

I read the public [Memos guide](https://usememos.com/docs/usage/export-import)
and [26.11.3 sources](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE)
(MIT). An administrator exports one account. In Settings → Export & Import
the destination accepts a ZIP, uploads it, validates it and shows the counts.
The [reader](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/core/memoexport/reader.go#L18-L68)
separates a million directory entries from the limits on one record, its text
and the declared expansion. The [format](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/core/memoexport/format.go)
writes a pin flag even for an unpinned memo. Attachment metadata can be absent.

In the [earlier Windows example](../reading-and-writing/windows-memos.md),
the manifest and 1,024 pairs needed 2,049 names before any attachment.
Shrinking the text cannot fix that. The Notes picker can afford a second
2,048 names without accepting larger documents. That fits one attachment per
sighting and leaves 1,023 names for directories and other files. The ZIP stays
on the device. A writer can cancel the read or jump to page 103 to check the
last four observations. A ZIP with 2,048 pairs still exceeds the index.
Extract up to 64 pairs at once in that case. Preserve both halves for dates.

## Did the first save finish?

Memos [charges normal writes and reports individual failures](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/server/api/user_service_memo_import.go#L132-L212).
Its default skips a matching UID owned by the importer. If a different user
owns that UID the service allocates another one. Repeating the same archive
could therefore make another copy while the collision persists. This is an
inference from source. I did not run a vendor instance or upload files.

In Notes compare active writing to the end before staging a group. With
1,024 eligible entries that takes eleven explicit group saves instead of
103 page saves. The account still receives 1,024 separate creates. A lost
reply freezes the exact request. Retry it in this review. Check the saved
version and continue with the unsent selection. Deselecting an observation
leaves it unresolved. Skipping one records a reversible decision in this
review. A rejected or unreadable item still needs attention.

## Is the second sighting already there?

The [flomo import guide](https://help.flomoapp.com/basic/import.html)
describes a text restore in Web Labs using its own ZIP or, in Chrome, an
exported folder. The writer can omit detected repeats or keep them. The
guide leaves the comparator unspecified. The [earlier transfer
comparison](transfernotes.md) shows why reusing the first 160 characters
alone can hide a new observation.

Reverse that example. The saved list shows Kingfisher first. The file ends
in Heron. The second saved candidate also ends in Heron. A difference on
the first read justifies another read. It cannot settle the choice. Inspect
the next match, including on a phone, and skip the file entry if the text
and context suffice. A third sighting ending in Sandpiper still needs its
own copy. Return to Notes and check the chosen day in Journal. The original
instant can fall on different dates on the two devices.

## What worked in the local visit?

I used a synthetic account in Web Storybook and a deflated 399,562-byte
ZIP with 1,024 pairs. On a 390-pixel phone viewport I reached the last
observation. In a group of 100 I skipped one and retried a lost reply.
Stopping left four saved and 95 selected. After resuming I could verify
the first saved version and undo the skip. In a separate desktop visit I
saved all 1,024, checked the last version, reopened the same ZIP and
compared 52 active pages. All 1,024 openings matched. No item was
selected. These fixture counts give no service throughput estimate.

With the pier examples at both widths I found an exact second match and
saved Sandpiper separately. A further file faced 21 same-instant candidates.
I reached the last one after continuing past the first 20. Matching text
remains evidence for a decision. The writer makes that decision.

**What changes the recommendation?** Suppose the walker closes the laptop
after a lost response and another editor changes that observation before
the ZIP is reopened. Neither a new key nor comparing the current words can
recover the old receipt. Use the original archive and inspect the saved
history. For unattended disaster recovery choose a destination with durable
source identities and recorded outcomes. Notes deliberately keeps this
review in memory and creates private copies. It cannot restore the original
Space, conversations or media.
