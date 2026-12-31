# Verify a selected publication

Use [the selected publisher](../src/dev-fixtures/showcase/showcase-publication.ts) for an explicitly
reviewed development selection. Ordinary proposal submission has no editorial shortcut.
A complete result requires every selected identity, exact acknowledgement, dependency, review,
Global adoption and independent current public reading.

## Build the manifest

The [seed](../src/dev-fixtures/seed/cross-media-seed.ts) carries exact provider keys, revisions,
snapshots, digests and citations into the report. It retains `sourceSnapshots` on incomplete results.
Keep private persona data out of the export. Malformed, unsupported and unavailable inputs produce
addressable gaps. Neither a title match nor an external URL binds a canonical Subject.

The [manifest](../src/dev-fixtures/showcase/showcase-manifest.ts) selects records by owner.
The [limits](../src/dev-fixtures/showcase/showcase-contract.ts) are 768 records, 512 vocabulary rows,
576 media slots (256 covers, 64 creators, 256 characters), 8,192 candidates and 320 omissions.
Each record admits up to 128 ordinary candidates. A VNDB Work has a separate 512-candidate tag allowance.
A missing native profile, property or qualifier can keep a selection incomplete even if other facts
publish. Justify metadata-only credit gaps with the exact draft, current source mapping and native
profile. For malformed optional metadata identify the unmapped field.

[Journal](../src/dev-fixtures/showcase/showcase-journal.ts) the exact create and proposal commands
before send. Record native IDs only after verified acknowledgements. Reopen uses the sealed actor,
source, tuple home, request body and key before reacquisition. Check fences again. For a new target,
use the exact create receipt and at most one native ID/type read per selected missing target.
A dependent consumer still needs an independently adopted identity.

## Recover the candidate listing

Use the [native slot](../../kernel/src/semantic/docs/relations.md#candidate-slots) for both the
listing and the adoption. For example, query a Work’s genre by Concept target. To check a Concept’s
scheme, read the whole `skos:inScheme` selection and match the scheme ID in the returned statements.

[Current reads](../src/dev-fixtures/showcase/showcase-current-reads.ts) derive selection from live
candidate ranks, verdicts, adoption mode, head and deletion tombstones. Follow `next` in pages of
up to 100 until the terminal page. Checkpoint candidate pages and adoption heads in the journal.
On reopen, compare the first page's candidates, tombstones, continuation availability and adoption
state, including absence of adoption. A fresh first-page token alone leaves the saved cursor usable.
Restart at page one if the evidence or head changes or Kernel rejects the saved cursor.
An incomplete or unstable list cannot justify a replacement selection.

For a missing receipt, compare the full command independently of the transport-scoped request key.
Require exact source alias, external ID, revision, digest, field group, statement, Subject and rights.
Use the originally bound native type and enrichment. Recover only one exact match from a complete
current list. Replay prepared commands as sealed. Replay an acknowledged proposal if its candidate ID
is missing or a complete current list no longer contains it. Equivalent command keys remain in the
journal, while the manifest counts each native candidate once.

## Accept and adopt independently

1. Use the original target and native Context. Review the exact candidate with `context:accept`.
   Current candidate verdicts are `accepted`, `rejected` and `abstained`. A current rejection
   prevents automated acceptance. The action receipt records `decision: accept`.
2. With `context:adopt`, preserve unrelated editorial selections and their `normal` or `preferred`
   ranks. Exclude deleted and deprecated candidates from effective selection. New selections default
   to `normal`. Check the current adoption mode and head before replacing a selection. If more than
   32 candidates would be selected in one slot, leave that slot unchanged and report it as incomplete.
3. Bind each review key to the target and body. An explicit 422 key collision can replace the key
   only after recording the refusal and both keys in `showcase_action_decision`. An unknown result
   always resumes the original bytes and key. A changed head or new editorial selection cannot
   replace a prepared intent.
4. On 409 or 412, reread current ownership, statement, source fences, dependencies, head and
   editorial selection before changing the body. Generic, parent-edge and tag-weight acceptance
   permit at most three sends and three refreshed listings per candidate and invocation, plus
   prerequisite reads. Exhaustion leaves publication incomplete and resumable. Authorization
   refusal, current rejection and fences stop the affected action.

[Durable adoption](../src/dev-fixtures/showcase/showcase-adoption.ts) checks pending originals for
the exact identity before acknowledging a selection or allocating another generation. This must find
a pending generation 32 after reopen even when the recorded window has moved and another property
has queued actions. The [32-step limit](../src/dev-fixtures/showcase/showcase-publication-contract.ts)
bounds the adoption loop. A recovery lookup can also page through prepared actions in groups of 32
and probe intermediate recorded generations. Its local read cost can therefore grow with retained
pending actions and generations.

## Verify the public reading

Use `no-store` for current review and anonymous calls, including redirects. The anonymous reader
shares one deadline over the original GET and at most one same-origin canonical hop, with a 1 MiB
response cap. A second redirect requires a fresh read from the original identity.
[Semantic](../../kernel/src/semantic/docs/canonical-identity.md) owns canonical resolution.

Read the current Subject, adoption head, selected candidate, rank and complete disclosed statement.
Compare qualifiers and grouped source citations on that exact statement. Keep empty citations attached
to the fact that produced them. Preserve the source keys, Subject and candidate IDs, head, rank and
statement readback in the result. If required evidence is unavailable, withhold the publication claim.

For a synopsis, compare the Global abstract tuple on the anonymous Subject with an independent
`selectedSynopsis` read. Supply the original Subject release and optional page release as `sha256:`
digests. Require the exact redacted statement, current authored document, rights and disclosure.
If Content conceals the document, any operand changes or a read fails, wait for a fresh match.
[Bangumi attribution](bangumi.md#publish-a-synopsis) is specific to the source record.

See [publication recovery](../tests/showcase-publication.test.ts),
[stale-head acceptance](../tests/showcase-acceptance-recovery.test.ts) and
[operator qualification](../../../docs/areas/imports.capabilities.md#operator-and-showcase-qualification)
for the evidence needed beyond an acknowledgement.
