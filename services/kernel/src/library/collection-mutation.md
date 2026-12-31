# Change a Collection

## Native Collection mutations

Decision: Collection creation, metadata/rule updates, publication phase changes and retained cleanup share the
Library mutation application. Contract owns Collection/history vocabulary and effect ports; core computes metadata
transitions, retention disposition and history bounds from adapter-measured statement sizes. Native adapters use the
existing SQL and caller-owned transaction. The low-level mutation facade supplies the same native application for
standalone storage callers; ordinary composition binds rule authority, publication commands and retention effects.

Decision: Collection `revision` is the shared metadata/rule/membership CAS version: each successful parent write,
including tombstone, restore and respacing writes, advances it; note-only edits do not. `order_epoch` records
respacing. Edit a note or a destination in separate requests. Each command binds only its intended
field in the receipt digest. Null clears that field and the member update keeps the other column's
current value. An explicit destination change advances the parent revision and source generation
and returns the resulting `Library-Collection-Revision`. The [private reading decision](../../../../docs/capabilities/library/collections.md#save-and-reopen-a-chapter-plan)
has its own revision. Occurrence `member_revision` is a distinct row stamp; a retained member deletion records the resulting
parent version in `deletion_revision`. Access conceals a non-curator's private Collection mutation during current
admission, before receipt access. Retention timestamp bind ceilings use PostgreSQL's native
`timestamptz::text` shape; the tombstone's former 27-byte ISO declaration was two serialized JSON bytes below the
29-byte timestamp observed at the failing command. Retained cleanup remains bounded, child-first, and on its original
transaction and Pool.

The Collection editor binds each note and move to the last confirmed parent revision with a quoted
`If-Match`. Check it inside the member command after receipt lookup. A stale save cannot attach a private
note after another editor publishes, or move an occurrence against a newly arranged list. A guarded move
returns its actual `Library-Collection-Revision` even on replay. A respace can advance it more than once.
Unconditional placements keep their existing identity. Ordinary adds send the reviewed `expectedVisibility`
and can still append after unrelated additions. Pasted Edition links keep their stricter private revision check.

`collection-command-work.ts` owns mechanical accounting and deadline helpers without importing command support.
Metadata history and retention bounds use that leaf. Episode storage no longer imports the begin-command adapter,
Source custody or builtin materialization. Rule admission uses composed Access admission, active release and owner
filter compilation. These are real dependency inversions; Source consumer migration remains a separate boundary.
Access publishes its existing command-admission and error leaves for composition; Library declares its inward
application dependency. No architecture allowance or SQL writer is added.

The owning Core command retains actor admission before receipts, exact replay, CAS, Pool, transaction, deadline,
work accounting, cancellation and unknown-COMMIT handling. The application preserves history owner/append/prune
order and immutable operands, repeated occurrence order, exact pending-output cancellation, retention expiry,
terminal obligation and Source/destination custody. It never infers Library authority from Collection access.

## Curated introductions

Create a list with an optional one-line Summary in `description` (250 code points). Its curator can
then PATCH `introduction.description` with a nonempty Text snapshot and `introduction.about` with
`{postId, revisionId, language}`. Omission preserves each value independently. Null clears one field.
The normal collection revision and idempotency key cover the entire edit. History records
`introduction` only for a change. Neither history nor a receipt retains either field.

Library owns these two columns on the list. Purging the list removes both. Content checks the
exact published revision for both the caller and a guest. A placement does not grant access, assert
catalogue membership or add a list item. The [native case](../../test/content/about-post.test.ts)
follows this selection through a new head, withdrawal, replay and removal.
