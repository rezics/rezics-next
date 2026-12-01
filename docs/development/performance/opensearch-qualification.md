# OpenSearch version and tuning qualification

[Large-data acceptance](../../goals/performance.md#large-data-acceptance) · [PostgreSQL comparison](postgres-qualification.md) · [Search owner contract](../../../services/kernel/src/search/README.md)

The November 2026 qualification targeted the 3.10.1 fixture pin. Release gate for this pin bump is a short disposable startup, matching ICU and index/search smoke, and a known rollback when touching a deployed system. No cross-version ranking equality or extended capacity benchmark is required before continuing performance fixes.

The prior Kernel search image and Goal evidence used distinct immutable 3.9.0 pins. The Kernel image installs
analysis-icu for NFKC case folding, Traditional/Simplified, and kana normalization in the CJK analyzer.
Do not infer A/B deployed versions from these fixture pins. OpenSearch 3.10.1 shipped as a stable release on
November 24, 2026 with a bundled JDK security update. The documented Lucene versions are 10.5.1 in 3.9.0
and 10.6.0 in 3.10.x. This makes 3.10.1 the first comparison candidate, not a claimed ranking speedup.
[Release history](https://docs.opensearch.org/latest/version-history/) · [Artifacts](https://opensearch.org/artifacts/by-version/#release-v3101) · [Compatibility](https://docs.opensearch.org/latest/migrate-or-upgrade/)

1. Prove the exact base digest and matching plugin/build identity on the host architecture. Pin the JDK and
   manifest. Keep application revision, PostgreSQL image/settings, JVM heap, mappings, analyzers, shard count,
   refresh and merge settings, workload and durability fixed for the initial version-only comparison.
2. Use an isolated old-generation restore and independently a matched deterministic fresh reindex on both engine
   versions; separate snapshot compatibility from behavior/performance after rebuild. The new engine's native
   analyzer and scorer results are the baseline for the new index generation. Do not require cross-version equality
   of tokens, scores, order, counts, highlights or cursor encodings, or discard legitimate changes as regressions.
   Grade each engine version against its own reference, on the same corpus and query mix, keeping product constraints:
   correct CJK search and highlights for that generation, stable tie-breaking and PIT/keyset behavior within the
   generation, current disclosure/withdrawal even with a retained snapshot, and per-item publication/replay. An
   engine-version difference is not an authorization exception or permission to weaken an existing product contract.
3. Under identical load record useful search completions and p95/p99, scorer/candidate work, engine CPU and
   application CPU, JVM heap/GC, filesystem cache and shared disk queue, merge/refresh pressure, and durable
   acknowledgement-to-visible time/oldest pending age. Run resident and nonresident workloads with ordinary
   PostgreSQL writes. Tune heap, refresh pacing, and shard/merge parameters only after attributing a measured
   bottleneck. No product changes to ranking, hybrid search, or freshness as part of the comparison.
4. Keep an untouched old-version snapshot or intact old generation and verify restore/catch-up from actual source
   and checkpoint before planning cutover. Do not downgrade a new-version data directory. Do not assume an old PIT
   can resume on a different cluster or generation; retain the owner-approved continuation/restart contract.
   [Upgrade and rollback guidance](https://docs.opensearch.org/latest/migrate-or-upgrade/rolling-upgrade/)

After isolated engine comparisons, rerun the combined origin test on the intended versions with the same single-A
target and no shared cache credit. The source pin bump is not a live upgrade or a benchmark result.
