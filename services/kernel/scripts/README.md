# Kernel scripts

`typecheck`, `check`, `derived` and `search` share one compiler database lifetime on an admitted check host.

## Typecheck phases

`bun run --cwd services/kernel typecheck` places through the [compiler placement contract](../../../docs/development/compiler-check-placement.md). Slot wait and rsync stay on the transport receipt. After admission the command appends paired markers to `REZICS_CHECK_PHASES`:

| Phase            | Work                                                         |
| ---------------- | ------------------------------------------------------------ |
| `database-image` | Postgres image and one throwaway container                   |
| `migrations`     | Schema migrations on that container                          |
| `sql-analysis`   | Schema dump identity and Reylo analysis of changed SQL files |
| `compiler`       | Outer bucket around the nested compiler commands             |
| `client-emit`    | Optional `--emit-client`, nested in `compiler`               |
| `typecheck`      | Workspace TypeScript check, nested in `compiler`             |
| `tsc`            | Workspace `tsc --noEmit`, nested in `compiler`               |
| `construct`      | `bun run construct`, nested in `compiler`                    |
| `openapi`        | Optional `--emit-openapi`, nested in `compiler`              |
| `sql-schema`     | Optional `--emit-schema=` dump from the same database        |
| `cleanup`        | Remove the one-run container and its volume                  |

Client emit stays before the workspace compiler so tests see source-checked declarations. Client emit, `tsc` and construct share the same migrated database; they do not start a second compiler database. `--emit-client` still runs a declaration compiler and then `tsc --noEmit`; that is the accepted client-publication order, not duplicate preparation.

For artifact generation independently of full project typing, add `--generate-only --emit-client` to the same command.
This mode compiles the production API declaration roots, constructs the production contract, and emits the requested
OpenAPI and schema outputs from the same migrated database. It omits only the full `src`/`test`/`scripts` typecheck;
run the default `typecheck` separately for that evidence. Generation is labeled `kernel generation` and is not a full
project typing pass. `--generate-only` requires client emission so production API compiler failures still stop output.

The official SDK transport remains restricted to `packages/client/src/kernel`, with finite limits of 2,048 members,
8 MiB per member and 64 MiB total decoded bytes. Producer and receiver share those limits; ordinary return paths
keep their separate limits. Capture reports the actual count, total bytes and largest member. Paths, private regular
inodes, symlink refusal, source binding and digests remain required independently of these size budgets.

Declaration entry points name recursive query results through their owning compiler's return type, so publication
does not expand an inferred cyclic structure. Publisher failure leaves dependent workspace typing pending; missing
generated declarations are repaired through this publisher rather than handwritten consumer contracts.
An incomplete emitted import closure reports its importing declaration and specifier before publication, so a
missing compiler output is distinguishable from a misplaced relative import. The public Client entry imports
`kernel/zones/subjects`; the producer exports `SubjectRoutes` from `semantic/http/subjects.ts` and re-exports it
from `semantic/http/definitions.ts` so declaration ownership stays with that emitter.

Decision: `CLIENT_RUNTIME_ENTRIES` copies the Realm question-management and caption-history schema closure as
installed package source, byte for byte, beside the generated declarations. Only `elysia` may be imported from
outside that closure. Web receiving uses those published schemas and the mounted callable response types.
Installed declaration SQL specifiers are rewritten to `.sql.d.ts` so a consumer content mapper cannot follow them
into Kernel SQL sources.

Prepare changed SQL files by importing them through the public `reylo/register` loader in a child process. This writes the same `reylo/.cache/queries` entries that TypeScript and the runtime read. The `generate` command runs output generators and cannot populate this cache on its own.

