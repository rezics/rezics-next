# Admit and execute a composed page

[Kernel Presentation](../README.md)

Start with [the page application](../page-application.ts), [HTTP binding](../http/pages.ts) and [native reads](../reads.ts). Validate the complete plan before dispatch. Keep original credentials, language, deadline and session evidence across nested calls.

## Select the current page

Configured Subject/Zone page reads and selected published profiles execute through one
Presentation application constructed at Kernel composition (`composition/presentation.ts`,
`createKernel`). HTTP keeps request parsing and transport mapping. Nested page-metadata,
document overlays and profile selection use that same instance. Semantic document and
metadata producers bind through a Presentation-owned port; Character exact document
properties come from Semantic's public `character-public-reading-documents` producer.
The selected published profile governs reads even when the editor has another draft.
Only [draft preview](curation.md#captured-unpublished-preview) uses unpublished configuration.

An anonymous unscoped Subject overview may supply an `overviewAddress` with the requested
slug, locale and localized unlabelled text. The mounted Subject read binds its original ID
and any sole merge successor before supplying the address. A current address accompanies the
full page. A renamed or merged address returns only the current ID, labels and optional
original language, before configured composition. Verified account routing keeps its native
redirect. The public route checks current Presentation and Subject access before returning
either successful address result.

A current anonymous Book overview can also return `overviewTypeFrame`. After the
admitted Subject and page checks, Presentation dispatches the existing Type directory
frame operation with the address locale and anonymous credentials. The directory still
checks its own current authorization, active head, readiness and property membership.
The frame charges one page read and uses a child deadline within the remaining page
lifetime. An absent member means the page did not complete the optional read. A null
member records an unavailable or refused display frame. The page body remains usable in
both cases.

Verify the Character document bindings and properties supplied by the port on a constructed
application. Confirm that an unpublished edit leaves the current public page unchanged.

Configured page execution imports Library's built-in runtime and Platform session
vocabulary through their declared entries. Kernel composition installs the existing runtime;
current viewer authorization and nested page budgets remain authoritative.

## Aggregate execution admission

`readPage` admits the whole plan before dispatch. Every descriptor has closed outer fields and owns plain JSON
data; inherited inputs, accessors, serialization hooks, cycles, non-finite numbers and values JSON would discard
are refused. Validation precedes deduplication, so an invalid alias cannot hide behind a valid read. Errors use
sorted, escaped `/reads/...` pointers. The raw descriptor count remains at most `MAX_PAGE_READS` (16), including
aliases. Search descriptors accept an opaque top-level `cursor`, which the adapter forwards to the standalone Search body.
`body.cursor` remains closed to callers; other Search grammar and authorization remain with the standalone route
and its per-read result. Public OwnerLeaf filters reject the entire aggregate before dispatch.

Search limits use the standalone positive integer range 1–100 and default 20. Page languages override descriptor
languages when supplied; without them each descriptor keeps its language choice, and an omitted chain keeps every
language. After binding languages and the native limit default, canonical effective reads share one dispatch and
the exact same result for every original key. Sum the distinct reads' output slots using `MAX_PAGE_COST` (128): one
for subject, reaction or account identity, and the validated native limit for list reads. Overflow refuses the whole
plan before any dispatch. Dispatch still runs at most four reads at once, forwards only authorization and session
credentials, retains public statement hydration, and merges all observed session tokens with the caller's token.

An Overview with a separate closing Subject GET can group distinct unfiltered inverse first pages.
Keep each validated limit and slot cost. One public `subject:read` can carry [empty range checks](../../semantic/docs/relations.md#inverse-reads)
for predicted misses. Types guide scheduling only. Keep compatible lists parallel until measured.
An author with no other credits may benefit from probing first, but several roles would cost an
extra probe and dispatch round. Preserve the lead list's full native response and cursor.

The exact Subject, Context, credentials, language, session minimum and deadline bind the operation. Each peer
needs its own Semantic proof and a returned session covering the observed Subject home. A missing proof leaves
that descriptor on its own dispatch, including its ordinary failure result. A proved peer receives an independent
empty page with the observed freshness. The initial Subject read and separate closing GET still establish the
same authenticated viewer, current authority and identical body before publication. A selected Realm also
requires its closing Context guard. Aliases, session forwarding and absolute deadlines remain unchanged.

A subject `308` can follow once, using the same GET operation, to an exact canonical same-origin
`/v1/subjects/<id>` Location (root-relative or absolute). Credentials in the URL, query strings, fragments, encoded
or normalized path variants and other operations are refused. A refused redirect or the second response is returned
with the existing per-read semantics; observations from both allowed hops remain in the aggregate session.

The declared native page, language and read suites cover admission boundaries, aliases, standalone errors,
credentials and redirect custody. The fixed-plan growth case in `test/presentation/pages.test.ts` measures actual
native subject dispatch, database rows and wire bytes at 64, 512 and 4096 unrelated subjects and revision histories.
This evidence covers aggregate admission and custody, without claiming whole-query privacy or release promotion.

For [Zone pages](../../../../../docs/capabilities/zones/README.md), verify direct and prepared plans, including preparation
after an earlier read. Require current LOCAL and FOREIGN query-safety acknowledgements, revocation
after the first read, finite retained completion and native aggregate counters. Return an atomic
200, `202 {next}` or 503 without a cursor. Check session and cursor restart separately. Neither an
older home observation nor a cached permission authorizes a fresh page.
