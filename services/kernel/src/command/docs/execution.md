# Execute and retry a native command

[Kernel Command](../README.md)

Use [the executor](../command.ts) for a domain change and [the dedicated key ring](../receipt-key.ts) for receipt storage. An exact retry requires current authorization. For metadata only see [completion checks](completion.md).

## Execution and receipts

### Command identity

For an attributed write, pass the `principal` and `basis` from `principalCommandIdentity(actor)`.
A receipt carries only its kind, key and digest. Its namespace comes from that one principal.
Access still authorizes each attempt before replay. Anonymous commands require authorization, null
attribution and a client-generated UUIDv4 receipt key.

Trusted service work with no write attribution passes `maintenance: true`. A maintenance command
that needs a receipt also supplies its account principal. This preserves the account receipt namespace
without creating an actor or client. Receipt-free maintenance takes neither principal nor basis.
The same rules apply when the body returns `noEffect`.

`runCommand` validates native identity, partition, key and digest, prepares separately anchored authorization
before taking the resource transaction, and runs the final authorization inside each serializable attempt.
Authorization precedes own-receipt lookup and body execution. A matching receipt replays before the body;
a changed digest raises `IdempotencyConflictError`. Receipt-only authorization retains its existing meaning.
Current principal kind/id, partition, command kind and native idempotency key identify the receipt; token bytes
and attribution are not an alternate principal. Native keys and SHA-256 digests retain the executor's existing
validation rules, including the 1–255-character key and exactly 32-byte digest requirements.

Successful domain mutation emits registered events and commits through the partition fence with its receipt
and envelope. SQL retries do not authorize reuse of stale external evidence. `noEffect` asserts that the body
wrote no domain data; it cannot hide coordination writes or registered work. Authorization finalizers are not
a place to conceal domain mutation. Existing replay, receipt, authorization and `noEffect` semantics stay unchanged.

### Split Main settlement