Reylo analyses are cached in immutable snapshots under the host's typecheck cache directory, and `reylo-cache.ts` owns that cache for every consumer. The snapshot key includes the Bun, TypeScript, Reylo and Postgres engine inputs plus the digest of the migrated schema dump, so a migration that changes the schema selects a new snapshot, while a data-only migration with an unchanged dump reuses it. Each command gets a private `reylo/.cache/` copy, and the cache manifest records each source SQL file's content digest. A changed SQL file is regenerated on its own. Reylo names each entry by statement and by server, host and port included, and every throwaway database has a new port, so the copy is first renamed to that server's name: an unchanged statement keeps its entry and only changed statements are written. Before offline compilation and tests, preparation binds the entries to Reylo’s empty-server key so each SQL import opens its analysis directly.

`typecheck` prepares the cache inside its own `sql-analysis` phase. `check` writes `database-image`, `migrations`, `sql-schema`, `sql-analysis`, `compiler` and `cleanup`, and compiles and runs its test files against the offline project, whose `direct_url` is empty, so no test process analyses a statement against its database. `withThrowawayDatabase` gives its consumers the same cache by default: the dev-landing Kernel import, `construct`, the `derived` contracts and the boot test. `derived schema` and typecheck's own database opt out, because neither loads a Kernel module. A failed compiler-cache generation continues through the ordinary compiler path so TypeScript retains its SQL diagnostics. Native stack preparation selects strict generation instead: failure retains complete generator stdout/stderr and stops before runtime imports. The native consumer may supply an already measured schema from its exact published database URL without a container name; the same identity, source digests and snapshot verification apply. Optional nested phase callbacks account for compiler identity, SQL sources, copy, re-key, generation and publication. An explicit `REYLO_CONFIG` or workspace Reylo project file keeps its configured behavior and bypasses this cache.

Decision: One host-local Reylo analysis cache, keyed by toolchain, database configuration and schema dump, serves typecheck, check, the throwaway-database seam and native stack preparation; each run re-keys its copy to its own server so only changed statements are analysed.

Mapper-enabled root typechecks run Kernel, Auth and Web compilers one at a time inside the admitted 6GiB slice; the compiler database uses 32MB shared_buffers. Admitted runs reclaim inactive file pages in that slice after install and before each mapper compiler.
The one-run compiler database uses a labelled anonymous volume inside the run slice, matching kernel check storage. It does not use a 1 GiB tmpfs and does not bind-mount the checkout. Persistent derived reuse for local schema/contract generation keeps its existing tmpfs cache. Throwaway `docker run -d` uses `--rm` plus `cleanupStale` on labelled owner pids so a killed owner or failed startup leaves no owned container. Docker stdout/stderr is UTF-8 text whether spawnSync returns a string or a Buffer. Failed OpenSearch or Postgres creates reap the nonce; cleanup throws the first `docker rm` failure so the caller retains the original diagnostic. Root and Kernel `docker run`/`rm -f` wait 120s; `build`/`pull` wait 600s; `exec`/`ps`/`port` probes wait 5s. Signal-path `docker rm -f` is detached so the host supervisor's 200ms SIGKILL cannot abort it. Host-lifetime cleanup uses the same 120s bound. A create that times out or fails reaps that nonce before the error escapes. Isolated-stack attachment uses `--network container:<id>` from `REZICS_ISOLATED_STACK_CONTAINER`; Docker treats `ns:/proc/<pid>/ns/net` as a network name and that path is refused. Isolated stacks bind PostgreSQL's unix socket to `/tmp/rzpg-<pid>` and publish TCP through an independent forwarding child so synchronous Reylo analysis cannot starve packet forwarding; the child exits when the owner closes stdin, including SIGKILL. Command-phases retain the `--rm`/owner-label regression. Management walk Access-deadline and idle-in-transaction setup termination is received through this lifetime; original walks remain open.

Set `KERNEL_CHECK_DURABLE_DATABASE=1` on a selected Kernel check when its evidence requires durable PostgreSQL writes.
The hosted check verifies `fsync`, `synchronous_commit` and `full_page_writes` before migrations and test work start.

