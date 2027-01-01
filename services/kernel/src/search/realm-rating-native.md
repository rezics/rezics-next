# Native Realm rating Search

[The server host](../server-host.ts) installs the [native reader](realm-rating-native.ts)
through [the HTTP service composition](installed-service.ts). Both paths share the outer
Search reader’s configured `rated.source`. Its route fences, native relation capabilities
and current Subject facts remain authoritative for predicate execution.

## Current execution

Page admission and close read live Realm Access and ban authority, question identity/revision/provenance,
prior eligibility and generation, figure publication, canonical Subject population, Search
generation and current release digest/head. These observations and the admitted principal,
text and filter bind the continuation. Internal before/after observations retain the original
request and do not renew its work allowance or grant authority.

The scored order uses score descending, canonical name ascending (missing last, C collation)
and Subject ID ascending. [Rating's catalogue observation](../rating/docs/realm-order.md#search-order-and-evidence)
selects local or routed execution. The observation digest binds both mode and placement generation.
Changing either restarts the page, even if every returned key happens to be identical.

### Complete co-located source

Only the installed service with its own [route completion](http/catalogue-search.ts) can use
a single [private page](../rating/realm-rank-local.ts). The route holds the projected response,
including the encrypted cursor, until Search resolves. A one-use binding checks the service, pool,
original authority and deadline. Standalone readers and arbitrary completion callbacks keep the
per-window grants. Collection admission and finite figure reads are separate.

The original reader must pass both Realm and Global decisions at opening and closing, including
empty and failed work after admission. A late denial supersedes private outcomes. A revoke and
regrant entirely between observations may go undetected. Each sequential window compares the
Realm head, standard question, prior, anchor positions and complete placement and inventory on
its own snapshot. The compact observation binds its own execution mode and the full ordered
union digest. Older continuations can require restart. The exact proof supplies the home position
for each hit's hydration. Search retains the phase and final alias and release checks, both
Subject checks and one cumulative allowance. No reader or grant is retained for the next page.

For each raw window B, the [local reader](../rating/realm-rank-local.ts) seeks the whole selected
score prefix once. It checks the returned keys by exact routed points before disclosure. Search
groups verified hits by partition for the existing outer merge. A short read still requires an
explicit empty seek. An inactive prior goes straight to the name index.

For the active unscored tail, spend a raw name probe only with room for B further candidates.
Account for each scored key including zero. A short raw name read proves exhaustion before
filtering. After a full probe with K scores, inspect at most `min(K, B−K)` additional names
once, starting strictly after the last inspected key. If slots remain, use the
[local run proof](../rating/realm-rank-tail.ts) from that new boundary. Tight budgets and
exhaustion-only probes start with this proof directly. Walk each occupied home independently.
If A and C are adjacent scores in one home, B in a second home can still win. Verify every jump
endpoint and survivor on its own route. [Pack](../rating/realm-rank-packets.ts) up to four
groups of at most 256 keys in one statement without changing the expected membership of any
group. Refill only a consumed buffer without a proved terminal miss. The outer cursor never contains
a private probe or jump boundary.

### Routed source

Search reserves one seek and one row per home in the union of
`canonicalPopulation` and `scoredHomes` before calling `readScoredCanonicalHeads`. Rating
brackets the whole opening with complete observations and checks live authority around
each local seek. Search requires exactly one page per home in observation order, canonical
homes first and remaining scored homes next. It uses `readScoredCanonicalPartition` for
single-home refills. Canonical-only homes must pass the native coverage gate. Retained
scored-only homes must prove their scored set empty. Missing or stale canonical publication
remains `index_not_ready`, even on an empty continuation.

Each scored head must match the observed native generation, epoch and position and carry a
current security revision and complete figure. Stored standard-question scores stay on the
0–10 scale, including zero. Search merges one head per home with numeric score and UTF-8 byte
name/ID comparisons. It preserves each returned `candidate.key` verbatim through internal
refills, including the decimal score string. Full predicate and live Access rejects spend the
same raw allowance before the next head is read. Accepted rows return as partition frontiers
to the existing outer merge and three-round useful-page collector. A short scored window
permits the unscored complement only after complete empty seeks retire every scored frontier.

With an active prior, [Rating’s disjoint seek](../rating/cost-realm-order.md#unscored-canonical-seek)
skips entire runs of already scored Subjects before admitting a canonical candidate. A zero score
belongs to the scored phase. A four-vote Subject remains a candidate with no disclosed figure.
An inactive prior uses the complete raw `readCanonicalPartition` and exact figure proofs.
The underlying catalogue includes every occupied Semantic home, independent of Realm membership,
threads and Realm publications. The same name/ID merge applies to both paths.

### Both modes

A private run boundary never becomes a Search cursor. A full page followed by a useful
unconsumed head retains the last selected key, even across the phase boundary. An empty whole-source seek or
empty seeks on every home prove exhaustion. A remaining round may probe for exhaustion
without advancing past a head. Gaps in disclosure or insufficient allowance block that probe.
Long runs of rejected predicates or Subject denials can still exhaust a request. No reader
progress survives an interruption.

[realm-rating-native-read.ts](realm-rating-native-read.ts) evaluates the full admitted predicate
on current facts through `checkHits`, with the original filter expression and `currentText`.
The configured source must return each Subject at the exact canonical home position observed
for the request. Text uses the analyzer installed on the selected Search generation, including
term, phrase and Boolean semantics. Relations retain native overflow, qualifier, inverse and
before/after release checks. `not_proven` refuses the window, including under negation; it
cannot establish a rejection or a consumed continuation. Definitive rejects are charged and
refilled within the existing raw allowance.

Subject Access is prepared and evaluated before current hydration and again for accepted
candidates. Native Realm observations bracket reads and final disclosure, including empty
pages. Changed source cuts, release heads, names, identity, question, prior or publication
evidence restart or refuse; live authority denial keeps the owner's outcome. Compatibility
compositions may omit `source` only for predicate-free traversal, leaving facts to their outer
reader. The production composition always supplies it.

## Request lifetime

All native calls and Access preparation retain the original Pool and absolute deadline.
Release observations use separate `withBoundedReadOnlyTransaction` calls, including the
before/after relation observations. Each local snapshot finishes before Subject, relation,
Rating or engine work starts. Checkout, queries and cleanup share that deadline; uncertain
clients are retired by the bounded read owner.

Current predicate work propagates that same deadline with `withRequestDeadline` through the
existing configured source and its retained relation operations. The Search transport caps
generation and analyzer requests to the remaining time and checks expiry after completion.
No source or permission adapter is reconstructed from Pool, and no observation caches Access.

The shared rated source also enriches Subjects through Rating's
[public-rating-source.ts](../rating/public-rating-source.ts). That owner's `read` still uses
unbounded `withConnection`; propagating the ambient deadline does not retrofit physical
checkout/query/cleanup bounds there. Bounding that existing owner is a separate dependency;
Search must preserve the configured source rather than substitute a new one.

## Native continuation and publication

The signed Search cursor carries the last consumed global score/name/ID tuple. Its Subject ID
can belong to a different home from the next native seek. Search passes that ID unchanged;
the local reader binds the exact score value as a decimal and the routed reader also preserves
the native string inside a phase. [Rating](../rating/realm-rank-canonical-order.ts)
validates the score, name and routable Subject ID of this global boundary even for an empty seek.
Both Rating and Search check that each returned candidate belongs to the requested home.

Search does not use the score/UUID compatibility port, sort a compatibility prefix, scan a
whole tie or rebuild a generation during a read. Rating retains canonical publication and
its durable startup/resume binding; complete Semantic canonical-generation delivery remains
with the existing Content owner. The callable alone does not establish publication coverage.

## Cost and deferred acceptance

The [co-located bounds](../rating/cost-realm-order.md#co-located-standard-catalogue) cover
ordered work, full observations and routed proofs. An active local window reserves at most
one global seek plus B rows and, if needed, P local heads plus at most B refills of at most
16 rows each. All consume the same existing request allowances. Local windows avoid the
per-home selections. Each capture still processes the entire current union.

On the routed path, for P homes in the canonical/scored union and R selected raw scored rows, the scored merge
retains one head per home plus the requested window and reserves at most P+R seeks and rows.
It keeps these frontiers through predicate refills. [Rating's inventory work](../rating/cost-realm-order.md#scored-canonical-call-and-update-protocol)
is O(P) for the entire opening and O(P) per single-home refill. Scanning heads adds O(PR)
comparisons. The unscored merge retains at most 16 rows
per canonical home plus raw window B, reserving at most P+B seeks and 16P+16B rows per raw
window. P <= 4096 and B <= 200. Each unscored seek adds O(P) observation work. The
unchanged request caps permit at most three outer calls per phase, 6*4096+600 seeks,
51*4096+9600 reserved rows, and
min(600, 3*B0) selected raw candidates, where B0 is its first requested window. Empty seeks,
unused buffered candidates and predicate rejects do not refund work. A cap
hit is unavailable, never successful exhaustion. Current source, relation and analyzer work
retain their existing bounded batches and share the request deadline.

Installed runtime acceptance and 1x/4x/16x growth remain deferred and unmeasured. The smallest
next check covers multiple scored homes, equal scores/names, rejected predicates and a
cross-home continuation. Final acceptance still requires complete scored/unscored discovery
on the existing native Realm/default-worker journey, including first/next/empty pages, current
text and advanced filters, changed source cuts/Access and finite expiry. Record native
statements, examined/returned rows, seeks and retained candidates; source changes alone do
not prove installed complete order.
