# Definitions, manifests and validation costs

[Kernel Semantic](../README.md)

Use the [shared notation and operation bounds](cost-model.md) when composing these costs.

## Definition publish

New release digests admit at most 4096 bases per type, 256 mappings per type/property and 4096 qualifiers per
property, with existing input-limit diagnostics. [Construction](../../../../../packages/definitions/src/publication-construction-contract.md)
owns the shared linear validation/index loops and historical compatibility boundary. Cold stored reads retain
historical validity and exact digest verification; capped replay/new-key admission requires one same-pool indexed
published-digest point, followed by ordinary fresh command authorization before receipt disclosure. Fresh bootstrap
uses new-publication caps. Pattern aggregate HTTP refusal and its reached-defect/same-pattern-excess tie remain
pending in the parent CPU contract; these shape limits do not supply that producer.

Cold HTTP publication fixtures stop their compiled Kernel before ending the owned pool and removing a
pinned historical graph; same-key conflicts keep the ordinary fresh-authorized Definitions command and 422 mapping.

The [remaining composition plan](../../../../../packages/definitions/src/publication-construction-contract.md#remaining-publication-composition)
owns the residual valid-body algorithm, live graph accounting and exact source handoffs. Semantic binds one
immutable snapshot to both existing digest domains, historical same-pool existence and the native command.
Definitions supplies cheap-check/pattern planning and bounded diagnostics; Core/Performance supply the existing
execution, ingress and physical-disposal lifecycle. The bounded HTTP reader/parser stays shared. A response or
logical worker finish does not free retained input, retired execution or native parameter custody. No additional
publication pool, parser, cache authority or numeric resource allowance is adopted here.

After integration, `test/semantic/definition-publication-resources.test.ts` and
`test/semantic/definition-construction-publication.test.ts` retain the native cold/hostile/refusal/replay and
historical compatibility obligations. The resource suite includes intentionally red aggregate-work outcomes;
neither package parity nor these source additions claim native peak, disposal or CPU closure. Physical lifecycle,
receiving custody and unrelated/history growth still require the actual shared owner harness.

- Touches: `publishRelease`: validate/hash one body, insert 0/1 `semantic.definition_release` through `definition_release_pkey(route, digest)`, conflict does nothing; receipted command emits 1 event even on existing digest. Grow D and H; fix body size and authorization evidence.
- Bound: Rows O(1), blocks O(log D + C), one body statement, nine including command; capped historical submissions add one same-pool indexed existence statement; no scan of prior releases.
- Growth check: `test/semantic/growth-definitions.test.ts`: `Definition publish stays within its bound as D grows`, scales `[1, 4, 16]`.

## Definition activate

- Touches: `activateRelease`: read 0/1 release body via `definition_release_pkey`; activation SQL reads latest head through backward `definition_activation_pkey(route, head)` then inserts 0/1 activation with expected-head conflict protection and release FK probe. Grow D; fix body size, H and authorization evidence.
- Bound: The original pointer change is two body statements, ten including command, plus one completion point and the bounded derived-index installation in [Type directory read and lifecycle cost](catalogues.md#type-directory-read-and-lifecycle-cost). Indexed rows and statements are independent of D for a fixed capped Release; stale head rolls back all changes.
- Growth check: `test/semantic/growth-definitions.test.ts`: `Definition activate stays within its bound as D grows`, scales `[1, 4, 16]`.

## Definition read

- Touches: `readRelease`: a malformed digest does no SQL. A cache hit reads 0/1 digest through `definition_release_pkey` and returns the cached body; a miss reads the body, validates it, checks the digest and freezes it. The cache holds only validated, digest-checked bodies, and a release is immutable, so a hit does not read the body. HTTP authorizes the global context first. Grow D; exercise a warm and a cold cache.
- Bound: Rows O(1), blocks O(log D) on a hit. A cold read is linear in release bytes, once per digest per process. Zero or one data statement; no history scan.
- Growth check: `test/semantic/growth-definitions.test.ts`: `Definition read stays within its bound as D grows`, scales `[1, 4, 16]`.

## Active definition lookup

- Touches: `activeRelease` / HTTP active endpoint: backward activation PK probe for route 0 with LIMIT 1 reads 0/1 head; cache miss adds Definition read. Subject commands call `activeRelease` for this pointer; a cache hit adds no body read. Grow D; fix active body size and authorization evidence, exercise a cold cache. The manifest rows below bound request cost in M.
- Bound: Rows O(1), blocks O(log D), one data statement on a cache hit and two on a miss. A subject request pays this pointer; a cache hit adds no definition-body statement.
- Growth check: `test/semantic/growth-definitions.test.ts`: `Active definition lookup stays within its bound as D grows`, scales `[1, 4, 16]`.

## Definition bootstrap

- Touches: `bootstrapRelease`: outer latest-head probe; when absent, command repeats probe, publishes 0/1 release, inserts first activation and emits 2 events, no receipt/basis. Uses definition PKs and fence indexes above. Grow D and H; fix body size, including already-active fast path.
- Bound: One statement if active, otherwise the original eleven command statements plus the bounded directory installation in [Type directory read and lifecycle cost](catalogues.md#type-directory-read-and-lifecycle-cost); race recovery may add one head lookup after rollback. Work stays independent of D and H for a fixed capped Release.
- Growth check: `test/semantic/growth-definitions.test.ts`: `Definition bootstrap stays within its bound as D grows`, scales `[1, 4, 16]`.

## Context term resolution

- Touches: `effectiveRelease` / `layeredRelease`: the active release pointer, a current availability point for a community Context, then the head probe of Global's extension and of the request's Context (`context_extension_activation_pkey(route, context_id, head)`, backward, `LIMIT 1`), each 0/1 row. A digest pair composes once per process (`applyExtension` over the active release and the extension body, which is read on a miss and validated by digest) and later requests find the composed release in memory. A write registers a composed digest once per process (`INSERT ... ON CONFLICT DO NOTHING` into `semantic.release_composite`); reads never write. A stored composed digest resolves through `readRelease`. Grow the Context's terms; the holder's type keeps one term.
- Bound: rows O(1), blocks O(log D) per request; a cold read is linear in the extension size (at most 64 terms) once per digest pair per process. A request touches only the properties of the holder's type, so terms on other types add nothing.
- Growth check: `test/semantic/custom-relation-types.test.ts`: `a Context's term resolution reads a bounded number of rows however many terms the Context holds`, scales `[1, 8, 64]` terms; a Context without an extension reads the active release itself (`a Context without an extension reads the active release unchanged`).

## Extension activation

- Touches: `activateExtension`: read the extension body by `context_extension_pkey`, the Context's latest head, the check of the body against the active release and the prior extension (at most 64 terms each), then insert 0/1 activation with the expected-head check. Publication inserts 0/1 body.
- Bound: rows O(terms) ≤ 64 for the check, otherwise O(1); blocks O(log D + C).
- Growth check: none beyond the 64-term limit, which `test/semantic/custom-relation-types.test.ts`: `a Context's custom relation types are limited` exercises.

## Typed validation

- Touches: `checkTyped` in `rules.ts` checks a supplied release and input in memory, uses the portable checks, which cache compiled validators per release/property and returns referenced item targets without fetching them; it is not wired into subject HTTP on this base. Grow D; fix supplied release, input values and cache state.
- Bound: Zero relation rows, shared blocks or SQL statements; work follows supplied statement/qualifier/reference values, with no internal input-count cap and no iteration over D releases.
- Growth check: `test/semantic/growth-definitions.test.ts`: `Typed validation stays within its bound as D grows`, scales `[1, 4, 16]`.

## Request authorization

- Touches: Subject/definition HTTP checks call Access preparation then final resource check; no semantic relations. Default Access reads account/optional assignment by `account_pkey`/`principal_assignment_pkey`, resource grant/role-grant/denial prefixes through their temporal GiST PKs, and organization memberships through `organization_member_pkey` plus organization account PK; candidate organizations cause up to two membership statements each. Grow total N or D; hold this Access neighbourhood fixed.
- Bound: Rows O(1 + G + U + q), statements O(1 + q); temporal GiST access has a conservative O((1 + q)A) block bound, not the B-tree point-probe guarantee. Independent of N, P, d, D with Access data fixed; uncapped G, U and q exceed the criterion through evidence fan-out and permission history scans.
- Growth check: `test/semantic/growth-subjects.test.ts`: `Request authorization stays within its bound as N grows`, scales `[1, 4, 16]`.

## Subject creation across manifests

- Touches: HTTP `createSubject` on the active release. A warm cache resolves the activation pointer and looks up datatypes for the new facts only. Grow M; fix the subject's type, fact count and authorization evidence.
- Bound: Rows, blocks and statements constant in M. In-process work touches that type and those properties through the digest cache.
- Growth check: `test/semantic/expansion.test.ts`: `subject commands and reads stay within budget at 10 and at 100 vertical manifests`, scales `[1, 10, 100]`.

## Statement proposal across manifests

- Touches: HTTP `proposeStatement` on the active release. A warm cache resolves the activation pointer and checks the one property on the subject's type. Grow M; fix the statement and authorization evidence.
- Bound: Rows, blocks and statements constant in M. No iteration of the release.
- Growth check: `test/semantic/expansion.test.ts`: `subject commands and reads stay within budget at 10 and at 100 vertical manifests`, scales `[1, 10, 100]`.

## Candidate acceptance across manifests

- Touches: HTTP `decideCandidate`. Acceptance does not load a release body. Grow M; fix the candidate and authorization evidence.
- Bound: Rows, blocks and statements constant in M.
- Growth check: `test/semantic/expansion.test.ts`: `subject commands and reads stay within budget at 10 and at 100 vertical manifests`, scales `[1, 10, 100]`.

For an older compacted candidate, the same statement reads the latest subject revision through a descending
`revision_pkey` seek to allocate the next revision. Its recorded release still comes from the independent origin
point lookup through `revision_transaction`; candidate id, property, slot and relation still come from the current
asserted fact. The regular decision read retains its latest-revision release. This adds constant examined rows and
statements, with logarithmic index depth in subject history, within the existing native subject transaction and
bounded expansion, decision, CAS, receipt and outbox work. No history enumeration or extra connection is needed.
`test/semantic/growth-compact-candidate-decisions.test.ts` captures the full native compact SQL at 64, 512 and
4096 on independent revision-history and unrelated-subject axes. The shared established-growth verdict checks
constant rows/statements and logarithmic blocks; native planner changes and decreasing cost do not require
identical plans. Retained measured occurrence plans report both extremes and prove the descending head seek and
indexed origin point at the largest history scale. The frozen native compact decision cases separately verify
scalar and item-relation decisions, revisions 1/2/3 and unchanged authorized receipt replay.

## Candidate adoption across manifests

- Touches: HTTP `adoptCandidates` on the active release. A warm cache resolves the activation pointer and checks that one property on the subject's type. Grow M; fix the selection and authorization evidence.
- Bound: Rows, blocks and statements constant in M. No iteration of the release.
- Growth check: `test/semantic/expansion.test.ts`: `subject commands and reads stay within budget at 10 and at 100 vertical manifests`, scales `[1, 10, 100]`.

## Candidate listing across manifests

- Touches: HTTP `listCandidates`. One `readRelease` per distinct candidate release, then datatypes for that candidate's fact only, plus one `slotView`. A warm `readRelease` reads the digest only. Grow M; fix the property, page size and authorization evidence.
- Bound: Rows, blocks and statements constant in M. No iteration of the release. A cold release read is linear in release bytes, once per digest per process. A route key adds one `readFences` per tuple partition among the candidates shown, T probes chunked at 100, independent of N and of the subject's history.
- Growth check: `test/semantic/expansion.test.ts`: `subject commands and reads stay within budget at 10 and at 100 vertical manifests`, scales `[1, 10, 100]`.
