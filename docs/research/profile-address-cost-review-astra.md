# Cost of resolving a scoped Profile address

**Finding.** With a known starting scope and a unique child index, `@npm/@aaa/bbb` needs three dependent name lookups. REZICS creates the ordinary Profile named `npm`. The first lookup finds `npm` in the starting scope’s implicit Profile namespace, the second finds `aaa` in npm’s Profile namespace, and the last finds `bbb` in aaa’s ordinary namespace. Each stored name is bare. The parser consumes `@` as a selector. A private, local or global start changes the initial scope and its admission, while all three use the same walk. A failed private lookup stops there. Trying other starts would change the meaning as well as the cost.

This review analyzes the proposed walk and reports one local PostgreSQL index experiment. The papers measure their own systems. Production Profile traversal and authorization costs remain unmeasured.

## What depth and breadth cost

Represent each edge by a unique key `(route, scope ID, namespace selector, normalized name)` pointing directly to a stable target. The selector can be implicit in a namespace ID if it is available from the scope without another read. A separate stored lookup to discover that ID must be charged. Only a target exposing a scope can consume the next component. A target owner's read still decides the final disclosure.

Let `d` be the number of components, `B` the input bytes, `Lᵢ` the length of component i, and `Hᵢ` the population of the physical index at the corresponding home. Normalize each component once under a bounded byte grammar. The successful walk parses O(B) bytes and performs exactly d logical edge lookups. A miss at component k takes k. A balanced B-tree with effective page fanout f has an idealized O(1 + log_f Hᵢ) index-page path per lookup, plus visibility, tuple and native owner reads. In a shared physical index Hᵢ can exceed this scope's child count. Byte comparisons against a long shared prefix can examine O((1 + Lᵢ) log(1 + Hᵢ)) bytes per lookup under a binary comparison model. Wide keys can lower page fanout. Buffer hits, dead tuple versions, waits and retries distinguish this model from a latency bound. PostgreSQL documents the balanced structure and the value of equality on the leading index columns. [PostgreSQL B-tree implementation](https://www.postgresql.org/docs/current/btree.html), [multicolumn indexes](https://www.postgresql.org/docs/current/indexes-multicolumn.html).

