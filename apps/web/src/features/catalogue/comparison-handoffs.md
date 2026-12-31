# Comparison evidence and exports

Start with [two public entries](README.md#comparing-two-entries). On the standalone Global
page, readers can ask about selected statements or save the displayed table as text.
A trusted host can also prepare and recheck the text through the SDK.

## Ask about comparison evidence

[Ask assistant](subject-comparison/research-visit.tsx) uses the active table on the standalone
Global page. Apply [Cite’s public reading check](cite/source.ts) to both overviews and join
their selected statements by exact property and ID. A statement can predate its Subject.
Preserve its own revision and release. Up to 513 revision and release pairs add at most 64 KiB
per side. Keep ambiguous or unpinned values out of the request.
Reuse the [filtered rows and explanation links](subject-comparison/reading.ts) so switching to
**Different values** cannot disclose shared credits. A link opens a current explanation.
The saved fact coordinates identify the cited assertion if that explanation later changes.

The [selection](subject-comparison/research-evidence.tsx) searches both complete projections
locally. Page two starts at occurrence nine. Keep checked occurrences across pages and filters.
The [comparison handoff](../../../../../packages/operations/src/agent-handoff-comparison.ts)
accepts up to 12 selected statements within its prompt budget. Split a longer selection into
separate requests. Resolve the assistant’s numbered sources only against that ordered subset.
A discrepancy needs both sides. A proposed link or unresolved question needs at least one
source. An empty reply leaves nothing to approve.

[Review](subject-comparison/research-review.tsx) starts with every finding unchecked. Keep
up to eight, each with one to six distinct sources. Reuse the [Research draft](../../knowledge/research/draft.ts)
for two Subject references and at most 48 citations attached to their paragraphs. Notes
checks the writer, destination and unshared placement before saving. The local issue list
needs no private access. Neither path submits a correction or publishes anything.

Each request, review, final selection, draft transfer and tab return fetches the two anonymous
overviews in parallel under a 15-second Web deadline. Match revisions and check the selection
in one scan of the statements and displayed data per read. There are no per-fact calls.
A complete transfer after opening Compare uses four additional pairs of reads, plus a pair
per retry, return or repeat request. Search, paging and editing stay local.
The [local digest](subject-comparison/research.ts) covers order, versions, active view,
requirements, labels, native value keys and displayed qualifiers. An interrupted pair can
resume after both readings agree. A changed pair invalidates the ticket and review. Leaving
the page or switching readers ends the visit. Try [Research editions](../../stories/catalogue/work-relationships/subject-comparison.stories.tsx)
and the [reader walkthrough](../../../../../docs/products/knowledge/analytics.md#ask-an-assistant-about-the-evidence).

## Copy or download the table

**Export** appears only for the admitted pair on the standalone page. The [table and text](subject-comparison/reading.ts)
use the same ordered rows, localized labels and per-statement explanation destinations. The
[plain text](subject-comparison/text.ts) identifies both entries, the active view and when the reader
prepared it. Each occurrence keeps its side, language and displayed notes, including distinct roles for
the same linked entry. A missing side or empty view preserves the table’s uncertainty. Numbered links
open current explanations. They carry the statement address alone, with no source payload or viewer data.

Opening the [preview](subject-comparison/export.tsx) formats the admitted reading in memory. It needs
no additional read and keeps no server or browser history. The work stays within the two existing
projection bounds, with at most one explanation link per displayed occurrence. Copy and download use the
same text. If either fails the text stays available for manual selection. Closing the preview, leaving
the reading or changing the pair or view retires it. The downloaded file is under the reader’s control.

## Export with the SDK

A trusted Bun host in this workspace can call [`exportComparison`](subject-comparison/sdk.ts)
without opening Web or generating its translations. Pin the Kernel and public Web origins, a
[Web locale](../../../project.inlang/settings.json) and the approved ordered pair. Accept
only the [public comparison fields](subject-comparison/address.ts) from the selection.

```ts
import { exportComparison } from './subject-comparison/sdk.ts';

const selection = { left, right, needs: 'format-language-translator' };
const host = { kernelOrigin, webOrigin, locale: 'en', signal };
const preview = await exportComparison(selection, host);
if (preview.status === 'ready' && (await reviewWithReader(preview.text))) {
  const current = await exportComparison(selection, { ...host, review: preview.review });
  if (current.status === 'ready') showReviewedText(current.text);
}
```

Each call makes two concurrent [anonymous Global reads](public-overview.ts) via `pages.read` under one 15-second
deadline. The shared [projection](subject-comparison/projection.ts) keeps the same limits of
512 facts and 512 KiB per side. A missing field stays unknown. An unavailable entry, redirect,
account, Realm or oversized reading withholds the whole pair. The host receives the displayed
text, ordered IDs and revisions, and a review receipt. The operation stores nothing and grants
no permission to write or share a file.

Keep the receipt with the approved selection. Passing it back repeats the reads and checks
the origin, revisions, releases and exact text at the original preparation time. A linked name
can change even when both entry revisions stay fixed. On `changed`, start a new preview and
review it. On `invalid`, correct the selection or host inputs. On `unavailable` or `cancelled`,
retry the pair when appropriate. Never substitute a cached side. Only `ready` returns text.