A split Main pool accepts only the [Platform progress protocol](../../../../platform/README.md#ordering-a-progress-save-and-suspension).
Pass the original authenticated owner as `authorization.mainActor`. The executor checks the owner
against the receipt, attribution, exact action and account home. It keeps the entire native effect
set under [preparation](../main-stage.ts) until Platform decides. A lost decision reply or settlement
confirmation surfaces an uncertain command. Recovery resolves the original preparation independently.
Reads, including replay, require a fresh disclosure check after the snapshot or commit.

### Ordinary command terminal lifetime

In [timed requests](../timing.ts), `gate_wait` measures the per-pool home queue and
`transaction_pool_wait` measures the writer checkout. For ordinary event writes,
`event_fence` covers the [partition update and accompanying writes](../fence.sql), including
time spent waiting on that statement. `commit` measures the separate COMMIT. The fence interval
excludes projection controls and the pipelined Subject installation. Timings accumulate across
retries, including failed statements, without recording SQL or input data. When a measured
operation throws, `phase_rejections` counts those failures by phase, even after a successful
retry. A returned status such as a gate refusal does not throw inside that interval.

An ordinary `runCommand` or receipt preflight keeps the original `Pool` and the earliest
request, command or work deadline through authoritative time mint, pool admission, `BEGIN`, body and
callback SQL, `COMMIT`, and cleanup. The bounded checkout guards each native query with
the remaining absolute deadline, including controls issued before `SET LOCAL` takes effect.
An expired or uncertain checkout is retired and its underlying pool client is released
with an error; late body or callback code has no further SQL dispatch authority. The
executor retains custody of the original callback and its eventual settlement.

A fresh `subject.create` holds its exact home before taking the serializable writer snapshot. A busy
home admits an authorized receipt lookup. A miss releases the attempt. The next attempt waits for that
home, mints a fresh time and prepares current authorization on the retained lease. Bounded local reads
finish before writer BEGIN. Distinct authority pools retain their own connections. The writer checks
the receipt again before applying any effect. Explicit single-attempt and predeclared work operations
retain their separate executor. The request deadline covers all waits and native work.

The HTTP data pool uses ordered PostgreSQL submissions on each existing connection. Every query retains
its own parameter binding, response, accounting and deadline. Custom query streams and partial portals
are unsupported on this pool. No command can submit COMMIT while a prior query remains unsettled. A failed
batch drains all its replies before rollback. An uncertain or timed-out checkout is discarded. Worker
and health pools keep their own transports.

The common Global Book request observes both live definition heads before selecting immutable
definitions. After the local gate, the next exchange mints T and reads the acting account and its
complete empty-inverse predicate on the account lease. Access checks its authenticated snapshot,
including the current floor and operator. Permission evidence expires from the start of observation.
For a mounted direct Book with the original authenticated Access ports, two-entry manifest,
native opening and complete empty inverse, the Global anchor and ACL run on the same physical
backend after the bounded account reads. Each read settles independently. Only then may the writer
acquire its home lock and open a serializable transaction. Reuse removes two pool queue entries.
A nonempty or incomplete inverse releases the account lease before group preparation. A different
pool, wrapped authority, metered request or unplanned body keeps separate preparation. Each retry
repeats the current checks. A busy home still uses the fresh admission after its wait.
A cold release, changed target, cross-home reference set, missing coverage or private input can require
additional consultations. None can reuse a prior attempt's authority.

For an immediate prepared Subject attempt, the lock probe, BEGIN and transfer can travel together. The
probe ends before BEGIN and leaves only a boolean hint for the conditional transfer. Writer admission
requires a successful session acquisition, a confirmed serializable transaction and the matching
release after acquiring its transaction lock. A failed or lost response discards the session. A busy
probe never grants a writer. Local limits remain 200 ms for locks and the remaining request budget for
statements. PostgreSQL releases the transferred home at transaction completion.

For an attempt with an installed [direct Book opening](../../semantic/subject-birth-opening.ts),
the confirmed writer discourages sequential plans in its own transaction. A full scan of a small
source or grant table can protect the entire table under serializable isolation, even when the
two origins and all of their lookup keys differ. Both immediate and waiting writers set the
preference on lock transfer. Receipt-only attempts and other commands leave the preference alone.
The transaction restores the prior setting on commit or rollback. Previously cached plans may
still be used. This choice supplies no coverage or authority. Retain the key checks and complete
retry on a serialization failure.

Final authorization runs inside the serializable transaction before the receipt lookup. For eligible
[Book originals](../../semantic/subject-birth-opening.ts), that lookup guards a scalar allocation. An existing
receipt cannot evaluate the allocation. Only the initial Subject revision with this native transaction's
unsealed Source set can enroll. The opening returns the set's [incarnation](../../semantic/docs/lifecycle.md#native-command-record-sources)
for the later body and seal checks. The ordered installation submits creator grants, identity, facts,
Page components, account guard, fence, History and deferred constraints on that same writer.
For a Book whose only Fact is one English label with no targets, the [existing label writer](../../semantic/record-source-set.ts)
handles the Fact, Page and seal in one statement. A retained publication point or live dependency
can require further Page work and change the event list. In that case the writer raises `PBR02`
before the submitted fence can run. [Drain the replies](../subject-birth.ts), accepting subsequent
server `25P02` errors only as consequences of that classified abort. After confirmed rollback,
reauthorize and use ordinary Page processing to declare all events and their History scopes.
Unexpected replies and cleanup failures cannot authorize that fallback.

For Books with statements the installed native receiver can
finish [empty canonical coverage](../../semantic/canonical-birth-coverage.ts) and prepare a
[local named Link holder](../../semantic/docs/links.md#links-projection-write) at the end of that flight.
Only the original home writes. The independent Links checkpoint and target still follow commit.
History uses the expected epoch and next position observed during Source enrollment. Commit requires
agreement with the actual fence, every owner's successful reply, sealed Source and completed creation
capabilities. Missing direct evidence discards provisional work and re-enters ordinary validation
once with fresh authority. Only a separate
acknowledged COMMIT releases the response. These turns overlap transport waits. Each SQL statement,
trigger and unsuccessful attempt still consumes service.

PostgreSQL can reject a writing `COMMIT` when it checks a deferred integrity constraint.
An ordinary command propagates the original class 23 server error after observing it on
its leased connection before a terminal command tag. Serialization and deadlock rejections
at this same boundary retain their ordinary transaction retry policy.

When checkout fails after a confirmed command effect or authorized receipt replay, the problem response
retains the checkout failure code and reports `effect_status=applied`. A receipt preflight miss and a
receipt-free `noEffect` command establish no applied effect.

A lost or timed-out `COMMIT` response is an uncertain durable outcome. It must not be
reported as success or as a proven rollback, and it must not be retried as a fresh effect.
Owners settle receipt-bearing commands by reading their existing receipt under current
authorization; receipt-free owners use their existing durable owner result or redrive
semantics. A pg query timeout and error-release close the client side of an uncertain
session, but pg exposes no terminal server acknowledgement proving that an in-flight
`COMMIT` was cancelled before it became durable. The ordinary HTTP response is 500 `internal_error` with
`effect_status=unknown` and `retryable=false`. Replaying the authorized request with the original
idempotency key and body recovers its receipt if committed. A native integrity rejection from
that COMMIT proves rollback and retains `effect_status=not_applied`.

## Read-only receipt preflight

`preflightCommandReceipt(pool, options)` uses the same normalized principal, command kind, native key codec,
configured receipt-key ring, request deadline and per-partition serialization gate as `runCommand`. It requires
the command's current authorization binding. Each attempt mints authoritative native time, prepares evidence
without holding the resource transaction when configured, then runs final authorization before reading a receipt.
A matching receipt returns its ordinary committed `CommandOutcome`; a changed digest raises the existing
`IdempotencyConflictError`; minimized results keep their existing erased-result error. If the key is absent and
authorization permits execution, the executor commits the read-only transaction and returns `undefined` without
calling a body, writing a receipt, event, partition fence or domain row. Receipt-only authorization still denies
an absent key.

Use this capability only to settle replay/conflict before expensive, deterministic application validation. After
an absent result, validate outside the command transaction and call `runCommand` for the write; it authorizes again
and checks the receipt again for races. Never use this read as write authority or hold its transaction across
application validation.

## Receipt storage keys

HTTP and worker startup require `KERNEL_RECEIPT_KEYS`: one to four comma-separated
`version:base64url` entries, current version first, with distinct integer versions in 0–255
and at least 32 random bytes per key. Trusted composition may supply the same dedicated
`receiptKeys` ring directly. Never reuse current or retained `KERNEL_SESSION_KEYS` bytes.
The receipt ring is independent of ephemeral token defaults; missing configuration fails startup.
Native test factories explicitly supply fixed dedicated material.

Both normal and no-effect commands store only the current `rk1` HMAC token, framed with
version, command kind and complete principal kind/id. Caller key validation, digests,
responses, transaction IDs, positions (including zero) and authorization ordering are unchanged.
Readers compute at most four retained tokens and one exact raw candidate for pre-cutover rows;
there is no production backfill or raw write fallback. All seven native receipt consumers
use this codec. Checkout count probes exactly its two numbered outcomes, never a prefix range.
Each consumer has constant statement/row bounds and indexed O(log H) receipt access.

Keep every version for the lifetime of its receipts. Retiring a key requires explicitly
re-keying all receipts using that version first; never silently discard an old key. Pool
configuration rejects replacing or dropping retained material. [History](../../history/README.md)
still requires independently verified custody and minimization.
