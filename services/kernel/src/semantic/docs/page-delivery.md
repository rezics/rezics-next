# Partition-local dependency delivery

[Kernel Semantic](../README.md) · [Subject page publication](../subject-pages-slices.md)

`subject_page_dependency` is subject-home forward state only. Native transitions
atomically persist changed forward keys plus bounded dependency-change outbox
events in the source command transaction. Repair-page installation likewise
emits deltas for only its bounded changed keys. The store owns this SQL and
appends events to the caller-owned `outbox: CommandEvent[]`, which the caller
includes in its existing `runCommand` result `events` before envelope commit; it never opens
owner/target transactions inside a source port.

The separate semantic Relay adapter follows `links.ts:linkProjection`,
`applyLinkBatch`, `newestChanges` and `applyChanges`: `events/log.ts:projectBatch`
reads a source partition, releases its connection, applies idempotent pages
using separate `runCommand` transactions per destination home, then CAS-advances
the source consumer checkpoint. A crash between destination commits and source
checkpoint advancement replays safely. It does not atomically commit source and
destination homes. `events/relays.ts:startRelays` supplies existing lifecycle,
retry and shutdown; no new kernel mechanism is needed.

## Sharing delivery with Links

The two consumers share a [destination queue](../relation-destinations.ts)
within that scheduler. Initial inverse commands and single-delta Page writes
for one receiving home take turns before acquiring a connection. Different
receiving homes and outbound holders can proceed independently. No original
waits for a future arrival or another source grant. Adjacent waiting Page
requests from the same receiver can share a command for up to 32 distinct
source homes and events. Admission closes before the first attempt. A late
arrival, duplicate or intervening inverse starts a new turn. On failure
each participant keeps its own source obligation and releases the turn.
Remote writers and replay still use the ordinary owner transaction.

When Links and Page run under one scheduler, a direct inverse may
install its single matching version-one dependency at the same owner, even
before the holder commands for a grouped grant. A lone grant must first
prove its committed private holder. An [inverse receipt](../links-claim-initial-inverse.sql)
only covers the Link copy. It never proves a Page obligation complete. The
Page checkpoint must independently precede that exact birth. The Link receiver checks
the source, relation and owner identities and passes the admitted event ID and
original evidence. The store skips any previously changed owner. Page still
checks each membership and advances its own checkpoint.
An equal or newer version requires no new original. A prior owner change
still requires independent repair. The combined transaction retains the full
Links copy and erasure contract and cannot issue a role-free Page marker.

Page may [confirm the installed memberships](../subject-page-publication-owner-receipt.sql)
for one unchanged Subject owner and at most 32 distinct foreign source homes.
Require every full owner, subject and relation component key, present version
one, original event ID and exact known time on a single snapshot under the
active destination fence. Versions only increase and removals retain their
tombstone. A complete match avoids opening a second command. A busy fence,
changed owner, missing row or different evidence returns the whole group to
the ordinary versioned write. Lost replies repeat the check from the Page
checkpoint. [Native coverage](../../../test/semantic/links.test.ts) checks both
single and grouped grants after an interrupted inverse delivery.

## Event identity and version checks

The native store slice owns the producer schemas in
`semantic/events.ts:SEMANTIC_EVENTS`, already spread into
`events/catalogue.ts:productEventTypes` before catalogue sealing:
`com.rezics.semantic.subject_page.dependencies_changed.v1` carries source
route/subject, component key, owner identity, present/tombstone, source version,
originating event/change identity and original effective time/evidence;
`com.rezics.semantic.subject_page.repair_requested.v1` carries target subject,
owner/change identity and original time/evidence. Arrays are bounded by the
originating changed-key/page budget, packed into bounded array events within
`MAX_COMMAND_EVENTS`; no full-degree payload. Source version is
a monotonic per-source-component dependency version allocated by the store,
not an effective timestamp or delivery order. Each version's owner deltas share
that version, and an event identity fixes its payload. The additive schemas,
producer envelopes and Relay consumers must agree; unknown types must never be
silently skipped.

The store exports `applySubjectPageDependencyDelta(tx, { owner, subject,
component, sourceVersion: string, eventId: string, present: boolean,
time: EvidenceTime, outbox: CommandEvent[] }): Promise<void>`. Its transaction belongs to the owner's
partition. This port and its bounded set equivalent `applySubjectPageDependencyPage`
are the only writers of `subject_page_owner_dependency`. Their SQL
compares source versions per full membership key and retains removal tombstones
and event identity, preventing replay/out-of-order resurrection. The row's
`route` equals `owner.route`, not `source_route`. Forward rows are never queried
by a foreign owner. Native owner changes call `applySubjectPageOwnerChange` in
the owner's own command transaction; foreign events enter that port through
separate owner-home Relay commands, preserving the originating identity/time.

## Applying changes across owners

`commitSubjectPageFanoutPage` belongs to that same owner home. It advances its
CAS checkpoint and emits bounded repair-request outbox events atomically; its
`subjects` argument describes deliveries, never direct writes to those subject
homes. Relay delivers each event with `enqueueSubjectPageRepair` in a separate
subject-home transaction, then advances its source consumer checkpoint only
after durable target commits. The target deduplicates owner/change/event
identity via store-owned state in its home. Owner delivery supplies the
`enqueueSubjectPageRepair` input `delivery` (required for this cause), retaining
original time/evidence locally; it never reads a foreign publication table. Neither Relay nor repair owns any
publication-table SQL; Relay owns delivery and lifecycle integration only.

An owner change retains its latest original evidence even after fanout completes.
Installing a newer present dependency after the reverse cursor passed (or after
completion) atomically emits a repair request for that membership using retained
owner evidence, alongside the owner-home projection write. Thus late membership
cannot miss an earlier owner change. Replayed/older deltas emit no work, and
finite quiescent source changes plus finite Relay backlog yield finite fanout,
subject repair and checkpoint catch-up. Readiness includes those checkpoints;
current reads always recheck positive proof during lag. Membership arrival itself
never supplies a new publication time, and missing owner evidence stays missing.
