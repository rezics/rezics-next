---
title: "Cite"
description: "Choose the right edition or recording, add a location and build a bibliography to use anywhere."
---

Open **Cite** at `/cite` and search for a title, ISBN or public REZICS entry link. If
you already have the record open, choose **Subject views and actions** → **Cite this
entry**. Copy a single citation there or open that record in Cite. Only the public entry
ID travels with the link. Enter your location in the tool where you will use it.

## Pick the source you used

Choose **Edition** to narrow a book title or **Recording** for a performance.
A title or ISBN can match several records. Check the format, language and short
ID, then open a match to verify the publisher, date or recording artist. A search
result can become unavailable before you open it.

If the ISBN lookup is incomplete, try the title or paste the public entry link.
Use a plain Global entry link without filters. Cite checks that the edition you
open still has the ISBN you searched for.

**Facts with references by field** shows how many displayed statements for each field
have at least one visible reference. For example, 1 / 2 under Artist means only one
of two artist statements has a reference. Open [Sources](sources.md) to see the
evidence for each credit. Check any missing details yourself.

## Build and revise your list

1. Add a location such as “ch. II, pp. 38–39” or “01:43”. The preview identifies
   it as yours. Leave the field empty to cite the whole entry.
2. Choose **Add citation** or press Enter in the location field. Choose **Cite again**
   to add another location in the same source. A list holds up to 12 citations.
3. Choose **Edit** to correct the location, or **Change source** to replace an
   edition. Edit or clear the old location, or choose **Use the same location**
   after checking the new copy. Save your changes. The arrows move
   a citation by one position. You can undo the last removal.

## Add missing book authors

If a book has no author credit, check the title page of your copy. Choose **Add author**
and enter the family and given names separately. For an organization or a name that
should stay together, choose **Add group or single name**. Use the arrows to match
the printed order. Check the preview, then add or save the citation.

These names appear in the project and exports for every passage from this book.
Other editions and the public catalogue stay unchanged. The text marks your additions.
Choose **Edit** on any of those passages to change the names or remove them all.
**Cancel** discards the current edit. For more than eight authors or a list exceeding
1 KiB, enter the complete list in your citation manager.

If the public record later supplies authors, compare them with your copy. Remove your
additions and save to use the current credits. Keep a saved project if you need more
time to investigate.

## Export or return later

**Check & export** reads the public records again. If a record changed, review
its new details and save to accept them. If it is unavailable, retry, replace
or remove it. You can keep the location in a saved project while you investigate.

### Copy a list with locations

Choose **Plain text** and optionally turn on **Number the entries**. Review your
locations before sharing. Copy the bibliography, select the preview for manual
copying or download `bibliography.txt`. The links open current catalogue entries.
The text records the revisions you saw.

### Cite passages in a document

1. Choose **In text**. Select the passages for one sentence. Check the edition
   before copying, especially when two books have the same title.
2. Choose **Copy citation** and paste it into your sentence. For example, pages
   10 and 45 of the same edition give `[1, p. 10] [1, p. 45]`. A recording might
   give `[2, 01:43]`. **Clear selection** starts another sentence.
3. Open **Matching bibliography**. Copy or download the list for the end of your
   document. It includes every source once, even if you selected only one passage.
   Follow **Sources** in the text to check the current evidence for an entry.

Numbers follow each source’s first appearance in your list. A second edition
gets its own number. **Number the entries** in **Plain text** numbers individual
citations instead. Keep each citation with its matching list.

After editing or reordering, check and export again. Replace pasted text in your
document, since the numbers may have changed. The project keeps your locations.
The selection for a sentence lasts only for the current preview.

### Take sources to a citation manager

1. Choose **CSL-JSON**. Check the source count. Two page references to one edition
   and a timestamp in a recording give you three citations and two sources.
2. Expand **Incomplete records** if shown. Check the listed fields against your
   copy. Choose **Add author** on a book to supply a missing byline. Saving brings
   you back to the checked export. A translator keeps that role.
   For entries outside Books, editions and music recordings, Cite exports the
   catalogue webpage itself.
3. Choose **Download .csl.json** and import `bibliography.csl.json` as CSL-JSON
   in your citation manager. **Copy CSL-JSON** gives you the same data for a tool
   that accepts clipboard imports. If copying fails, select the preview manually.
4. Check the imported names, roles and dates. Choose a citation style in your
   manager. Some tools and styles omit details such as performer credits.

The file lists each record once, in order of first citation. Different editions
and performances keep their own IDs, even when their titles match. A book’s
total page count describes that edition. Your page, chapter or timestamp belongs
to the passage you cited. Keep the text or project to enter those locations when
you cite the source in your document.

### Resume in Cite

Use **Save project** and keep `citations.rezics.json` private.
On an empty Cite page, choose **Open project**. The browser reads the file locally
and requests each current public record by ID. The file retains your order,
numbering choice, locations, authors you added and observed revisions. Entries awaiting review stay
marked. The file contains no catalogue text. Add or save your current edit before
leaving or changing accounts.

## Export a selection from a trusted host

Call [`prepareCiteExport`](../../../apps/web/src/features/catalogue/cite/project.ts)
with the user's selected UTF-8 project bytes (up to 32 KiB) or an explicitly
selected `CiteSelection`. The latter has `numbered` and 1–12 ordered `citations`.
Each row carries `id`, observed `revision` and `location`. Repeat the same ordered
`authors` on every row for that book. Keep any `review` flags and prior `source`
values when passing a selection back.

```ts
import { prepareCiteExport } from './apps/web/src/features/catalogue/cite/project';

const result = await prepareCiteExport(selectedBytes, { origin, read, signal });
if (result.state === 'ready') {
  const { bibliography, csl } = result;
  showPreview(bibliography.text);
  if (csl.text) offerDownload('bibliography.csl.json', csl.text);
}
```

The host supplies a trusted HTTP(S) origin without a trailing slash and a
`read(id, signal)` callback. Return the current anonymous, released Global
`Source` for that exact ID with site-relative links, or `null` if unavailable.
Cite requests each distinct ID once per call, with at most two reads in flight.
Only IDs go to the reader. The function has no tab, account, clipboard or file
access. It uses English labels unless the host supplies `labels`.

- **`ready`** gives the plain list, ordered `bibliography.inline.markers` and
  their matching `bibliography.inline.text`. Check each preview's `shortened`
  flag for omitted details. `csl.text` excludes locations. If structured data
  exceeded the limit, `csl.oversized` identifies the first affected position.
- **`review`** withholds every formatted export. Use the one-based positions in
  `issues` to inspect `selection.citations`. Retry a missing read. For changed
  or pending rows, have the reader check the current source and location before
  adopting `source.revision` and clearing `review`. Resolve an author conflict
  across all passages of that book. Call again with the updated selection.
- **`invalid-selection`** or **`invalid-origin`** requires correcting the input
  before any public read. For **`cancelled`** or **`unavailable`**, keep the
  original selection and retry with a fresh signal or corrected source data.

Both `ready` and `review` return the ordered `selection` and a private `project`
string for reopening in Cite. An in-memory selection can detect a change in
public details at the same revision. A saved project retains revisions and
review flags but carries no previous catalogue details for that comparison.
Prepare each export afresh. Save or share only the output the user authorized.
