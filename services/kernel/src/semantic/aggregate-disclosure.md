# Current public aggregate disclosure

This contract applies the [deletion policy](../../../../docs/capabilities/accounts/deletion.md) to Semantic's current public numbers.
Stored Global skeleton aggregates serve internal readers. Context counts use current disclosed page evidence.

## Disclosure rule

A public number requires current source-safe proof for the **entire counted set**, for this viewer and Context.
Without that proof omit its optional field or property. Do not return null, an unknown-number sentinel, a stale
integer with `exact:false`, a guessed zero, a lower bound, a facet, or a replacement flag encoding the total.
A consumer checkpoint, even `caught_up:true`, proves no absence of foreign revocations. No global revocation
clock, synchronous fanout, new membership authority or cross-home transaction is introduced.

The initial conservative policy omits numbers when the bounded candidate window does not establish exhaustion
from the beginning, or any candidate fails current disclosure. A deep cursor does not establish exhaustion of
its prefix. A genuinely exhausted small set can retain its exact value after the same bounded read verifies
every member. A failed/unknown point proof omits the number; real infrastructure failure retains existing error
semantics. No count-only read may scan or authorize the full foreign degree to manufacture completeness.

Every returned row independently needs current source and target visibility, viewer Access, Context selection
and disclosure, moderation/retraction and tuple fences. An absent number never licenses a stale row. Source
candidate identity/provenance is checked, not merely the subject's label or its old projection revision.
Apply the same obligation to previews and graph edges, including paths with labels disabled. Preserve other
labels and relations. Underfilling a bounded candidate page is permitted; scanning replacements by degree is not.

`next`, graph continuation cursors, session tokens and freshness retain their ordinary meanings. A continuation
can express remaining candidates without claiming an exact public total. Do not add a stronger promise that
traffic, timing or every boolean continuation is independent of hidden data. In particular, do not expose a new
`has_hidden`, `count_omitted_because_hidden` or exact-total-bearing page metadata field.

## Current surfaces and additive schema changes

[Subject routes](http/subjects.ts) own the HTTP declarations. Use their field names in the
generated client and consumers. Preserve existing cursor, rank and disclosure semantics.

| Surface | Count contract |
| --- | --- |
| `GET /v1/subjects/:id/links?property=…` and `GET /v1/subjects/:id/relations?property=…` | Optional `count: {value, exact}`. Omit it without complete current proof, including for typed samples. Cross-property pages omit it. |
| Subject read, create or edit | Keep `subject.relationCounts` as a required sparse map of property IDs to nonnegative integers. Omit unproved keys. Never serialize undefined values. |
| `GET /v1/subjects/:id/graph` | Each `truncated` entry keeps its node, property, direction and cursor. Its nonnegative integer `count` is optional. Continue from candidate progress. |
| Subject summaries and related items | Leave totals out. Summary authorization cannot prove the entire relation set. |

Global storage uses `inbound_link_count` and `outbound_link_count`, indexed by route, subject, property
and filter. A community page derives its count from bounded current disclosure. Search source partition
counts serve internal rebuild and export accounting. Relation facets express internal membership hints and
carry no aggregate disclosure proof.

## Native counterexample

The original audit used a visible Person and a foreign Book whose `schema:author` pointed
to that Person. After projection the inverse count was one. Taking down the Book without
advancing the relay removed its summary and link, yet the stored Global counter plus
Context delta still returned one. Even `caught_up:true` and `next:null` failed to expose
the mismatch.

The [native cases](../../test/semantic/aggregate-disclosure.test.ts) separate the two observations.
A paused consumer can leave the internal counter at one. The public response must omit the
unproved total, even when it returns no links. A small exhausted set can still supply its
exact count when all current checks succeed.

## Budget and evidence

Charge bounded candidate selection and every current source/target,
Context, provenance/fence and viewer Access point to the request. Use the existing candidate budgets: inverse
and relation pages select at most `limit+1` (typed pages at most `4*limit+1`); subject previews select 13 per
relation property; graph uses at most 25 per expansion with its existing 500-edge cap. A complete-set proof
reuses only candidates within those budgets. No full-degree count query, type-prefix scan of 1000 rows for a
small page, uncapped private total scan, history fold, offset scan or separate hidden count is allowed as proof.
Counts omitted for incomplete sets require no extra foreign membership discovery. Use point authorization in
the owning partition with existing imports (`request/access.ts`, `eligibility.ts`, `fences.ts`, slot/adoption
readers), releasing connections where existing readers already require it. No foreign locks or transaction.

