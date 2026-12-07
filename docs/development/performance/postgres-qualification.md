# PostgreSQL version and tuning qualification

[Single-host workload](../../goals/performance.md#acceptance) · [Large-data acceptance](../../goals/performance.md#large-data-acceptance)

The dev/fixture pins are now 19.0. Release gate for this pin bump is a short disposable startup, core transactional read/write plus restart, and a known rollback; the extended comparisons below are for later performance attribution, not prerequisites. The historical environment below remains recorded. A disposable container at the pinned 19.0 digest kept its
committed row and excluded its rolled-back row after restart.

## Which PostgreSQL release produced the 218.8/s result?

The November 27 single-A run accepted 4,376 mixed requests in 20 seconds. Its registered launcher selected PostgreSQL 19 RC1, digest `b3cb7405059fd06f9ebae4aad4780b3788dfdd2acef1ac248ad9d56ced8abb06`. The Kernel and Auth fixtures now pin 19.0 at `4ea94de574c17f0372722806c949757050fbb1cd7648410fe45d6bba275cc00e`. At both publication boundaries record the running server's version string and numeric version from the actual connection alongside the source and image. RC and final can share a numeric version. The old run took 697.474 seconds of reported remote wall time, including a 251.248-second command. The next candidate's preparation and elapsed time remain unmeasured. [Kernel image](../../../services/kernel/scripts/database.ts) · [Original launcher and timing evidence](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/mixed-exhausted-issuer/historical-window-clock.json) · [Paired publication capture](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/joint-grade/ordinary-settlement-window/frozen-cut/README.md)

PostgreSQL 19 can report asynchronous I/O in `EXPLAIN (ANALYZE, IO, BUFFERS)` and full-page-image bytes in `EXPLAIN (ANALYZE, WAL)`. Use those observations on a representative statement from a disposable comparison to decide whether the plan reads too many pages, waits for reads, or creates excessive WAL. For the three measured successful ordinary Book searches, removing every observed PostgreSQL driver interval at the observed prices still leaves 118.207, 108.630 and 96.282 ms of HTTP time. A search change driven by SQL plans also needs pool, engine and application intervals from the same requests before predicting an end-to-end saving. [PostgreSQL 19 release notes](https://www.postgresql.org/docs/19/release-19.html) · [Successful Book path timings](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/book-title-comparison/ordinary-sql-cost/success-path.md)

## Baseline and candidate

- Earlier Kernel, Auth and compiler fixtures pinned a PostgreSQL 19 RC1 image; historical Goal check
  results used a separate RC1 artifact identity. Keep old receipts bound to their own digest and settings.
  Example registered A receipts captured 128 MiB shared buffers, max connections 100, explicit LZ4 WAL
  compression, and fsync, full-page writes and synchronous commit on. Compiler fixture memory settings and
  the local client binary do not identify current A/B database settings.
- PostgreSQL 19.0 became stable on November 19, 2026 ([version support](https://www.postgresql.org/support/versioning/),
  [release notes](https://www.postgresql.org/docs/19/release-19.html)). The [official container manifest](https://github.com/docker-library/official-images/blob/master/library/postgres)
  offers a 19.0 image. Use the matching OS/architecture variant if possible; verify its immutable registry
  digest and actually observed server version, then run the initial comparison on a disposable clone.
  Do not introduce a floating tag. Improvements advertised relative to 18 can already be in RC1; no
  performance uplift is credited from release notes.
- Capture the actual server version/image, initialized data and extensions, collation and catalog compatibility,
  config source, cgroup quotas and storage for each future claim. Public production is not a test target.
  A settings change, image-pin migration or rollout must have its own scope and rollback; do not attach a
  release-candidate volume to a different binary to find out whether it is compatible.

## Minimal comparisons, in order

1. **Version only:** baseline pinned RC1 and pinned stable 19.0 from matched logical restores; match architecture,
   extension builds, workload, effective settings and durability. Recompile Reylo/compiler bindings, check
   Auth/Kernel migrations and schema dump expectations, run full DTO/permission/rank/idempotency/publication
   parity; include durable restart. Explain natural plan changes instead of silently changing tuning.
2. **Memory and cold reads:** capture database/OS memory with OpenSearch/JVM, API, Auth, workers and cache
   competing on the same host. Test a small measured range of shared_buffers only if read/eviction counters
   justify it, effective_cache_size only as a planner estimate, and work_mem only for measured spilling
   operators with a per-operation/parallel-worker concurrency bound. A fixed share of host RAM is not a
   recommendation for a co-located stack. Measure resident and non-resident sets before attributing a gain.
3. **Commit and checkpoint tails:** keep fsync, full_page_writes, synchronous_commit and isolation on/unchanged.
   If WAL full-page images or checkpoint spikes dominate, test explicit LZ4 versus a verified available
   alternative such as Zstandard and/or checkpoint pacing with available disk and restart recovery time.
   Change one factor per initial comparison, retaining the default sync method unless same-device repeated
   evidence warrants a separate comparison. Track actual WAL bytes, flush counts/tails, temp spills,
   checkpoint frequency, correct commits and OpenSearch refresh/merge contention, not device throughput in
   isolation. See [WAL settings](https://www.postgresql.org/docs/19/runtime-config-wal.html).
4. **Plan and maintenance only if implicated:** run EXPLAIN for pinned read/write plan families on disposable
   data (ANALYZE actually executes statements). Use targeted table statistics and autovacuum changes when
   bloat/statistics/maintenance evidence warrants them. Try async I/O or worker sizing only when per-query
   and host waiting indicate eligible reads; do not infer async reads make WAL flushes cheaper. Change
   predicate-lock budget only if SSI lock promotion is implicated; ordinary advisory lock waits need a
   different fix. Use [I/O instrumentation](https://www.postgresql.org/docs/19/runtime-config-statistics.html)
   and [resource settings](https://www.postgresql.org/docs/19/runtime-config-resource.html).

Follow the smallest causal test with matched-version baseline/settings comparisons and a combined confirmation;
do not attribute a combined change to only one knob. Retain the same Detail/Search/Create contract, count useful
per-route throughput, p95/p99, retries/drops, peak memory/device queue and publication freshness/backlog age.
Record physical settings and measured deltas; a hot-cache win is insufficient. The new version and tuning have not been qualified for performance or deployed by this assessment.

The four-listener C diagnostic retained 268,546,152 bytes of WAL in the ordinary Book offer and client-drain
interval. Full-page images accounted for 53,958,800 bytes, or 20.1% of the interval. This fixture uses 32 MiB
shared buffers and a 256 MiB WAL target. Snapshot the effective compression, WAL target and WAL buffers in
future capacity receipts before comparing with a registered A result.
[Native WAL attribution](../../../.temp/neon-performance-audit/side-effects-wave-16/ordinary-wal-retained-attribution.json) ·
[Capacity settings capture](../../../services/kernel/scripts/database-capacity.py)

In the bounded synthetic PostgreSQL 18 fixture, updating the same 128 metadata rows immediately after
checkpoint generated 582,790 WAL bytes with compression off, 131,904 with LZ4, and 111,026 with Zstandard.
Every arm retained fsync, synchronous commit and full-page writes. The uncompressed and Zstandard run
postimages matched after an immediate stop and restart. This probe prices compressible full-page images.
Qualify useful throughput, CPU and recovery on the same matched service workload before adopting a setting.
[Restart and byte check](../../../.temp/neon-performance-audit/side-effects-wave-16/wal-compression-primitive.log) ·
[LZ4 control](../../../.temp/neon-performance-audit/side-effects-wave-16/wal-compression-lz4-primitive.log) ·
[PostgreSQL WAL compression](https://www.postgresql.org/docs/19/runtime-config-wal.html#GUC-WAL-COMPRESSION)
