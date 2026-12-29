# From a week of river memos to a count

[Current contract](../../capabilities/knowledge/research-table.md)

A writer visits two stations at dawn and records the station, the number
of fish and a short note. On Friday they want the largest counts first
and the total for the observations they trust. The writing already exists.
Asking the writer to type each answer into a second form introduces another
chance to transpose the stations or lose a zero.

## When the field exists before the answer

[Notion Forms](https://www.notion.com/help/forms) connects each question
to a database property. A writer can start from an existing database,
make a question required and change its label together with the property
name. That link gives a renamed question continuity across submissions.

[Airtable’s form builder](https://support.airtable.com/docs/building-and-sharing-forms-in-airtable)
lets a team collect records from people who can use a shared form. Its
interface record creation option serves people with editing access.
A coordinator who needs readings from several volunteers benefits from
choosing the audience and destination before the first outing.

In [Grist’s form view at v1.6.0](https://github.com/gristlabs/grist-core/blob/v1.6.0/app/client/components/Forms/FormView.ts)
the layout is checked against field IDs from the view section. The field
list also filters out attachments and ordinary formula columns. The form
can therefore decide what the respondent may fill using the underlying
table. This comparison covers the public guides and [Apache-2.0 source](https://github.com/gristlabs/grist-core/blob/v1.6.0/LICENSE.txt).
It does not cover submitting to a live shared workspace.

## When the writing came first

The [Notes template](../../../apps/web/src/knowledge/writing.md#start-a-report-with-blank-fields)
makes editable text. Its [JSON export](../../../apps/web/src/knowledge/memo-portability.md)
preserves that text and the memo’s dates. It carries no link between a
question and a table property. Even an exact match to the template layout
cannot establish how the writer created the memo.

In **Notes → Research table**, open the import panel and select
**Choose memo JSON**. Read one local export of up to ten memos at a time.
Use one review to decide which observations belong together and another
to choose what they mean in this table. The writer sees each heading,
capture and save time alongside its answers. In an empty table the observation
time starts as Title. All answer columns start skipped. Naming a new count property
is a deliberate choice. A colon in an answer such as *Gate: open* stays
inside that answer.

The [river surveys](../../../apps/web/src/stories/content/knowledge/river-surveys.ts)
give a repeatable example.

| File position | Evidence | Decision |
| --- | --- | --- |
| 1 and 2 | Both say May 1 at 06:30. The north station has 2 fish, the south 12. The first memo was captured May 10. | Keep both with the written time and separate station names. |
| 3 and 4 | A recorded 0 and a field still showing `___` | Count the first as known and the second as blank. |
| 5 | The writer entered *about 4*. | Check the counter before entering 4. Without a reading, skip the row or keep the estimate as text. |
| 6 | Same heading and answers as 1 | Leave it unchecked if it repeats the same observation. Keeping both adds 2 to the sum. |
| 7 | Same heading as 5 but **Nests** replaces **Fish** | Review separately. The second column now measures something else. |
| 8 to 10 | Repeated **Station**, hidden writing, extra prose | Leave these memos out as whole records. |

With a confirmed 4, descending order is 12, 4, 2, 0, blank. The sum of
18 covers four of the five records. Follow that number to the South
observation and correct 12 to 13. A reopened table JSON gives 19, with
one blank still visible. The memo file retains the earlier reading.

## Where this breaks down

Suppose both stations start recording fish per hour under the old **Fish**
label. All prompts and their order still agree. Adding these rates to
the earlier head counts gives a plausible, meaningless sum. Keep them in
different properties or tables. An agreed form with explicit units and
controlled fields is stronger when a group changes its method. Even a
stable field ID cannot tell whether two people counted the same shoal.
The writer remains responsible for that call. For a corrected export,
[compare the identifying fields](updategrid.md) before changing a count.
The table keeps no live connection to the memos.
