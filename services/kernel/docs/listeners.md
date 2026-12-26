# Size HTTP listeners, pools and queues

Choose totals for one launch. A listener group divides those totals across isolates. Budget the
[worker](worker.md), Auth and operational sessions separately. Check the
[listener plan](../src/http/listeners.ts) before changing placement.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Default admission

`KERNEL_POOL_ACQUIRE_TIMEOUT_MS` defaults to 200 ms and accepts
50–10,000 whole milliseconds. Development database setup supplies 10,000 ms unless already configured.
`KERNEL_HTTP_POOL_SIZE` sets the foreground
PostgreSQL pool size (default 10, range 1–100). Before serving, the server opens and retains that many connections plus
`KERNEL_HTTP_HEALTH_PERMITS` connections for health probes (default 2, range 1–8). Budget these connections alongside
worker, Auth and operational clients. `KERNEL_HTTP_PERMITS` sets concurrent native HTTP jobs (default 8, range 1–128).
`KERNEL_HTTP_BEARER_PERMITS` sets the independent bearer verification limit (default 4, range 1–32).
Admission defaults to at most 32 queued waiters across lanes. A signed request for a gated route, rate-charged
route or marked native read returns `503 overloaded` before its account lookup if normal work can neither start
nor enter the queue. Normal and health work can displace a queued bearer. Subject Search uses one normal permit
for its opening platform gates and sequential Access preparation. Subject Create uses its normal permit for
its mounted write-rate charge and creation, including receipt replay. Size native permits from measured held
time and size connections from measured
checkout demand and database headroom.

`KERNEL_NORMAL_QUEUE_LIMIT` sets how many normal requests the API can queue while its normal permits
are in use. It accepts whole numbers from 0 through 32. Dedicated Search processes can set it independently.
By default all three lanes share the configured listener's waiting slots.

## Reserve capacity for Search

For a controlled comparison, `KERNEL_HTTP_SEARCH_PERMITS` dedicates part of the existing native budget to
Subject Search, facets, suggestions, trending searches, Knowledge discovery and profile contribution search.
Leave it unset to keep shared admission. Use a positive integer and leave at least one native permit for each
side on every listener. Each side also needs a bearer permit per listener. Startup rejects an impossible split.
A listener gives Search its fraction of bearer permits, queue slots, normal queue limit and funded return slots,
rounded down with at least one each where two are available. A sole slot stays with ordinary work.
For example, on one listener with 32 native permits, four bearer permits and 32 waiting slots, a setting of
8 gives Search 8 native permits, one bearer permit and eight waiting slots. Ordinary work gets 24, three
and 24 respectively. Each side has one funded return. Health retains all its dedicated permits.

