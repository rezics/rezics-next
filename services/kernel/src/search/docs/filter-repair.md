# Public filter refill, disclosure and repair

[Kernel Search](../README.md) · [Filter consumer](../public-filter-consumer-contract.md)

## Window validation and refill

`PublicFilterConsumerCaptureInput.pageSize?: number` records public `s` in 1..100 separately
from native batch size. Useful-page callers always set it; legacy captures default to their
existing legal size. `query(queried, context, refill?)` preserves two-argument calls. The exact
optional refill type is `Readonly<{execution: string; consumed: number; size: number}>`.
A queried response requires `window: Readonly<{positions: readonly number[]; examined: number;
exhausted: boolean}>`.

Positions align one-to-one with result hits and are strictly increasing zero-based raw ordinals
in THIS execution, each less than examined. Examined includes canonical duplicates, rejects and
lookahead, even when no public hit survives. Exhausted requires complete-shard, non-timeout,
non-terminated native end evidence after examined. An extra bounded seek is charged to the same
original allowance. No length, total, repair result or elapsed time establishes exhaustion.

Refill validates the named execution's exact root AST/text/sort/meaning/principal, physical
incarnation and Source registration. It consumes an integer prefix in 0..examined and derives
its native frontier from retained raw keys. Unconsumed suffix/lookahead cannot be skipped.
Derived size/frontier never mutate the root capture or create a new observation. Persist actual
execution/start/own rows and lineage for every batch. Reused and currently revalidated rows cost
normally. Reject foreign/stale executions and invalid prefixes. Size is positive, at most the
existing per-query ceiling and remaining root allowance; refill never reserves a fresh budget.
The root's three rounds and `min(600, 6s+3)` combined raw allowance and all lower native/SQL/point/
byte ceilings remain literal. Ready-result reads retain their tighter two-read/`2s+2` ceilings.

Useful pages consume through the last used raw ordinal plus one when filled, otherwise through
examined after processing all hits. EOF requires both consumed==examined and exhausted. All other
continuations retain the execution/consumed locator confidentially. Sparse work-bound exhaustion
transitions to actual finite native preparation, never an advancing empty success or a locally
fabricated job. Exact-execution final `readStatus` remains mandatory after response work.

### Attached Subject results

A native prepared Subject page may use an active [catalogue publication](../../semantic/docs/baseline-serving.md).
Its preparation and serving windows batch original and terminal identities, including rejected candidates
and lookahead. They keep the same partition, release and security-revision checks. The page can carry
its first Source adoption through registration transfer to START when the exact retained observation
matches. A continuation restores the cut through its native owners. Disclosure still evaluates the full
current predicate. FINAL verifies the retained execution, current coverage and every examined identity.
The page and preparation ceilings include both windows and all proof work.

### Books preview in title order

