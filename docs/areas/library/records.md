# Check what survives a change to the Library

[Library acceptance](../library.capabilities.md) · [Personal records](../../capabilities/library/records.md) ·
[Profiles](../../capabilities/library/profile-consumers.md) · [Lifecycle](../../capabilities/library/lifecycle.md)

## Independent personal facts and Library presence

Start with a real Subject and a current authorized account. Change one fact at a time. Read the
surviving records and [Everything](../../capabilities/library/collections.md#built-in-membership) immediately after
each write. Include a different owner partition, a stranger, anonymous, suspended and terminal
callers. Check unauthorized requests independently of stale revisions and removed Subjects.

- **Exclusive state.** At most one state is current for an owner and Subject. Race two writes with
  the same expected revision. Verify the accepted result, refused stale edit, original-receipt
  replay and protection against deleting and recreating the Entry.
- **Presence.** Repeat with only a state, effective label, retained session or history, Copy,
  nonempty annotation or reviewed source observation. Confirm continued presence when only one
  supporting fact survives. A label definition, empty shell, follow, curated occurrence, unsupported
  state or published snapshot alone cannot introduce a record.
- **Private labels.** A [label assignment](../../capabilities/library/labels.md) creates no state, session, holding,
  follow or entitlement. Verify independent changes in both directions. A label or private note
  must remain concealed on a publicly visible work. Keep ordinary label and curated edits available
  even without a profile.
- **Holdings.** Give the owner several [Copies](../../capabilities/library/copies.md) of one edition. Change the
  status or [loan](../../capabilities/library/loans.md) of one and remove another. Preserve independent records
  and [progress](progress.md). No copy or payment grants access to the underlying work.
- **Annotations and observations.** Create, read, correct and clear [private notes and priority](../../capabilities/library/entry-annotations.md).
  Review [provider evidence](../../capabilities/library/entry-provenance.md) per field, including privacy, partial
  dates, offset timestamps and corrections. Do not manufacture a state. Check separate revisions,
  account isolation, source retries and refusal of stale or duplicate changes. Include removal of
  retained source rows at account purge.
- **Selected correction.** [Bind a selected note or priority change](../../capabilities/library/entry-selected-correction.md)
  to exact Subjects, Entry incarnation, Entry revision, annotation revision and review epoch. Cancel
  after partial application. Completed effects stay intact and a replay cannot repeat them.
  [Provider metadata](../../capabilities/library/import-entry-metadata.md) uses explicit confirmation per field
  and the same native annotation and provenance commands.

Use the [Library and label suites](../library.capabilities.md#native-acceptance-register) and
these focused owner cases from the root.

```sh
bun run --cwd services/kernel check test/library/entry-personal.test.ts \
  test/library/entry-annotation-correction.test.ts test/library/entry-import-metadata.test.ts \
  test/library/account-fact-purge.test.ts
```

### Consolidate selected labels

Exercise [review and consolidation](../../capabilities/library/label-consolidation.md) with up to 16 explicit
assignments and four per page. Verify the 15-minute lifetime and eight unexpired plans per owner.
Check the generated review, confirm, apply, retry, cancel and result calls.

- Change source evidence, source revision and target revision independently after review. Confirm
  the immutable selection only when each still matches, including Subject security evidence.
- Apply one item at a time. Move only selected assignments. A pre-existing target must not receive
  a duplicate. Exercise capacity refusal, exact original-receipt replay, cancellation after an
  uncertain response, retained results, finite Undo and bounded cleanup.
- Measure the complete caller separately at 64, 512 and 4,096. Focused results cannot qualify
  growth, generated client delivery or the mounted review.

```sh
bun run --cwd services/kernel check test/library/label-consolidation-review.test.ts \
  test/library/label-consolidation-native.test.ts
```

## Definition-driven profiles, release changes and historic reads

Use the [profile cases](../../../specs/library-profiles-outcomes.test.ts). Compile through Definitions.
Create profiled facts and receipts under one accepted release, then activate a changed release
before inspection and replay. Repeat across compatible types, a data-only vertical, inheritance,
rollback and an unprofiled Subject.

1. Admit only the declared states, progress modes and units, copy kinds and statuses and import
   meanings. Exercise sparse opaque keys and unknown values. A new profiled write requires a
   current accepting definition.
2. Preserve the original Subject and profile pins, historical meaning and private metadata across
   type, value and release changes. Keep an old readable value distinct from a missing release.
   Clearing and deleting remain available under current authority even after profile removal.
   Test exact Undo separately from a new write.
3. Verify anonymous, other-account, suspended and revoked readers cannot infer an accepting type,
   value or pin. Distinguish a hidden Subject from an unsupported fresh value and an unavailable
   historical release.
4. Repeat with [label outcomes](../../../specs/library-labels-outcomes.test.ts) and
   [dynamic membership](../../../specs/dynamic-collections-outcomes.test.ts). Neither generic labels
   nor curated membership needs an invented profile or state.

### Correct a previously recorded state

Open the exact owner-only [state history](../../capabilities/library/entry-state-history.md), follow continuation
and review a before-state. Change the current incarnation, revision and active profile one at a
time. A valid restore is a fresh guarded edit against the live Entry. Verify retention, conflicts,
account purge and refusal when the old meaning is no longer admitted for a fresh write.

```sh
bun run --cwd services/kernel check test/library/personal-http.test.ts test/library/account-fact-purge.test.ts
```

## Exact Undo and complete terminal cleanup

[Shared deletion](../../capabilities/accounts/deletion.md) · [Library custody](../../capabilities/library/lifecycle.md#what-survives-account-erasure)
· [Account graph](../accounts/lifecycle.md#terminal-erasure)

### Undo a removal

Require current authority before receipt lookup. Restore only the independently live reservation,
within both the Undo deadline and the parent cap. Check occupied replacement, expiry, stale
revision, retired incarnation and no-JavaScript recovery. Keep an uncertain result distinct from a
closed window. Include an owner, other viewer, anonymous, suspended, unscoped and terminal caller.

A logically deleted label must disappear from queries before physical cleanup. Exercise interrupted
bounded cleanup, child-before-parent ordering, parent concealment, unchanged-claim Undo, retention of
identity through stale purge and a deletion barrier during cleanup. Confirm published-log deletion
and receipt recovery independently.

```sh
bun run --cwd services/kernel check test/library/entry-lifecycle-command.test.ts \
  test/library/entry-undo-http.test.ts test/library/entry-incarnation.test.ts \
  test/library/entry-incarnation-precondition.test.ts
```

### Erase the owner

Confirm with fresh authentication and typed input. Pause workers and verify the immediate read and
write fence. With a real owner, another user and the pre-deletion bearer, exercise private Entries,
labels, sessions, copies, reports, imports, follow data and public or private Collections. Preserve
eligible public attribution only under [visibility and deletion policy](../../capabilities/library/lifecycle.md).

Each copied publication receipt, event and staged workflow records the actual owner and only proved
current or restored initiator identities. Hold the History erasure fence in the same command transaction.
Inspect shared payloads and downstream custody after removal. Completion requires all real participants,
durable acknowledgement and the shared custodians. An empty local table, dispatch, queue completion
or deleted workflow history cannot establish this.

Test replay, late delivery and resurrection after claimed cleanup. Keep a remote bulk receipt
obligation visible until its own disposition is verified. [Bulk operations](collections.md#review-a-bulk-change)
require their own evidence of recovery and erasure.

```sh
bun run --cwd services/kernel check test/library/erasure-participant.test.ts \
  test/library/erasure-owned-graph.test.ts test/library/native-source-custody.test.ts \
  test/access/erasure-native.test.ts test/access/auth-history-proof.test.ts
```