When `REZICS_CHECK_PHASES` is set, stderr also records source HEAD, argv, concurrency, and slice `anon` / `file` / `inactive_file` plus `io.pressure` averages when those cgroup files are readable. Missing counters stay omitted. Compare like command/source classes using those command phases and the transport `slotWaitSeconds` / rsync lines separately. Do not treat wrapper wall time as compiler duration.

Observation: the preceding labelled-volume Kernel typecheck on host a recorded 334s command, 324s compiler, 4.6s slot wait, 1.8s rsync, IO full 34% at start, and pre-existing compiler errors. That is an a-host command whose admitted time is mostly the broad compiler bucket; a failed compiler cannot establish a successful full typecheck and does not identify the 10–25 minute host-b symptom. Required-check ledger Kernel typechecks (`bun run --cwd services/kernel typecheck`) on 2026-11-04 used revision `7a651ea717c21e8c659dc7f447d371e556a973d4`, ledger host `remote`, compiler exit 2, command 269–591s and wrapper 330–1375s, with slot wait 4.4–512s. A passing Kernel typecheck on 2026-11-02 (revision `5be89aeae377487d93986e05d0f074321dd149b4`) had command 223s and wrapper 1591s at slot wait 4.6s, so wrapper wall time is not compiler duration. The [compiler placement contract](../../../docs/development/compiler-check-placement.md) records a host-b Kernel typecheck of 362s that returned 0, without nested compiler markers or slice memory/IO.

Cache-aware admission (`3afee00d49` / `b1841e43808feae3d6f1c1f8617bc8ffdde2512f`) is on current dev and is not an ancestor of `main`. `main`'s `scripts/remote-check.ts` blob is `7d324057c430665feaf0c05d75ab1137c4cbe00b`; this tree's blob is `adf74d4a2321dd56bcea95279339f42dfd3c33f4`. Source integration is not live producer identity. Reclaim-stopgap state on the hosts is unobserved. Nested compiler markers exist so a later like-class b-host receipt can separate client emit, `tsc`, construct and OpenAPI without timing assertions. File-cache pressure remains a correlation until that receipt exists. Supermanager handoff: publish the live remote-check producer and confirm or remove the reclaim stopgap; do not treat this outcome as that deployment.

## Check quality and tests

`bun run --cwd services/kernel check` still prepares one throwaway database, analyses SQL, then runs TypeScript, lint, formatting and the selected test files. Owned TypeScript and Reylo file diagnostics, lint, formatting, module CREATE EXTENSION policy failures and other reachable product failures no longer stop the run before tests. Every selected test file still executes; Bun can transpile those files without type checking. The check then fails once with the owned and global diagnostics, lint and format failures, the exact failed test files, and the full compiler output for diagnosis. Foreign-file TS and Reylo diagnostics are filtered in file mode, including multiline details; global `error TS` / `error reylo` lines stay. A compiler exit with no file/line diagnostic, a spawn failure, future or duplicate migration versions, schema dump mismatch, and database/search/docker failures remain infrastructure: they return that stage, keep any diagnostics already collected visible, and still run cleanup. Module CREATE EXTENSION migrations are executable, so they are collected as a product failure and selected tests still run.

Decision: One Kernel check and its permitted rerun report every reached product failure together. Selected tests run after owned type, Reylo, lint, format and module CREATE EXTENSION product failures; infrastructure still stops at the failing stage. Future/duplicate migration versions stay infrastructure because they are refused before apply; schema dump mismatch stays infrastructure because later stages assume the committed schema identity. A named `*.test.ts` argument runs, including `scripts/check.test.ts`; full-module discovery stays `test/**/*.test.ts`. Pin that behaviour with the existing runner tests in `scripts/check.test.ts`, `test/check-file-mode.test.ts`, `test/check-reylo.test.ts` and `test/check.test.ts`, plus changed-workspace typing in one worker-check, rather than a second suite.

