# How publication timing changes a moderation signal

[Current contract](../../products/community/boards.md)

A Board can receive events in a different order from the order they were published. The useful comparison is whether a detector changes its decision when the same event arrives late. These examples explain the clocks and the replay conditions.

## External precedents

- **Apache Kafka Streams 4.3.0.** Sliding windows align to record times. The pinned processor advances
  observed stream time, derives the grace cutoff, skips expired records and reads a keyed window store
  in reverse or forward order. Its expiry test checks the skipped-record log and metric. Transfer
  ordered state, explicit lateness and visible coverage loss. Kafka's documented endpoints are both
  inclusive, and stream-time progress depends on observed records. REZICS can use a half-open
  interval and a durable database-time due wake so an idle Board still finalizes. Source erasure and
  canonical Post deduplication stay with Content.
  [Fixed window specification](https://github.com/apache/kafka/blob/a9ce3221537b8653448750697915607dc7936cf3/docs/streams/developer-guide/dsl-api.md#L4575-L4612) ·
  [Pinned processor](https://github.com/apache/kafka/blob/a9ce3221537b8653448750697915607dc7936cf3/streams/src/main/java/org/apache/kafka/streams/kstream/internals/KStreamSlidingWindowAggregate.java#L125-L160) ·
  [Pinned expiry test](https://github.com/apache/kafka/blob/a9ce3221537b8653448750697915607dc7936cf3/streams/src/test/java/org/apache/kafka/streams/kstream/internals/KStreamSlidingWindowAggregateTest.java#L1494-L1554).
- **Discourse 3.5.0.** Its Lua limiter checks the current count and oldest timestamp, then atomically
  trims and expires a Redis list at a fixed capacity. It uses admission time. One branch also
  records requests it refused. Transfer explicit cardinality and atomic expiry, keeping the count
  tied to successfully published, deduplicated, native Posts. A fixed-size list can discard precisely the
  tail a later window needs. [Pinned Lua admission policies](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/lib/rate_limiter.rb#L80-L123).
- **PostgreSQL 18.** A matching B-tree can return the first ordered rows from a narrow leading
  equality prefix and time range. A result limit applied after a broad scan or after live predicates
  outside the index does not give a work bound. Use narrow seeks and an explicit probe budget.
  Report budget exhaustion as incomplete coverage, even when fewer than six eligible proofs are found.
  [Ordered index scans](https://www.postgresql.org/docs/18/indexes-ordering.html) ·
  [Multicolumn index bounds](https://www.postgresql.org/docs/18/indexes-multicolumn.html).
