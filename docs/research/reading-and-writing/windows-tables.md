# Can a researcher get from a row back to the same note?

[Current contract](../../capabilities/knowledge/research-table.md)

A researcher has two records of *Letters from the islands*. Only Rivera’s edition
mentions an extra stop. After renaming the note about the stop, can the researcher
open the right passage from the row, see which rows cite it and repeat that trip on
a second Windows computer?

**At revision `d09ffd07e7`, the private table preserved the finding without a
note link.** See [the follow-up visit](../product-visits/rowlinks.md) for live
and exact notebook references in the current file. In the earlier visit, selecting
the title opens the row editor. Source is text, even when it looks like a note
address. For a claim that depends on a particular passage, use an exact
[managed reference in a saved note](../../capabilities/knowledge/references.md#reference-and-mathematical-meaning).
The [comparison of table views](../product-visits/tableviews.md) covers ranking and
grouping. This study asks what the link would have to preserve.

## Where the note lives

In the public Notion [Reading list](https://notion.notion.site/77dd69d1250d4d48b3bfe6a74356d503?v=38bbe9bdfaf7436a97ff9420756688c6),
I switched from **list** to [**design**](https://notion.notion.site/77dd69d1250d4d48b3bfe6a74356d503?v=2200266d29e849538d16f12fa212fa0a).
*Design in Tech Report* appeared in both, alongside separate URL and note columns.
That shows a view change. The following distinctions come from Notion’s manuals.

- The [record itself is a page](https://www.notion.com/help/intro-to-databases).
  The writer can keep prose underneath its properties.
- For a separate note, [mention its page](https://www.notion.com/help/comments-mentions-and-reminders)
  inside that prose. A rename updates the mention. The note’s
  [backlinks](https://www.notion.com/help/create-links-and-backlinks) expose the
  referring page only to readers with access.
- For a column of related notes, use a [relation](https://www.notion.com/help/relations-and-rollups).
  Between different databases the reverse column is optional and off by default.
  The [API value](https://developers.notion.com/reference/page-property-values)
  identifies target pages by ID. Neither a page mention nor a relation by itself
  says which historical paragraph supported the claim.

In Baserow’s [Book Catalog](https://baserow.io/templates/book-catalog), **Personal notes**
belongs to the book row. **Publishers → Books** is a linked field. These support
different tasks. A short finding can stay inside the book. For one note cited by
several books, try a second table called Notes and a
[Link to table](https://baserow.io/user-docs/link-to-table-field) field. Selecting a
linked token opens the target row over the current one. Keep the default reciprocal
field to see the books from the note. Suppressing it removes that route. Changing
the [primary field](https://baserow.io/user-docs/primary-field) changes the labels in
linked rows. Baserow permits repeated labels by default.

## What comes back

**Notion.** [Markdown & CSV](https://www.notion.com/help/export-your-content) can
supply a full-page database CSV and Markdown for included subpages. I expanded
**Can I export or import relations?** in the
[relations guide](https://www.notion.com/help/relations-and-rollups). The CSV carries
URLs as text. Reimporting it does not reconstruct the relations. Even inside Notion,
[restoring a database version](https://www.notion.com/help/duplicate-delete-and-restore-content)
restores pages and properties while page bodies require individual restores.
Change both a conclusion in a property and the paragraph supporting it. Rolling back
only the database can pair yesterday’s conclusion with today’s paragraph.

**Baserow.** A [view export](https://baserow.io/user-docs/export-tables) can omit
filtered books. Even exporting the entire table can leave just a displayed value
or identifier for a linked note. For transfer, select the database containing both
tables in a [workspace ZIP](https://baserow.io/user-docs/export-workspaces) with
**Export structure only** cleared. Membership and permissions need separate setup.
A [snapshot](https://baserow.io/user-docs/snapshots) serves a different operation,
returning an application or database to an earlier state.

### Why matching names can silently change the source

Follow [Baserow 3.0.2](https://gitlab.com/baserow/baserow/-/tags/3.0.2)
([MIT Expat for the open source edition](https://gitlab.com/baserow/baserow/-/blob/e3102580cee4743e93091f35533f92191ecdb29a/LICENSE)).
Give two Notes rows the primary text *Crossing*. In query order they are 7 and
19. A book links only to 19.

1. The [display export](https://gitlab.com/baserow/baserow/-/blob/e3102580cee4743e93091f35533f92191ecdb29a/backend/src/baserow/contrib/database/fields/field_types.py#L3769-3781)
   can give both targets the same text. Feed that text to the
   [name lookup](https://gitlab.com/baserow/baserow/-/blob/e3102580cee4743e93091f35533f92191ecdb29a/backend/src/baserow/contrib/database/fields/field_types.py#L3708-3757).
   It traverses results in reverse when building a name-to-ID map. Row 7 wins.
   A missing name would raise an error, but this wrong match looks successful.
   This traces a particular text input path. Other importers may handle conflicts differently.
2. The [database serializer](https://gitlab.com/baserow/baserow/-/blob/e3102580cee4743e93091f35533f92191ecdb29a/backend/src/baserow/contrib/database/application_types.py#L321-347)
   records row IDs. The [link serializer](https://gitlab.com/baserow/baserow/-/blob/e3102580cee4743e93091f35533f92191ecdb29a/backend/src/baserow/contrib/database/fields/field_types.py#L4569-4610)
   reads pairs of IDs, omits trashed targets and reconstructs the links from IDs.
   On import [table and field IDs are mapped](https://gitlab.com/baserow/baserow/-/blob/e3102580cee4743e93091f35533f92191ecdb29a/backend/src/baserow/contrib/database/fields/field_types.py#L4492-4536)
   while [rows use their serialized numbers](https://gitlab.com/baserow/baserow/-/blob/e3102580cee4743e93091f35533f92191ecdb29a/backend/src/baserow/contrib/database/application_types.py#L936-969).
   The two live targets are distinguishable even if both titles still read *Crossing*.
   A bare 19 outside that table has no such guarantee.

## Repeat with the REZICS file

Trace [Reopened Board](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx)
at REZICS revision `d09ffd07e7`. The following results come from tracing the Web
and Kernel code. I inspected public templates, manuals and source. Private edits,
live restores and native Windows behaviour remain unverified.

1. Open **Source register**. Sato is #1 and Rivera is #2. Select #2 and change its
   title to *Rivera’s crossing*. Put the synthetic locator `note:extra-stop` in
   Source. Apply. The [row control](../../../apps/web/src/knowledge/table/views.tsx)
   opens #2 again. The locator has no action. Renaming a separate note cannot
   update that text or create a [backlink](../../capabilities/knowledge/references.md#backlinks-to-a-saved-revision).
2. Rename **Evidence** to **Source type**. In **Witness accounts**, #2 still has
   **Indirect** under the same group key `p2`. Try replacing the option
   **Indirect** with **Retold**. The [property editor](../../../apps/web/src/knowledge/table/properties.tsx)
   rejects removal of a used value. A field name is a label. A choice string is
   stored data. Deleting an unused field can even free its key for another question.
3. Keep **Witness accounts** as the first saved view. **Keep a copy → Download JSON**,
   then open the file in a fresh visit. #14 is outside that count filter. Switch to
   **Source register** and find it on page two. Check #2’s finding and the renamed
   property too. The [file controls](../../../apps/web/src/knowledge/table/files.tsx)
   pass the whole table through the [reader](../../../apps/web/src/knowledge/table/records.ts).
   Add a hypothetical `noteId` to #14 in a disposable copy. Even this hidden row
   should prevent opening the altered file. The [workspace](../../../apps/web/src/knowledge/table/workspace.tsx)
   replaces the table only after review. It never joins files by record number.

## What would change the recommendation?

Suppose two rows must cite different passages of one independently editable note.
Copying the text into each finding loses the source of later corrections.
Giving each row its own page still leaves the shared source to identify. For a future
[notebook-local table](../../capabilities/knowledge/README.md#release-priorities), compare a
live link with an exact citation. Make the return path identify the table, row
and occurrence, even after a rename. Recheck access before showing a title in
either direction. Never resolve a missing target by title.

Use the existing [notebook restore](../../capabilities/knowledge/references.md#restore-authoring-files)
as a control where portability is enabled. Save a note citing both Rivera’s
current document and a passage from revision 1. Change Rivera’s note to revision 2.
Back up both notes and restore them together. The
[restore mapper](../../../services/kernel/src/content/knowledge-restore-portable.ts)
redirects the live link to the new document. Revision 1 is outside the saved heads
and stays external. Repeat with an exact citation to the included revision 2 and
its matching block. That citation should follow the new revision and block.
Loss of access to the original exposes the difference. Check the incoming
citation from the restored revision’s history. That search covers saved sources
in one owned notebook. It cannot discover independent table files on another
computer. A promise to find every citing row would need an explicit collection
of tables and a way to continue beyond the first page of authorized results.
