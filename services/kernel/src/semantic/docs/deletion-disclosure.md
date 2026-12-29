# Withholding, aggregate disclosure and validation

[Kernel Semantic](../README.md) · [Deletion](../deletion-contract.md)

## Field-level withholding requirements

The [mounted body](../http/subjects.ts) accepts `notice.complaint` (1–2,000 characters),
`received_at` (RFC 3339) and optional free text `scope` (0–500 characters).
It has no field-mask input. Keep whole-candidate moderation available. Do not infer a machine
selector from general prose or silently broaden an invalid field-only request.

The [current acceptance case](../../../test/semantic/deletion-contract.test.ts) asks for `/value`.
Withhold that value even if the Subject or statement remains visible, keep the unaffected label,
candidate ID and independently public reference, and retain the original immutable payload through
60 days and maintenance restarts. Restore through the existing authorized moderation process, then
recheck the current selection. A restore cannot recreate acceptance or clear a different suppression.

Any field-aware extension must address the immutable candidate and retain array positions and uncovered
references. Bound selectors to 32 distinct paths of at most 64 ASCII bytes. A whole value, qualifier or
reference includes its metadata and any hash. Reject absent, repeated or malformed selectors before any
effect. Keep withheld data distinct from absent, unknown and no-value assertions. A whole private, deleted,
fenced or hidden statement must stay omitted. Do not expose covered data in the notice, receipts, public
hashes or projections. Recheck consent, account and source fences, Context and current candidate state before
any detail, candidate, Content, relation or Search output. Incomplete evidence cannot prove a negative filter.
Take down an affected relation without removing an unrelated main-value relation. Content needs independent
proof before disclosing an authored field. Do not return values through whole-candidate permission alone.

A takedown has no automatic deletion clock. Active holds take precedence. Only a legal-order purge can
remove retained evidence. The request and response schemas for partial availability remain undecided.

### Cost and integration evidence

- **Touches:** the exact changed candidate/source/owner/receiving keys and existing native authorization, receipt,
  editorial, custody and lifecycle records. Mask/restore is one existing single-partition command; foreign authority
  and source checks release their home before target checkout. Public reads use their existing bounded windows and
  current gates. A notice must not copy covered material into a new receipt, event, public hash or metadata field.
- **Bound:** preserve partition-leading indexes and current P1, raw-key, row, point, byte, SQL, deadline and engine
  caps. Selector validation is at most 32 paths over one already admitted immutable statement, not arbitrary JSON
  traversal. Existing statement byte bounds still apply; the selector cap cannot enlarge a slot read. No unrelated
  scan, permission mirror, new engine, unmetered callback, synchronous receiving fanout or history walk. Legal-order
  minimization uses the existing durable exact-locator custody protocol, with bounded work per receiving partition.
- **Growth check** Capture mask, detail, candidate, Source, Content, restore, denial and replay in a native
  64/512/4096 series with unrelated and changed-neighborhood growth. Include deadline and rollback, ownership
  and privacy changes. Measure physical receiving custody, durable receipts, outbox and provenance separately.

## Foreign-count counterexample and aggregate authority

The native regression creates a person target and a book with one adopted `schema:author` link, drains the
link projection, takes down the book, then reads the person's inverse page without running a consumer again.
The retained internal Global counter remains 1. The current public response must contain `links:[]` and no
own `count` property. Returning exact zero, null, an approximation or the stored 1 would violate the owning
[aggregate disclosure contract](../aggregate-disclosure.md). Enforce it at the actual `links.ts`, `subject.ts` and
`graph.ts` readers.

The initial visible complete-set count may be absent until an actual bounded complete-set proof exists.
When returned it must remain exact 1, and the visible row is still required. Omission never permits a stale
returned row. Internal counter storage, replay and projection effects remain unchanged. An exact immediate
total for arbitrarily many foreign sources cannot be established from the returned page or a caught-up relay;
never scan the full degree or add a cross-home transaction to manufacture completeness.

## Native validation

The native acceptance is split by production dependency:

| File                                                  | Required evidence                                                                                                                                                                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `test/semantic/lifecycle-state.test.ts`               | Three unchanged proposal-author, compact-author and current Context-owner state/locator tests, independent of lifecycle HTTP routes.                                                                                                                   |
| `test/semantic/growth-lifecycle-state.test.ts`        | Unchanged locator-only growth and shared capture at 64/512/4096.                                                                                                                                                                                       |
| `test/semantic/contribution-lifecycle.test.ts`        | The two unchanged original owner suppression/superseded-adoption and strict-thirty-day/current-moderation tests; compact original-author authorization, 512-fact grant cardinality, real role revocation/replay and current Global proposal authority. |
| `test/semantic/context-lifecycle.test.ts`             | The two unchanged original same-identity/Global-forbidden and paused-overlay tests; current owner transfer/revocation/replay, settings/defaults and extension read/publish/activate availability, strict expiry and current withholding.               |
| `test/semantic/growth-contribution-lifecycle.test.ts` | Unchanged delete/restore history AND population growth, original scales, warmups, repetitions and shared capture.                                                                                                                                      |
| `test/semantic/growth-context-lifecycle.test.ts`      | Native Context lifecycle and overlay reads across independent other Contexts and same-subject unrelated proposal history, at 64/512/4096 with the same bounds and capture.                                                                             |
| `test/semantic/deletion-contract.test.ts`             | Unchanged scoped takedown, minimal purge, hold/restart, account-terminal/unknown-stored-type and paused-consumer aggregate outcomes.                                                                                                                   |
| `test/semantic/growth-deletion.test.ts`               | Unchanged retention/replay growth at its original scales and capture settings.                                                                                                                                                                         |

Use the shared `support/deletion-fixture.ts` to exercise each path independently. Preserve the original
native `AuthoritativeTime` object for attribution. A missing route cannot certify later effects or larger
growth scales. [Aggregate disclosure](../aggregate-disclosure.md) owns public counts.

This independent lifecycle acceptance preserves the [filtered-list contract](../../../../../docs/capabilities/search/filtered-lists.md):
complete indexed observations, current disclosure and the pending identity epoch remain separate obligations.
Individual delete/restore and the ordinary subject-publication component checks do not certify query-level
privacy acknowledgement, filtered-list execution or durable identity publication. Existing native Source chunk
limits retain their own scope. These tests require neither universal raw-leaf replay nor whole-slot list proofs,
per-page identity sweeps or copied personal facts.
