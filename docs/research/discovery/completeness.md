# Which updates can a completeness check miss?

[Current contract](../../../services/kernel/src/search/public-filter-consumer-contract.md)

A clustered schedule and delayed publication can make a set look complete before it is safe to use. The cases below examine the ordering guarantee a reader actually needs.

## Competing schedules and physical ACK

These schedules are falsifiable requirements for the actual future runtime, not claimed experimental results.

| Schedule | Required result / concrete shortcut failure |
| --- | --- |
| Lower allocation commits late | T1 allocates n on home A and waits; T2 allocates n+1 on B and commits; start takes n+1; T1 commits; final `stamp > n+1` misses A. Snapshot-XIP handles visibility but must pass its indexed cost; serialized UPDATE must hold its lock until commit. |
| Reduction then ACK during query | Retain immutable observation and start; execute zero-candidate NOT K or K-based order; reduce K on an excluded subject; genuinely repair local+foreign and ACK; final pending is empty. Changed relevant evidence must still prepare/restart the original execution. |
| Snapshot older than query start | Open PIT/build at C; reduce K and repair/ACK; start a new query S on that old observation. Comparing only S to final misses the already unsafe snapshot. Start must validate retained covered C as well; latest live ACK cannot advance C. |
| Overlapping source snapshots | Wold reads version v; another command changes source and Wnew repairs v+1. External versioning orders visible bodies while a version remains known, but Wold's later physical effect is not undone by a lost checkpoint CAS. |
| Lost dirty / ACK race | Repair through p reads old head; reduction p+1 commits; ACK blindly deletes dirty row. Final sees clean incorrectly. Reduction, ACK, head comparison and routing revision need one native serialization/CAS discipline. |
| Late foreign registration | Dependency owner reduces before a selected-but-ineligible source registers. Registration must inspect/catch up actual owner history and block publication until complete; looking only at visible indexed values loses restoration and negatives. |
| Crash / ambiguous HTTP | Sink effect may precede lost response. No ACK from assumed success; recover persisted bounded input/frontier, inspect actual winning version/visibility and dependencies. Replaying the old body after a newer deletion is unsafe. |
| Restore / log gap / move | Source key becomes eligible again; retained locators find it, own-source version advances. Pruned required log or moved/missing owner yields changed/unready, never empty/exhausted/zero. |

For the lost-dirty race, a same-row sketch is `ack := greatest(ack,p); behind := head > ack` under the same
home/registration lock that reduction maintenance uses, with exact generation/routing-revision checks. If reduction
wins first, ACK observes the higher head and leaves behind; if ACK wins first, reduction sets behind afterward.
This closes that race **only if** all affected summaries are atomically maintained. Prefix completion additionally
requires every earlier local/foreign repair, not merely the maximum successful position. A losing CAS must read
and verify a real competing winner. No DB checkout remains held across engine/foreign I/O.

The actual sink uses source-home position as external version (`search/document.ts:documentActions/bulkLines`).
A foreign target reduction does not advance that source position. Repairing a source with a changed body at the
same version returns 409 under external versioning; `writeIndexActions`' refresh can expose the OLD winner.
Dependent own-home source advancement and exact winner-body/definition evidence are missing prerequisites.

**Physical resurrection counterexample:** hold a real old external-version index request v before dispatch;
delete the document at v+1 and refresh; advance a checkpoint/putative ACK; allow delete-version retention to expire;
dispatch v and refresh. OpenSearch can accept it as a new document. In 3.9.0,
`InternalEngine.resolveDocVersion` forgets aged delete versions, `pruneDeletedTombstones` uses age/checkpoint,
and `VersionType.EXTERNAL` accepts a missing document.[O1] Long but finite `gc_deletes`, public candidate
suppression and a CAS after the physical write do not prevent this. Permanent soft tombstones are excluded.
`services/kernel/test/search/late-write-pruning.test.ts:194-354` contains real source/transport/GC and checkpoint-loss
schedules plus separate public/physical assertions. It was inspected, not run; its existence is no passing capture.

`aroundApply` is the existing place to enroll/admit and drain the **actual** source read and write. Local relay
pause waits its own promises, including withheld responses; it cannot prove another process or retry queue has
no old payload. OpenSearch's native add-write-block action drains in-flight writes across shards, with at least
two cluster-state updates; internal shard permits are not a public per-source lease.[O2] A retained write block
also prevents repairs; unblocking permits a still-held old client request. Task absence, connection closure and
request timeout likewise need a custody proof. No inspected API revokes all future external-version requests
belonging to an application consumer generation. Conditional seq_no/primary_term writes protect cooperating
requests; they cannot fence an already held unconditional/external write. No independent fence is deployed here.

A PIT retains the original reader/segments; refreshing the live index cannot sanitize that PIT.[O3]
Prepared generations similarly need immutable membership and guarded publication. Capture/first execution must
establish covered/start evidence before the engine snapshot it protects, or validate the intervening gap. Later
queries compare that SAME covered cut plus their execution start in the two observations; an extra capture sweep
is not free. Renewal retains identity/cut. Lost/expired/closed evidence prepares. Close must drain users before
releasing retained references; closing a PIT does not itself prove secure physical erasure of its segment files.
