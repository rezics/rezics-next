# Which twelve books went south?

[Current contract](../../capabilities/library/copies.md#move-checked-copies)

A librarian found twelve books for the South bookcase over two pages at North.
Several were copies of the same edition. The signed copy was out on loan and a
spare was staying behind. A location search would also include the spare. An
edition search would pick up the loan. Even a perfect shelf count cannot tell
which copies the librarian put in the box.

## How staff choose the records

[Koha's cataloging manual](https://koha-community.org/manual/latest/en/html/cataloging.html#batch-editing-items)
lets staff build a list from barcodes or item numbers and exclude individual
items before editing. In the open [batch job at v24.11.00](https://github.com/Koha-Community/Koha/blob/v24.11.00/Koha/BackgroundJob/BatchUpdateItem.pm#L95-L118)
(GPL-3.0-or-later), an item-number query scopes the update and the report
identifies modified items and counts changed fields. This is useful when the source list
already exists and staff need to track a job independently of the current page.

[Evergreen's Item Buckets](https://docs.evergreen-ils.org/docs/latest/cataloging/copy-buckets_web_client.html)
distinguish pending copies from the ones staff select and add to a bucket.
Copies remain there until removed. That is a stronger fit for two shifts sharing
one moving list. A private shelf walk ends when the reader leaves, so it keeps
a separate selection only for the duration of the check.

These comparisons are from the manuals and source, without a staff account or
a live circulation transaction.

## Applying the distinction in Copies

In the original Web inventory the signed and blue bindings had separate
**Manage copy** links. The comparison tray held four. The [single editor](../../../apps/web/src/library/copies-page.tsx)
could change a location but also submitted other fields from the draft. Opening
it twelve times would discard the convenient list of already checked IDs.

The [native update](../../../services/kernel/src/library/application/copies.ts)
already admits a partial update under the owner's existing permission and checks
the revision under lock. The [Web save](../../../apps/web/src/library/copies-read.ts)
now accepts an exact location edit. The original ID stays in the path, the
request key travels in the header, and the body contains revision and location.
No note, condition, collection, reading state or loan belongs in this edit.

The paused check is the handoff. Select a copy by its note and ID, turn the
page and repeat. Twelve is a box-sized review limit for this workflow, independent
of the inventory page size. Cancel to revise the selection. The review checks
the original IDs, observed revisions, Subjects, shelf and current loan summaries.
A later loan can still start independently. Each ready copy gets its own save
only after the reader confirms the eligible count.

## A lost reply can mean two things

The [synthetic shelf](../../../apps/web/src/kernel/fake/shelf-walk.ts) exercises
two outcomes with the same apparent interruption. In one, the pencil-sketch
copy reached South before the reply was lost. In the other, the foldout map
never left North. Treating both as failures would invite a duplicate write.
Treating both as successes would leave the catalogue wrong.

In **Move Shelf**, keyboard and touch both selected six copies on each of two
pages. Cancelling the review kept all twelve selections. Reviewing again and
confirming moved twelve. The signed loan and spare stayed at North, while South
held the twelve plus its existing green jacket. Enough digital records remained
at North to keep the same continuation. Counting the old second page would
have added six books already moved south. Returning to page one set those
observations aside. Rereading the now empty second page kept the total at two.

In **Interrupted Move**, one withheld copy left eleven eligible. Seven returned
saved receipts, one edit was rejected, the owner-stamp copy changed and two
saves were unconfirmed. The leave prompt protected the original retry details.
Rechecking found the pencil sketch at South. Only the rejected edit and the
foldout map could be confirmed again. The fixture accepts the latter only under
its original request key. Ten of the twelve ended at South. The changed and
withheld copies still needed attention at North.

These were Web visits at 1280 and 390 pixels with synthetic reads and writes.
They exercise the controls, request shape and recovery choices. They provide
no evidence of production throughput, a hardware scan or a durable moving list.
