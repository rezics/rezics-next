# Retained count-free facet reader cost

[Facet discovery](docs/facets.md) passes through [page admission](facet-discovery-runtime.ts),
[native operations](facet-discovery-operations.ts) and [Search storage](facet-discovery-storage.ts).
The [shared Search budgets](../../../../docs/capabilities/search/filtered-list-cost.md#budgets) own the limits.
The estimates below distinguish the cost of reading a prepared value page from building it.

## One common page

The request contains up to eight different properties. Each asks for 1–20 values, with at most 128
slots in total. Let `p` be the number of properties and `s_i` the size for property `i`.
Each property has **at most one** value seek. Search requests `s_i + 1` entries in ascending native
key order after the authenticated cursor. It checks the extra entry as well as the displayed entries.
A failed currentness check withholds every sibling. A confirmed change retires the affected generation
before another seek. The reader never traverses the remainder of an ineligible prefix to fill a page.

| Work | Index or source | Upper bound for property i |
| --- | --- | --- |
| Exact ready lookup and live building expiry | `facet_generation` primary key and `facet_one_building` | One statement, one exact ready row and one building head |
| Expiry refresh and candidate seek | Generation primary key plus `facet_value(partition_no,definition,generation,value)` | One statement, one ready row and up to `s_i + 1` candidates |
| Current contributors | Subject Source by original identity | One read per examined value |
| Current targets | Subject Source by original and retained terminal | Up to two reads per examined item value |
| Retained support | Native execution under the same observation and START | Up to 21 contributor pairs and 21 target pairs |
| Final contributor generation | Exact Semantic terminal frontier and active property seek | One check for each unscoped statement property |

The value query updates expiry and reads values from one statement snapshot. An empty range under a
valid generation returns a null item. No row means unavailable. A query needs no count, prefix offset or
lookup of earlier cursor values. A B-tree descent is logarithmic in physical index size. The value scan
adds at most `s_i + 1` live entries. Verify chosen plans, removed rows and buffer growth independently.
The partial indexes on building and ready heads must keep retired history out of the live probes.

On a successful page, the ready check and candidate seek together take `2p` direct Search storage
statements. The first unscoped statement step can take the definition joined by the native execution.
The value seek consumes that binding only for the identical plan, observation, execution and request.
Other paths pay another join. Add registration, Access, active release, index incarnation, custody,
observations and any scope or credited-text witness. A rejection can add a generation retirement and
a native observation close. A statement count for Search storage alone does
not bound those owners. Each Subject call requests one key and incurs its real
[current-head work](../semantic/search-source-cost.md). Repeated originals and lookahead remain charged.
A visible target redirect is usable only when both the original's exact redirect and the visible terminal
are current. A contributor must still be its own visible original.

The preparation execution retains a real population START. The ready check verifies the retained
execution before reading private candidate rows. Its statement binding also carries that check.
Each unscoped statement execution with values then attaches the original
and terminal support for every value, including lookahead, to that same START. After signing the cursors,
FINAL independently checks the execution, population, current dependencies and original/terminal keys.
A statement FINAL also verifies the terminal contributor frontier, even on a page with zero candidates.
The scope owner observes every distinct scope before candidate reads and again before delivery.

The [native population reader](../semantic/public-filter-coverage-population.ts) reserves 64 keys
and 32 rows per role before additional keyed work. Its [general query](../semantic/public-filter-coverage-population.sql)
reserves 32 dependency points. It binds the exact observation, current target, registration, bootstrap,
owner, read definition and release. It checks pending keys, fenced homes, behind homes, changes, and
each distinct original and terminal.

An independent prepared statement with values can use a [direct FINAL](../semantic/public-filter-facet-final.sql)
once on the same request, using its original START and the new support execution. This costs 19 fixed
dependency points for 11 binding rows, two release authorities, one subscription exclusion, the three
pending, fenced and behind checks, and two change indexes. Add two points per distinct support home for
the baseline and current head, one per distinct Subject and two per changed head returned. For two
item values in four different homes, including lookahead, the clean privacy proof costs 31 points.
The owner and terminal seal add six. Access, redirects and other actual reads still count toward the
common page allowance. Missing authority withholds the result. A dense support set can exhaust the
allowance even on a small page. The service then withholds the entire page.

## Durable preparation

Capture reports an inclusive cost. A statement builder identifies the exact finite preparation steps
within that cost. Admission validates the individual bounds and subtracts only those contributions
from the shared page charge. A negative remainder, malformed cost or oversized step fails the whole
request. A correction to a stale value, repeated read or failed attempt receives no extra page budget.

Each capture or worker batch attempts at most 256 builder steps per property within its original
deadline. With a preparation worker installed, the exact public Book keyword and genre plans hand
unfinished work to the original enrollment job before claiming a build lease. Each batch checks one
adopted bootstrap and one current execution, then charges every lookup and write against the same
step limits. Each step stores one versioned frontier after checking an exclusive deadline lease.
One bounded owner read can precede the Search storage update. A retry keeps its original identity
and ordering. A repeated visit preserves the current stage, revision, lease, backoff and expiry.

- **Population.** The call reserves up to 512 input keys while dispatching at most one Subject. For
  a statement property, [Semantic](../semantic/facet-contributors.sql) checks the 64 revision ranges,
  the store reset generation, readiness and a single ordered contributor seek. Charge all 67 keys,
  plus the owner, native binding, reduction, frontier and replay work. A terminal empty seek and a
  stable revision are required. The [durable seal](../semantic/facet-contributors-seal.sql) repeats
  that check and reserves another 65 keys and writes for the 64 exact range acknowledgments and one
  property generation. A concurrent higher revision stays dirty. At delivery,
  [current membership](../semantic/facet-contributors-current.sql) probes five keys in a single snapshot.
  These cover the property seal, store reset, dirty ranges, pending selections and terminal seek.
  A missing seal withholds the answer. A changed generation invalidates the retained page. FINAL cannot
  create or refresh the seal. Type and scoped populations retain their own coverage protocols.
- **Projection.** A request reserves 32 input keys, including native proof and continuation work.
  Search stages at most 32 returned records. Every projection page contributes to the full current
  Boolean predicate before the Subject can contribute a value. Target reads and failures remain charged.
- **Contribution.** The ordered `facet_stage` key fixes partition, definition, generation and Subject.
  A seek after the prior key reads at most 100 entries. One insert attempts those values under the
  `facet_value` primary key. A terminal empty seek finishes the Subject.
- **Seal.** Complete population, current native execution, scope and binding checks precede the
  ready transition. A statement seal reopens the terminal frontier and active property revision.
  A changed selection behind the cursor invalidates the build.

A successful storage step includes the initial expiry and ready statement, expired-ready update,
insert attempt and lease. A storage transaction then checks the exact version and lease, writes any
stage or value rows, updates the frontier and commits. Account for transaction controls, best-effort
lease release, duplicate writes, rollback and owner work. In particular, a projection can stage multiple
records. The pre-write guard bounds the serialized staged data, contribution data, projection and
accumulator together to 4 MiB and limits staged plus contributed entries and the frontier to 1,000.
It does not certify earlier owner work. Text evaluation additionally uses the immutable PIT, version
check and native query, with a separate credited witness where applicable.

Total preparation grows with native enrollment and verification, all relevant originals, complete
projections, rejected rows, text probes, contribution chunks, terminal seeks and retries. A broad
property with few contributors can still require full native Source coverage. Record each 503
preparation attempt separately from a successful ready-page call.

## Evidence boundary

The [native growth case](../../test/search/growth-retained-facets.test.ts) holds the first value
seek while a real contributor is hidden. The held reply may not release private values, counts or
cursors. Capture every pool, transaction control, failed owner read and engine profile for acceptance.
Vary relevant values and population at 64, 512 and 4,096, and grow unrelated and retired history
independently. Track first, deep and terminal pages, withdrawals and ready-empty results. A bounded
number of value seeks alone cannot establish the whole-call row, byte, connection or statement limits.