Breadth contributes index depth and contention. Looking up one child in a million siblings needs no sibling scan. Depth contributes a serial dependency because a cold walker with opaque child IDs must learn the next scope before constructing its next key. Three logical lookups might run in one process, on one database or across three homes. One HTTP call does not collapse remote dependencies. Hashing full keys across homes can spread the *different* children of one wide scope, assuming adequate hash distribution. It still sends every cold request for the same root edge to its home. A routed hash selects a home; compare the full key there for deterministic identity. An in-memory hash table offers expected constant probe count under suitable assumptions, plus key bytes and equality checks. That expectation cannot establish a worst-case disk, RPC or end-to-end bound. REZICS currently requires single-partition writes and describes snapshots per database. [Native access rules](../architecture.md#data-access).

## Aliases, mounts and concurrency

A direct alias is one more edge to the same stable target. A mount of a scope can use one edge to its stable scope ID. Renaming an edge leaves descendant rows keyed by that ID. Base storage is O(E + S + K) for E edges, S scopes and K stored name bytes with bounded target IDs. Reverse indexes, history, private evidence, recovery receipts and replicas have additional costs. If two different names at each of d levels reach the same next scope, **2d edges represent 2ᵈ full spellings**. A cache materializing every expanded path, or a sitemap enumerating every alias, can therefore be exponential. Even a single long chain stores quadratic total prefix bytes if every full prefix is materialized. Retain observed hot prefixes only if their use pays for validation.

Every ordinary lookup consumes a component. Even when explicit mounts revisit an earlier scope, evaluating a supplied finite path completes within its depth bound. Recursive enumeration, redirects that consume no component and attempts to derive a unique canonical ancestry need independent semantics. A traversable mount can expose its own path while another mount to the same target is private. Cache admitted results under the starting scope, route selectors, visitor and current policy, and enforce the target owner's disclosure on every visit. Never cache public access by target ID alone. Immediate withdrawal of a mount can fence a whole subtree through that edge. Scrubbing A stored reverse references still costs Ω(A) total work.

A unique child key settles competing creates. Cross-home rename needs an observable contract. Adding an alias first and retiring the original after acknowledgement exposes an overlap. If callers require one atomic switch, use an owner-controlled revision or a recoverable coordinated protocol and measure its contention. Two independent writes cannot guarantee that switch. A check for cycles before writing also races with a concurrent move if acyclicity is required for primary containment. Keep containment invariants distinct from alias traversal.

**Disclosure race.** A reader sees private mount M → scope S. A writer removes M and then publishes b inside S. An unchecked walk can return b by combining two observations even though the authorized path never existed. A practical consistency test is to collect non-reusable versions of *all* traversed edges, access evidence and the target observation, then validate those same versions against fresh authoritative reads after the first collection completes. With monotonic versions covering every relevant change, individually current reads and checks for expiry, unchanged observations have an overlapping validity interval at the end of the first collection. Re-reading an old repeatable-read snapshot or comparing IDs through an A→B→A change proves nothing. Owner rules may require a stronger fence at disclosure. Charge a second pass or an equivalent authority protocol, cap attempts under churn, and return an explicit retryable outcome when evidence is unavailable.

## Evidence and a discriminating experiment

IndexFS dynamically partitions a wide directory and uses leased directory-entry caching to relieve hot ancestors. Splitting distributes siblings. Serving leased lookups on one popular ancestor shifts cost to writers, which wait for outstanding leases to expire. InfiniFS parallelizes speculative path lookup using predictable directory IDs, and uses a rename coordinator and server broadcasts for invalidation. Its design assumes comparatively infrequent directory renames. Adopting its latency benefit here would require measuring prediction misses, validation, Profile renames and privacy revocations on the actual workload. Neither paper validates REZICS authorization or supplies a transferable throughput figure. [Ren et al., IndexFS, SC 2014, §II.A–B](https://www.pdl.cmu.edu/ftp/FS/IndexFS-SC14.pdf), [Lv et al., InfiniFS, FAST 2022, §§3–5](https://www.usenix.org/system/files/fast22-lv.pdf).

Vary depth and sibling count independently. Include equal-byte paths with many short components versus a few long ones, shared-prefix near-misses, one popular read-only Profile with many cold leaves, many unrelated Profiles, and a writer repeatedly revoking a popular private mount. Compare fresh and warm reads, warm failures and races. Record examined keys, key bytes, shared reads/hits, remote rounds, owner checks, validation retries and p95/p99 latency. A PostgreSQL index probe can establish planner and buffer behavior for its fixture. Distributed admission needs a separate test that revokes M between the two observed reads and withholds b.

## Local PostgreSQL observation

An isolated PostgreSQL 18.6 instance used one database, a Unix socket, 8 KiB pages, 32 MiB shared buffers and the default planner. A covering primary key indexed 14 fixed bindings across 11 distinct parents. Each scale added the same number of siblings to every parent, with names `f` followed by eight decimal digits and selector `n % 2`. After `VACUUM ANALYZE`, each literal path ran once to warm it before `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)`.

| Extra children per parent | Total bindings | Index-only scan loops at depths 1 / 2 / 3 / 8 | Shared buffer hits at depths 1 / 2 / 3 / 8 |
| ---: | ---: | --- | --- |
| 64 | 718 | 1 / 2 / 3 / 8 | 3 / 5 / 7 / 17 |
| 4,096 | 45,070 | 1 / 2 / 3 / 8 | 4 / 7 / 10 / 25 |
| 65,536 | 720,910 | 1 / 2 / 3 / 8 | 4 / 7 / 10 / 25 |

At all three sizes, `@npm/@aaa/bbb` returned 2000 and `@aaa/bbb` returned 4000. Each additional component caused another execution of the exact index scan. Warmed paths recorded zero shared reads and zero heap fetches. A buffer hit counts an access, so repeated visits to the same page can contribute several hits. The experiment measured neither cold disk I/O nor production authorization, cross-home round trips or wall-clock latency.

The following equivalent fixture reproduces the family of index plans. Set the psql variable `width` to 64, 4096 or 65536 and use a fresh table for each run. Exact hit counts can vary with physical layout.

```sql
CREATE TABLE binding (
    parent_id bigint NOT NULL,
    selector smallint NOT NULL,
    name_key text COLLATE "C" NOT NULL,
    target_id bigint NOT NULL,
    PRIMARY KEY (parent_id, selector, name_key) INCLUDE (target_id)
);
INSERT INTO binding VALUES
    (1, 1, 'npm', 10), (10, 1, 'aaa', 20), (20, 0, 'bbb', 2000),
    (1, 1, 'aaa', 30), (30, 0, 'bbb', 4000), (30, 0, 'alias', 4000);
INSERT INTO binding
SELECT CASE WHEN i = 1 THEN 1 ELSE 99 + i END,
       0, 's' || i, 100 + i
FROM generate_series(1, 8) AS steps(i);
INSERT INTO binding
SELECT p.parent_id, (n % 2)::smallint, 'f' || lpad(n::text, 8, '0'), 5000 + n
FROM (SELECT DISTINCT parent_id FROM binding) AS p
CROSS JOIN generate_series(1, :width) AS siblings(n);
VACUUM ANALYZE binding;
```

Run the walk first without the `EXPLAIN` line, then with it. For the two-component path use selector array `[1,0]` and names `['aaa','bbb']`. For depth one use `[1]` and `['npm']`. For depth eight use eight zero selectors and names `s1` through `s8`.

```sql
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
WITH RECURSIVE input(selectors, names) AS (
    VALUES (ARRAY[1,1,0]::smallint[], ARRAY['npm','aaa','bbb']::text[])
), walk(depth, scope_id) AS (
    VALUES (0, 1::bigint)
    UNION ALL
    SELECT w.depth + 1, edge.target_id
    FROM walk AS w CROSS JOIN input AS i
    CROSS JOIN LATERAL (
        SELECT b.target_id
        FROM binding AS b
        WHERE b.parent_id = w.scope_id
          AND b.selector = i.selectors[w.depth + 1]
          AND b.name_key = i.names[w.depth + 1]
        LIMIT 1
    ) AS edge
    WHERE w.depth < cardinality(i.names)
)
SELECT scope_id FROM walk CROSS JOIN input WHERE depth = cardinality(names);
```

**Decision threshold.** Start with one indexed forward edge per component. Consider a bounded prefix cache when repeated hot-prefix traffic dominates its measured validation cost. Consider partitioning a very wide scope when unrelated child writes interfere. If common paths are deep, authorization changes are frequent or rename must be immediately atomic across homes, measure those requirements directly before promising near-constant resolution time.