The mounted operation selects the scheduler before authentication. The opening gate, Access preparation,
rank group, continuation and retries all stay with it. A linked Book Detail uses ordinary admission with its
existing single-use scheduling credit. A full scheduler refuses excess work with `503 overloaded` even if
the other side is idle. Both sides share ingress bytes, CPU and, by default, the foreground pool. Compare
ordinary reading tails and complete Search journeys during a burst and after drain at fixed total budgets.
The
[earlier queue rotation](../../../docs/development/performance/neon-qualification.md#search-and-create-under-shared-native-admission)
lost timely results. This split still needs a matched measurement before selecting a default.

## Separate checkout queues

`KERNEL_HTTP_POOL_POLICY` defaults to `shared`. Set it to `separate` to isolate PostgreSQL checkout
queues independently of admission. Each listener needs at least four foreground sessions. It dedicates
one quarter of its local sessions, rounded down, to the mounted Search operations above and the same
number to other methods besides GET, HEAD and OPTIONS. Ordinary reads keep the remainder. For example,
a ten-session listener assigns two sessions each to Search and writes and six to ordinary reads.
The mounted operation selects its queue before bearer verification. Each queue observes the existing
checkout timeout even when another queue has idle sessions. [The logical pool](../src/database/http-pool.ts)
warms all sessions and reports aggregate counts. Health stays separate.

In separate mode the [Book writer queue](../src/semantic/http/create-admission.ts)
limits active originals to the number of dedicated write sessions on this listener.
Clean commits still allow recovery after a burst of conflicts. Additional writers
wait in the existing bounded queue before taking a Normal permit. The limit creates
no claim on a particular connection. Other operations keep their own deadlines
and can still need the same write pool.

When a Book writer finishes, its listener considers at most four waiting
originals in order. Prefer the one furthest from the nearest active home,
counting distances of 256 partitions or more equally. A tie favors the
earlier arrival and no original can be passed more than twice. Dispatch
immediately even if every home is close. Listeners share only a bounded
array of active home numbers, one cell per configured Normal permit.
Stale and missing hints can affect order only. A retry retains its writer
position. New arrivals, denials, aborts, replay and retry still use the
original queue budget, deadline, route, authority and transaction.
See the [physical overlap measurements](../../../docs/development/performance/parallel-diagnosis.md).

## Share a port on Linux

On Linux, set `KERNEL_HTTP_WORKERS` to 2 through 8 to run direct HTTP listeners on one address in separate Bun
worker isolates. The default is one listener. In a group the [CLI](../src/server.ts) reads only the listener
address and budgets. Each serving isolate validates the full configuration and loads the [HTTP host](../src/server-host.ts)
with its native SQL before binding. A programmatic import still exposes the same synchronous host functions.
The configured native permits, foreground sessions, health sessions,
bearer permits, waiting slots and reserved return positions are totals for this launch. Each listener needs at
least one permit or connection from each configured running budget. For example, four listeners on an isolated
host can use `KERNEL_HTTP_WORKERS=4 KERNEL_HTTP_PERMITS=32 KERNEL_HTTP_POOL_SIZE=40 KERNEL_HTTP_HEALTH_PERMITS=4`,
with the default four bearer permits. Mounted body readers share a byte budget based on the total native and
queue limits and the largest mounted body limit. The standard parser, Content readers and raw Stripe verifier
charge at their existing read boundary. Each listener uses its own socket peer for rate attribution.
The launcher announces the address once every listener has opened its pools and drains the whole group on a
shutdown signal or a listener failure. The publication worker remains a separate service.

## Place Subject operations on private executors

`KERNEL_HTTP_PLACEMENT` defaults to `shared`. The experimental `subjects` setting
requires four workers, shared local pools and no separate Search permit setting.
Two listeners bind the public address. For ordinary JSON POSTs they pass Subject
Search and facets to one private executor and Subject creation to another.
All other routes remain local. Both entries compile every public route.
Each [private executor](../src/http/subject-kernel.ts)
compiles its native route group. During startup the first entry sends its complete
action and viewer binding catalogues over separate setup ports. Each executor
builds Access and viewer readers locally and checks the mounted POST schemas,
admission, exposure and rates against the entry before reporting readiness.
A disagreement fails startup for the group.

The [dispatcher](../src/http/subject-dispatch.ts) passes the raw bytes,
original deadline, headers and peer. The receiving app still
checks the body, rate, authority, disclosure and admission. No bearer decision
or grant crosses this boundary. The bounded transfer holds its body reservation
until the executor replies or disconnects. A lost creation reply can follow a
commit and yields an unknown effect. The listener never resubmits the command.
With 32 permits and 32 waiting places the [plan](../src/http/listeners.ts) gives
the four workers 6/6/16/4 permits and 4/4/14/10 waiting places, with both
reserved returns on Search. Test this split against the actual route mix.

### Assign writers and waiting places

Only the four-worker `subjects` placement accepts the following two controls.

- `KERNEL_HTTP_SUBJECT_WRITERS` assigns that many existing Normal permits to
  the creation executor. Its shared data pool receives one session per
  writer plus one for overlap with account verification before the writer
  queue. The extra session grants no additional write concurrency. Leave
  at least three permits and three other sessions for Search and both
  entries. Remaining sessions divide evenly with any
  extras going to entries first. Search receives up to half the Normal
  permits while leaving at least one per entry. Actual simultaneous Book
  transactions still respond to measured contention.
- `KERNEL_HTTP_SUBJECT_QUEUES` sets waiting places for **each** public entry,
  Search and creation, in that order. Use three comma-separated nonnegative
  integers with at most 512 places in total, counting both entries.
  Omit `KERNEL_NORMAL_QUEUE_LIMIT` when using this split. The three lanes
  on a listener share its local limit. A waiting member pays for a place
  until dispatch, cancellation or expiry. Each entry can hold up to half
  the combined executor queue sizes, rounded up with a minimum of 32,
  separately for each destination. Transferring requests still pay for
  their wire bytes until the reply or disconnection, even on timeout.
  The single shared body budget uses at most 32 permit and 32 queue
  contributions plus the same two large bodies, regardless of queue size.
  Neither transfer nor admission resets the original request deadline.
  Subject creation reserves the last quarter of the original HTTP budget
  for execution. Verification, waiting for a Book writer and entering
  Normal share one cutoff. Each checks it when a place becomes available
  and before work starts, even if the expiry timer is late. A late handoff
  releases the place and reports overload before write preflight. After
  entry the command keeps its full deadline through contention and retry.

For example, 48 permits, 19 data sessions, six writers and `32,112,80`
fund 9/9/24/6 active jobs, 4/4/4/7 sessions and 32/32/112/80 waiters.
The transfer limit is 96 per destination at each entry. Budget memory
for headers, waiting job state and outstanding replies separately. Check
the first burst, p95/p99, refusals and sustained drain with the intended
traffic before selecting a deployment budget. The
[live Book deployment](../../../docs/development/performance/product-serving.md#should-publication-own-four-cpus)
keeps separate listener and publisher limits on a shared CPU set. Its
[process settings and reproduction](../../../docs/development/performance/product-serving.md#how-to-repeat-the-placement-comparison)
include the worker, database placement and both publication deadlines.