### Cost: Kernel check quality and tests

- Touches: one compiler capture, one lint capture, one format capture, then each selected test file.
- Bound: linear in compiler output lines plus the selected test files; quality commands do not multiply with test count.
- Growth check: `scripts/check.test.ts` pins one capture-backed invocation with owned TS and Reylo diagnostics, lint, format, module CREATE EXTENSION, a passing test and a failing test, plus foreign-file Reylo filtering, type-only and test-only failures, the full-module branch and infrastructure before tests that still shows collected product failures.

### Cost: Kernel typecheck phases

- Touches: one phase-file append per start/end, one optional cgroup `memory.stat` and `io.pressure` read, one `git rev-parse`.
- Bound: constant in the number of Kernel phases (six outer pairs plus at most five nested compiler pairs).
- Growth check: `test/scripts/command-phases.test.ts` pins pairing, nested compiler order, failed-`tsc` pairing, observation keys, one-run volume/slice args and a single throwaway database for compiler work.

## Reylo native engine

Use Reylo 0.12.0 with its optional platform engine installed; the removed per-database engine packages are unnecessary.
The lockfile and Reylo's native engine launcher participate in SQL-analysis cache identity.

Pass a pg pool or client directly to `.run()`. In a command, use `transactionQueries` to lend the query and
type parser methods without exposing connection management. Deadline and accounting wrappers must preserve those
methods and forward the complete query config, including its type parsers. For an admitted single statement on a
query-only transport, use `nativeSourceQuery` with the public Standard Query codec and PostgreSQL text rows.

Use the result shape inferred from SQL. Handle a missing optional row before accessing its fields, consume
scalar projections directly and iterate only over multi-row results. Keep explicit SQL aliases when the domain
needs a named record. A change in row count or nullability belongs in the query or its consumer.

### Writing Kernel SQL

Start from the owning query and its caller. Preserve the access decision, partition key, transaction, statement
count, work bounds and SQL plan. Change binding where it removes a maintenance hazard. Leave tuned queries with
no such change in scope alone.

| Query shape | Use | Existing example |
| --- | --- | --- |
| Fixed read or write | A Reylo `.sql` file with `:name` parameters and a typed input object | [Template update](../src/templates/advance.sql) and [caller](../src/templates/commands.ts) |
| Optional outer filters, ordering or limit on a list | Extend a fixed Reylo read with typed clauses | [Favorites](../src/content/favorites.ts) and [Knowledge siblings](../src/content/knowledge-commands.ts) |
| A predicate or sort inside a materialized CTE or a bounded union arm | Compose a native `pg` template in the owner | [Shelf score](../src/library/shelf-score.ts) and [title](../src/library/shelf-title-reader.ts) |
| An existing compound plan embeds independently compiled statements | Use the [PostgreSQL parameter helpers](../src/database/pg-parameters.ts) | [Book session](../src/search/public-book-session.ts) and [semantic probes](../src/semantic/search-relations.ts) |

**Fixed SQL.** Repeat `:name` for the same value with compatible types. Reylo 0.12 gives those references one
PostgreSQL slot. Use `:name::nullable(uuid)` for a nullable UUID. Keep CTEs that enforce a bound, control
materialization or represent a relation. A repeated value alone needs no CTE. Bind JSON at the database boundary
using the [JSON helpers](../src/database/json.ts).

Use `.run()` on a full client. On an admitted query-only path use `nativeSourceQuery(client, query, input)`.
If the caller needs `pg` parsers or `rowCount`, use `client.query(query.sql, nativeQueryValues(query, input))`.
Both [native helpers](../src/database/native-source-query.ts) use the complete query codec. Reconstructing a value
array from `.params` loses values added by `.extend()`.

**Dynamic reads.** Keep the mandatory owner, visibility and partition predicates in the base query. Extend a
multi-row read with named output columns and no final order, limit, lock or writing CTE. Reylo wraps the base
read in an outer query. Keep numeric and timestamp keys in their native types for indexed comparisons, with
a separate lossless cursor projection where needed. Choose operators and directions from fixed literals.

