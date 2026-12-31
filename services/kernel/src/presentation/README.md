# Presentation templates and profiles

Presentation resolves a published profile, plans the page and executes reads through their native
owners. A configured template grants no access to a Subject, collection, document or Zone.

- [Admit and execute a page](docs/execution.md) with the current profile, credentials and read budget.
- [Inspect or preview a draft](docs/curation.md) and check what activation and deletion retain.
- [Continue a Subject section](docs/subjects.md), including related works, franchises and document bodies.
- [Configure catalogue lists or Collection members](docs/lists.md) with independent node cursors.

The [cost table](#cost) covers profile storage, HTTP disclosure and representative page reads.

## Platform profile

[`platformProfile`](setup.ts) loads the [bundled profile](../../../../packages/composition/profiles/platform.json).
Use that JSON for exact templates, nodes, limits and localized labels. `setupPresentation` bootstraps
it after Semantic setup. If an active head already exists, setup reads the pointer once and preserves it.

The generic profile defines Overview, Relations, Discussion, Lists and Details. Its Overview includes
the Subject header and actions, summary, outgoing and grouped relations, discussion, collections and
sources. Base templates for `schema:CreativeWork` and `schema:CreativeWorkSeries` specialize those
views. Type templates include Person, Organization, Recipe, Concept, Character, software applications
and releases. Game releases use [`wd:Q20631656`](../../../../packages/definitions/docs/software.md).

| Selected Overview    | Examples of shipped list bounds                                                                       |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| Creative Work        | 12 editions and 12 related works                                                                      |
| Creative Work Series | 12 works via `wdt:P179` and 12 parts via `schema:isPartOf`                                            |
| Person               | 11 each for `schema:author`, `schema:illustrator`, `schema:director`, `schema:musicBy` and `wdt:P725` |
| Organization         | 12 each for `schema:publisher`, `schema:productionCompany` and `wdt:P178`                             |
| Concept or Character | 24 via `schema:genre` or `schema:character`, respectively                                             |

Route `/` defines a level-one heading, the host-filled `personal` slot and four `TypeList` sections.
Each section requests up to 12 results. Books, Films and series, and Recipes use `collections` order.
The Visual novels section uses `name` order and the saved `visual-novel/all` filter.
Home plans four Search reads and no Subject read, using 48 of the 128 output slots. The host supplies
signed-in personal content independently.

[Platform profile checks](../../test/presentation/platform-profile.test.ts) cover a default page
for every bundled type, admission of each shipped list and one-time activation.

Each shipped `TypeList` lowers its concrete selectors into the same closed
public filter grammar used by Search. Profile admission checks those selectors
against the effective release; an unknown Type remains an invalid profile and
is never converted into an empty catalogue read. The Home's four selectors are
`schema:Book`, `schema:TVSeries` plus `schema:Movie`, `schema:VideoGame` with the reviewed visual
novel genre, and `schema:Recipe`. The visual novel selector stays scoped if the reviewed binding is
missing. It never requests all games.

## Release scope and evidence

The shared renderer consumes released definitions and the closed composition format.
A valid configuration alone cannot establish native or browser behavior for each type.
Use [the Zones contract](../../../../docs/capabilities/zones/README.md) for common Zone execution.

Profile commands retain their invocation digest, detached plain-data body and original callback or authorization capability. Validation, hashing and storage use the same captured body. Authority is checked fresh on every attempt and before receipt replay. Bootstrap returns after one active-pointer read without writing when a profile is already active.

The page reader bounds a descriptor aggregate separately from routing, definition and control reads.
At most one routing Subject GET is needed for a non-agent page. The 16 descriptors and 128 distinct
output slots apply at publication and execution. Measure backend postings, native Access, dependency
work, bytes and SQL independently. [Semantic acceptance](../../../../docs/areas/semantic.capabilities.md)
covers native and browser outcomes.

## Cost

Bounds count examined rows, shared index and heap blocks, and SQL statements. `P` is the number of stored profiles and
`H` the number of activation heads in route 0. Profile bodies are bounded by `MAX_PROFILE_BYTES` (1 MiB); body
validation and hashing are linear in that fixed input. Page bounds assume a valid published profile, fixed descriptor
and page limits, and each dispatched route's own Cost bound. These are source-derived bounds, not latency measurements.

### Read a validated immutable profile

- Touches: one partition-0 keyed profile read and at most four retained immutable bodies. Every read, including a
  cache hit from another pool, validates the actual stored body with the platform validator and verifies its digest.
- Bound: unchanged constant SQL statements/rows and logarithmic indexed blocks in `P`; validation/hash work is
  linear in at most `MAX_PROFILE_BYTES` (1 MiB). Least-recently-used eviction retains at most four bodies and at most
  4 MiB of canonical UTF-8 payload, independently of database history. The private cache owns byte accounting once;
  no history scan, authorization, missing-row or active-head state is cached. Cache admission adds no public rejection.
  These are retained payload/cardinality bounds, excluding JavaScript object/Map overhead, caller-held snapshots,
  concurrent reads and transient validation/cloning allocations; they are not physical heap or peak-memory promises.
- Growth check: original native profile reads plus “cold hot evicted and cross-pool profile reads stay bounded at 1x
  8x and 64x history” in `test/presentation/growth-profiles.test.ts`. The frozen native eviction case in
  `test/presentation/profile-cache.test.ts` and the additional cases in `test/presentation/profiles.test.ts` prove LRU
  reuse, concurrent reads, pool snapshot existence, cold/hot malformed-body refusal, error cleanup, owned immutability
  and exact canonical accounting, including four valid 1 MiB multibyte bodies retaining exactly 4 MiB.
  Use a dedicated receipt-key fixture for publication and initialize Global Context before cache checks.

### Active profile lookup

- Touches: latest partition-0 activation by `(route, head)` with `LIMIT 1`, then the referenced profile by
  `(route, digest)` on every lookup, including a warm cache. The database remains the active-head and existence authority.
- A single joined statement reads both keys and the actual JSONB text. Its indexed work is logarithmic in H and P.
  The exact text and a still-resident validated digest entry prove the same platform validation and digest on a hit.
  Changed text takes the full validation path, including a change under the same digest. The comparison stays linear
  in the selected body size. At most one text copy uses spare space inside the existing 4 MiB payload limit. A
  canonical entry always takes priority. No activation, permission, session, read plan or response is retained.
- Growth check: original “Active profile lookup stays within its bound as P grows” and the 1x/8x/64x retention
  lifecycle case in `test/presentation/growth-profiles.test.ts`; real-Access publication, activation CAS, receipts,
  sessions, explicit Global grants and denials across eviction in `test/presentation/profiles.test.ts`.

### Profile and active-profile HTTP reads

- Touches: authorize the Global Context through Access, then perform the profile or active-profile lookup above.
- Bound: constant rows/statements and logarithmic indexed blocks in profile, activation and unrelated Global Context
  counts, including route authorization. Every stored body is validated/hashed within 1 MiB; retention stays within
  four entries and 4 MiB. These bounds do not establish composed-page, dispatched backend or physical-memory costs.
- Growth check: “Profile routes stay within their bound with Global Context authorization as profiles grow” in
  `test/presentation/growth-profile-routes.test.ts`; original HTTP cases in `test/presentation/profile-routes.test.ts`.

| Operation                                                          | Touches                                                                                                                                                                                                                                                                                                                                                                        | Bound                                                                                                                                                                                                                                                                                                                                                                     | Growth check                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Profile publish                                                    | Validate and hash one body; insert 0 or 1 `presentation.profile` row through `(route, digest)`. A conflict is a no-op. The receipted command also reads/writes its fixed partition-0 receipt, basis, position and outbox state, authorizes on the Global Context, and emits one event.                                                                                         | Constant rows and statements, logarithmic blocks in profile and fixed command history (`P`, `H`, and command history); validation and hashing are linear in body bytes, capped at 1 MiB.                                                                                                                                                                                  | `test/presentation/growth-profiles.test.ts`: “Profile publish stays within its bound as P grows”                                                                                                                                                                                                                                                                                                                                          |
| Profile activate                                                   | Read 0 or 1 profile by `(route, digest)`, probe the latest activation by `(route, head)`, and conditionally insert one activation row. The receipted command also touches its fixed command state and emits one event.                                                                                                                                                         | Constant rows and statements, logarithmic blocks in `P`, `H`, and fixed command history; no scan of earlier profiles or heads.                                                                                                                                                                                                                                            | `test/presentation/growth-profiles.test.ts`: “Profile activate stays within its bound as P grows”                                                                                                                                                                                                                                                                                                                                         |
| Subject page read                                                  | Authorize the Global Context, resolve the active profile and (for subject or account targets) active release, resolve the template and plan up to 256 nodes. Dispatch at most 16 distinct reads, at most four concurrently; dispatches with the same canonical descriptor share one request. Subject address resolution can follow the bounded redirect into its account page. | Constant profile, release and authorization rows/statements with logarithmic indexed blocks as their populations grow. Planning is linear in at most 256 nodes; sub-read costs compose from their cited rows below and their owning README rows. At most 16 distinct descriptors and 128 total requested output slots; these do not bound backend or authorization work.  | `test/presentation/growth-pages.test.ts`: “Page read stays within its bound as N grows”                                                                                                                                                                                                                                                                                                                                                   |
| Inverse links and public collections page reads                    | Inverse links check visibility and Access, read indexed inverse rows, and fill labels for returned holders. Public collections read the exact count from `subject_listing`, scan indexed subject-collection pairs, then check current visibility of returned Collections.                                                                                                      | Inverse links return at most `limit`; candidates are at most `4 × limit + 1` with a type filter or `limit + 1` without, plus at most 1,000 count candidates. Public collections use `limit` 1–6, scan at most `limit + 1` pairs, and inspect at most `limit` Collections. Rows are bounded by these fixed limits and statements stay constant as the anchor's lists grow. | `test/presentation/page-read-kinds.test.ts`: “inverse links read stays within its bound at 1, 10 and 100 holders”; “public collections read stays within its bound at 1, 10 and 100 collections”                                                                                                                                                                                                                                          |
| Account page, identity, discussions, replies and collections reads | Account pages probe the handle claim and account, then dispatch at most 16 distinct reads with summed published `readCost` at most 128. Identity reads may add one avatar summary. Discussion/review pages read at most `4 × limit` candidates and hydrate returned threads; replies hydrate each reply and containing thread; collections use the BASIC view.                 | Constant rows and statements and logarithmic blocks as unrelated accounts and account activity grow, at fixed limits. Each list does O(limit) candidate and hydration work: thread limit 1–20, reply limit 1–20, and collection limit 1–24.                                                                                                                               | `test/presentation/agent-read-kinds.test.ts`: “account page read stays within its bound at 1, 10 and 100 threads”; “account identity read stays within its bound at 1, 10 and 100 unrelated accounts”; “account discussions read stays within its bound at 1, 10 and 100 threads”; “account replies read stays within its bound at 1, 10 and 100 replies”; “account collections read stays within its bound at 1, 10 and 100 collections” |
| Reaction counts page read                                          | Check subject visibility and Access, then read the subject's reaction-total range; the page does not read the viewer's own reaction.                                                                                                                                                                                                                                           | At most seven reaction-total rows in one statement, independent of contributor count; visibility and authorization add a constant number of point reads and statements with logarithmic blocks.                                                                                                                                                                           | `test/presentation/page-read-kinds.test.ts`: “reaction counts read stays within its bound at 1, 10 and 100 contributors”                                                                                                                                                                                                                                                                                                                  |

The profile-route growth check exercises both HTTP routes with Global Context authorization while profile and unrelated
Context populations grow. It supplies the route-level evidence that the direct profile lookup checks alone did not cover.
