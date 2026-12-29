# Delete, withhold or erase a Zone

[Zone operations](README.md#routes-and-native-declarations) · [Deletion](../accounts/deletion.md)
· [Current command handlers](../../../services/kernel/src/zones/resource-commands.ts)

## Deletion, restoration, withholding and durable cleanup

Removing a site from view, hiding a particular paragraph and erasing protected copies
are separate changes. The owner can move a site to Trash and restore it. A moderation
decision or platform hold has separate authority.

### Move to Trash or restore

Use `DELETE /v1/zones/{id}` with no body or `POST /v1/zones/{id}:restore` with `{}`.
Each request uses the row's strong revision and a distinct idempotency key. Confirm before
deletion. Keep the same operation, ID, revision, key and CSRF context on uncertain retry.
Adopt the acknowledged revision before the next command. Keep independent drafts during
reconciliation and discard pending controls on session replacement.

The [editor](../../../apps/web/src/features/zones/editor/route.tsx) remounts when admission or
session changes. In the [mounted example](../../../apps/web/tests/semantic-lifecycle-zone.test.tsx),
deleting revision 1 twice uses one intent. Restore uses revision 2 and a fresh key.
After a save, retry an uncertain deletion against the saved revision. Replacing the
owner must prevent the old result from reaching the new editor.

At authoritative deletion time, keep the prior visibility and set `restoreUntil` to 720 hours
later. Hide public metadata, routes and discovery immediately. Leave references as tombstones.
Never delete the catalogue entry, mounted Collection or rights in an external resource.
Only a current owner with read access can inspect the deleted configuration during the window.

Require both the current owner role and `zone:restore` before receipt lookup. A fresh restore
must commit strictly before the original deadline. Return 409 at or after the deadline,
even when cleanup is delayed. A hold gives no extension. Restore preserves configuration,
visibility and current takedowns. It cancels pending deletion work when it wins before
destructive fencing. An unknown or purged resource returns 404. There is no owner hard delete.

### Withhold a specific value

Use `POST /v1/zones/{id}:takedown` and `:releaseTakedown` with the current revision and
`moderation:takedown` on Global Context. Give `pointers` as 1–16 unique RFC 6901 pointers
up to 512 characters each. Resolve them against the current configuration with mounts at
`/mounts`. For example, `/labels/ja` covers a specific authored name. Compare decoded tokens,
never string prefixes. Duplicate withholding and releasing a missing decision return 409.

[Withholding](../../../services/kernel/src/zones/takedown.ts) changes the decision and revision.
Visibility, lifecycle state and deletion deadline stay intact. Save the decision's identity
chain and revision against the original. Rebind on an edit in that same transaction using
object keys, page IDs, node IDs, mount IDs or scope values. Use an exact index only where
there is no element identity. If an element moves, its protection follows. Preserve a
superseded or removed original with its revision and exact pointer under restricted custody.
An unresolved chain cannot attach to a replacement by guesswork.

Only live decisions affect reads. Suppress all paths to a covered page, redact covered text
and omit covered names and appearance. Only the owner can read configuration carrying a
live decision. Public reads must never expose custody. Releasing one decision cannot
release another source's fence. No takedown itself authorizes destructive cleanup.

### Hold or request platform cleanup

The [platform routes](../../../services/kernel/src/zones/http.ts) require `zone:purge` on
Global Context. Specify the `semantic.context` resource explicitly. Ownership and an
unrelated Realm moderation grant are insufficient. These commands serialize on the current
head and require an idempotency key.

| POST operation under `/v1/platform/zones/{id}` | Body                | Effect                                                               |
| ---------------------------------------------- | ------------------- | -------------------------------------------------------------------- |
| `:hold`                                        | `{reason}`          | Prevent cleanup until released.                                      |
| `:releaseHold`                                 | `{}`                | Remove this hold. Recheck all other protection before work.          |
| `:purge`                                       | `{reason?, order?}` | Record early privacy or legal-order intent. Returns `purge_pending`. |

Keep any reason (1–2,000 characters) and order reference (1–255) confidential. Free text
cannot establish permission. Repeating an already set or missing hold in a fresh command
returns 409. A held Zone rejects purge. An active Zone requires an explicit order. Without
one the command refuses live coverage. An order selects the legal branch. A committed
intent does not establish the order's scope or prove any physical deletion.

## Zone cleanup authority and protection

Lock the exact Zone parent before protection, intent, configuration, grant or copy changes.
[The native admission](../../../services/kernel/src/semantic/deletion/zone-cleanup.ts)
binds the home, Zone revision, lifecycle revision, deletion generation, protection revision
and progress to grant cleanup. Keep locks through commit or rollback. Recheck the same
authority on retry and update progress by compare-and-set.

| Basis            | Required evidence                                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ordinary expiry  | Committed deletion, original deadline passed, no live protection. [Ordinary retention](../../../services/kernel/src/zones/resource-retention.ts) also requires empty withholding. |
| Early privacy    | Explicit platform intent on a deleted Zone. Preserve protected originals if coverage changes before work.                                                                      |
| Legal order      | Explicit intent plus the exact Zone, generation, scope and decision from Content. A supplied reference alone cannot establish that scope.                                      |
| Terminal account | Committed `access.erasure` identity, version, time, terminal state and captured primary-owner evidence.                                                                        |

The [ordinary record authority](../../../services/kernel/src/semantic/deletion-contract.md#ordinary-owner-issued-purge-authority)
covers only ordinary retention. Account erasure ends owner restoration immediately, even
inside the individual window. The [terminal participant](../../../services/kernel/src/zones/account-erasure-zone.ts)
defers held rows, retains grant progress and clears the matching owner. Its active public
payload branch gives no ownerless read exception. An account fence applies independently
of physical cleanup. Recheck disclosure through each native owner.

## Bounded cleanup and completion

[`purgeZonePage`](../../../services/kernel/src/zones/purge.ts) targets a single Zone. Its limit is
1–100. It can drain up to 32 grant pages under the command before yielding. The separate
[account path](../../../services/kernel/src/semantic/account-erasure.ts) saves its grant position.
The [retention path](../../../services/kernel/src/semantic/retention.ts) rechecks holds and restoration.
A null successor can also mean held, cancelled or ineligible. Never report completion from it.

**Requirements for complete cleanup.** Fence writes before destructive changes. Keep separate
durable positions for grants, history, physical copies and preparation. An inventory walk must
seek at most `K+1` ordered keys before hold filtering, apply at most `K` with `1 ≤ K ≤ 100`
and leave lookahead untouched. Use keyed wakeups for held rows. Across that invocation
share at most 16 payload targets, four History members and one physical copy. This inventory
bound is separate from the per-Zone grant loop.

After protection and child work settle, retain only nonpersonal identity, revisions, deletion
state and relation or count skeleton for sites that were public or unlisted. Remove always-private
payload and rows once outstanding copies are resolved. Keep minimal evidence needed to prevent
resurrection. Require the source inventory to close, every covered receipt and copy to have
a disposition, receiving holds to release and delayed effects to settle. Account erasure and
backup expiry each require their own owner proof.

## Storage seams and owner responsibilities

[The Zone writer](../../../services/kernel/src/zones/resource-head.ts) owns `zones.zone` and
the conditional head update. Lifecycle events carry only ID, revision and necessary decision
metadata. Replay must not publish a second event, return erased payload or undo a fence.
Access owns grants, Accounts owns the terminal barrier, Content owns order scope and
[History](../../../services/kernel/src/history/docs/zones.md#zone-receipts-outbox-events-and-current-closure-boundary)
owns receiving and shared copies.

**Open work.** The standalone purge helper does not establish a scheduled end-to-end worker.
Complete Content order validation, durable History processing and all-copy evidence remain
necessary. Check [rebinding](../../../services/kernel/test/zones/lifecycle-rebinding.test.ts),
[retention](../../../services/kernel/test/zones/record-retention.test.ts) and
[terminal erasure](../../../services/kernel/test/zones/account-erasure-user-cases.test.ts).
Race hold, restore and cleanup on separate connections through commit and rollback. At fixed
selected work grow unrelated Zones, histories, copies, viewers, prepared results and grants
independently across 64, 512 and 4,096. Include retries, empty seeks, locking, actual rows,
statements, payload bytes, receipt and outbox work. A single helper run cannot prove full
delivery or cost.
