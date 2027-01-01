# Verify a private export, recovery or provider import

[Library acceptance](../library.capabilities.md) · [Choose the artifact](../../capabilities/library/portability.md)
· [Public scope](../../products/scope.md#public-systems)

Use an explicitly admitted owner, another account and a terminal caller. Keep the
`library_portability` gate and every additional resource, scope and exposure check. A file
contains evidence. The current owner still has to authorize each native change.

## Personal Library portability

### Capture the complete archive

Follow [the export format](../../capabilities/library/export.md). Verify `POST /v1/libraryExports` with the
original idempotency key, owner status, paged reads and DELETE cancellation. Use
[the Web export visit](../../../apps/web/src/library/private-export/README.md) to save the file.

1. Exercise the 15-minute fenced stream across multiple pages. Repeat with two accounts, a stale
   edit, cancellation, a terminal fence and source expiry between the header and evidence pages.
   Fail closed even if the source generation did not change. No private download token or
   retained server artifact is needed.
2. Check the canonical `private-library-owner-facts-v1` manifest against the
   [ordered sections](../../capabilities/library/export.md#canonical-inventory-and-omissions), including
   empty sections, per-section totals and exact encoded bytes. Include independent annotations,
   accepted provider observations, journals, private assessments, a purchased Copy, `hostedReading`,
   `fic`, `readingFeedback` and `readingDays`. Confirm that merge leaves feedback and check-ins
   as private evidence.
   Verify the [journal export](../../capabilities/library/journal-export.md) separately from public ItemList.
3. Preserve applicable source IDs, date precision, invalid or unknown vocabulary, provider score
   scale and unexpired evidence from Bangumi, MyAnimeList, VNDB and AniList. Redact capabilities
   recursively. Exclude raw XML and live review or apply authority. Expiry or row changes
   invalidate the original live capture. Never turn provider evidence into a write command.
4. Reopen a completed request. A changed source requires a new request identity. If saving
   completed bytes fails or throws locally, retry the exact bytes for the original caller.
   Replace the session mid-read and verify the new account cannot inherit the file.

```sh
bun run --cwd services/kernel check test/library/library-export-http.test.ts test/library/library-archive.test.ts
```

### Review an Entry, label or private fact

Use the [archive merge rules](../../capabilities/library/archive-merge.md) and the
[Web entry and label review](../../../apps/web/src/library/archive-entry-recovery.md).
Check the entire canonical v1 file before selecting supported facts. Enforce 34 MiB and depth 32.
Reject incomplete manifests, duplicate rows or exact stored label names, wrong totals, unsupported
formats and byte mismatches. A capture timestamp describes the original export. The new operation
has its own deadline.

- Retain one seven-day merge archive per owner. Exercise owner-only upload, status, indexed preview
  and result pages of up to 100, preflight, review and apply of up to 20, cancellation and
  100-row expiry pruning. Inspect the exact original JSON and envelope through
  [typed client transport](../../../packages/client/tests/library-archive-merge.test.ts).
- Choose an explicit canonical Subject and review current Entry and Session facts. Apply only
  selected state, labels, assignments, annotations, journals or source observations through
  their native commands. Send each returned `reviewRevision`. Refuse mixed stale batches before
  effect. Retry the exact key, canonical operands and original native receipt.
- Follow [personal fact recovery](../../capabilities/library/archive-personal-fact-recovery.md). Bind the assessment's
  meaning and current value, Session identity and creation, accepted profile and journal revision.
  Use one original PATCH for selected dates, reflection and assessment. Check zero, nonzero,
  null and unsupported meaning independently. Never let an archived ID select a live occurrence.
- For a source observation, bind the provider and record address plus explicit canonical Subject.
  Confirm privacy and timestamp evidence separately. They cannot set native audience or audit
  time. Test repeated occurrences, stale targets, partial cancellation, original-key replay,
  expiry, foreign-owner denial and terminal erasure.
- Keep [Kernel declaration output](../../../services/kernel/docs/client.md#client-declaration-output-placement)
  and browser acceptance separate. Generated signatures alone cannot prove persisted recovery.

### Native archive progress recovery

Inspect [Copy and Session evidence](../../capabilities/library/copy-archive-recovery.md). Holdings remain
evidence-only. Review [progress recovery](../../capabilities/library/archive-progress-recovery.md) for one owner
and one exact occurrence. Keep evidence for Session, unit, manifest and coverage. Use the
separate personal-fact journey for annotations, source observations, journals and assessments.

A selected occurrence creates a **fresh Session** for the reviewed current Subject. Distinguish
repeated occurrences. Existing sessions, publication, entitlement, ownership and Entry state
and revision remain intact. Observe native activity and finish times independently of archived
timestamps. Lose the archive checkpoint and reconnect. Preserve original command operands and
revisions. Show `recoverable` while reconciling, withhold uncheckpointed facts and never reuse
an earlier apply key for a new review.

### Recover one curated Collection

Use [native Collection recovery](../../capabilities/library/archive-collection-recovery.md) and
[the Web review](../../../apps/web/src/library/archive-collection-recovery.md).
Exercise owner-only upload, status, indexed Collection and occurrence pages, review, apply,
outcomes and cancel. Retain at most two uploads per owner for 24 hours. Select one curated
Collection of up to 1,000 occurrences. Each apply admits at most 25 native steps. Follow a whole
confirmed review from one accepted checkpoint to the next. A one-batch choice stops there. Exercise
a pause between batches, a duplicate checkpoint, an edited destination and a lost response.

- Confirm canonical targets explicitly. Preserve duplicates, valid archived ordinal order
  and distinct empty, cleared and missing notes. Create private native identities. Verify
  `fullRestoration:false`. Exclude built-ins, dynamic Collections, grants, saved rules and
  public output.
- Use mixed presentation by default or choose an admitted current Type. Preserve raw archived
  meaning and alternatives. Bind the review digest to the choice, release, original create
  operands and key. Reject stale fresh creation. Check exact replay and stored-choice fallback.
- Exercise expiry during a lease. No later step can start. An admitted effect retains its exact
  operands until the original receipt is reconciled. Redact private evidence and clean at most
  100 indexed child and root rows per invocation. Preserve accepted native facts.

```sh
bun run --cwd services/kernel check test/library/library-archive-merge.test.ts \
  test/library/library-archive-entry-recovery-web.test.ts test/library/copy-archive.test.ts
bun run --cwd services/kernel check test/library/library-archive-collection-recovery-review.test.ts \
  test/library/library-archive-collection-recovery.test.ts
```

## Review an outside list

Use an owner-selected file and a current authorized target. Keep a preview, a reviewed proposal
and the resulting native fact distinguishable. Do not sign into another service, publish notes
or create catalogue identities, assets or holdings from a mapping alone.

- Change the source and re-import. Preserve Entry identity. Check current profile, mapped status,
  existing state, competing review, exact original-command retry, bounded partial outcomes,
  cancellation, same-row evidence cleanup and terminal deletion.
- For each supported score, retain the source value **and scale**. Inspect the current Content
  question, the original and counted vote and native units selected by the owner. Keep zero,
  missing, unsupported and explicit clear distinct. Require separate consent to set, replace
  or clear. Withhold a change on stale identity, question, baseline or missing authority.
  Never infer a vote from a status. Reopen the native vote independently of the apply response.
- For [date adoption](../../capabilities/library/import-consumption-dates.md), choose one existing occurrence
  explicitly. Preserve supported calendar precision from MyAnimeList, AniList `startedAt` and
  `completedAt` or VNDB `fields.started` and `fields.finished`. Bind source, canonical Subject,
  occurrence, accepting profile and journal revision in an atomic patch. Verify per-field
  receipts. Date adoption cannot create a Session, update progress or publish a date.
- Apply [provider annotations](../../capabilities/library/import-entry-metadata.md) through separate field choices.
  A lost acknowledgement may reconcile a previously admitted receipt. Expired evidence cannot
  supply a new command.

### StoryGraph and Goodreads CSV

Use [the 1,000-book transfer](../../capabilities/library/import-goodreads.md#whole-file-cost-and-acceptance).
Inspect unresolved editions and a duplicate crossing page boundaries. Confirm the reliable matches,
opt into each private detail independently, interrupt and resume. Import the same file again and
check its dated year, Entry count and unchanged public facts. Page-by-page Goodreads review also
covers saved choices, exact retry and deliberate retention of existing statuses.

### Personal Bangumi upload

Exercise [the supported envelope](../../capabilities/library/import-bangumi.md) with identifier matching,
conflicts and explicit target choice. Confirm a state separately from
[private tag adoption](../../capabilities/library/import-bangumi-labels.md). Check native create and assign
receipts, unchanged, invalid, stale, capacity and partial outcomes. Inspect the provider's scale
beside the native question, test omitted score consent and change the selected target after review.

At the absolute seven-day deadline stop reads, reviews, fresh dispatch and evidence export.
Retain bounded opaque linkage for 24 additional hours for original receipt reconciliation only.
A started intent without a receipt cannot dispatch. Exercise both indexed cleanup stages with
at most 99 child rows and one root per owner-fenced command. Verify the `bangumi_upload` erasure
phase independently. Acknowledged native facts survive upload expiry.

### Personal MyAnimeList export

Use [the XML contract](../../capabilities/library/import-mal.md). Check admitted external identifiers, released
state roles, native revisions, malformed input, parser losses, owner isolation and cancellation.
Keep simultaneous chapters and volumes as source evidence. Review the exact selected question,
units, existing vote and changed source before any vote dispatch.

For [tag adoption](../../capabilities/library/import-mal-labels.md), review existing IDs or normalized proposed
names. Check grammar losses, duplicates, invalid and colliding names, capacity, replacement of
a target, refresh, lost acknowledgement, original-key resumption, partial cancellation, expiry,
removal and foreign access. Include retained fields in account erasure. Measure JSONB traffic
and nested preparation, History, event and index costs in the
[document work analysis](../../capabilities/library/import-mal-labels.md#performance-review).

### AniList

Exercise [native preview and apply](../../capabilities/library/import-anilist.md) with a persisted account and
real Subjects. Compare matched, unmatched, ambiguous and unavailable results. Check retained losses,
exact score evidence, units, consent and typed refusals. Verify [custom-list labels](../../capabilities/library/import-anilist-labels.md)
separately. Apply selected native scores and progress before an independent state change can
invalidate their targets. Inspect each durable result.

### MAL and AniList scalar progress adoption

[Measure adoption](../../capabilities/library/import-progress-adoption.md) requires selection of an existing
occurrence or consent to start a new one. Check the active profile and each exact scalar unit.
Zero differs from missing. Preserve existing values by default and verify each native receipt
and reopened result. Do not synthesize dates, conversions or canonical Episode marks.

### VNDB upload and labels

Use [the VNDB XML journey](../../capabilities/library/import-vndb.md) for preview, row and source pages, review,
apply, cancellation and removal. Keep original note, date, progress and privacy spelling. Verify
explicit state review, retained losses and independent native score and measure consent.

Bind a corrected target to the reviewed match digest. Refresh metadata consent when that evidence
changes. After expiry or cancellation, reconcile only admitted state, metadata or date commands
using the original receipts. Refuse expired evidence reads and new effects.

[Private labels](../../capabilities/library/import-label-adoption.md) require owner-only mapping, review,
pagination, apply, retry and cancel. Use bounded indexed items, native label and assignment
receipts and source cascade cleanup. Expired preview data supplies no authorization.

```sh
bun run --cwd services/kernel check test/library/list-import-goodreads-http.test.ts \
  test/library/list-import-bangumi-http.test.ts test/library/list-import-bangumi-labels.test.ts
bun run --cwd services/kernel check test/library/list-import-mal.test.ts test/library/list-import-mal-labels.test.ts \
  test/library/list-import-anilist.test.ts test/library/list-import-anilist-labels.test.ts
bun run --cwd services/kernel check test/library/list-import-vndb-http.test.ts \
  test/library/list-import-vndb-labels.test.ts test/library/import-consumption-dates.test.ts
```

Review [personal import pages](../../../apps/web/src/library/personal-list-import/review-and-retry.md) separately.
Inspect persisted native results, retry and expiry, independent whole-caller measurements at 64,
512 and 4,096 and end-to-end recovery. Include repeated document scans, dispatch, readback,
cross-owner work, failed attempts and cleanup. Earlier typing or schema comparison failures before
a fixture ran supply no observation of a current provider journey.
