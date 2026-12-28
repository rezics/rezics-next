# Does the accepted answer describe this printing?

[Current contract](../../products/knowledge/wiki.md#follow-up-on-a-helpful-reply)

Keep two choices together when the evidence and the correction belong to
different records. A bookseller can reuse a title, a reader can count an
unnumbered map and the author of a helpful answer can later edit it to discuss
a different copy. Each event changes what a page count means.

## What the other products preserve

[Stack Overflow’s acceptance guide](https://stackoverflow.com/help/accepted-answer)
describes a choice by the person who asked the question. Someone else may find
a later answer more useful. Its [editing guide](https://stackoverflow.com/help/editing)
explains how the edit timestamp opens the history and identifies contributors.
Those two signals answer different questions. Follow the choice back to the
version the reader found useful, then let the next reader check the words.

[Discourse wiki posts](https://meta.discourse.org/t/editing-and-creating-wiki-posts/30801)
put history behind the edit indicator and offer editing there to eligible
members. In [Discourse v3.4.0](https://github.com/discourse/discourse/tree/v3.4.0)
(GPL-2.0-or-later), the [controller](https://github.com/discourse/discourse/blob/v3.4.0/app/controllers/posts_controller.rb#L469-L487)
separates a requested revision from the latest one and checks visibility.
The [revision serializer](https://github.com/discourse/discourse/blob/v3.4.0/app/serializers/post_revision_serializer.rb#L110-L135)
produces inline and side-by-side comparisons, including a source comparison.
These are observations from documentation and source. I made no edits there.

[Wikidata’s guidance for books](https://www.wikidata.org/wiki/Help:Sources#Books)
asks contributors to identify the edition used as a reference. On the public
[Penguin Classics edition of *Pride and Prejudice*](https://www.wikidata.org/wiki/Q28002560)
the publication date and publisher help locate a particular issue of a familiar
title. Those fields help a contributor find the copy to check. They cannot
establish whether its owner counted a map.

## Follow the two records

In the synthetic Questions visit, the accepted answer identifies hardback
ISBN 9784991000027 and reports 356 pages including the map. The catalogue
lists 352. The newer paperback has ISBN 9784991000034 and 368 pages. The
latest edit of the same reply also mentions 368. Following the head would
make a comparison of the wrong printing look reassuringly consistent.

[One-row inspection](correctionchoice.md) lost the first record on the next
page. Keep the hardback, move to the second page and choose the paperback.
The comparison pairs the two catalogue readings, with the recorded reply
above them. Separate links open the exact answer and each record’s sources.
Check the imprint, last numbered page and treatment of the map before
proposing anything. Selecting the paperback changes only the target. Its
editor should still offer the hardback reply for inspection. A contributor
may decide it supplies no useful evidence for this edit.

The [chooser](../../../apps/web/src/threads/reading.md#cite-a-reply-in-a-wiki-proposal)
can reach 128 linked entries, four previews at a time. A comparison costs
another disclosure check and up to two original record reads, repeated when
choosing an editor. This trades an extra wait for a chance to catch a change
on either side. A missing record stops the pair. An ambiguous ISBN leaves a
visible gap. A changed reading requires another choice. Back from the editor
returns to the recorded answer. The comparison ends with the chooser.

## Where history wins

Suppose an author changes “includes the map” to “excludes the map” while
retaining the same ISBN and total. A Discourse revision comparison could
isolate the changed word. The two catalogue columns could agree on everything
and still miss it. Read the two reply versions and check the physical copy.
If two impressions share the same identifiers, ask for the imprint or a
publisher’s notice. A second catalogue ID alone cannot settle that dispute.
