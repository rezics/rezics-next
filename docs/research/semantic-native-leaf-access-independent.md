# Independent native selected-evidence access: a coverage restriction conflict

Research evidence, 2026-10-28. No implementation, adoption, admission, accounting, permission, ABI or wire change.

## Result and decision requested

**The unchanged coverage contract prevents a universal final proof within aggregate 256 raw keys.** This is an
access lower bound on a legal material-negative shape, independent of forward replay order, matching ordinal,
relation repair or the quality of positive locators. A positive-anchored filter consisting of a current type
and NOT of a false 16-child OR needs complete negative evidence for 16 material slots. Fifteen slots contain
32 selected facts and the sixteenth contains 31. Its required selected-fact subtotal is **511**, before any
outer work. One label makes exactly 512 current facts, within admission. The same obstruction exists in compact
and expanded representations.

This answers the new access question differently from the established nine-slot 288/257 replay counterexample:
**even perfect discovery of where all the values are does not supply the existing negative certificate without
reading the complete selected slots in the current observation.** Neutral ordered indexes can reveal a gap;
the current contract does not accept that gap as either of its two coverage kinds. This report proves a
restriction conflict, not a data-structure impossibility after changing the certificate contract, and not an
impossibility of efficient positive-only leaves.

The smallest question for Root is: **must material `selection` coverage continue to mean reading the entire
selected slot in the final observation?** If yes, universal final completion, current admission and aggregate256
cannot all hold. If no, Search and Semantic need explicit authority to design a different complete-coverage
capability, with a decision about neutral key seeks versus the present SQL range/qualifier prohibition. This
report does not choose that exception. Merely permitting positive candidate narrowing would not resolve the
coverage conflict. Source ownership cannot change Access authority or authorize cached permissions.

Positive finite completion and negative capability must remain separate promises. A historical, nonempty,
unreadable relation pair is still allowed to remain unknown. The example below uses **material slots whose
complete selection is the expressly available negative capability**, and produces a true, positive-anchored
whole filter. Calling every such result permanently unknown would withdraw the requested all-admitted final
completion promise, rather than satisfy it.

## Inspection boundary, pins and actual delivery

All repository citations without another pin refer to worktree base
`1f836e3f9c656acb9472b324b52a5766ddb13e34`. The inspected `dev` pin is
`c3392181eb5491031e2772042a50c3c37c41b193`; the diff from the base is empty for Semantic and Search source,
Semantic schema, Filter, Definitions and the three native leaf acceptance files. No other new Source-access
report or conclusion on it was read. Both required earlier reports were read in full:

