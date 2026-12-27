# Cite exports

The [Cite guide](../../../../../../docs/products/knowledge/cite.md) describes the reader's
workflow. The Web workspace and a trusted host use the same [project checks](project.ts),
[author rules](authors.ts), [public source](source.ts) and [formatters](render.ts).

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
when passing the selection back. An ID and location pair can appear only once.

### Authority and currentness

[`createCiteReader`](sdk.ts) requires a canonical HTTP(S) origin without a trailing
slash and a [supported Web locale](../../../../project.inlang/settings.json).
Invalid configuration throws `TypeError` before any read. Use a separate trusted
Web origin for exported links. Text labels default to English. A host may supply
localized `labels` alongside `read`.

For each distinct ID, [`readPublicOverview`](../public-overview.ts) reads just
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
