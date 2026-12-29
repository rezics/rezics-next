# Which editions still need a session count?

[Current contract](../../capabilities/knowledge/research-table.md#fill-a-property-on-checked-records)

**Fill unanswered questions on explicitly checked records.** A reader has
confirmed three sessions for two editions of *The crossing*. A diary with
the same title has a recorded zero. That zero says the group never discussed
it. Replacing it would change what the reader can claim. Extend the
[status review](boardbatch.md) so that it keeps both the checked numbers
and the distinction between missing and known answers.

## Three ways to repeat a value

I read the public guides and inspected the tagged source below. These are
documented interactions and implementation details. I did not enter an
external workspace. The decisions for Notes are my interpretation.

- **Notion** offers a property menu after checking multiple rows in
  [Table view](https://www.notion.com/help/tables). The Name header can
  select the entire database. [Database properties](https://www.notion.com/help/database-properties)
  distinguishes editing a value from changing the definition or options.
  Keep the field choice with the review. An editor working from a board
  should have the same control. Leave new properties and changes to the
  options with the property editor. Neither reading a filtered group nor
  selecting a page should authorize a whole-file change.
- **Grist** documents filling a [table range](https://support.getgrist.com/widget-table/)
  from the top row. In Grist Core v1.6.0, the
  [grid command](https://github.com/gristlabs/grist-core/blob/v1.6.0/app/client/components/GridView.js#L338)
  passes its selection to [fillSelectionDown](https://github.com/gristlabs/grist-core/blob/v1.6.0/app/client/lib/tableUtil.ts#L182-L198)
  ([Apache 2.0](https://github.com/gristlabs/grist-core/blob/v1.6.0/LICENSE.txt)).
  It filters out nonnumeric row IDs and formula columns, then repeats each
  first-row value for the chosen IDs in one bulk update. Use a single
  reversible change here. Inferring the value from the first selected row
  would copy zero to both editions when the diary comes first.
- **OpenRefine** describes [filling blanks in a record](https://openrefine.org/docs/manual/cellediting#fill-down-and-blank-down).
  In [3.9.3 FillDownOperation](https://github.com/OpenRefine/OpenRefine/blob/3.9.3/main/src/com/google/refine/operations/cell/FillDownOperation.java#L107-L121)
  ([BSD 3-Clause](https://github.com/OpenRefine/OpenRefine/blob/3.9.3/LICENSE.txt)),
  the visitor remembers a preceding nonblank cell and resets that memory
  at record boundaries in records mode. Borrow the distinction between
  a blank and a known value. Two adjacent research records can concern
  different books. Ask for the value even when all their titles match.

## Try the exception before committing

In the local [Reading Groups example](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx),
check #1, #2 and #3, then #13 and #14 on page two. Select **Unread logs**.
The registry entry #3 is still checked outside this view. Return to page
two and choose **Review selection**. Set **Sessions** to 3. One record
already says 3 and one says 0. The registry and both logs are blank.

Uncheck the registry in review. The two remaining proposed changes belong
to sources 00017 and 00018. Keep the zero, apply and undo. Try **Reading
group** instead. If the diary really changed from Tuesday to Friday,
include it and explicitly replace that answer. To classify the logs, choose
**Properties · Status**. Its literal option **#3 · No value** has an
identity distinct from an unanswered question and leaves reading progress
alone. A JSON copy keeps the typed answers. A new visit starts without
the old proposal or undo history.

The [local review](../../../apps/web/src/knowledge/table/batch.tsx)
can inspect every checked number in a file of at most 200 records.
Recomputing one filtered order reveals a second consequence. If a saved
view requires at least one session, filling blank counts can bring
previously hidden records into the view. Confirm that scope before
applying, even if the preview shows them becoming visible.

**Reverse the recommendation** for an archive where each nonblank code
starts a run of continuation rows. Suppose A is followed by two blanks
and B by three. One checked fill of A across the five blanks silently
mislabels the final three. Keep the source order and use a record-aware
fill after verifying its boundaries, or handle each group separately.
The local review cannot infer membership or verify the researcher's claim.