- [Pinned replay report](https://github.com/rezics/rezics-next/blob/d3a7577474/docs/research/search-multileaf-final-proof-pinned-sol.md),
  from its committed owning version, `d3a7577474`.
- [Independent replay report](search-multileaf-final-proof-independent.md), integrated in this base. Its own
  inspection pins and execution qualifications are preserved; its result is evidence about replay, not an
  impossibility premise for this report.

| Inspected primary evidence                                                                                                                                                                            | Pin/status and consequence                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Semantic current-leaf and identity contracts](https://github.com/rezics/rezics-next/blob/1f836e3f9c656acb9472b324b52a5766ddb13e34/services/kernel/src/semantic/README.md#current-leaf-evidence), [LeafRequest/LeafWork](../../services/kernel/src/semantic/scope-leaf-evidence.ts) | Current base: closed data/coverage/progress contract and reservation/revalidation validation; valid producer calls return zero-usage `not_ready`. No native final proof was executed.                                                                                                                                                                                                                                                                                                             |
| Contract owner                                                                                                                                                                                        | Committed tip `3844fee1f6dc805521a78ab162c2d7ae026c2c16`: the current-leaf, complete-pair absence and fixed progress clauses exist in its Semantic README. That tip has no `scope-leaf-evidence.ts`; the separately integrated type/stub export is `5f75fe673d11058be9d7c1fef7b3daa556eedaa0`.                                                                                                                                                                                                    |
| Complete-pair extension                                                                                                                                                                               | Current README lines for the empty full possible-witness prefix originate in `6e50e11583`; clarification that nonempty historical pairs may remain unknown is `f8e47d2fc4`. This is a specified absence capability, not implemented material gap coverage.                                                                                                                                                                                                                                        |
| Pending producer                                                                                                                                                                                      | The current base's actual `readScopeLeafEvidence` is the export above, with no SQL imports or I/O. The requested producer reference at `bad3bbdb48c99bbc35c4edc396d025cc4c8b406c` has no such file. No uncommitted producer or manager conclusion was assumed. Missing execution is a delivery dependency, not the reason the proof below fails.                                                                                                                                                  |
| Relation witness producer                                                                                                                                                                             | Both requested owner commit and inspected owner tip are `db7cee84736de18473dab16369ff6f7528d3584e`; implementation originated at `4fc44443992ddf2a9c94a0c32de328375558e810`. Read its complete `relation-facet-witnesses.ts`, associated typed SQL, writer changes and migration. Not integrated in this base.                                                                                                                                                                                    |
| Actual selection and writers                                                                                                                                                                          | [slots.ts](../../services/kernel/src/semantic/slots.ts), [candidates.ts](../../services/kernel/src/semantic/candidates.ts), [item.ts](../../services/kernel/src/semantic/item.ts), [subject.ts](../../services/kernel/src/semantic/subject.ts), [write-facts.ts](../../services/kernel/src/semantic/write-facts.ts), [bulk.ts](../../services/kernel/src/semantic/bulk.ts), [moderation.ts](../../services/kernel/src/semantic/moderation.ts), merge and disclosure paths: real native machinery. |
| Shared Search interpretation                                                                                                                                                                          | [current-leaf.ts](../../services/kernel/src/search/current-leaf.ts), [current-filter-plan.ts](../../services/kernel/src/search/current-filter-plan.ts), [disclosure/check.ts](../../services/kernel/src/search/disclosure/check.ts): real pure matching and Boolean planning. [scope-source.ts](../../services/kernel/src/search/scope-source.ts) admits/compiles, then throws unavailable; no implemented universal consumer is inferred.                                                        |
| Foreign evidence and normalization                                                                                                                                                                    | [search-source.ts](../../services/kernel/src/semantic/search-source.ts), [fences.ts](../../services/kernel/src/semantic/fences.ts), [statement-disclosure.ts](../../services/kernel/src/semantic/statement-disclosure.ts), [Content source-fences.ts](../../services/kernel/src/content/source-fences.ts): real ingredients, not a bounded whole-filter reader.                                                                                                                                   |
| Structural basis implementation                                                                                                                                                                       | `identity-basis.ts` inspected at `42294d5d97015ecc5f7bc4ba2bccaf586168f930`: two released native home observations, pending checks and a structural digest. This does not observe every target, consent or Content tuple. Terminal/group exports remain separate delivery dependencies on the inspected base.                                                                                                                                                                                     |

The requested complete-pair owner's currently named reference resolves to
`d068e26cad21a2bb838762f8ed8821a53414b10c`, which has no leaf export or current-leaf README section. Therefore
the actual integrated clauses and their origin commits above, rather than that unrelated tip, supply the
complete-pair evidence. Reference names are not implementation pins.

The repository root declares AGPL-3.0-only, covering kernel code; `packages/filter`, `packages/definitions` and
`packages/composition` declare Apache-2.0 in their manifests. These sources are read for contracts and behavior;
the report recommends no copied implementation.

## The exact operations and authority boundary

The [Semantic contract](https://github.com/rezics/rezics-next/blob/1f836e3f9c656acb9472b324b52a5766ddb13e34/services/kernel/src/semantic/README.md#current-leaf-evidence) says:

> Statement constraints may select a proven complete possible-witness pair range for item values; otherwise
> read the property's bounded selected slot. Range/qualifier predicates are not SQL filters.

It also says:

> `selection` means the ENTIRE bounded current native selected slot has been read in this observation,
> including all relevant current target/fence checks.

The available negative alternative is an exactly empty **full possible-identity pair prefix for every requested
item pair**, with synchronous writer and bootstrap completeness. A range gap, positive hint miss, historical
nonempty pair with no visible witness, end of a rejected stream or local generation is not that certificate.
The closed `LeafCoverage` union contains only `selection` and `empty_pair`.

The current ABI takes one `subject`, one admitted `FactClause`, `after: LeafProgress | null`,
`revalidate: string | null` and `budget: LeafWork`; options are actual Access/actor/routeKey/deadline/nativeT.
`after` and `revalidate` are exclusive. Revalidation is an opaque identity previously returned by this reader,
at most 128 ASCII bytes; it is neither a body nor a guessed selected ordinal. Outputs are unavailable/basis
change with actual usage, or current source type, selected normalized facts, coverage and progress with usage.
There is no accepted boundary-tuple/gap proof input to Search's matcher and no range-index certificate output.

For this report the explicit operation sets are:

| Operation                                       | Typed input / native work / output                                                                                                                                                                      | Contract classification                                                                                                                                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current compact/selection traversal             | `(source, property, consumed sequence/ordinal, LeafWork)`; actual slot head, bounded compact operations or Global adoption and selected candidate points; selected normalized facts and actual progress | Available specified path; no material predicate in SQL.                                                                                                                                        |
| Current exact revalidation                      | `(source, previously returned witness, LeafWork)`; current selection, revision/release, public disclosure, fences, targets and source checks; current fact or unavailable evidence                      | Exact identity access, no filter verdict. Charges every actual driver/reread.                                                                                                                  |
| Complete possible-pair seek                     | `(route, source, property, itemUUID, afterWitnessUUID, quota)` over possible identities, then current evidence points; identities/facts or genuinely empty complete prefix                              | Explicit item-pair exception; relation implementation exists on owner branch. Does not imply a quantity or qualifier exception.                                                                |
| Neutral selected-data enumeration, hypothetical | `(route, source, property, afterWitnessUUID, quota)` over a query-independent shared selected-data index; rows `(witness, normalized data, release, revision, rank)`                                    | Innocent identity/order access if it only enumerates the current selected slot; additive port still needs ownership approval and complete maintenance. Cannot replace the coverage definition. |
| Neutral value order, hypothetical               | `(route, source, property, orderKind, afterKey, quota)`; lexicographic successor, returning actual key plus witness/data                                                                                | A consumed order position is data access, not a filter verdict. It has no automatic permission to turn a filter endpoint into the initial SQL bound or to assert complete leaf absence.        |

The last two are analyzed possibilities, not exported APIs or an adoption. Existing progress has only compact,
selection and witness phases. A new arbitrary value-order tuple cannot be serialized in that progress by
assumption. Within-request seeks could use returned data; a future resumable index must reconstruct any extra
locator from the actual one-record identity with charged reads, or obtain a separate wire decision.

The actual SQL/selection evidence is specific:

- `slots-read-operation.sql`: latest native operation by `(route, subject, slot)` and descending `log_seq`.
  `slots-read-compact.sql`: that slot's operations ordered by sequence, joined to the exact recording revision.
  `resolveSlot` folds assert/retract by candidate identity. Sequence 33 is the expansion marker.
- `slots-read-adoption.sql`: latest head for **Global** when reading Search selection.
  `slots-read-selection.sql`: selected JSON entries with ordinality, candidate point reads, selected order.
  An adoption array containing 32 identities still drives 32 charged identities.
- `slots-read-hidden.sql`, `search-source-statements.sql`, disclosure/retraction SQL: exclude moderation,
  terminal retraction and nonpublic disclosure. Community-only selection is not Global evidence. Preferred
  and normal are eligible; deprecated is not. `globalSlotView`'s deprecated rejected-candidate display is not
  selected positive leaf evidence.
- `search-source-facts.sql`/`search-source-adoptions.sql`/`search-source-statements.sql` implement a broader
  snapshot, not a free bounded leaf. Private `indexedStatement` normalizes item, code, year, finite amount/unit
  and item qualifiers; the new port must extract/share it, not duplicate its interpretation.
- [Semantic schema](../../services/kernel/db/semantic/schema.sql) has native fact, candidate, acceptance,
  adoption, hidden, retraction, disclosure and revision keys; no current material range-gap coverage index.
  Typed adjacent SQL fixes route/UUID/sequence/JSON types. A hypothetical byte-key index is not hidden in these
  declarations. `change-current-facts.sql` enforces the 0..512 material-current-fact total atomically.

## A legal, actually admitted counterfamily

Use a published/active Global release extending the bundled release, with saved filters cleared, prefix
`ex = https://example.test/`, and source type `ex:Source`. Define sixteen **material**, multivalued quantity
properties `ex:p00` through `ex:p15`, ordinary `valueSchema('quantity', { units: ['1'] })`, units `['1']`, and
no `relation` declaration. The type lists these sixteen facets and properties. An optional item qualifier
`ex:q`, targeting a separate `ex:Target` type, can also be declared on each quantity and in source properties.

Create one readable, visible, unredirected source with label `{ en: 'Source' }`. For properties p00..p14 create
32 normal native assertions in each property slot; for p15 create 31. Assertion j has
`{ type: 'value', content: { amount: '+' + j, unit: '1' } }`, with empty qualifiers/references. Current selected
values are therefore 1..32 or 1..31. All source and foreign observations are ready and stable. No import,
private consent, relation witness or unknown target is needed.

Let `R(p)` be `{ statement: { property: p, range: { gte: 1000, lte: 1000, unit: '1' } } }`. Evaluate:

```ts
const filter = {
  and: [
    { type: { in: ['ex:Source'] } },
    { not: { or: properties.map((p) => R(p)) } }, // sixteen children
  ],
};
```

The actual matcher gives each R(p) false on complete evidence; the OR is false, NOT is true, type is true,
and the whole filter is true. A single unknown R(p) leaves this OR, NOT and final AND unknown. There is no true
OR child or false AND child to short-circuit. An engine miss/matched-query name is not a native negative proof.

Legality is not inferred from a simplified model. The real pure `validateRelease`, `checkSubjectInput`,
`itemFacts`, `parseFilter`/`admitFilter`, `positiveFilter`, `compileCurrentFilter`, `holdsCurrentType` and
`holdsCurrentStatements` were invoked from this worktree in a temporary script under `.temp/`. No database,
reference-project code, native producer or invented matcher ran. Normalized test inputs followed the inspected
`indexedStatement` conversion; this verifies pure admission/matching, not native execution or SQL cost.

| Pure check                         | Observed result                                                                                                                                                                                                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Release and source input           | Zero release violations; zero input violations; 512 facts, 511 statements, 16 material slots, maximum 32 per slot.                                                                                                                                                                               |
| Filter above                       | Positive admission true; 17 distinct plan leaves; complete result true; type true plus unknown statement leaves gives `not_proven`.                                                                                                                                                              |
| Actual 32-expanded-leaf boundary   | Type plus NOT of 15-child OR at 1000 plus NOT of 16-child OR at 1001: 32 plan leaves, admitted, complete true, partial unknown. Shared per-property reads are allowed; no 32-distinct-facet fiction.                                                                                             |
| Qualified range variant            | Type plus NOT of a 15-child OR, each range with one `ex:q IN [Q]`: 31 expanded admission leaves, 16 plan leaves; input has 511 qualifier target occurrences; admitted, complete true, partial unknown. Fifteen fully covered 32-fact slots already require 480 fact keys.                        |
| All-true AND / arbitrary ordinals  | Sixteen positive ranges, ordinal `1 + (7*i mod slotSize)` independently per property: admitted, 16 true plan leaves, complete true. This check establishes a positive shape, not a universal access upper bound.                                                                                 |
| Code with 64 alternatives          | Replace p00 by material string code `^C[0-9]+$`, values C1..C32; p00 clause has C1000..C1063; retain the other fifteen negative ranges: admitted, 17 plan leaves, complete true, partial unknown.                                                                                                |
| Material item with 64 alternatives | Replace p00 by nonrelation item property, 32 routed item values; request 64 different routed values; other ranges unchanged: admitted, 17 plan leaves, complete true, partial unknown. A proved complete item-pair path may help this one slot; the other fifteen quantity slots still cost 479. |
| Time                               | Replace p00 by years 1..32, native time content with precision 9 and Gregorian calendar model; query inclusive year 1000: admitted, 17 plan leaves, complete true, partial unknown.                                                                                                              |

The source ID used was `00000000-0000-8000-8000-740000000001`; item/qualifier IDs used a different routed
`7500` home. The checked release recipe sets `iri`, English labels, empty mappings/bases, source properties
and sixteen facets, and adds `ex:q` with `valueSchema('wikibase-item')` and `targets: ['ex:Target']`. Quantity
drafts use `{ property: { id: p }, value, rank: 'normal', qualifiers: [], references: [] }`. These details plus
the formulas above specify the fixture without changing admission or publishing a release in this attempt.

[Filter admission](../../packages/filter/src/filter.ts) permits depth4, 32 expanded leaves, OR16, IN64 and
four qualifiers; qualifiers count toward expanded leaves. [Release limits](../../packages/definitions/src/index.ts)
are sixteen facets and 64 properties per type, not 32 distinct facets. [Subject validation](../../packages/definitions/src/validate.ts)
requires a label, at most 32 entries per material slot and at most 512 facts. Thus 16*32 statements plus a label
would be invalid; this report deliberately uses 15*32+31+1. Context term extensions are relation-only; this
fixture uses the normal Global release publication/activation capability in `definitions.ts`.

For expanded representation, use the real proposal/acceptance path to expand each slot, preserving the original
compact candidate IDs and virtual Global selection, or explicitly adopt those same candidates with Global
replace mode. `expandSlot` copies compact candidates/revisions, records Global acceptance/adoption, then writes
the sequence33 marker. `adoptCandidates` validates same slot/route, uniqueness, allowed rank, cardinality and
the current-fact delta. It permits the same 32/31 selected sets. Expansion is not another 511 selected facts.

## Access lower bound under the unchanged operations

Write `S_i` for the current selected facts in property i, and `N = sum |S_i| = 511`. The following is a
contractual access proof, with a narrower indistinguishability argument for today's unindexed access:

1. Each quantity R(p) is false. With no matching current witness, Search needs nonnull current coverage to
   assign false. Its shared plan cannot turn partial nonmatches into false, including below NOT.
2. Quantities have no requested item-pair prefix. `empty_pair` is inapplicable. No historical relation-pair
   assumption participates. The only available material-negative certificate is `selection`.
3. By the explicit definition, a valid selection certificate for p requires reading **every** current fact of
   S_p in this observation, with relevant foreign checks. In this native, public fixture every member is a
   separate actual fact/candidate identity. A maintained copy in a shared selected-data index does not change
   that identity count; returning a JSON array or owner row containing 32 identities does not charge one key.
4. Slots are disjoint. Request-local sharing can cover several clauses over the same slot once, but cannot
   cover sixteen different slots with fewer than 511 distinct fact examinations. Reading all once is the most
   favorable assumption. Acquisition already satisfying final freshness is counted once, not reread by fiat.
5. Every R(p) must be false to obtain this true whole-filter result. Therefore every valid final request needs
   the union of the sixteen complete selections. No legal progress field carries earlier selection coverage.

Consequently, even granting zero internal overhead and perfect locators:

```text
K_outer + sum_i(K_discovery_i + K_acquire_i + K_final_i)
  >= K_outer + |union_i S_i|
   = K_outer + 511
   >= 511 > 256.
```

This is independent of selected order and of how the rows were discovered. An index could make discovery zero;
it cannot make the required full acquisition zero. Even illegally granting one complete 32-fact slot's old
coverage for free leaves 479 > 256. The actual one-record contract grants much less.

For the explicit currently specified scan/opaque-point operations there is also an adversarial access argument:
until all potentially selected rows have been observed, an unread row can have quantity1000 instead of its
nonmatching quantity, with identical identity, selection membership/order, public rank and shape. The final
filter then flips. Each partial view is compatible with that completion. A structural digest may detect a
change; it neither reveals the unread value nor certifies its nonmatch. Searching a digest for the answer is
not an available operation. This argument does **not** assert identical transcripts for arbitrary future
value-index pivots or summaries: those might reveal the change without reading the row. The five-step lower
bound still applies to them because their gap/summary is not an accepted current coverage certificate.

This distinction is essential. The conflict is with the explicitly required observation/certificate, not an
information-theoretic claim that all selected-data indexes must scan every fact to answer every predicate.
It neither relies on ordinary first-positive samples nor says reversing/rotating the last ordinal helps.

### Shrinking ledger and independent native axes

The following deliberately grants the producer one raw key per selected fact, with all final checks fused.
Actual slot heads, length sentinels, revisions, bodies, duplicates, rejects and rereads can only add debits.

| One final request, optimistic calls without lookahead                                                 | Raw used | Shared keys remaining | Selected facts still required |
| ----------------------------------------------------------------------------------------------------- | -------: | --------------------: | ----------------------------: |
| No outer work, start                                                                                  |        0 |                   256 |                           511 |
| Call 1                                                                                                |      100 |                   156 |                           411 |
| Call 2                                                                                                |      100 |                    56 |                           311 |
| Call 3, fitting remainder only                                                                        |       56 |                     0 |                           255 |
| Illustrative real outer path instead: one prefix entry plus lookahead, one alias entry plus lookahead |        4 |                   252 |                           511 |
| Then calls of 100, 100 and 52                                                                         |      252 |                     0 |                           259 |

The four-key outer row is an example path, not a claimed complete outer allowance: original/terminal/source
checks, basis reconstruction, other sources/candidates/aliases and final work retain their real charges.
With an already known live source there may be no alias window; the zero-outer lower bound already fails.
Calls may not reserve101 in a Zone step with100 total remaining including lookahead. Choose at most the actual
remaining allowance, at most100 ordinary owner keys plus one expressly reserved lookahead; with a 100-key
reservation and one lookahead, ordinary work is at most99. An unused charged lookahead cannot advance coverage.

No native-axis credit offsets that key deficit. Necessary independent reservations are as follows; these are
lower bounds/accounting identities, **not observed SQL totals or proposed quantitative upper bounds**:

- Selected traversal needs at least 511 raw selected entries/physical rows for this proof. On the existing
  per-fact evidence path it also examines 511 witnesses. One call allows at most100 witnesses, independently
  of keys<=101. At least six witness batches would be needed if the key cap were removed.
- On the inspected body/normalization path for this quantity data, amount strings plus units alone total1900 UTF-8 payload bytes:
  `15*(9*2 + 23*3 + 32) + (9*2 + 22*3 + 31)`. Actual bodies, property names, identities, releases, revisions,
  metadata, discarded payload and returned fields add bytes. Metadata/length sentinel probes count before
  bounded bodies; no arbitrary body fetch is exempt.
- For actual distinct full basis reads B and canonical-coverage observations C,
  `Rows_reserved >= 511 + 8192*B + R_core + 4096*C + R_comparisons + R_other`.
  Required prepare/continuation/final identity phases each include a full basis read. Each coverage bracket
  includes two full bases (16384 metadata observations plus core), 4096 coverage points and 4096 native
  home/core comparisons. B counts those bracket bases too; do not add them twice when an actual read is shared.
- `Points_reserved >= P_selection + P_authority + P_foreign + P_basis + P_coverage` and
  `EmptySeeks_reserved >= E_selection + E_authority + E_foreign + E_coverage`, with actual observed terms.
  In particular an empty pair/value seek uses points/emptySeeks even when it yields no raw fact key.
  The number64 of requested alternatives is not automatically64 returned raw keys or a free batch.
- On that path, `Bytes_reserved >= 1900 + B_metadata + B_authority + B_other`; any different stored encoding needs its own actual byte accounting. Statements and transaction controls must
  independently cover slot/native/foreign/basis/coverage work. Engine postings, sorting, bytes and requests
  need their own measurements; the raw ledger and a result limit do not bound them.

The fixed-home and bracket costs are specified in [Search's scope/coverage contract](../../services/kernel/src/search/README.md).
No new constant points/rows/bytes envelope or native execution measurement is claimed here. The raw-key lower
bound alone falsifies the requested conjunction even with arbitrarily generous other reservations.

### Progress and convergence

On fixed finite ready input, a single selected-slot traversal has finite remaining work: at most its32 selected
identities (or33 compact operations), with a consumed ordinal advancing whenever sufficient work is reserved.
For the actual relation maintenance, a build's finite unprocessed possible-identity suffix shrinks by each
successfully committed page, followed by publication; after the last input change, fair completed maintenance
can finish. No constant whole-history rebuild cost or convergence time is claimed.

These measures do not give a final multi-leaf measure. After a request consumes256 keys, the unobserved final
selection deficit is at least255. The next request may retain one original, leaf ordinal and raw position,
but carries no certificates for the previously read slots. Reconstructing their **current** coverage restarts
their required observations. Thus no sequence of these calls reaches a final certificate within a request;
the final deficit has a positive floor. This holds after all maintenance is complete in a fixed state.
Permanently repeating readiness would be safe but fails the requested completion, and is not a proposed repair.

## Index alternatives: data access versus filter interpretation

Consider the strongest relevant neutral proposal without treating it as permission. Shared selected evidence
could maintain the following **query-independent** data, generated by the one existing resolver/normalizer:

| Proposed stored bytes                                                                                                           | Classification and authority                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `(sourceRoute, sourceUUID, property, witnessUUID, slot identity/version, release, recording/proposing revision, selected rank)` | Source-owned selected-data locator and local derivation version. Not an actor verdict or current foreign observation.                                                                                              |
| Normalized item/code value, finite amount+unit or year, with witness identity                                                   | A covering data copy/index payload for one selected fact. Still one fact identity per charged examination; not32 bodies packed as a single key. Public leaf data only, no private Collection/candidate-body cache. |
| `(source, property, qualifierProperty, qualifierItemUUID, witnessUUID)` for each actual item qualifier                          | Query-independent same-statement data membership. No saved qualifier conjunction, filter result, principal or arbitrary AST. Each examined posting/driver is accounted.                                            |
| Per-source requested/active/published generation and durable page frontier                                                      | Coalesced repair scheduling/completeness metadata, not current permission or negative truth. No request digest-to-locator map.                                                                                     |
| Provenance/target dependency locator                                                                                            | Owner routing metadata for a specific native identity, never cached fence/target/consent allow. Stored source tuples are not returned in leaf facts.                                                               |

These rows could be useful access structures. They do not implement a second selection truth: changes must
derive from `resolveSlot`/Global adoption and shared `indexedStatement` plus witness/fence/disclosure machinery.
No query-specific witness vector, saved range truth, encrypted owner body cache, permission store or hidden
holder directory is authorized. No such material index is asserted to exist today.

Here are exact hypothetical SQL operations, with route/source/property fixed to one native anchor. Snippets
describe the boundary under examination, not executable repository migrations or approved table names.

```sql
-- Identity enumeration: params (r int, s uuid, p text, after uuid, q int).
SELECT witness_id, normalized_data, release, revision, rank
FROM shared_selected_data
WHERE route = :r AND subject_id = :s AND property = :p AND witness_id > :after
ORDER BY witness_id LIMIT :q;

-- Ordered successor: params additionally (kind text, consumed_key bytea, consumed_witness uuid).
SELECT order_key, witness_id, normalized_data
FROM shared_selected_order
WHERE route = :r AND subject_id = :s AND property = :p AND order_kind = :kind
  AND (order_key, witness_id) > (:consumed_key, :consumed_witness)
ORDER BY order_key, witness_id LIMIT :q;
```

Identity enumeration and resuming after a genuinely consumed order key do not interpret R(p). Search would
still run its actual pure matcher. Even granting an index-only implementation and perfect completeness, these
operations cannot satisfy the existing whole-slot coverage condition without the511 charged fact identities.
Reading min/max once per slot would be a different absence proof, not `selection` as currently defined.

Now instead supply an encoded key computed from `(quantity, unit, filter.gte)` as the initial successor bound,
or use typed SQL `unit = :unit AND amount >= :gte AND amount <= :lte`. This does query-dependent range candidate
narrowing. It can return native data for Search to rematch, but the database has already used range/unit
comparisons to exclude candidates. Calling the operands bytes or the operation `seek` does not remove that
fact. Under the literal existing “Range/qualifier predicates are not SQL filters” clause this is prohibited
pushdown. Whether a **generic comparator over Search-encoded keys**, with no leaf AST received by Semantic,
should receive an exception is a concrete owner question. Neither the clause nor this report silently grants
one. Even a permissive answer about generic seeks would leave the explicit coverage definition unresolved.

Similarly, passing `(qualifierProperty, requestedItemValues)` into an SQL posting lookup, then intersecting by
witness ID (or requiring all qualifier postings by a HAVING count) performs qualifier candidate narrowing and
same-statement constraint work. Keeping a final Search matcher does not make that SQL operation neutral to the
qualifier rule. Merely sorting all qualifier atoms or returning them without query-based exclusion is innocent
data access; it may require reading many atoms. A composite order keyed by every possible requested conjunction
or precomputed filter class requires a specified storage/maintenance bound and interpreter boundary. It is not
proved by naming a B-tree, a bitmap, a cube, or a useful hint.

For64 alternatives, an equality-pair approach may try64 seeks per leaf before finding useful data; empty seeks
still spend native axes, and nonempty posting/candidate work spends actual raw keys. Qualified ranges can require
intersection of independently placed values/qualifiers on the same32 selected facts. A scalar order does not
prove a constant candidate count for that intersection. The actual expanded-leaf limit constrains the number
of qualifier clauses across the plan; it does not guarantee one-key discovery for each surviving clause. No
`four keys per leaf` upper bound follows, even though there are at most32 plan leaves and512 current facts.

### Other unadopted tradeoffs

- **Cross-request locator data:** query-independent shared selected-data rows are different from a per-request
  locator vector. The former may be ordinary source indexes with complete maintenance; the latter is excluded
  whether stored in a token, server map, digest lookup or encrypted owner record. Even permitting all positive
  witness locators would not discharge this example's whole-slot negative observations. A persisted coverage
  receipt would additionally change freshness/coverage authority, rather than just locator transport.
- **Query-dependent candidate narrowing with the same final matcher:** a possible design space if Root grants
  the boundary change, but not a proof of the current contract. It also needs complete negative certificates
  and independently bounded foreign residual work. Index work, failed candidates and revalidation still count.
- **Ledger/admission changes:** a ledger of511 is only this fixture's selected-fact subtotal, not a sufficient
  new universal budget. Outer work, expanded candidate/revision drivers, foreign checks and final checks remain.
  Reducing leaves, values, facets, selected facts or Boolean forms changes product admission. These are owner
  tradeoffs, not recommendations to enact. This report keeps every current limit and acceptance unchanged.

## Maintenance and foreign-authority obligations remain real

The inspected [relation producer](https://github.com/rezics/rezics-next/blob/db7cee84736de18473dab16369ff6f7528d3584e/services/kernel/src/semantic/relation-facet-witnesses.ts)
maintains possible identities and useful **relation pair** witnesses, not the material selected-data structure
above. `relationFacetProperties` admits only declared relation facets. Its migration
`20261027061803_relation_facet_witnesses.sql` bootstraps relation facts/candidates; `insert-facts.sql`,
`candidates-insert-candidate.sql` and `slots-insert-candidate.sql` synchronously add possible routed-item
identities. The pair key is `(route, subject, property, valueUUID, statementUUID)`; the useful-hint key also
includes published generation. Quantity/time/code properties do not enter that index.

`requestFacetRebuild` coalesces source-home generations/causes. `facet-witness-page.sql` advances the durable
property/value/statement frontier; `stage` stores one useful witness per pair/generation; `advance` publishes
only a finished generation, retaining a later requested build. `visibleWitnesses` and `facet-witness-evidence.sql`
recheck current compact/expanded selection, rank eligibility, revision/provenance, moderation, retraction,
Content fences and target visibility. The private helper hardcodes returned normal rank; the leaf handoff
expressly requires extending/shared normalization instead of treating this helper as a finished producer.
`matchFacetProbes` tries a saved hint and32 alternatives; its256 input-probe cap is not aggregate key accounting.
Its miss is unknown. The owner's worker currently starts effects/link relays, not this rebuild factory.
Fair scheduled and completed maintenance is granted for this analysis; missing wiring is not the conflict.

A future material access proposal, if requested after Root's decision, would still owe every hook below:

| Change/phase                                                    | Required shared producer or dependency; no authority inferred                                                                                                                                                                                                                     |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native creation, compact assert/retract, proposal and expansion | `subject.ts`, `itemFacts`, `writeFacts`/typed insertion SQL, `candidates.ts`, `expandSlot`: retain exact candidate/recording identity; update source-local derived selection atomically or mark it incomplete before use.                                                         |
| Acceptance, Global replacement/rank, empty selection            | Same `insertAcceptance`/`insertAdoption`/slot resolver and current-fact accounting. Context-only decisions must not become Global selected data. No duplicate resolver in an index maintainer.                                                                                    |
| Bulk provenance and retraction                                  | Exact proposing/recording revision and `Source`; idempotent `bulk.ts` success path, terminal retraction and source-candidate registration. A source tuple is routing data, not consent.                                                                                           |
| Moderation, disclosure, consent and eligibility                 | Shared hidden/retraction/disclosure/eligibility checks; subject events/security revisions; public audience only. Current source/target Access remains authoritative.                                                                                                              |
| Release meaning and normalization                               | Stored/current release changes, rank, supported datatype and shared normalization changes must invalidate/rebuild affected derivations; global activation alone is not every subject's migration.                                                                                 |
| Identity, merge/unmerge/repoint                                 | Source anchor identity and structural generation; no transfer of old candidate authority to a survivor, no following hidden redirects from a leaf read. Original/terminal composition remains independent.                                                                        |
| Bootstrap/migration                                             | Deploy writers before a bounded, restartable old-data scan; cover compact facts, expanded candidates/selections, imported initial facts and later proposals. Persist phase/frontier/high-water and delivery/completeness acknowledgment. Missing bootstrap is unknown, not empty. |
| Durable repair                                                  | One coalesced requested/active/published producer with versioned causes, bounded page commits, crash/retry idempotence and publication after complete processing. Prove finite progress after finite input/fair successful steps; never claim total history work is constant.     |
| Foreign invalidation                                            | Target/eligibility and Content tuple homes remain independent. Complete fanout routing and bounded durable delivery can improve hints; a source-local generation never observes those homes for final use.                                                                        |

This is a dependency checklist for an unadopted access candidate, not a constructive branch claiming the511
inequality can be made<=256. Even perfect implementation of these hooks cannot change the proved certificate
cost while its definition stays fixed.

For foreign changes, local adoption is insufficient. `candidateSources` recovers exact proposing or recording
provenance, and `fencedIds` derives a Content tuple route and calls `readFences`. Its native tuples are bounded
100 per statement/home. A fence taken down at a different home can invalidate an imported quantity while its
source slot/adoption stays unchanged. Target hide/restore, including an item qualifier target, has the same
local-slot independence. Original, terminal and source Access/eligibility must be checked currently before final
positive use; local selected-data bytes and structural identity digests are not those observations.

Consent must be described at its actual home: current `semantic.statement_disclosure` is source-routed and
disclosure is one-way; the public consent fixture revokes use by terminal retraction. Neither operation needs
to change the adoption list. Foreign target/account verification or consent prerequisites must use their real
owner observations; there is no existing foreign `disclosed` bit to invent, and this report proposes no new
remote consent store. A claimed foreign-consent generation would need an explicit owner contract. The safe
access design obligation is current checks at each actual dependency home, with unavailable evidence unknown.

The existing [imported rebuild design](../../services/kernel/src/semantic/relation-facet-rebuilds-design.md)
specifies tuple/source routing metadata, bounded registration/backfill acknowledgments and no permission proof.
It is not a generic target/consent/material dependency implementation. Completed relation repair may select
the only readable witness257 or4096, but that locator still needs charged final foreign revalidation. It cannot
publish current material-negative truth or transform a nonempty historical pair into an empty possible prefix.

## Downstream scope and exact missing owner ports

Search owns consumer composition, final read scheduling and cost review through its existing pure plan/matcher.
Semantic owns shared accounted selection/normalization, a real `readScopeLeafEvidence`, complete possible-pair
coverage/bootstrap and any separately approved source access structure. Identity owners supply actual
`readIdentityBasis`, `readTerminalSubjectIdentity` and `readSubjectAliasGroup`; Search coverage needs its actual
canonical producer and bracketing observations. These are delivery ports, not reasons to leave this report open.

For257/4096 aliases, retain the pending original in actual `aliasAfter`, resume it **before** the exclusive next
alias seek, and recheck current original/terminal/source authority. Only the last original may be readable and
carry the filter above; earlier rejected originals give no leaf credits. Relation witness histories of257/4096
are separately finite-progress cases under completed repair, not extra per-source256 ledgers. The chosen source
may be the only true alternative in a UUID Zone union, so union OR cannot bypass its internal false OR/NOT proof.
Native `orderedTypeList` must preserve its actual candidate order and residual semantics; an essential unknown
candidate cannot be skipped to claim an exhausted/covered ordered prefix. No ordering design is proposed here.

Zone atomic multi-read final replay remains a **separate** obligation, even after a single-candidate Source proof.
[Composition's actual planner](../../packages/composition/src/reads.ts) has `MAX_PAGE_READS=16` and
`MAX_PAGE_COST=128`; cost is the total requested output slots, not sixteen times24 results. Each actual read's
prefix/alias/Source/final work must fit its genuine shared reservation, and the page coordinator must prove its
fresh final observations can be composed. Solving one candidate would not establish that proof. This report
does not reset ledgers per source, alias, leaf, candidate, internal driver or final check.

## Independent native acceptance matrix before any adoption

These are owner acceptance requirements for a later implementation/decision. No product test, frozen assertion,
SQL, schema, policy, wire or ABI is changed by this research. Existing native leaf, identity-composition, growth
and Search Scope suites remain intact.

| Independent case                                 | Required native outcome and evidence                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sixteen material negatives, compact and expanded | Actual release/Access/create/propose/accept/adopt commands construct the512-fact fixture; shared Search matcher/plan returns final true only with all current negative certificates. Capture511 mandatory fact keys under the unchanged certificate; expect a Root decision before claiming universal256 success.                       |
| True AND and arbitrary matching ordinals         | Independently permute values/selection order, including material item/code/time/quantity and same-statement qualifiers. Require the promised positive completion after fixed finite maintenance; first samples, last-first heuristics or relation-only tests are insufficient.                                                          |
| 32 expanded leaves and64 alternatives            | Use actual expanded admission counts and sixteen-facet/64-property/32-slot/512-fact limits; include reuse across distinct clauses on one slot. Observe every posting, rejected key, alternative seek and internal driver.                                                                                                               |
| NOT / false OR / complete negatives              | Complete selected-slot nonmatches stay distinct from partial unknown. An index-gap negative needs an expressly adopted certificate, not a renamed `selection`. Empty complete item pairs must cover every requested value.                                                                                                              |
| Historical nonempty unreadable pair              | Remains unknown below NOT after repair/end-of-stream. Do not add a false/EOF promise; restored witnesses behind the keyset require fresh traversal/current checks.                                                                                                                                                                      |
| Aliases and witnesses257/4096                    | Only the last currently readable original/witness, with costly material filter on that original; real eight-field handoff and18-byte progress, pending original first, no hidden locator/truth vector.                                                                                                                                  |
| Foreign-only changes                             | Hide/restore target or qualifier target, revoke actual public consent/retract, take down a foreign Content tuple while adoption stays fixed. Recheck original/terminal/source; invalidate stale positives and unsafe coverage. Preserve actual consent-home semantics.                                                                  |
| All accounting axes                              | One shrinking256 ledger over multiple calls/sources/candidates, including aliases, duplicates, unused lookahead, rejects, revalidation and fresh final work. Native points/witnesses/rows/UTF-8 bytes/empty seeks, engine work and statement/transaction costs measured independently; reservations never substituted for actual usage. |
| Identity/coverage phases and scarce pools        | Charge8192 metadata+Core per required full basis, separately charge actual coverage brackets/comparisons; share only an actual read. Actual Access prepare before same-client RR anchor reads, release before foreign preparation, poolmax1.                                                                                            |
| Maintenance completeness                         | Crash/retry/coalescing, updates during a build, old-data/bootstrap acknowledgments, local and foreign dependency cases. Finite ready input plus fair completed maintenance must finish each capability actually promised.                                                                                                               |
| UUID union / ordered residual / atomic page      | Preserve UUID union and native ordered TypeList behavior; essential unknown blocks appropriate coverage. Separately test final replay at actual16 reads/cost128 rather than extrapolating from one candidate.                                                                                                                           |

Primary executable owners are `test/semantic/scope-leaf-evidence.test.ts`,
`scope-leaf-identity-composition.test.ts`, `growth-scope-leaf-evidence.test.ts`, and Search's
`scope-evaluate.test.ts`/`scope-prefix.test.ts`. Their existing real command/Access baselines and dynamic shared
matcher/producer imports must remain; test bridges cannot manufacture native coverage or replace interpretation.
The admission experiment above does not claim any of these native suites passed.

## External primary evidence and shared patterns

Reference clones were reused read-only as untrusted source data. Nothing from them was installed, built or run.
Reuse entries with topic, project, URL, full pin, licence and date were added to the permitted reference index.

| Source           | Pin, local files and licence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL       | `700b422af7e26cf310caf3fb76d78f4c8ca39c1f`, `.reference/library-shelf-maintenance/postgres`; [execScan.h](https://github.com/postgres/postgres/blob/700b422af7e26cf310caf3fb76d78f4c8ca39c1f/src/include/executor/execScan.h), [nodeIndexonlyscan.c](https://github.com/postgres/postgres/blob/700b422af7e26cf310caf3fb76d78f4c8ca39c1f/src/backend/executor/nodeIndexonlyscan.c), [nbtsearch.c](https://github.com/postgres/postgres/blob/700b422af7e26cf310caf3fb76d78f4c8ca39c1f/src/backend/access/nbtree/nbtsearch.c), `COPYRIGHT` (PostgreSQL License). URL https://github.com/postgres/postgres.git. |
| Apache Jena TDB2 | `2f3b8d05eaa83db911000e510007eeaab1b6e652`, `.reference/library-type-keys/jena`; [TupleTable.java](https://github.com/apache/jena/blob/2f3b8d05eaa83db911000e510007eeaab1b6e652/jena-tdb2/src/main/java/org/apache/jena/tdb2/store/tupletable/TupleTable.java), [TupleIndexRecord.java](https://github.com/apache/jena/blob/2f3b8d05eaa83db911000e510007eeaab1b6e652/jena-tdb2/src/main/java/org/apache/jena/tdb2/store/tupletable/TupleIndexRecord.java), `LICENSE` (Apache-2.0). URL https://github.com/apache/jena.git.                                                                                  |

PostgreSQL's executor obtains tuples from an access method and applies residual qualification, retrying on
failures; index-only scans can still recheck lossy conditions. Its B-tree search uses explicit scan-key
comparators. These mechanisms separate access from residual truth, while making candidate exclusion real
work. Keeping a residual matcher therefore does not imply that an earlier native range operation did not
interpret the range. [PostgreSQL multicolumn-index documentation](https://www.postgresql.org/docs/18/indexes-multicolumn.html)
also explains why later-column constraints need not bound the scanned portion; naming a composite index is
not a cardinality proof for arbitrary qualifier conjunctions.

Jena's `TupleTable` updates each configured index on add/delete and chooses an index by the bound tuple pattern.
`TupleIndexRecord.findWorker` constructs min/max prefix records and scans residual fields when a useful prefix
does not cover the pattern. This is an established query-independent indexing pattern with query-dependent
access and explicit fallback, not a claim that all patterns touch one tuple. Its tuple membership also supplies
no REZICS viewer permission. The recommended transferable pattern is shared data/index maintenance and
explicitly accounted residual work, not copying Jena's query engine.

[PostgreSQL's covering-index documentation](https://www.postgresql.org/docs/18/indexes-index-only-scans.html)
separates stored payload from MVCC visibility and explains the visibility-map/heap check. That supports the
general distinction between covering data and independent visibility authority. Applying it to REZICS's
foreign Access/fences is an inference from REZICS contracts, not a PostgreSQL authorization guarantee. Neither
source overrides the explicit full-selection negative certificate or authorizes a permission cache here.

The common pattern is precise access semantics, one maintained data authority, complete index coverage and
explicit residual/visibility checks. It supports investigating an owner-approved coverage/index seam; it does
not establish one under a rule that still requires reading all511 selected identities.

## Recommendation, decisions and validation

Recommend that Root resolve the **whole-selected-slot negative coverage requirement versus universal256 final
completion** before assigning an implementation as though a useful-hint extension were sufficient. Preserve
Search's sole matcher, current unknown semantics, UUID union/ordered contracts and native authority boundaries.
If Root authorizes another complete-coverage mechanism, require a new Source design with exact key/foreign
costs and Search composition review; do not treat this report's illustrative indexes as that design or decision.

Interpretive decisions made here: “all admitted shapes” includes a true filter containing material negatives;
`selection` retains its explicit whole-slot/current-observation meaning; a neutral index is not forbidden merely
for being an index, nor permitted to SQL-filter ranges merely by being called data; current digests are change
detectors, not decoded proof vectors; progress is one pending original/leaf, not reusable truth; complete
selection negatives and historically nonempty relation-pair unknowns are separate; final acquisition may be
shared with discovery when it is the actual same current read; consent uses its actual source-home schema;
and absence of a native implementation does not prevent the contractual lower-bound proof.

Only this report is a tracked change. Outside the declared report path, the permitted
`/home/edge/projects/rezics/rezics-next/.reference/INDEX.md` records reuse of the two primary reference pins and
licences; it is ignored reference metadata, not a product change. The temporary admission script is under this
worktree's `.temp/`. No other checkout, frozen file, product file or existing acceptance test was modified.

Research acceptance is `test -s docs/research/semantic-native-leaf-access-independent.md`. Pure admission and
shared-matcher checks above passed. Report existence, formatting and `git diff --check` are the report's local
checks; they establish delivery of sourced research, not native execution or adoption of its conclusion.
