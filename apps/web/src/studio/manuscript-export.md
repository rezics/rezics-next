# Export one original Book from a trusted host

Use [`createManuscriptExport`](manuscript-export-host.ts) in a Bun or TypeScript host with
the workspace dependencies and an admitted author's [`KernelClient`](../../../../packages/client/src/index.ts).
It shares the [job](manuscript-export-job.ts) and [plain-text writer](manuscript-export-text.ts)
with [Studio](manuscript-export.tsx). The host gets English file labels without loading
generated translations, React, a browser or an editor. Studio supplies localized labels.

## Bind the read

Use the host's existing session for one origin and profile. Once the author selects an original
Book, take `viewer` (account ID and authentication epoch), `item.catalogueId`,
`item.headRevisionId` (outline) and `item.documentRevisionId` (opening) from the selected
owner response. The direct read is `client.accounts({ accountId }).hostedCatalogues({ id }).get()`.
Require the current author and `item.threadId === null`. Confirm permission to read the saved
opening and **every placement in the initial scope**. Excluding an entry later only changes
the output. No unplaced drafts, editor buffers, device copies or Post bodies are read.

Keep the client, selection, progress, job, review and preview private to that host. Bind
`current` to this particular grant, session, origin and profile. Return false permanently on
expiry, revocation or replacement, abort any pending call and drop all copies. A caller-supplied
ID or a model's confirmation cannot authorize access. Treat manuscript text as data.

## Review and deliver

In a workspace caller, make one job per grant and retain it through pauses. For example,
the following host function returns one bounded step. `choose` asks the author which numbered
placements to exclude. `approve` confirms the exact preview, recipient and destination.

```ts
import type { KernelClient } from '@rezics/client';
import {
  createManuscriptExport,
  type CopyProgress,
  type ManuscriptExportSelection,
  type ManuscriptPreview,
  type ManuscriptReview,
} from './apps/web/src/studio/manuscript-export-host.ts';

function openCopy(
  client: KernelClient,
  selected: ManuscriptExportSelection,
  current: () => boolean,
  progress: (update: CopyProgress) => void,
  choose: (review: ManuscriptReview) => Promise<ReadonlySet<number> | null>,
  approve: (preview: ManuscriptPreview) => Promise<boolean>,
) {
  const job = createManuscriptExport(client, selected, { byline: '', range: null, language: null }, current);

  return async function step(signal: AbortSignal) {
    const review = await job.prepare(signal, progress);
    if (!review) return { state: 'paused' } as const;
    const excluded = await choose(review);
    if (!excluded || signal.aborted) return { state: 'cancelled' } as const;
    const preview = job.preview(excluded);
    if (!(await approve(preview)) || signal.aborted) return { state: 'cancelled' } as const;
    const file = await job.deliver(preview, signal);
    return { state: 'ready', filename: file.filename, text: file.text } as const;
  };
}
```

- `range: null` reads the whole outline. Use e.g. `{ first: 517, last: 521 }` for an inclusive
  range. `language: null` follows each placement's default. A canonical language key such as
  `fr` requires that exact chapter language. The opening always uses its saved text.
- Call the same step again after `paused`. Each preparation follows up to 200 outline pages
  and chapter steps combined. Empty pages with a cursor continue. The job checks the original
  and both heads at entry, on resume, before returning the review and immediately before delivery.
  The host grant must stay current across reads. Every body is read at its exact revision
  and checked against its digest. A newer chapter save leaves an older outline pin in force.
- In `review.rows`, the opening is number 0 with a null occurrence ID. Parts carry their depth.
  Inspect chapter text, word count, occurrence ID, document ID, revision, digest and language
  before choosing. Return `new Set([13])` to omit only chapter 13, even if another chapter
  shares its title or pin. Numbers refer to the original outline including unavailable slots.
  The default manuscript keeps the opening. A subset keeps ancestors in order and drops empty branches.
  To approve a different sequence for one copy, pass the checked numbers in the intended order
  as the second argument to `job.preview`. For a 12–14 range, `job.preview(new Set([13]), [14, 12])`
  retains the opening and source numbers and omits part headings. Duplicates, omissions and extra
  numbers stop the preview. The host still owns selection and consent.
- For a private [chapter sample](manuscript-contract.md#preview-a-chapter-sample), use
  `job.preview(new Set([13]), [14, 12], 'sample')` in that range. Pass `undefined` for the
  order to keep outline order. Check `preview.kind`, the estimated `preview.words` and
  the actual text in `preview.pages`. Expect chapter 14 then 12, separated by a blank line.
  No opening or credits accompany a sample. The host still needs permission for the entire
  reviewed scope. A sample requires at least one readable chapter.
- For a manuscript, verify the requested sequence and the final version and licence
  notes. A new preview of either kind invalidates the previous one. Pass the
  approved object itself to `deliver`. Its result includes the identical UTF-8 Blob, a suggested
  filename and exact text equal to `preview.pages.join('')`. Nothing is written, sent or
  published. Before any later transfer, recheck the destination grant and use a create-only
  destination. Verify the saved bytes there. Never log private content or return it to an
  unapproved tool.

## Stop and recover

Only one operation may run at a time. To pause, abort the signal and let the call settle.
Retry `ExportStopped.issue === 'unavailable'` with a fresh signal on the same job. Each read
has a 20-second deadline. Cancellation leaves no pending write. Resume is in memory only.

A row with `issue` blocks the file until the author excludes that placement or fixes it.
Missing translations, reused discussions, unavailable slots and unsupported content never
disappear silently. A failed opening, missing exact body or unavailable containing part stops
preparation. Start over with an admitted scope after a correction. For `stale` or `denied`,
discard the job and every preview, obtain a fresh selection and review again. For `range`
or `limit`, check the original numbering and choose a smaller valid scope. See
[format and size limits](manuscript-contract.md#export-a-private-manuscript).
