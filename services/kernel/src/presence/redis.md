# Presence storage

[Kernel setup](../../README.md#environment) · [Hosted configuration](../../../../tools/release/README.md#presence)

Use a dedicated standalone Redis primary for one deployment. Every API listener shares this endpoint.
Redis Cluster cannot atomically update the keys of one actor and their unrelated audiences in this model.
Keep staging and production on separate instances. Redis [Pub/Sub](https://redis.io/docs/latest/develop/pubsub/)
channels cross logical databases, and losing a notification is possible even when the underlying write succeeds.

## One update

The caller supplies the current privacy revision, its verified account and one tab's sequence and complete
set of authorized activities. The [adapter](redis.ts) reads the account and Redis clock together.
The [reducer](redis-state.ts) checks the revision and sequence, replaces one tab, then takes the latest
deadline per scope across that account. Closing the phone leaves the laptop active. The recent indicator
can survive the last tab until its original deadline. A privacy revision drops all earlier clients and
their recent indicators. A delayed revoke for a revision already installed by a newer heartbeat does nothing.

A [Lua script](redis-scripts.ts) compares the original account record, replaces it and updates the
affected sorted sets atomically. Every sorted set has one member per account with the maximum deadline
as its score. A concurrent tab causes a retry with the fresh account. All client sequences, including
a closed tab's, stay fenced for three minutes from their last accepted update. New activity never
extends a closed tab's fence. PostgreSQL retains the current privacy revision after Redis loss.

Renewals update scores silently. Changing who is active publishes a scope identifier that can wake
a fresh authorized read. Count-only scopes skip these notifications and cannot return identities.
Private disclosure always belongs to the application. An interrupted subscription reconnects with
backoff. Periodic snapshots and a fresh snapshot on stream replacement repair missed hints.
A lost Redis instance starts empty. Active clients renew their own leases. Never replay old activity,
restore a Redis dump or block a committed reply on delivery of its wake.

## Cost and expiry

These are design bounds. The [isolated stack case](../../test/presence/redis-stack.ts) covers the
native interaction between two stores. It supplies no production throughput measurement.

- One API listener uses one command connection and at most one subscription. It admits up to 256 concurrent
  store operations with a 750 ms budget each. A timeout closes the affected socket. The per-account
  fixed-window budget increments only on admission. A rejection leaves its original expiry intact.
- One account holds at most eight active clients, ten submitted leases per client and 64 recently used
  client IDs, including closed tabs. The first excess active client cannot evict an existing one.
  Only one distinct recent scope exists per account. The serialized actor value, comparisons and edits
  stay bounded independently of the audience. An update tries at most eight read and commit pairs.
  The first use of each script after Redis loses its script cache can need an extra call.
- Let H be the number of accounts in a scope and D the number of scheduled scopes. Each changed
  scope costs O(log H + log D) for a named update, plus delivery to subscribed API listeners.
  Count updates trim up to 32 expired scores and use no global due queue.
  A snapshot reads up to 56 scopes. [ZCOUNT](https://redis.io/docs/latest/commands/zcount/)
  takes O(log H) per scope. A named preview also reads at most eight IDs. The visibility decision
  and the preview limit apply again before a result leaves Kernel.
- Scores at or below the Redis clock are excluded even if cleanup is behind. Each listener checks up
  to 48 due named scopes every 750 ms, waiting 25 ms after a full batch. A pass removes at most 32
  expired accounts per scope, then reschedules its earliest remaining deadline. Idle keys also have
  a three-minute expiry. Reads need neither a complete sweep nor timely keyspace notifications.
- Monitor memory, rejected writes, command latency, lost connections and the oldest due score when
  sizing the primary. Materially growing cleanup lag or rejected writes under normal demand requires
  revisiting capacity. Keep all-or-nothing account updates and scope reads in one placement.