```ts
const order = ascending ? sql`ASC` : sql`DESC`;
const page = base.extend(where`${base.$parent_id} = ${parentId}::uuid`,
  orderBy`${base.$position} ${order}, ${base.$placement_id} ${order}`, limit(size));
return nativeSourceQuery(client, page, { route, notebook_id: notebookId });
```

**Native fragments.** Use [`pg`](../src/database/pg-fragment.ts) when an outer clause would move a condition
past a plan boundary. Interpolated values become binds. Interpolate a tagged fragment for syntax. Reuse a
fragment instance to share its slots across branches. `and`, `or` and `join` require nonempty lists. Compile once
at dispatch. Keep request text out of identifiers, operators and SQL literals. The tag provides no raw string
escape and performs no schema or partition analysis.

```ts
const terms = [pg`route=${route}`, pg`account_id=${accountId}::uuid`];
if (state !== null) terms.push(pg`state=${state}::text`);
const predicate = and(terms);
```

**Compound plans.** Use `appendSql(values, text, bindings)` for a complete locally numbered statement, or
`shiftSqlParameters` when the owner prepares the text before the values exist. Derive offsets from the actual
preceding bindings. For correlated subqueries, `correlateSql` maps a fixed Reylo query’s names to enclosing SQL
expressions. `sqlParameter` references an outer bind by name. `bindSqlOperands` supports existing positional
sources. Use only owner-authored expressions.
Bind all request data separately. The scanner assumes PostgreSQL standard-conforming strings. Avoid per-call
regex renumbering. Keep prepared statement names unique to their SQL text.

**Review the emitted shape.** Base SQL analysis covers the file. Cover dynamic branches in the owning fixture,
including a missing filter, each order, tied keys and cursor continuation. Check the final SQL with
[`checkStatement`](../test/support/partition-binding.ts) for generic partition binding. For a plan change compare
representative plans and the owner's budgets, including rows, statement bytes and round trips. Generic partition
binding alone cannot establish index choice. Preserve expression indexes, tuple comparisons, branch limits,
lock order and statement snapshots. [Compatibility cases](../test/scripts/reylo-compatibility.test.ts) cover slot
reuse, grouping and quoted or commented SQL.

### SQL transport and compatibility

Decision: SQL-derived work bounds include sqlcommenter bytes even though `.sql` omits the comment. Query modules use
encoded source metadata; detached SQL declarations reserve a 512-byte comment envelope. Raw `.sql` dispatch may
therefore consume less than its conservative declaration. Keep inferred cardinalities and nullability at call sites.
The statement-byte regression test pins the envelope against all Kernel SQL paths and the actual Reylo transport.

Compatibility follows the [0.12.0 release notes](https://github.com/reylosql/reylo/releases/tag/v0.12.0).
Decision: use one focused Kernel regression file for SQL transport byte bounds and the migrated server import graph;
include a PostgreSQL round trip for JSON wire normalization and parameter subscripts; reuse workspace typechecks for inferred result contracts. Run it with
`bun run --cwd services/kernel check test/scripts/reylo-compatibility.test.ts`.

Decision: materialize JSON wire values at SQL parameter boundaries rather than asserting domain records are Reylo
`Json`. Decode opaque JSON database responses with their owner shapes, retaining existing semantic checks. Readonly
domain values and undefined object fields keep their JSON serialization semantics. These codecs stay at database I/O.
The command fences normalize JSON null receipt/basis parameters to SQL NULL, preserving absence rather than trying
to insert metadata without a principal. The compatibility regression covers both event and no-effect fences.

Decision: shared JSON parameter and statement-byte helpers belong to the platform database module and use its declared
public entries. Preparation JSON schemas live in a leaf module; runtime readers do not import the composition facade.
