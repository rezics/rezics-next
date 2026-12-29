# Cite exports

The [Cite guide](../../../../../../docs/products/knowledge/cite.md) describes the reader's
workflow. The Web workspace and a trusted host use the same [project checks](project.ts),
[author rules](authors.ts), [public source](source.ts) and [formatters](render.ts).

## Video passages

A citation row can include `video`, a [video reference](../../../../../../packages/document/README.md#video-references)
whose `subjectId` equals the row ID. Set a `sourceId` for a fixed publication or watch statement,
a `timelineId` for a cut, or both. Times and an exact package require a timeline.
Omit `video` to follow the work. Project admission, merging and ordering distinguish source,
timeline, package and millisecond interval alongside the free-text `location`. The public reader checks
each distinct work once. An unavailable work or a change to an ineligible type requires review.
Exports do not fetch delivery metadata. The player checks the selected cut at the destination.

## Export a selection from a trusted host

Use Bun with workspace dependencies installed. Bind both origins and the locale in
the host. Pass only the user's selected UTF-8 `citations.rezics.json` bytes (up to
32 KiB) or their selected in-memory bibliography. These imports assume a file
at the repository root.

```ts
import { prepareCiteExport, type CiteSelection } from './apps/web/src/features/catalogue/cite/project';
import { createCiteReader } from './apps/web/src/features/catalogue/cite/sdk';

// The host supplies the selection, both origins and the cancellation signal.
const selection: Uint8Array | CiteSelection = selectedProject;
const read = createCiteReader({ kernelOrigin, locale: 'en' });
const result = await prepareCiteExport(selection, { origin: webOrigin, read, signal });

if (result.state === 'ready') {
  showPreview(result.bibliography.text);
  if (result.csl.text) offerDownload('bibliography.csl.json', result.csl.text);
} else if (result.state === 'review') {
  showReview(result.selection, result.issues);
}
```

A `CiteSelection` contains `numbered` and 1–12 ordered `citations`. Each row has
an `id`, observed `revision` and `location`. Repeat the same ordered `authors` on
every row for that book. Preserve `review` flags and previous `source` values
when passing the selection back. A work, location and video reference can appear together only once.

Optional `chapters` gives the order of actual citations. With three saved
passages, this example cites passage 3 first, repeats passage 1 and leaves
passage 2 available for later.

```ts
const chapters = [
  { title: 'Case study', passages: [3, 1] },
  { title: 'Conclusion', passages: [1] },
];
```

Use 1–12 chapters with single-line titles
of up to 48 UTF-16 units (empty is valid) and 1–60 one-based positions in total.
[Validate](chapters.ts) positions before any reads. The added compact JSON takes
under 3 KiB within the 32 KiB project limit.
Remap these positions when moving saved rows. Omit `chapters` to cite each
passage once in list order.

Only cited IDs are refreshed for export. An unused row in `selection` can
retain previous input. Read fresh output from `bibliography`. Its markers,
source positions and structured size issues follow the expanded order.
Review issues keep their one-based saved positions for correction. Download
the returned `project` to preserve all rows and chapters.

### Authority and currentness

[`createCiteReader`](sdk.ts) requires a canonical HTTP(S) origin without a trailing
slash and a [supported Web locale](../../../../project.inlang/settings.json).
Invalid configuration throws `TypeError` before any read. Use a separate trusted
Web origin for exported links. Text labels default to English. A host may supply
localized `labels` alongside `read`.

For each distinct cited ID, [`readPublicOverview`](../public-overview.ts) reads just
that anonymous Global overview with the locale's request languages. Each read
gets a fresh client, no credentials, no redirects and a 15-second deadline.
There are at most two reads in flight. Pass an abort signal for the whole batch.
Private locations and author additions stay local. There is no file, clipboard,
tab or account access.

[`publicSource`](source.ts) checks the exact Subject, context, released type and
digest. It uses the delivered catalogue definitions and the same [direction,
rank and spoiler rules](../literary-reader/edition-citation.ts) as Web. An absent
descriptor or missing definitions leave that source unavailable. This reader
never requests another release or follows a merged ID. A custom `ReadSource`
must enforce the same anonymous public disclosure and return only the current
projection or `null`.

### Results and recovery

- **`ready`** gives the plain list in `bibliography.text`, ordered `bibliography.inline.markers` and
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

### Print book notes

For the [Chicago note workflow](../../../../../../docs/products/knowledge/cite.md#paste-a-chicago-book-note),
pass the entire fresh `ready` bibliography to [chicagoNote](chicago.ts).
The second argument is a zero-based occurrence, including repetitions.
Out-of-range positions throw `RangeError`. The returned `first` position is
one-based for display. Never infer it from the order of unique sources.

```ts
import { chicagoNote } from './apps/web/src/features/catalogue/cite/chicago';

if (result.state === 'ready') {
  const note = chicagoNote(result.bibliography, 0);
  if (note.issue) showProblem(note.issue);
  else showPreview(note.text);
}
```

Render `parts.before`, italic `parts.title` and `parts.after` as text nodes
when rich text is available. Ask the writer to verify the printing, title,
credits and earlier use. Set `full: true` for a fresh first mention.
To cite the same passage again, keep its index and set `priorFullNote: true`
only when the writer confirms an earlier full citation of this edition.
The first eligible position otherwise defaults to full. The result's
`repeated` describes earlier eligible positions in the list, while `short`
identifies the actual form. Ambiguity and `full: true` take precedence.
A short form with `needsShortAuthor` requires the writer's `shortAuthor`.
An empty required field gives `incomplete`. An unrelated short byline gives
`name`. A conflicting short title gives `collision`. Ask the writer to
correct the wording or use a full note. Each issue withholds that note only.

The optional fourth argument is a map from exact Subject ID to
`EditionWording`. Keep one map per ready result in memory. Only after
explicit review of a successful note, record `title` in the matching
`full` or `short` entry. Include `shortAuthor: note.who` for a short
note with `needsShortAuthor`. Clear by deleting the corresponding form.
Keep drafts separate by form and discard both on passage change. Discard
the entire map on exit, expiry, selection change or recheck, even for
unchanged IDs.
Never project a location into the book's page count or save preview edits
as catalogue data.

## Write a private outline in Notes

[Write in Notes](../../../../../../docs/products/knowledge/cite.md#write-from-selected-chapters-in-notes)
is an account action separate from exporting a selection. [Review](outline-review.tsx)
starts a fresh check of the project's placed passages. Keep the same two-minute
preview lifetime. The [numbering comparison](../../../../../../docs/research/product-visits/citewriting.md)
shows why filtering the finished bibliography can misidentify an edition. Omitting a chapter or occurrence excludes its text and any
otherwise unused source from [both markers and references](outline.ts).
A saved list without chapters acts as one section. An unreviewed citation blocks
the selection only while included. Correct the saved passage in Cite.

The title (160 UTF-16 units) and an optional opening paragraph per included
chapter (2,048 units each) stay in the review. Only the explicit save converts
preview blocks to native text. No Markdown parser, project file, private record
address, generated commands or account identifiers belong in the memo body.
Keep the public catalogue links shown in the references. Validate the entire
normalized document with [memoChange](../../../knowledge/memo.ts) before preparing
a binding. A failed validation sends nothing.

[Admission](memo-action.tsx) requires create, read and revise for the current
owner. Follow the [memo lifecycle](../../../knowledge/writing.md#capture-a-memo).
An uncertain result retains exactly one frozen intent and key above the dialog.
A receipt permits opening the saved memo via the short-lived return helper.
Changing owner, credential, locale or admission retires the action. The Cite
project and the memo remain independent after creation.
