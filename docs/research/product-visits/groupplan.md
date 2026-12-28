# What should a reading plan keep when one chapter becomes two?

[Current contract](../../../apps/web/src/features/catalogue/README.md#following-a-split-chapter)

A seminar leader wants to read a passage from one printing, pause over a letter in
a later printing and then reread the passage there. The group needs three stops.
Someone checking whether the passage itself moved needs only two. The visible pair
is useful in both cases. It cannot tell us which plan to make.

## Three stops with two numbers and two records

Try [The Lantern Ships](../../../apps/web/src/stories/catalogue/work-relationships/subject-comparison.stories.tsx),
a fictional pair of editions. In **Chapters**, choose Jon Reed’s 2 and both entries numbered
3 in Elena Park’s expanded edition. The [comparison](editiondesk.md) groups the two
occurrences of *The last ferry from the western lighthouse*. Leave that pair active.

| Reading order | Edition and printed position | Chapter | Why stop here |
| --- | --- | --- | --- |
| 1 | Reed 2 | The last ferry from the western lighthouse | Establish the first reading |
| 2 | Park 3 | Interlude · A letter from the harbour | Read the letter |
| 3 | Park 3 | The last ferry from the western lighthouse | Revisit the passage after the letter |

Open **Reading plan**. **Active pair (2)** gives the first and last stops. That was
the only file I could get from the original comparison. Switching the right side to
the letter would leave out the second occurrence of the ferry. In **All selected (3)**,
move the letter up one place. The radio choices above stay put.

Try [Club assignment](../../products/personal/collections.md#plan-a-reading-club) before
making a file. Read the line as the person leading next week's meeting. Both chapter
titles should survive the repeated 3. In this example adding “Harbour lanterns” made
four complete labels 319 characters long. A Realm assignment takes 300. Grouping
consecutive chapters of the expanded edition under one heading leaves 241. Changing
the order can require another heading. Keep both stops when shortening the invitation.

Download the file and open it in Lists. As a signed-in reader, use **Review plan**
to check the three locations. Both steps in the expanded edition read “Chapter 3”.
Their statement IDs end in `022013` for the letter and `022012` for the ferry.
Removing either leaves one unambiguous label. On a saved private list,
**Show chapter titles** distinguishes the two 3s without opening either Chapter.

Deduplicating by Chapter removes the rereading. Deduplicating by printed number
removes one of Park’s two entries. Only the placement in the particular edition
distinguishes all three. This sequence expresses a teaching choice. It gives no
evidence that a publisher split a chapter or that the texts agree.

## What transfers from a parallel reader

I opened [Genesis 1:1 on Sefaria](https://www.sefaria.org/Genesis.1.1?lang=bi&aliyot=0)
with Hebrew and a translation visible. **Change translation** opened
[the translations panel](https://www.sefaria.org/Genesis.1.1?lang=bi&aliyot=0&with=Translations&lang2=en).
Revised JPS, 2023 remained the named reading. JPS 1917 and The Koren Jerusalem Bible
were among the alternatives with previews. The reference stayed fixed while I
inspected choices. For comparing established parallel passages that common reference
is the better starting point. A shared printed 3 cannot play the same role in a
catalogue. Keep the reader’s active choice separate from the stops they want to keep.

## Reading order and identity

In [epub.js v0.3.88](https://github.com/futurepress/epub.js/blob/v0.3.88/license)
(BSD two-clause), the [spine implementation](https://github.com/futurepress/epub.js/blob/v0.3.88/src/spine.js#L49-L106)
assigns each item an index and finds the next and previous linear sections.
[Appending a section](https://github.com/futurepress/epub.js/blob/v0.3.88/src/spine.js#L155-L168)
also records lookup indexes by resource and ID. I read the source. I did not run
the reader. An ordered sequence is useful here, but an EPUB spine describes one
publication’s [default reading order](https://www.w3.org/TR/epub-33/#sec-spine-elem).
The [EPUB 3.3 itemref rule](https://www.w3.org/TR/epub-33/#sec-itemref-elem)
forbids referencing one manifest item ID twice. Treating a Chapter as that ID would
discard a valid stop across editions.

The [plan file](../../../apps/web/src/library/collections/README.md#chapter-plans)
keeps coordinates only. A saved plan can point to an entry with no readable text.
Use the exact edition for a page citation and check the Chapter before assigning
a reading. If a location disappears, retry or edit the selection. A shorter plan
needs a new decision from the reader.
