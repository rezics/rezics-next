# Canonical identity boundary

[Kernel Semantic](../README.md)

Distinguish the original Subject from the current canonical representative. [Native publication](../identity-epoch-contract.md) owns the mapping and reader protocol.

The population counter and its partial index own live canonical announcements. An uncovered change
marks its home pending in the same transaction. The worker reads up to 32 pending keys, releases the
scan connection and runs at most four independent home commands at once. It checks again immediately
after a nonempty page, after 100 ms when idle and after 250 ms on failure. Its in-memory cursor only
orders attempts. A failed command or a change behind the cursor stays in the index until a successful
announcement. Replicas recheck the current counter under the same home lock.

Restart also covers announced generations awaiting acknowledgement. Only this recovery path emits a
continuation for another page. A mutation has no second canonical workflow. Content still receives a
committed generation and resumes a nonempty Rating rebuild. An empty receiver can close only the
exact generation with its own zero-key witness. [Ordered Book births](../canonical-birth-coverage.ts)
can obtain that [Rating certificate](../../rating/cost-realm-order.md#scored-canonical-call-and-update-protocol)
inside the original after all generation changes. The generation increment must account for exactly
the Subject, self mapping and labels after the empty installation seed or a fully delivered generation.
Only an atomic certificate and both watermarks remove this work from the pending index. This leaves
the author's events intact. Delivered notices describe independent service commands.

Subject IDs are permanent and never reused. Global subject:create creates revision 1 with its self mapping in the source transaction; import also needs batch authority. Creation is independent of Search, and compact facts do not create another revision target. subject:merge asserts duplicate identity only, with the optional atomic [reviewed Person evidence](identity-callers.md#reviewed-person-identity-precondition) precondition. Editions, translations and formats remain distinct subjects linked by relations. Durable completion requires mapping and both fixed participants.

The native creation command serializes at the target home before its writer snapshot. The birth predicate
verifies the same-transaction Subject, revision, self mapping, gate and original. A proved birth advances the
native home version without rotating the shared structural history. Unproved groups and topology changes
still advance structural history. Strict Search and Subject coverage compare the full basis, which binds
birth revisions, structural history and restore lineage. A fresh ranked Search may accept an intervening
proved birth and returns the later full basis for its cursor.

The pure kernel-identity-core leaf owns mapping DTOs, bounded evidence classification and immutable merge/unmerge/repoint transforms. Its public entry is identity-core/index.ts: no SQL, runtime, command, Access, environment, clock, randomness or crypto. It indexes acquired evidence once and performs O(N) time/space for at most 100 originals; its four states and reasons are unchanged, and pending never implies self.

Semantic's registered contract/core/application/adapter layers keep inward use cases over owned ports. Contracts hold
identity vocabulary, item facts, subject values and ports for Library, Search, Rating, Content, hashing, routing and fact
storage. Core derives coordination receipts and item projections. Application installs the domain; native adapters bind
effects. Compatibility callers retain named exports, opaque proofs and WeakMaps. `identity-core/rating-review-bounds.ts`
is the literal-only keys 2 / locators 2 / 16,384-byte bound. Native mapping, Rating review, basis and published identity
digests use `identity-adapters/read.ts`, outside the store/binding graph. The [rating currentness
contract](../identity-rating-currentness.md) owns reviewed operands and same-home COMMIT admission; [Rating
ports](../../rating/vote-readback.md) own counted orchestration and native composition.

Access agent identity maintenance consumes an Access-owned native capability. Its producer,
`adapters/agent-identity-maintenance.ts`, is bound by `composition/access.ts`, including native preload. Semantic owns
accepted-binding and retained-reference SQL and exact work declarations in `adapters/agent-identity-maintenance-work.ts`.
The producer invokes existing terminal fencing/drain/release, binding, native receipt, publication and Source-frame
operations with the original Pool, authority, deadline and work vector. It creates no identity registry or startup
writer. Access keeps original Source, technical receiver and reversal settlement custody. Declarations are evaluated
at use; Source admission multiplicity is pure `contract/identity-source-schedule.ts`. The shared store error is in
`contract/identity-errors.ts`. Confirm forwarding and reset at the capability boundary, then exercise
the native producer and its Source, Core and owner limits together.

`contract/index.ts` owns the parametric scope reader and exact scope observation/host contracts.
`adapters/index.ts` exports `NativeScopeReader` and `createSubjectScopeEvidence`. The latter retains the original
reference/state point plans, Subject read eligibility and native snapshot anchors; a redirected original never
substitutes its target. Content composes this independent evidence with its own current carrier disclosure.
Publication is no ownership or authority proof. Borrowed snapshot/point capabilities preserve the existing caller
root and Source bounds; Semantic neither enumerates a Content population nor opens a second ledger.

The identity coordinator receives Search currentness and Library custody as `IdentityEpochParticipantPorts` and dispatches producers through the composed application. The process composition root (`composition/semantic.ts`) binds the real Library, Search, Rating and Content implementations, hashing and routing, and injects them through `createKernelWorkModules` and `createSemanticWorkModule`. Subject, summaries and bulk HTTP resolve Content lifecycle through `adapters/ports.ts` and the composed registry; they do not value-import `adapters/content-lifecycle.ts`, so native cover-reference stays out of that inward value graph. `composeSemanticAdapters` binds the native cover adapter even when identity participants are absent. Ordinary createKernel/server/worker uses those native adapters; a fake-port application loads without them. Native authority and opaque proof contracts retain their owners.
Identity Rating repair values stay on `identity-rating-repair-producer.ts` and mapping-read `identity-adapters/read.ts`; the Semantic barrel type-exports them only. Source custody/maintenance import Library `collection-native-work.ts`. Composition binds Kind raw input and Rating installation. HTTP takes `DefinitionImportRoutes` from the Semantic barrel. The producer takes `requireAccessDeadline` from Access `authenticate.ts`.

Composed native identity produce owns one worker pool: coordination is installed at registration, HTTP uses the process default bound at composition, and relays share that pool at concurrency 1 when the pool is max-one so commands are not queued behind a spare-slot rule. Max-one relays skip a tick while the only connection is checked out or has waiters, so they consume the existing command lease instead of competing for a second checkout. The terminal-closure growth fixture binds `SET LOCAL ROLE` on acquire after BEGIN only, preserves pg callback/Query overloads so Pool.query still releases the lease, and uses leakproof `semantic.terminal_test_home()` for indexable `partition_no` equality or closed `route` range RLS. Nested functions and partition activation keep authorization without sequential scans. Preparing jobs own the prepare reservation; pending jobs own the pending reservation.

`createIdentityAdapterApplication` closes store, readers, admission, reviewed Person and Rating participant over one capability set, including nested and resume paths. Composition installs one default via `resolveIdentityAdapterRuntime`; a later application does not redirect an earlier one. Mapping reads no longer value-import `semantic/read.ts`; admission no longer value-imports the store or reviewed Person; reviewed Person no longer value-imports slots, candidates or imported-route; binding no longer value-imports Access agent-verification. `IdentityEpochStoreError` is the single runtime class in `contract/identity-errors.ts`; `identity-terminal-closure-errors.ts` and the store re-export it. The composition root supplies `withReadTransaction`, command execution, slot facts, Rating review errors and Access Agent source/technical/reversal ports. Access `classifyUnavailability` is adapted to a boolean there so identity adapters do not import Access unavailable reasons. Callers keep `identityEpochStore()`, `readIdentityMappings`, `guardReviewedPersonIdentity` and `createIdentityRatingCommitParticipant()`. Acceptance is one two-application causal case: construct A then B, exercise retained A's store/read/admission after B with interleaved nested/deferred work, then nested reviewed-Person and Rating participant, using distinct read/command/account/Rating witnesses.

`identity-adapters/index.ts` does not re-export `authorizeIdentityAdmission`; callers use the binding's declared public entry or the composed store, keeping admission ownership with the binding and avoiding a value-import cycle.

Mapping pages use one request deadline for all source and control reads. Callers that own a shared physical pool may opt into batching multiple source homes. Each of the two independent repeatable-read snapshots then reads the exact source, owner and control keys for the entire page. Home-isolated reads release each transaction before reading the next home.

Adapters own independent repeatable-read collection, route/home selection, support jobs, SQL, authorization, prearm, native receipt hashing, binding proofs, admission and publication. Library keeps originals and source fences, Search keeps membership/currentness, Rating keeps visibility witnesses and hashing, and Content keeps lifecycle writes. Mapping/store/publication/admission and three-scale growth remain owner acceptance. No wildcard custody export, second Library resolver, permission cache or new protocol is introduced.

Public entries: `semantic/contract/index.ts` (values and ports), `semantic/core/index.ts` (next-step and item projection), `semantic/application/index.ts` (`createSemanticDomain`), `semantic/identity-core/index.ts` (mapping and rating-review classifier), `semantic/identity-core/rating-review-bounds.ts` (literal rating-review limits), `semantic/adapters/native-domain.ts` and `adapters/index.ts` (hashing, routing, fact store, Rating review, Content lifecycle, domain registry), `semantic/identity-adapter-port.ts` and `identity-adapter-runtime.ts` (native identity construction), `semantic/agents.ts` (Account/agent mapping for Access public reads and native ports), `semantic/public-subject-facts.ts` (visible type/label and page-state reads), `semantic/character-public-reading-documents.ts` (Character exact document properties and preview bounds for Presentation), `semantic/access-capabilities.ts` (mapping re-export only), plus original recovery, read snapshots, Source custody, Source maintenance and the existing identity-adapters mapping-read, store and binding entries. Ports on `SemanticDomainPorts`: `identityEpoch`, `libraryCustody`, `searchCurrentness`, `ratingReview`, `contentLifecycle`, `hashing`, `routing`, `facts`. Observed counters: item facts 512; rating-review keys 2, control locators 2, operand 16,384 bytes; identity page 100 originals; epoch segment 100 pages, frontier 8 keys / 2,048 bytes, 100 rows per step. Cost derivations stay in the existing identity-epoch and item growth contracts. Check fake-port domain load plus ordinary native composition of one identity epoch through the composed participants.

## Identity references

`readSubjectReference(pool: Pool, id: string, authorize: (client: PoolClient) => Promise<boolean>, requestDeadline?: number): Promise<{ id: string; component: SubjectComponent } | null>`
returns only a visible, authorized source identity and its partition anchor. The mandatory callback runs on the same
repeatable-read, read-only client as the identity and partition reads. Callers close over their actual Access check
and native command acceptance time when present. Missing, invalid, hidden, taken-down and denied sources return null;
deadline and unavailable failures propagate. An authorized visible redirect throws `SubjectRedirectError` without
following its target. Each survivor needs a separately anchored current authorization check, including after revocation.
The component is an observation of source identity, not authorization evidence or a display-freshness promise.
An optional absolute `requestDeadline` is forwarded to the existing read transaction and narrowed by any inherited
snapshot deadline; omission retains the transaction executor's current default.

This boundary does not prepare types or read display metadata. Fresh profile writers use `readItemTypes` independently.
Full subject display readers retain their existing projection freshness and deadline behavior.
The HTTP display reader prepares current subject and statement-audience authorization after the freshness wait,
before checking out the display snapshot. Waiting does not consume short-lived permission evidence or extend its TTL;
authorization still checks the current native snapshot within the original request deadline.

A full Subject display requires the links projection to cover the admitted source partition anchor, including
disclosure and retraction changes. An anonymous Global Book can supply its one current birth keyword from the
native authored envelope under the bounds below. The existing bounded wait keeps its request deadline and admission yield.
If that proof remains unfinished, the read returns retryable HTTP 503 `semantic_not_ready` with `Retry-After: 1`.
A successful response admits its bounded relation preview from a caught-up projection or that exact birth witness.
For an anonymous Global Detail at the unedited original, the holder's outgoing links can already be current
while the partition checkpoint lags. Prove the complete bounded interval on the display snapshot. In addition
to neutral events, allow another Subject's validated creation with one ordinary relation event followed by its
Page dependencies only when the displayed Subject is neither the source nor any target. Two Books can share
one keyword. Recheck disclosure, pending merges and current reference labels. An edit, missing position,
ambiguous change or overlap still requires the usual proof. This result cannot cover a supplied session,
advance a consumer or authorize a standalone relation page.
Missing, concealed and denied
subjects are resolved before the projection wait. Standalone relation and inverse windows expose eventual freshness explicitly.
When an authorized full read finds a checkpoint behind, it can flag its pending causal homes and Subject home in
one bounded statement. The unlogged buffer holds only partition numbers and two-second expirations, with one row
per topology home. The native links relay discards expired hints and alternates one hinted batch with oldest-first
work while both queues have work. Hints affect scheduling only. The normal event validation, checkpoint advancement,
freshness checks and final authorization still determine the response.
A failed hint write can be retried within the original wait. An ordinary relay yields at a committed batch boundary
when a hint arrives, then resumes from its checkpoint. When a hinted batch spans several scans, other live hints
keep their place ahead of a second batch for that home.

Semantic keeps its logical snapshot registry and child deadline narrowing; the shared Kernel bounded read-only lifetime
owns physical checkout, guarded SQL, transaction cleanup and uncertain-connection discard.