The native tests use migrated PostgreSQL and `createRealAccess`, actual HTTP writes and source commands. Relay
work is driven explicitly only before mutation; all consumers are paused by not starting background relays.
Takedown is exercised independently of missing DELETE. Hide and candidate moderation are separate cases;
source tuple takedown supplies the native revocation case. Individual contribution deletion is covered when
its owner supplies the route; this contract does not invent lifecycle authority or probe missing routes as a
substitute for the existing regression.

Growth uses the unchanged shared `seed` and capture helpers, degree and unrelated population at 64/512/4096,
one warmup and five repetitions, first and deep pages both with and without a type filter, fixed input and proof budgets. Sources are distinct
foreign IDs with native-shaped revision/fact/link storage; authority mutations use commands, never SQL truth
or fabricated proof stamps. All current proof and Access queries run through the same instrumented owner pool;
any future extra owner pool must use `GrowthDatabase.openPool` so it is charged too. Actual rows and statements
must stay constant and blocks logarithmic. A 404/503 is never a successful measured operation. Compare both
hidden-before-cursor and hidden-after-cursor cases; raw target-local stored total must stay exact while the
public property is absent. Do not alter capture/classification, ignored statements, Cost bounds, planner
settings or timeouts to obtain green measurements.
The typed native page test also rejects the existing thousand-member type sample in captured SQL: passing
aggregate growth bounds against a large fixed authorization baseline does not establish the smaller page proof budget.

## Implementation split and dependencies

1. Current evidence and bounded completeness: reuse `links.ts`, `subject.ts`, `graph.ts`, `slots.ts`,
   `statement-disclosure.ts`, `fences.ts` and `eligibility.ts` imports. Candidate windows must be selected before
   current checks. Produce local proof results only from those current checks; never install SQL proof stamps.
   If existing source/fence ports cannot establish a bounded point, send the exact missing cross-owner contract
   to the manager. No new port is assumed authoritative here.
2. Apply omission to inverse/relations, per-property subject maps (including command responses), and graph
   truncation, preserving continuations independently. This depends on step 1; schema optionality alone is not
   implementation. Remove type count sampling from the public proof path unless its entire work fits the same
   page budget. Internal counters and projection semantics stay intact.
3. Coordinate [Subject routes](http/subjects.ts), `item.ts`, `links.ts`, `graph.ts` and consumers.
   Once the optional fields in step 2 agree, follow [client generation](../../docs/client.md#generate-from-the-repository-root).
   Update the [mounted operations](../../../../packages/client/src/kernel/http/kernel.d.ts), supporting
   declarations and [OpenAPI](../../../../contracts/openapi.json) together.
4. [Choose verification](../../../../docs/development/verification.md#check-selection-and-failures)
   for the affected native read, generated declarations and consuming page.

## Coordinated caller and test inventory

Follow [links and relations](links.ts), [graph traversal](graph.ts) and
[Subject responses](http/subjects.ts) through the [generated client](../../../../packages/client/src/kernel/http/kernel.d.ts).
Check [summary consumers](summaries.ts) independently. A missing total says nothing about
whether a disclosed row can open.

In Web, [holder rows](../../../../apps/web/src/features/pages/overview-holder-items.ts) and
[tab previews](../../../../apps/web/src/features/pages/views.ts) use
[`countFromLinks`](../../../../apps/web/src/features/count.ts). Keep page length and continuation
separate from a supplied total. [Count cases](../../../../apps/web/tests/count-native-value.test.ts)
distinguish missing values from a supplied zero even when the same number of rows is visible.

Use the [native disclosure cases](../../test/semantic/aggregate-disclosure.test.ts) for revocation,
imported tuples, moderation, withheld targets and graph truncation. The
[growth cases](../../test/semantic/growth-aggregate-disclosure.test.ts) exercise first and deep
foreign-source pages. The fixtures alone establish no execution result.
