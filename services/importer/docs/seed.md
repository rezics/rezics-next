# Run and diagnose the development import

Use the [admitted development stack](../../../docs/development/stack/walks.md#walk-stacks),
[pinned dumps](../../../docs/development/local-stack.md#cross-media-dump-cache) and
[scoped driver](../src/dev-fixtures/walk/imports-public-journey.ts). A contributor submitting one
[cited edit](contribution.md) needs none of this infrastructure.

## Selected acquisition and publication

Run from the repository root. Choose the operator scope to exercise the four ordinary provider
clients independently. Choose catalogue for a published development selection and current
reader visits.

```sh
bun services/auth/scripts/dev-stack.ts walk --import-catalogue -- bun services/importer/src/dev-fixtures/walk/imports-public-journey.ts --scope operators
bun services/auth/scripts/dev-stack.ts walk --import-catalogue -- bun services/importer/src/dev-fixtures/walk/imports-public-journey.ts --scope catalogue
```

Omit `--scope` or use `--scope all` for both. Append `--reopen-seed` to catalogue or all to verify
unchanged replay on the same journals after observing the initial result. The original publication
remains the basis for mounted visits. Keep evidence private, including the exact selection,
revision, results and first failed operation. [Qualification](../../../docs/areas/imports.capabilities.md#operator-and-showcase-qualification)
owns case coverage and the conditions for counting a visit.

The stack controls ports, database, Search, issuer and worker lifetime. Check readiness before
attributing a missing page to publication. The [walk](../src/dev-fixtures/walk/showcase-bangumi-journey.ts)
requires one published target per selected route before browser effects. For example, verify anime
233 via inverse `schema:isPartOf`, cast via `wdt:P725` and staff via released credit properties.
Check publisher and volume links for series 499 and 2815 and exact aliases and return addresses on
phone and desktop. A seed receipt alone cannot establish any of those visits.

## Native execution boundary

When changing the [native fixture](../../kernel/test/imports/api-runtime.ts), keep the same
account, Access and native transport boundary as ordinary operation. Use the matching key in
each account command body and header. Provision separate Global grants for batch write and proposal.
Configure receipt keys on every command pool before setup. Identity-only cases keep the minimum
scopes. The catalogue run needs base and VNDB scopes, `subject:read`, `context:accept` and
`context:adopt`. [The reviewed Person merge](graph.md#verify-a-reviewed-person-merge) and
[reviewed game binding](graph.md#bind-two-reviewed-game-identifiers) require `subject:merge`.
The full showcase shares one game for Bangumi 3154 and VNDB v2002, then publishes the independently
reviewed visual-novel genre for v2002 and v4. Check `gameGenres` for each public selection.

Serialize Auth hosts sharing the process runtime. Shut down the Auth executor before launching an
isolated media worker. Install synchronous SQL compilation, then native History composition before
Work adapters. Reuse the enrolled Pool and WorkClient through teardown. Append each new compilation
once and transfer the map at handoff to avoid serializing a growing map for every module.
Keep governance bootstrap outside Media. Wait for `MEDIA_READY` before the next identity setup.

Each isolated worker owns a process group. On initialization cancellation begin the five-second
termination deadline before waiting for the host. Kill remaining compiler descendants before
draining pipes. Capture the child output and release owned compiler files after exit.
[The lifetime fixture](../../kernel/test/imports/media-process-lifetime.test.ts) exercises a
compiler child retaining stdout after both processes ignore SIGTERM.

## Trace a refusal

1. Find the last started phase from [the seed formatter](../src/dev-fixtures/seed/seed-cli.ts).
   One line per local transition records the active phase and remaining eligible phases. Conditional
   phases can be skipped. A completion line means that operation returned. Final vocabulary reads,
   Person observation, persona collections and result writing can still fail. A timeout alone
   never justifies changing a sealed request.
2. For a local refusal, identify the provider and actual generation status, especially
   `mass-disappearance`. Check [book selection](bangumi.md#publish-a-book-family) before resubmitting.
   A pending Bangumi cover can hand off to vocabulary preparation. The bound pass must still finish
   its own generation. For a collection, use `collections.<view>.<phase>` and its reported state.
3. For a transport error use the registered operation and phase, method, origin, path, status,
   problem code, network code and correlation ID when available. Dump acquisition distinguishes
   `dump-download` and `dump-index`, including network, HTTP, response and integrity failures.
   A thrown fetch before the response has no HTTP status. Keep URL credentials, query and fragment,
   remote messages, headers, SQL, bodies and private causes off stderr.
4. [Denial capture](../src/dev-fixtures/showcase/showcase-denial-diagnostics.ts) stores only the
   first observed 401 or 403 per transport under the private journal diagnostics directory.
   The local files retain exact response bytes, status, method, path and SHA-256. The output names
   the HTTP stage, status, Subject when available and artifact path. It cannot identify the internal
   authorizer. A refusal stays a refusal. The native HTTP fixture reports at most 32 failed requests
   per runtime with elapsed time, last reached phase, request ID and cancellation state.
5. If the dedicated page-data Definitions head is stale, run
   `bun services/auth/scripts/dev-stack.ts page-data-definitions --check` in that environment.
   Compare the active head and bundled digest. For an approved publication, use `--activate`
   against the observed head and check again. Preserve prepared keys and acknowledged work.

## Inspect a graph resource failure

For PostgreSQL `53200`, inspect `kernelFailure.postgresFailure` in the private
[remaining request](../src/dev-fixtures/seed/seed-remaining-request.ts). Correlate the request ID
and command index with the Kernel event. A recognized SQL function identifies the failing caller.
Other transactions can hold the contested resource.

A small reproduction uses VNDB `r27673`, its Work `v2002` and producers `p102`, `p42` and `p146`.
Bind these five records through ordinary import on the admitted stack with Search and source fences.
Keep only the four `releases_vn` and `releases_producers` edges. Deliver one graph page containing
the publisher, example-of-work and two developer proposals. Record receipts or the first refused
index and resource class. Recovery keeps the original actor, bytes and key.

To identify concurrent holders, snapshot `pg_locks` during delivery and on return. Left join
`pg_stat_activity` by PID. Group by holder, lock type, mode and relation. Retain the eight largest
counts and transaction ages, including `SIReadLock` rows without an active PID. On a heap refusal,
capture the database container's peak, limit and OOM counters before teardown. A successful page
covers only these four proposals under the observed load.

## Interpret an incomplete result

[The seed](../src/dev-fixtures/seed/cross-media-seed.ts) writes its report before checking
`publication-completion`. A write failure stays at `result-write`. For a successful write followed
by incomplete publication the command still exits nonzero. It emits one `Cross-media seed artifact handoff`
JSON line with `version: 1`, `state: "publication-incomplete"`, `artifact`, `artifactSha256` and
`omissions`. Keep the original bytes. The [page-data runner](../../auth/scripts/dev-stack.ts)
accepts only that handoff for its expected bounded regular file with an exact digest.
Source failures, incomplete development showcase results and stale or edited files still stop.
An available report cannot certify omitted claims.

[Journal admission](../tests/seed-journal-schema.test.ts) requires the current local schema.
Opening state never rewrites sealed data, backfills missing columns or repairs incompatible tables.
Preserve original request bytes, keys, native results, media digests and source evidence.
[Publication](publication.md) still needs independent current reads on every reopen.

[Seed output cases](../tests/seed-cli.test.ts) · [Denial capture](../tests/showcase-denial-diagnostics.test.ts)
