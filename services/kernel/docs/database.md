# Run PostgreSQL and change the schema

Choose a persistent development database for local data or the compiler database for reproducible outputs.
[Production builds](#deployment) package their SQL analysis ahead of time.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Development database

`bun run db up` creates or starts the [local PostgreSQL container](../scripts/database.ts), applies
migrations and writes the development URL and missing key material to `.env`. The defaults are
`rezics-kernel-dev` for both container and volume, and loopback port 54329. Overrides are
`KERNEL_DATABASE_CONTAINER`, `KERNEL_DATABASE_VOLUME` and `KERNEL_DATABASE_PORT`.

- `bun run db down` stops the container and preserves its volume.
- `bun run db dump` rewrites the committed schema dumps from the mutable development database.
  Use derived generation below to reproduce them from migrations alone.
- **`bun run db reset` deletes the selected PostgreSQL container and volume.** This can remove
  Auth and any other database on that volume. It then creates and migrates a fresh database,
  retaining development keys and replacing the Search prefix. Use the
  [full local reset](../../../docs/development/local-stack.md#keys-and-reset) for an integrated stack.

Schema dumps use `pg_dump` inside the selected development or disposable container. Direct callers
without a `KERNEL_DATABASE_CONTAINER` setting use the pinned `docker run` fallback.

## Derive outputs from migrations

Run `bun run derived schema` here or `bun run --cwd services/kernel derived schema` from the repository root.
It checks migration versions, uses a migration-matched compiler database and writes `db/schema.sql` plus every module
dump `db/<module>/schema.sql`, using all current migrations, the pinned PostgreSQL image and the same dump
normalization as database checks. The command uses that container's `DATABASE_URL` and `KERNEL_DATABASE_CONTAINER`,
so an inherited development URL or container is ignored. Only Main migrations populate this database.
Derivation leaves the development database, runtime secrets, OpenAPI document and client untouched.
Argument validation runs before database startup.

`bun run derived analysis` compiles the current SQL source with the
[shared Reylo cache](../scripts/README.md#typecheck-phases) and removes its one-run database. Native Web
host check preparation runs this action before
the test process. The native fixture validates its migrated schema against that analysis and owns real Auth, Kernel
and Worker startup within its declared setup budget.
See [Writing Kernel SQL](../scripts/README.md#writing-kernel-sql) for Reylo binding and query composition.

Schema and contract generation can reuse one database per checkout in a container labeled with that checkout's cache key.
It reuses the container only while the pinned PostgreSQL image and migration fingerprint match, and recreates only that
owned container after a migration change. The container uses temporary storage and is separate from the development
database. Its metadata and the compiler caches live under the repository's `.temp/` and can be deleted.

The client declaration cache is keyed by checkout and source file inventory under `.temp/`, so content edits reuse
incremental TypeScript state while file additions or removals get a clean output tree. OpenAPI generation is skipped
only when the kernel and workspace-package source fingerprint and the current generated contract hash both match.

## Database changes

Kernel-owned migrations live in `db/migrations/` and their dump lives in `db/schema.sql`. Each module has its code and
authoritative SQL statements in `src/<module>/`, its migrations in `db/<module>/migrations/`, and its dump in
`db/<module>/schema.sql`. A module exists when its migrations directory exists, and its tables live in the PostgreSQL
schema with the module's name. The module owner edits `src/<module>/`, `db/<module>/`, and that module's tests.

The initial dbmate migrations create the current schema on an empty database. Start with
`0001_core_partition.sql`. The shared Core and Access baselines install common objects and initial
rows. Shared bindings add the foreign keys and trigger that need both schemas. [Platform](../../platform/README.md#persistence)
selects those files and Application Data explicitly. Main adds its own objects, including separate
account discovery hooks. Module bindings install cross-schema triggers, indexes, views and foreign
keys after their dependencies exist. Do not start application writers between files.

Treat the baseline as forward-only. When a pre-release replacement changes SQL under the same
version, dbmate skips that version on reapplication. Start each affected store on an empty database.
Replacing a shared file affects both Main and Platform.
Follow the [local reset procedure](../../../docs/development/local-stack.md#keys-and-reset)
for a disposable stack or [provision separate stores](../../../tools/release/README.md#independent-storage-and-updates)
for deployment. Never edit `schema_migrations` to mark a baseline applied.

Use `date -u +%Y%m%d%H%M%S` at creation for each new `YYYYMMDDHHMMSS_<name>.sql` file.
Keep versions unique across Main, Platform and Auth. The compiler installs Main and Auth into one
ledger. Platform installs [selected Main files](../../platform/db/shared.txt) alongside its own SQL.
Put `-- migrate:up` within the first 512 bytes. Run `bun scripts/migration-versions.ts` here to check
the selection, versions and headers without a database. Kernel and Auth checks and typechecks use the
same preflight. Dbmate applies pending versions in order, including earlier timestamps merged later.
Only an explicit pre-release baseline replacement may rewrite merged migrations. Once a release
uses a migration, keep it immutable and add subsequent changes as new versions.

Run `bun run derived schema` to regenerate every committed schema dump from the migration-matched compiler database.
Keep installation data in the owning migration. The schema dumps omit rows, sequence positions
and the SDK tables, including the repository's workflow retention index on `dbos.workflow_status`.

Only kernel migrations create PostgreSQL extensions. A module that needs an extension asks the kernel to install it;
module migrations may use extensions but must not create them.

DBOS Transact keeps its system tables in the `dbos` schema, created and upgraded by its own migrations when `migrate`
runs, and left out of the schema dumps.

A 16-bit route value maps to its partition by taking the top 12 bits.

## Bound database work and account reads

Keep fixed statements in the owning module’s Reylo `.sql` files under `src/` and execute through `pg` (ADR-0026).
[Writing Kernel SQL](../scripts/README.md#writing-kernel-sql) covers dynamic clauses and the narrow exceptions for
native plans. Partition binding applies to the final statement, including any SQL composed in TypeScript.

[`pool.ts`](../src/database/pool.ts) owns physical checkout, accounting, nested-pool prevention and discard. A native read opts
in through `withBoundedReadConnection` or `withBoundedReadOnlyTransaction`; one caller deadline covers checkout,
transaction setup, every query, callback work, commit and safe rollback. Expiry retires the callback's client, late
checkout sends no SQL, unresolved or uncertain native work and transaction phases discard the client, and settled
PostgreSQL errors can roll back safely within the remaining deadline. Adapters retain their authorization, projection,
logical homes, external preparation and SQL-versus-transport error mapping. An absent deadline keeps the existing
path; commands, mutations and money callers do not opt in.

Authenticated native reads reuse only the genuine actor snapshot from the installed Access instance and pool.
Its lifetime ends at the earliest of the original request deadline, JWT expiry, and the actual authentication
account observation plus 180 seconds; preparing another read never extends it. Authentication still performs
one account point read and retains its invalid-token 401 behavior.

Each authenticated native command attempt also checks the current acting account by exact
`(route, account_id)`. One observation serves the action checks in that attempt, including self-account
receipt checks. Every retry refreshes the observation and time. Missing or unavailable anchors and
changes to state, fence, authentication floor or operator deny execution and receipt disclosure even
when the token epoch exceeds the new floor. Anonymous commands keep the generic eligibility formula
without an acting-account read.

The ordinary path releases the account connection before resource checkout. An eligible direct
Book original on the same pool can retain its backend after the account reads settle.
See [command lifetime](../src/command/docs/execution.md#ordinary-command-terminal-lifetime) for the conditions,
lock transfer, failed responses and retry behavior.

## Deployment

The [migration job](../scripts/migrations.ts) runs from the release image with `NODE_ENV=production`,
the selected `DATABASE_URL` and exactly one target, `main` or `platform`. It checks installation
identity before writing and has no Auth database access. Use the
[release procedure](../../../tools/release/README.md) for sequencing and recovery.

The build runs `bun run analyse`. It starts a disposable PostgreSQL, applies the migrations, has Reylo analyse every
`.sql` statement under `src` against it, and writes the result to `dist/reylo` (or to the directory given as its
argument). It then imports every `.sql` file with no database connection and fails naming each file that has no entry.
The release carries `dist/reylo` and the same lockfile as the build, because an entry is keyed by Reylo's engine
version.

Every production server and worker process sets `REYLO_CONFIG` to `dist/reylo/.reylo.yaml`. Boot then reads every
analysis from the release, never describes a statement against the production database, and writes nothing under the
package root. A missing entry is a build defect that `analyse` reports; production does not repair it.
