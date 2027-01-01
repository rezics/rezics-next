# Definition catalogues and Type lookup

[Kernel Semantic](../README.md)

Start with [publication admission](../definition-publication-contract.md) and the [native catalogue](../definition-catalogue-native-contract.md). A release and an active selection have independent identities.

`contract/released-definitions.ts` and `adapters/released-definitions.ts` expose the existing digest-validated producer;
Copy retained pins keep `composed: false` and the original native source. `adapters/copy-list-context.ts` supplies the
bounded identity/summary/list-fact/active-release producers to Library composition, preserving raw duplicates,
fences and disclosure.

The seeded Global Context ID lives in the literal-only `context-literals.ts` leaf. Ordinary History composition binds the typed Semantic record-source-set producer before installing History; importing the Semantic producer has no registration side effect.

Definition reads and composed-extension caches share `definition-release-read.ts`; publication and native type-index
staging stay outside that read closure. Shared definition and Subject errors live in contract leaves; redirect lookup uses `subject-redirect.ts`. Native
identity reads, Subject birth and commit callbacks use their defining leaves instead of the identity-store barrel.
Related identity/label reads use `related-subject-read.ts`, preserving fresh per-call reads and the 256-ID bound.
Compatibility entries re-export the same functions and error classes. Reduction adapters depend on the pure Bounds
contract, which owns their existing work vectors.

## Definition publication preparation

Cold publication needs a command-owned, freshly authorized receipt probe before current Definitions validation; keep preparation outside the command transaction and reauthorize on the eventual write.

The production request deadline remains 2,000 ms. The current release schema is
compiled once at module initialization, and validation already deduplicates pattern
proofs within a call. Recompiling the schema per publication is not the correction.
Synchronous CPU preparation before command entry consumes that deadline and can
stall unrelated requests even when there is no open transaction. Keep the bounded IRI proof, unconditional
pattern walks and whole-current-catalogue regression in the [publication contract](../definition-publication-contract.md).

### Owned input and digest domains

Before either digest is computed, publication must perform bounded owned JSON
traversal, then compute the whole canonical release digest and the request-envelope
digest in their distinct domains. Neither digest substitutes for the other. Preserve
collection, byte, and error precedence. Keep the actual immutable body bound to the
bytes through asynchronous preparation, hashing, and writing. This applies to
parsed HTTP input and direct callers: caller ownership, a caller freeze, and
schema-valid shape do not prove immutable binding. Do not publish a sanitized or
mutated graph after hashing different bytes.

### Validation and published-body reuse