On the first PIT window of an anonymous [Books preview](requests.md#public-all-books-preview), including a
continuation, Search charges and checks disclosure for all returned hits. If every hit
survives and all IDs are distinct, [identity resolution](../canonical-keyset.ts) can
stop at the first `s + 1` originals when they all map to themselves. That covers the
visible page and its lookahead. For 20 slots in a 41-hit window, the reader consumes
20 hits and leaves the other 21 available to the next request.

The [native lookup](../../semantic/identity-epoch-mapping-prefix.sql) includes the rest
of the window on the same snapshot if a prefix entry is missing or redirects. Its
terminal might occur later. Both observations must agree on the span and the mapping
evidence. Repeated IDs or a disclosure gap take the full lookup. Subsequent refills,
scoped reads, text searches and prepared results keep their usual admission rules.

## Start, final observation and narrowed Source joining

Start occurs before native engine execution; final revalidation is `readStatus({queried, execution}, context)`
against that exact retained execution. `readStatus({queried}, context)` resolves persisted observation/repair state
without inventing an execution/start. No caller may supply heads, candidate sets, routing completeness, refresh
success, dependency completion or an allow bit. Status is diagnostic; the real public producer must still perform
current Source/Access/field checks and enforce the final boundary before disclosure.

A separately opened Subject PIT or prepared page restores the original native cut. A separate status read
also reopens its actual population. Charge the native input keys of that restoration to the preparation
meter even when no engine candidates were returned. The same input, point, row and byte ceilings apply.
A live page still keeps one candidate allowance through every refill and its final disclosure check.

`covered` is the actual native retained cut locator for the immutable queried observation, using the existing
`PrivacyReductionStart` shape. It resolves native retained coverage; it is never a 4096-head vector or a synthetic
certificate. `pending` diagnoses the current registered
live consumer's persisted unacknowledged heads. These differ deliberately: pending can become empty after repair
while an older observation remains unsafe. `changed` retains committed reductions since this execution's start,
including reductions already ACKed now. `blocking` classifies relevant pending/changed effects using actual native
routing and that observation's covered cut. A new query on an old unsafe snapshot must prepare even when live
pending is zero. Returning a diagnostic result does not itself grant publication or acknowledge anything.

The Source population observation must join and validate this exact retained observation and execution, not
merely the latest registration. The committed Source population request presently accepts only consumer/start;
its types do NOT yet provide the complete executable narrowed input/join. The following remain missing before
runtime approval: that join, trusted admitted key extraction, native commit-visible retained start/change cut,
indexed scoped behind/changed access, atomic reduction/registration/ACK maintenance and owner availability.
This document deliberately does not manufacture SQL or claim that a token proves feasibility. Per-home sequence
allocation before COMMIT, wall-clock T, transaction UUID order, a cross-table partial index or packed head JSON
cannot substitute for the missing native access path.

Trusted key closure comes from the actual expanded shared filter, full text grammar and native sort declarations
retained with the registered definition/plan. Include every NOT/OR/saved/qualifier branch, labels, aliases,
descriptions, implicit type/name/id and tie breakers, public rating and Collection-count functional inputs.
Matched queries and returned subjects are insufficient. A foreign reduction maps to affected SOURCE keys,
including selected but currently ineligible inputs. Unresolved routing blocks. Subject-wide reductions cover
every key of that original/terminal subject; every returned row also checks its own reductions independently of
filter/order narrowing. Thus irrelevant property changes on excluded subjects can serve, relevant exclusions
with zero returned candidates remain protected, and an own-row change on an unrelated key still blocks.

## Bounded repair, status and ownership

`repairStep` accepts ONLY `{consumer, job}` and fresh context. Resolve the actual persisted native job and read
its OWN retained input, frontier, Source log window/projection/dependency routing and receipts. There is no caller
head/global maximum, completion/refresh/dependency Boolean, supplied repaired row, ACK setter or success callback.
Each step examines at most 1000 inputs, writes at most 1000 result rows and one frontier, uses at most 16 statements
per backend and four engine searches. Charge rejected/reread/lookahead inputs, all dependency phases and failures.
Keep retained finite progress; quiescent finite input finishes and replay rereads at most one step. The remaining
Source preparation ceilings apply: `64 + 16*input` rows, six blocks per budgeted row, eight Access/dependency
points per input, one connection per backend and 4 MiB response bytes.

Search requests native Source repair pages with the fixed `inputLimit: 64`, and reuses that exact size when a
dispatch or response is replayed. Before the call it reserves 768 of the existing 1000 input keys for the bounded
producer and independent receipt-verification reads. Source uses this limit for repair-page empty-home batches;
initial Account-home enrollment is a separate capture step and receives Search's live remaining input allowance.
The first nonempty raw key or captured event still enters ordinary retained owner work.

Initial Source preparation may commit a bounded contiguous batch of at most 16 per-home Account receipts within
its existing `preparing` capture state. Search passes the remaining input allowance from its live 1000-input meter,
minus 128 inputs for capture handoff and persistence; Semantic also reserves measured producer work and applies a
conservative per-home estimate before admitting each receipt. Search retains the same registration/bootstrap
identity across that continuation; it does not open a replacement Source cut. Access contention leaves the failed
home at the durable cursor for an exact retry. Search counts this native preparation's actual input keys as the
dependency/row denominator even before the query has produced candidates; its global input, byte, deadline and
native-point limits still apply.

`progress`/`settled`, status and their costs are diagnostics, NEVER persisted ACK/publication authority. Only the
native producer can advance a contiguous prefix after persisted effect/frontier/receipt state proves ALL LOCAL
and dependent FOREIGN repair refresh-visible for the exact physical incarnation, consumer/projection generations,
meaning and read definition. Foreign homes require actual dependent own-home anchored version advancement;
stamping the foreign privacy position as an external version, or treating unchanged-version 409 as repaired, is
invalid. Check actual engine winner, refresh and shard success. Delayed/failed writes, changed versions, late
dependency registrations, lost CAS, ambiguous HTTP and delete-version pruning remain barriers until genuinely
resolved. An old writer cannot resurrect unsafe data after ACK. A losing attempt never publishes its assumed cut;
a verified competing winner can settle actual work. No transaction/checkout spans engine or another owner's I/O.

`readStatus` uses bounded scoped native reads of persisted state, including after factory recovery. It cannot
read a 4096-head vector or use cached allow. `closeObservation` drains use of that observation then releases its
retained PIT/build reference; it is idempotent and never closes a newer observation. Factory `close` drains its
work and observation resources without closing supplied pools, Source or OpenSearch. Shared registration/repair
state is governed by its native ownership/reference lifecycle, never deleted because one observer closes.

Context is the native caller's absolute wall-time deadline. The trusted factory receives KernelClock once and
the initialization context; requests cannot select a clock, actor, AuthoritativeTime or TTL extension. Use actual
Access/command T and existing deadline preparation, fresh after waits and for every native retry. Engine PIT
renewal stays inside the caller budget and native retained-cut lifetime. Expired evidence fails closed.
