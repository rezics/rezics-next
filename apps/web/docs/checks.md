# Web checks and test isolation

Choose [a command](../README.md#testing) first. For host selection, driver trust, artifact transport and
publication exceptions use [Web and UI check entrypoints](../../../docs/development/web-check-entrypoints.md).
These notes describe how the Web scripts prepare and isolate each selected test.

## Workspace typing

From `apps/web`, `bun run typecheck` compiles both `tsconfig.json` (product with Worker globals) and
`tsconfig.scripts.json` (all executable scripts with Bun/Node globals), after localization and route generation.
The scripts program clears the product program's exclusions and sets `types` to `bun`, so `scripts/check.ts`,
`scripts/record.ts` and `scripts/seeded-content-ratings-reviews-walk.ts` remain compiler roots without Worker
ambients. The ratings walk imports standard question IDs from `subject-ratings-ids.ts`, not the Worker session
module. Both programs retain the Reylo mapper and use the same prepared compiler database. Each program's
numeric status is kept; both programs run. Diagnostics in either program fail the check.
The full Web check invokes this same workspace entry. Browser consumers use installed Client contracts;
tooling may use the owning services' native interfaces without imposing Worker globals on those services.
The compiler-root test checks resolved files and ambient types; the supported full compiler runs exercise Reylo,
whose custom mapper settings are not emitted by TypeScript's `--showConfig` output.

Native test defaults in `tests/factories` derive from generated client responses; renderer projections use their consumer types. Only this factory directory joins ordinary Web compilation. Malformed boundary inputs remain explicit in journey tests.

The `reylo` mapper resolves from Web's `devDependencies` beside `contentMappers`. The scripts compiler
checks Web scripts. Kernel, Auth and Importer scripts retain their own workspace programs.

Existing receiving tests use the mounted reading-page fixture and preserve exact revision, body and no-extra-read
assertions. Reaction fixtures retain compact and exact localized operands; unavailable Subject reactions remain
distinct from unavailable Content votes, with neither fixture inventing a score.

## Prepared remote Web checks

Run from a candidate worktree with a separate trusted driver checkout in the same Git repository. The default
driver is the main checkout. `WEB_CHECK_DRIVER_ROOT` can select another committed ancestor of the captured
`dev` revision. The candidate cannot also supply its own driver. Consult [the placement requirements](../../../docs/development/web-check-entrypoints.md#finite-execution)
if a driver or snapshot is unavailable.

`scripts/check-placement.ts` is the Web receiving adapter. `routeWebCheck` prepares one invocation through the trusted
Performance driver, records the caller's expected source, argv, environment, return declarations and private paths,
then requires the producer's prepared status to register the exact snapshot before `run-prepared` can start. The
prepared descriptor and its eleven-field binding stay tied to that original invocation. The native-terminal and
final-settlement records arrive on FD 3 using closed message schemas; each message is limited to 64 KiB.

The semantic overlay omits ambient desktop, shell and tooling paths and all `KERNEL_CHECK_` controls,
including `KERNEL_CHECK_AFFECTED`. Direct kernel `--affected` and an explicit driver `--env-file` remain the
supported selectors. The trusted driver retains its original placement environment, while unknown host
dependencies remain errors.

Each focused Web check starts a new placement invocation and reports that invocation's result. An earlier run that is
still marked occupied, or whose result, receipt or exit code is unknown, is ignored or cleaned up best effort and is
never a reason to refuse. Web does not reconcile an unknown earlier descriptor in order to prevent a duplicate run.

The actual `run-prepared` command has no elapsed observation cutoff, so a slow native check can finish under its own
driver lifetime. Explicit cancellation sends TERM to the driver this invocation started, escalates to KILL after
15 seconds and waits up to 5 seconds for that process and FD 3 to close. Private files for this invocation are then
removed best effort. Web never retries locally, scans processes or fabricates a receipt.

## Select tests and network access

Web test selectors resolve once to Web-relative files, retain original argv, invocation cwd and source through
check-host routing, and execute from `apps/web`; absolute globs preserve their workspace-relative directories and
explicit native files use Bun's ignore override. Auth binding stays in its Auth-owned database lane with the original
Bun options and operands carried to its per-file test command. From the repository root, select native files with
`bun apps/web/scripts/check.ts --host 'tests/native/*.host.test.ts'`; from `apps/web`, use
`bun scripts/check.ts --host 'tests/native/*.host.test.ts'`. A regular selected check may mix UI and native files; each
file stays in its existing lane. Repository-relative `apps/web/...`, Web-relative `tests/...`, absolute in-workspace
files and quoted globs are supported. Option values that resemble test paths remain option values.

`bun run test` runs tests in a private network namespace containing only loopback, so host interface changes do not interrupt browsers.
Tests needing the host network, such as a container's published port, are named `*.host.test.ts` and run on the host through `bun run test:host`. Reserve host networking for fixtures that require it.
In a mixed focused `--private-network` run, explicitly selected host files use the host network. The other
selected files use the private namespace.
The host command routes `auth-binding.host.test.ts` through Auth's existing placed database lane. From the repository root,
run only that fixture with `bun apps/web/scripts/check.ts --auth-binding-host`.

For `bun test tests/*.host.test.ts` through `scripts/focused.ts`, the runner adds the same
`--path-ignore-patterns=node_modules/**` override as `bun run test:host`. An explicit host selector can
therefore reach a file excluded from ordinary Bun discovery. The network namespace in focused
`--private-network` mode needs Linux user and network namespaces.

See `tests/session-bff-identity.test.ts` for caller identity. The Vite `session.test.ts` and Playwright
`session-controls.test.ts` suites cover separate integration paths.

[Production Web visits](../../../docs/development/performance/web-visits.md) records the Search, shared Character,
Following, reply and vote scenarios. Compare complete visits and script transfer separately, including unavailable
results and interrupted work.

## Prepare a focused command

[The focused runner](../scripts/focused.ts) routes before preparation. On the selected host it prepares
generated messages and routes, assigns temporary Worker state and removes it when the owned process tree
has stopped. Test files acquire Vite through `tests/support/dev-server.ts`. Keep their browser, context and
fixture bindings isolated. See [startup](startup.md) for generation locking and the client and Worker graphs.

Explicit test files run one per fresh runtime, because Bun module mocks otherwise survive across file
boundaries. A focused command that needs the shared dev server is wrapped per runtime by `scripts/with-dev-server.ts`, which
reuses the warmed dependency cache; `--private-network` applies inside that wrapper, not outside it. Each focused
invocation runs one Worker graph at a time (`--max-concurrency=1`).

Pre-bundle client and SSR `optimizeDeps` before the private-network namespace; `vite optimize
--force` plus a middleware-mode SSR warm under Node publish a host-local cache keyed by `bun.lock` bytes, actual `patches/`
contents and optimizer include/entries. Cloudflare's config loader refuses Bun; the Vite CLI and this warm process use Node.
The SSR warm sets Worker resolve conditions and the pinned include list without starting Miniflare or loading worktree
source modules, so equivalent worktrees share dependency output only. A lock, patch or optimizer change
builds its own directory. Each run copies the published cache, and a pre plugin restamps lockfile mtime, worktree `root` and
serve plugin hashes immediately before `depsOptimizer.init`, including when Cloudflare's own pre
`configureServer` creates the optimizer or calls init, so those volatile hashes cannot force a cold re-optimize inside
the isolated network. Generated
Paraglide output is current only when `messages.js` and every catalogue leaf, including `access_account.js`, exist and
are at least as new as the catalogues; `messages.js` mtime alone is not enough. The Worker environment loads
Cloudflare-denied `cloudflare.config.ts` dependencies from disk; the browser deny list stays unchanged. The shared Vite
process fills missing Worker bindings from `.dev.vars.example` without writing `.dev.vars`, forces local Cloudflare
bindings, and pins the Worker `optimizeDeps` after plugin merge so an isolated network never crawls the Worker graph.

Vite `server.fs.allow` is the Node-resolved install roots of packages the client and Worker actually load, collapsed to
the smallest covering directories including shared bun stores and linked packages; lexical `node_modules` paths and a
hardcoded react-start/font list do not establish that closure. Serving proof is an admitted dependency HTTP response and
denial of a file outside those roots; host TMPDIR is not an external fixture.

A dev server reads its Worker bindings once from `WEB_TEST_WORKER_BINDINGS` when Vite starts, and they stay
fixed for that server. A running server is shared only with a request whose bindings are compatible; a private server
reuses the shared run server's Vite cache directory when one is advertised. The production entry reads no fixture
header and imports no test runtime, so no request header can inject origin, API or Auth bindings. The Worker SSR
pre-bundle lists every CommonJS package a graph walk of the Worker entry reaches (`react-dom/server`, `satori/standalone`,
and the shared nested dependencies), or the selector plugin replaces it at load (TipTap's `use-sync-external-store`
shims).

Browser tests wait for `html[data-hydrated]` before interacting with a page.
Browser tests start the dev server through `tests/support/dev-server.ts`, whose errors name the phase that failed; a test never imports another test file.

## Run the development suite

The workspace gate runs both compiler programs, the browser pool, the unit pool and the native host tests in sequence
under one memory limit. The browser pool includes the page-story suite once. A successful run then builds Web.

`bun run check` runs each non-host test file in its own `bun test` process. Browser and dev-server tests run through
`scripts/isolated.ts`, which takes a host-wide stack slot. Their separate pool has six lanes by default,
matching the check host's memory limit; set `WEB_BROWSER_CHECK_CONCURRENCY` to change that upper bound. The host lease
sets the actual stack concurrency from `REZICS_STACK_SLOTS`. When the check already
holds a stack slot, browser and dev-server files run one at a time inside that slot. The placed browser worker runs
the known default-server consumers in one network namespace. Each file starts a fresh Bun process and can borrow
the server when its requested Worker bindings match. Custom commands, exclusive fixtures and binding mismatches
start dedicated servers. After the shared group exits, remaining files run through their own isolation and placement.
Serial browser fixtures reuse the worker's prepared Vite dependency cache.

Each completed lane attempt writes a `[web-file]` line and an `outcomes.jsonl` report entry. A fingerprinted run
records its physical run ID, source revision and digest, file digest, argv, exit code and elapsed seconds. A
load-sensitive first failure stays pending until its isolated retry completes. The root Gate forwards these lines
while Web is running and settles the workspace through its normal complete result.

Host and server-independent files keep their own placement. Pure unit tests run directly,
without the isolated wrapper or a slot, in a wider ten-lane pool configurable with `WEB_UNIT_CHECK_CONCURRENCY`. Both
pools start longer files first. Each measured wall time in the ignored `.cache/check-timings.json` overrides
the corresponding [seed](../check-timings.json). A worker reports its own measurements. The parent combines those
results once, preserving unselected measurements already present in its own workspace. Each isolated test also gets private temporary Cloudflare
Durable Object state, so parallel servers do not share SQLite data.
Test Vite processes allocate that state separately under the operating system's temporary directory. `WEB_TEST_STATE_DIR`
marks an inherited test root; it is not passed to Cloudflare as the instance's database path. A caller that needs one
instance's state to survive a sequential restart can pass `WEB_TEST_STATE_INSTANCE_DIR`; that caller-owned path is kept
after the server stops. Outside test mode, local development keeps the Cloudflare plugin's default `.cloudflare/state`.
The wrapper generates Paraglide messages when they are missing or older than the message files; branches do not change
`scripts/isolated.ts` to add their own generation step.
Generation retries a Lix timeout twice in a new process.

From `apps/web`, `bun run check --prepare-only` opts into the ignored `.dev.vars` template from
`.dev.vars.example`. The preparing host creates it only when absent and declares it as a return.
Ordinary checks and isolated test startup leave it untouched.

## Process cleanup

The owned process tree is recorded from launch by PID and `/proc` start time. A descendant that leaves the
process group and is reparented stays owned while its parent was live with the recorded start time. Signals and
settlement act only on recorded members whose start time still matches, so a reused PID is never signalled, and a
zombie is not live. A failed settlement names each remaining member's state, parent and group.

The root's group number is adopted only while the recorded root is alive and still leads that group. Once the
root has exited, nothing is adopted by number, even while the group still has members, because the number may name an
unrelated group after the old one empties. A member that no record owns is reported as unattributed in the close error,
is left running and is never signalled.
Children of live owned members are sampled every 5 to 50 ms, and the root's group every 500 ms and at
close. A descendant created and reparented between two samples is not recorded unless it stays in the root's group while
the root still leads it. Full custody needs a launch-time mechanism the launcher owns; this module does not claim it.

The [placement driver](../../../docs/development/web-check-entrypoints.md#finite-execution) owns cancellation
and cleanup on the selected host. The process sampling rules here describe the local subprocess tree created
inside that run.
