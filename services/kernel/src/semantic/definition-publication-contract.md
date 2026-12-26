# Definition publication CPU admission

Publication is synchronous and retains the 2,000 ms production deadline. Access, replay and digest
rules apply to each attempt. The aggregate work refusal and CPU isolation described here remain
**requirements**. The current command path alone cannot establish either. Check the
[HTTP case](../../test/semantic/definition-publication-work.test.ts) against a valid release over budget.

1. Validate [input ownership and digest domains](#owned-input-two-digests-fresh-command).
2. Check the [pattern and construction limits](docs/publication-work.md) and
   [resource and ingress bounds](docs/publication-resources.md).
3. Review [native schedules and costs](docs/publication-schedules.md) and
   [worker heap measurement](definition-publication-heap-contract.md).
4. Apply [storage bounds](docs/cost-definitions.md#definition-publish) and [Definitions validity](../../../../packages/definitions/docs/authoring.md#choose-a-value-form).

## Existing authority and unchanged outcomes

The actual tree has `iriCompositionProof` before recheck and unconditional `patterns(value, .../value)` after
canonical expected-schema equality. Keep both, every hostile/fixed regression, all catalogue/schema/release bytes,
ordinary/exact quantity variants, historical pins and the checker limits unchanged. `Compile(schema)` already
runs once at module initialization. Call-local distinct-pattern deduplication already exists.

A valid cold release returns 201 and its release digest. Native GET returns exactly that body and immutable
ETag. Exact same-key/body replay returns the original 201 and component, with no new receipt/event/position.
A new key for an existing digest returns 200 through the existing command path: one new receipt, outbox event
and write basis, no second release row. Changed body with a reused key remains `idempotency_conflict` 422.
Current revoked/denied Access returns 403 before receipt disclosure, even for a successful old key.

The required own-work refusal is HTTP 422, code `definition_work_exceeded`, `retryable: false`,
`effect_status: not_applied`, errors exactly `[{pointer: '/release', code: 'out_of_range'}]`, no Retry-After.
It has zero new publication, activation, revision, receipt, outbox, write-basis or partition-position effect.
Ordinary malformed release remains `invalid_request` 400; own-work refusal is distinct from idempotency conflict.
Overload/waiting and original-deadline expiry retain their existing typed retryable 503 outcomes.
`definition_work_exceeded` is still absent from the production Problem catalogue.

Collection-limit errors precede size, canonical-JSON rejection precedes schema, and existing pointer escaping,
first-code deduplication, lexical ordering and 64-error cap remain. No arbitrary input-depth cap is added.
Pattern unknown/refusal/exhaustion never becomes safe. New work admission must not silently change these errors.

## Owned input, two digests, fresh command

Owned serialized input must be established before any mutable-body await and before BOTH digest domains.
Release identity remains SHA-256 of JCS(release). Receipt identity remains
`requestDigest('definitions.publish', actor, {params: {}, body: {release}})`; its outer canonical envelope includes
operation, client_id and requested_by. They cannot be substituted for each other or replaced by a wire hash.
Whitespace and equivalent JSON escapes must replay as the same value within the wire limit. Native JCS rejects
non-finite numbers and malformed Unicode. Direct internal callers must cross the same owned serialization
boundary; getters, cycles, holes, toJSON and partially frozen caller graphs cannot become authority through an
object-identity cache. No arbitrary Proxy inspection is claimed inert. JCS is not an ownership guard.
No caller reference becomes retained authority.

Finish all expensive guard, proof, schema, graph, canonicalization and hashing work before `runCommand`.
Hold no Global/Source gate, command transaction or checked-out command connection during it. The job receives no
Actor, Access, authoritative T, SQL client or permission result. Prepared data conveys no permission.
Only the [bounded digest context](docs/publication-resources.md#digest-context-and-whole-process-memory) accompanies owned body bytes.
`runCommand` mints native time BEFORE per-attempt `authorization.prepare`, then takes the gate/transaction,
authorizes at T and only then reads the receipt. Each contention retry refreshes T and Access under the SAME
original deadline. Preparation held longer than the 1,000 ms evidence TTL must finish before this fresh sequence.

Publication requires no body cache. Each request parses its own owned bytes once and computes both canonical
digest domains. An indexed published-digest existence probe in this actual database/pool can establish current
published authority. A composed body, other-pool entry or caller-supplied digest cannot. The present
`readRelease(pool,digest,{composed:false})` is the available runtime-read boundary: it verifies DB existence
even on a cache hit, validates/digest-checks a cold body and freezes it. It is not a new publication API.
Cold stored bodies must still undergo bounded verification before runtime use. Restart/eviction must not
reintroduce unbounded synchronous work. Runtime-read cache residency is separate from publication admission.

## Error precedence and acceptance

Cheap bounded checks retain existing 400 precedence: collection limits, canonical size/JSON and schema shape.
Then analyze distinct sources in sorted order. A defect reached before budget exhaustion retains its existing
diagnostic; the first reservation exceeding A_max returns 422 `definition_work_exceeded`. Preserve first code per
pointer, lexical error order and 64 cap for defects actually reached. Unsafe/unknown never becomes safe.
A late unsafe pattern must never be reinterpreted as safe. The bounded prefix decides a mixed malformed
and over-budget case. [Definitions](../../../../packages/definitions/docs/authoring.md) owns validity.
Distinguish 4 MiB of canonical release from 4,259,840 raw transport bytes and charge context separately.
The execution requirements are detailed in [construction](docs/publication-work.md) and
[resource limits](docs/publication-resources.md).
Still REQUIRED before execution: actual bounded ingress producer and raw/parse-once binding; aggregate in-analysis
checkpoint enforcement; deterministic own-loop counter evidence; real all-pools history capture; idle-host native
A=A_max/max-body margin; H0/c/transient allocation evidence; CPU barrier, cancellation, physical exit, readiness and
shutdown observations. No missing port is replaced by a success-shaped helper, guessed resource DTO or authority
receipt. A valid body over the work limit must fail without writes. Check the actual HTTP status and effect
fingerprints, including partition position. Row counts alone can miss a changed partition.
