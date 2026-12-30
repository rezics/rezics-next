# Walk a seeded product journey

[Local development stack](../local-stack.md)

Use one slot for the stack, the seed and the people in the journey. [Recover a failed command](recovery.md) before starting a replacement.

## Walk stacks

A walk-and-repair task runs the product on a seeded stack as each persona and repairs what it finds. Its worker starts
one bounded stack with `walk` below. For a task-scoped process the assigned acceptance
requirements must include `native` or `browser` in `GOAL_ACCEPTANCE_REQUIRES`. Other task-scoped
workers cannot start local stack containers. Follow [remote placement rules](../../../scripts/docs/checks.md#check-hosts).

```sh
bun services/auth/scripts/dev-stack.ts walk -- <command...>
```

`walk` runs in this order:

1. Waits for a walk slot. At most `REZICS_WALK_STACKS` stacks (default 6; an integer from 1 to 1000) run on the host
   at once, counted across worktrees in `/tmp/rezics-walk-stacks`. A further start waits in arrival
   order and prints its position, `walk <task> waiting (<held>/<limit> held, <n> ahead)`. It is never refused.
2. Names the stack's containers and volumes `rezics-walk-<task>-<slot>-database` and
   `rezics-walk-<task>-<slot>-search`. The disposable Redis container uses the suffix `-presence`.
   The stack uses loopback ports at `20000 + 10 × slot` plus 0 for Web, 1
   for the Auth pages, 2 for native Auth, 3 for Kernel, 4 for PostgreSQL, 5 for search and 6 for Redis. A stuck container from an
   earlier slot cannot occupy a later slot's names.
   Admission skips slots whose ports still have listeners, including containers surviving an interrupted launcher.
   Those listeners remain untouched; when all slots are occupied, the launch keeps its queue position.
3. Runs `db up`, `presence:redis up`, `search up` and `setup`, retires the previous seed journal for this fresh database, then starts native
   Auth, Kernel, then the worker so the bundled release exists before discovery. Kernel verifies issuer-origin JWKS
   and fetches that exact public document from native Auth. Full-effect walks start Auth pages before Kernel so
   issuer-origin JWKS is available during seed; Web waits until the journey seeds. An admitted stack runs Kernel
   without `--watch`.
   PostgreSQL defaults to a 768 MiB container cap. An admitted capacity walk can set `KERNEL_DATABASE_MEMORY` to a
   larger limit in MiB, such as `1536m`, within its host reservation. Record the limit alongside the results.
   A Search-backed capacity walk with an 8 GiB reservation can set `REZICS_WALK_SEARCH_CAPACITY=1` to use a 512 MiB
   OpenSearch heap and a 1,280 MiB container cap. The ordinary Walk uses 128 MiB heap and the import catalogue uses
   160 MiB heap, both within 768 MiB containers. The import catalogue keeps its own settings if both flags are set.
   Before database setup, the isolated `--import-catalogue` walk sets its fixture routing key. Native creation
   places the reviewed Bangumi `person:1916` and VNDB `s224` claims and Subject births in partition 692.
   Seed reopen uses the same database and key. Walk teardown restores the previous Kernel environment.
   Set `REZICS_WALK_TRACE_LINKS=1` on an isolated `--import-catalogue` walk to record bounded Semantic relay
   scans, grants and projection phases. Marked source-scheme reads also sample foreign checkpoint progress
   and outbox event metadata. If the walk command fails, the runner saves the trace from the private stack log
   to `.temp/imports-walk/links-relay-trace.log`.
   The default lightweight Account mode (`REZICS_WALK_DEFER_FRONTENDS=1`) omits OpenSearch and a
   second Kernel process, serves Kernel HTTP from the Auth host, and waits for native JWKS and Kernel health instead;
   the child starts issuer then Web when it needs mounted pages. Full-effect walks such as Content set
   `REZICS_WALK_DEFER_FRONTENDS=0` explicitly so the real worker and Search can finish bootstrap and seed effects.
   Only the lightweight walk uses a three-connection worker pool. Search-backed walks use the ordinary worker pool
   because DBOS holds its listener and background-job connections while generation publication holds a session lock
   and reads an independent owner snapshot. Slot identities remain scoped in either mode. The full-effect walk
   waits for native JWKS and Kernel `/v1/definitions` HTTP 200 with the active digest, for at most twenty minutes.
   Readiness first checks that the port
   accepts TCP, then fetches with
   the remaining window so a short abort cannot strand a compile; a hard request budget
   also bounds a listener that never writes. `db up`, `presence:redis up` and `search up` retry once. A failed database bring-up first
   retires this task's containers. The walk `start` process stays up until SIGTERM or SIGINT and restarts a child that
   exits, so a native host registration timeout or worker database blip does not tear down the stack. Teardown SIGKILLs
   a stack process that ignores SIGTERM, then docker-kills and `docker rm -f -v` this task's containers with a bounded
   wait. Its output goes to `.temp/walk/<task>/stack.log` with the owner process identity.
4. Runs `<command>` in the caller's directory with the stack's names, ports and origins. For a seeded walk
   the host has already provisioned the developer and reset the seed journals for the new database.
   [Seeded journey walks](#seeded-journey-walks) use the host's private `seed.env`.
   Ratings/reviews journeys run from `apps/web` so root Bun preloads cannot redirect them.
5. Stops the processes, removes the stack's containers and volumes, and releases the slot when the command ends or the
   attempt receives SIGHUP, SIGINT or SIGTERM. A stack left by a killed attempt is removed when the same task next
   starts.

A walk stack is admitted only while the slot lock its launch holds is held: the environment names the slot, but the
name alone does not admit a container. Walk stacks do not change check placement; the worker's checks still run on
hosts a and b.

## Seeded journey walks

One area outcome shares one admitted current-revision stack session and one supported seed result. Start that session
with `bun services/auth/scripts/dev-stack.ts walk -- <command...>`. The slot lock is the admission: the environment
names the slot, and the command inherits that stack's container names, loopback ports and origins. Record the
source revision, completed `result.json` and the native identities used in the walk. If the input
credentials, private exports or seeded roles are missing, record the affected journey as blocked.
Preserve the active stack and browser sessions. Use `127.0.0.1` throughout.

For Home, Search, Content, ratings, VN and Commerce visits that need search publication, use full-effect mode
(`REZICS_WALK_DEFER_FRONTENDS=0`). The host brings up Auth pages and Kernel before the work begins.
Wait until identity-epoch topology remaining reaches zero before `bun scripts/datasets/cross-media-seed.ts --dev`.
[Web walk setup](../../../apps/web/scripts/walk-showcase.ts) reads the host's private `seed.env` and uses the
registered issuer. Repeating the persona command prints development credentials. The standalone development
tasks also start their own default-port infrastructure. Use the account and services already in the admitted slot.

Use [served account pages](../../../apps/web/scripts/walk-website-browser.ts) for reader visits. For independent
API observations the [local Website client](../../../apps/web/scripts/walk-website.ts) obtains the registered grant
and checks the account against the sign-in proof. Keep credentials, cookies and callback URLs out of evidence.
Ordinary accounts use signup. Native admission determines privileged roles. Browser launch sets `TMPDIR` to a short root such as `/tmp/rw` when the inherited root is missing, so
Chromium Unix socket paths fit; choose another short, writable directory if that root is unavailable.

Execute real pages through the production BFF, API and native commands for every served persona. Trace and repair
defects where they occur, then rerun the complete area journey. Record secret-free source, seed and persona
provenance, route, request and response operands, visible DOM, and independent native readback after writes under
`.temp`. Phone 390 and desktop 1280/1440, both themes, primary
en/zh-Hant/ja labels and the eight launch locales use one session per authorized persona. Focus checks on actual
repairs. Absent external input stays explicitly unaccepted. Apply native authorization, command lifetime and strict
money contracts.

### Native preparation before useful Web

Decision: prepare imported Kernel SQL through the existing schema/toolchain/source-keyed Reylo cache, share the
private view with ordinary runtime children, and reuse only a real-mounted website projection keyed by database,
schema, source and configuration. Extend the existing causal fixtures; keep the 270000ms native work lifetime.
Auth's SQL files are read as text and belong to its separate database; they are not Kernel SQL-import prerequisites.

`services/auth/scripts/dev-stack-native.ts` owns preparation. The selected loopback database URL, PostgreSQL options,
actual schema dumps, compiler/engine inputs and retained TS/SQL/package sources anchor reuse. A changed database,
schema, SQL file, declaration, compiler or website configuration (including the selected deployment artifact bytes)
retires the relevant result. A fresh source copy
can reuse the host's verified Kernel analysis snapshot across database ports; each consumer owns its private view.
An inherited compiler `REYLO_CONFIG` does not select the native database. Workspace Reylo project files retain their
explicit semantics. The first mount still uses `createKernelActionCatalogue` and the mounted action catalogue;
its cached projection grants no access and never substitutes a runtime Kernel or Auth registration.

Setup retains Auth database creation/migration, private keys, Kernel/media bindings and Web bindings. Repeated setup
reads the current preparation inputs and reuses the unchanged mounted projection. `start` prepares before spawning
Auth, then gives the same view to Kernel, the default Worker and frontend binding callers. Auth still provisions its
native persona and registers clients; Kernel bootstraps before Worker discovery, and useful `/en` remains Web's
readiness target. Stop settles children before removing their private SQL view. The generator owns its detached
process tree, allows 250ms for TERM and awaits KILL settlement before releasing temporary files.

Preparation is admitted setup work, not a request or background Worker cost. `setup-catalogue` contains
`native-schema` (all per-module schema dumps), `native-sources` (all retained source/compiler input bytes),
`catalogue-deployment-input` when selected, `catalogue-prepared-read`, and, on a miss, `native-sql-preparation`, `native-registration`, `native-imports`,
`catalogue-configuration`, `catalogue-native-mount`, `catalogue-website-scopes`, `catalogue-pool-settlement` and
`catalogue-prepared-publish`. SQL preparation reports `native-sql-schema`, `native-sql-compiler-identity`,
`native-sql-sql-sources`, snapshot verification/copy, database re-keying, generation and publication, with actual
analyzed/reused file and written-entry counts. Its schema phase reuses the dump already measured by `native-schema`.
Parent durations include their nested costs; do not add them again. `runtime-native-preparation` accounts for the
launch parent's view; child schema/source checks and all remaining native loading stay visible under those children.
Generator failures preserve complete stdout/stderr, SQL locations and their original phase; import failures retain
their original cause. No failed generation publishes a website projection or retries through an unmeasured live load.

The measured 156896ms cold `native-imports` cost consumed the same absolute fixture lifetime as repeated setup and
launch. Worker began about 250332ms into that lifetime, followed by 18.697s through cancellation settlement; Web
never launched. This establishes preparation cost, not a Worker or Vite stall. The existing supplied-catalogue and
configuration fixtures pin reuse, fresh input refresh, exact database binding, failure attribution and owned generator
cancellation. Fresh native sign-in/out and the full Worker/Web journeys qualify the integrated revision separately;
focused preparation checks do not establish that end-to-end timing result.
