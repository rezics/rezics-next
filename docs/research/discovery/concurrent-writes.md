# Ordering a public filter against concurrent writes

[Current contract](../../../services/kernel/src/search/public-filter-consumer-contract.md)

A candidate timestamp alone cannot establish which writes are visible. These schedules compare finite observations under overlapping transactions.

## Commit-visible cut: correctness versus indexed cost

P `src/backend/utils/adt/xid8funcs.c:188–218,371–411` implements snapshot visibility using xmin/xmax and sorted
in-progress top-level transaction IDs. [Version-19 functions](https://www.postgresql.org/docs/19/functions-info.html)
describe `pg_current_snapshot`, `pg_snapshot_xip` and `pg_visible_in_snapshot`, including the subtransaction warning.
Within ONE PostgreSQL database, retain start snapshot S and examine a FRESH final statement snapshot F. For a
head row visible in F, a writer not visible in S identifies a head change since S, including a lower allocated
transaction that committed late. Keeping the start repeatable-read snapshot for final instead would miss changes;
[transaction isolation](https://www.postgresql.org/docs/19/transaction-iso.html) explains that fixed visibility.

For the latest committed head per home, the exact split is:

```sql
-- Illustrative final lookup; S must resolve from retained native start, not caller JSON.
/* semantic.privacy-final */
SELECT home, epoch, position FROM h WHERE writer >= pg_snapshot_xmax($1::pg_snapshot)
UNION ALL
SELECT h.home, h.epoch, h.position
FROM pg_snapshot_xip($1::pg_snapshot) AS x(writer)
JOIN h USING (writer);
```

The ranges are disjoint. The final MVCC snapshot removes still-uncommitted/aborted writers. A later home writer
cannot erase the change: if it was invisible at S, it too lies in one branch. Writers sharing a transaction across
multiple reductions in their home still advance monotonically. ACK must not overwrite `writer`; otherwise an
ordinary ACK write corrupts the change evidence. Restore/ordinary writes must not erase privacy evidence either.
Snapshot visibility does not assert that an aborted transaction committed; this reasoning applies only to rows
actually visible in F. Home-local locks do not make writer XIDs numerically monotonic across transactions.

**Correct visibility is not a budget proof.** Let A be S's in-progress top-level XID count. P's structure stores
`24 + 8A` bytes before external encoding, and `pg_current_snapshot` copies/sorts that array. The second branch
enumerates A rows and performs up to A index probes, even if every transaction is ordinary unrelated work and
behind=changed=0. Choosing A=4096 breaks the 64-row coverage allowance without one relevant reduction.
Retaining S server-side saves transport, not metadata traversal, storage or index work. Native proc-array work
also needs accounting. A `writer >= xmin(S)` scan instead visits arbitrarily many already-committed heads behind
one long-running old transaction; applying `pg_visible_in_snapshot` as a filter does not make it an index bound.
No snapshot-dependent partial index supplies this predicate. This candidate needs a bounded privacy-specific
commit-visible access primitive; an opaque snapshot token alone is insufficient.

Additional tempting substitutions fail independently:

| Construction | Falsifiable counterexample or boundary |
| --- | --- |
| Precommit sequence, UUID or wall-time high-water mark | T1 allocates 10 and waits; T2 allocates 11 and commits; start retains 11; T1 commits during query. Final `position > 11` misses T1. Per-home position is safe locally, not a global commit order. |
| Current dirty bit / live ACK | Query starts on old PIT; reduction commits, physical repair completes and ACK clears dirty; final sees clean and leaks stale exclusion/order. Changed-since-start evidence must survive ACK. |
| Exported repeatable-read snapshot | Retaining its exporter holds a transaction/connection and vacuum horizon; final on the same snapshot cannot see intervening commits. A serialized snapshot value is different and has the A-dependent cost above. See [snapshot synchronization](https://www.postgresql.org/docs/19/functions-admin.html#FUNCTIONS-SNAPSHOT-SYNCHRONIZATION). |
| Commit timestamps / current WAL location | Wall-clock order is not a visibility proof; a WAL location read or row's precommit WAL position is not its committed transaction's visibility frontier. No SQL trigger here publishes the future commit record atomically into an indexed row. |
| Logical decoding / commit LSN | Native decoding can expose committed transactions and replay after crash, but a committed reduction can precede decoder publication. Waiting for decoder catch-up needs a proven current barrier and charged WAL/metadata work, not a lag allowance. Slots retain resources and can replay duplicates; see [logical decoding](https://www.postgresql.org/docs/19/logicaldecoding-explanation.html), P `doc/src/sgml/logicaldecoding.sgml`. |
| Serialized global transactional counter | A common row lock held through every reduction commit gives a valid scalar visibility order in one database. It adds cross-home shared writes/serialization to single-partition commands and still needs scoped/coalesced indexes without unbounded registration fanout. It is an owner architecture choice, not an accepted free counter. |
| Cached all-home registry / multi-database snapshots | Explicit coverage/ownership changes must invalidate observations atomically. PostgreSQL snapshots apply to one database; there is no demonstrated two-statement cross-owner cut/availability composition. Missing/moved owners cannot become zero. |