The [Definitions policy](../../../../../packages/definitions/docs/authoring.md#choose-a-value-form)
still applies to every schema and pattern. Exact finite module-owned fixed-pattern
proofs are reusable only after actual proof by that same current checker and policy,
keyed by exact source, flags, and checker/policy identity. Unknown, failed, over-budget,
and changed-policy entries provide no safety. There is no fixed-template trust clause,
checker replacement, time-dependent verdict, or arbitrary untrusted global proof
cache.

An actually validated immutable published body may be reused only for the same
database/pool and canonical digest. The existing
`readRelease(pool, digest, { composed: false })` is the current authority: it checks
that the published row still exists even on a process-cache hit. A composed release,
cross-pool entry, or cache-only digest equality is not published proof. Before any
runtime adoption, a native specification must close finite entry and byte limits,
eviction and lifetime, and cold validation. This uses the existing validated-body
read authority; it does not add a second publication-body cache or cache-only
authority.

### Preparation, command, and native boundary

Heavy preparation happens before fresh native command authorization and outside a
held Global gate, Source gate, or command transaction. Every attempt, including
receipt replay, rechecks current Auth and Access at native authoritative T before
receipt disclosure. Preserve replay 201, a new key for an existing digest 200,
authorized idempotency conflict 422, current denial, and one effect. Prepared data
is never permission. A contention retry prepares native authority afresh under the
original request deadline and evidence TTL; it does not renew the deadline or reuse
authorization from before preparation.

The cold HTTP acceptance child streams bounded phase tags for handler entry and return, response-body
consumption, `kernel.stop(true)`, pool closure and historical-graph closure. Keep the existing orderly cleanup sequence
and the 2,000 ms production deadline; repair only the owner of the first phase that fails to settle.

The indivisible cold checker must leave the request event loop so unrelated requests
can progress. A Bun thread running the same bounded checker is a candidate, not a
delivered or frozen Core port. Before implementation, shared owners must specify and
prove admission and finite active-plus-retired slots and bytes, startup, reuse,
reclaim, cancellation, shutdown, saturation, and late-result disposal. Worker
termination, `unref`, or `Promise.race` alone does not prove physical cleanup. Do not
add a durable queue, DBOS launch, service, execution engine, hidden CPU queue, or
unapproved numerical cap. Keep the production deadline at 2,000 ms: thread progress
does not prove every maximum-size cold release can publish within it, or that physical
thread and heap cleanup are bounded. Parent clone and hash costs count too.

Native acceptance is still required for current-bundle and hostile-pattern behavior;
owned mutation and digest binding; cross-pool cache rejection and eviction; current
replay denial; unrelated-request progress; deadline and late work with no commit; and
active-plus-retired resource bounds. These are not delivered tests or runtime claims.

## Immutable native definition catalogues

The mounted Definitions API accepts bounded addressed artifacts at
`POST /v1/definitions/catalogue/artifacts` (`{kind,artifact}`), retaining original
canonical package bytes and computing the address itself. Supported kinds are
`root`, `node`, `release` and `declaration`. There are no external URI resolvers.
Release admission uses the original validator, construction policy and exact native
historical exemption; a new catalogue cannot bypass small Release publication caps.
Kind/1 construction supports **exact-type only**, including for ineligible Kinds.
The package's original parser rejects unsupported versions, fields and generic filters.

`POST /v1/definitions/catalogues` takes `{pin}` and commits immutable build input.
The ordinary semantic Work module registers the build in the existing DBOS maintenance
queue. Each native continuation locks that root's progress, validates one bounded
artifact and retains its DFS stack/member cursor and counters in the same Global
command. `POST /v1/definitions/catalogues/:root:step` provides an authorized finite
continuation through the same body. `GET .../:root/build` exposes retained state,
phase, counters, missing address and refusal diagnostic. Missing input is incomplete;
uploading the exact bytes resumes it. Corrupt closure is refused. Every node digest,
child range and repeated subtree is checked, followed by original Release validation,
complete shared identity comparison and exact condition/presentation/profile closure.
A savepoint rolls back an invalid step's derived rows before retaining refusal.
Crash/replay either commits the whole step or none of it. No partial indexes are read.

All publication/continuation operations require the existing `definitions:publish`
action and publication gate on Global. Activation requires `definitions:activate`
there, with fresh native command authorization before receipt lookup. Existing
sealed request replay/conflict rules apply. `POST .../:root:activate` takes
`{expected_head}` and changes the single Global catalogue head only for a complete
root. The CAS and `com.rezics.definitions.catalogue.activated.v1` invalidation commit
together. Building another root leaves the old head usable; old immutable pins remain
readable after activation. The bounded Release1 publication, activation, historical
read and construction paths retain their own original head and meaning. Kind resolution
uses the canonical catalogue; immutable historical releases and their digests remain readable.
Native head, Kind and build-status reads require the stored canonical build pin; a superseded pin remains
historical evidence and is unavailable until the coordinated catalogue rebuild, never relabelled in a response.

`createNativeDefinitionCatalogue({pool,access})` is the actual mounted request reader.
It imports the native Actor and Access accounting port. Native Access preparation,
current authoritative time, final Global Definitions permission and metadata SQL share
the caller's ledger and deadline. The HTTP adapter uses the existing native ledger
implementation; it adds no permission or native Source evidence. `GET
/v1/definitions/catalogue` returns null only when no catalogue is active. Missing or
unfinished pinned indexes are typed unavailable, not an empty catalogue.

`POST .../:root/kinds:resolve` accepts 1–100 unique exact IDs, independently of page
membership. `GET .../:root/kinds` accepts `query`, `language`, `limit` and `cursor`.
Metadata search is a literal, case-sensitive **label prefix in the exact requested
language**, default English and empty prefix; it does not expand subtypes or search
subjects. No language fallback is inferred. Sort is exact UTF-16 label order, then
exact stable Kind ID order. Build-time DFS ordinals preserve the package's exact ID
comparison without putting unbounded IDs into B-tree sort keys. Language/ID equality
uses bounded SHA-256 keys with original identities retained and verified. Language
label sort keys fit the original declaration label bound. Cursors use the host's
existing signed cursor implementation and bind immutable root/spec/reduction,
operation, query, language and actual sort; the payload is a bounded ordinal, never
an unsigned caller key. Keyset boundaries have their own indexed lookup. A key-only
lookahead establishes continuation; a short byte-limited response does not imply EOF.

Original identifiers and directory keys use UTF-8 byte storage; member/declaration
bodies use PostgreSQL `json`. This preserves every admitted JSON string, including
escaped null characters that PostgreSQL `text`/`jsonb` cannot represent. Hash keys
and UTF-16 sort keys do not normalize those identities. Refusal diagnostics sanitize
null characters and truncate by code point within the declared status byte budget.

`GET .../:root/candidates?exact_type_id=...` plans only auto-eligible exact-Type
candidates, precedence descending and exact stable Kind ID ascending. Two disjoint
indexed ranges handle the same-precedence tail and remaining lower precedence without
scanning old pages. The Type ID comparison is exact. The vocabulary Release pins
meaning, not every item's Release. Candidate lists are not subject admission, voting,
currentness, Source readiness or permission. Automatic consumer enrollment/cuts and
Source adoption remain separate work; this publisher supplies no provisional ACK port.
Existing ordinary subject creation continues to use its original Release admission.

### Catalogue build and activation cost

- Touches: one Global root/progress point, one addressed artifact, a retained DFS stack or member cursor, root-keyed identities/metadata and the native command/outbox.
- Bound: a node is at most 256 entries/256 KiB; one continuation inserts at most 256 tasks. A Release is at most 4 MiB with original member caps; a continuation indexes at most 64 members (128 identity/member writes). A declaration is at most 64 KiB and indexes at most 64 labels. Statement/key/row counts are bounded by these plans plus fixed progress/command overhead. Only a single bounded Release is re-decoded on its successive member pages. Total build work follows the finite population, with no total Type, Kind, shard or node ceiling. Activation touches fixed Global build/head points and one event, with no catalogue enumeration.
- Growth check: the authored `definition-catalogue-publication.test.ts` uses three genuinely compiled 384-Type shards and ordinary default createKernel APIs. For 200,000 Kinds plus 196 Release members and count-bound nodes, there are 783 leaves, four parents and one directory root (788 nodes). Each Kind needs one declaration continuation for an ordinary label set; each 1,024-Type shard needs 16 Type-member continuations plus its property/profile pages. Thus build commands are O(nodes + Kinds + member rows/64 + label rows/64), with storage O(population + labels + member semantics). This conservative one-artifact-per-step implementation trades throughput for fixed request work; 200,000 is a design workload, not a configured maximum or an executed benchmark.

### Exact and paged metadata cost

- Touches: fixed Global native Access/time points, one root readiness point, at most 100 exact keys or 101 indexed metadata keys, a continuation boundary and admitted body points in one repeatable-read snapshot.
- Bound: O(K log N) application keys and indexed rows. Label pages select a bounded range before same-partition body-size joins. Candidate pages use exact-Type postings; neither GET traverses directories, history or complete release registries. Size projections precede body transfer. Total serialized response is at most 1 MiB; excess exact output or a single oversized record is explicitly unavailable, never silently omitted. Byte-limited pages retain a signed continuation. Original engine visibility work is not custom-metered.
- Growth check: the same authored journey covers noninitial exact Kind lookup, signed metadata/candidate continuation, denied writes, stale CAS, incomplete/corrupt closure, original historical Release meaning and immutable old pins. Measure physical growth and verify installed Search and Subject consumers separately.

The read plans are in [definition-catalogue.ts](../definition-catalogue.ts): exact IDs
use the Kind primary key; label keysets use the label primary key and
`definition_catalogue_label_boundary`; candidate tails use
`definition_catalogue_candidates`. The [Semantic baseline](../../../db/semantic/migrations/20261225185304_semantic_baseline.sql)
declares those partition/root-leading indexes. Build continuations in
[definition-catalogue-publication.ts](../definition-catalogue-publication.ts) use the
retained DFS link and `definition_catalogue_pending`, never a complete-directory scan.

## Current Type directory

`GET /v1/definitionTypes` accepts a literal case-sensitive label-prefix `query`, or
an exact `typeId`, `locale` (default `en`), `limit` (1–20, default 20), and `cursor`.
It returns `{types,next}`. Each Type identifies `typeId`, `releaseDigest`, the selected
`label`/`language`, direct `parents`, and `description`/`descriptionLanguage` (null
when absent). Ordering is exact JavaScript label order followed by exact Type ID.
`GET /v1/definitionTypes/{typeId}` returns that summary, the immutable released
`definition`, and its effective `properties` dictionary, including value schemas,
facets and presentation hints. Only IDs in `definition.properties` are primary fields.
The dictionary also includes each direct qualifier definition, so an editor can validate
its value and target on the same release. Unknown exact Types return the ordinary 404.
Both operations use the same Global resource, Definitions read action and eligibility
as `definitions.read_active`; each read checks authority and metadata in one RR snapshot.
Feed/discovery Kind choices continue using Search's existing directory.

Materialize the eight reader locales (`en`, `de`, `es`, `fr`, `ja`, `ko`,
`zh-Hans`, `zh-Hant`), applying the existing `pickText` fallback independently to
labels and descriptions; other reader locales are invalid requests, while released
label languages remain unrestricted. Adding a reader locale requires rebuilding
this derived index. The active immutable native catalogue supplies its entire Release
set. Before a native catalogue is active, the original Release1 head supplies the
bounded directory. If a Type occurs in several member Releases, identical shared
Type/property identities retain their meaning and the smallest Release digest is
its deterministic descriptor pin. The original whole-release APIs, release head,
activation history and stored pins keep their existing semantics.

A signed, 15-minute cursor binds operation, prefix/exact ID, locale, page size and
catalogue source/head. Changed query bindings and tampering return `invalid_cursor`;
a replaced/retired head or expired cursor returns `stale_cursor`, never a mixed page.
Directory data and the head are read in the same snapshot. Empty prefix pages use the
same index as searches; exact ID search and descriptors use digest-keyed points.

The derived index has immutable catalogue-leading entries and fixed-width radix
edges with ordinary PostgreSQL B-tree indexes. A three-byte, terminated UTF-16
encoding preserves literal label and ID ordering, including nulls, prefix IDs and
IDs exceeding PostgreSQL's B-tree tuple limit. Hash-only ordering would change ties;
indexing entire IDs would reject originally admitted Releases. Each parent/edge key
is bounded (128-byte edge), and the unique node key rejects hash collisions rather
than silently combining paths. No complete-registry scan or sort is used by reads.

The existing authorized native build has a final directory phase, seeking at most
65 Type member rows and committing at most 64 entries, their locale paths and its
checkpoint together. Interrupted steps replay from that checkpoint. Its ordinary
Work continuation and authorized `:step` run the same phase; activation waits for
completion. A ready catalogue from before this migration is resumed by the existing
publish-authorized `POST /v1/definitions/catalogues` and `:step` operations. Its Kind
indexes remain readable throughout. Original Release1 activation/bootstrap installs
its single capped Release's directory in the same transaction as the head. Existing
Release1 heads can be prepared by authorized reactivation. Until preparation finishes,
directory operations return `semantic_not_ready`, never half-installed entries.
Historical oversized exemptions remain readable/activatable; they do not bypass
new directory admission. Building or retiring another root never rewrites the
current or historical roots' directory entries.

### Type directory read and lifecycle cost

- Anchors: Global authority, one native head (or one backward Release1 head probe),
  one completion point, catalogue/locale parent-edge ranges and Type/property points.
- Let `q = limit + 1 ≤ 21`, `B = 4,194,304`, and
  `L = ceil(3 × (B + 512 + 2) / 128) = 98,317`. A label has at most 256 code points
  (512 UTF-16 units); any original Type ID fits in the capped canonical Release.
  This deliberately conservative depth covers the full admitted identifier domain.
  A successor traversal visits at most `V = (q + 2)(L + 1)` edges: output paths,
  the previous boundary path and the prefix boundary. It makes at most `2V + 1`
  indexed seeks, each examining at most `q` candidate edges, with no catalogue-wide
  filtering or sort. Ordinary short label/ID tuples occupy one edge, so a page
  uses one range seek. Body fill uses at most 20 entry points; the cursor adds one.
  A frame reads one entry and at most 104 primary property IDs. An exact descriptor
  additionally resolves each distinct direct qualifier once in a second key batch on
  the same immutable Release. The two batches together have at most 4,096 properties
  from one bounded Release, independent of total Releases, Types and history. Transferred bodies are at most `(21 + 64)B`
  for these conservative composed bounds; summaries contain no property bodies.
- Native directory continuation: one progress lock, one 65-row member range,
  at most 64 entry upserts and `64 × 8 × L` edge insert attempts, one checkpoint.
  Body decoding is at most `65B`; edge batches are bounded per Type. Total work
  follows the finite catalogue population. A Release1 activation adds at most
  1,024 entry upserts, `1,024 × 8 × L` edge insert attempts, 4,096 property points
  and one completion write, all from one bounded Release. Shared edges use conflict
  insertion; no head switch or retirement enumerates catalogue entries. Native
  publisher status counters retain their original member/Kind meaning; these
  derived directory writes are accounted by this static bound, not runtime funding.
- Growth check: `definition-type-directory.test.ts` exercises mounted pages across
  two and three Releases, noninitial exact descriptors, locale fallback, literal
  ties, large IDs, interrupted preparation, stale/tampered cursors, immutable
  Release1 reads, and the actual bounded edge range plans at both catalogue sizes.
